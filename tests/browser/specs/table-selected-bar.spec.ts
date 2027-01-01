// SPDX-License-Identifier: MIT
//
// The bar of a selected row stands on the table's start edge, about 12px clear of what the row starts with,
// and the text of that row stays in line with the other rows and the headings. At the end of the fill there is
// 12px too, in a column of numbers and in the values of a stacked row on a phone.
import { test, expect, load, settle, type Page } from '../helpers/test';

const PLACES: Record<string, { attrs?: string; width?: number; stacked?: 'tiles' | 'lines'; wrap: (table: string) => string }> = {
  page: { wrap: (t) => `<main style="padding: 16px">${t}</main>` },
  dialog: { wrap: (t) => `<void-dialog open><void-dialog-title>Members</void-dialog-title><void-dialog-body>${t}</void-dialog-body></void-dialog>` },
  card: { wrap: (t) => `<main style="padding: 16px"><void-card><void-card-body>${t}</void-card-body></void-card></main>` },
  'small card': { wrap: (t) => `<main style="padding: 16px"><void-card size="sm"><void-card-body>${t}</void-card-body></void-card></main>` },
  'scrolling table': { attrs: 'scrollable', wrap: (t) => `<main style="padding: 16px; inline-size: 200px">${t}</main>` },
  'scrolling table, sticky column': { attrs: 'scrollable sticky-column', wrap: (t) => `<main style="padding: 16px; inline-size: 200px">${t}</main>` },
  'compact table': { attrs: 'compact', wrap: (t) => `<main style="padding: 16px">${t}</main>` },
  'stacked, tiles': { attrs: 'stack="always"', stacked: 'tiles', wrap: (t) => `<main style="padding: 16px">${t}</main>` },
  'stacked on a phone': { attrs: 'stack', width: 390, stacked: 'lines', wrap: (t) => `<main style="padding: 16px">${t}</main>` },
  'stacked on a phone, in a dialog': { attrs: 'stack', width: 390, stacked: 'lines', wrap: (t) => `<void-dialog open><void-dialog-title>Members</void-dialog-title><void-dialog-body>${t}</void-dialog-body></void-dialog>` },
};

/** How the rows come to be selected: with boxes, by `value` without boxes, or marked by the author. */
const KINDS = ['boxes', 'no boxes', 'aria-selected'] as const;

function table(kind: (typeof KINDS)[number], attrs = ''): string {
  const box = (name: string) => (kind === 'boxes' ? `<td><input type="checkbox" aria-label="${name}"></td>` : '');
  const row = (value: string, name: string, role: string, tasks: number) =>
    `<tr data-value="${value}"${kind === 'aria-selected' ? ` aria-selected="${value === 'b'}"` : ''}>${box(name)}<td class="name">${name}</td><td>${role}</td><td>${tasks}</td></tr>`;
  return `<void-table id="t" ${attrs} ${kind === 'aria-selected' ? '' : `selectable value='["b"]'`} aria-label="Members"><table>
    <thead><tr>${kind === 'boxes' ? '<th data-stack="select"><input type="checkbox" aria-label="Select all"></th>' : ''}<th class="name" data-stack="title">Name</th><th>Role in the team</th><th data-align="end">Tasks</th></tr></thead>
    <tbody>${row('a', 'Ada', 'Owner', 7)}${row('b', 'Grace', 'Editor', 128)}${row('c', 'Alan', 'Viewer', 42)}</tbody></table></void-table>`;
}

async function mount(page: Page, html: string, { width = 1000, dir = 'ltr' } = {}): Promise<void> {
  await page.setViewportSize({ width, height: 844 });
  await load(page, '/blank');
  await page.evaluate(
    ({ html, dir }) => {
      document.documentElement.dir = dir;
      document.body.innerHTML = html;
    },
    { html, dir },
  );
  await settle(page);
  await expect(page.locator('#t tr[aria-selected="true"]')).toHaveCount(1);
}

/** Measured from the start edge of the table: the bar, and where each row's content and each name start. Measured
    from the end edge of its row, which is the end of the fill: where the last cell's content ends. */
const measure = (page: Page) =>
  page.locator('#t').evaluate((host) => {
    const rtl = getComputedStyle(host).direction === 'rtl';
    const edge = host.getBoundingClientRect();
    const from = (r: DOMRect) => (rtl ? edge.right - r.right : r.left - edge.left);
    const start = (cell: Element) => {
      const range = document.createRange();
      range.selectNodeContents(cell);
      return Math.min(...[...range.getClientRects()].filter((r) => r.width > 1).map(from));
    };
    const end = (cell: Element) => {
      const fill = cell.parentElement!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(cell);
      return Math.min(...[...range.getClientRects()].filter((r) => r.width > 1).map((r) => (rtl ? r.left - fill.left : fill.right - r.right)));
    };
    const row = host.querySelector('tr[aria-selected="true"]')!;
    const first = row.firstElementChild!;
    // The bar is an inset shadow: of the first cell, or of the whole block when the row is stacked.
    const barred = [row, first].filter((el) => getComputedStyle(el).boxShadow.includes('inset'));
    const offset = barred.map((el) => parseFloat(/(-?[\d.]+)px/.exec(getComputedStyle(el).boxShadow.replace(/\([^)]*\)/g, ''))![1]!))[0]!;
    return {
      bars: barred.length,
      barSide: Math.sign(offset) * (rtl ? -1 : 1),
      barStart: from(barred[0]!.getBoundingClientRect()),
      gap: start(first) - from(barred[0]!.getBoundingClientRect()) - Math.abs(offset),
      rows: [...host.querySelectorAll('tbody tr')].map((r) => start(r.firstElementChild!)),
      names: [...host.querySelectorAll('tbody .name')].map(start),
      heading: start(host.querySelector('thead .name')!),
      ends: [...host.querySelectorAll('tbody tr')].map((r) => end(r.lastElementChild!)),
      headingEnd: end(host.querySelector('thead th:last-child')!),
    };
  });

for (const [place, { attrs, width, stacked, wrap }] of Object.entries(PLACES)) {
  for (const dir of ['ltr', 'rtl']) {
    test(`SelectedRowBarIsClearOfTheText (${place}, ${dir})`, async ({ page }) => {
      for (const kind of KINDS) {
        await mount(page, wrap(table(kind, attrs)), { width, dir });
        const m = await measure(page);
        expect.soft(m.bars, `${kind}: one bar`).toBe(1);
        expect.soft(m.barSide, `${kind}: the bar is at the start`).toBe(1);
        expect.soft(Math.abs(m.barStart), `${kind}: the bar is on the table's edge, where nothing cuts it off`).toBeLessThanOrEqual(0.5);
        expect.soft(m.gap, `${kind}: room between the bar and the row`).toBeGreaterThanOrEqual(11);
        expect.soft(m.gap, `${kind}: room between the bar and the row`).toBeLessThanOrEqual(kind === 'boxes' ? 16 : 13);
        // A tile's value starts under its label, so only its room is known; elsewhere the value ends at the 12px.
        for (const gap of stacked ? m.ends : [...m.ends, m.headingEnd]) {
          expect.soft(gap, `${kind}: room at the end (${m.ends})`).toBeGreaterThanOrEqual(11);
          if (stacked !== 'tiles') expect.soft(gap, `${kind}: room at the end (${m.ends})`).toBeLessThanOrEqual(13);
        }
        for (const list of [m.rows, stacked ? m.names : [...m.names, m.heading]]) {
          expect.soft(Math.max(...list) - Math.min(...list), `${kind}: the rows and the heading are in line (${list})`).toBeLessThanOrEqual(0.5);
        }
      }
    });
  }
}

test('SelectingARowMovesNoText', async ({ page }) => {
  await mount(page, PLACES.page!.wrap(table('no boxes')));
  const before = await measure(page);
  await page.locator('#t').evaluate((t) => ((t as any).value = ['c']));
  await expect(page.locator('#t tr[data-value="c"]')).toHaveAttribute('aria-selected', 'true');
  const after = await measure(page);
  expect(after.names).toEqual(before.names);
  expect(after.ends).toEqual(before.ends);
});

test('ATableWithoutSelectionStartsAtItsEdge', async ({ page }) => {
  await mount(
    page,
    `<main style="padding: 16px">${table('aria-selected')}<void-table id="plain" aria-label="Plain"><table><tbody><tr><td>Ada</td></tr></tbody></table></void-table>
     <void-table id="own" selectable style="--void-table-edge: 30px" aria-label="Own"><table><tbody><tr data-value="a"><td>Ada</td></tr></tbody></table></void-table>
     <void-table id="none" selectable style="--void-table-edge: 0" aria-label="None"><table><tbody><tr data-value="a"><td>Ada</td></tr></tbody></table></void-table></main>`,
  );
  for (const side of ['padding-left', 'padding-right']) {
    await expect(page.locator('#plain td')).toHaveCSS(side, '0px');
    await expect(page.locator('#own td')).toHaveCSS(side, '30px');
    await expect(page.locator('#none td')).toHaveCSS(side, '0px');
  }
});
