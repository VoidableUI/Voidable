// SPDX-License-Identifier: MIT
//
// void-spinner carries visually hidden, absolutely positioned text. The host must be its containing
// block: otherwise the text belongs to an outer scroller, stays behind when the list around the
// spinner scrolls and stretches that outer scroller. The page is an unpositioned scrolling list
// inside a dialog that scrolls as well.
import { test, expect, load, settle, openAndSettle, type Page } from '../helpers/test';

const dialogBody = (page: Page) => page.locator('#dlg void-dialog-body');
const surface = (page: Page) => page.locator('#dlg').locator('[part~="surface"]');

async function open(page: Page): Promise<void> {
  await load(page, '/spinner-scroll');
  // Waits on the title: the animation of a spinner never ends.
  await openAndSettle(page.locator('#open'), page.locator('#dlg void-dialog-title'));
  await settle(page);
  // Both scroll: the list, and the dialog around it.
  for (const scroller of [page.locator('#list'), dialogBody(page)]) {
    expect(await scroller.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(40);
  }
}

/** Ids of the spinners whose hidden text lies outside them (by more than a rounding error). */
const strays = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('#list void-spinner [data-void-sr]'))
      .filter((text) => {
        const t = text.getBoundingClientRect();
        const h = text.parentElement!.getBoundingClientRect();
        return t.top < h.top - 0.5 || t.bottom > h.bottom + 0.5 || t.left < h.left - 0.5 || t.right > h.right + 0.5;
      })
      .map((text) => text.parentElement!.id),
  );

test('the hidden text stays inside its spinner when the list scrolls', async ({ page }) => {
  await open(page);
  expect(await page.locator('#list void-spinner [data-void-sr]').count()).toBe(90);
  expect(await strays(page)).toEqual([]);
  await page.locator('#list').evaluate((el) => { el.scrollTop = 1000; });
  expect(await page.locator('#list').evaluate((el) => el.scrollTop)).toBe(1000);
  expect(await strays(page)).toEqual([]);
});

test('spinners scrolled out of the list do not stretch the dialog', async ({ page }) => {
  await open(page);
  const heights = async () => [
    await dialogBody(page).evaluate((el) => el.scrollHeight),
    await surface(page).evaluate((el) => el.scrollHeight),
  ];
  const before = await heights();
  await page.locator('#list').evaluate((el) => el.replaceChildren());
  expect(before).toEqual(await heights());
});
