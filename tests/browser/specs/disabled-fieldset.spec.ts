// SPDX-License-Identifier: MIT
//
// A control that a <fieldset disabled> disables looks the same as one with its own `disabled`, and gets its look back
// when the fieldset is enabled. The look is the computed style of every element the control draws, ::before and
// ::after included, so a rule that asks only for the control's own `disabled` attribute fails here.
//
// The buttons are compared in every theme, every skin and forced colours too: they have a second disabled look, the one
// of an author's `aria-disabled="true"` (see button-aria-disabled.spec.ts), which a fieldset must not give them.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, expectAnimationsDone, load, settle, test, type Page } from '../helpers/test';

const OPTIONS = '<void-option value="a">Alpha</void-option><void-option value="b">Beta</void-option>';

const COMPOSER = `<void-compose-input @ aria-label="C" value="abc">
  <void-compose-input-toolbar><void-toolbar aria-label="Format"><void-toggle>B</void-toggle><void-toggle-group aria-label="Align" value="a"><void-toggle value="a">L</void-toggle></void-toggle-group><void-button variant="ghost">Link</void-button></void-toolbar></void-compose-input-toolbar>
  <void-compose-input-actions><void-button>Attach</void-button><void-button variant="filled" type="submit">Send</void-button></void-compose-input-actions>
</void-compose-input>`;

/** `@` stands for the attribute under test, on the control itself (for a select, the native one). */
const CONTROLS: Record<string, string> = {
  'action-input': '<void-action-input @ aria-label="C" value="abc" action-label="Copy"></void-action-input>',
  button: '<void-button @>Label</void-button>',
  'button filled': '<void-button @ variant="filled">Label</void-button>',
  'button inverse': '<void-button @ variant="inverse">Label</void-button>',
  'button ghost': '<void-button @ variant="ghost">Label</void-button>',
  'button error': '<void-button @ color="error">Label</void-button>',
  'button ghost in a stacked table row': '<void-table stack><table><thead><tr><th scope="col">Station</th><th scope="col">Actions</th></tr></thead><tbody><tr><td>Kiruna</td><td data-stack="actions"><void-button @ variant="ghost">Open</void-button></td></tr></tbody></table></void-table>',
  'button with a link': '<void-button @><a href="#x">Label</a></void-button>',
  'button with a native button': '<void-button @><button type="button">Label</button></void-button>',
  'button with aria-disabled': '<void-button @ aria-disabled="true">Label</void-button>',
  calendar: '<void-calendar @ aria-label="C" value="2026-03-10"></void-calendar>',
  checkbox: '<void-checkbox @ checked>Label</void-checkbox>',
  'checkbox-group': '<void-checkbox-group @ label="C" value="a"><void-checkbox value="a">A</void-checkbox><void-checkbox value="b">B</void-checkbox></void-checkbox-group>',
  'color-picker': '<void-color-picker @ aria-label="C" value="#336699" swatches=\'["#ff0000","#00ff00"]\'></void-color-picker>',
  'color-picker compact': '<void-color-picker @ compact aria-label="C" value="#336699"></void-color-picker>',
  combobox: `<void-combobox @ aria-label="C" value="a"><void-combobox-content>${OPTIONS}</void-combobox-content></void-combobox>`,
  'compose-input': '<void-compose-input @ aria-label="C" value="abc"></void-compose-input>',
  'compose-input with buttons': COMPOSER,
  'compose-input with buttons, empty': COMPOSER.replace(' value="abc"', ''),
  'time-picker': '<void-time-picker @ aria-label="C" value="20:45"></void-time-picker>',
  'date-picker': '<void-date-picker @ aria-label="C" value="2026-03-10"></void-date-picker>',
  'dropdown-menu trigger': '<void-dropdown-menu><void-dropdown-menu-trigger><void-button @>Actions</void-button></void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item value="a">Edit</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>',
  dropzone: '<void-dropzone @><void-dropzone-trigger><void-button>Attach</void-button></void-dropzone-trigger></void-dropzone>',
  editable: '<void-editable @ aria-label="C" value="abc"></void-editable>',
  'file-upload': '<void-file-upload @ aria-label="C"></void-file-upload>',
  input: '<void-input @ aria-label="C" value="abc"></void-input>',
  multiselect: `<void-multiselect @ aria-label="C" value='["a"]'><void-multiselect-content>${OPTIONS}</void-multiselect-content></void-multiselect>`,
  'number-input': '<void-number-input @ aria-label="C" value="3"></void-number-input>',
  'pin-input': '<void-pin-input @ aria-label="C" value="12"></void-pin-input>',
  radio: '<void-radio @ name="r" value="a" checked>Label</void-radio>',
  'radio-group': '<void-radio-group @ label="C" name="g" value="a"><void-radio value="a">A</void-radio><void-radio value="b">B</void-radio></void-radio-group>',
  reaction: '<void-reaction @ emoji="👍" count="3" pressed></void-reaction>',
  'segmented-control': '<void-segmented-control @ aria-label="C" value="a"><void-segmented-control-item value="a">A</void-segmented-control-item><void-segmented-control-item value="b">B</void-segmented-control-item></void-segmented-control>',
  select: '<void-select aria-label="C"><select @><option>One</option></select></void-select>',
  slider: '<void-slider @ aria-label="C" value="40"></void-slider>',
  switch: '<void-switch @ checked>Label</void-switch>',
  'tags-input': '<void-tags-input @ aria-label="C" value=\'["one","two"]\'></void-tags-input>',
  textarea: '<void-textarea @ aria-label="C" value="abc"></void-textarea>',
  toggle: '<void-toggle @ pressed>Bold</void-toggle>',
  'toggle-group': '<void-toggle-group @ aria-label="C" value="a"><void-toggle value="a">A</void-toggle><void-toggle value="b">B</void-toggle></void-toggle-group>',
};

async function mount(page: Page, markup: string): Promise<void> {
  // One control at a time in the same place, so that a used value such as a width can only differ by the look. The two
  // fields as wide as their native input get a width: WebKit makes that input a pixel narrower while it is disabled,
  // but keeps the old width when a fieldset disables it later.
  await page.evaluate((html) => {
    (document.querySelector('main') ?? document.body).innerHTML = html;
  }, `<style>void-action-input, void-number-input { inline-size: 100%; }</style><fieldset id="f" style="border: 0; margin: 0; padding: 0; inline-size: 400px">${markup}</fieldset>`);
  await settle(page);
}

/** One line per element, pseudo-element and property. */
async function look(page: Page): Promise<string[]> {
  await settle(page);
  await expectAnimationsDone(page.locator('#f'));
  return styles(page, '#f > *');
}

function styles(page: Page, control: string): Promise<string[]> {
  return page.locator(control).evaluate((host) => {
    const out: string[] = [];
    [host, ...Array.from(host.querySelectorAll('*'))].forEach((el, i) => {
      if (!el.checkVisibility()) return; // not drawn, such as the field of an editable that shows its text
      const name = `${i} ${el.localName}${el.classList.length ? `.${el.classList[0]}` : ''}`;
      for (const pseudo of ['', '::before', '::after']) {
        const style = getComputedStyle(el, pseudo || null);
        if (pseudo && style.content === 'none') continue;
        for (const property of Array.from(style)) {
          // Custom properties are inputs of the look, and ids differ between two copies of a control.
          if (property.startsWith('--') || property.includes('anchor')) continue;
          out.push(`${name}${pseudo} ${property}: ${style.getPropertyValue(property)}`);
        }
      }
    });
    return out;
  });
}

const difference = (a: string[], b: string[]) => {
  const [inA, inB] = [new Set(a), new Set(b)];
  return [...a.filter((l) => !inB.has(l)).map((l) => `- ${l}`), ...b.filter((l) => !inA.has(l)).map((l) => `+ ${l}`)].slice(0, 40);
};

test.beforeEach(({ page }) => load(page, '/blank'));

for (const [name, markup] of Object.entries(CONTROLS)) {
  test(`${name}: a disabled fieldset gives the look of \`disabled\`, and takes it back`, async ({ page }) => {
    await mount(page, markup.replace('@', ''));
    const enabled = await look(page);
    await page.locator('#f').evaluate((f: HTMLFieldSetElement) => { f.disabled = true; });
    const inFieldset = await look(page);
    await page.locator('#f').evaluate((f: HTMLFieldSetElement) => { f.disabled = false; });
    expect(difference(enabled, await look(page)), 'after the fieldset is enabled again').toEqual([]);

    await mount(page, markup.replace('@', 'disabled'));
    const own = await look(page);
    expect(difference(enabled, own), 'the control has a disabled look').not.toEqual([]);
    expect(difference(own, inFieldset), 'own disabled (-) against a disabled fieldset (+)').toEqual([]);
  });
}

test('a control in the first legend of a disabled fieldset keeps its enabled look', async ({ page }) => {
  await page.evaluate(() => {
    document.querySelector('main')!.innerHTML = `<fieldset disabled>
      <legend><void-switch id="legend">Use a proxy</void-switch></legend>
      <void-switch id="inside">Remember it</void-switch>
    </fieldset>`;
  });
  await settle(page);
  await expect(page.locator('#legend')).toHaveCSS('opacity', '1');
  await expect(page.locator('#legend')).toHaveCSS('pointer-events', 'auto');
  await expect(page.locator('#inside')).toHaveCSS('opacity', '0.5');
});

for (const kind of ['checkbox', 'radio']) {
  test(`a ${kind} in a disabled group looks like a disabled ${kind}`, async ({ page }) => {
    await page.evaluate((k) => {
      document.querySelector('main')!.innerHTML = `<void-${k}-group id="g" name="g" label="Channels" disabled>
        <void-${k} value="a">Email</void-${k}></void-${k}-group>`;
    }, kind);
    await settle(page);
    const control = page.locator(`#g void-${kind}`);
    await expect(control).toHaveCSS('opacity', '0.5');
    await page.locator('#g').evaluate((g) => g.removeAttribute('disabled'));
    await expect(control).toHaveCSS('opacity', '1');
  });
}

// ── Every look ──

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { themes, skins } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { themes: string[]; skins: string[] };
const LOOKS = [
  ...themes.map((name) => ({ name: `theme ${name}`, attr: 'data-void-theme', value: name, css: `themes/${name}.css` })),
  ...skins.map((name) => ({ name: `skin ${name}`, attr: 'data-void-skin', value: name, css: `skins/${name}.css` })),
];
/** What has a button in it: the only controls whose disabled look is not one rule for both. */
const WITH_BUTTONS = Object.entries(CONTROLS).filter(([, markup]) => markup.includes('<void-button'));

/** Own `disabled` against a disabled fieldset, for every control with a button, side by side on one page. */
async function compareButtons(page: Page): Promise<void> {
  const pair = (markup: string, i: number) => `<fieldset id="own${i}">${markup.replace('@', 'disabled')}</fieldset><fieldset id="set${i}" disabled>${markup.replace('@', '')}</fieldset>`;
  await page.evaluate((html) => {
    document.querySelector('main')!.innerHTML = html;
  }, `<style>main > fieldset { position: relative; border: 0; margin: 0; padding: 0; inline-size: 400px }</style>${WITH_BUTTONS.map(([, markup], i) => pair(markup, i)).join('')}`);
  await settle(page);
  await expectAnimationsDone(page.locator('main'));
  for (const [i, [name]] of WITH_BUTTONS.entries()) {
    const [own, inFieldset] = [await styles(page, `#own${i} > *`), await styles(page, `#set${i} > *`)];
    expect.soft(difference(own, inFieldset), `${name}: own disabled (-) against a disabled fieldset (+)`).toEqual([]);
  }
}

for (const { name, attr, value, css } of LOOKS) {
  for (const scheme of ['dark', 'light']) {
    test(`${name}, ${scheme}: a disabled fieldset gives a button the look of \`disabled\``, async ({ page }) => {
      await load(page, `/blank?theme=${scheme}`);
      await page.addStyleTag({ content: readFileSync(join(DIST, css), 'utf8') });
      await page.evaluate(([a, v]) => document.documentElement.setAttribute(a, v), [attr, value]);
      await compareButtons(page);
    });
  }
}

test.describe('forced colours', () => {
  test.skip(({ browserName }) => browserName === 'webkit', 'emulated forced colours repaint nothing in WebKit');
  test.use({ forcedColors: 'active' });

  test('a disabled fieldset gives a button the look of `disabled`', async ({ page }) => {
    expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
    await compareButtons(page);
    // Not only the same: the button, the one of a dropzone and a menu's trigger are faded, where an enabled one is not.
    for (const [i, [name]] of WITH_BUTTONS.entries()) {
      if (/^(button|dropzone|dropdown)/.test(name)) await expect(page.locator(`#set${i} void-button`), name).toHaveCSS('opacity', '0.5');
    }
  });
});

test("an author's `aria-disabled` keeps its own look outside a fieldset, and in the legend of a disabled one", async ({ page }) => {
  await page.evaluate(() => {
    document.querySelector('main')!.innerHTML = `<void-button aria-disabled="true">Save</void-button>
      <fieldset disabled><legend><void-button aria-disabled="true">Save</void-button><void-button id="on">On</void-button></legend></fieldset>`;
  });
  await settle(page);
  for (const button of await page.locator('void-button[aria-disabled]').all()) {
    await expect(button).toHaveCSS('opacity', '1');
    await expect(button).toHaveCSS('cursor', 'not-allowed');
  }
  await expect(page.locator('#on')).toHaveCSS('opacity', '1');
  await expect(page.locator('#on')).toHaveCSS('pointer-events', 'auto');
});
