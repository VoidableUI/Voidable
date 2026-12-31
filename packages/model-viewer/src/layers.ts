// SPDX-License-Identifier: MIT
//
// Which of the parts that `built-height` cuts through can be closed at once: those that are beside each other.

/** Longer chains of parts that reach into each other are broken up: then the first free layer has to do. */
const CHAIN = 64;
/** A box over more cells than this is compared with all others instead of being found through them. */
const WIDE = 64;
/** Comparisons before the rest counts as beside each other: a file made to need more would block the page. */
const MOST = 2e7;

/**
 * The layer of each box `[x0, y0, x1, y1]`, from 1 on. Boxes in one layer do not overlap by more than `slack`. Of two
 * that do, the later one has the higher layer, as long as no more than `chain` boxes in a row reach into each other.
 */
export function layersOf(boxes: Float64Array, slack = 0, chain = CHAIN): Uint32Array {
  const count = boxes.length / 4;
  const layers = new Uint32Array(count);
  let [ax, ay, bx, by] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < boxes.length; i += 4) {
    ax = Math.min(ax, boxes[i]!);
    ay = Math.min(ay, boxes[i + 1]!);
    bx = Math.max(bx, boxes[i + 2]!);
    by = Math.max(by, boxes[i + 3]!);
  }
  const side = Math.min(256, Math.ceil(Math.sqrt(count)));
  const cell = (value: number, low: number, high: number): number => Math.min(side - 1, Math.max(0, Math.floor(((value - low) / (high - low || 1)) * side)));
  /** The boxes of each cell, as linked lists. */
  const heads = new Int32Array(side * side).fill(-1);
  const [next, held]: [number[], number[]] = [[], []];
  const wide: number[] = [];
  let left = MOST;
  for (let i = 0; i < count; i++) {
    const [x0, y0, x1, y1] = [boxes[i * 4]!, boxes[i * 4 + 1]!, boxes[i * 4 + 2]!, boxes[i * 4 + 3]!];
    let highest = 0;
    const taken = new Set<number>();
    const meet = (j: number): void => {
      left--;
      if (boxes[j * 4]! + slack >= x1 || boxes[j * 4 + 2]! - slack <= x0 || boxes[j * 4 + 1]! + slack >= y1 || boxes[j * 4 + 3]! - slack <= y0) return;
      taken.add(layers[j]!);
      highest = Math.max(highest, layers[j]!);
    };
    const [c0, c1, r0, r1] = [cell(x0, ax, bx), cell(x1, ax, bx), cell(y0, ay, by), cell(y1, ay, by)];
    if ((c1 - c0 + 1) * (r1 - r0 + 1) > WIDE) {
      for (let j = 0; j < i && left > 0; j++) meet(j);
      wide.push(i);
    } else {
      for (const j of wide) if (left > 0) meet(j);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const at = r * side + c;
          for (let entry = heads[at]!; entry >= 0 && left > 0; entry = next[entry]!) meet(held[entry]!);
          next.push(heads[at]!);
          heads[at] = held.push(i) - 1;
        }
      }
    }
    let layer = highest + 1;
    if (layer > chain) for (layer = 1; taken.has(layer); ) layer++;
    layers[i] = layer;
  }
  return layers;
}
