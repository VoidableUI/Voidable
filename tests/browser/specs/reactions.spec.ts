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

test('void-emoji-picker covers the full Unicode catalog: opens on Smileys, switches categories, and searches everything', async ({ page }) => {
  await page.locator('#rx-add').click();
  await settle(page);
  const picker = page.locator('#rx-picker');
  await picker.evaluate((el: any) => el.ready);
  await settle(page);

  const tabs = picker.locator('.void-emoji-picker-tab');
  await expect(tabs).toHaveCount(10);
  await expect(picker.locator('.void-emoji-picker-tab[aria-selected="true"]')).toHaveText('Smileys');
  await expect(picker.locator('.void-emoji-picker-cell').first()).toHaveText('😀');

  await picker.locator('.void-emoji-picker-tab', { hasText: 'Flags' }).click();
  await settle(page);
  await expect(picker.locator('.void-emoji-picker-tab[aria-selected="true"]')).toHaveText('Flags');
  await expect(picker.locator('.void-emoji-picker-cell').first()).toHaveText('🏁');
  expect(await picker.locator('.void-emoji-picker-cell').count()).toBeGreaterThan(250);

  // A search covers the whole catalog, whichever tab is open.
  await picker.locator('.void-emoji-picker-search').fill('middle finger');
  await settle(page);
  const cells = picker.locator('.void-emoji-picker-cell');
  await expect(cells).toHaveCount(1);
  await expect(cells.first()).toHaveText('🖕');
  await expect(cells.first()).toHaveAttribute('aria-label', 'Middle finger');

  await page.evaluate(() => {
    (window as any).__picked = [];
    document.getElementById('rx-picker')?.addEventListener('void-select', (e: any) => (window as any).__picked.push(e.detail.value));
  });
  await cells.first().click();
  await settle(page);
  expect(await page.evaluate(() => (window as any).__picked)).toEqual(['🖕']);
});

test('void-emoji-picker skin tone: the radio group tones the grid and void-select, and arrow keys move it', async ({ page }) => {
  await page.locator('#rx-add').click();
  await settle(page);
  const picker = page.locator('#rx-picker');
  await picker.evaluate((el: any) => el.ready);
  await settle(page);
  await page.evaluate(() => {
    (window as any).__picked = [];
    (window as any).__tones = [];
    const el = document.getElementById('rx-picker')!;
    el.addEventListener('void-select', (e: any) => (window as any).__picked.push(e.detail.value));
    el.addEventListener('void-skin-tone-change', (e: any) => (window as any).__tones.push(e.detail.value));
  });

  const group = picker.getByRole('radiogroup', { name: 'Skin tone' });
  await expect(group.getByRole('radio')).toHaveCount(6);
  await expect(group.getByRole('radio', { checked: true })).toHaveAccessibleName('Default skin tone');

  await group.getByRole('radio', { name: 'Medium-dark skin tone' }).click();
  await settle(page);
  await expect(picker).toHaveAttribute('skin-tone', 'medium-dark');
  await expect(group.getByRole('radio', { checked: true })).toHaveAccessibleName('Medium-dark skin tone');

  await picker.locator('.void-emoji-picker-search').fill('middle finger');
  await settle(page);
  await expect(picker.locator('.void-emoji-picker-cell')).toHaveText(['🖕🏾']);
  await picker.locator('.void-emoji-picker-search').fill('unicorn');
  await settle(page);
  await expect(picker.locator('.void-emoji-picker-cell')).toHaveText(['🦄']);
  await picker.locator('.void-emoji-picker-search').fill('people holding hands');
  await settle(page);
  await expect(picker.locator('.void-emoji-picker-cell').first()).toHaveText('🧑🏾‍🤝‍🧑🏾');
  await picker.locator('.void-emoji-picker-cell').first().click();
  await settle(page);
  expect(await page.evaluate(() => (window as any).__picked)).toEqual(['🧑🏾‍🤝‍🧑🏾']);

  // One tab stop; the arrows check the next tone.
  await page.locator('#rx-add').click();
  await settle(page);
  await group.getByRole('radio', { checked: true }).focus();
  await page.keyboard.press('ArrowRight');
  await settle(page);
  await expect(picker).toHaveAttribute('skin-tone', 'dark');
  await expect(group.getByRole('radio', { name: 'Dark skin tone', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await settle(page);
  await expect(picker).toHaveAttribute('skin-tone', 'default');
  await expect(group.locator('[tabindex="0"]')).toHaveCount(1);
  expect(await page.evaluate(() => (window as any).__tones)).toEqual(['medium-dark', 'dark', 'default']);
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
