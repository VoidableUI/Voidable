// SPDX-License-Identifier: MIT
//
// A void-field with an error draws the error border on whatever its control
// draws as its box, not only on a bare input (#152), and announces its message.
import { test, expect, load, settle, type Page } from '../helpers/test';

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
  time: '.void-time-picker-input',
  tags: '.void-tags-input',
  pin: '.void-pin-cell',
  color: '.void-color-picker-field',
  compose: ':scope',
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

test.describe('announcing the message', () => {
  const mount = async (page: Page, attrs = '') => {
    await load(page, '/blank');
    await page.evaluate((attrs) => {
      document.getElementById('root')!.innerHTML =
        `<void-field id="f" label="Email" ${attrs}><void-input name="email"></void-input></void-field><button id="next">Next</button>`;
    }, attrs);
    await settle(page);
  };
  const setError = async (page: Page, error: string) => {
    await page.evaluate((error) => ((document.getElementById('f') as any).error = error), error);
    await settle(page);
  };

  test('a message that appears after the user left the field changes a live region that was already there', async ({ page }) => {
    await mount(page);
    const region = page.locator('#f [aria-live="polite"]');
    await expect(region).toHaveCount(1);
    // Present to assistive technology while empty: not display: none, not hidden.
    expect(await region.evaluate((el) => el.checkVisibility({ visibilityProperty: true }))).toBe(true);
    const before = await region.elementHandle();
    await page.locator('#f input').focus();
    await page.locator('#next').focus();
    await setError(page, 'Enter an e-mail address');
    await expect(region).toHaveText('Enter an e-mail address');
    expect(await region.evaluate((el, before) => el === before, before)).toBe(true);
    await expect(page.locator('#next')).toBeFocused();
    await expect(page.locator('#f input')).toHaveAccessibleDescription('Enter an e-mail address');
  });

  test('the empty live region takes no room, and the message is where the helper was', async ({ page }) => {
    await mount(page);
    const heights = () =>
      page.evaluate(() => {
        const f = document.getElementById('f')!;
        const bottom = (s: string) => f.querySelector(s)!.getBoundingClientRect().bottom;
        return { field: f.getBoundingClientRect().bottom, control: bottom('.void-field-control') };
      });
    const plain = await heights();
    expect(plain.field).toBe(plain.control);

    await mount(page);
    await page.evaluate(() => document.getElementById('f')!.insertAdjacentHTML('beforeend', '<void-field-helper>Work address</void-field-helper>'));
    await settle(page);
    const box = (s: string) => page.locator(`#f ${s}`).evaluate((el) => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.height]; });
    const helper = await box('void-field-helper');
    await setError(page, 'Not an address');
    expect(await box('.void-field-error')).toEqual(helper);
  });
});
