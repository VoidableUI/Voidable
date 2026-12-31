// SPDX-License-Identifier: MIT
//
// A text field the browser's own validation finds invalid is drawn like one with an `error`: after a blocked
// submit or an edit, never on a fresh form, and no longer once it is corrected. Checkboxes, radios, switches
// and sliders are in invalid-choice.spec.ts.
import { readFileSync } from 'node:fs';
import { test, expect, load, settle, type Page } from '../helpers/test';

const OPTION = '<void-option value="a">Alpha</void-option>';
const LIST = `<void-combobox-content>${OPTION}</void-combobox-content>`;
/** Each control by its selector: its markup, the part that draws its box, the part that takes focus, and how a user fills it in. */
const CONTROLS: Record<string, { html: string; box: string; focus: string; fill: (page: Page) => Promise<void> }> = {
  'void-input': { html: '<void-input required></void-input>', box: 'input', focus: 'input', fill: (page) => page.locator('input').fill('a') },
  'void-textarea': { html: '<void-textarea required></void-textarea>', box: 'textarea', focus: 'textarea', fill: (page) => page.locator('textarea').fill('a') },
  'void-select': {
    html: '<void-select><select required><option value="">Choose</option><option value="a">A</option></select></void-select>',
    box: 'select', focus: 'select', fill: async (page) => { await page.locator('select').selectOption('a'); },
  },
  'void-number-input': { html: '<void-number-input required></void-number-input>', box: ':scope', focus: 'input', fill: (page) => page.locator('input').fill('4') },
  'void-action-input': { html: '<void-action-input required></void-action-input>', box: ':scope', focus: 'input', fill: (page) => page.locator('input').fill('a') },
  'void-compose-input': { html: '<void-compose-input required></void-compose-input>', box: ':scope', focus: 'textarea', fill: (page) => page.locator('textarea').fill('a') },
  'void-combobox:not([clearable], [select-only])': {
    html: `<void-combobox required>${LIST}</void-combobox>`, box: '.void-combobox-input', focus: '.void-combobox-input',
    fill: async (page) => { await page.locator('input').fill('Al'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); },
  },
  // Here the box is drawn by a frame behind the field.
  'void-combobox[clearable]': {
    html: `<void-combobox clearable required>${LIST}</void-combobox>`, box: '.void-combobox-frame', focus: '.void-combobox-input',
    fill: async (page) => { await page.locator('input').fill('Al'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); },
  },
  'void-combobox[select-only]': {
    html: `<void-combobox select-only required>${LIST}</void-combobox>`, box: '.void-combobox-frame', focus: '.void-combobox-input',
    fill: async (page) => { for (const key of ['Enter', 'Enter']) await page.keyboard.press(key); },
  },
  'void-multiselect': {
    html: `<void-multiselect required><void-multiselect-content>${OPTION}</void-multiselect-content></void-multiselect>`, box: '.void-multiselect-trigger', focus: '.void-multiselect-trigger',
    fill: async (page) => { for (const key of ['Enter', 'Enter', 'Escape']) await page.keyboard.press(key); },
  },
  'void-date-picker': {
    html: '<void-date-picker required></void-date-picker>', box: 'input', focus: 'input',
    fill: async (page) => { await page.locator('input').fill('11/03/2026'); await page.keyboard.press('Enter'); },
  },
  'void-time-picker': {
    html: '<void-time-picker required></void-time-picker>', box: 'input', focus: 'input',
    fill: async (page) => { await page.locator('input').fill('20:45'); await page.keyboard.press('Enter'); },
  },
};

/** One form with every control, each in a `void-field` named after it. */
const FORM = `<form style="display: grid; gap: 1rem; width: 24rem">${Object.entries(CONTROLS)
  .map(([tag, { html }]) => `<void-field label="${tag}">${html.replace(' required', ` name="${tag}" required`)}</void-field>`)
  .join('')}<button id="go">Save</button></form>`;

const mount = async (page: Page, markup: string, query = '') => {
  await load(page, `/blank${query}`);
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
  await page.evaluate((html) => {
    document.getElementById('root')!.innerHTML = html;
    document.querySelector('form')?.addEventListener('submit', (e) => e.preventDefault());
  }, markup);
  await settle(page);
};
/** What a blocked submit does, without the browser's message, which would cover the controls. */
const block = async (page: Page) => {
  await page.evaluate(() => document.querySelector('form')!.checkValidity());
  await settle(page);
};
/** The edge of a control: its border, the ring around it, and its contrast with the page and with its own fill. */
const edge = (page: Page, tag: string) =>
  page.locator(tag).evaluate((host, box) => {
    const { rgba, bgOf, over, ratio } = (window as any).__color;
    const el = box === ':scope' ? host : host.querySelector(box)!;
    const { borderTopColor, borderTopStyle, borderTopWidth, boxShadow } = getComputedStyle(el);
    const outside = bgOf(host.parentElement);
    const line = over(rgba(borderTopColor), outside);
    return { look: { borderTopColor, borderTopStyle, borderTopWidth, boxShadow }, contrast: Math.min(ratio(line, outside), ratio(line, bgOf(el))) };
  }, CONTROLS[tag]!.box);
const errorColour = (page: Page) =>
  page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.color = 'var(--void-color-error)';
    const { color } = getComputedStyle(probe);
    probe.remove();
    return color;
  });

for (const [tag, control] of Object.entries(CONTROLS)) {
  test(`${tag}: neutral when fresh and visited, red after a blocked submit, as with an error, until it is filled in`, async ({ page }) => {
    await mount(page, `<form><void-field label="F">${control.html.replace(' required', ' name="f" required')}</void-field><button id="go">Save</button></form>`);
    const host = page.locator(tag);
    const focus = host.locator(control.focus);
    const states = async () => {
      const rest = (await edge(page, tag)).look;
      await host.hover();
      const hovered = (await edge(page, tag)).look;
      // From the keyboard, so that :focus-visible matches.
      await page.locator('#go').focus();
      await page.keyboard.press('Shift+Tab');
      await focus.focus();
      const focused = (await edge(page, tag)).look;
      await page.locator('#go').focus();
      await page.mouse.move(0, 0);
      await settle(page);
      return { rest, hovered, focused };
    };
    const red = await errorColour(page);
    const fresh = await states();
    for (const look of Object.values(fresh)) expect(look.borderTopColor).not.toBe(red);
    expect((await edge(page, tag)).look).toEqual(fresh.rest);

    await block(page);
    const invalid = await states();
    for (const look of Object.values(invalid)) expect(look.borderTopColor).toBe(red);
    // With focus there is a ring besides the border.
    expect(invalid.rest.boxShadow).toBe('none');
    expect(invalid.focused.boxShadow).not.toBe('none');

    await page.evaluate(() => document.querySelector('void-field')!.setAttribute('error', 'Wrong'));
    await settle(page);
    expect(invalid).toEqual(await states());
    await page.evaluate(() => document.querySelector('void-field')!.removeAttribute('error'));
    await settle(page);
    expect((await edge(page, tag)).look).toEqual(invalid.rest);

    await focus.focus();
    await control.fill(page);
    await page.locator('#go').focus();
    await settle(page);
    expect((await edge(page, tag)).look).toEqual(fresh.rest);
  });
}

test('a picker whose own error is cleared goes back to what the browser says', async ({ page }) => {
  for (const tag of Object.keys(CONTROLS).filter((t) => /combobox|multiselect|date-picker|time-picker/.test(t))) {
    const { html, focus } = CONTROLS[tag]!;
    await mount(page, `<form>${html.replace(' required', ' name="f" aria-label="F" required error="Taken"')}</form>`);
    const control = page.locator(`${tag} ${focus}`);
    const setError = async (error: string) => {
      await page.locator(tag).evaluate((el, error) => ((el as any).error = error), error);
      await settle(page);
    };
    await expect(control, tag).toHaveAttribute('aria-invalid', 'true');
    await setError('');
    await expect(control, tag).not.toHaveAttribute('aria-invalid');
    await setError('Taken');
    await block(page);
    await setError('');
    await expect(control, tag).toHaveAttribute('aria-invalid', 'true');
  }
});

test('a required date that is emptied is red once the user leaves the field', async ({ page }) => {
  await mount(page, '<form><void-date-picker aria-label="D" name="d" value="2026-11-03" required></void-date-picker><button id="go">Save</button></form>');
  const red = await errorColour(page);
  await page.locator('input').fill('');
  expect((await edge(page, 'void-date-picker')).look.borderTopColor).not.toBe(red);
  await page.locator('#go').focus();
  await settle(page);
  expect((await edge(page, 'void-date-picker')).look.borderTopColor).toBe(red);
});

const DIST = new URL('../../../packages/theme/dist/', import.meta.url);
const { themes, skins } = JSON.parse(readFileSync(new URL('exports.json', DIST), 'utf8')) as { themes: string[]; skins: string[] };
const look = (dir: string, attr: string, value: string) => ({ attr, value, css: readFileSync(new URL(`${dir}/${value}.css`, DIST), 'utf8') });
const LOOKS = [
  { attr: '', value: 'default', css: '' },
  ...themes.map((value) => look('themes', 'data-void-theme', value)),
  ...skins.map((value) => look('skins', 'data-void-skin', value)),
];

for (const scheme of ['dark', 'light']) {
  test(`${scheme}: the red border has 3:1 against the page and the field in every theme and skin`, async ({ page }) => {
    await mount(page, FORM, `?theme=${scheme}`);
    await page.addStyleTag({ content: LOOKS.map((l) => l.css).join('\n') });
    await block(page);
    expect(LOOKS.length).toBeGreaterThan(8);
    const low: string[] = [];
    for (const { attr, value } of LOOKS) {
      await page.evaluate(([attr, value]) => {
        for (const a of ['data-void-theme', 'data-void-skin']) document.documentElement.removeAttribute(a);
        if (attr) document.documentElement.setAttribute(attr, value);
      }, [attr, value] as const);
      const red = await errorColour(page);
      for (const tag of Object.keys(CONTROLS)) {
        const { look, contrast } = await edge(page, tag);
        if (look.borderTopColor !== red || parseFloat(look.borderTopWidth) < 1 || look.borderTopStyle !== 'solid' || contrast < 3) low.push(`${value} ${tag} ${look.borderTopColor} ${contrast}`);
      }
    }
    expect(low).toEqual([]);
  });
}

test.describe('forced colours', () => {
  test.use({ forcedColors: 'active' });

  test('the edge of an invalid field is dashed', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only in Playwright');
    await mount(page, FORM);
    const styles = async () => Promise.all(Object.keys(CONTROLS).map(async (tag) => (await edge(page, tag)).look.borderTopStyle));
    expect(new Set(await styles())).toEqual(new Set(['solid']));
    await block(page);
    expect(new Set(await styles())).toEqual(new Set(['dashed']));
  });
});
