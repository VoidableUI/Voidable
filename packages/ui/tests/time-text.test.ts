import { describe, it, expect } from 'vitest';
import { minutesOf, timeOf, timesOfDay, TimeText } from '../src/time-text.js';

const at = (time: string) => minutesOf(time)!;

describe('minutesOf and timeOf', () => {
  it('read and write HH:MM, and drop the seconds a server writes', () => {
    expect(minutesOf('00:00')).toBe(0);
    expect(minutesOf('23:59')).toBe(1439);
    expect(minutesOf('08:15:30')).toBe(495);
    expect(timeOf(495)).toBe('08:15');
  });

  it('take nothing else', () => {
    for (const text of ['', '8:15', '24:00', '08:60', '0815', '08:15 PM', 'now']) expect(minutesOf(text), text).toBeNull();
  });
});

describe('timesOfDay', () => {
  it('counts from midnight and leaves out what is outside the range', () => {
    expect(timesOfDay(30, null, null)).toHaveLength(48);
    expect(timesOfDay(30, at('09:10'), at('10:30')).map(timeOf)).toEqual(['09:30', '10:00', '10:30']);
  });

  it('is every 30 minutes for a step that is not a number of minutes', () => {
    for (const step of [0, -5, NaN, 0.5]) expect(timesOfDay(step, null, null)).toHaveLength(48);
  });
});

describe('TimeText', () => {
  it('takes the clock of the locale unless one is asked for', () => {
    expect(new TimeText('en-US').cycle).toBe('h12');
    expect(new TimeText('de-DE').cycle).toBe('h23');
    expect(new TimeText('en-US', 'h23').show(at('20:45'))).toBe('20:45');
    expect(new TimeText('de-DE', 'h12').cycle).toBe('h12');
  });

  it('writes midnight and noon', () => {
    const twelve = new TimeText('en-US', 'h12');
    expect([twelve.show(0), twelve.show(720)]).toEqual(['12:00 AM', '12:00 PM']);
    expect(new TimeText('en-GB').show(0)).toBe('00:00');
    expect(new TimeText('de-DE').show(at('08:45'))).toBe('08:45');
    expect(new TimeText('de-DE', 'h12').show(at('20:45'))).toBe('8:45 PM');
  });

  it.each(['h12', 'h23'] as const)('reads what people type with the %s clock', (cycle) => {
    const text = new TimeText('en-US', cycle);
    const typed: Record<string, string | null> = {
      '8:45': '08:45', '845': '08:45', '8.45': '08:45', '0845': '08:45', '8': '08:00', ' 8:45 ': '08:45',
      '8:45 pm': '20:45', '8:45PM': '20:45', '8:45 p.m.': '20:45', '8p': '20:00', '8a': '08:00', '845p': '20:45',
      '20:45': '20:45', '2045': '20:45', '20:45 pm': '20:45', '20h45': '20:45',
      '12 am': '00:00', '12 pm': '12:00', '12:30': '12:30', '0:15': '00:15', '00:00': '00:00',
      '': null, '24:00': null, '8:60': null, '8:4': null, '20:45 am': null, 'noonish': null, '8:45 xm': null, '12345': null, '-8:45': null,
    };
    for (const [input, value] of Object.entries(typed)) {
      const read = text.read(input);
      expect(read === null ? null : timeOf(read), `"${input}"`).toBe(value);
    }
  });

  it.each(['en-US', 'de-DE', 'fr-CA', 'es-ES', 'ar-EG', 'he-IL', 'ko-KR', 'zh-TW', 'bg-BG', 'hi-IN', 'fa-IR'])('reads back what it writes in %s', (locale) => {
    for (const cycle of ['h12', 'h23'] as const) {
      const text = new TimeText(locale, cycle);
      for (let t = 0; t < 1440; t += 45) expect(text.read(text.show(t)), `${cycle} ${text.show(t)}`).toBe(t);
    }
  });
});
