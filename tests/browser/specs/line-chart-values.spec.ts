// SPDX-License-Identifier: MIT
//
// The values a line chart prints beside its points: no line runs through one, and none stands on a label of an axis.
import { test, expect, load, settle, type Page } from '../helpers/test';

interface Chart { values: Array<Array<number | null>>; texts?: string[][]; labels?: string[]; attrs?: Record<string, string> }

test.beforeEach(async ({ page }) => load(page, '/charts'));

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WORDS = ['1 h 22 min', '0 min', 'Not known yet', '2 h 30 min'];
const CHARTS: Record<string, Chart> = {
  words: { values: [[1.383, 0, null, 2.5]], texts: [WORDS] },
  'words without a gap': { values: [[1.383, 0, 2, 2.5]], texts: [['1 h 22 min', '0 min', '2 h', '2 h 30 min']] },
  'a dip to zero': { values: [[2.5, 0, 2.5]], texts: [['2 h 30 min', '0 min', '2 h 30 min']] },
  'a number on a tick of the axis': { values: [[1.5, null, 1, 1.5]] },
  rising: { values: [[0, 10, 20, 30, 40, 50, 60]] },
  falling: { values: [[60, 50, 40, 30, 20, 10, 0]] },
  zigzag: { values: [[1250, 90, 1480, 120, 1390, 60, 1500]] },
  flat: { values: [[5, 5, 5, 5, 5]] },
  'below zero': { values: [[-12.5, 8, -20, 15, -3]] },
  'two series': { values: [[3.1, 3.8, 3.4, 4.6, 5.2, 4.9, 4.4], [1.2, 1.5, 1.1, 1.9, 2.2, 1.8, 1.6]] },
  'two that cross': { values: [[10, 30, 50, 70], [70, 50, 30, 10]] },
  step: { values: [[3, 9, 2, 7, 0, 8]], attrs: { interpolation: 'step' } },
  'step in words': { values: [[1.383, 0, null, 2.5]], texts: [WORDS], attrs: { interpolation: 'step' } },
  filled: { values: [[4, 1, 6, 2]], attrs: { variant: 'filled' } },
  'slanted labels': { values: [[4, 0, 6, 2, 5, 0, 3]], labels: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'] },
};

/** One chart on the page, `#c`, as wide as the page. */
async function show(page: Page, { values, texts, labels = DAYS, attrs = {} }: Chart): Promise<void> {
  await page.evaluate(([values, texts, labels, attrs]) => {
    document.getElementById('c')?.remove();
    const el = document.createElement('void-line-chart');
    el.id = 'c';
    el.style.cssText = '--void-anim-scale: 0';
    const data = { labels: labels.slice(0, values[0]!.length), series: values.map((v, i) => ({ name: `S${i}`, values: v, texts: texts?.[i] })) };
    for (const [name, value] of Object.entries({ 'aria-label': 'Hours', 'show-value': '', data: JSON.stringify(data), ...attrs })) el.setAttribute(name, value);
    document.body.prepend(el);
  }, [values, texts, labels, attrs] as const);
  await settle(page);
  await settle(page);
}

/** What is wrong with the printed values: each that has a line through it, or touches a dot, a label of an axis, another value or the end of the chart. */
const faults = (page: Page) => page.evaluate(() => {
  const svg = document.querySelector<SVGSVGElement>('#c svg')!;
  const context = document.createElement('canvas').getContext('2d')!;
  // What is drawn of a text, not the empty space its font asks for; in the drawing's own pixels.
  const ink = (el: SVGTextElement) => {
    const s = getComputedStyle(el);
    context.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const m = context.measureText(el.textContent!);
    const b = el.getBBox();
    const baseline = el.getStartPositionOfChar(0).y;
    return { text: el.textContent!, left: b.x, right: b.x + b.width, top: baseline - m.actualBoundingBoxAscent, bottom: baseline + m.actualBoundingBoxDescent };
  };
  const rect = (el: SVGGraphicsElement) => {
    const b = el.getBBox();
    return { text: 'a dot', left: b.x, right: b.x + b.width, top: b.y, bottom: b.y + b.height };
  };
  type Box = ReturnType<typeof ink>;
  const all = <T extends Element>(selector: string) => [...svg.querySelectorAll<T>(selector)];
  const touch = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const values = all<SVGTextElement>('.void-line-chart-values text').map(ink);
  // A slanted label is turned: its box as it stands on the page.
  const origin = svg.getBoundingClientRect();
  const labels = all<SVGTextElement>('.void-line-chart-x-axis text, .void-line-chart-y-axis text').map((el) => {
    if (!el.hasAttribute('transform')) return ink(el);
    const b = el.getBoundingClientRect();
    return { text: el.textContent!, left: b.left - origin.left, right: b.right - origin.left, top: b.top - origin.top + 3, bottom: b.bottom - origin.top };
  });
  const dots = all<SVGCircleElement>('.void-line-chart-latest circle, .void-line-chart-dots circle').map(rect);
  const places = all<SVGPathElement>('.void-line-chart-line').flatMap((path) => {
    const length = path.getTotalLength();
    return Array.from({ length: Math.ceil(length) }, (_, i) => path.getPointAtLength(i));
  });
  const wrong: string[] = [];
  values.forEach((v, i) => {
    // The line is 2px thick.
    if (places.some((p) => p.x > v.left - 1 && p.x < v.right + 1 && p.y > v.top - 1 && p.y < v.bottom + 1)) wrong.push(`the line runs through ${v.text}`);
    for (const other of [...labels, ...dots, ...values.slice(0, i)]) if (touch(v, other)) wrong.push(`${v.text} touches ${other.text}`);
    if (v.left < 0 || v.right > svg.viewBox.baseVal.width) wrong.push(`${v.text} leaves the chart`);
  });
  return { wrong, count: values.length };
});

for (const width of [390, 1440]) {
  for (const dir of ['ltr', 'rtl']) {
    test(`NoLineRunsThroughAValue at ${width}px, ${dir}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate((dir) => (document.documentElement.dir = dir), dir);
      for (const shape of ['', 'sharp']) {
        await page.evaluate((shape) => (document.documentElement.dataset.shape = shape), shape);
        for (const [name, chart] of Object.entries(CHARTS)) {
          await show(page, chart);
          const { wrong, count } = await faults(page);
          expect.soft(wrong, `${name} ${shape}`).toEqual([]);
          expect(count, name).toBe(chart.values.flat().length);
        }
      }
    });
  }
}

test('a value with nothing in its way stands above its point, as before', async ({ page }) => {
  await show(page, { values: [[2, 5, 5, 5, 2]] });
  const offsets = await page.evaluate(() => {
    const ends = [...document.querySelector('#c .void-line-chart-line')!.getAttribute('d')!.matchAll(/(\S+) (\S+)(?= [MLC]|$)/g)];
    return [...document.querySelectorAll('#c .void-line-chart-values text')].slice(1, 4).map((t, i) => [Number(t.getAttribute('x')) - Number(ends[i + 1]![1]), Number(t.getAttribute('y')) - Number(ends[i + 1]![2])].map(Math.round));
  });
  expect(offsets).toEqual([[0, -8], [0, -8], [0, -8]]);
});

test('the values keep their side of the line while it moves', async ({ page }) => {
  await show(page, CHARTS.zigzag!);
  const sides = await page.evaluate(async () => {
    const el = document.getElementById('c') as HTMLElement & { data: unknown; updateComplete: Promise<unknown> };
    el.style.setProperty('--void-anim-scale', '1');
    el.style.setProperty('--void-duration-chart-enter', '250ms');
    el.data = { labels: ['a', 'b', 'c', 'd'], series: [{ name: 'S', values: [10, 2, 12, 1] }] };
    const seen = new Set<string>();
    let moved = false;
    do {
      await new Promise((r) => requestAnimationFrame(r));
      await el.updateComplete;
      const moving = el.querySelector('svg')!.dataset.phase === 'animating';
      moved ||= moving;
      if (moved) {
        const ends = [...el.querySelector('.void-line-chart-line')!.getAttribute('d')!.matchAll(/(\S+) (\S+)(?= [MLC]|$)/g)];
        seen.add([...el.querySelectorAll('.void-line-chart-values text')].map((t, i) => Math.round(Number(t.getAttribute('y')) - Number(ends[i]![2]))).join(' '));
      }
    } while (!moved || el.querySelector('svg')!.dataset.phase === 'animating');
    return [...seen];
  });
  expect(sides).toHaveLength(1);
});
