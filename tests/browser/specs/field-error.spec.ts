// SPDX-License-Identifier: MIT
//
// A void-field with an error draws the error border on whatever its control
// draws as its box, not only on a bare input (#152).
import { test, expect, load, type Page } from '../helpers/test';

/** The element that carries each control's border, within its host. */
const BOX: Record<string, string> = {
  input: 'input',
  number: ':scope',
  action: ':scope',
  select: 'select',
  combobox: '.void-combobox-input',
  multiselect: '.void-multiselect-trigger',
  textarea: 'textarea',
  date: '.void-date-picker-input',
  tags: '.void-tags-input',
  pin: '.void-pin-cell',
  color: '.void-color-picker-field',
  compose: '.void-compose-input-wrapper',
  files: '.void-file-upload-dropzone',
};

const border = (page: Page, id: string, sel: string) =>
  page.evaluate(({ id, sel }) => {
    const host = document.getElementById(id)!;
    const box = (sel === ':scope' ? host : host.querySelector(sel)) as HTMLElement;
    return box ? getComputedStyle(box).borderTopColor : null;
  }, { id, sel });

const error = (page: Page) =>
  page.evaluate(() => {
    const p = document.createElement('i');
    p.style.color = 'var(--void-color-error)';
    document.body.append(p);
    const c = getComputedStyle(p).color;
    p.remove();
    return c;
  });

test.beforeEach(async ({ page }) => load(page, '/field-error'));

for (const [id, sel] of Object.entries(BOX)) {
  test(`${id}: the box has the error border in a field with an error`, async ({ page }) => {
    expect(await border(page, id, sel)).not.toBeNull();
    expect(await border(page, id, sel)).toBe(await error(page));
  });
}

test('a field without an error leaves the number input border alone', async ({ page }) => {
  expect(await border(page, 'fine', ':scope')).not.toBe(await error(page));
});
