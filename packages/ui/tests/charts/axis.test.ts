import { describe, it, expect } from 'vitest';
import { EDGE, LABEL_GAP, placeLabels, plotArea, thinTicks, tickCount } from '../../src/components/charts/axis.js';

describe('plotArea', () => {
  it('uses fixed margins until the labels are measured', () => {
    expect(plotArea(600, 220, null)).toEqual({ width: 600, height: 220, top: 16, left: 40, innerWidth: 544, innerHeight: 172 });
  });

  it('fits the left margin to the widest Y label', () => {
    expect(plotArea(416, 220, { x: [], y: [7, 51.2, 30] }).left).toBe(52 + LABEL_GAP + EDGE);
  });

  it('keeps a least left margin for short Y labels', () => {
    expect(plotArea(416, 220, { x: [], y: [7] }).left).toBe(24);
  });

  it('makes room for half of the first and the last X label at the ends of a line', () => {
    const plot = plotArea(416, 220, { x: [80, 20, 60], y: [10] });
    expect(plot.left).toBe(40 + EDGE);
    expect(plot.width - plot.left - plot.innerWidth).toBe(30 + EDGE);
  });

  it('gives a long X label no more than an eighth of the width', () => {
    const plot = plotArea(400, 220, { x: [300, 300], y: [10] });
    expect(plot.left).toBe(50);
    expect(plot.innerWidth).toBe(300);
  });

  it('needs no extra room where the bands hold the labels', () => {
    const plot = plotArea(416, 220, { x: [60, 60, 60], y: [10] }, 3);
    expect(plot.left).toBe(24);
    expect(plot.width - plot.left - plot.innerWidth).toBe(16);
  });

  it('never has a negative size', () => {
    const plot = plotArea(20, 10, { x: [], y: [40] });
    expect(plot.innerWidth).toBe(0);
    expect(plot.innerHeight).toBe(0);
  });
});

describe('tickCount', () => {
  it('is five from the default height up, and fewer in a low chart', () => {
    expect([400, 220, 168, 120, 96, 40].map(tickCount)).toEqual([5, 5, 5, 3, 2, 1]);
  });
});

describe('thinTicks', () => {
  it('keeps zero and every second, third, ... tick from there', () => {
    expect(thinTicks([0, 1, 2, 3, 4], 30, 24)).toEqual([true, true, true, true, true]);
    expect(thinTicks([0, 1, 2, 3, 4], 20, 24)).toEqual([true, false, true, false, true]);
    expect(thinTicks([-1, 0, 1, 2], 20, 24)).toEqual([false, true, false, true]);
  });
});

describe('placeLabels', () => {
  const labels = (n: number) => Array.from({ length: n }, (_, i) => `L${i}`);
  const evenly = (n: number, from: number, to: number) => Array.from({ length: n }, (_, i) => from + ((to - from) * i) / (n - 1));
  const indexes = (placed: Array<{ index: number }>) => placed.map((p) => p.index);

  it('draws every label on its centre while nothing is measured', () => {
    expect(placeLabels(['a', 'b'], [0, 300], null, 300)).toEqual([{ index: 0, x: 0 }, { index: 1, x: 300 }]);
  });

  it('draws every label when they fit', () => {
    expect(indexes(placeLabels(labels(5), evenly(5, 40, 400), Array(5).fill(30), 416))).toEqual([0, 1, 2, 3, 4]);
  });

  it('draws every nth label, the smallest n that fits', () => {
    // 12 labels 30 apart, each needing 40 + 8: every second one.
    const placed = placeLabels(labels(12), evenly(12, 40, 370), Array(12).fill(40), 416);
    expect(indexes(placed)).toEqual([0, 2, 4, 6, 8, 10]);
  });

  it('leaves at least the gap between neighbours of different widths', () => {
    const widths = Array.from({ length: 30 }, (_, i) => 20 + (i % 4) * 15);
    const placed = placeLabels(labels(30), evenly(30, 40, 304), widths, 320);
    expect(placed.length).toBeGreaterThan(1);
    placed.slice(1).forEach((p, i) => {
      const q = placed[i]!;
      expect(p.x - widths[p.index]! / 2 - (q.x + widths[q.index]! / 2)).toBeGreaterThanOrEqual(LABEL_GAP);
    });
  });

  it('moves a label that would leave the drawing inwards', () => {
    const placed = placeLabels(['first', 'last'], [40, 380], [100, 100], 400);
    expect(placed).toEqual([{ index: 0, x: 50 + EDGE }, { index: 1, x: 350 - EDGE }]);
  });

  it('skips empty labels without counting them', () => {
    const placed = placeLabels(['Mon', '', '', 'Thu', '', '', 'Sun'], evenly(7, 40, 220), [30, 0, 0, 30, 0, 0, 30], 260);
    expect(indexes(placed)).toEqual([0, 3, 6]);
  });

  it('draws one label when no two fit', () => {
    expect(indexes(placeLabels(labels(3), [40, 50, 60], [90, 90, 90], 100))).toEqual([0]);
  });
});
