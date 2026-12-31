// SPDX-License-Identifier: MIT
//
// The name written on a control's host (`<void-input aria-label="Search">`) moves onto the control inside. A server
// that draws the page again sends it on the host once more, or sends another one, or none: through the real adapters
// (src/morph-harness.js), the control must have exactly the name the server sent last, once.
import { test, expect, load, settle, type Page } from '../helpers/test';

const ENGINES = ['turbo', 'morphdom', 'alpine'] as const;
const OPTION = '<void-option value="a">A</void-option>';

/** [tag, role of the named element, content, the control's own visible text, which follows the name] */
type Control = readonly [tag: string, role: Parameters<Page['getByRole']>[0], inner: string, own?: string];
const CONTROLS: readonly Control[] = [
  ['void-input', 'textbox', ''],
  ['void-textarea', 'textbox', ''],
  ['void-select', 'combobox', '<select><option>A</option></select>'],
  ['void-combobox', 'combobox', `<void-combobox-content>${OPTION}</void-combobox-content>`],
  ['void-multiselect', 'combobox', `<void-multiselect-content>${OPTION}</void-multiselect-content>`],
  ['void-number-input', 'spinbutton', ''],
  ['void-date-picker', 'combobox', ''],
  ['void-slider', 'slider', ''],
  ['void-tags-input', 'textbox', ''],
  ['void-action-input', 'textbox', ''],
  ['void-compose-input', 'textbox', ''],
  ['void-color-picker', 'textbox', ''],
  ['void-editable', 'button', ''],
  ['void-file-upload', 'button', '', ', Drop files here or browse'],
];

const INPUT = CONTROLS[0]!;

type Attr = 'aria-label' | 'aria-labelledby';
/** What the server writes on the host for a name, in either attribute. */
const written = (attr: Attr, name: string | null) => (name === null ? '' : `${attr}="${attr === 'aria-label' ? name : `n-${name}`}"`);
const LABELS = '<span id="n-Search">Search</span><span id="n-Find">Find</span>';

const run = (page: Page, how: string, html: string) =>
  page.evaluate(([how, html]) => (window as any).__morph[how](html), [how, html] as const);

/** The server's markup for `<tag id="c">`; the paragraph differs each time, so that no morph is left out as unchanged. */
let version = 0;
const markup = ([tag, , inner]: Control, attr: Attr, name: string | null, more = '') =>
  `${LABELS}<p>${version++}</p><${tag} id="c" ${written(attr, name)} ${more}>${inner}</${tag}>`;

/** The control is named `name` (null: neither of the two names), and the host keeps no name, which would be read twice. */
async function expectNamed(page: Page, [, role, , own = '']: Control, attr: Attr, name: string | null, step: string) {
  const host = page.locator('#c');
  for (const n of ['Search', 'Find']) {
    const full = attr === 'aria-label' || !own ? n + own : `${n} ${own.slice(2)}`;
    await expect(host.getByRole(role, { name: full, exact: true }), `${step}: controls named ${n}`).toHaveCount(n === name ? 1 : 0);
  }
  expect(await host.evaluate((h) => [h.getAttribute('aria-label'), h.getAttribute('aria-labelledby')]), `${step}: names on the host`).toEqual([null, null]);
}

for (const engine of ENGINES) {
  test.describe(`${engine}: a name on the host`, () => {
    test.beforeEach(({ page }) => load(page, `/morph-${engine}`));

    for (const control of CONTROLS) {
      for (const attr of ['aria-label', 'aria-labelledby'] as const) {
        test(`${control[0]}: ${attr} sent again, changed, taken away and given back`, async ({ page }) => {
          await run(page, 'render', markup(control, attr, 'Search'));
          await expectNamed(page, control, attr, 'Search', 'first render');
          for (const [step, name, more] of [
            ['the same', 'Search', ''],
            ['the same, with another attribute', 'Search', 'data-x="1"'],
            ['another name', 'Find', 'data-x="1"'],
            ['no name', null, 'data-x="1"'],
            ['a name again', 'Search', 'data-x="1"'],
          ] as const) {
            await run(page, 'morph', markup(control, attr, name, more));
            await expectNamed(page, control, attr, name, step);
          }
        });
      }
    }

    test('a control the server adds has its name', async ({ page }) => {
      await run(page, 'render', '<p>none yet</p>');
      await run(page, 'morph', `<p>one</p><section><void-input id="c" aria-label="Search"></void-input></section>`);
      await expectNamed(page, INPUT, 'aria-label', 'Search', 'added');
    });

    test('the name of the control does not go away and come back while the server repeats it', async ({ page }) => {
      await run(page, 'render', markup(INPUT, 'aria-label', 'Search'));
      await page.evaluate(() => {
        const w = window as any;
        w.__names = [];
        new MutationObserver((all) => w.__names.push(...all.map((m) => (m.target as Element).getAttribute('aria-label'))))
          .observe(document.querySelector('#c input')!, { attributeFilter: ['aria-label'] });
      });
      await run(page, 'morph', markup(INPUT, 'aria-label', 'Search', 'data-x="1"'));
      expect(await page.evaluate(() => (window as any).__names)).toEqual([]);
      await expectNamed(page, INPUT, 'aria-label', 'Search', 'after');
    });
  });
}

test.describe('LiveView, in a form that waits for a reply: a name on the host', () => {
  test.beforeEach(({ page }) => load(page, '/morph-morphdom'));

  for (const control of CONTROLS) {
    for (const attr of ['aria-label', 'aria-labelledby'] as const) {
      test(`${control[0]}: ${attr} kept without an update, sent again, changed and taken away`, async ({ page }) => {
        await run(page, 'render', markup(control, attr, 'Search'));
        await page.evaluate(() => (window as any).__morph.lockedMorph());
        await expectNamed(page, control, attr, 'Search', 'no update');
        for (const [step, name] of [['the same', 'Search'], ['another name', 'Find'], ['no name', null], ['a name again', 'Search']] as const) {
          await run(page, 'lockedMorph', markup(control, attr, name));
          await expectNamed(page, control, attr, name, step);
        }
      });
    }
  }
});
