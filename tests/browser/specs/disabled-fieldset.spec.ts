// SPDX-License-Identifier: MIT
//
// A control that a <fieldset disabled> disables looks the same as one with its own `disabled`, and gets its look back
// when the fieldset is enabled. The look is the computed style of every element the control draws, ::before and
// ::after included, so a rule that asks only for the control's own `disabled` attribute fails here.
//
// <void-button> is not in the list: in a disabled fieldset it has the look of `aria-disabled="true"`, dimmed through
// its colours (see button-aria-disabled.spec.ts), which is not the one of its own `disabled`.
import { expect, expectAnimationsDone, load, settle, test, type Page } from '../helpers/test';

const OPTIONS = '<void-option value="a">Alpha</void-option><void-option value="b">Beta</void-option>';

/** `@` stands for the attribute under test, on the control itself (for a select, the native one). */
const CONTROLS: Record<string, string> = {
  'action-input': '<void-action-input @ aria-label="C" value="abc" action-label="Copy"></void-action-input>',
  calendar: '<void-calendar @ aria-label="C" value="2026-03-10"></void-calendar>',
  checkbox: '<void-checkbox @ checked>Label</void-checkbox>',
  'checkbox-group': '<void-checkbox-group @ label="C" value="a"><void-checkbox value="a">A</void-checkbox><void-checkbox value="b">B</void-checkbox></void-checkbox-group>',
  'color-picker': '<void-color-picker @ aria-label="C" value="#336699" swatches=\'["#ff0000","#00ff00"]\'></void-color-picker>',
  'color-picker compact': '<void-color-picker @ compact aria-label="C" value="#336699"></void-color-picker>',
  combobox: `<void-combobox @ aria-label="C" value="a"><void-combobox-content>${OPTIONS}</void-combobox-content></void-combobox>`,
  'compose-input': '<void-compose-input @ aria-label="C" value="abc"></void-compose-input>',
  'date-picker': '<void-date-picker @ aria-label="C" value="2026-03-10"></void-date-picker>',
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
  return page.locator('#f > *').evaluate((host) => {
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
