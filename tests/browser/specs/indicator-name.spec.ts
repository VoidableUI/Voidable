// SPDX-License-Identifier: MIT
//
// The name of an indicator: a dot without a count is only "notification", and an aria-label written on the
// indicator replaces the built-in name. The docs ask for one on every dot, so the browser has to report it.
import { test, expect, load } from '../helpers/test';

test('an aria-label on an indicator replaces the built-in name', async ({ page }) => {
  await load(page, 'blank');
  await page.evaluate(async () => {
    const d = document.createElement('div');
    d.id = 'case';
    d.innerHTML = `
      <void-indicator id="plain"><void-button>Inbox</void-button></void-indicator>
      <void-indicator id="named" aria-label="New comments"><void-button>Comments</void-button></void-indicator>`;
    document.body.append(d);
    await (window as any).__settle(d);
  });
  await expect(page.locator('#plain')).toHaveAccessibleName('notification');
  await expect(page.locator('#named')).toHaveAccessibleName('New comments');

  await page.locator('#named').evaluate(async (el: any) => {
    el.count = 3;
    await el.updateComplete;
  });
  await expect(page.locator('#named')).toHaveAccessibleName('New comments');
});
