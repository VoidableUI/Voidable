// SPDX-License-Identifier: MIT
//
// A list, a table or a tree that reaches the edge of a card or a panel draws nothing outside its round corners: not
// the fill of a row, its bar, a line or a focus ring. The rows take the corners; nothing is clipped, so a menu or a
// ring in a row may leave the box.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, expectAnimationsDone, load, settle, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const LOOKS = { aurora: { 'data-void-theme': 'aurora' }, capsule: { 'data-void-theme': 'capsule' }, loft: { 'data-void-skin': 'loft' }, slab: { 'data-void-skin': 'slab' } };

const NAMES = ['One', 'Two', 'Three'];
const list = (attrs = '', selected = true) =>
  `<void-list ${attrs}>${NAMES.map((n, i) => `<void-list-item interactive tabindex="0" ${selected && i !== 1 ? 'selected' : ''}>${n}</void-list-item>`).join('')}</void-list>`;
const table = (attrs = '', { head = false, selected = true, name = (n: string) => n } = {}) =>
  `<void-table ${attrs} aria-label="Rows"><table>${head ? '<thead><tr><th>Name</th><th>State</th></tr></thead>' : ''}<tbody>${NAMES.map((n, i) => `<tr ${selected ? `aria-selected="${i !== 1}"` : ''}><td>${name(n)}</td><td>Up</td></tr>`).join('')}</tbody></table></void-table>`;
const item = (value: string, rest = '') => `<void-tree-item value="${value}" ${rest ? 'open' : ''}><void-tree-item-label>${value}</void-tree-item-label>${rest}</void-tree-item>`;
const tree = (value: string) => `<void-tree aria-label="Rows" value="${value}">${item('a')}${item('b', `<void-tree-group>${item('c')}${item('d')}</void-tree-group>`)}</void-tree>`;
/** Two more rows, hidden, before the first and after the last. */
const hideEnds = (html: string, tag: string) => {
  const hidden = tag === 'tr' ? '<tr hidden><td>No</td><td>No</td></tr>' : '<void-tree-item value="no" hidden><void-tree-item-label>No</void-tree-item-label></void-tree-item>';
  const [open, close] = tag === 'tr' ? ['<tbody>', '</tbody>'] : [/<void-tree [^>]*>/, '</void-tree>'];
  return html.replace(open, (m) => m + hidden + hidden).replace(close, hidden + hidden + close);
};
const card = (html: string) => `<void-card class="box" padding="none"><void-card-body>${html}</void-card-body></void-card>`;
const panel = (html: string) => `<void-panel class="box" style="--void-panel-padding: 0">${html}</void-panel>`;

const CASES: Record<string, string> = {
  list: card(list()),
  'divided list': card(list('dividers')),
  'list straight in a card': `<void-card class="box">${list('dividers')}</void-card>`,
  'list in a form': `<void-card class="box" padding="none"><form><void-card-body>${list('dividers')}</void-card-body></form></void-card>`,
  'list in a card whose padding is set to nothing': `<void-card class="box" style="--void-card-padding: 0px"><void-card-body>${list('dividers')}</void-card-body></void-card>`,
  'tree, first row': card(tree('a')),
  'tree, last row of an open group': card(tree('d')),
  table: card(table()),
  'table with a head': card(table('', { head: true })),
  'bordered table': card(table('bordered', { head: true })),
  'striped table': card(table('striped', { selected: false })),
  'inset table': card(table('inset')),
  'sticky head and column': card(table('sticky-header sticky-column', { head: true })),
  'scrollable table': card(table('scrollable')),
  'stacked table': card(table('stack="always"', { head: true })),
  'table whose first and last rows are hidden': card(hideEnds(table(), 'tr')),
  'tree whose first and last items are hidden': card(hideEnds(tree('b').replace(' open', ''), 'void-tree-item')),
  'panel, table whose first and last rows are hidden': panel(hideEnds(table(), 'tr')),
  'panel, list': panel(list('dividers')),
  'panel, table': panel(table()),
  'panel, tree': panel(tree('a')),
  'panel body, table': panel(`<void-panel-body>${table()}</void-panel-body>`),
};

async function mount(page: Page, html: string, look: keyof typeof LOOKS = 'aurora', dir = 'ltr'): Promise<void> {
  await page.setViewportSize({ width: 1000, height: 1800 });
  await load(page, '/blank');
  for (const css of ['themes/aurora.css', 'themes/capsule.css', 'skins/loft.css', 'skins/slab.css']) await page.addStyleTag({ content: readFileSync(join(DIST, css), 'utf8') });
  // A page colour that nothing else has, and no shadow: what is left outside a box is what its rows draw there.
  await page.addStyleTag({ content: 'body { background: rgb(255, 0, 255) !important; margin: 0 } .box { box-shadow: none !important } *, *::before, *::after { transition: none !important }' });
  await page.evaluate(([h, attrs, d]) => {
    for (const [name, value] of Object.entries(attrs)) document.documentElement.setAttribute(name, value);
    document.documentElement.dir = d;
    document.body.innerHTML = `<div style="display: grid; grid-template-columns: repeat(3, 280px); gap: 24px; padding: 24px; align-items: start">${h}</div>`;
  }, [html, LOOKS[look], dir] as const);
  await settle(page);
}

/** For each box, how many pixels outside its round corners are not the page's. A pixel the curve
    touches is left out, and so is a faint tint: the smoothed edge of a box that ends between two pixels. */
async function outside(page: Page): Promise<number[]> {
  // A box below the picture would count as drawn outside.
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight), 'every box is in the picture').toBe(true);
  const shot = (await page.screenshot({ scale: 'css' })).toString('base64');
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    return [...document.querySelectorAll('.box')].map((box) => {
      const b = box.getBoundingClientRect();
      const radius = parseFloat(getComputedStyle(box).borderTopLeftRadius);
      let found = 0;
      const [x0, y0, x1, y1] = [Math.floor(b.left) - 2, Math.floor(b.top) - 2, Math.ceil(b.right) + 2, Math.ceil(b.bottom) + 2];
      const pixels = context.getImageData(x0, y0, x1 - x0, y1 - y0).data;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const dx = Math.max(b.left + radius - (x + 0.5), x + 0.5 - (b.right - radius), 0);
          const dy = Math.max(b.top + radius - (y + 0.5), y + 0.5 - (b.bottom - radius), 0);
          if (Math.hypot(dx, dy) <= radius + 1) continue;
          const i = ((y - y0) * (x1 - x0) + x - x0) * 4;
          if (Math.abs(pixels[i]! - 255) + pixels[i + 1]! + Math.abs(pixels[i + 2]! - 255) > 96) found++;
        }
      }
      return found;
    });
  }, shot);
}

const names = Object.keys(CASES);
const clean = Object.fromEntries(names.map((n) => [n, 0]));
const byName = (counts: number[]) => Object.fromEntries(names.map((n, i) => [n, counts[i]]));

for (const look of Object.keys(LOOKS) as (keyof typeof LOOKS)[]) {
  test(`RowsStayInsideTheCorners (${look})`, async ({ page }) => {
    await mount(page, Object.values(CASES).join(''), look);
    expect(byName(await outside(page))).toEqual(clean);
  });
}

test('RowsStayInsideTheCorners (right to left)', async ({ page }) => {
  await mount(page, Object.values(CASES).join(''), 'aurora', 'rtl');
  expect(byName(await outside(page))).toEqual(clean);
});

test('RowsStayInsideTheCorners (forced colours)', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit has no forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  await mount(page, Object.values(CASES).join(''));
  await page.addStyleTag({ content: ':root, body, body > div { forced-color-adjust: none } .box { forced-color-adjust: auto }' });
  expect(byName(await outside(page))).toEqual(clean);
});

test('AHoveredRowStaysInsideTheCorners', async ({ page }) => {
  await mount(page, [card(list('dividers', false)), card(table('hoverable', { selected: false })), card(table('', { selected: false, name: (n) => `<a href="#x">${n}</a>` }))].join(''));
  for (const [box, row] of [[0, 'void-list-item'], [1, 'tr'], [2, 'tr a']] as const) {
    for (const at of ['first', 'last'] as const) {
      const target = page.locator('.box').nth(box).locator(row)[at]();
      await target.hover();
      const filled = await target.evaluate((el) => {
        const tr = el.closest('tr');
        return getComputedStyle(tr ? tr.cells[0]! : el).backgroundColor;
      });
      expect(filled, `${row}, ${at}: the row has its fill`).not.toBe('rgba(0, 0, 0, 0)');
      expect(await outside(page), `${row}, ${at}`).toEqual([0, 0, 0]);
    }
  }
});

test('AFocusRingFollowsTheCorners', async ({ page }) => {
  const link = (n: string) => `<void-row-text><a href="#x">${n}</a></void-row-text>`;
  await mount(page, [card(list('dividers', false)), card(table('', { selected: false, name: link })), card(tree('a'))].join(''), 'capsule');
  await page.keyboard.press('Tab');
  for (const [box, row] of [[0, 'void-list-item'], [1, 'a'], [2, 'void-tree-item']] as const) {
    for (const at of ['first', 'last'] as const) {
      const target = page.locator('.box').nth(box).locator(row)[at]();
      await target.focus();
      await expect(target).toBeFocused();
      expect(await outside(page), `${row}, ${at}`).toEqual([0, 0, 0]);
    }
  }
});

test('ARowThatSlidesStaysInsideTheCorners', async ({ page }) => {
  const action = (side: string) => `<void-list-item-action side="${side}" color="error"><button type="button">Delete</button></void-list-item-action>`;
  const row = (side: 'start' | 'end') => `<void-list-item data-void-swiping="${side}" data-void-armed style="--_void-slide-x: ${side === 'end' ? -90 : 90}px; --_void-slide-size: 90px">One${action(side)}</void-list-item>`;
  await mount(page, (['start', 'end'] as const).map((side) => card(`<void-list dividers>${row(side)}${row(side)}</void-list>`)).join(''), 'capsule');
  await page.locator('void-list').evaluateAll((lists) => lists.forEach((l) => l.setAttribute('data-void-swiping', '')));
  expect(await outside(page)).toEqual([0, 0]);
});

test('NothingIsClipped', async ({ page }) => {
  const menu = (n: string) => `${n}<void-dropdown-menu><void-dropdown-menu-trigger><button type="button">More</button></void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item>Rename</void-dropdown-menu-item><void-dropdown-menu-item>Delete</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>`;
  await mount(page, [card(table('', { name: menu })), card(list()), panel(list()), card(tree('a'))].join(''));
  const clips = await page.locator('.box').evaluateAll((boxes) =>
    boxes.flatMap((box) => [box, ...box.querySelectorAll('void-card-body, void-table, table, tbody, tr, td, void-list, void-list-item, void-tree, void-tree-item')])
      .filter((el) => { const s = getComputedStyle(el); return s.overflow !== 'visible' || s.clipPath !== 'none' || s.maskImage !== 'none' || s.contain.includes('paint'); })
      .map((el) => el.localName));
  expect(clips).toEqual([]);
  const last = page.locator('tr').last();
  await last.locator('button').click();
  const content = last.locator('void-dropdown-menu-content');
  await expect(content).toBeVisible();
  await expectAnimationsDone(content);
  await expect(last.getByText('Delete')).toBeInViewport({ ratio: 1 });
});

test('ATableAtTheEdgeKeepsItsTextClearOfIt', async ({ page }) => {
  const plain = table('', { head: true, selected: false });
  await mount(page, [card(plain), card(table('inset', { head: true, selected: false })), `<div class="box">${plain}</div>`].join(''));
  const gaps = await page.locator('.box').evaluateAll((boxes) => boxes.map((box) => [...box.querySelectorAll('tr > :first-child')].map((cell) => {
    const text = document.createRange();
    text.selectNodeContents(cell);
    return Math.round(text.getBoundingClientRect().left - box.getBoundingClientRect().left - box.clientLeft);
  })));
  // The padding of a cell; the card's own padding, where its title starts; and on the page, the edge.
  expect(gaps).toEqual([Array(4).fill(12), Array(4).fill(20), Array(4).fill(0)]);
  const [boxed, host] = await page.locator('.box').nth(1).evaluate((box) => [box.clientWidth, box.querySelector('void-table')!.getBoundingClientRect().width]);
  expect(host).toBe(boxed);
});

for (const [look, rule] of [['aurora', '1px'], ['slab', '2px']] as const) {
  test(`APanelWithoutPaddingIsTheLastLineOfItsTable (${look})`, async ({ page }) => {
    const plain = table('', { head: true });
    await mount(page, [panel(plain), panel(`<void-panel-body>${plain}</void-panel-body>`), `<void-panel>${plain}</void-panel>`, `<void-panel><void-panel-body>${plain}</void-panel-body></void-panel>`, `<div>${plain}</div>`].join(''), look);
    const lines = await page.locator('table').evaluateAll((tables) => tables.map((t) => {
      const rows = [...t.querySelectorAll('tbody tr')].map((tr) => getComputedStyle(tr.querySelector('td')!));
      return { last: rows.at(-1)!.borderBottomWidth, between: rows[0]!.borderBottomWidth, collapse: getComputedStyle(t).borderCollapse };
    }));
    // With its normal padding the panel changes nothing: the table is as on the page.
    const own = { last: rule, between: '1px', collapse: 'collapse' };
    const none = { ...own, last: '0px' };
    expect(lines).toEqual([none, none, own, own, own]);
    // And nothing is left of it: the last row ends where the edge of the panel starts.
    const gaps = await page.locator('.box').evaluateAll((boxes) => boxes.map((b) => Math.abs(b.getBoundingClientRect().bottom - b.clientTop - b.querySelector('tr:last-child td')!.getBoundingClientRect().bottom)));
    for (const gap of gaps) expect(gap).toBeLessThan(0.6);
  });
}

test('OnlyTheRowsAtTheEdgeTakeTheCorners', async ({ page }) => {
  const nested = list('dividers').replace('Three', `Three${list('dividers')}`);
  await mount(page, [
    `<void-card id="padded"><void-card-body>${list('dividers')}</void-card-body></void-card>`,
    `<void-card id="parts" padding="none"><void-card-header><void-card-title>Title</void-card-title></void-card-header><void-card-body>${list('dividers')}</void-card-body><void-card-footer>Footer</void-card-footer></void-card>`,
    `<void-card id="nested" padding="none"><void-card-body>${nested}</void-card-body></void-card>`,
    `<void-card id="cells" padding="none"><void-card-body>${hideEnds(table(), 'tr')}</void-card-body></void-card>`,
    `<void-card id="filtered" padding="none"><void-card-body>${list('dividers').replace('<void-list-item', '<void-list-item hidden')}</void-card-body></void-card>`,
  ].join(''), 'loft');
  const radii = (sel: string) => page.locator(sel).evaluateAll((rows) => rows.map((r) => { const s = getComputedStyle(r); return [parseFloat(s.borderTopLeftRadius) > 0, parseFloat(s.borderBottomRightRadius) > 0]; }));
  const none = Array(3).fill([false, false]);
  expect(await radii('#padded void-list-item')).toEqual(none);
  expect(await radii('#parts void-list-item')).toEqual(none);
  expect(await radii('#nested void-list-item void-list-item')).toEqual(none);
  expect(await radii('#cells tr:not([hidden])')).toEqual([[true, false], [false, false], [false, true]]);
  expect(await radii('#filtered void-list-item:not([hidden])')).toEqual([[true, false], [false, true]]);
});
