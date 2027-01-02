import { describe, expect, it } from 'vitest';
import { placeValues, type ValueSurroundings } from '../../src/components/charts/values.js';
import { smoothLinePath, smoothLinePoints } from '../../src/components/charts/shape.js';

const room: Omit<ValueSurroundings, 'lines'> = { dots: [], height: 14, ascent: 11, left: 0, right: 200, top: 0, bottom: 200 };
const place = (line: Array<[number, number]>, width: number, index: number, more: Partial<ValueSurroundings> = {}) =>
  placeValues(line.map(([x, y]) => ({ x, y, width })), { ...room, lines: [line], ...more }).places[index]!;

describe('placeValues', () => {
  it('leaves a value with nothing in its way centred above its point', () => {
    expect(place([[0, 100], [100, 50], [200, 100]], 20, 1)).toEqual({ x: 100, dy: -8, at: 'middle' });
  });
  it('puts the value of a dip below it', () => {
    expect(place([[0, 50], [100, 100], [200, 50]], 60, 1).dy).toBeGreaterThan(0);
  });
  it('moves a value on a slope to the free side', () => {
    expect(place([[0, 150], [100, 100], [200, 50]], 30, 1)).toMatchObject({ dy: -8 });
    expect(place([[0, 150], [100, 100], [200, 50]], 30, 1).x).toBeLessThan(100);
    expect(place([[0, 50], [100, 100], [200, 150]], 30, 1).x).toBeGreaterThan(100);
  });
  it('keeps the two ends inside', () => {
    const line: Array<[number, number]> = [[0, 100], [200, 100]];
    expect(place(line, 40, 0)).toEqual({ x: 0, dy: -8, at: 'start' });
    expect(place(line, 40, 1)).toEqual({ x: 200, dy: -8, at: 'end' });
  });
  it('says so where there is no free place, and still gives one', () => {
    const wall = Array.from({ length: 100 }, (_, i): [number, number] => [i * 2, i % 2 ? 0 : 200]);
    const { places, worst } = placeValues([{ x: 100, y: 100, width: 40 }], { ...room, lines: [wall] });
    expect(places).toHaveLength(1);
    expect(worst).toBeGreaterThan(200);
  });
  it('takes little time for many points', () => {
    const line = Array.from({ length: 500 }, (_, i): [number, number] => [i * 2, 100 + 80 * Math.sin(i)]);
    const start = performance.now();
    placeValues(line.map(([x, y]) => ({ x, y, width: 20 })), { ...room, right: 1000, lines: [smoothLinePoints(line)] });
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe('smoothLinePoints', () => {
  it('goes through the points of the curve it stands for', () => {
    const line: Array<[number, number]> = [[0, 0], [30, 90], [60, 10], [90, 10]];
    const pieces = smoothLinePoints(line);
    for (const point of line) expect(pieces).toContainEqual(point);
    expect(smoothLinePath(line).match(/C/g)).toHaveLength(3);
    for (const [, y] of pieces) expect(y >= 0 && y <= 90).toBe(true);
  });
});
