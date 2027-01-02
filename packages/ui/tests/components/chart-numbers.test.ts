// @vitest-environment happy-dom
//
// The numbers the bar, line and donut charts print: values, axis labels, totals, and the data table beside them.
import { describe, it, expect, afterEach } from 'vitest';
import type { LitElement } from 'lit';
import '../../src/components/bar-chart.js';
import '../../src/components/line-chart.js';
import '../../src/components/donut-chart.js';
import { formatTicks, formatValue } from '../../src/components/charts/format.js';
import { advance, controlFrames, mount } from '../helpers/chart.js';

const SERIES = ['bar', 'line'] as const;
const seriesData = (values: number[]) => ({ series: [{ name: 'A', values }], labels: values.map((_, i) => `p${i}`) });
const segmentData = (values: number[]) => ({ segments: values.map((value, i) => ({ name: `p${i}`, value })) });

const texts = (el: Element, sel: string) => [...el.querySelectorAll(sel)].map((t) => t.textContent!.trim());

/** Values as the chart prints them with `show-value`. */
const printed = (el: Element) => texts(el, '[class$="-chart-values"] text, .void-donut-chart-labels span');
const total = (el: Element) => texts(el, '.void-donut-chart-total')[0];
/** The values in the data table, without the row headers and shares. */
const tabled = (el: Element) => texts(el, 'tbody td:nth-of-type(1)');

/** Moves the pointer to a place in a chart drawn at `width` by `height`. */
async function hover(el: LitElement, width: number, height: number, x: number, y: number): Promise<void> {
  el.querySelector('svg')!.getBoundingClientRect = () => ({ left: 0, top: 0, width, height }) as DOMRect;
  el.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y }));
  await el.updateComplete;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('ReadingShowsExactValue', () => {
  const values = [5460, 999.5, 0.004, -12345, 1234567.89, 0];
  const exact = { en: ['5,460', '999.5', '0.004', '-12,345', '1,234,567.89', '0'], de: ['5.460', '999,5', '0,004', '-12.345', '1.234.567,89', '0'] };
  const press = async (el: LitElement, key: string) => {
    el.querySelector('svg')!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    await el.updateComplete;
  };

  it.each(SERIES.flatMap((kind) => (['en', 'de'] as const).map((lang) => [kind, lang] as const)))('%s chart, %s: the box has the value a screen reader gets', async (kind, lang) => {
    const el = await mount(`void-${kind}-chart`, { data: seriesData(values), lang });
    await press(el, 'Home');
    for (const [i, text] of exact[lang].entries()) {
      expect(texts(el, `.void-${kind}-chart-tooltip-value`)).toEqual([text]);
      expect(el.querySelector('svg')!.getAttribute('aria-valuetext')).toBe(`p${i}, A ${text}`);
      await press(el, 'ArrowRight');
    }
  });

  it.each(SERIES)('%s chart: a series without a value there is left out of the box, and the others keep theirs', async (kind) => {
    const data = { series: [{ name: 'A', values: [1, NaN] }, { name: 'B', values: [2, 5460] }] };
    const el = await mount(`void-${kind}-chart`, { data });
    await press(el, 'End');
    expect(texts(el, `.void-${kind}-chart-tooltip-name`)).toEqual(['B']);
    expect(texts(el, `.void-${kind}-chart-tooltip-value`)).toEqual(['5,460']);
  });
});

describe('ChartValueKeepsDecimals', () => {
  const values = [5.2, 1.5, 0.25, 44, 0.4, 3.14159, 0.0042, 0.00001234];
  const shown = ['5.2', '1.5', '0.25', '44', '0.4', '3.14', '0.0042', '0.000012'];

  it.each(SERIES)('%s chart: printed values', async (kind) => {
    const el = await mount(`void-${kind}-chart`, { data: seriesData(values), showValue: true });
    expect(printed(el)).toEqual(shown);
  });

  it('donut chart: printed values and total', async () => {
    const el = await mount('void-donut-chart', { data: segmentData(values), showValue: true, showTotal: true });
    expect(printed(el)).toEqual(shown);
    expect(total(el)).toBe('54.5');
  });

  it.each([[[5.2, 1], '5.2'], [[0.0042, 1], '0.0042'], [[0.4, 1], '0.4']])('line chart: tooltip of %j', async (data, text) => {
    const el = await mount('void-line-chart', { data: seriesData(data) });
    await hover(el, 600, 220, 42, 50);
    expect(texts(el, '.void-line-chart-tooltip-value')).toEqual([text]);
  });

  it.each([[[5.2, 1], '5.2 p0 83.9%'], [[0.0042, 0.0001], '0.0042 p0 97.7%']])('donut chart: reading of %j', async (data, text) => {
    const el = await mount('void-donut-chart', { data: segmentData(data) });
    await hover(el, 220, 220, 206, 111);
    expect(texts(el, '[data-reading] span').join(' ')).toBe(text);
  });

  it('donut chart: values that are all below 0.001 still fill the ring and are printed', async () => {
    const el = await mount('void-donut-chart', { data: segmentData([0.0001, 0.0001]), showValue: true, showTotal: true });
    expect(printed(el)).toEqual(['0.0001', '0.0001']);
    expect(total(el)).toBe('0.0002');
    // Two halves: the labels are on opposite sides of the centre.
    const xs = [...el.querySelectorAll('.void-donut-chart-labels span')].map((t) => parseFloat((t as HTMLElement).style.left));
    expect(xs[0]! - 50).toBeCloseTo(50 - xs[1]!, 5);
  });

  it('never prints a value other than zero as 0, or a negative zero', () => {
    for (let e = -12; e <= 0; e++) {
      for (const m of [1, 1.04, 4.96, 9.99]) expect(Number(formatValue(m * 10 ** e)), `${m}e${e}`).toBeGreaterThan(0);
    }
    expect(formatValue(0)).toBe('0');
    expect(formatValue(-0)).toBe('0');
    expect(formatValue(-0.01, -5.2)).toBe('0.0');
    expect(formatValue(0.00999)).toBe('0.01');
  });
});

describe('ChartAxisLabelsMatchTheirPosition', () => {
  /** Checks each label of the value axis against where it stands, by the first and the last. */
  function checkAxis(el: Element, note: string): string[] {
    const ticks = [...el.querySelectorAll('[class$="-chart-y-axis"] text')];
    const labels = ticks.map((t) => t.textContent!);
    const read = labels.map((l) => (l.endsWith('k') ? Number(l.slice(0, -1)) * 1000 : Number(l)));
    const ys = ticks.map((t) => Number(t.getAttribute('y')));
    const n = ticks.length - 1;
    expect(n, note).toBeGreaterThan(0);
    expect(new Set(labels).size, note).toBe(labels.length);
    ticks.forEach((_, i) => {
      const at = read[0]! + ((ys[i]! - ys[0]!) / (ys[n]! - ys[0]!)) * (read[n]! - read[0]!);
      expect(Math.abs(read[i]! - at), `${note}: ${labels.join(' ')}`).toBeLessThan(Math.abs(read[n]! - read[0]!) * 1e-6);
    });
    return labels;
  }

  it.each(SERIES)('%s chart: at every size of the data and height of the chart', async (kind) => {
    for (const max of [0.00003, 0.004, 0.04, 0.15, 0.3, 0.8, 1.5, 4, 8, 44, 170, 800, 1500, 4000, 8000, 15000, 40000, 170000]) {
      for (const height of [100, 130, 160, 220]) {
        const el = await mount(`void-${kind}-chart`, { data: seriesData([max]), height });
        checkAxis(el, `max ${max}, height ${height}`);
        el.remove();
      }
    }
  });

  it('bar chart: with negative values', async () => {
    for (const [low, high] of [[-0.04, 0.03], [-0.3, 0.8], [-15, 40], [-1500, 800], [-15000, 15000]] as const) {
      const el = await mount('void-bar-chart', { data: seriesData([low, high]) });
      checkAxis(el, `${low} to ${high}`);
      el.remove();
    }
  });

  it('has the decimals the step needs', async () => {
    const el = await mount('void-line-chart', { data: seriesData([0.04]) });
    expect(checkAxis(el, '0.04')).toEqual(['0', '0.01', '0.02', '0.03', '0.04']);
    expect(formatTicks([0, 0.25, 0.5, 0.75, 1])).toEqual(['0', '0.25', '0.5', '0.75', '1']);
    expect(formatTicks([0, 0.1, 0.2, 0.1 + 0.2])).toEqual(['0', '0.1', '0.2', '0.3']);
    expect(formatTicks([-0.2, -0.1, 1e-17, 0.1])).toEqual(['-0.2', '-0.1', '0', '0.1']);
  });
});

describe('AxisLabelsHaveNoNeedlessDecimals', () => {
  const CHARTS = [['bar', 'void-bar-chart', {}], ['line', 'void-line-chart', {}], ['area', 'void-line-chart', { variant: 'filled' }]] as const;
  const CASES: Array<[number[], string[]]> = [
    [[2940], ['0', '1k', '2k', '3k']],
    [[1450], ['0', '500', '1k', '1.5k']],
    [[5100], ['0', '2k', '4k', '6k']],
    [[-2940], ['-3k', '-2k', '-1k', '0']],
    [[41000], ['0', '20k', '40k', '60k']],
    [[1.2], ['0', '0.5', '1', '1.5']],
  ];

  it.each(CHARTS)('%s chart', async (_, tag, props) => {
    for (const [values, labels] of CASES) {
      const el = await mount(tag, { data: seriesData(values), ...props });
      expect(texts(el, '[class$="-chart-y-axis"] text'), String(values)).toEqual(labels);
      el.remove();
    }
  });
});

describe('ChartLargeValuesUnchanged', () => {
  const values = [999, 1000, 1500, 2249, 9940, 10000, 12000, 1234567];
  const shown = ['999', '1.0k', '1.5k', '2.2k', '9.9k', '10k', '12k', '1235k'];

  it.each(SERIES)('%s chart: printed values', async (kind) => {
    const el = await mount(`void-${kind}-chart`, { data: seriesData(values), showValue: true });
    expect(printed(el)).toEqual(shown);
  });

  it('donut chart: total', async () => {
    const el = await mount('void-donut-chart', { data: segmentData([1500, 700.5]), showTotal: true });
    expect(total(el)).toBe('2.2k');
  });

  it('negative values follow the same rule', async () => {
    const all = [...values, 5.2, 0.25, 0.0042];
    const el = await mount('void-bar-chart', { data: seriesData(all.map((v) => -v)), showValue: true });
    expect(printed(el)).toEqual([...shown, '5.2', '0.25', '0.0042'].map((t) => `-${t}`));
    expect(formatTicks([-20000, -10000, 0])).toEqual(['-20k', '-10k', '0']);
  });

  it('a value that rounds up to 1000 is in thousands too', () => {
    expect(formatValue(999.999)).toBe('1.0k');
    expect(formatValue(-999.999)).toBe('-1.0k');
    expect(formatValue(999.99)).toBe('999.99');
  });
});

describe('ChartSumsAndAnimation', () => {
  it('a sum has no floating-point tail', async () => {
    const el = await mount('void-donut-chart', { data: segmentData([0.1, 0.2]), showTotal: true });
    expect(total(el)).toBe('0.3');
    const bars = await mount('void-bar-chart', { data: seriesData([0.1 + 0.2]), showValue: true });
    expect(printed(bars)).toEqual(['0.3']);
  });

  it.each([
    ['void-bar-chart', seriesData([7.25]), seriesData([3.5]), printed],
    ['void-line-chart', seriesData([7.25]), seriesData([3.5]), printed],
    ['void-donut-chart', segmentData([7.25]), segmentData([3.5]), (el: Element) => [total(el)!, ...printed(el)]],
  ])('%s: a number that counts has the decimals of its final value', async (tag, first, second, read) => {
    controlFrames();
    const el = document.createElement(tag) as LitElement;
    el.style.setProperty('--void-duration-chart-enter', '400ms');
    Object.assign(el, { showValue: true, showTotal: true, data: first });
    document.body.append(el);
    const seen = new Set<string>();
    const run = async (final: string, decimals: number) => {
      seen.clear();
      for (let ms = 0; ms < 600; ms += 16) {
        await advance(el, 16);
        for (const text of read(el)) {
          expect(text).toMatch(new RegExp(`^\\d+\\.\\d{${decimals}}$`));
          seen.add(text);
        }
      }
      expect([...seen].pop()).toBe(final);
    };
    await run('7.25', 2);
    Object.assign(el, { data: second });
    await el.updateComplete;
    await run('3.5', 1);
    expect(seen.size).toBeGreaterThan(5);
  });
});

describe('ChartTableIsAsExact', () => {
  const values = [5.2, 0.256, 44, 0.0042, 0.00001234];
  const exact = ['5.2', '0.256', '44', '0.0042', '0.0000123'];

  it.each([...SERIES, 'donut'])('%s chart', async (kind) => {
    const el = await mount(`void-${kind}-chart`, { data: kind === 'donut' ? segmentData(values) : seriesData(values) });
    expect(tabled(el)).toEqual(exact);
  });
});
