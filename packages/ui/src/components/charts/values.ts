/** From a point to the baseline of the value printed above it. */
export const VALUE_RISE = 8;
/** From a point to the top of a value printed below it. */
const VALUE_DROP = 6;
/** Space kept between a value and the middle of a line: half the line, and a pixel. */
const CLEAR = 2;
/** The least space between two values beside each other. */
const APART = 4;
/** Half the size of the dot of a point, with its ring. */
const DOT = 4.5;
/** From one distance to a point that is tried to the next, and the largest, in lines of text. */
const STEP = 4;
const FARTHEST = 3;

type Point = readonly [x: number, y: number];

/** A value to print: its point, and how wide its text is. */
export interface ValueText {
  x: number;
  y: number;
  width: number;
}

export interface ValueSurroundings {
  /** What is drawn, as straight pieces. */
  lines: ReadonlyArray<readonly Point[]>;
  /** The points that have a dot. */
  dots: readonly Point[];
  /** The height of a line of values, and the part of it above the baseline. */
  height: number;
  ascent: number;
  /** Where the texts may be. A text wider than that starts at the left. */
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Where a value goes: the middle of its text, and its baseline from the height of its point. */
export interface ValuePlace {
  x: number;
  dy: number;
  /** Whether the text stands against the left or the right end of the plot. */
  at: 'start' | 'middle' | 'end';
}

interface Box { left: number; right: number; top: number; bottom: number }

/** How much of the piece from `a` to `b` is inside `box`, in pixels; a piece that only touches it has 0. */
function inside([x0, y0]: Point, [x1, y1]: Point, box: Box): number {
  let from = 0;
  let to = 1;
  for (const [at, by, min, max] of [[x0, x1 - x0, box.left, box.right], [y0, y1 - y0, box.top, box.bottom]] as const) {
    if (by === 0) {
      if (at <= min || at >= max) return 0;
      continue;
    }
    const a = (min - at) / by;
    const b = (max - at) / by;
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  return to > from ? (to - from) * Math.hypot(x1 - x0, y1 - y0) : 0;
}

const shared = (a: Box, b: Box) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
const around = (box: Box, by: number): Box => ({ left: box.left - by, right: box.right + by, top: box.top - by, bottom: box.bottom + by });

/**
 * Where the values of a line chart are printed: above their points, and where a line, a dot or another value is in the
 * way there, to the side, below or a little farther away, whichever is nearest. Where no place is free, the one with
 * the least in it. `worst` is how far the value that fared worst is from its usual place, in pixels, or more than any
 * distance where something runs through it.
 */
export function placeValues(texts: readonly ValueText[], s: ValueSurroundings): { places: ValuePlace[]; total: number; worst: number } {
  const taken: Box[] = [];
  let total = 0;
  let worst = 0;
  const pieces = s.lines.flatMap((line) => line.slice(1).map((end, i) => [line[i]!, end] as const));
  const places = texts.map(({ x, y, width }): ValuePlace => {
    const half = width / 2;
    const middle = (at: number) => Math.max(s.left + half, Math.min(s.right - half, at));
    const home = middle(x);
    const near = (from: number, to: number) => to >= x - width - DOT - CLEAR - Math.abs(home - x) && from <= x + width + DOT + CLEAR + Math.abs(home - x);
    const lines = pieces.filter(([a, b]) => near(Math.min(a[0], b[0]), Math.max(a[0], b[0])));
    const dots = s.dots.filter(([at]) => near(at - DOT, at + DOT));
    const others = taken.filter((box) => near(box.left - APART, box.right + APART));

    const aside = half + DOT;
    const centres = [...new Set([x, x - half / 2, x + half / 2, x - aside, x + aside].map(middle))];
    const tries: Array<{ x: number; dy: number; cost: number }> = [];
    for (let away = 0; away <= FARTHEST * s.height; away += STEP) {
      for (const at of centres) {
        const cost = away + Math.abs(at - home) * 0.3;
        tries.push({ x: at, dy: -VALUE_RISE - away, cost }, { x: at, dy: VALUE_DROP + s.ascent + away, cost: cost + 5 });
      }
    }
    tries.sort((a, b) => a.cost - b.cost);

    let best = { x: home, dy: -VALUE_RISE, cost: Infinity };
    let box: Box = boxOf(best);
    function boxOf(t: { x: number; dy: number }): Box {
      const top = y + t.dy - s.ascent;
      return { left: t.x - half, right: t.x + half, top, bottom: top + s.height };
    }
    for (const t of tries) {
      if (t.cost >= best.cost) break;
      const tried = boxOf(t);
      if (tried.top < s.top || tried.bottom > s.bottom) continue;
      const wide = around(tried, CLEAR);
      let cost = t.cost;
      for (const [a, b] of lines) {
        const through = inside(a, b, wide);
        if (through > 0) cost += 200 + through * 10;
      }
      for (const [dx, dy] of dots) if (shared(tried, { left: dx - DOT, right: dx + DOT, top: dy - DOT, bottom: dy + DOT }) > 0) cost += 200;
      for (const other of others) {
        const both = shared({ ...tried, left: tried.left - APART, right: tried.right + APART }, other);
        if (both > 0) cost += 100 + both;
      }
      if (cost < best.cost) {
        best = { ...t, cost };
        box = tried;
      }
    }
    taken.push(box);
    const cost = Number.isFinite(best.cost) ? best.cost : 0;
    total += cost;
    worst = Math.max(worst, cost);
    const at = best.x - half <= s.left + 0.01 ? 'start' : best.x + half >= s.right - 0.01 ? 'end' : 'middle';
    return { x: at === 'start' ? s.left : at === 'end' ? s.right : best.x, dy: best.dy, at };
  });
  return { places, total, worst };
}
