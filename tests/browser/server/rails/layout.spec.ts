// SPDX-License-Identifier: MIT
//
// The topbar and sidebar layouts the gem's install generator copies into an application (the demo holds both,
// chosen by a cookie): their stylesheets leave the theme's padding of the components alone, and on a phone the
// title, the search field and the buttons of the page do not overlap, at 200% text either.
import { test, expect, settle, type Page } from '../shared';

const open = async (page: Page, path: string) => {
  await page.goto(path);
  await page.waitForFunction(() => !!customElements.get('void-dialog') && !!customElements.get('void-action-input'));
  await settle(page);
};

/** The padding of the first element each selector matches, with the gem's stylesheets on or off. */
const paddings = (page: Page, selectors: string[], gemStyles: boolean) =>
  page.evaluate(
    ([selectors, on]) => {
      const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')].filter((l) => /\/voidable-(layout|devise)/.test(l.href));
      if (!links.length) throw new Error('the page loads none of the stylesheets');
      for (const l of links) l.disabled = !on;
      const found = selectors.map((s) => [s, getComputedStyle(document.querySelector(s)!).padding]);
      for (const l of links) l.disabled = false;
      return Object.fromEntries(found) as Record<string, string>;
    },
    [selectors, gemStyles] as const,
  );

/** Creates a category, so that the list has a row, and returns its path. */
const createCategory = (page: Page) =>
  page.evaluate(async () => {
    const token = document.querySelector<HTMLMetaElement>('meta[name=csrf-token]')!.content;
    const response = await fetch('/categories', { method: 'POST', headers: { 'X-CSRF-Token': token }, body: new URLSearchParams({ 'category[name]': 'Layout' }) });
    return new URL(response.url).pathname;
  });

const destroyCategory = (page: Page, path: string) =>
  page.evaluate(async (path) => {
    const token = document.querySelector<HTMLMetaElement>('meta[name=csrf-token]')!.content;
    await fetch(path, { method: 'DELETE', headers: { 'X-CSRF-Token': token }, redirect: 'manual' });
  }, path);

for (const layout of ['topbar', 'sidebar']) {
  test.describe(`${layout} layout`, () => {
    test.beforeEach(async ({ context, baseURL }) => {
      await context.addCookies([{ name: 'layout', value: layout, url: baseURL! }]);
    });

    test('components have the padding they have with only the theme', async ({ page }) => {
      await open(page, '/categories');
      const path = await createCategory(page);
      try {
        await open(page, `${path}/edit`);
        await expect(page.locator(layout === 'sidebar' ? '.app-shell' : '.app-nav')).toHaveCount(1);
        const selectors = ['void-dialog-title', 'void-dialog-body', 'th', 'tbody tr.row-clickable td', 'void-dialog void-input input', 'void-button a'];
        const withLayout = await paddings(page, selectors, true);
        expect(withLayout).toEqual(await paddings(page, selectors, false));
        for (const s of selectors) expect(withLayout[s], `${s} has padding`).not.toBe('0px');
      } finally {
        await destroyCategory(page, path);
      }
    });

    for (const text of [100, 200]) {
      test(`on a phone nothing in the page's header overlaps, text at ${text}%`, async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await open(page, '/categories');
        await page.evaluate((text) => (document.documentElement.style.fontSize = `${text}%`), text);
        await settle(page);
        const parts = ['.app-content-header-breadcrumb', '.app-content-header-subtitle', '.app-content-header-search', '.app-content-header-right void-button', '.app-content-body', layout === 'sidebar' ? 'void-sidebar' : '.app-nav'];
        const boxes = [];
        for (const part of parts) boxes.push({ part, ...(await page.locator(part).boundingBox())! });
        for (const [i, a] of boxes.entries()) {
          expect(a.x, `${a.part} starts on the screen`).toBeGreaterThanOrEqual(0);
          expect(a.x + a.width, `${a.part} ends on the screen`).toBeLessThanOrEqual(390);
          for (const b of boxes.slice(i + 1)) {
            const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
            expect(apart, `${a.part} and ${b.part} are apart`).toBe(true);
          }
        }
        // The search field and the button are below the title and the subtitle.
        expect(boxes[2].y).toBeGreaterThanOrEqual(boxes[1].y + boxes[1].height);
        expect(boxes[3].y).toBeGreaterThanOrEqual(boxes[1].y + boxes[1].height);
      });
    }
  });
}
