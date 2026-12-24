// SPDX-License-Identifier: MIT
//
// The initial selection of a void-table whose elements are defined before the parser reaches it (a classic
// script in <head>, or a streamed page): rows arrive one by one, and a selected row that is not there yet is
// not a row that was removed.
import { randomUUID } from 'node:crypto';
import { test, expect, load, settle, type Page } from '../helpers/test';

const value = (page: Page, id: string) => page.locator(`#${id}`).evaluate((t) => (t as HTMLElement & { value: string[] }).value);
/** The first body cell text of each selected row, by its state for assistive technology and by its checkbox. */
const selected = (page: Page, id: string) =>
  page.locator(`#${id}`).evaluate((t) => {
    const rows = Array.from(t.querySelectorAll('tbody tr'));
    const name = (r: Element) => r.querySelector('td:nth-child(2)')!.textContent;
    return {
      rows: rows.filter((r) => r.getAttribute('aria-selected') === 'true').map(name),
      boxes: rows.filter((r) => (r.querySelector('void-checkbox, input') as HTMLInputElement).checked).map(name),
    };
  });
const both = (...names: string[]) => ({ rows: names, boxes: names });

/** Opens the page with the elements defined first and the response stopped inside table `mark`; returns what sends the rest. */
async function hold(page: Page, mark: string, rows: number): Promise<() => Promise<void>> {
  const sid = randomUUID();
  await page.goto(`/table-early?load=sync&hold=${mark}&sid=${sid}`, { waitUntil: 'commit' });
  await expect(page.locator(`#${mark} tbody tr`)).toHaveCount(rows);
  // The table has worked with the rows it has.
  await expect(page.locator(`#${mark} tbody tr[aria-selected]`)).toHaveCount(rows);
  expect(await page.evaluate(() => document.readyState)).toBe('loading');
  return async () => {
    expect((await page.request.get(`/release/${sid}`)).status()).toBe(204);
    await page.waitForLoadState('load');
    await settle(page);
  };
}

for (const mode of ['sync', 'defer']) {
  test(`the initial selection is kept (load=${mode})`, async ({ page }) => {
    await load(page, `/table-early?load=${mode}`);
    expect(await value(page, 'plain')).toEqual(['b', 'c']);
    await expect(page.locator('#plain')).toHaveAttribute('value', '["b","c"]');
    expect(await selected(page, 'plain')).toEqual(both('b', 'c'));

    expect(await value(page, 'native')).toEqual(['b', 'd']);
    expect(await selected(page, 'native')).toEqual(both('b', 'd'));
    expect(await value(page, 'checked')).toEqual(['a', 'b', 'd']);
    expect(await selected(page, 'checked')).toEqual(both('a', 'b', 'd'));

    // A value no row has is still dropped once the table is complete, and a single table keeps one row.
    expect(await value(page, 'unknown')).toEqual(['b']);
    expect(await value(page, 'single')).toEqual(['b']);
    expect(await selected(page, 'single')).toEqual(both('b'));

    expect(await value(page, 'sorted')).toEqual(['0', '3']);
    expect(await selected(page, 'sorted')).toEqual(both('alpha', 'delta'));
  });
}

test('value survives a pause in the middle of the table', async ({ page }) => {
  const release = await hold(page, 'value', 2);
  expect(await value(page, 'value')).toEqual(['b', 'd']);
  await release();
  expect(await value(page, 'value')).toEqual(['b', 'd']);
  await expect(page.locator('#value')).toHaveAttribute('value', '["b","d"]');
  expect(await selected(page, 'value')).toEqual(both('b', 'd'));
  expect(await page.locator('#form').evaluate((f) => new FormData(f as HTMLFormElement).getAll('rows'))).toEqual(['b', 'd']);
});

test('checked boxes on both sides of a pause are selected, and what the user did during it stays', async ({ page }) => {
  const release = await hold(page, 'checked', 2);
  expect(await value(page, 'checked')).toEqual(['a', 'b']);
  // Not a pointer click: WebKit draws no frames for a page this short until it has loaded, so Playwright's wait for a stable box never ends.
  await page.locator('#checked').getByRole('checkbox', { name: 'Select a' }).evaluate((box) => (box as HTMLElement).click());
  await expect.poll(() => value(page, 'checked')).toEqual(['b']);
  await release();
  expect(await value(page, 'checked')).toEqual(['b', 'd']);
  expect(await selected(page, 'checked')).toEqual(both('b', 'd'));
});

test('rows known by position keep it when the table is sorted during a pause', async ({ page }) => {
  const release = await hold(page, 'sorted', 3);
  await release();
  expect(await value(page, 'sorted')).toEqual(['0', '3']);
  expect(await selected(page, 'sorted')).toEqual(both('alpha', 'delta'));
  expect(await page.locator('#sorted tbody tr td:nth-child(2)').allInnerTexts()).toEqual(['alpha', 'bravo', 'charlie', 'delta']);
});

test('a row removed after the page has loaded leaves the selection', async ({ page }) => {
  await load(page, '/table-early?load=sync');
  await page.locator('#plain tr[data-value="b"]').evaluate((r) => r.remove());
  await expect.poll(() => value(page, 'plain')).toEqual(['c']);
});
