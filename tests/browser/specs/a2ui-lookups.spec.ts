// SPDX-License-Identifier: MIT
//
// `@voidable/a2ui`: what the user types leaves for the agent only when they act. Real keys and presses, and the test
// counts the calls that leave, not only what the card shows. The rest of the rule is in
// packages/a2ui/tests/agent-calls.test.ts.
import { test, expect, settle, type Page } from '../helpers/test';
import { addAxe } from '../helpers/axe';

/** Longer than the pause in typing after which `live` sends. */
const PAUSE = 700;

const field = (page: Page) => page.getByRole('textbox', { name: 'Customer' });
const answer = (page: Page) => page.locator('[data-a2ui-id="answer"]');
const sent = (page: Page): Promise<string[]> => page.evaluate(() => (window as any).__calls.map((c: any) => c.args.q));
const errors = (page: Page): Promise<unknown[]> => page.evaluate(() => (window as any).__errors);
const reply = (page: Page, n: number, value: string) => page.evaluate(([i, v]) => (window as any).__answer(i, v), [n, value] as const);

async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/a2ui-lookups?${query}`);
  await expect(field(page)).toHaveValue('draft');
  await page.waitForFunction(() => typeof (window as any).__settle === 'function', undefined, { polling: 50 });
  await settle(page);
}

test('NoLookupOnMountOrRestoredInput: opening and typing send nothing', async ({ page }) => {
  for (const calls of ['action', 'live', 'off']) {
    await open(page, `calls=${calls}`);
    await page.waitForTimeout(PAUSE);
    expect(await sent(page), calls).toEqual([]);
  }
  await open(page);
  await field(page).fill('');
  await field(page).pressSequentially('ada');
  await page.waitForTimeout(PAUSE);
  expect(await sent(page)).toEqual([]);
  expect(await errors(page)).toEqual([]);
});

test('EnterLookupPreservesDraft: the answer comes into the card, the field keeps text, caret and focus', async ({ page }) => {
  await open(page);
  await field(page).fill('');
  await field(page).pressSequentially('ada');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await expect.poll(() => sent(page)).toEqual(['ada']);
  expect(await page.evaluate(() => (window as any).__submits)).toEqual([[{ functionName: 'lookup', sent: true }]]);
  await reply(page, 0, 'Ada Lovelace');
  await expect(answer(page)).toHaveText('Ada Lovelace');
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue('ada');
  expect(await field(page).evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(2);
  expect(await page.evaluate(() => (window as any).__actions)).toEqual([]);
});

test('a press on the lookup button sends once, a press on Cancel sends no lookup', async ({ page }) => {
  await open(page);
  await field(page).fill('ada');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__actions)).toEqual(['cancel']);
  expect(await sent(page)).toEqual([]);
  await page.getByRole('button', { name: 'Look up' }).click();
  await page.waitForTimeout(100);
  expect(await sent(page)).toEqual(['ada']);
  await reply(page, 0, 'Ada Lovelace');
  await expect(answer(page)).toHaveText('Ada Lovelace');
});

test('LiveOptInOnlyOnNewEdit: live sends one lookup after a pause in typing', async ({ page }) => {
  await open(page, 'calls=live');
  await field(page).press('End');
  await field(page).pressSequentially(' two', { delay: 30 });
  await expect.poll(() => sent(page)).toEqual(['draft two']);
  // Leaving the field is not an edit.
  await field(page).blur();
  await page.waitForTimeout(PAUSE);
  expect(await sent(page)).toEqual(['draft two']);
});

test('ActivationRequiredEvenWithOptIn: typing never sends such a function, Enter does', async ({ page }) => {
  await open(page, 'calls=live&fn=guarded');
  await field(page).fill('');
  await field(page).pressSequentially('ada');
  await page.waitForTimeout(PAUSE);
  expect(await sent(page)).toEqual([]);
  expect(await errors(page)).toEqual([]);
  await page.keyboard.press('Enter');
  await expect.poll(() => sent(page)).toEqual(['ada']);
  await reply(page, 0, 'Ada Lovelace');
  await expect(answer(page)).toHaveText('Ada Lovelace');
});

test('a failed lookup says so in the card, which stays usable', async ({ page }) => {
  for (const theme of ['dark', 'light']) {
    await open(page, `theme=${theme}`);
    await field(page).press('Enter');
    await expect.poll(() => sent(page)).toEqual(['draft']);
    await page.evaluate(() => (window as any).__refuse(0));
    const notice = page.locator('.void-a2ui-notice');
    await expect(notice).toBeVisible();
    await addAxe(page);
    const violations = await page.evaluate(async () => (await (window as any).axe.run('#card')).violations.map((v: any) => v.id));
    expect(violations, theme).toEqual([]);
    await expect(field(page)).toBeFocused();
    await field(page).press('Enter');
    await expect.poll(() => sent(page)).toEqual(['draft', 'draft']);
    await reply(page, 1, 'Found');
    await expect(answer(page)).toHaveText('Found');
    await expect(notice).toHaveCount(0);
  }
});
