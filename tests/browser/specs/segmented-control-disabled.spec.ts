// SPDX-License-Identifier: MIT
//
// Segmented control disabled states:
// - `aria-disabled="true"` dims via colours (focus ring stays opacity 1), shows
//   cursor: not-allowed, stays in the tab order for aria-describedby, and blocks changes.
// - `disabled` dims with opacity: 0.5, pointer-events: none, and leaves the tab order.
import { expect, load, test, type Page } from '../helpers/test';

test.beforeEach(async ({ page }) => {
  await load(page, '/blank');
});

async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate(async (h) => {
    const d = document.createElement('div');
    d.id = 'case';
    d.innerHTML = h;
    document.body.append(d);
    await (window as any).__settle(d);
  }, html);
}

test('aria-disabled="true" looks disabled, keeps focus ring at full strength, and blocks changes', async ({ page }) => {
  await mount(
    page,
    `<button id="before">Before</button>
     <void-segmented-control id="enabled" value="a" aria-label="Enabled">
       <void-segmented-control-item value="a">Alpha</void-segmented-control-item>
       <void-segmented-control-item value="b">Beta</void-segmented-control-item>
     </void-segmented-control>
     <void-segmented-control id="sc" value="a" aria-label="Mode" aria-disabled="true" aria-describedby="why">
       <void-segmented-control-item id="sc-a" value="a">Alpha</void-segmented-control-item>
       <void-segmented-control-item id="sc-b" value="b">Beta</void-segmented-control-item>
     </void-segmented-control>
     <p id="why">Locked by policy.</p>`,
  );

  await page.locator('#before').focus();
  await page.keyboard.press('Tab');
  // Focus moves through #enabled first, then #sc-a.
  await page.keyboard.press('Tab');
  await expect(page.locator('#sc-a')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#sc')).toHaveAttribute('value', 'a');

  await page.locator('#sc-b').click({ force: true });
  await expect(page.locator('#sc')).toHaveAttribute('value', 'a');

  const look = await page.evaluate(() => {
    const enabled = document.getElementById('enabled')!;
    const disabled = document.getElementById('sc')!;
    const enabledItem = enabled.querySelector('void-segmented-control-item')!;
    const disabledItem = document.getElementById('sc-a')!;
    const sDisabled = getComputedStyle(disabled);
    const sItemDis = getComputedStyle(disabledItem);
    const sEnabled = getComputedStyle(enabled);
    const sItemEn = getComputedStyle(enabledItem);
    return {
      opacity: sDisabled.opacity,
      cursor: sDisabled.cursor,
      itemCursor: sItemDis.cursor,
      hostBg: sDisabled.backgroundColor,
      enabledHostBg: sEnabled.backgroundColor,
      itemColor: sItemDis.color,
      enabledItemColor: sItemEn.color,
    };
  });
  expect(look.opacity).toBe('1');
  expect(look.cursor).toBe('not-allowed');
  expect(look.itemCursor).toBe('not-allowed');
  expect(look.itemColor).not.toBe(look.enabledItemColor);

  await page.evaluate(() => document.getElementById('sc')!.removeAttribute('aria-disabled'));
  await page.locator('#sc-b').click();
  await expect(page.locator('#sc')).toHaveAttribute('value', 'b');
  expect(await page.locator('#sc').evaluate((el) => getComputedStyle(el).cursor)).not.toBe('not-allowed');
});

test('disabled hides pointer events, dims host, and leaves tab order', async ({ page }) => {
  await mount(
    page,
    `<button id="before">Before</button>
     <void-segmented-control id="sc" value="a" disabled aria-label="Mode">
       <void-segmented-control-item id="sc-a" value="a">Alpha</void-segmented-control-item>
       <void-segmented-control-item value="b">Beta</void-segmented-control-item>
     </void-segmented-control>
     <button id="after">After</button>`,
  );

  await page.locator('#before').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#after')).toBeFocused();

  const style = await page.locator('#sc').evaluate((el) => {
    const s = getComputedStyle(el);
    return { opacity: s.opacity, pointerEvents: s.pointerEvents, cursor: s.cursor };
  });
  expect(style.opacity).toBe('0.5');
  expect(style.pointerEvents).toBe('none');
});
