// SPDX-License-Identifier: MIT
//
// void-page fills the width by default, and what is read or filled in keeps a size of its own. The centred column
// can still be chosen, the bars around a page share its edges, and a phone is as it was.
import { test, expect, load, settle, type Page } from '../helpers/test';

const TEXT = 'Two stations are in maintenance until Friday, and their passes have moved to the stations next to them. '.repeat(4);
const FIELDS = `<void-field label="Name"><void-input id="field" name="name"></void-input></void-field>
  <void-split id="pair"><void-field label="Region"><void-input name="region"></void-input></void-field><void-field label="Code"><void-input name="code"></void-input></void-field></void-split>`;
const CONTENT = `
  <void-page-head id="head"><h1>Stations</h1><p>${TEXT}</p></void-page-head>
  <void-alert><void-alert-description>${TEXT}</void-alert-description></void-alert>
  <p>${TEXT}</p>
  <void-section><void-section-head><h2>About</h2><p>${TEXT}</p></void-section-head><p>${TEXT}</p></void-section>
  <void-section><h2>Fields</h2>${FIELDS}<void-rows id="rows"><void-row><void-row-text>Alerts</void-row-text><button>Edit</button></void-row></void-rows></void-section>
  <void-section id="side" head="side"><void-section-head id="side-head"><h2>Beside</h2><p>${TEXT}</p></void-section-head>
    <void-field id="side-first" label="Owner"><void-input name="owner"></void-input></void-field>
    <void-field id="side-second" label="Team"><void-input name="team"></void-input></void-field></void-section>
  <void-section id="table"><void-table aria-label="Stations"><table id="wide-table"><thead><tr><th>Station</th><th>Region</th><th>Passes</th><th data-stack="actions" id="actions">Actions</th></tr></thead>
    <tbody><tr><td>Svalbard 1</td><td>Arctic</td><td>212</td><td><void-button variant="ghost" size="sm">Open</void-button></td></tr></tbody></table></void-table></void-section>`;

async function mount(page: Page, width: number, { attr = '', dir = 'ltr', form = false } = {}): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await load(page, '/blank');
  await page.evaluate(([content, attr, dir, form]) => {
    document.documentElement.setAttribute('dir', dir as string);
    const inner = `<void-page id="page" ${attr}>${content}</void-page>
      <void-save-bar><p id="save-text">1 unsaved change</p><void-actions><void-button id="save">Save</void-button></void-actions></void-save-bar>`;
    document.body.innerHTML = `<void-shell><void-nav-bar id="bar"><void-brand id="brand">Meridian</void-brand><void-spacer></void-spacer><span id="bar-end">RK</span></void-nav-bar>
      <main>${form ? `<form>${inner}</form>` : inner}</main></void-shell>`;
  }, [CONTENT, attr, dir, form] as const);
  await settle(page);
}

/** The inline start and end of elements, as distances from the two sides of the window. */
const edges = (page: Page, ids: string[]) =>
  page.evaluate((ids) => {
    const w = document.documentElement.clientWidth;
    const rtl = document.documentElement.dir === 'rtl';
    return Object.fromEntries(ids.map((id) => {
      const r = document.getElementById(id)!.getBoundingClientRect();
      return [id, { start: rtl ? w - r.right : r.left, end: rtl ? r.left : w - r.right, width: r.width, top: r.top, bottom: r.bottom }];
    }));
  }, ids);

const px = (page: Page, token: string) =>
  page.evaluate((token) => {
    const probe = document.createElement('div');
    probe.style.cssText = `position:absolute;width:var(${token})`;
    document.body.append(probe);
    const { width } = probe.getBoundingClientRect();
    probe.remove();
    return width;
  }, token);

for (const dir of ['ltr', 'rtl'])
  for (const width of [1440, 1920, 2560])
    test(`PageFillsItsWidth: ${width}px, ${dir}`, async ({ page }) => {
      await mount(page, width, { dir });
      const gutter = await px(page, '--void-gutter');
      const e = await edges(page, ['head', 'table', 'wide-table']);
      for (const [id, at] of Object.entries(e)) {
        expect(at.start, `${id} starts at the gutter`).toBeCloseTo(gutter, 0);
        expect(at.end, `${id} ends at the gutter`).toBeCloseTo(gutter, 0);
      }
    });

test('TextKeepsAReadableLine: no paragraph is wider than the measure at 2560px', async ({ page }) => {
  await mount(page, 2560);
  const measure = await px(page, '--void-measure');
  const widths = await page.locator('void-page p').evaluateAll((all) => all.map((p) => p.getBoundingClientRect().width));
  expect(widths.length).toBeGreaterThan(4);
  for (const w of widths) expect(w).toBeLessThanOrEqual(measure + 0.5);
});

for (const width of [1440, 1920])
  test(`ShortNoticeIsOneLine: a message of a hundred characters stays on one line at ${width}px, and a long one is broken`, async ({ page }) => {
    await mount(page, width);
    const lines = (text: string) =>
      page.locator('void-alert-description').evaluate((el, text) => {
        el.textContent = text;
        const range = document.createRange();
        range.selectNodeContents(el);
        return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
      }, text);
    expect(await lines('Tromsø 2 is running on its backup link. Passes scheduled there in the next six hours may be moved.')).toBe(1);
    expect(await lines(TEXT)).toBeGreaterThan(1);
    const box = await page.locator('void-alert-description').evaluate((el) => el.getBoundingClientRect().width);
    expect(box).toBeLessThanOrEqual((await px(page, '--void-measure')) * 1.5 + 0.5);
  });

test('a dialog in the page keeps its own width: its text and fields fill it', async ({ page }) => {
  await mount(page, 1920);
  await page.evaluate(() => {
    document.getElementById('page')!.insertAdjacentHTML('beforeend', `<void-dialog id="dialog" size="lg" open><void-dialog-title>Edit</void-dialog-title>
      <void-dialog-body><void-stack id="stack"><void-field id="dialog-field" label="Name"><void-input name="n"></void-input></void-field></void-stack></void-dialog-body></void-dialog>`);
  });
  await settle(page);
  const e = await edges(page, ['stack', 'dialog-field']);
  expect(e.stack.width).toBeGreaterThan(600);
  expect(e['dialog-field'].width).toBeCloseTo(e.stack.width, 0);
});

test('FieldsDoNotStretch: fields and rows keep a readable width at 2560px and start with the page', async ({ page }) => {
  await mount(page, 2560);
  const [form, gutter] = [await px(page, '--void-measure-form'), await px(page, '--void-gutter')];
  expect(form).toBeLessThanOrEqual(680);
  const e = await edges(page, ['field', 'pair', 'rows', 'side-first']);
  for (const [id, at] of Object.entries(e)) expect(at.width, id).toBeLessThanOrEqual(form + 0.5);
  for (const id of ['field', 'pair', 'rows']) expect(e[id].start, id).toBeCloseTo(gutter, 0);
});

test('a heading beside its section: next to the fields when wide, above them on a phone, and never pushing them apart', async ({ page }) => {
  await mount(page, 1920);
  let e = await edges(page, ['side-head', 'side-first', 'side-second']);
  expect(e['side-first'].start).toBeGreaterThan(e['side-head'].start + e['side-head'].width);
  expect(e['side-first'].top).toBeCloseTo(e['side-head'].top, 0);
  expect(e['side-second'].top - e['side-first'].bottom).toBeCloseTo(await px(page, '--void-gap-inside'), 0);
  await mount(page, 390);
  e = await edges(page, ['side-head', 'side-first']);
  expect(e['side-first'].top).toBeGreaterThan(e['side-head'].bottom);
  expect(e['side-first'].start).toBeCloseTo(e['side-head'].start, 0);
});

test('the actions of a row stay next to the last column of a wide table', async ({ page }) => {
  await mount(page, 2560);
  expect((await edges(page, ['actions'])).actions.width).toBeLessThan(160);
});

for (const attr of ['', 'width="full"', 'width="column"', 'width="wide"'])
  for (const dir of ['ltr', 'rtl'])
    for (const form of [false, true])
      test(`BarsAndPageShareTheirEdges: ${attr || 'default'}, ${dir}${form ? ', in a form' : ''}`, async ({ page }) => {
        await mount(page, 1920, { attr, dir, form });
        const e = await edges(page, ['head', 'brand', 'bar-end', 'save-text', 'save']);
        expect(e.brand.start).toBeCloseTo(e.head.start, 0);
        expect(e['bar-end'].end).toBeCloseTo(e.head.end, 0);
        expect(e['save-text'].start).toBeCloseTo(e.head.start, 0);
        expect(e.save.end).toBeCloseTo(e.head.end, 0);
      });

test('CentredColumnIsStillThere: width="column" is the 72rem column, and its content fills it', async ({ page }) => {
  await mount(page, 1920, { attr: 'width="column"' });
  const e = await edges(page, ['page', 'head', 'field', 'rows']);
  expect(e.page.width).toBeCloseTo(1152, 0);
  expect(e.page.start).toBeCloseTo(e.page.end, 0);
  expect(e.field.width).toBeCloseTo(e.head.width, 0);
  expect(e.rows.width).toBeCloseTo(e.head.width, 0);
});

test('a phone is the same whether the page is full or a column', async ({ page }) => {
  const boxes = () => page.evaluate(() => [...document.querySelectorAll('body *')].map((el) => { const r = el.getBoundingClientRect(); return [el.localName, r.x, r.y, r.width, r.height].join(' '); }));
  await mount(page, 390, { attr: 'width="column"' });
  const column = await boxes();
  await mount(page, 390);
  expect(await boxes()).toEqual(column);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});
