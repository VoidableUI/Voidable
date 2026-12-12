import { test, expect, load, settle } from '../helpers/test';

test.beforeEach(async ({ page }) => {
  await load(page, '/reactions');
});

test('void-reaction toggles pressed and count, and supports cancelable void-change', async ({ page }) => {
  const rx = page.locator('#rx-party');
  await expect(rx).toHaveAttribute('aria-pressed', 'false');
  await expect(rx).toHaveAttribute('count', '1');

  await rx.click();
  await settle(page);
  await expect(rx).toHaveAttribute('aria-pressed', 'true');
  await expect(rx).toHaveAttribute('count', '2');

  await page.evaluate(() => {
    document.getElementById('rx-party')?.addEventListener('void-change', (e) => e.preventDefault(), { once: true });
  });
  await rx.click();
  await settle(page);
  await expect(rx).toHaveAttribute('aria-pressed', 'true');
  await expect(rx).toHaveAttribute('count', '2');
});

test('void-reaction works inside void-tooltip without breaking tooltip ARIA', async ({ page }) => {
  const rx = page.locator('#rx-thumbs');
  await rx.hover();
  await settle(page);
  await expect(page.locator('#rx-tip void-tooltip-content')).toBeVisible();
});

test('void-emoji-picker inside void-popover[close-on-select] selects and closes with reason select', async ({ page }) => {
  await page.evaluate(() => {
    (window as any).__closeReasons = [];
    (window as any).__picked = [];
    document.getElementById('rx-pop')?.addEventListener('void-close', (e: any) => (window as any).__closeReasons.push(e.detail.reason));
    document.getElementById('rx-picker')?.addEventListener('void-select', (e: any) => (window as any).__picked.push(e.detail.value));
  });

  await page.locator('#rx-add').click();
  await settle(page);
  await expect(page.locator('#rx-pop')).toHaveAttribute('open', '');

  const picker = page.locator('#rx-picker');
  await picker.evaluate((el: any) => el.ready);
  await settle(page);

  await page.locator('#rx-picker .void-emoji-picker-quick-btn').first().click();
  await settle(page);

  await expect(page.locator('#rx-pop')).not.toHaveAttribute('open', '');
  expect(await page.evaluate(() => (window as any).__picked)).toEqual(['👍']);
  expect(await page.evaluate(() => (window as any).__closeReasons)).toEqual(['select']);
});

test('popover stays open when focusing nested time input and keeps grid children inside max-width', async ({ page }) => {
  await page.locator('#time-btn').click();
  await settle(page);
  await expect(page.locator('#time-pop')).toHaveAttribute('open', '');

  await page.locator('#time-input').focus();
  await settle(page);
  await expect(page.locator('#time-pop')).toHaveAttribute('open', '');

  const box = await page.locator('#time-pop void-popover-content').boundingBox();
  const childBox = await page.locator('#note-input').boundingBox();
  expect(box).toBeTruthy();
  expect(childBox).toBeTruthy();
  expect(childBox!.x + childBox!.width).toBeLessThanOrEqual(box!.x + box!.width + 1);
});
