// SPDX-License-Identifier: MIT
//
// The Enter an input method consumes to commit its text is not the user's Enter: it sends, submits, picks and
// closes nothing. Safari ends the composition before that keydown, so `isComposing` is already false and only
// `keyCode` 229 tells. The events are synthetic: Playwright cannot drive a real input method.
import { test, expect, load, settle, type Page } from '../helpers/test';

const CONSUMED = [
  { name: 'during a composition', isComposing: true, keyCode: 229 },
  { name: 'ending a composition in Safari (isComposing false, keyCode 229)', isComposing: false, keyCode: 229 },
];
const PLAIN = { isComposing: false, keyCode: 13 };

async function mount(page: Page, html: string): Promise<void> {
  await load(page, '/blank');
  await page.evaluate((markup) => {
    const w = window as any;
    w.fired = [];
    const main = document.querySelector('main') ?? document.body;
    for (const type of ['void-submit', 'void-change', 'void-close', 'submit']) {
      main.addEventListener(type, (e) => {
        if (type === 'submit') e.preventDefault();
        w.fired.push(type);
      }, true);
    }
    main.innerHTML = markup;
  }, html);
  await settle(page);
}

const fired = (page: Page): Promise<string[]> => page.evaluate(() => (window as any).fired);

async function press(page: Page, selector: string, key: string, init: { isComposing: boolean; keyCode: number }): Promise<void> {
  await page.locator(selector).evaluate((el, { key, isComposing, keyCode }) => {
    const e = new KeyboardEvent('keydown', { key, isComposing, bubbles: true, cancelable: true });
    Object.defineProperty(e, 'keyCode', { value: keyCode });
    el.dispatchEvent(e);
  }, { key, ...init });
  await settle(page);
}

for (const { name, ...ime } of CONSUMED) {
  test.describe(`a key ${name}`, () => {
    test('does not send the draft of a compose input', async ({ page }) => {
      await mount(page, '<void-compose-input aria-label="Message"></void-compose-input>');
      const text = page.locator('void-compose-input textarea');
      await text.fill('にほん');
      await press(page, 'void-compose-input textarea', 'Enter', ime);
      expect(await fired(page)).not.toContain('void-submit');
      await expect(text).toHaveValue('にほん');
      await press(page, 'void-compose-input textarea', 'Enter', PLAIN);
      expect(await fired(page)).toContain('void-submit');
    });

    test('does not submit the form of an input', async ({ page }) => {
      await mount(page, `<form>
        <void-input id="a" name="a" aria-label="A"></void-input>
        <void-input name="b" aria-label="B"></void-input>
        <void-button type="submit">Save</void-button>
      </form>`);
      await press(page, '#a input', 'Enter', ime);
      expect(await fired(page)).not.toContain('submit');
      await press(page, '#a input', 'Enter', PLAIN);
      expect(await fired(page)).toContain('submit');
    });

    test('does not pick an option of a combobox or close its list', async ({ page }) => {
      await mount(page, `<void-combobox aria-label="City">
        <void-combobox-content>
          <void-option value="tokyo">Tokyo</void-option>
          <void-option value="osaka">Osaka</void-option>
        </void-combobox-content>
      </void-combobox>`);
      const box = page.locator('void-combobox');
      await box.locator('input').press('ArrowDown');
      await expect(box).toHaveAttribute('open', '');
      await expect(box.locator('void-option[active]')).toHaveCount(1);
      await press(page, 'void-combobox input', 'Enter', ime);
      await press(page, 'void-combobox input', 'Escape', ime);
      expect(await fired(page)).toEqual([]);
      await expect(box).toHaveAttribute('open', '');
      await press(page, 'void-combobox input', 'Enter', PLAIN);
      expect(await fired(page)).toContain('void-change');
    });
  });
}
