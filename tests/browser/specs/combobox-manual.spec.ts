// SPDX-License-Identifier: MIT
//
// void-combobox with manual: a search-only picker. Nothing is listed until the user types, the application answers
// void-input with the options, and `loading` stands for the wait.
import { test, expect, load, settle, type Page } from '../helpers/test';

const events = (page: Page) => page.evaluate(() => (window as any).log.splice(0) as [string, string, string][]);
const answer = async (page: Page) => {
  await page.evaluate(() => (window as any).pending());
  await settle(page);
};
const value = (page: Page, id: string) => page.evaluate((i) => (document.getElementById(i) as any).value as string, id);
const selection = (page: Page, id: string) =>
  page.evaluate((i) => {
    const el = document.querySelector<HTMLInputElement>(`#${i} input`)!;
    return el.value.slice(el.selectionStart!, el.selectionEnd!);
  }, id);

test.describe('void-combobox manual', () => {
  test.beforeEach(async ({ page }) => {
    await load(page, '/combobox-manual');
    await events(page);
  });

  test('focus, a press and the arrow keys list nothing before the user types', async ({ page }) => {
    const input = page.locator('#people input');
    const list = page.locator('#people void-combobox-content');
    await expect(input).toHaveValue('Person 7');
    await input.click();
    // The text is selected, so typing replaces it.
    await expect.poll(() => selection(page, 'people')).toBe('Person 7');
    for (const key of ['ArrowDown', 'ArrowUp', 'Alt+ArrowDown']) await input.press(key);
    await settle(page);
    await expect(list).toBeHidden();
    await expect(input).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#people')).not.toHaveAttribute('open');
    expect(await events(page)).toEqual([]);
    // Nor does `open` from script.
    await page.evaluate(() => ((document.getElementById('people') as any).open = true));
    await settle(page);
    await expect(list).toBeHidden();
    await expect(page.locator('#people')).not.toHaveAttribute('open');
  });

  test('typing shows searching, then the answer, unfiltered; a choice keeps its label', async ({ page }) => {
    const input = page.locator('#people input');
    const list = page.locator('#people void-combobox-content');
    const status = page.locator('#people').getByRole('status');
    await input.click();
    await page.keyboard.type('4');
    await settle(page);
    await expect(input).toHaveValue('4');
    await expect(list).toBeVisible();
    await expect(input).toHaveAttribute('aria-expanded', 'true');
    await expect(list).toHaveAttribute('aria-busy', 'true');
    await expect(status).toHaveText('Searching...');
    expect(await list.evaluate((el) => getComputedStyle(el, '::after').content)).toContain('Searching...');
    // The option of the last answer is not offered for this text.
    await expect(page.locator('#people').getByRole('option')).toHaveCount(0);
    // Enter waits for the answer: no choice, no submission, the list stays.
    await input.press('Enter');
    await expect(list).toBeVisible();
    expect(await page.evaluate(() => (window as any).submits.length)).toBe(0);

    await answer(page);
    await expect(page.locator('#people').getByRole('option')).toHaveCount(20);
    await expect(status).toHaveText('20 options available');
    await expect(list).not.toHaveAttribute('aria-busy');
    await expect(input).not.toHaveAttribute('aria-activedescendant');
    await input.press('ArrowDown');
    await input.press('ArrowDown');
    await expect(page.locator('#people void-option[active]')).toHaveText('Person 14');
    await expect(input).toHaveAttribute('aria-activedescendant', /.+/);
    await input.press('Enter');
    await settle(page);
    await expect(list).toBeHidden();
    await expect(input).toHaveValue('Person 14');
    await expect(status).toHaveText('');
    expect(await value(page, 'people')).toBe('p14');
    expect(await events(page)).toEqual([
      ['people', 'void-input', '4'],
      ['people', 'void-open', 'keyboard'],
      ['people', 'void-close', 'select'],
      ['people', 'void-change', 'p14'],
    ]);

    // The next search starts by typing over the text, and the label outlives the option.
    expect(await selection(page, 'people')).toBe('Person 14');
    await page.keyboard.type('99');
    await answer(page);
    await expect(page.locator('#people void-option[value="p14"]')).toHaveCount(0);
    await input.press('Escape');
    await settle(page);
    await expect(input).toHaveValue('Person 14');
    await page.locator('#b-submit').click();
    expect(await page.evaluate(() => (window as any).submits)).toEqual([{ person: 'p14', tag: '' }]);
    await page.locator('#b-reset').click();
    await settle(page);
    await expect(input).toHaveValue('Person 7');
  });

  test('no match says so; emptying the field closes the list and leaving restores the choice', async ({ page }) => {
    await page.evaluate(() => ((window as any).auto = true));
    const input = page.locator('#people input');
    const list = page.locator('#people void-combobox-content');
    await input.fill('nobody');
    await settle(page);
    await expect(list).toBeVisible();
    await expect(list).toHaveAttribute('empty');
    await expect(page.locator('#people').getByRole('status')).toHaveText('No options found');

    await input.fill('');
    await settle(page);
    await expect(list).toBeHidden();
    await expect(input).toHaveValue('');
    await expect(input).toHaveAttribute('aria-expanded', 'false');
    // Typing again searches again.
    await page.keyboard.type('12');
    await expect(list).toBeVisible();
    await input.fill('');
    await input.press('Tab');
    await expect(input).toHaveValue('Person 7');
    expect(await value(page, 'people')).toBe('p7');
    expect((await events(page)).filter((e) => e[1] === 'void-change')).toEqual([]);
  });

  test('a pointer chooses an option, and a press elsewhere abandons the search', async ({ page }) => {
    await page.evaluate(() => ((window as any).auto = true));
    const input = page.locator('#people input');
    await input.fill('person 500');
    await page.locator('#people').getByRole('option', { name: 'Person 5000' }).click();
    await settle(page);
    expect(await value(page, 'people')).toBe('p5000');
    await expect(input).toHaveValue('Person 5000');
    await expect(input).toBeFocused();
    await input.fill('person 3');
    await page.locator('h1').click();
    await expect(page.locator('#people void-combobox-content')).toBeHidden();
    await expect(input).toHaveValue('Person 5000');
    expect((await events(page)).filter((e) => e[1] === 'void-close').map((e) => e[2])).toEqual(['select', 'outside']);
  });

  test('a cancelled close keeps the list and its text', async ({ page }) => {
    await page.evaluate(() => {
      (window as any).auto = true;
      document.getElementById('people')!.addEventListener('void-close', (e) => e.preventDefault(), { once: true });
    });
    const input = page.locator('#people input');
    await input.fill('77');
    await input.press('Escape');
    await settle(page);
    await expect(input).toHaveValue('77');
    await expect(page.locator('#people').getByRole('option').first()).toHaveText('Person 77');
    await input.press('Escape');
    await expect(input).toHaveValue('Person 7');
  });

  test('with allow-custom, typed text is the value on Enter, on leaving and on a press elsewhere', async ({ page }) => {
    const input = page.locator('#tags input');
    const list = page.locator('#tags void-combobox-content');
    await input.click();
    await page.keyboard.type('urgent');
    await settle(page);
    await expect(list).toBeVisible();
    await answer(page);
    // Suggestions only: none is no failed search.
    await expect(list).toBeHidden();
    await expect(page.locator('#tags').getByRole('status')).toHaveText('');
    await input.press('Enter');
    await settle(page);
    expect(await value(page, 'tags')).toBe('urgent');
    await expect(input).toHaveValue('urgent');

    await input.fill('later');
    await input.press('Tab');
    await settle(page);
    expect(await value(page, 'tags')).toBe('later');
    await expect(list).toBeHidden();

    await input.fill('person 1');
    await answer(page);
    await expect(list).toBeVisible();
    await page.locator('h1').click();
    await settle(page);
    // The text names an option: its value.
    expect(await value(page, 'tags')).toBe('p1');
    await expect(input).toHaveValue('Person 1');

    await input.fill('dropped');
    await input.press('Escape');
    await settle(page);
    await expect(input).toHaveValue('Person 1');

    await input.fill('');
    await input.press('Tab');
    await settle(page);
    expect(await value(page, 'tags')).toBe('');
    const log = (await events(page)).filter((e) => e[0] === 'tags');
    expect(log.filter((e) => e[1] === 'void-change').map((e) => e[2])).toEqual(['urgent', 'later', 'p1', '']);
    // One close per opening.
    expect(log.filter((e) => e[1] === 'void-close').length).toBe(log.filter((e) => e[1] === 'void-open').length);
  });

  test('in a dialog, Escape closes the list first, and the dialog when no list shows', async ({ page }) => {
    await page.evaluate(() => {
      (window as any).auto = true;
      (document.getElementById('d') as any).open = true;
    });
    await settle(page);
    const input = page.locator('#inner input');
    await input.click();
    await page.keyboard.type('8');
    await expect(page.locator('#inner void-combobox-content')).toBeVisible();
    await input.press('Escape');
    await settle(page);
    await expect(page.locator('#inner void-combobox-content')).toBeHidden();
    await expect(page.locator('#d')).toHaveAttribute('open');
    await input.press('Escape');
    await settle(page);
    await expect(page.locator('#d')).not.toHaveAttribute('open');
  });
});
