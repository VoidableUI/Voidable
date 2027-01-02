// SPDX-License-Identifier: MIT
//
// Values in the page's own words, such as "1 h 22 min": from a function (`formatValue`) or beside the values in
// `data`, in every place a value is read, and a value that is missing ("Not known yet") beside a real zero.
import { test, expect, load, settle, type Page } from '../helpers/test';

test.beforeEach(async ({ page }) => load(page, '/charts'));

const VALUES = [1.383, 0, null, 2.5];
const TEXTS = ['1 h 22 min', '0 min', 'Not known yet', '2 h 30 min'];
const LABELS = ['Mon', 'Tue', 'Wed', 'Thu'];
const TOTAL = '3 h 52 min';

type Source = 'function' | 'data';
interface Options { source: Source; attrs?: Record<string, string>; values?: ReadonlyArray<number | null>; texts?: readonly string[]; speed?: number; width?: number }

/** One chart on the page, `#c`, whose words come from a script or only from its markup. */
async function show(page: Page, tag: string, { source, attrs = {}, values = VALUES, texts = TEXTS, speed = 0, width = 600 }: Options): Promise<void> {
  await page.evaluate(([tag, source, attrs, values, texts, speed, width, labels, total]) => {
    document.getElementById('c')?.remove();
    const markup = source === 'data';
    const data = tag === 'void-donut-chart'
      ? { segments: values.map((value, i) => ({ name: labels[i], value, ...(markup && { text: texts[i] }) })), ...(markup && { totalText: total }) }
      : { labels: labels.slice(0, values.length), series: [{ name: 'Build', values, ...(markup && { texts }) }] };
    const el = document.createElement(tag) as HTMLElement & Record<string, unknown>;
    el.id = 'c';
    el.style.cssText = `width: ${width}px; --void-anim-scale: ${speed}; --void-duration-chart-enter: 250ms`;
    for (const [name, value] of Object.entries({ 'aria-label': 'Hours per day', data: JSON.stringify(data), ...attrs })) el.setAttribute(name, value);
    if (!markup) {
      el.setAttribute('missing-text', 'Not known yet');
      const given = ((window as any).given = [] as unknown[]);
      el.formatValue = (hours: number) => {
        given.push(hours);
        const minutes = Math.floor(hours * 60 + 1e-6);
        return [minutes >= 60 ? `${Math.floor(minutes / 60)} h` : '', minutes % 60 || minutes === 0 ? `${minutes % 60} min` : ''].filter(Boolean).join(' ');
      };
    }
    document.body.prepend(el);
  }, [tag, source, attrs, values, texts, speed, width, LABELS, TOTAL] as const);
  if (speed === 0) {
    await settle(page);
    await settle(page);
  }
}

const texts = (page: Page, selector: string) => page.locator(`#c ${selector}`).allTextContents();
const spoken = (page: Page) => page.locator('#c svg').getAttribute('aria-valuetext');
const HORIZONTAL = { orientation: 'horizontal' };
const SERIES: Array<[tag: string, attrs: Record<string, string>]> = [
  ['void-bar-chart', {}], ['void-bar-chart', { variant: 'ticks' }], ['void-bar-chart', HORIZONTAL], ['void-line-chart', {}], ['void-line-chart', { interpolation: 'step' }],
];

for (const source of ['function', 'data'] as const) {
  test.describe(`words from ${source === 'data' ? 'the markup' : 'a function'}`, () => {
    for (const [tag, attrs] of SERIES) {
      test(`${[tag, ...Object.values(attrs)].join(' ')}: box, table, screen reader and printed values`, async ({ page }) => {
        await show(page, tag, { source, attrs: { ...attrs, 'show-value': '' } });
        expect(await texts(page, 'tbody td')).toEqual(TEXTS);
        expect(await texts(page, `.${tag}-values text`)).toEqual(TEXTS);
        await page.locator('#c svg').focus();
        await page.keyboard.press('Home');
        for (const [i, text] of TEXTS.entries()) {
          await settle(page);
          expect(await texts(page, `.${tag}-tooltip-value`)).toEqual([text]);
          expect(await spoken(page)).toBe(`${LABELS[i]}, Build ${text}`);
          await page.keyboard.press('ArrowRight');
        }
        // The axis keeps its numbers.
        if (attrs !== HORIZONTAL) for (const tick of await texts(page, `.${tag}-y-axis text`)) expect(tick).toMatch(/^[\d.]+$/);
      });
    }

    test('the latest value of a line', async ({ page }) => {
      await show(page, 'void-line-chart', { source });
      expect(await texts(page, '.void-line-chart-latest text')).toEqual(['2 h 30 min']);
      const box = (await page.locator('#c .void-line-chart-latest text').boundingBox())!;
      const chart = (await page.locator('#c').boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(chart.x + chart.width + 0.5);
    });

    test('donut: ring, total, list, table and screen reader', async ({ page }) => {
      await show(page, 'void-donut-chart', { source, attrs: { 'show-value': '', 'show-total': '', variant: 'filled' } });
      expect(await texts(page, '.void-donut-chart-row b')).toEqual(TEXTS);
      expect(await texts(page, '.void-donut-chart-row em')).toEqual(['35.6%', '0%', '–', '64.4%']);
      expect(await texts(page, 'tbody td:nth-of-type(1)')).toEqual(TEXTS);
      expect(await texts(page, 'tbody td:nth-of-type(2)')).toEqual(['35.6%', '0%', '–', '64.4%']);
      expect(await texts(page, '.void-donut-chart-labels span')).toEqual(['1 h 22 min', '2 h 30 min']);
      expect(await texts(page, '.void-donut-chart-total')).toEqual([TOTAL]);
      await page.locator('#c svg').focus();
      await page.keyboard.press('Home');
      for (const [i, text] of TEXTS.entries()) {
        await settle(page);
        expect(await texts(page, '.void-donut-chart-total')).toEqual([text]);
        expect(await spoken(page)).toBe([LABELS[i], text, ['35.6%', '0%', '', '64.4%'][i]].filter(Boolean).join(', '));
        await page.keyboard.press('ArrowRight');
      }
    });

    test.describe('with a pointer', () => {
      test.use({ hasTouch: true });
      for (const pointer of ['mouse', 'finger']) {
        test(`a ${pointer} reads the words too`, async ({ page }) => {
          for (const tag of ['void-bar-chart', 'void-line-chart']) {
            await show(page, tag, { source });
            const box = (await page.locator('#c svg').boundingBox())!;
            await page.mouse.move(0, 0);
            const at = [box.x + box.width * 0.8, box.y + box.height / 2] as const;
            await (pointer === 'mouse' ? page.mouse.move(...at) : page.touchscreen.tap(...at));
            await settle(page);
            expect(await texts(page, `.${tag}-tooltip-value`)).toEqual(['2 h 30 min']);
          }
        });
      }
    });

    test('the words stand still while the drawing moves, and follow new data at once', async ({ page }) => {
      for (const [tag, printed] of [['void-bar-chart', '.void-bar-chart-values text'], ['void-line-chart', '.void-line-chart-values text'], ['void-donut-chart', '.void-donut-chart-total']] as const) {
        await show(page, tag, { source, speed: 1, attrs: { 'show-value': '', 'show-total': '' }, values: [1.383, 2.5], texts: ['1 h 22 min', '2 h 30 min'] });
        const frames = await page.evaluate(async ([tag, printed, source]) => {
          const el = document.getElementById('c') as HTMLElement & { data: any; updateComplete: Promise<unknown> };
          const run = async () => {
            const seen = new Set<string>();
            let moved = false;
            do {
              await new Promise((r) => requestAnimationFrame(r));
              await el.updateComplete;
              const moving = el.querySelector('svg')!.dataset.phase === 'animating';
              if (moving) seen.add([...el.querySelectorAll(printed)].map((t) => t.textContent).join('|'));
              moved ||= moving;
            } while (!moved || el.querySelector('svg')!.dataset.phase === 'animating');
            return [...seen];
          };
          const entrance = await run();
          const own = source === 'data';
          el.data = tag === 'void-donut-chart'
            ? { segments: [{ name: 'Mon', value: 0.5, ...(own && { text: '30 min' }) }, { name: 'Tue', value: 1, ...(own && { text: '1 h' }) }], ...(own && { totalText: '1 h 30 min' }) }
            : { labels: ['Mon', 'Tue'], series: [{ name: 'Build', values: [0.5, 1], ...(own && { texts: ['30 min', '1 h'] }) }] };
          return { entrance, update: await run(), given: (window as any).given as number[] | undefined };
        }, [tag, printed, source] as const);
        const donut = tag === 'void-donut-chart';
        // A ring prints its total from the first frame with something in it.
        expect(frames.entrance.filter(Boolean), tag).toEqual([donut ? TOTAL : '1 h 22 min|2 h 30 min']);
        expect(frames.update, tag).toEqual([donut ? '1 h 30 min' : '30 min|1 h']);
        // The function never sees a number on its way.
        if (source === 'function') for (const v of frames.given!) expect([1.383, 2.5, 3.883, 0.5, 1, 1.5]).toContain(Number(v.toFixed(6)));
      }
    });
  });
}

test('a text that changes alone is read at once', async ({ page }) => {
  for (const tag of ['void-bar-chart', 'void-line-chart']) {
    await show(page, tag, { source: 'data' });
    await page.locator('#c svg').focus();
    await page.keyboard.press('Home');
    await show1(page);
    await settle(page);
    expect(await texts(page, `.${tag}-tooltip-value`)).toEqual(['<b>82 min</b>']);
    expect(await texts(page, 'tbody td')).toEqual(['<b>82 min</b>', ...TEXTS.slice(1)]);
    expect(await spoken(page)).toBe('Mon, Build <b>82 min</b>');
  }
});

/** The same data in the attribute, with another text for the first value: one that looks like markup, and stays text. */
const show1 = (page: Page) => page.evaluate(() => {
  const el = document.getElementById('c')!;
  el.setAttribute('data', el.getAttribute('data')!.replace('1 h 22 min', '<b>82 min</b>'));
});

test('formatAxis writes the axis, and its margin holds the words', async ({ page }) => {
  for (const tag of ['void-bar-chart', 'void-line-chart']) {
    await show(page, tag, { source: 'function' });
    await page.evaluate(() => ((document.getElementById('c') as any).formatAxis = (hours: number) => `${hours * 60} minutes`));
    await settle(page);
    await settle(page);
    const ticks = page.locator(`#c .${tag}-y-axis text`);
    await expect(ticks.first()).toHaveText('0 minutes');
    const chart = (await page.locator('#c svg').boundingBox())!;
    for (const tick of await ticks.all()) expect((await tick.boundingBox())!.x).toBeGreaterThanOrEqual(chart.x - 0.5);
  }
});

test('words keep their order in a page of the other direction', async ({ page }) => {
  // Where the digit 1 and the last word of "1 … 22 …" are drawn: the first is at the start of its own language.
  const firstIsLeft = (selector: string) => page.locator(`#c ${selector}`).first().evaluate((el) => {
    if (el instanceof SVGTextContentElement) {
      // Firefox does not count the two characters that isolate the words.
      const count = el.getNumberOfChars();
      const edge = el.textContent!.startsWith('\u2068') && count === el.textContent!.length ? 1 : 0;
      return el.getExtentOfChar(edge).x < el.getExtentOfChar(count - 1 - edge).x;
    }
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, (node) => (node.textContent!.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP));
    const node = walk.nextNode() as Text;
    const at = (i: number) => {
      const range = document.createRange();
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      return range.getBoundingClientRect().left;
    };
    return at(0) < at(node.length - 1);
  });
  for (const dir of ['ltr', 'rtl']) {
    await page.evaluate((dir) => (document.documentElement.dir = dir), dir);
    for (const [words, left] of [['1 h 22 min', true], ['1 שעה 22 דקות', false]] as const) {
      const options = { source: 'data', values: [1.383, 2.5], texts: [words, words] } as const;
      await show(page, 'void-bar-chart', { ...options, attrs: { 'show-value': '', 'show-table': '' } });
      await page.locator('#c svg').focus();
      await page.keyboard.press('Home');
      await settle(page);
      for (const place of ['.void-bar-chart-values text', '.void-bar-chart-tooltip-value', 'tbody td']) expect(await firstIsLeft(place), `${dir} ${words} ${place}`).toBe(left);
      expect(await spoken(page)).toBe(`Mon, Build ${words}`);
      await show(page, 'void-donut-chart', { ...options, attrs: { 'show-value': '' } });
      for (const place of ['.void-donut-chart-labels span', '.void-donut-chart-row b']) expect(await firstIsLeft(place), `${dir} ${words} ${place}`).toBe(left);
    }
  }
});

test('long words stay inside the line chart and inside the ring', async ({ page }) => {
  await show(page, 'void-line-chart', { source: 'data', width: 420, attrs: { 'show-value': '' } });
  const chart = (await page.locator('#c').boundingBox())!;
  for (const text of await page.locator('#c .void-line-chart-values text').all()) {
    const box = (await text.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(chart.x - 0.5);
    expect(box.x + box.width).toBeLessThanOrEqual(chart.x + chart.width + 0.5);
  }
  await show(page, 'void-donut-chart', { source: 'data', width: 420, attrs: { 'show-total': '' } });
  const ring = (await page.locator('#c svg').boundingBox())!;
  const total = (await page.locator('#c .void-donut-chart-total bdi').boundingBox())!;
  expect(total.width).toBeLessThan(ring.width * 0.7);
});
