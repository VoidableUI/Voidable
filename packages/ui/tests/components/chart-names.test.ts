// SPDX-License-Identifier: MIT
import { describe, it, expect } from 'vitest';
import { fitNames, isSequence } from '../../src/components/charts/names.js';

const LOCALES = ['en-US', 'en-GB', 'de', 'fr', 'es', 'pt-BR', 'it', 'nl', 'sv', 'pl', 'cs', 'ru', 'uk', 'tr', 'el', 'he', 'ar', 'ar-EG', 'es-MX', 'hi', 'th', 'vi', 'id', 'ja', 'ko', 'zh-CN', 'fi', 'hu', 'ro'];
const FORMATS: Intl.DateTimeFormatOptions[] = [
  { month: 'short' }, { month: 'long' }, { weekday: 'short' }, { weekday: 'long' }, { month: 'short', day: 'numeric' }, { month: 'long', day: 'numeric' },
  { month: 'short', year: 'numeric' }, { weekday: 'short', day: 'numeric' }, { dateStyle: 'short' }, { dateStyle: 'medium' }, { dateStyle: 'long' }, { hour: 'numeric' }, { timeStyle: 'short' },
];

describe('isSequence', () => {
  it.each(LOCALES)('takes the dates and times %s writes for a sequence', (locale) => {
    const missed: string[] = [];
    for (const options of FORMATS) {
      const format = new Intl.DateTimeFormat(locale, options);
      for (const [name, date] of Object.entries({
        hours: (i: number) => new Date(2026, 2, 3, i * 3), days: (i: number) => new Date(2026, 11, 27 + i), fortnights: (i: number) => new Date(2026, 0, 3 + i * 14), months: (i: number) => new Date(2026, i + 1, 0),
      })) {
        const labels = Array.from({ length: 8 }, (_, i) => format.format(date(i)));
        if (new Set(labels).size > 1 && !isSequence(labels, locale)) missed.push(`${name}: ${labels.join(' | ')}`);
      }
    }
    expect(missed).toEqual([]);
  });

  it.each([
    ['00:00', '03:00', '06:00'], ['2026-12-30', '2026-12-31', '2027-01-01'], ['10', '20', '30'], ['-0.5', '0', '0.5'], ['2019', '2020', '2021'], ['0–10', '10–20'], ['18-24', '25-34', '35-64'], ['2026-12-28', '2026-12-31', '2027-02-01'], ['28/12', '31/12', '09/01'], ['Week 1', 'Week 2', 'Week 3'], ['W51', 'W52', 'W1', 'W2'],
    ['Q3 2025', 'Q4 2025', 'Q1 2026'], ['Day 3', 'Day 2', 'Day 1'], ['Jan', 'Feb', 'Sept'], ['Mon', 'Tues', 'Thurs'], ['12 AM', '6 AM', '12 PM'], ['12:30pm', '1:15pm', '9:00am'], ['3 Jan, 09:00', '9 Jan, 11:30'], ['Jan', '', '', 'Apr'], ['2026-01-31T00:00Z', '2026-02-01T00:00Z'],
    ['اليوم ١', 'اليوم ٢', 'اليوم ٣'],
  ])('%s, %s, ... is a sequence', (...labels) => expect(isSequence(labels, 'en')).toBe(true));

  it.each([
    ['Svalbard', 'Kiruna', 'Troll'], ['SVB1', 'SVB2', 'TOS1'], ['p50', 'p75', 'p90', 'p99'], ['Store 57', 'Store 102', 'Store 3'], ['Team A', 'Team B'], ['Monaco', 'Marseille'], ['May', 'June', 'Robert'], ['Mon', 'Tue', 'Total'], ['404', '500', '503'], ['1024', '4096'], ['2019', '2022'], ['10.0.0.1', '10.0.0.2', '10.0.0.3'], ['1.2.3', '1.2.4', '1.2.5'], ['1/2', '1/4', '1/8'], ['T1', 'T4', 'T9'], ['00:00', '12:00', 'All day'],
    ['سفالبارد', 'كيرونا', 'ترول'], ['--', '--'],
  ])('%s, %s, ... are names', (...labels) => expect(isSequence(labels, 'en')).toBe(false));
});

describe('fitNames', () => {
  const measure = (texts: readonly string[]) => texts.map((t) => [...t.replace(/[\u200f\u0301]/g, '')].length * 7);
  const fit = (names: string[], width: number, most = 2) => {
    const pitch = width / names.length;
    return fitNames(names, names.map((_, i) => pitch * (i + 0.5)), measure(names), width, most, measure);
  };

  it('breaks at spaces first, where the lines are most alike, and leaves a name that fits alone', () => {
    expect(fit(['Punta Arenas', 'Troll', 'North of the river'], 300)).toEqual([['Punta Arenas'], ['Troll'], ['North of', 'the river']]);
    expect(fit(['Punta Arenas', 'Troll', 'Kiruna'], 210)).toEqual([['Punta', 'Arenas'], ['Troll'], ['Kiruna']]);
  });
  it('shortens what no break makes fit, and gives a long name the room of a short one beside it', () => {
    expect(fit(['Hartebeesthoek', 'Hartebeesthoek'], 140)).toEqual([['Hartebe…'], ['Hartebe…']]);
    expect(fit(['Hartebeesthoek', 'A'], 140)![0]![0]!.length).toBeGreaterThan(7);
    expect(fit(['Hartebeesthoek North', 'Hartebeesthoek South'], 140)).toEqual([['Hartebe…', 'North'], ['Hartebe…', 'South']]);
  });
  it('shows the last word of names that would look the same, and leaves the others as they are', () => {
    expect(fit(['Production server east', 'Production server west', 'Customer support desk'], 210)).toEqual([['Product…', 'east'], ['Product…', 'west'], ['Customer', 'support…']]);
    expect(fit(['Production server east', 'Production server east'], 140)).toEqual([['Product…', 'server…'], ['Product…', 'server…']]);
  });
  it('shows the first word that differs where the last is the same too', () => {
    expect(fit(['Production east rack one', 'Production easterly rack one'], 140)).toEqual([['Product…', 'east ra…'], ['Product…', 'easterl…']]);
    expect(fit(['Production server east one', 'Production server west one'], 140)).toEqual([['Product…', 'east'], ['Product…', 'west']]);
    expect(fit(['Production server east one', 'Production server west one', 'Production server east two'], 210)).toEqual([['Product…', 'east'], ['Product…', 'west'], ['Product…', 'two']]);
  });
  it('tells a name apart from one that showed the same word already', () => {
    expect(fit(['Production server east', 'Production server west', 'Production east'], 210)).toEqual([['Product…', 'server'], ['Product…', 'west'], ['Product…', 'east']]);
  });
  it('shortens the word that differs where it is too long, and leaves alike what no word of the second line tells apart', () => {
    expect(fit(['Production server northeast', 'Production server southwest'], 140)).toEqual([['Product…', 'northea…'], ['Product…', 'southwe…']]);
    expect(fit(['Productivity east', 'Productionline east'], 140)).toEqual([['Product…', 'east'], ['Product…', 'east']]);
    expect(fit(['Production server east', 'Production server west'], 140, 1)).toEqual([['Product…'], ['Product…']]);
  });
  it('shows the word that differs of names that run to the left', () => {
    expect(fit(['هارتبيستهوك المحطة الأرضية شرقية', 'هارتبيستهوك المحطة الأرضية غربية'], 140)!.map(([, second]) => second)).toEqual(['شرقية', 'غربية']);
  });
  it('measures nothing more where no two names look the same', () => {
    let calls = 0;
    const names = ['Production server east', 'Customer support desk'];
    fitNames(names, [35, 105], measure(names), 140, 2, (texts) => (calls++, measure(texts)));
    expect(calls).toBe(2);
  });
  it('stays in one line where there is no room for a second', () => {
    expect(fit(['Punta Arenas', 'Punta Arenas'], 140, 1)).toEqual([['Punta A…'], ['Punta A…']]);
  });
  it('gives up where not even a few letters fit, and takes no line for an empty label', () => {
    expect(fit(Array(10).fill('Hartebeesthoek'), 300)).toBeNull();
    expect(fit(['Kiruna', '', 'Troll'], 300)).toEqual([['Kiruna'], [], ['Troll']]);
  });
  it('cuts between whole characters, and marks a text that runs to the left', () => {
    expect(fit(['e\u0301'.repeat(16), 'x'], 100)![0]![0]).toMatch(/^(e\u0301)+…$/);
    expect(fit(['هارتبيستهوك', 'هارتبيستهوك'], 140)![0]![0]).toMatch(/…\u200f$/);
  });
});
