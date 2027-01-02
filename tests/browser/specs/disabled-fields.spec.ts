// SPDX-License-Identifier: MIT
//
// A disabled field is as faint as every other disabled field. An element and its ancestors can each have an opacity,
// and they multiply, so what is compared is the product, against <void-input>.
import { expect, expectAnimationsDone, load, settle, test, type Page } from '../helpers/test';

const OPTIONS = '<void-option value="a">Alpha</void-option>';

/** Markup, and the element with the field's text in it. */
const FIELDS: Record<string, [markup: string, box: string]> = {
  textarea: ['<void-textarea @ value="abc"></void-textarea>', 'textarea'],
  select: ['<void-select><select @><option>One</option></select></void-select>', 'select'],
  combobox: [`<void-combobox @ value="a"><void-combobox-content>${OPTIONS}</void-combobox-content></void-combobox>`, '.void-combobox-input'],
  'time-picker': ['<void-time-picker @ value="20:45"></void-time-picker>', '.void-time-picker-input'],
  'date-picker': ['<void-date-picker @ value="2026-03-10"></void-date-picker>', '.void-date-picker-input'],
};

const WAYS: Record<string, (markup: string) => string> = {
  disabled: (m) => m.replace('@', 'disabled'),
  'in a disabled fieldset': (m) => `<fieldset disabled>${m.replace('@', '')}</fieldset>`,
};

async function look(page: Page, markup: string, selector: string) {
  await page.evaluate((html) => { document.querySelector('main')!.innerHTML = html; }, markup);
  await settle(page);
  await expectAnimationsDone(page.locator('main'));
  return page.locator(`main ${selector}`).evaluate((el) => {
    let opacity = 1;
    for (let e: Element | null = el; e; e = e.parentElement) opacity *= Number(getComputedStyle(e).opacity);
    const { backgroundColor, borderTopColor, color } = getComputedStyle(el);
    return { opacity, backgroundColor, borderTopColor, color };
  });
}

test.beforeEach(({ page }) => load(page, '/blank'));

for (const [way, wrap] of Object.entries(WAYS)) {
  const input = '<void-input @ value="abc"></void-input>';

  for (const [name, [markup, box]] of Object.entries(FIELDS)) {
    test(`${name} ${way} looks like an input ${way}`, async ({ page }) => {
      const reference = await look(page, wrap(input), 'input');
      expect(reference.opacity).toBeLessThan(1);
      expect(await look(page, wrap(markup), box)).toEqual(reference);
    });
  }

  test(`the button of a date picker ${way} fades as much as its text, and does not answer the pointer`, async ({ page }) => {
    const reference = await look(page, wrap(input), 'input');
    const icon = await look(page, wrap(FIELDS['date-picker'][0]), '.void-date-picker-icon');
    expect(icon.opacity).toBe(reference.opacity);
    await page.locator('.void-date-picker-icon').hover({ force: true });
    await settle(page);
    await expect(page.locator('.void-date-picker-icon')).toHaveCSS('color', icon.color);
    await page.locator('.void-date-picker-icon').click({ force: true });
    await page.locator('.void-date-picker-input').click({ force: true });
    await expect(page.locator('void-date-picker')).not.toHaveAttribute('open');
  });

  test(`an \`aria-disabled\` of the page's own gives a date picker the same look, compared with one ${way}`, async ({ page }) => {
    for (const part of ['.void-date-picker-input', '.void-date-picker-icon']) {
      const reference = await look(page, wrap(FIELDS['date-picker'][0]), part);
      expect(await look(page, FIELDS['date-picker'][0].replace('@', 'aria-disabled="true"'), part)).toEqual(reference);
    }
  });

  test(`the message of a date picker ${way} is as strong as the one of an input`, async ({ page }) => {
    const reference = await look(page, wrap(input.replace('@', '@ error="Wrong"')), '.void-input-error');
    expect(await look(page, wrap(FIELDS['date-picker'][0].replace('@', '@ error="Wrong"')), '.void-date-picker-error')).toEqual(reference);
  });
}
