// SPDX-License-Identifier: MIT
//
// The entrance animation of the charts with the durations of the built theme, whose minifier may write a time in
// another unit than the source does (`700ms` as `.7s`). The page's clock is Playwright's, so how far an animation
// has got does not depend on how busy the machine is.
import { test, expect, load, type Page } from '../helpers/test';

const SERIES = `{"labels":["Mon","Tue","Wed"],"series":[{"name":"Visitors","values":[120,180,150]}]}`;
const SEGMENTS = `{"segments":[{"name":"Search","value":48},{"name":"Direct","value":23},{"name":"Email","value":29}]}`;
const CHARTS = [
  { tag: 'void-bar-chart', attrs: `data='${SERIES}'` },
  { tag: 'void-line-chart', attrs: `data='${SERIES}'` },
  { tag: 'void-donut-chart', attrs: `data='${SEGMENTS}'` },
  { tag: 'void-gauge', attrs: `value="60"` },
];

/**
 * Adds the chart on the paused clock and runs the frames of its first 100 ms. The bar and line charts are drawn at
 * their real width, which they get from a `ResizeObserver`: the paused clock does not hold that back, so it can
 * report after those frames, and the chart would change its width between two readings. The clock therefore waits
 * for a report to an observer of the test's own, which comes right after the one to the chart's older observer.
 */
async function appear(page: Page, tag: string, attrs: string, style = ''): Promise<void> {
  await load(page, '/charts');
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
  await page.evaluate(
    async ([tag, attrs, style]) => {
      document.getElementById('root')!.insertAdjacentHTML('beforeend', `<${tag} id="c" aria-label="Chart" style="width: 220px; ${style}" ${attrs}></${tag}>`);
      const chart = document.getElementById('c') as HTMLElement & { updateComplete: Promise<unknown> };
      await chart.updateComplete;
      await new Promise<void>((resolve) => {
        const observer = new ResizeObserver(() => {
          observer.disconnect();
          resolve();
        });
        observer.observe(chart.querySelector('svg')!);
      });
    },
    [tag, attrs, style] as const,
  );
  await page.clock.runFor(100);
  if (/bar|line/.test(tag)) {
    const width = await page.locator('#c svg').evaluate((svg: SVGSVGElement) => svg.viewBox.baseVal.width - svg.getBoundingClientRect().width);
    expect(width, 'the chart is drawn at its real width').toBeCloseTo(0, 0);
  }
}

/** What is drawn, without the phase it is marked with. The line chart is revealed through a style of the `<svg>`. */
const drawing = (page: Page) => page.locator('#c svg').evaluate((svg) => `${svg.getAttribute('style')} ${svg.innerHTML}`);
const phase = (page: Page) => page.locator('#c svg').getAttribute('data-phase');

for (const { tag, attrs } of CHARTS) {
  test.describe(tag, () => {
    test('is still animating shortly after it appears, and is still by the end', async ({ page }) => {
      await appear(page, tag, attrs);
      expect(await phase(page)).toBe('animating');
      const early = await drawing(page);
      await page.clock.runFor(300);
      expect(await phase(page)).toBe('animating');
      const later = await drawing(page);
      expect(later).not.toBe(early);
      // 700 ms, and for the last bar two delays of 40 ms more.
      await page.clock.runFor(500);
      expect(await phase(page)).toBe('idle');
      const end = await drawing(page);
      expect(end).not.toBe(later);
      await page.clock.runFor(1000);
      expect(await drawing(page)).toBe(end);
    });

    test('shows the final state at once with --void-anim-scale: 0', async ({ page }) => {
      await appear(page, tag, attrs, '--void-anim-scale: 0');
      expect(await phase(page)).toBe('idle');
      const first = await drawing(page);
      await page.clock.runFor(1000);
      expect(await drawing(page)).toBe(first);
    });

    test('shows the final state at once with reduced motion', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await appear(page, tag, attrs);
      expect(await phase(page)).toBe('idle');
      const first = await drawing(page);
      await page.clock.runFor(1000);
      expect(await drawing(page)).toBe(first);
    });
  });
}
