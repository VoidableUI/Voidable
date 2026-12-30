// SPDX-License-Identifier: MIT
//
// <void-menu>: the menu that is always on the page. One item is its tab stop, also when the menu is open from the start.
import { test, expect, load, settle, type Page } from '../helpers/test';

const menu = (first = '') => `<button id="before">Before</button>
  <void-menu open aria-label="File"><void-menu-content>
    <void-menu-item id="a" value="a"${first}>New</void-menu-item><void-menu-item id="b" value="b">Open</void-menu-item><void-menu-item id="c" value="c">Save</void-menu-item>
  </void-menu-content></void-menu><button id="after">After</button>`;

async function mount(page: Page, html: string): Promise<void> {
  await load(page, '/blank');
  await page.evaluate((html) => { document.getElementById('root')!.innerHTML = html; }, html);
  await settle(page);
}

test('Tab goes into a menu that is open in the markup, to one item, and on out of it', async ({ page }) => {
  await mount(page, menu());
  await page.locator('#before').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#a')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#b')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#after')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('#b')).toBeFocused();
});

test('the tab stop skips a disabled item, and moves on when its item is disabled', async ({ page }) => {
  await mount(page, menu(' disabled'));
  const stops = page.locator('void-menu-item[tabindex="0"]');
  await expect(stops).toHaveText(['Open']);
  await page.locator('#a').evaluate((el) => el.removeAttribute('disabled'));
  await page.locator('#b').evaluate((el) => el.setAttribute('disabled', ''));
  await settle(page);
  await expect(stops).toHaveText(['New']);
  await page.locator('#before').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#a')).toBeFocused();
});
