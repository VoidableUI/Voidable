// SPDX-License-Identifier: MIT
//
// A value that is missing (`null` in `data`) is not a zero: nothing is drawn for it, and it is read as a dash.
import { test, expect, load, settle, type Page } from '../helpers/test';

test.beforeEach(async ({ page }) => load(page, '/charts'));

/** A chart written in markup, `#c`, at rest. */
async function show(page: Page, tag: string, data: unknown, attrs = ''): Promise<void> {
  await page.evaluate(([tag, data, attrs]) => {
    document.getElementById('c')?.remove();
    return (window as any).addMarkup(`<${tag} id="c" aria-label="Hours" style="width: 400px; --void-anim-scale: 0" ${attrs} data='${data}'></${tag}>`);
  }, [tag, JSON.stringify(data), attrs] as const);
}
const series = (...values: Array<number | null>) => ({ labels: ['Mon', 'Tue', 'Wed', 'Thu'].slice(0, values.length), series: [{ name: 'Build', values }] });
const texts = (page: Page, selector: string) => page.locator(`#c ${selector}`).allTextContents();

for (const variant of ['filled', 'ticks', 'outline', 'wireframe']) {
  for (const orientation of ['vertical', 'horizontal']) {
    test(`bar chart, ${variant} ${orientation}: no bar, and a dash for its value`, async ({ page }) => {
      await show(page, 'void-bar-chart', series(1.5, 0, null), `show-value variant="${variant}" orientation="${orientation}"`);
      // The zero keeps its place: its pale strokes, or an empty bar.
      await expect(page.locator(variant === 'ticks' ? '#c .void-bar-chart-series > g' : '#c .void-bar-chart-bar')).toHaveCount(2);
      expect(await texts(page, '.void-bar-chart-values text')).toEqual(['1.5', '0', '–']);
      expect(await texts(page, 'tbody td')).toEqual(['1.5', '0', '–']);
    });
  }
}

test('line chart: a gap, a dot for a point between two gaps, and a dash', async ({ page }) => {
  for (const attrs of ['', 'interpolation="step"', 'variant="filled"']) {
    for (const shape of ['', 'sharp']) {
      await page.evaluate((shape) => (document.documentElement.dataset.shape = shape), shape);
      await show(page, 'void-line-chart', series(1, null, 2, null), `show-value ${attrs}`);
      // Each point is a dot, and the one with the latest value looks like the other.
      const dots = await page.locator('#c :is(.void-line-chart-dots, .void-line-chart-latest) circle').evaluateAll((all) => all.map((el) => {
        const { fill, stroke, strokeWidth, opacity } = getComputedStyle(el);
        const box = el.getBoundingClientRect();
        return JSON.stringify([fill, stroke, strokeWidth, opacity, getComputedStyle(el.parentElement!).opacity, Math.round(box.width * 10), Math.round(box.height * 10)]);
      }));
      expect(dots).toHaveLength(2);
      expect(new Set(dots).size).toBe(1);
      expect(await texts(page, '.void-line-chart-values text')).toEqual(['1', '–', '2', '–']);
    }
  }
});

test('line chart: a point without neighbours has its dot also without the latest value', async ({ page }) => {
  await show(page, 'void-line-chart', series(1, null, 2, 3), 'hide-latest');
  await expect(page.locator('#c circle')).toHaveCount(1);
  await show(page, 'void-line-chart', series(1, 2, 2, 3), 'hide-latest');
  await expect(page.locator('#c circle')).toHaveCount(0);
});

test('line chart: the line does not go through the gap', async ({ page }) => {
  await show(page, 'void-line-chart', series(2, 2, null, 2));
  const zero = await page.locator('#c .void-line-chart-line').evaluate((el) => {
    const path = el as unknown as SVGPathElement;
    const box = path.getBBox();
    return { low: box.y + box.height, parts: path.getAttribute('d')!.match(/M/g)!.length };
  });
  const baseline = Number(await page.locator('#c .void-line-chart-zero').getAttribute('y1'));
  expect(zero.parts).toBe(2);
  expect(zero.low).toBeLessThan(baseline - 20);
});

test('donut chart: no share, and not in the total', async ({ page }) => {
  await show(page, 'void-donut-chart', { segments: [{ name: 'A', value: 3 }, { name: 'B', value: 0 }, { name: 'C', value: null }] }, 'show-total');
  expect(await texts(page, '.void-donut-chart-row em')).toEqual(['100%', '0%', '–']);
  expect(await texts(page, 'tbody td:nth-of-type(2)')).toEqual(['100%', '0%', '–']);
  expect(await texts(page, '.void-donut-chart-total')).toEqual(['3']);
  await page.locator('#c svg').focus();
  await page.keyboard.press('End');
  await settle(page);
  expect(await texts(page, '.void-donut-chart-total')).toEqual(['–']);
  await expect(page.locator('#c svg')).toHaveAttribute('aria-valuetext', 'C, –');
});

test('the box is never empty', async ({ page }) => {
  for (const tag of ['void-bar-chart', 'void-line-chart']) {
    await show(page, tag, series(1, null));
    await page.locator('#c svg').focus();
    await page.keyboard.press('End');
    await settle(page);
    expect(await texts(page, `.${tag}-tooltip-value`)).toEqual(['–']);
    await expect(page.locator('#c .void-line-chart-marker')).toHaveCount(0);
  }
});

test('a value that goes missing, and one that comes, while the drawing moves', async ({ page }) => {
  await show(page, 'void-bar-chart', series(4, null), 'show-value');
  const seen = await page.evaluate(async () => {
    const el = document.getElementById('c') as HTMLElement & { data: unknown; updateComplete: Promise<unknown> };
    el.style.setProperty('--void-anim-scale', '1');
    el.style.setProperty('--void-duration-chart-enter', '250ms');
    el.data = { labels: ['Mon', 'Tue'], series: [{ name: 'Build', values: [null, 4] }] };
    const frames: Array<{ bars: number; first: string }> = [];
    let moved = false;
    do {
      await new Promise((r) => requestAnimationFrame(r));
      await el.updateComplete;
      const moving = el.querySelector('svg')!.dataset.phase === 'animating';
      if (moving) frames.push({ bars: el.querySelectorAll('.void-bar-chart-bar').length, first: el.querySelector('.void-bar-chart-values text')!.textContent! });
      moved ||= moving;
    } while (!moved || el.querySelector('svg')!.dataset.phase === 'animating');
    return frames;
  });
  expect(new Set(seen.map((f) => `${f.bars} ${f.first}`))).toEqual(new Set(['1 –']));
  expect(await texts(page, '.void-bar-chart-values text')).toEqual(['–', '4']);
});
