// SPDX-License-Identifier: MIT
//
// The error state of the controls that are not text fields: checkbox, radio, switch and slider, marked by
// a void-field with an error, by aria-invalid on the control, or by a blocked submit.
import { test, expect, load, settle, type Page } from '../helpers/test';

const mount = async (page: Page, markup: string, query = '') => {
  await load(page, `/blank${query}`);
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
  await page.evaluate((html) => { document.getElementById('root')!.innerHTML = html; }, markup);
  await settle(page);
};

const field = (control: string, error = 'Wrong') => `<void-field label="F" ${error && `error="${error}"`}>${control}</void-field>`;

/** Each control with an error, and the element that draws its edge. */
const CASES: [string, string, string][] = [
  ['checkbox', '<void-checkbox aria-invalid="true">A</void-checkbox>', '.void-checkbox-box'],
  ['checked checkbox', '<void-checkbox checked aria-invalid="true">A</void-checkbox>', '.void-checkbox-box'],
  ['mixed checkbox', '<void-checkbox indeterminate aria-invalid="true">A</void-checkbox>', '.void-checkbox-box'],
  ['checkbox in a field', field('<void-checkbox>A</void-checkbox>'), '.void-checkbox-box'],
  ['checkbox group in a field', field('<void-checkbox-group value=\'["a"]\'><void-checkbox value="a">A</void-checkbox><void-checkbox value="b">B</void-checkbox></void-checkbox-group>'), '.void-checkbox-box'],
  ['radio group', '<void-radio-group aria-label="R" value="a" aria-invalid="true"><void-radio value="a">A</void-radio><void-radio value="b">B</void-radio></void-radio-group>', '.void-radio-circle'],
  ['radio group in a field', field('<void-radio-group value="a"><void-radio value="a">A</void-radio><void-radio value="b">B</void-radio></void-radio-group>'), '.void-radio-circle'],
  ['switch', '<void-switch aria-label="S" aria-invalid="true"></void-switch>', '.void-switch-track'],
  ['switch in a field', field('<void-switch></void-switch>'), '.void-switch-track'],
  ['switch that is on, in a field', field('<void-switch checked></void-switch>'), '.void-switch-track'],
];

/** Of every edge: its colour against the error colour, and its contrast with the page outside it and with what is inside it. */
const edges = (page: Page, selector: string) =>
  page.evaluate((selector) => {
    const { rgba, bgOf, over, ratio } = (window as any).__color;
    const probe = document.createElement('i');
    probe.style.color = 'var(--void-color-error)';
    document.body.append(probe);
    const error = getComputedStyle(probe).color;
    probe.remove();
    return [...document.querySelectorAll<HTMLElement>(selector)].map((el) => {
      const cs = getComputedStyle(el);
      const page = bgOf(el.parentElement);
      const edge = over(rgba(cs.borderTopColor), page);
      return {
        error: cs.borderTopColor === error && parseFloat(cs.borderTopWidth) >= 1 && cs.borderTopStyle === 'solid',
        contrast: ratio(edge, page),
        // The page shows between the edge and the fill.
        gap: cs.backgroundClip === 'content-box' && parseFloat(cs.paddingTop) >= 1,
      };
    });
  }, selector);

for (const scheme of ['dark', 'light']) {
  test(`${scheme}: the box, circle and track have the error edge at 3:1, also while hovered`, async ({ page }) => {
    for (const [name, markup, selector] of CASES) {
      await mount(page, markup, `?theme=${scheme}`);
      const check = async (state: string) => {
        const found = await edges(page, selector);
        expect(found.length, name).toBeGreaterThan(0);
        for (const e of found) {
          expect(e, `${name}, ${state}`).toMatchObject({ error: true, gap: true });
          expect(e.contrast, `${name}, ${state}`).toBeGreaterThanOrEqual(3);
        }
      };
      await check('at rest');
      await page.locator(selector).first().hover();
      await check('hovered');
    }
  });

  test(`${scheme}: the thumb of a slider has the error edge, and none without an error`, async ({ page }) => {
    /** Pixels of the picture in the error colour. */
    const red = async () => {
      const shot = (await page.locator('void-slider').screenshot()).toString('base64');
      return page.evaluate(async (b64) => {
        const { rgba } = (window as any).__color;
        const probe = document.createElement('i');
        probe.style.color = 'var(--void-color-error)';
        document.body.append(probe);
        const error = rgba(getComputedStyle(probe).color);
        probe.remove();
        const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }));
        const ctx = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height }).getContext('2d')!;
        ctx.drawImage(bitmap, 0, 0);
        const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
        let n = 0;
        for (let i = 0; i < data.length; i += 4) if ([0, 1, 2].every((c) => Math.abs(data[i + c] - error[c]) < 24)) n++;
        return n;
      }, shot);
    };
    const slider = '<void-slider style="width: 200px; padding: 8px" value="40"></void-slider>';
    await mount(page, field(slider, ''), `?theme=${scheme}`);
    expect(await red()).toBe(0);
    await mount(page, field(slider), `?theme=${scheme}`);
    expect(await red()).toBeGreaterThanOrEqual(8);
    // The ring of the thumb is the focus indicator: no box around the 4px track.
    await page.locator('input[type="range"]').focus();
    expect(await page.locator('input[type="range"]').evaluate((el) => getComputedStyle(el).boxShadow)).toBe('none');
    expect(await red()).toBeGreaterThanOrEqual(8);
    await page.evaluate(() => document.querySelector('void-field')!.removeAttribute('error'));
    await settle(page);
    await page.locator('input[type="range"]').blur();
    expect(await red()).toBe(0);
  });
}

test('a control without an error has no error edge', async ({ page }) => {
  for (const [name, markup, selector] of CASES) {
    await mount(page, markup.replace('error="Wrong"', '').replace('aria-invalid="true"', 'aria-invalid="false"'));
    for (const e of await edges(page, selector)) expect(e, name).toMatchObject({ error: false, gap: false });
  }
});

test('a required checkbox group is drawn whole after a blocked submit, until a box is checked', async ({ page }) => {
  await mount(page, `<form onsubmit="return false"><void-checkbox-group label="Days" name="d" required>
    <void-checkbox value="a">A</void-checkbox><void-checkbox value="b">B</void-checkbox></void-checkbox-group><button id="go">Save</button></form>`);
  const drawn = async () => (await edges(page, '.void-checkbox-box')).map((e) => e.error);
  expect(await drawn()).toEqual([false, false]);
  await page.locator('#go').click();
  await expect.poll(drawn).toEqual([true, true]);
  await page.locator('void-checkbox').nth(1).click();
  await expect.poll(drawn).toEqual([false, false]);
});

test.describe('forced colours', () => {
  test.use({ forcedColors: 'active' });

  test('an error shows by the form of the edge, not by a colour', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only in Playwright');
    for (const [name, markup, selector] of CASES) {
      await mount(page, markup);
      const styles = await page.locator(selector).evaluateAll((els) => els.map((el) => getComputedStyle(el).borderTopStyle));
      expect(new Set(styles), name).toEqual(new Set(['dashed']));
    }
    // A thumb has no computed style to read: compare what is painted, in black and white.
    const slider = '<void-slider style="width: 200px; padding: 8px" value="40"></void-slider>';
    const shot = async (markup: string) => {
      await mount(page, markup);
      await page.addStyleTag({ content: 'void-slider { filter: grayscale(1); }' });
      return page.locator('void-slider').screenshot();
    };
    const valid = await shot(field(slider, ''));
    expect((await shot(field(slider, ''))).equals(valid)).toBe(true);
    expect((await shot(field(slider))).equals(valid)).toBe(false);
  });
});
