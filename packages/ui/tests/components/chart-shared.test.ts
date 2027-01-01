// Shared chart code without a layout: the value scale, labels that move apart, and the curve.
import { describe, it, expect } from 'vitest';
import { fitScale } from '../../src/components/charts/scale.js';
import { spreadLabels } from '../../src/components/charts/axis.js';
import { smoothLinePath } from '../../src/components/charts/shape.js';

/** Repeatable pseudo-random numbers in [0, 1). */
function random(seed: number): () => number {
  return () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
}

/**
 * The tests with thousands of rounds compare plain numbers, collect what breaks a rule and call `expect` once: tens of
 * thousands of `expect` calls run into the time limit on a busy machine. They write `!(a <= b)`, so that NaN is broken too.
 * Only the first ten are printed: a rule that breaks in every round would fill the log with megabytes.
 */
function expectNone(broken: readonly string[]): void {
  expect(broken.slice(0, 10), `${broken.length} broken, the first: ${broken[0]}`).toEqual([]);
}

describe('ChartScaleFitsData', () => {
  it.each([
    [[5.2, 1.5], 5, [0, 2, 4, 6]],
    [[1, 3, 2, 5], 5, [0, 2, 4, 6]],
    [[0.04, 0.012], 5, [0, 0.01, 0.02, 0.03, 0.04]],
    [[7, 7, 7], 5, [0, 2, 4, 6, 8]],
    [[-3, -8], 5, [-8, -6, -4, -2, 0]],
    [[-40, 100], 5, [-50, 0, 50, 100]],
    [[41000, 12000], 2, [0, 40000]],
    [[0, 0], 5, [0, 0.5, 1]],
    [[], 5, [0, 0.5, 1]],
    [[NaN, Infinity, 3], 5, [0, 1, 2, 3]],
  ])('%j with room for %i intervals', (values, count, ticks) => {
    expect(fitScale(values, count).ticks).toEqual(ticks);
  });

  it('holds the data, and the data takes at least 60% of it, whatever its size and sign', () => {
    const next = random(7);
    const broken: string[] = [];
    for (let i = 0; i < 5000; i++) {
      const size = 10 ** (next() * 16 - 8);
      const values = Array.from({ length: 1 + Math.floor(next() * 5) }, () => (next() - (i % 3) / 2) * size);
      const { min, max, ticks } = fitScale(values, 1 + (i % 5));
      const low = Math.min(0, ...values);
      const high = Math.max(0, ...values);
      const slack = (max - min) * 1e-6;
      const share = (high - low) / (max - min);
      const input = `fitScale(${JSON.stringify(values)}, ${1 + (i % 5)})`;
      if (!(min <= low + slack)) broken.push(`${input}: min ${min} is above the data`);
      if (!(max >= high - slack)) broken.push(`${input}: max ${max} is below the data`);
      if (!(share >= 0.6 - 1e-6)) broken.push(`${input}: the data takes ${share} of the scale`);
      if (!ticks.includes(0)) broken.push(`${input}: no tick at 0 in ${JSON.stringify(ticks)}`);
      if (!(ticks.length <= 6)) broken.push(`${input}: ${ticks.length} ticks`);
    }
    expectNone(broken);
  });
});

describe('LatestValuesDoNotOverlap', () => {
  it.each([
    [[50, 100], [50, 100]],
    [[50, 54], [44.5, 59.5]],
    [[54, 50], [59.5, 44.5]],
    [[50, 50, 50], [35, 50, 65]],
    [[2, 3], [0, 15]],
    [[198, 199, 100], [185, 200, 100]],
    [[40, 52, 75], [38.5, 53.5, 75]],
  ])('%j', (ys, expected) => {
    expect(spreadLabels(ys, 15, 0, 200)).toEqual(expected);
  });

  it('keeps every gap and the order, inside the plot', () => {
    const next = random(11);
    const broken: string[] = [];
    for (let i = 0; i < 2000; i++) {
      const ys = Array.from({ length: 6 }, () => next() * 100);
      const out = spreadLabels(ys, 15, 0, 100);
      const order = ys.map((_, k) => k).sort((a, b) => ys[a]! - ys[b]!).map((k) => out[k]!);
      const input = `spreadLabels(${JSON.stringify(ys)}, 15, 0, 100)`;
      if (!(order[0]! >= -1e-9)) broken.push(`${input}: the first label is at ${order[0]}`);
      if (!(order[5]! <= 100 + 1e-9)) broken.push(`${input}: the last label is at ${order[5]}`);
      order.slice(1).forEach((y, k) => {
        if (!(y - order[k]! >= 15 - 1e-9)) broken.push(`${input}: labels at ${order[k]} and ${y}`);
      });
    }
    expectNone(broken);
  });
});

describe('CurveStaysWithinItsPoints', () => {
  it('has control points between the two points they join', () => {
    const next = random(3);
    const broken: string[] = [];
    for (let i = 0; i < 2000; i++) {
      const points = Array.from({ length: 8 }, (_, k): [number, number] => [k * 20, next() < 0.3 ? 50 : next() * 200]);
      const curves = smoothLinePath(points).split(' C ').slice(1).map((c) => c.split(' ').map(Number));
      const input = `smoothLinePath(${JSON.stringify(points)})`;
      if (curves.length !== 7) {
        broken.push(`${input}: ${curves.length} curves`);
        continue;
      }
      curves.forEach(([, y1, , y2], k) => {
        const [low, high] = [points[k]![1], points[k + 1]![1]].sort((a, b) => a - b) as [number, number];
        for (const y of [y1!, y2!]) {
          if (!(y >= low - 0.011 && y <= high + 0.011)) {
            broken.push(`${input}: curve ${k} has a control point at ${y}, not between ${low} and ${high}`);
          }
        }
      });
    }
    expectNone(broken);
  });
});
