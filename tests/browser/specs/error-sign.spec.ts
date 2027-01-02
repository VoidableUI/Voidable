// SPDX-License-Identifier: MIT
//
// Every error message under a field or a control starts with the warning sign of the alert, so that it is not told
// by its colour alone: on the first line, at the start in both directions, in forced colours, and not read aloud.
import { test, expect, load, settle, type Page } from '../helpers/test';

const OPTION = '<void-option value="a">A</void-option>';
const LONG = 'This address is already used by another account, so choose another one or sign in with it instead';
const CONTROLS: Record<string, string> = {
  'void-field': '<void-field label="L" @><void-input></void-input></void-field>',
  'void-input': '<void-input aria-label="L" @></void-input>',
  'void-textarea': '<void-textarea aria-label="L" @></void-textarea>',
  'void-select': '<void-select aria-label="L" @><select><option>One</option></select></void-select>',
  'void-combobox': `<void-combobox aria-label="L" @><void-combobox-content>${OPTION}</void-combobox-content></void-combobox>`,
  'void-multiselect': `<void-multiselect aria-label="L" @><void-multiselect-content>${OPTION}</void-multiselect-content></void-multiselect>`,
  'void-date-picker': '<void-date-picker aria-label="L" @></void-date-picker>',
  'void-file-upload': '<void-file-upload aria-label="L" @></void-file-upload>',
};

async function mount(page: Page, dir = 'ltr') {
  await load(page, '/blank');
  await page.evaluate(([html, dir]) => {
    document.getElementById('root')!.innerHTML = `<div dir="${dir}" style="inline-size: 16rem; display: grid; gap: 1rem">${html}</div>`;
  }, [Object.values(CONTROLS).join('').replaceAll('@', `error="${LONG}"`), dir] as const);
  await settle(page);
}

const signs = (page: Page) =>
  page.evaluate((tags) => tags.map((tag) => {
    const message = document.querySelector(`.${tag}-error`)!;
    const sign = getComputedStyle(message, '::before');
    const style = getComputedStyle(message);
    const range = document.createRange();
    range.selectNodeContents(message);
    const lines = [...range.getClientRects()];
    const box = message.getBoundingClientRect();
    const middle = box.top + parseFloat(sign.top) + parseFloat(sign.height) / 2;
    const start = style.direction === 'rtl' ? (r: DOMRect) => box.right - r.right : (r: DOMRect) => r.left - box.left;
    return {
      tag,
      masked: (sign.maskImage || (sign as any).webkitMaskImage).startsWith('url('),
      colour: sign.backgroundColor === style.color,
      wraps: lines.length > 1,
      firstLine: middle > lines[0].top && middle < lines[0].bottom,
      atStart: parseFloat(style.direction === 'rtl' ? sign.right : sign.left) === 0,
      clear: lines.every((l) => start(l) >= parseFloat(sign.width)),
      overflow: message.scrollWidth > message.clientWidth,
    };
  }), Object.keys(CONTROLS));

for (const dir of ['ltr', 'rtl']) {
  test(`${dir}: the sign is at the start of the first line, beside a message that wraps`, async ({ page }) => {
    await mount(page, dir);
    for (const { tag, ...sign } of await signs(page)) {
      expect(sign, tag).toEqual({ masked: true, colour: true, wraps: true, firstLine: true, atStart: true, clear: true, overflow: false });
    }
    await expect(page.locator('.void-input-error').locator('..').locator('input')).toHaveAccessibleDescription(LONG);
  });
}

test.describe('forced colours', () => {
  test.use({ forcedColors: 'active' });
  test('the sign has the colour of text', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only in Playwright');
    await mount(page);
    const text = await page.evaluate(() => {
      const probe = document.body.appendChild(document.createElement('i'));
      probe.style.cssText = 'color: CanvasText; forced-color-adjust: none';
      return getComputedStyle(probe).color;
    });
    for (const tag of Object.keys(CONTROLS)) {
      expect(await page.locator(`.${tag}-error`).evaluate((el) => getComputedStyle(el, '::before').backgroundColor), tag).toBe(text);
    }
  });
});
