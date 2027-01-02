// SPDX-License-Identifier: MIT
//
// The check of the chosen row (src/components/option-check.css) is shared by the select, the combobox and the time
// picker. An application that loads only the single file of one of them has the check too, and its rows look as they
// do with the full stylesheet, in forced colours as well. Reads the built files (run the build first).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const executablePath = [process.env.CHROMIUM_PATH, '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].find((p) => p && existsSync(p));
const { chromium } = executablePath ? await import('playwright-core') : {};
const skip = executablePath ? false : 'no Chromium found (set CHROMIUM_PATH)';
const read = (f) => readFileSync(join(DIST, f), 'utf8');

// What each renders, with the second row chosen.
const LISTS = {
  select: { mark: '::checkmark', html: '<void-select><select><option class="row">One</option><option class="row" selected>Two</option></select></void-select>' },
  combobox: { mark: '::after', html: '<void-combobox><void-combobox-content><void-option class="row">One</void-option><void-option class="row" aria-selected="true">Two</void-option></void-combobox-content></void-combobox>' },
  'time-picker': { mark: '::after', html: '<void-time-picker><div class="void-time-picker-list"><div class="void-time-picker-option row">One</div><div class="void-time-picker-option row" aria-selected="true">Two</div></div></void-time-picker>' },
};

let browser;
before(async () => { if (!skip) browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] }); });
after(() => browser?.close());

/** Every computed property of both rows and of their marks, without custom properties: those of other components are registered only in the full stylesheet. */
async function rows(sheets, { html, mark }, forcedColors) {
  const page = await browser.newPage({ forcedColors });
  try {
    await page.setContent(`<!doctype html>${sheets.map((s) => `<style>${read(s)}</style>`).join('')}<body>${html}`);
    return await page.evaluate((mark) => {
      // Defined, so that the rules for elements still to be defined do not apply.
      for (const el of document.querySelectorAll('*')) if (el.localName.startsWith('void-') && !customElements.get(el.localName)) customElements.define(el.localName, class extends HTMLElement {});
      const all = (el, pseudo) => { const s = getComputedStyle(el, pseudo); return Object.fromEntries([...s].filter((p) => !p.startsWith('--')).map((p) => [p, s.getPropertyValue(p)])); };
      return [...document.querySelectorAll('.row')].map((el) => ({ row: all(el), mark: all(el, mark) }));
    }, mark);
  } finally {
    await page.close();
  }
}

test('the check is a shared stylesheet, which the three lists name as required', () => {
  const { components } = JSON.parse(read('exports.json'));
  assert.ok(!('option-check' in components), 'option-check is not a component');
  for (const name of Object.keys(LISTS)) assert.ok(components[name].requires.includes('option-check'), `${name} does not require option-check`);
});

for (const [name, list] of Object.entries(LISTS)) {
  for (const forcedColors of ['none', 'active']) {
    test(`components/${name}.css alone draws the check as the full stylesheet does (forced colours: ${forcedColors})`, { skip }, async () => {
      const single = await rows(['tokens.css', `components/${name}.css`], list, forcedColors);
      const full = await rows(['core.css'], list, forcedColors);
      const { mark } = single[1];
      assert.match(mark['mask-image'], /svg/, 'the chosen row has no drawn check');
      assert.equal(mark.visibility, 'visible');
      if (name !== 'select') {
        assert.equal(single[0].mark.visibility, 'hidden');
        assert.ok(parseFloat(single[0].row['padding-right']) > 2 * parseFloat(single[0].row['padding-left']), 'no room is kept for the check');
      }
      if (forcedColors === 'active') assert.equal(mark['background-color'], mark.color, 'the check does not take the text colour of the system');
      assert.deepEqual(single, full);
    });
  }
}
