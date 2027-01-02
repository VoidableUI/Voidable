// The page's own words for a value: which of them wins, and what is left to the chart.
import { describe, it, expect, vi } from 'vitest';
import { OwnTexts, axisWords, drawn, ownText, seriesWords } from '../../src/components/charts/words.js';

const hours = (v: number) => `${v} h`;

describe('ChartValueWords', () => {
  it.each([
    ['a text beside the value wins over the function', hours, '', 2, 'two hours', 'two hours'],
    ['the function writes the others', hours, '', 2, null, '2 h'],
    ['an empty text is no text', hours, '', 2, ' ', '2 h'],
    ['zero is a value', hours, 'Not known yet', 0, undefined, '0 h'],
    ['a missing value has its own words', hours, 'Not known yet', null, undefined, 'Not known yet'],
    ['a text beside a missing value wins', null, 'Not known yet', null, 'Later', 'Later'],
    ['without words the chart writes the value', null, '', 2, undefined, null],
    ['without words the chart writes the dash', hours, '', null, undefined, null],
    ['a number among the texts is no text', hours, '', 2, 5, '2 h'],
    ['an empty result leaves the number', () => '', '', 2, undefined, null],
  ] as const)('%s', (_, formatValue, missingText, value, text, expected) => {
    expect(ownText({ formatValue, missingText }, value, text)).toBe(expected);
  });

  it('never hands a missing value to the function', () => {
    const formatValue = vi.fn(hours);
    expect(seriesWords({ formatValue, missingText: '?' }, [{ values: [1, null, NaN] }, { values: [2] }])).toEqual([['1 h', '?', '?'], ['2 h', '?', '?']]);
    expect(formatValue.mock.calls).toEqual([[1], [2]]);
  });

  it('makes the words once for the same data and properties', () => {
    const make = vi.fn(() => ['a']);
    const texts = new OwnTexts<string[]>();
    const data = {};
    expect(texts.get([data, hours, ''], make)).toBe(texts.get([data, hours, ''], make));
    expect(make).toHaveBeenCalledTimes(1);
    texts.get([data, hours, '?'], make);
    expect(make).toHaveBeenCalledTimes(2);
  });

  it('writes the axis only with a function of its own', () => {
    expect(axisWords(null, [0, 1], ['0', '1'])).toEqual(['0', '1']);
    expect(axisWords((t) => (t ? hours(t) : ''), [0, 1], ['0', '1'])).toEqual(['0', '1 h']);
  });

  it('isolates only words written from the right', () => {
    expect(drawn('1 h 22 min')).toBe('1 h 22 min');
    expect(drawn('1 שעה')).toBe('\u20681 שעה\u2069');
  });
});
