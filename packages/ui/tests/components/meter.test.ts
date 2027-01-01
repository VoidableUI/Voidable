// @vitest-environment happy-dom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import '../../src/components/meter.js';
import type { VoidMeter } from '../../src/components/meter.js';
import '../../src/messages/fr.js';
import { mount, settle } from '../helpers/chart.js';

const DEV_KEY = Symbol.for('voidable.dev');
const report = vi.fn();
const TWO = { segments: [{ name: 'Spent', value: 1640 }, { name: 'This desk', value: 640 }] };
const make = (props: Record<string, unknown>) => mount<VoidMeter>('void-meter', props);
const parts = (el: Element) => [...el.querySelectorAll<HTMLElement>('.void-meter-part')];
const share = (el: HTMLElement) => Number(el.style.getPropertyValue('--_void-meter-share'));
const legend = (el: Element) => [...el.querySelectorAll('.void-meter-item')].map((i) => [...i.querySelectorAll('span, b')].map((t) => t.textContent));
const spoken = (el: Element) => el.getAttribute('aria-valuetext');

beforeEach(() => {
  report.mockClear();
  (globalThis as any)[DEV_KEY] = { report };
  document.documentElement.lang = 'en';
});
afterEach(() => {
  document.documentElement.removeAttribute('lang');
  delete (globalThis as any)[DEV_KEY];
  document.body.innerHTML = '';
});

describe('VoidMeter', () => {
  it('draws the parts, the rest and the legend', async () => {
    const el = await make({ data: TWO, max: 3000, unit: '$' });
    expect(parts(el).map(share).map(Math.round)).toEqual([55, 21]);
    expect(share(el.querySelector('.void-meter-rest')!)).toBeCloseTo(24);
    expect(legend(el)).toEqual([['Spent', '$1,640'], ['This desk', '$640']]);
  });

  it('is one meter that says every part and what is left', async () => {
    const el = await make({ data: TWO, max: 3000, unit: '$' });
    expect(el.getAttribute('role')).toBe('meter');
    expect(['min', 'max', 'now'].map((n) => el.getAttribute(`aria-value${n}`))).toEqual(['0', '3000', '2280']);
    expect(spoken(el)).toBe('Spent $1,640, This desk $640, $720 of $3,000 left');
  });

  it('is full and says by how much, when the parts are more than max', async () => {
    const el = await make({ data: { segments: [{ name: 'A', value: 90 }, { name: 'B', value: 30 }] }, max: 100 });
    expect(parts(el).map(share)).toEqual([75, 25]);
    expect(el.querySelector('.void-meter-rest')).toBeNull();
    expect(el.getAttribute('aria-valuenow')).toBe('100');
    expect(spoken(el)).toBe('A 90, B 30, 20 more than 100');
  });

  it('is not over by the error of adding decimals', async () => {
    const el = await make({ data: { segments: [{ name: 'A', value: 0.1 }, { name: 'B', value: 0.2 }] }, max: 0.3 });
    expect(spoken(el)).toBe('A 0.1, B 0.2, 0 of 0.3 left');
  });

  it('keeps a part of 0 in the legend only', async () => {
    const el = await make({ data: { segments: [{ name: 'A', value: 0 }, { name: 'B', value: 5 }] }, max: 10 });
    expect(parts(el).map((p) => p.dataset.partIndex)).toEqual(['1']);
    expect(legend(el)).toEqual([['A', '0'], ['B', '5']]);
  });

  it('fills the bar without max', async () => {
    const el = await make({ data: TWO });
    expect(el.querySelector('.void-meter-rest')).toBeNull();
    expect(el.getAttribute('aria-valuemax')).toBe('2280');
    expect(spoken(el)).toBe('Spent 1,640, This desk 640');
  });

  it.each(['abc', '0', '-5'])('fills the bar and warns with max="%s"', async (max) => {
    const el = await make({ data: TWO });
    el.setAttribute('max', max);
    await settle(el);
    expect(el.querySelector('.void-meter-rest')).toBeNull();
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ kind: 'invalid-data', subject: 'max' }));
  });

  it.each(['{oops', '[1,2]', '{"segments":3}'])('draws an empty bar and warns with data=%s', async (data) => {
    const el = await make({ max: 10 });
    el.setAttribute('data', data);
    await settle(el);
    expect(parts(el)).toHaveLength(0);
    expect(spoken(el)).toBeNull();
    expect(el.hasAttribute('tabindex')).toBe(false);
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ kind: 'invalid-data', subject: 'data' }));
  });

  it.each([-3, NaN, '7', null])('gives the value %j no room and warns', async (value) => {
    const el = await make({ data: { segments: [{ name: 'Bad', value }, { name: 'Good', value: 5 }] }, max: 10 });
    expect(parts(el)).toHaveLength(1);
    expect(el.getAttribute('aria-valuenow')).toBe('5');
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ kind: 'invalid-data', subject: 'data Bad' }));
  });

  it('takes a data property of another shape as empty', async () => {
    for (const data of [null, undefined, {}, { segments: null }]) {
      expect(parts(await make({ data, max: 10 }))).toHaveLength(0);
    }
  });

  it('follows a change of the data and of max', async () => {
    const el = await make({ data: TWO, max: 3000 });
    el.data = { segments: [{ name: 'Spent', value: 10 }] };
    el.max = 40;
    await settle(el);
    expect(parts(el).map(share)).toEqual([25]);
    expect(spoken(el)).toBe('Spent 10, 30 of 40 left');
  });

  it('keeps the author\'s aria-valuetext', async () => {
    document.body.innerHTML = '<void-meter aria-valuetext="Mine" max="9" data=\'{"segments":[{"name":"A","value":1}]}\'></void-meter>';
    const el = document.querySelector('void-meter')!;
    await settle(el);
    expect(spoken(el)).toBe('Mine');
  });

  it('writes units and amounts in the language of the page', async () => {
    const values = { segments: [{ name: 'A', value: 1640.5 }, { name: 'B', value: 12 }] };
    const text = async (unit: string, lang: string) => {
      document.documentElement.lang = lang;
      return legend(await make({ data: values, unit })).map((i) => i[1]!.replace(/\s/g, ' '));
    };
    expect(await text('$', 'en')).toEqual(['$1,640.50', '$12']);
    expect(await text('€', 'de')).toEqual(['1.640,50 €', '12 €']);
    expect(await text('GB', 'en')).toEqual(['1,640.5 GB', '12 GB']);
    expect(await text('%', 'en')).toEqual(['1,640.5%', '12%']);
    document.documentElement.lang = 'fr';
    expect(spoken(await make({ data: { segments: [{ name: 'A', value: 1 }] }, max: 3 }))).toBe('A 1, reste 2 sur 3');
  });

  it('marks a part with the keys, and names it with hide-legend', async () => {
    const el = await make({ data: TWO, max: 3000, unit: '$' });
    const key = async (k: string) => {
      const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
      el.dispatchEvent(e);
      await settle(el);
      return e.defaultPrevented;
    };
    expect(el.getAttribute('tabindex')).toBe('0');
    await key('Home');
    expect(el.querySelector('[data-active] span')!.textContent).toBe('Spent');
    expect(parts(el).map((p) => p.hasAttribute('data-dim'))).toEqual([false, true]);
    await key('ArrowRight');
    expect(el.querySelector('[data-active] span')!.textContent).toBe('This desk');
    el.hideLegend = true;
    await settle(el);
    expect(el.querySelector('.void-meter-legend')).toBeNull();
    expect(el.querySelector('.void-meter-label')!.textContent).toBe('This desk$640');
    expect(await key('Escape')).toBe(true);
    expect(el.querySelector('.void-meter-label')).toBeNull();
    expect(await key('Escape')).toBe(false);
  });
});
