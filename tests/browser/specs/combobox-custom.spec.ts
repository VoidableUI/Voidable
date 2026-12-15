// SPDX-License-Identifier: MIT
//
// void-combobox with allow-custom: typed text that matches no option is the value (an editable combobox whose
// options are suggestions), committed on Enter and blur, submitted, reset, and announced with no option selected.
import { test, expect, load, settle, type Page } from '../helpers/test';

const state = (page: Page) =>
  page.evaluate(() => {
    const w = window as any;
    return { changes: w.changes.splice(0), inputs: w.inputs.splice(0), submits: w.submits.splice(0) };
  });
const value = (page: Page, id: string) => page.evaluate((i) => (document.getElementById(i) as any).value as string, id);

test.describe('void-combobox allow-custom', () => {
  test.beforeEach(async ({ page }) => {
    await load(page, '/combobox-custom');
    await state(page);
  });

  test('opens on the current text with every option, and an unchanged blur commits nothing', async ({ page }) => {
    const input = page.locator('#model input[role=combobox]');
    await expect(input).toHaveValue('initial-model');
    await input.click();
    await expect(input).toHaveAttribute('aria-expanded', 'true');
    await expect(input).toHaveValue('initial-model');
    await expect(page.locator('#model').getByRole('option')).toHaveCount(2);
    // No option has the initial (custom) value: none is selected.
    await expect(page.locator('#model void-option[aria-selected]')).toHaveCount(0);
    await input.press('Tab');
    await settle(page);
    expect((await state(page)).changes).toEqual([]);
    expect(await value(page, 'model')).toBe('initial-model');
  });

  test('typing a custom value and pressing Enter commits it and submits it with the form', async ({ page }) => {
    const input = page.locator('#model input[role=combobox]');
    await input.click();
    await input.fill('');
    await input.pressSequentially('my-tuned-7b');
    // Nothing matches: no list is shown.
    await expect(input).toHaveAttribute('aria-expanded', 'false');
    await input.press('Enter');
    await settle(page);
    await expect(page.locator('#model')).toHaveAttribute('value', 'my-tuned-7b');
    await expect(input).toHaveValue('my-tuned-7b');
    const s = await state(page);
    expect(s.changes).toEqual([['model', 'my-tuned-7b']]);
    expect(s.inputs.length).toBe('my-tuned-7b'.length + 1);
    expect(s.inputs.at(-1)).toEqual(['model', 'my-tuned-7b']);
    await page.locator('#b-submit').click();
    expect((await state(page)).submits.map((x: any) => x.model)).toEqual(['my-tuned-7b']);
  });

  test('a custom value committed on blur reaches the submission by the submit button', async ({ page }) => {
    const input = page.locator('#model input[role=combobox]');
    await input.click();
    await input.fill('typed-then-saved');
    await page.locator('#b-submit').click();
    await settle(page);
    const s = await state(page);
    expect(s.changes).toEqual([['model', 'typed-then-saved']]);
    expect(s.submits).toEqual([{ model: 'typed-then-saved', country: '', cased: 'gpt-4', after: '' }]);
    await expect(input).toHaveValue('typed-then-saved');
    await expect(input).toHaveAttribute('aria-expanded', 'false');
  });

  test('picking an option still chooses it, by pointer and by keyboard', async ({ page }) => {
    const input = page.locator('#model input[role=combobox]');
    await input.click();
    await page.locator('#model').getByRole('option', { name: 'Small 2' }).click();
    await settle(page);
    expect(await value(page, 'model')).toBe('small-2');
    await expect(input).toHaveValue('Small 2');
    await expect(page.locator('#model void-option[value="small-2"]')).toHaveAttribute('aria-selected', 'true');

    await input.fill('2');
    await input.press('ArrowDown');
    await expect(input).toHaveAttribute('aria-activedescendant', /.+/);
    await input.press('Enter');
    await settle(page);
    expect(await value(page, 'model')).toBe('large-2');
    // Typing an option's label (any case) chooses that option.
    await input.click();
    await input.fill('small 2');
    await input.press('Tab');
    await settle(page);
    expect(await value(page, 'model')).toBe('small-2');
    expect((await state(page)).changes.map((c: any) => c[1])).toEqual(['small-2', 'large-2', 'small-2']);
  });

  test('Escape puts the committed value back', async ({ page }) => {
    const input = page.locator('#model input[role=combobox]');
    await input.click();
    await input.fill('discarded');
    await input.press('Escape');
    await settle(page);
    await expect(input).toHaveValue('initial-model');
    expect(await value(page, 'model')).toBe('initial-model');
    expect((await state(page)).changes).toEqual([]);
  });

  test('reset restores the initial free-text value', async ({ page }) => {
    const input = page.locator('#model input[role=combobox]');
    await input.click();
    await input.fill('changed');
    await input.press('Tab');
    // Tab focused the next combobox, which opened its list over the buttons.
    await page.keyboard.press('Escape');
    await settle(page);
    expect(await value(page, 'model')).toBe('changed');
    await page.locator('#b-reset').click();
    await settle(page);
    expect(await value(page, 'model')).toBe('initial-model');
    await expect(input).toHaveValue('initial-model');
  });

  test('a press elsewhere commits the edit', async ({ page }) => {
    const input = page.locator('#model input[role=combobox]');
    await input.click();
    await input.fill('pressed-away');
    await page.locator('main').click({ position: { x: 5, y: 5 } });
    await settle(page);
    expect(await value(page, 'model')).toBe('pressed-away');
    expect((await state(page)).changes).toEqual([['model', 'pressed-away']]);
  });

  test('text that differs from an option only by case is kept as typed, through blur, reopening and a morph', async ({ page }) => {
    const input = page.locator('#cased input[role=combobox]');
    const selected = page.locator('#cased void-option[aria-selected]');
    // An initial value in another case selects nothing either.
    await expect(input).toHaveValue('gpt-4');
    await expect(selected).toHaveCount(0);

    await input.click();
    await input.fill('GPT-5');
    await input.press('Enter');
    await settle(page);
    expect(await value(page, 'cased')).toBe('GPT-5');
    await expect(selected).toHaveCount(1);

    // The chosen option's case is corrected by typing; the list still filters ignoring case.
    await input.fill('gpt-5');
    await expect(page.locator('#cased').getByRole('option')).toHaveText(['GPT-5']);
    await input.press('Tab');
    await page.keyboard.press('Escape');
    await settle(page);
    expect(await value(page, 'cased')).toBe('gpt-5');
    await expect(input).toHaveValue('gpt-5');
    await expect(input).toHaveAttribute('aria-expanded', 'false');
    await expect(selected).toHaveCount(0);

    await input.click();
    await expect(input).toHaveAttribute('aria-expanded', 'true');
    await expect(input).toHaveValue('gpt-5');
    await expect(selected).toHaveCount(0);
    await input.press('Escape');

    // A morph to the server's markup (the old value) keeps it.
    const carried = await page.evaluate(() => {
      const el = document.getElementById('cased') as any;
      const incoming = el.cloneNode(true) as Element;
      incoming.setAttribute('value', 'GPT-5');
      el.voidBeforeMorph(incoming);
      return incoming.getAttribute('value');
    });
    expect(carried).toBe('gpt-5');

    expect((await state(page)).changes).toEqual([['cased', 'GPT-5'], ['cased', 'gpt-5']]);
    await page.locator('#b-submit').click();
    expect((await state(page)).submits.map((x: any) => x.cased)).toEqual(['gpt-5']);
  });

  test('reset restores an initial value that differs from an option only by case', async ({ page }) => {
    const input = page.locator('#cased input[role=combobox]');
    await input.click();
    // The label in any case names the option when its value is another word.
    await input.fill('germany');
    await input.press('Enter');
    await settle(page);
    expect(await value(page, 'cased')).toBe('de');
    await expect(input).toHaveValue('Germany');
    await page.locator('#b-reset').click();
    await settle(page);
    expect(await value(page, 'cased')).toBe('gpt-4');
    await expect(input).toHaveValue('gpt-4');
    await expect(page.locator('#cased void-option[aria-selected]')).toHaveCount(0);
  });

  test('without allow-custom, typed text is never the value', async ({ page }) => {
    const input = page.locator('#strict input[role=combobox]');
    await input.click();
    await input.pressSequentially('Nowhere');
    await expect(input).toHaveAttribute('aria-expanded', 'true');
    await input.press('Tab');
    await settle(page);
    expect(await value(page, 'strict')).toBe('');
    const s = await state(page);
    expect(s.changes).toEqual([]);
    expect(s.inputs).toEqual([]);
  });
});
