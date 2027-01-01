import { describe, it, expect } from 'vitest';
import { SlantedLabels, slantLabels, type SlantOptions } from '../../src/components/charts/slant.js';
import { countsFromLast } from '../../src/components/charts/names.js';

const days = (from: number, count: number) => Array.from({ length: count }, (_, i) => `Dec ${from + i}`);
const sizes = (labels: string[], each = 7) => ({ x: labels.map((l) => l.length * each), y: [30], xHeight: 14 });
const options = (labels: string[], more: Partial<SlantOptions> = {}): SlantOptions => ({ width: 760, height: 220, count: labels.length, bands: true, locale: 'en', ...more });

describe('countsFromLast', () => {
  it.each([
    [['Dec 30', 'Dec 31', 'Jan 1']], [['Mon', 'Tue', 'Wed']], [['2026-12-30', '2026-12-31']], [['30. Dez.', '31. Dez.']], [['12/30', '12/31']],
    [['Dec 30, 11 PM', 'Dec 31, 1 AM']], [['2026-12-30 23:00', '2026-12-31 00:00']],
  ])('%j: dates, from the last', (labels) => expect(countsFromLast(labels, 'de')).toBe(true));
  it.each([
    [['00:00', '01:00', '02:00']], [['11:00 PM', '12:00 AM']], [['11 PM', '12 AM']], [['9 Uhr', '10 Uhr', '11 Uhr']], [['10', '20', '30']], [['Week 1', 'Week 2', 'Week 3']],
  ])('%j: times and numbers, from the first', (labels) => expect(countsFromLast(labels, 'de')).toBe(false));
});

describe('slantLabels', () => {
  const shown = (count: number, width: number, line = 14) => {
    const labels = days(1, count);
    return slantLabels(labels, { ...sizes(labels), xHeight: line }, options(labels, { width, height: 400 }))!.shown;
  };
  it('shows every second label while the points are 24px apart, otherwise every third, fourth, ...', () => {
    expect(shown(30, 760).slice(-3)).toEqual([25, 27, 29]);
    expect(shown(30, 390).slice(-3)).toEqual([23, 26, 29]);
    expect(shown(90, 760).slice(-3)).toEqual([81, 85, 89]);
  });
  it('puts larger text further apart', () => {
    const pitch = (line: number) => { const s = shown(30, 390, line); return s[1]! - s[0]!; };
    expect(pitch(32)).toBeGreaterThan(pitch(14));
  });
  it('gives up where the plot would get under half of the height', () => {
    const labels = days(1, 30);
    expect(slantLabels(labels, sizes(labels), options(labels, { height: 90 }))).toBeNull();
  });
});

describe('SlantedLabels', () => {
  const fit = (s: SlantedLabels, labels: string[], more: Partial<SlantOptions> = {}) => {
    const widths = sizes(labels);
    return s.fit(labels, widths, widths, options(labels, more)) !== null;
  };
  it('stays slanted while a day is added and another one leaves, and looks anew at other data or another width', () => {
    const s = new SlantedLabels();
    const width = 410;
    expect(fit(new SlantedLabels(), days(1, 7), { width })).toBe(false);
    expect(fit(s, days(4, 8), { width })).toBe(true);
    expect(fit(s, days(2, 7), { width })).toBe(true);
    expect(fit(s, days(1, 7), { width })).toBe(true);
    expect(fit(s, days(1, 7), { width: 411 })).toBe(false);
    expect(fit(s, days(1, 30), { width })).toBe(true);
    expect(fit(s, days(1, 7), { width })).toBe(false);
  });
  it('leaves names alone', () => {
    const names = ['Svalbard', 'Kiruna', 'Punta Arenas', 'Hartebeesthoek', 'Troll'];
    expect(fit(new SlantedLabels(), names, { width: 200 })).toBe(false);
  });
});
