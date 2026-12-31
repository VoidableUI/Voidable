// SPDX-License-Identifier: MIT
//
// A table in an unfolded row keeps its own layout: the rules of a stacked void-table reach the rows and cells
// of that table only. A table inside looks as it does alone at the same width, header row included.
import { test, expect, load, settle, type Page } from '../helpers/test';

const HEAD = '<thead><tr><th data-stack="title">Repository</th><th>Used</th><th data-align="end">Tags</th></tr></thead>';
const ROWS = '<tbody><tr><td>api</td><td>2 GiB</td><td>14</td></tr><tr><td>web</td><td>1 GiB</td><td>3</td></tr></tbody>';
const inner = (attrs: string) =>
  attrs === 'plain' ? `<table class="inner">${HEAD}${ROWS}</table>` : `<void-table class="inner" ${attrs} aria-label="Repositories"><table>${HEAD}${ROWS}</table></void-table>`;
const outer = (attrs: string, content: string) => `<void-table id="outer" ${attrs} aria-label="Namespaces"><table>
  <thead><tr><th data-stack="select"><input type="checkbox" aria-label="All"></th><th data-stack="title" data-sort>Name</th><th>Project</th></tr></thead>
  <tbody><tr id="row"><td><input type="checkbox" aria-label="One"></td><td>alpha</td><td>one</td></tr>
  <tr id="detail"><td colspan="3">${content}</td></tr></tbody></table></void-table>`;

async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate((h) => {
    document.body.innerHTML = `<main style="padding: 16px">${h}</main>`;
  }, html);
  await settle(page);
}

const STYLES = ['display', 'position', 'paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight', 'borderTopWidth', 'borderBottomWidth', 'marginBottom', 'textAlign', 'whiteSpace', 'overflowWrap', 'contentVisibility', 'boxShadow', 'fontSize'] as const;
const look = (page: Page) =>
  page.evaluate((names) => {
    const host = document.querySelector('.inner')!;
    const rows = [...host.querySelectorAll('thead, tbody, tr, th, td')].map((el) => {
      const s = getComputedStyle(el) as unknown as Record<string, string>;
      const r = el.getBoundingClientRect();
      return `${el.tagName} ${r.width.toFixed(1)}x${r.height.toFixed(1)} ${names.map((n) => `${n}:${s[n]}`).join(' ')}`;
    });
    return { width: host.getBoundingClientRect().width, rows };
  }, STYLES);

const OUTER = ['stack="48rem"', 'stack="48rem" bordered', 'stack="48rem" sticky-header sticky-column', 'stack="48rem" selectable', ''];
const INNER = ['stack="48rem"', '', 'sticky-header', 'plain'];

for (const o of OUTER) {
  for (const i of INNER) {
    test(`NestedTableKeepsItsOwnLayout: ${i || 'no stack'} in ${o || 'a table that is not stacked'}`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await load(page, '/blank');
      await mount(page, outer(o, inner(i)));
      const nested = await look(page);
      if (i === 'plain') {
        // A plain table takes the cells' look from the void-table around it, as in one that is not stacked.
        expect(nested.rows.filter((r) => /display:(grid|block|flex)/.test(r))).toEqual([]);
        return;
      }
      await mount(page, `<div style="width: ${nested.width}px">${inner(i)}</div>`);
      expect(nested).toEqual(await look(page));
    });
  }
}

test('NestedTableKeepsItsOwnLayout: a short table in a long one is laid out whole', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page, '/blank');
  await mount(page, outer('stack', inner('stack')));
  await page.evaluate(() => {
    const row = document.getElementById('row')!;
    row.after(...Array.from({ length: 120 }, () => {
        const copy = row.cloneNode(true) as HTMLElement;
        copy.removeAttribute('id');
        return copy;
      }));
  });
  await settle(page);
  await expect(page.locator('#outer')).toHaveAttribute('data-long', '');
  expect(await page.locator('#row').evaluate((r) => getComputedStyle(r).contentVisibility)).toBe('auto');
  expect(await page.locator('.inner tbody tr').first().evaluate((r) => getComputedStyle(r).contentVisibility)).toBe('visible');
});

test('the checkboxes, filter field and names of a table inside are not taken for the outer ones', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page, '/blank');
  const own = `<void-table class="inner" selectable aria-label="Tags"><void-table-filter><input type="search" id="find" aria-label="Find a tag"></void-table-filter>
    <table><caption>Tags</caption><thead><tr><th data-stack="select"><input type="checkbox" aria-label="All tags"></th><th>Tag</th></tr></thead>
    <tbody><tr data-value="v1"><td><input type="checkbox" id="v1" aria-label="v1"></td><td>v1</td></tr></tbody></table></void-table>`;
  await mount(
    page,
    `<void-table id="outer" stack selectable aria-label="Images"><table><thead><tr><th>Name</th><th>Size</th></tr></thead>
      <tbody><tr data-value="a"><td>a</td><td>1</td></tr><tr data-value="d"><td colspan="2">${own}</td></tr></tbody></table></void-table>`,
  );
  await page.locator('#v1').check();
  await page.locator('#find').fill('v');
  expect(await page.evaluate(() => (document.querySelector('.inner') as any).value)).toEqual(['v1']);
  expect(await page.evaluate(() => (document.getElementById('outer') as any).value)).toEqual([]);
  await page.evaluate(() => ((document.getElementById('outer') as any).filter = 'zzz'));
  await settle(page);
  await expect(page.locator('#find')).toHaveValue('v');
  await page.evaluate(() => ((document.getElementById('outer') as any).value = ['d']));
  await settle(page);
  expect(await page.evaluate(() => (document.querySelector('.inner') as any).value)).toEqual(['v1']);
});
