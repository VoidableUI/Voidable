// SPDX-License-Identifier: MIT
//
// The box that shows the point being read in a bar or line chart: it has the exact value, the one a screen reader
// gets, and it holds long values inside the drawing.
import { test, expect, load, settle, type Page } from '../helpers/test';

test.beforeEach(async ({ page }) => load(page, '/charts'));

const VALUES = [5460, 999.5, 0.004, -12345, 1234567.89, 0];
const EXACT = {
  en: ['5,460', '999.5', '0.004', '-12,345', '1,234,567.89', '0'],
  de: ['5.460', '999,5', '0,004', '-12.345', '1.234.567,89', '0'],
};
const CHARTS: Array<[tag: string, attrs: Record<string, string>]> = [
  ...['filled', 'ticks', 'outline', 'wireframe'].flatMap((variant) =>
    ['vertical', 'horizontal'].map((orientation): [string, Record<string, string>] => ['void-bar-chart', { variant, orientation }])),
  ['void-line-chart', {}],
  ['void-line-chart', { interpolation: 'step', variant: 'filled' }],
];

interface Options { names?: string[]; values?: number[]; width?: number; attrs?: Record<string, string> }

/** One chart on the page, `#c`, in place of the one before. */
async function show(page: Page, tag: string, { names = ['Messages'], values = VALUES, width = 600, attrs = {} }: Options): Promise<void> {
  await page.evaluate(([tag, names, values, width, attrs]) => {
    document.getElementById('c')?.remove();
    const el = document.createElement(tag) as HTMLElement & { data: unknown };
    el.id = 'c';
    for (const [name, value] of Object.entries({ 'aria-label': 'Messages per day', ...attrs })) el.setAttribute(name, value);
    el.style.cssText = `width: ${width}px; --void-anim-scale: 0`;
    el.data = { labels: values.map((_, i) => `Day ${i + 1}`), series: names.map((name) => ({ name, values })) };
    document.body.prepend(el);
  }, [tag, names, values, width, attrs] as const);
  await expect.poll(() => page.evaluate(() => (document.querySelector('#c svg') as SVGSVGElement).viewBox.baseVal.width)).toBeCloseTo(width, 0);
  await settle(page);
}

/** The point being read: its name and value in the box, and what a screen reader says. */
const reading = (page: Page) =>
  page.evaluate(() => {
    const text = (part: string) => document.querySelector(`#c [class$="-tooltip-${part}"]`)?.textContent ?? '';
    return { label: text('label'), value: text('value'), spoken: document.querySelector('#c svg')!.getAttribute('aria-valuetext') };
  });

/** Places along the points of the chart, several for each of them. */
async function places(page: Page, horizontal: boolean): Promise<Array<{ x: number; y: number }>> {
  const box = (await page.locator('#c svg').boundingBox())!;
  return Array.from({ length: 24 }, (_, i) => {
    const along = (i + 0.5) / 24;
    return horizontal
      ? { x: box.x + box.width / 2, y: box.y + box.height * along }
      : { x: box.x + box.width * along, y: box.y + box.height / 2 };
  });
}

/** Goes to every place with `go`; all values are read on the way, each as it is spoken. */
async function readAll(page: Page, horizontal: boolean, exact: string[], go: (x: number, y: number) => Promise<void>): Promise<void> {
  const seen = new Set<string>();
  for (const { x, y } of await places(page, horizontal)) {
    await go(x, y);
    await settle(page);
    const { label, value, spoken } = await reading(page);
    // Beside the plot, over the labels of the axis, a mouse reads nothing.
    if (label === '') continue;
    expect(spoken).toBe(`${label}, Messages ${value}`);
    expect(value).toBe(exact[Number(label.slice(4)) - 1]);
    seen.add(value);
  }
  expect([...seen]).toEqual(exact);
}

test.describe('ReadingShowsExactValue', () => {
  for (const [tag, attrs] of CHARTS) {
    const name = [tag, ...Object.values(attrs)].join(' ');
    const horizontal = attrs.orientation === 'horizontal';

    test(`${name}: mouse and keys`, async ({ page }) => {
      for (const [lang, exact] of Object.entries(EXACT)) {
        await show(page, tag, { attrs: { ...attrs, lang } });
        await readAll(page, horizontal, exact, (x, y) => page.mouse.move(x, y));
        await page.mouse.move(700, 700);
        await page.locator('#c svg').focus();
        await page.keyboard.press('Home');
        for (const [i, text] of exact.entries()) {
          await settle(page);
          expect(await reading(page)).toEqual({ label: `Day ${i + 1}`, value: text, spoken: `Day ${i + 1}, Messages ${text}` });
          await page.keyboard.press('ArrowRight');
        }
      }
    });
  }

  test.describe('touch', () => {
    test.use({ hasTouch: true });
    for (const [tag, attrs] of CHARTS) {
      test([tag, ...Object.values(attrs)].join(' '), async ({ page }) => {
        await show(page, tag, { attrs });
        await readAll(page, attrs.orientation === 'horizontal', EXACT.en, (x, y) => page.touchscreen.tap(x, y));
      });
    }
  });

  test('the axis and the printed values stay short', async ({ page }) => {
    await show(page, 'void-bar-chart', { values: [5460, 4580], attrs: { 'show-value': '' } });
    await page.locator('#c svg').focus();
    await expect(page.locator('#c .void-bar-chart-values text')).toHaveText(['5.5k', '4.6k']);
    await expect(page.locator('#c .void-bar-chart-y-axis text').last()).toHaveText(/k$/);
    await show(page, 'void-line-chart', { values: [5460, 4580] });
    await page.locator('#c svg').focus();
    await expect(page.locator('#c .void-line-chart-latest text')).toHaveText('4.6k');
  });
});

test('the box keeps its text and its width while the values move', async ({ page }) => {
  for (const tag of ['void-bar-chart', 'void-line-chart']) {
    await show(page, tag, { values: [1, 2, 3] });
    await page.locator('#c svg').focus();
    await page.keyboard.press('End');
    const frames = await page.evaluate(async () => {
      const el = document.getElementById('c') as HTMLElement & { data: any; updateComplete: Promise<unknown> };
      el.style.setProperty('--void-anim-scale', '1');
      el.style.setProperty('--void-duration-chart-enter', '200ms');
      el.data = { ...el.data, series: [{ name: 'Messages', values: [5460, 20, 1234567.89] }] };
      const seen: string[] = [];
      let moved = false;
      do {
        await new Promise((r) => requestAnimationFrame(r));
        await el.updateComplete;
        moved ||= el.querySelector('svg')!.dataset.phase === 'animating';
        seen.push(`${el.querySelector('[class$="-tooltip-value"]')!.textContent} ${el.querySelector('[class$="-tooltip-bg"]')!.getAttribute('width')}`);
      } while (!moved || el.querySelector('svg')!.dataset.phase === 'animating');
      return seen;
    });
    expect(frames.length, tag).toBeGreaterThan(2);
    expect(new Set(frames).size, `${tag}: ${frames.join(' | ')}`).toBe(1);
    expect(frames[0]).toMatch(/^1,234,567\.89 /);
  }
});

test('the box holds long values, inside the chart', async ({ page }) => {
  test.slow();
  const LONG = [1234567.89, -1234567, 1234567.89, -1234567, 1234567.89];
  for (const dir of ['ltr', 'rtl']) {
    for (const text of [100, 200]) {
      await page.evaluate(([dir, text]) => {
        document.documentElement.dir = dir;
        document.documentElement.style.fontSize = `${text}%`;
      }, [dir, text] as const);
      for (const width of [342, 760]) {
        for (const [tag, attrs] of [['void-bar-chart', {}], ['void-bar-chart', { orientation: 'horizontal' }], ['void-line-chart', {}]] as const) {
          for (const names of [['Messages'], ['Requests answered from the cache', 'Requests sent on']]) {
            await show(page, tag, { names, values: LONG, width, attrs });
            await page.locator('#c svg').focus();
            await page.keyboard.press('Home');
            for (let i = 0; i < LONG.length; i++) {
              await settle(page);
              const at = `${dir} ${text}% ${width}px ${tag} ${JSON.stringify(attrs)} ${names.length} #${i + 1}`;
              const out = await page.evaluate(() => {
                const rect = (el: Element) => {
                  const { left, right, top, bottom } = el.getBoundingClientRect();
                  return { left, right, top, bottom };
                };
                const all = (part: string) => [...document.querySelectorAll(`#c [class$="-tooltip-${part}"]`)];
                return {
                  svg: rect(document.querySelector('#c svg')!), box: rect(all('bg')[0]!),
                  label: rect(all('label')[0]!), names: all('name').map(rect), values: all('value').map(rect),
                  text: all('value').map((el) => el.textContent),
                };
              });
              expect(out.text, at).toEqual(names.map(() => (i % 2 === 0 ? '1,234,567.89' : '-1,234,567')));
              const inside = (a: typeof out.box, b: typeof out.box) =>
                a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1;
              expect(inside(out.box, out.svg), `${at}: box ${JSON.stringify(out.box)} in ${JSON.stringify(out.svg)}`).toBe(true);
              for (const t of [out.label, ...out.names, ...out.values]) expect(inside(t, out.box), `${at}: text ${JSON.stringify(t)} in ${JSON.stringify(out.box)}`).toBe(true);
              out.names.forEach((n, k) => expect(n.right, `${at}: name before value`).toBeLessThanOrEqual(out.values[k]!.left));
              await page.keyboard.press('ArrowRight');
            }
          }
        }
      }
    }
  }
});
