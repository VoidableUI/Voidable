// Shared chart code without a layout: the value scale, labels that move apart, and the curve.
import { describe, it, expect } from 'vitest';
import { fitScale } from '../../src/components/charts/scale.js';
import { spreadLabels } from '../../src/components/charts/axis.js';
import { smoothLinePath } from '../../src/components/charts/shape.js';

/** Repeatable pseudo-random numbers in [0, 1). */
function random(seed: number): () => number {
  return () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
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
    for (let i = 0; i < 5000; i++) {
      const size = 10 ** (next() * 16 - 8);
      const values = Array.from({ length: 1 + Math.floor(next() * 5) }, () => (next() - (i % 3) / 2) * size);
      const { min, max, ticks } = fitScale(values, 1 + (i % 5));
      const low = Math.min(0, ...values);
      const high = Math.max(0, ...values);
      const slack = (max - min) * 1e-6;
      expect(min).toBeLessThanOrEqual(low + slack);
      expect(max).toBeGreaterThanOrEqual(high - slack);
      expect((high - low) / (max - min), JSON.stringify(values)).toBeGreaterThanOrEqual(0.6 - 1e-6);
      expect(ticks).toContain(0);
      expect(ticks.length).toBeLessThanOrEqual(6);
    }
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
    for (let i = 0; i < 2000; i++) {
      const ys = Array.from({ length: 6 }, () => next() * 100);
      const out = spreadLabels(ys, 15, 0, 100);
      const order = ys.map((_, k) => k).sort((a, b) => ys[a]! - ys[b]!).map((k) => out[k]!);
      expect(order[0]).toBeGreaterThanOrEqual(-1e-9);
      expect(order[5]).toBeLessThanOrEqual(100 + 1e-9);
      order.slice(1).forEach((y, k) => expect(y - order[k]!).toBeGreaterThanOrEqual(15 - 1e-9));
    }
  });
});

describe('CurveStaysWithinItsPoints', () => {
  it('has control points between the two points they join', () => {
    const next = random(3);
    // Collected and compared once: an expect() for each of the 56,000 bounds takes seconds on a busy machine.
    const outside: string[] = [];
    for (let i = 0; i < 2000; i++) {
      const points = Array.from({ length: 8 }, (_, k): [number, number] => [k * 20, next() < 0.3 ? 50 : next() * 200]);
      const curves = smoothLinePath(points).split(' C ').slice(1).map((c) => c.split(' ').map(Number));
      expect(curves).toHaveLength(7);
      curves.forEach(([, y1, , y2], k) => {
        const [low, high] = [points[k]![1], points[k + 1]![1]].sort((a, b) => a - b) as [number, number];
        for (const y of [y1!, y2!]) if (!(y >= low - 0.011 && y <= high + 0.011)) outside.push(`curve ${i}, part ${k}: ${y} is not in ${low} to ${high}`);
      });
    }
    expect(outside).toEqual([]);
  });
});
