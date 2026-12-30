// SPDX-License-Identifier: MIT
//
// The docs' example of a row with more actions than fit (patterns/page-head.mdx): two buttons, then a menu
// behind a three-dot button. The menu opens by keyboard and by touch, and every action in it can be chosen.
import { readFileSync } from 'node:fs';
import type { Browser } from '@playwright/test';
import { test, expect, load, settle, type Page } from '../helpers/test';

const PAGE = new URL('../../../docs/src/content/docs/patterns/page-head.mdx', import.meta.url);
const EXAMPLE = /export const more = `([\s\S]*?)`;/.exec(readFileSync(PAGE, 'utf8'))?.[1] ?? '';
const IN_MENU = ['Move', 'Duplicate', 'Export', 'Make private', 'Archive', 'Delete'];

async function show(page: Page): Promise<void> {
  await load(page, '/blank');
  await page.evaluate((html) => {
    document.documentElement.setAttribute('data-anim-speed', 'off');
    const root = document.getElementById('root')!;
    root.innerHTML = html;
    const chosen: string[] = [];
    Object.assign(window, { chosen });
    root.addEventListener('void-select', (e) => chosen.push((e as CustomEvent<{ value: string }>).detail.value));
  }, EXAMPLE);
  await settle(page);
}

const chosen = (page: Page) => page.evaluate(() => (window as unknown as { chosen: string[] }).chosen);
const values = IN_MENU.map((label) => label.toLowerCase().replace(' ', '-'));

test('the row shows two actions and a named menu button', async ({ page }) => {
  await show(page);
  await expect(page.getByRole('button')).toHaveCount(3);
  for (const name of ['Rename', 'Share', 'More actions']) await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
});

test('every action in the menu can be chosen by keyboard', async ({ page }) => {
  await show(page);
  const more = page.getByRole('button', { name: 'More actions' });
  for (const [i, label] of IN_MENU.entries()) {
    await more.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitem')).toHaveText(IN_MENU);
    await expect(page.getByRole('menuitem', { name: IN_MENU[0], exact: true })).toBeFocused();
    for (let n = 0; n < i; n++) await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menuitem', { name: label, exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitem', { name: label, exact: true })).toBeHidden();
  }
  expect(await chosen(page)).toEqual(values);
});

async function phone(browser: Browser, baseURL: string | undefined): Promise<Page> {
  // Firefox has no isMobile emulation.
  const mobile = browser.browserType().name() !== 'firefox' ? { isMobile: true } : {};
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, ...mobile });
  return context.newPage();
}

test('every action in the menu can be chosen by touch on a phone', async ({ browser, baseURL }) => {
  const page = await phone(browser, baseURL);
  await show(page);
  for (const label of IN_MENU) {
    await page.getByRole('button', { name: 'More actions' }).tap();
    const item = page.getByRole('menuitem', { name: label, exact: true });
    await expect(item).toBeInViewport({ ratio: 1 });
    await item.tap();
    await expect(item).toBeHidden();
  }
  expect(await chosen(page)).toEqual(values);
  await page.context().close();
});
