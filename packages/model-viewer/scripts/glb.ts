// SPDX-License-Identifier: MIT
//
// Writes glTF files for the samples and the tests, so that none has to come from elsewhere. Node runs it as it is.

type Numbers = Float32Array | Uint32Array | Uint16Array | Int16Array | Uint8Array;
const TYPES = new Map<unknown, number>([[Uint8Array, 5121], [Int16Array, 5122], [Uint16Array, 5123], [Uint32Array, 5125], [Float32Array, 5126]]);
const WIDTHS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

export class GlbWriter {
  /** The JSON of the file: add to it, and change it to make a broken one. */
  readonly json: Record<string, any> = { asset: { version: '2.0', generator: 'Voidable UI' }, accessors: [], bufferViews: [], buffers: [{ byteLength: 0 }] };
  private readonly _parts: Uint8Array[] = [];

  /** Adds numbers and returns the index of their accessor. */
  accessor(array: Numbers, type: string, extra: object = {}): number {
    const { json } = this;
    const at = json.buffers[0].byteLength as number;
    const bytes = new Uint8Array(Math.ceil(array.byteLength / 4) * 4);
    bytes.set(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
    this._parts.push(bytes);
    json.buffers[0].byteLength += bytes.length;
    json.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: array.byteLength });
    return json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType: TYPES.get(array.constructor), count: array.length / WIDTHS[type]!, type, ...extra }) - 1;
  }

  private _binary(): Uint8Array {
    const bytes = new Uint8Array(this._parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    for (const part of this._parts) {
      bytes.set(part, at);
      at += part.length;
    }
    return bytes;
  }

  glb(): ArrayBuffer {
    const text = new TextEncoder().encode(JSON.stringify(this.json));
    const long = Math.ceil(text.length / 4) * 4;
    const binary = this._binary();
    const file = new Uint8Array(28 + long + binary.length);
    const view = new DataView(file.buffer);
    [0x46546c67, 2, file.length, long, 0x4e4f534a].forEach((v, i) => view.setUint32(i * 4, v, true));
    file.fill(0x20, 20, 20 + long);
    file.set(text, 20);
    view.setUint32(20 + long, binary.length, true);
    view.setUint32(24 + long, 0x004e4942, true);
    file.set(binary, 28 + long);
    return file.buffer;
  }

  /** The same as JSON, with its buffer inside or at an address. */
  gltf(uri = `data:application/octet-stream;base64,${btoa(Array.from(this._binary(), (byte) => String.fromCharCode(byte)).join(''))}`): ArrayBuffer {
    const { json } = this;
    return new TextEncoder().encode(JSON.stringify({ ...json, buffers: [{ ...json.buffers[0], uri }] })).buffer as ArrayBuffer;
  }
}

/**
 * A stand-in for a populated circuit board: a board of 160 mm and `parts` components in rows on it, each a rounded
 * block of about `triangles` triangles with a colour of its own kind. `shared` places 30 shapes again and again
 * instead of writing one for each component.
 */
export function boardGlb(parts: number, triangles: number, shared = false): ArrayBuffer {
  const file = new GlbWriter();
  const { json } = file;
  const colours = [[0.02, 0.02, 0.02], [0.6, 0.6, 0.62], [0.45, 0.3, 0.12], [0.8, 0.78, 0.7], [0.05, 0.1, 0.3], [0.5, 0.05, 0.04], [0.75, 0.55, 0.1]];
  json.materials = [[0.01, 0.16, 0.06], ...colours].map((c) => ({ pbrMetallicRoughness: { baseColorFactor: [...c, 1] } }));
  json.meshes = [];
  json.nodes = [{ name: 'Board', children: [] }];
  json.scenes = [{ nodes: [0] }];
  json.scene = 0;

  /** A block with rounded sides: rings of points from the bottom to the top. */
  const block = (wide: number, high: number, deep: number, about: number, power: number, material: number): number => {
    const rings = Math.max(2, Math.round(Math.sqrt(about / 4)));
    const around = Math.max(4, Math.round(about / 2 / rings));
    const count = (rings + 1) * (around + 1);
    const [positions, normals, indices] = [new Float32Array(count * 3), new Float32Array(count * 3), new (count < 65535 ? Uint16Array : Uint32Array)(rings * around * 6)];
    const curve = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e;
    let [v, t] = [0, 0];
    for (let r = 0; r <= rings; r++) {
      const up = -Math.PI / 2 + (r / rings) * Math.PI;
      for (let a = 0; a <= around; a++) {
        const turn = (a / around) * 2 * Math.PI;
        const [c, s] = [Math.cos(turn), Math.sin(turn)];
        positions.set([(curve(Math.cos(up), power) * curve(c, power) * wide) / 2, ((curve(Math.sin(up), power) + 1) * high) / 2, (-curve(Math.cos(up), power) * curve(s, power) * deep) / 2], v * 3);
        const n = [curve(Math.cos(up), 2 - power) * curve(c, 2 - power) / wide, curve(Math.sin(up), 2 - power) / high, -curve(Math.cos(up), 2 - power) * curve(s, 2 - power) / deep];
        const length = Math.hypot(...n) || 1;
        normals.set(n.map((x) => x / length), v * 3);
        if (r < rings && a < around) {
          const next = v + around + 1;
          indices.set([v, v + 1, next + 1, v, next + 1, next], t);
          t += 6;
        }
        v++;
      }
    }
    const [min, max] = [[-wide / 2, 0, -deep / 2], [wide / 2, high, deep / 2]];
    return json.meshes.push({ primitives: [{ attributes: { POSITION: file.accessor(positions, 'VEC3', { min, max }), NORMAL: file.accessor(normals, 'VEC3') }, indices: file.accessor(indices, 'SCALAR'), material }] }) - 1;
  };

  const side = 0.16;
  json.nodes[0].children.push(json.nodes.push({ name: 'PCB', mesh: block(side, 0.0016, side, 200, 0.05, 0) }) - 1);
  const rows = Math.ceil(Math.sqrt(parts));
  const cell = (side * 0.94) / rows;
  const kinds: number[] = [];
  for (let i = 0; i < parts; i++) {
    const kind = i % 30;
    const make = () => block(cell * (0.45 + (kind % 5) * 0.09), cell * (0.15 + (kind % 7) * 0.07), cell * (0.4 + (kind % 3) * 0.18), triangles, 0.2 + (kind % 4) * 0.2, 1 + (kind % colours.length));
    const mesh = shared ? (kinds[kind] ??= make()) : make();
    const [column, row] = [i % rows, Math.floor(i / rows)];
    json.nodes[0].children.push(json.nodes.push({ name: `U${i + 1}`, mesh, translation: [(column + 0.5) * cell - side * 0.47, 0.0016, (row + 0.5) * cell - side * 0.47] }) - 1);
  }
  return file.glb();
}
