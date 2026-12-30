// SPDX-License-Identifier: MIT
//
// Every control with an `error` attribute of its own shows the message, alone and inside a void-field, looks
// like the others doing it, and is described by the message. Measured against <void-input>, not against numbers.
import { readFileSync } from 'node:fs';
import { expect, load, settle, test, type Page } from '../helpers/test';

const OPTIONS = '<void-option value="a">Alpha</void-option>';
const MESSAGE = 'Choose another one';

/** Tag: [markup, the element that has the border and is what assistive technology reads]. */
const CONTROLS: Record<string, [markup: string, box: string]> = {
  'void-input': ['<void-input @></void-input>', 'input'],
  'void-textarea': ['<void-textarea @></void-textarea>', 'textarea'],
  'void-select': ['<void-select @><select><option>One</option></select></void-select>', 'select'],
  'void-combobox': [`<void-combobox @><void-combobox-content>${OPTIONS}</void-combobox-content></void-combobox>`, '.void-combobox-input'],
  'void-multiselect': [`<void-multiselect @><void-multiselect-content>${OPTIONS}</void-multiselect-content></void-multiselect>`, '.void-multiselect-trigger'],
  'void-date-picker': ['<void-date-picker @></void-date-picker>', '.void-date-picker-input'],
  'void-file-upload': ['<void-file-upload @></void-file-upload>', '.void-file-upload-dropzone'],
};

/** Not form controls: the wrapper itself, and one file in a list. */
const OTHERS = ['void-field', 'void-file-chip'];

async function mount(page: Page, markup: string): Promise<void> {
  await page.evaluate((html) => { document.querySelector('main')!.innerHTML = html; }, `<div style="inline-size: 24rem">${markup}</div>`);
  await settle(page);
}

const withError = (tag: string, message = MESSAGE) => CONTROLS[tag][0].replace('@', `id="c" aria-label="C" error="${message}"`);

const look = (page: Page, box: string) =>
  page.locator('#c').evaluate((host, box) => {
    const message = host.querySelector(`.${host.localName}-error`)!;
    const style = getComputedStyle(message);
    const field = host.querySelector(box)!;
    return {
      message: { color: style.color, fontSize: style.fontSize, lineHeight: style.lineHeight, fontFamily: style.fontFamily },
      edge: getComputedStyle(field).borderTopColor,
      gap: message.getBoundingClientRect().top - field.getBoundingClientRect().bottom,
    };
  }, box);

test.beforeEach(({ page }) => load(page, '/blank'));

test('the list below has every control with an error attribute', () => {
  const manifest = JSON.parse(readFileSync(new URL('../../../packages/ui/dist/custom-elements.json', import.meta.url), 'utf8'));
  const tags = manifest.modules
    .flatMap((m: any) => m.declarations ?? [])
    .filter((d: any) => d.tagName && d.attributes?.some((a: any) => a.name === 'error'))
    .map((d: any) => d.tagName);
  expect(tags.sort()).toEqual([...Object.keys(CONTROLS), ...OTHERS].sort());
});

for (const [tag, [, box]] of Object.entries(CONTROLS)) {
  for (const [where, wrap] of [
    ['alone', (m: string) => m],
    ['in a void-field', (m: string) => `<void-field label="Label">${m}<void-field-helper>Help</void-field-helper></void-field>`],
  ] as const) {
    test(`${tag} ${where}: \`error\` shows its message, as on void-input`, async ({ page }) => {
      await mount(page, wrap(withError('void-input')));
      const input = await look(page, 'input');

      await mount(page, wrap(withError(tag)));
      await expect(page.getByText(MESSAGE, { exact: true })).toHaveCount(1);
      await expect(page.getByText(MESSAGE, { exact: true })).toBeVisible();
      await expect(page.locator(`#c ${box}`)).toHaveAttribute('aria-invalid', 'true');
      const own = await look(page, box);
      expect(own.message).toEqual(input.message);
      expect(own.edge).toBe(input.edge);
      // The drop zone is a panel, not a line of text, and has a wider gap of its own.
      if (tag !== 'void-file-upload') expect(own.gap).toBeCloseTo(input.gap, 1);

      await page.locator('#c').evaluate((c) => c.removeAttribute('error'));
      await expect(page.getByText(MESSAGE, { exact: true })).toHaveCount(0);
      await expect(page.locator(`#c ${box}`)).not.toHaveAttribute('aria-invalid', 'true');
    });
  }
}

for (const [tag, [, box]] of Object.entries(CONTROLS)) {
  const control = (page: Page) => page.locator(`#c ${box}`);
  const setError = (page: Page, message: string | null) =>
    page.locator('#c').evaluate((c, message) => (message === null ? c.removeAttribute('error') : c.setAttribute('error', message)), message);

  test(`${tag}: its message describes it and is announced`, async ({ page }) => {
    await mount(page, withError(tag));
    await expect(control(page)).toHaveAccessibleDescription(MESSAGE);
    await expect(page.getByRole('alert')).toHaveText(MESSAGE);

    await setError(page, 'Still not that one');
    await expect(control(page)).toHaveAccessibleDescription('Still not that one');
    await expect(page.getByRole('alert')).toHaveText('Still not that one');

    await setError(page, null);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(control(page)).not.toHaveAttribute('aria-describedby');

    await setError(page, MESSAGE);
    await expect(control(page)).toHaveAccessibleDescription(MESSAGE);
  });

  test(`${tag}: its message keeps a description the author wrote on the control`, async ({ page }) => {
    await mount(page, `<p id="own">Written by the author</p>${withError(tag, '')}`);
    await control(page).evaluate((c) => c.setAttribute('aria-describedby', 'own'));
    await setError(page, MESSAGE);
    await expect(control(page)).toHaveAccessibleDescription(`Written by the author ${MESSAGE}`);
    await setError(page, null);
    await expect(control(page)).toHaveAccessibleDescription('Written by the author');
    await expect(control(page)).toHaveAttribute('aria-describedby', 'own');
  });

  test(`${tag}: a copy is described by its own message only`, async ({ page }) => {
    await mount(page, withError(tag));
    await page.locator('#c').evaluate((c) => {
      const copy = c.cloneNode(true) as HTMLElement;
      copy.id = 'copy';
      copy.setAttribute('error', 'Of the copy');
      c.after(copy);
    });
    await settle(page);
    await expect(page.locator(`#copy ${box}`)).toHaveAccessibleDescription('Of the copy');
    await expect(control(page)).toHaveAccessibleDescription(MESSAGE);
  });

  // A void-field does not wire a drop zone, which is a button with its own name.
  if (tag === 'void-file-upload') continue;
  test(`${tag} in a void-field: described by its message and by the helper`, async ({ page }) => {
    await mount(page, `<void-field label="Label">${withError(tag)}<void-field-helper>Help</void-field-helper></void-field>`);
    await expect(control(page)).toHaveAccessibleDescription(new RegExp(MESSAGE));
    await expect(control(page)).toHaveAccessibleDescription(/Help/);
    await setError(page, null);
    await expect(control(page)).toHaveAccessibleDescription('Help');
    await setError(page, MESSAGE);
    await expect(control(page)).toHaveAccessibleDescription(new RegExp(MESSAGE));
    await expect(control(page)).toHaveAccessibleDescription(/Help/);
  });
}

test('void-select: its message stays the description when a morph takes the attribute off or replaces the select', async ({ page }) => {
  await mount(page, withError('void-select'));
  await page.locator('#c select').evaluate((s) => s.removeAttribute('aria-describedby'));
  await expect(page.locator('#c select')).toHaveAccessibleDescription(MESSAGE);
  await page.locator('#c select').evaluate((s) => s.replaceWith(document.createElement('select')));
  await expect(page.locator('#c select')).toHaveAccessibleDescription(MESSAGE);
});

test('a long message wraps under the date picker instead of widening it', async ({ page }) => {
  await mount(page, withError('void-date-picker', ''));
  const width = () => page.locator('#c').evaluate((c) => c.getBoundingClientRect().width);
  const before = await width();
  await page.locator('#c').evaluate((c) => c.setAttribute('error', 'This day is taken. Choose another day in the same week, or ask for a new appointment.'));
  await settle(page);
  expect(await width()).toBeCloseTo(before, 1);
  expect(await page.locator('.void-date-picker-error').evaluate((m) => m.scrollWidth <= m.clientWidth + 1)).toBe(true);
});
