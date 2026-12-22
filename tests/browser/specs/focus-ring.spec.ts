// SPDX-License-Identifier: MIT
//
// The focus ring after an overlay moved focus: none when the user pressed (mouse or touch), shown when the
// user pressed a key. Opening and closing a <dialog> leaves focus on nothing for a moment, and a browser
// then shows a ring on whatever code focuses next (WebKit always; Chromium and Firefox when the press was on
// something that takes no focus).
import { test, expect, load, settle, expectAnimationsDone, type Page } from '../helpers/test';

/** Focus is on `id`, and it shows a ring or does not. */
async function expectFocus(page: Page, id: string, ring: boolean) {
  await expect(page.locator(`#${id}`)).toBeFocused();
  const state = await page.locator(`#${id}`).evaluate((el) => {
    const cs = getComputedStyle(el);
    return { focusVisible: el.matches(':focus-visible'), outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 };
  });
  expect(state, `ring on #${id}`).toEqual({ focusVisible: ring, outline: ring });
}

for (const input of ['mouse', 'touch'] as const) {
  test.describe(input, () => {
    test.use({ hasTouch: input === 'touch' });

    const press = async (page: Page, selector: string) => {
      if (input === 'touch') await page.locator(selector).tap();
      else await page.locator(selector).click();
      await settle(page);
    };
    const opened = async (page: Page) => {
      await expect(page.locator('#done')).toBeVisible();
      await expectAnimationsDone(page.locator('#settings > dialog'));
    };

    test.beforeEach(async ({ page }) => {
      await load(page, '/focus-ring');
    });

    test('a dialog opened, closed and opened again shows no ring on its tab or its opener', async ({ page }) => {
      await press(page, '#open-settings');
      await opened(page);
      await expectFocus(page, 'tab-general', false);
      await press(page, '#tab-themes');
      await expectFocus(page, 'tab-themes', false);
      await press(page, '#done');
      await expectFocus(page, 'open-settings', false);
      await press(page, '#open-settings');
      await opened(page);
      await expectFocus(page, 'tab-themes', false);
      if (input === 'touch') await page.touchscreen.tap(5, 5);
      else await page.mouse.click(5, 5);
      await expectFocus(page, 'open-settings', false);
    });

    test('a dialog opened from something that takes no focus shows no ring', async ({ page }) => {
      await press(page, '#open-plain');
      await opened(page);
      await expectFocus(page, 'tab-general', false);
    });

    test('a menu and the dialog it opens show no ring, nor does the menu button afterwards', async ({ page }) => {
      await press(page, '#menu-button');
      await expectFocus(page, 'menu-settings', false);
      await press(page, '#menu-button');
      await expectFocus(page, 'menu-button', false);
      await press(page, '#menu-button');
      await press(page, '#menu-settings');
      await opened(page);
      await expectFocus(page, 'tab-general', false);
      await press(page, '#done');
      await expectFocus(page, 'menu-button', false);
    });

    test('a text field a dialog focuses still shows its focus', async ({ page }) => {
      await press(page, '#open-rename');
      await expect(page.locator('#name')).toBeFocused();
      expect(await page.locator('#name').evaluate((el) => el.matches(':focus-visible'))).toBe(true);
    });

    test('the first key after a press brings the ring back', async ({ page }) => {
      await press(page, '#open-settings');
      await opened(page);
      await expectFocus(page, 'tab-general', false);
      await page.keyboard.press('ArrowRight');
      await expectFocus(page, 'tab-themes', true);
    });
  });
}

test('opened and closed with the keyboard, the ring shows where focus went', async ({ page }) => {
  await load(page, '/focus-ring');
  await page.locator('#before').focus();
  await page.keyboard.press('Tab');
  await expectFocus(page, 'open-settings', true);
  await page.keyboard.press('Enter');
  await expectFocus(page, 'tab-general', true);
  await page.keyboard.press('Escape');
  await expectFocus(page, 'open-settings', true);
});
