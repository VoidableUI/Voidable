// SPDX-License-Identifier: MIT
//
// The stepper buttons of a number input carry the name of their field, as the accessibility tree exposes it, so a
// reader moving from button to button hears which number each one changes.
import { test, expect, load, settle, type Locator, type Page } from '../helpers/test';

async function put(page: Page, html: string): Promise<void> {
  await load(page, '/i18n');
  await page.evaluate((h) => { document.body.innerHTML = `<main>${h}</main>`; }, html);
  await settle(page);
}

async function expectNames(host: Locator, up: string, down: string): Promise<void> {
  await expect(host.locator('.void-number-input-btn-inc')).toHaveAccessibleName(up);
  await expect(host.locator('.void-number-input-btn-dec')).toHaveAccessibleName(down);
}

test('the names follow each way of naming the field', async ({ page }) => {
  await put(page, `
    <void-field label="Text size" required><void-number-input id="field" required></void-number-input></void-field>
    <void-number-input id="attr" label="Width"></void-number-input>
    <void-number-input id="aria" aria-label="Height"></void-number-input>
    <span id="a">Line</span> <span id="b">spacing</span>
    <void-number-input id="by" aria-labelledby="a b" controls="right"></void-number-input>
    <void-number-input id="none"></void-number-input>`);
  for (const [id, name] of [['field', 'Text size'], ['attr', 'Width'], ['aria', 'Height'], ['by', 'Line spacing']] as const) {
    await expect(page.locator(`#${id}`).getByRole('spinbutton')).toHaveAccessibleName(name);
    await expectNames(page.locator(`#${id}`), `Increase ${name}`, `Decrease ${name}`);
  }
  await expectNames(page.locator('#none'), 'Increase', 'Decrease');
});

test('the names follow a changed name and language', async ({ page }) => {
  await put(page, `
    <void-field label="Text size"><void-number-input id="field"></void-number-input></void-field>
    <span id="a">Rows</span>
    <void-number-input id="by" aria-labelledby="a"></void-number-input>`);
  await expectNames(page.locator('#by'), 'Increase Rows', 'Decrease Rows');
  await page.evaluate(() => {
    document.querySelector('void-field')!.setAttribute('label', 'Icon size');
    document.getElementById('a')!.textContent = 'Columns';
  });
  await expectNames(page.locator('#field'), 'Increase Icon size', 'Decrease Icon size');
  await expectNames(page.locator('#by'), 'Increase Columns', 'Decrease Columns');
  await page.evaluate(() => { document.documentElement.lang = 'fr'; });
  await expectNames(page.locator('#by'), 'Augmenter Columns', 'Diminuer Columns');
});

test('pressing a button steps its field and keeps its name', async ({ page }) => {
  await put(page, '<void-number-input aria-label="Seats" value="2" max="3"></void-number-input>');
  const up = page.getByRole('button', { name: 'Increase Seats' });
  await up.click();
  await expect(page.getByRole('spinbutton', { name: 'Seats' })).toHaveValue('3');
  await expect(up).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Decrease Seats' })).toBeEnabled();
});
