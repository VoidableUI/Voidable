// SPDX-License-Identifier: MIT
//
// Text at 200% on a phone (WCAG 1.4.4): a page has no room beside a heading for an action, a label or a second
// figure, so they go under it. At the normal size the same phone keeps them side by side.
import { test, expect, load, settle, type Page } from '../helpers/test';

const measure = (page: Page) =>
  page.evaluate(() => {
    const text = (el: Element) => { const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
    const overlaps: string[] = [];
    for (const head of document.querySelectorAll('void-page-head, void-section-head')) {
      const kids = [...head.children].map((el) => ({ name: `${el.localName} in ${head.localName}`, ...text(el) }));
      kids.forEach((a, i) => kids.slice(i + 1).forEach((b) => {
        if (a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) overlaps.push(`${a.name} and ${b.name}`);
      }));
    }
    const at = (id: string) => document.getElementById(id)!.getBoundingClientRect();
    const figures = [...document.querySelectorAll('#figures > void-figure')].map((f) => f.getBoundingClientRect());
    return {
      overlaps,
      overflow: document.documentElement.scrollWidth - innerWidth,
      eyebrowBelowBar: text(document.getElementById('eyebrow')!).t >= at('bar').bottom - 1,
      actionBesideTitle: at('action').top < at('title').bottom,
      figuresPerRow: figures.filter((f) => Math.abs(f.top - figures[0]!.top) < 1).length,
    };
  });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page, '/large-text');
});

test('text at 200% on a phone: nothing covers a heading or the bar, and the page is as wide as the screen', async ({ page }) => {
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  await settle(page);
  expect(await measure(page)).toEqual({ overlaps: [], overflow: 0, eyebrowBelowBar: true, actionBesideTitle: false, figuresPerRow: 1 });
});

for (const width of [390, 320]) {
  test(`text at the normal size, ${width}px: one action stays beside the title and figures stand in pairs`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await settle(page);
    const m = await measure(page);
    expect(m.actionBesideTitle).toBe(true);
    expect(m.figuresPerRow).toBe(2);
  });
}

for (const size of ['100%', '200%']) {
  test(`text at ${size} on a phone: a page in a parent as wide as its content does not collapse`, async ({ page }) => {
    await page.evaluate((size) => {
      document.documentElement.style.fontSize = size;
      const main = document.querySelector('main')!;
      main.style.cssText = 'position: absolute; inset-inline-start: 0; inline-size: auto';
      main.querySelector('void-page')!.innerHTML = '<p>Text</p>';
    }, size);
    await settle(page);
    const width = await page.locator('void-page').evaluate((el) => el.getBoundingClientRect().width);
    expect(width).toBeGreaterThan(250);
    expect(width).toBeLessThanOrEqual(390);
  });
}
