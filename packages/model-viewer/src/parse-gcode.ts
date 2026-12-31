// SPDX-License-Identifier: MIT
//
// Reads G-code into strands: what the nozzle lays down, as a low bar along each path, with a mesh for each tool.
// Reads the bytes in pieces, so the text of a large file is never in memory as a whole.
import { ModelError } from './format.js';
import { withBounds, type Bounds, type Triple, type VoidModelMesh, type VoidModelMeshData } from './mesh.js';

/** Bytes read at a time. */
const PIECE = 4 << 20;
/** Segments drawn of a whole file. A file with more is read again without what its own outside hides. */
export const FULL_SEGMENTS = 600_000;
/** Segments drawn at most, of what is left then. */
export const MAX_SEGMENTS = 1_000_000;
/** How far a joined path may be from the moves of the file, in mm: when all is drawn, and when not. */
const TOLERANCE = { full: 0.01, outside: 0.04 };
/** How far the chords of an arc may be from it, in mm. */
const ARC_TOLERANCE = 0.02;
/** Turns sharper than this start a new strand: a mitre there would be a long spike. */
const SHARP = -0.5;
/** What a strand can be, in mm; anything else is not a strand's width or height but a unit or filament unknown here. */
const WIDTH = { min: 0.15, max: 2, usual: 0.45 };
const HEIGHT = { max: 1.5, usual: 0.2 };
/** Cross-section of filament of 1.75 mm. */
const FILAMENT = Math.PI * 0.875 ** 2;
const MAX_WARNINGS = 20;
/** The faces along a strand, between the corners of a cut: left side, top and right side. The bottom lies on the layer below. */
const FACES = [[0, 1], [1, 3], [3, 2]] as const;

/** What the outside of a part hides, as slicers call it in their `TYPE` or `FEATURE` comments. */
const INSIDE = /^(perimeter|inner wall|wall-inner|internal infill|sparse infill|fill|solid infill|internal solid infill|gap (fill|infill))$/i;
/** What is laid down beside a part to help the print, as slicers call it: drawn, but no part of the size. */
const BESIDE = /^(skirt|brim|skirt\s*\/\s*brim|(prime|wipe)[ _-]?tower|prime pillar)$/i;
/** The comments that start a layer. The one a file uses first counts. */
const LAYER = /^;\s*(LAYER_CHANGE|CHANGE_LAYER|LAYER:(?=\s*-?\d)|layer (?=\d+\b))/i;

/**
 * Mesh data with the bounds of each mesh, which the reader knows without going through them again, and those the size is
 * taken from, when something laid down beside the part is not in it.
 */
export type GcodeData = VoidModelMeshData & { bounds: Bounds[]; part?: Bounds };

const nowhere = (): Bounds => ({ min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
const around = (boxes: Bounds[]): Bounds => {
  const all = nowhere();
  for (const { min, max } of boxes) {
    for (let i = 0; i < 3; i++) {
      all.min[i] = Math.min(all.min[i]!, min[i]!);
      all.max[i] = Math.max(all.max[i]!, max[i]!);
    }
  }
  return all;
};

class TooMany extends Error {}

/** An array that grows. */
class Grow<T extends Float32Array | Uint32Array> {
  length = 0;
  constructor(public array: T) {}
  room(more: number): void {
    if (this.length + more <= this.array.length) return;
    const next = new (this.array.constructor as new (n: number) => T)(Math.ceil(Math.max(this.array.length * 1.5, this.length + more)));
    next.set(this.array);
    this.array = next;
  }
  done(): T {
    return this.array.slice(0, this.length) as T;
  }
}

interface Tool {
  positions: Grow<Float32Array>;
  indices: Grow<Uint32Array>;
  /** Around the strands of the part, and around those beside it. */
  part: Bounds;
  beside: Bounds;
}

const code = (c: string): number => c.charCodeAt(0);
const [A, E, F, G, I, J, M, N, R, T, X, Y, Z] = [...'AEFGIJMNRTXYZ'].map(code) as number[];
const [NEWLINE, RETURN, SPACE, TAB, SEMICOLON, OPEN, CLOSE, STAR, MINUS, PLUS, DOT, ZERO, NINE] = [10, 13, 32, 9, 59, 40, 41, 42, 45, 43, 46, 48, 57];

class Reader {
  private readonly _tools = new Map<number, Tool>();
  private _tool = 0;
  /** Where the nozzle is, in mm, and what the file calls that place (`G92`). */
  private readonly _at: Triple = [0, 0, 0];
  private readonly _offset: Triple = [0, 0, 0];
  private _e = 0;
  private _unit = 1;
  private _relative = false;
  private _relativeE = false;
  /** `M82` or `M83` was given: `G90` and `G91` then say nothing about the filament, as slicers write them. */
  private _ownE = false;
  /** Whether arcs are in the plate's plane (`G17`). */
  private _flat = true;

  private _marker = '';
  private _marked = 0;
  /** The top of each layer the file marks, in its order. */
  private _layers: number[] = [];
  private _layerTop = -Infinity;
  /** Every height something was laid down at, lowest first. */
  private _heights: number[] = [];
  private _bottom = 0;
  private _height = 0;
  private _heightFor = NaN;
  private _inside = false;
  private _beside = false;

  /** The strand being laid down: x, y, z of each point. */
  private _path: number[] = [];
  private _pathWidth = 0;
  private _width = 0;
  /** The directions a joined move can take from the last point kept and still pass all points left out since. */
  private _low = 0;
  private _high = 0;
  private _facing = 0;
  private _reach = 0;
  private _open = false;

  segments = 0;
  commands = 0;
  private _line = 0;
  private _problems = 0;
  private readonly _warnings: string[] = [];
  private readonly _words = new Float64Array(26);
  private _seen = 0;
  private _bad = false;

  constructor(private readonly _outside: boolean, private readonly _limit: number) {}

  /** Reads whole lines. */
  read(bytes: Uint8Array): void {
    const end = bytes.length;
    let i = 0;
    while (i < end) {
      this._line++;
      let c = bytes[i]!;
      while (c === SPACE || c === TAB || c === RETURN) c = bytes[++i]!;
      if (c === SEMICOLON) {
        const from = i;
        while (i < end && bytes[i] !== NEWLINE) i++;
        // Most comments say nothing here; thumbnails are thousands of long ones.
        if (i - from < 80) this._comment(bytes, from, i);
      } else if (c !== NEWLINE && i < end) i = this._command(bytes, i, end);
      while (i < end && bytes[i] !== NEWLINE) i++;
      i++;
    }
  }

  private _warn(what: string): void {
    if (this._problems++ < MAX_WARNINGS) this._warnings.push(`Line ${this._line}: ${what}`);
  }

  private _comment(bytes: Uint8Array, from: number, to: number): void {
    // `T`, `F` or `L`, `C` after the marks: TYPE, FEATURE, LAYER, CHANGE_LAYER.
    let at = from + 1;
    while (at < to && bytes[at] === SPACE) at++;
    const first = bytes[at]! & 0xdf;
    if (first !== T && first !== F && first !== 76 && first !== 67) return;
    const text = String.fromCharCode(...bytes.subarray(from, to)).trimEnd();
    // One slicer writes `; feature skirt`, without a colon.
    const kind = /^;\s*(?:TYPE:|FEATURE(?::|\s))\s*(.+)$/i.exec(text);
    if (kind) {
      this._inside = INSIDE.test(kind[1]!);
      const beside = BESIDE.test(kind[1]!);
      // A strand belongs to one or the other.
      if (beside !== this._beside) this._end();
      this._beside = beside;
      return;
    }
    const marker = LAYER.exec(text)?.[1]!.toUpperCase();
    if (!marker || (this._marker && marker !== this._marker)) return;
    this._end();
    if (this._marker) this._closeLayer();
    else {
      // What comes before the first layer primes the nozzle, beside the part.
      this._marker = marker;
      this._tools.clear();
      this._heights = [];
      this.segments = 0;
      this._heightFor = NaN;
    }
    this._marked++;
    this._layerTop = -Infinity;
  }

  /** A layer without a strand keeps its number, with the height of the one before. */
  private _closeLayer(): void {
    this._layers.push(this._layerTop === -Infinity ? (this._layers.at(-1) ?? -Infinity) : this._layerTop);
  }

  /** Reads one command from its first letter; returns where it stopped. */
  private _command(bytes: Uint8Array, i: number, end: number): number {
    let c = bytes[i]!;
    if ((c & 0xdf) === N && bytes[i + 1]! >= ZERO && bytes[i + 1]! <= NINE) {
      i++;
      while (bytes[i]! >= ZERO && bytes[i]! <= NINE) i++;
      while (bytes[i] === SPACE) i++;
      c = bytes[i]!;
    }
    if (c === 0 || c > 126) {
      this._warn('is not text.');
      return i;
    }
    const letter = c & 0xdf;
    if (letter !== G && letter !== M && letter !== T) return i;
    let number = 0;
    const digits = ++i;
    while (i < end && bytes[i]! >= ZERO && bytes[i]! <= NINE) number = number * 10 + bytes[i++]! - ZERO;
    // A word of a firmware's own, such as TIMELAPSE, or `G29.1`.
    if (i === digits || bytes[i] === DOT) return i;
    this.commands++;
    if (letter === T) {
      // Higher numbers are a printer's own commands.
      if (number < 64 && number !== this._tool) {
        this._end();
        this._tool = number;
      }
      return i;
    }
    if (letter === M) {
      if (number === 82 || number === 83) {
        this._relativeE = number === 83;
        this._ownE = true;
      }
      return i;
    }
    switch (number) {
      case 0:
      case 1:
      case 2:
      case 3:
        i = this._parameters(bytes, i, end);
        if (this._bad) {
          this._end();
          this._warn('a move that cannot be read was left out.');
        } else this._move(number);
        return i;
      case 17:
      case 18:
      case 19:
        this._flat = number === 17;
        return i;
      case 20:
      case 21:
        this._unit = number === 20 ? 25.4 : 1;
        return i;
      case 28:
        i = this._parameters(bytes, i, end);
        this._end();
        for (let axis = 0; axis < 3; axis++) {
          if (this._has(X + axis) || !(this._has(X) || this._has(Y) || this._has(Z))) this._at[axis] = this._offset[axis] = 0;
        }
        return i;
      case 90:
      case 91:
        this._relative = number === 91;
        if (!this._ownE) this._relativeE = this._relative;
        return i;
      case 92: {
        i = this._parameters(bytes, i, end);
        const all = !this._seen;
        for (let axis = 0; axis < 3; axis++) {
          if (all || this._has(X + axis)) this._offset[axis] = this._at[axis]! - (all ? 0 : this._word(X + axis) * this._unit);
        }
        if (all || this._has(E)) this._e = all ? 0 : this._word(E) * this._unit;
      }
    }
    return i;
  }

  private _has = (letter: number): boolean => (this._seen & (1 << (letter - A))) !== 0;
  private _word = (letter: number): number => this._words[letter - A]!;

  /** Reads `X1.5 Y-2 …` up to the end of the line, a comment or a checksum. */
  private _parameters(bytes: Uint8Array, i: number, end: number): number {
    this._seen = 0;
    this._bad = false;
    for (;;) {
      let c = i < end ? bytes[i]! : NEWLINE;
      if (c === SPACE || c === TAB || c === RETURN) {
        i++;
        continue;
      }
      if (c === NEWLINE || c === SEMICOLON || c === STAR) return i;
      if (c === OPEN) {
        while (i < end && bytes[i] !== CLOSE && bytes[i] !== NEWLINE) i++;
        if (bytes[i] === CLOSE) i++;
        continue;
      }
      const letter = c & 0xdf;
      if (letter < A || letter > Z) {
        this._bad = true;
        return i;
      }
      c = bytes[++i]!;
      while (c === SPACE) c = bytes[++i]!;
      const negative = c === MINUS;
      if (negative || c === PLUS) c = bytes[++i]!;
      let value = 0;
      let digits = 0;
      while (i < end && c >= ZERO && c <= NINE) {
        value = value * 10 + c - ZERO;
        digits++;
        c = bytes[++i]!;
      }
      if (c === DOT && i < end) {
        let scale = 1;
        c = bytes[++i]!;
        while (i < end && c >= ZERO && c <= NINE) {
          value = value * 10 + c - ZERO;
          scale *= 10;
          digits++;
          c = bytes[++i]!;
        }
        value /= scale;
      }
      if (!digits) {
        // A flag without a number, as in `G28 X`; a place without one is a broken line.
        if (letter === X || letter === Y || letter === Z || letter === E) this._bad = true;
        value = 0;
      }
      this._words[letter - A] = negative ? -value : value;
      this._seen |= 1 << (letter - A);
    }
  }

  private _move(kind: number): void {
    const [x0, y0, z0] = this._at;
    const target: Triple = [x0, y0, z0];
    for (let axis = 0; axis < 3; axis++) {
      if (!this._has(X + axis)) continue;
      const value = this._word(X + axis) * this._unit;
      target[axis] = this._relative ? this._at[axis]! + value : value + this._offset[axis]!;
    }
    let fed = 0;
    if (this._has(E)) {
      const e = this._word(E) * this._unit;
      fed = this._relativeE ? e : e - this._e;
      this._e = this._relativeE ? this._e + e : e;
    }
    const [x, y, z] = target;
    this._at[0] = x;
    this._at[1] = y;
    this._at[2] = z;
    const arc = kind > 1 && this._flat ? this._center(x0, y0, x, y, kind === 2) : null;
    if (fed <= 0 || (x === x0 && y === y0 && !arc)) {
      // Filament alone, pulled back or fed again, leaves the strand where it is.
      if (x !== x0 || y !== y0 || z !== z0) this._end();
      return;
    }
    if (kind > 1 && !arc) this._warn('an arc without a centre is drawn straight.');
    const length = arc ? Math.hypot(arc.radius * arc.sweep, z - z0) : Math.hypot(x - x0, y - y0, z - z0);
    if (!this._begin(x0, y0, z0, z, (fed * FILAMENT) / length)) return;
    if (!arc) {
      this._to(x, y, z);
      return;
    }
    const { cx, cy, radius, from, sweep } = arc;
    const step = radius > ARC_TOLERANCE ? 2 * Math.acos(1 - Math.min(1, ARC_TOLERANCE / radius)) : Math.PI / 2;
    const steps = Math.min(720, Math.max(1, Math.ceil(Math.abs(sweep) / Math.min(step, Math.PI / 4))));
    for (let n = 1; n < steps; n++) {
      const angle = from + (sweep * n) / steps;
      this._to(cx + radius * Math.cos(angle), cy + radius * Math.sin(angle), z0 + ((z - z0) * n) / steps);
    }
    this._to(x, y, z);
  }

  /** The circle of an arc: from its centre (`I`, `J`, always from the start) or its radius (`R`, negative for the long way). */
  private _center(x0: number, y0: number, x: number, y: number, clockwise: boolean): { cx: number; cy: number; radius: number; from: number; sweep: number } | null {
    let cx: number;
    let cy: number;
    if (this._has(I) || this._has(J)) {
      cx = x0 + (this._has(I) ? this._word(I) * this._unit : 0);
      cy = y0 + (this._has(J) ? this._word(J) * this._unit : 0);
    } else {
      const r = this._has(R) ? this._word(R) * this._unit : 0;
      const [dx, dy] = [x - x0, y - y0];
      const chord = Math.hypot(dx, dy);
      if (!r || !chord) return null;
      const away = Math.sqrt(Math.max(0, r * r - (chord * chord) / 4)) / chord;
      const side = clockwise === r > 0 ? -1 : 1;
      cx = x0 + dx / 2 - dy * away * side;
      cy = y0 + dy / 2 + dx * away * side;
    }
    const radius = Math.hypot(x0 - cx, y0 - cy);
    if (!radius) return null;
    const from = Math.atan2(y0 - cy, x0 - cx);
    let sweep = Math.atan2(y - cy, x - cx) - from;
    // Back where it started: all the way round.
    if (clockwise && sweep >= -1e-9) sweep -= 2 * Math.PI;
    if (!clockwise && sweep <= 1e-9) sweep += 2 * Math.PI;
    return { cx, cy, radius, from, sweep };
  }

  /** Goes on with the strand or starts one, for a move up to `top` with this cross-section; false when it is not drawn. */
  private _begin(x: number, y: number, z: number, top: number, section: number): boolean {
    this._rise(top, z !== top);
    if (this._outside && this._inside && this._heights.length > 1) {
      this._end();
      return false;
    }
    // Slicers count a strand's sides as round, so neighbours overlap a little.
    let width = section / this._height + this._height * (1 - Math.PI / 4);
    if (!(width >= WIDTH.min && width <= WIDTH.max)) width = WIDTH.usual;
    if (this._path.length) {
      if (Math.abs(width - this._pathWidth) < this._pathWidth * 0.25) return true;
      this._end();
    }
    this._pathWidth = this._width = width;
    this._path.push(x, y, z);
    this._open = false;
    return true;
  }

  /** Follows the height of the layers from where strands are laid down, not from where the nozzle travels. */
  private _rise(top: number, slope: boolean): void {
    if (top > this._layerTop) this._layerTop = top;
    if (top === this._heightFor) return;
    const heights = this._heights;
    let at = heights.length;
    while (at && heights[at - 1]! > top + 1e-4) at--;
    const known = at > 0 && heights[at - 1]! > top - 1e-4;
    const below = known ? (heights[at - 2] ?? this._bottom) : (heights[at - 1] ?? this._bottom);
    // Within a spiral, a layer is a whole turn: as high as the last.
    if (!known && slope && at && top < below + (this._height || HEIGHT.usual) - 1e-4) return;
    if (!known) heights.splice(at, 0, top);
    const height = top - below;
    this._height = height > 0 && height <= HEIGHT.max ? height : this._height || HEIGHT.usual;
    this._heightFor = top;
  }

  /** Adds a point to the strand, or moves its last one there when the line still passes every point between. */
  private _to(x: number, y: number, z: number): void {
    const path = this._path;
    const n = path.length;
    if (this._open) {
      const [ax, ay, az] = [path[n - 6]!, path[n - 5]!, path[n - 4]!];
      const [dx, dy] = [x - ax, y - ay];
      const length = Math.hypot(dx, dy);
      const turn = this._turn(Math.atan2(dy, dx));
      if (length >= this._reach && z === az && turn >= this._low && turn <= this._high) {
        path[n - 3] = x;
        path[n - 2] = y;
        this._narrow(turn, length);
        return;
      }
    }
    if (++this.segments > this._limit) throw new TooMany();
    const [ax, ay] = [path[n - 3]!, path[n - 2]!];
    const length = Math.hypot(x - ax, y - ay);
    this._facing = Math.atan2(y - ay, x - ax);
    this._low = -Math.PI;
    this._high = Math.PI;
    this._reach = 0;
    this._open = z === path[n - 1];
    path.push(x, y, z);
    this._narrow(0, length);
  }

  private _turn(angle: number): number {
    const turn = angle - this._facing;
    return turn > Math.PI ? turn - 2 * Math.PI : turn < -Math.PI ? turn + 2 * Math.PI : turn;
  }

  private _narrow(turn: number, length: number): void {
    const tolerance = this._outside ? TOLERANCE.outside : TOLERANCE.full;
    const spread = length > tolerance ? Math.asin(tolerance / length) : Math.PI;
    this._low = Math.max(this._low, turn - spread);
    this._high = Math.min(this._high, turn + spread);
    this._reach = length;
  }

  /** Ends the strand and writes it. */
  private _end(): void {
    const path = this._path;
    if (path.length < 6) {
      path.length = 0;
      return;
    }
    let tool = this._tools.get(this._tool);
    if (!tool) {
      tool = { positions: new Grow(new Float32Array(1 << 14)), indices: new Grow(new Uint32Array(1 << 14)), part: nowhere(), beside: nowhere() };
      this._tools.set(this._tool, tool);
    }
    const { positions, indices } = tool;
    const { min, max } = this._beside ? tool.beside : tool.part;
    const half = this._width / 2;
    const count = path.length / 3;
    // A sharp turn has two cuts across, every other point one.
    positions.room(count * 2 * 12);
    indices.room((count - 1) * 18);
    const p = positions.array;
    const q = indices.array;
    let to = positions.length;
    let next = indices.length;
    const height = this._height;
    const cut = (n: number, sx: number, sy: number): void => {
      const [x, y, z] = [path[n * 3]!, path[n * 3 + 1]!, path[n * 3 + 2]!];
      for (const side of [1, -1]) {
        const px = x + sx * side;
        const py = y + sy * side;
        if (px < min[0]) min[0] = px;
        if (px > max[0]) max[0] = px;
        if (py < min[1]) min[1] = py;
        if (py > max[1]) max[1] = py;
        p[to] = p[to + 3] = px;
        p[to + 1] = p[to + 4] = py;
        p[to + 2] = z - height;
        p[to + 5] = z;
        to += 6;
      }
      if (z - height < min[2]) min[2] = z - height;
      if (z > max[2]) max[2] = z;
    };
    let [ux, uy] = [0, 0];
    for (let n = 0; n < count; n++) {
      let [vx, vy] = [0, 0];
      if (n < count - 1) {
        vx = path[n * 3 + 3]! - path[n * 3]!;
        vy = path[n * 3 + 4]! - path[n * 3 + 1]!;
        const length = Math.hypot(vx, vy) || 1;
        vx /= length;
        vy /= length;
      }
      const cos = ux * vx + uy * vy;
      if (n === 0) cut(n, -vy * half, vx * half);
      else {
        const start = to / 3 - 4;
        if (n === count - 1 || cos < SHARP) cut(n, -uy * half, ux * half);
        else cut(n, (-(uy + vy) * half) / (1 + cos), ((ux + vx) * half) / (1 + cos));
        for (const [a, b] of FACES) {
          q[next] = start + a;
          q[next + 1] = q[next + 3] = start + 4 + a;
          q[next + 2] = q[next + 5] = start + b;
          q[next + 4] = start + 4 + b;
          next += 6;
        }
        if (n < count - 1 && cos < SHARP) cut(n, -vy * half, vx * half);
      }
      ux = vx;
      uy = vy;
    }
    positions.length = to;
    indices.length = next;
    path.length = 0;
  }

  finish(): GcodeData {
    this._end();
    if (!this.commands) throw new ModelError('PARSE_FAILED', 'The file has no G-code commands.');
    if (this._marker) this._closeLayer();
    const tools = [...this._tools].sort(([a], [b]) => a - b);
    const meshes = tools.map(([number, { positions, indices }]): VoidModelMesh => ({ name: `T${number}`, open: true, positions: positions.done(), indices: indices.done() }));
    const bounds = tools.map(([, { part, beside }]) => around([part, beside]));
    const { min: [, , bottom], max: [, , top] } = around(bounds);
    const part = around(tools.map(([, tool]) => tool.part));
    // The height stays that of the whole print, which `layers` and `built-height` count in.
    part.min[2] = bottom;
    part.max[2] = top;
    if (this._problems > MAX_WARNINGS) this._warnings.push(`${this._problems - MAX_WARNINGS} more lines cannot be read.`);
    const layers = (this._marker ? this._layers : this._heights).map((z) => Math.max(0, Math.round((z - bottom) * 1000) / 1000));
    return { meshes, units: 'mm', warnings: this._warnings, layers: meshes.length ? layers : [], bounds, ...(part.min[0] < Infinity ? { part } : {}) };
  }
}

/** Goes through the file once. */
async function pass(file: Blob, outside: boolean, limit: number, signal?: AbortSignal): Promise<GcodeData> {
  const reader = new Reader(outside, limit);
  for (let at = 0; at < file.size; ) {
    const bytes = new Uint8Array(await file.slice(at, at + PIECE).arrayBuffer());
    signal?.throwIfAborted();
    if (!at && String.fromCharCode(...bytes.subarray(0, 4)) === 'GCDE') throw new ModelError('PARSE_FAILED', 'This is binary G-code, which is not read. Export it as text.');
    const last = at + bytes.length >= file.size;
    const end = last ? bytes.length : bytes.lastIndexOf(NEWLINE) + 1;
    if (!end) throw new ModelError('PARSE_FAILED', 'The file is not G-code: it has no lines.');
    reader.read(bytes.subarray(0, end));
    at += end;
  }
  return reader.finish();
}

/** Reads a file: all of it, or only its outside when it has too many moves to draw. */
export async function parseGcode(file: Blob, signal?: AbortSignal, full = FULL_SEGMENTS, max = MAX_SEGMENTS): Promise<GcodeData> {
  for (const [outside, limit] of [[false, full], [true, max]] as const) {
    try {
      const data = await pass(file, outside, limit, signal);
      return withBounds(data, data.bounds, data.part);
    } catch (error) {
      if (!(error instanceof TooMany)) throw error;
    }
  }
  throw new ModelError('TOO_LARGE', `The file has more than ${max} moves to draw.`);
}
