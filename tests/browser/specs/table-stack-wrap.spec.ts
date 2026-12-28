// SPDX-License-Identifier: MIT
//
// A long value with no spaces (an ID, a hash, a URL) wraps inside its own cell of a stacked void-table, so the
// table does not scroll sideways on a phone. Words that fit are not broken, and tags, badges and buttons in a
// cell keep the size they have outside it.
import { test, expect, load, settle, type Page } from '../helpers/test';

const ID = 'key_f02f7cb8-0a4e-4556-a8e2-2f415a3fadf2';
const URL_VALUE = 'https://example.com/stations/svalbard/passes/2f415a3fadf2a8e24556';
const WORDS = 'Communications infrastructure';
const PARTS = '<void-tag data-part>Ka band</void-tag> <void-badge data-part>Degraded</void-badge> <void-button data-part size="sm">Open station</void-button>';

const ROWS: Record<string, [title: string, tile: string]> = {
  'row header': [`<span data-long>${ID}</span>`, `<span data-long>${ID}</span>`],
  'plain text': [`<span data-long>${ID}</span>`, `<span data-long>${ID}</span>`],
  'code and a link': [`<code data-long>${ID}</code>`, `<a href="#x" data-long>${URL_VALUE}</a>`],
  'row text': [
    `<void-row-text><a href="#x" data-long>${ID}</a><span data-void-type="caption" data-long>${URL_VALUE}</span></void-row-text>`,
    `<void-row-text><span data-long>${ID}</span></void-row-text>`,
  ],
  identity: [
    `<void-identity><void-avatar name="Ada Lovelace"></void-avatar><void-row-text><span data-long>${ID}</span></void-row-text></void-identity>`,
    `<void-state color="success"><span data-long>${ID}</span></void-state>`,
  ],
  'words and parts': [`<span data-words>${WORDS}</span>`, PARTS],
};

async function open(page: Page, width: number, attrs: string): Promise<void> {
  await page.setViewportSize({ width, height: 844 });
  await load(page, '/blank');
  await page.evaluate(
    ({ attrs, rows, words, parts }) => {
      const body = Object.entries(rows).map(
        ([name, [title, tile]]) => `<tr data-case="${name}">${name === 'row header' ? `<th scope="row">${title}</th>` : `<td>${title}</td>`}<td>${tile}</td><td><span data-words>${words}</span></td><td><void-button variant="ghost" size="sm">View</void-button></td></tr>`,
      );
      document.body.innerHTML = `<main style="padding: 16px"><void-table ${attrs} label="Keys"><table>
        <thead><tr><th data-stack="title">Key</th><th>Reference</th><th>Scope</th><th data-stack="actions">Actions</th></tr></thead>
        <tbody>${body.join('')}</tbody></table></void-table><p id="outside">${parts}</p></main>`;
    },
    { attrs, rows: ROWS, words: WORDS, parts: PARTS },
  );
  await settle(page);
}

for (const attrs of ['stack', 'stack scrollable', 'stack scrollable sticky-column', 'stack bordered compact']) {
  test(`a long value wraps inside its cell when stacked (${attrs})`, async ({ page }) => {
    await open(page, 390, attrs);
    const found = await page.evaluate(() => {
      const host = document.querySelector('void-table')!;
      const rects = (el: Element) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return [...range.getClientRects()];
      };
      const long = [...host.querySelectorAll<HTMLElement>('[data-long]')].map((el) => {
        const cell = el.closest<HTMLElement>('th, td')!;
        const box = cell.getBoundingClientRect();
        const name = `${el.closest('tr')!.dataset.case}, ${cell.dataset.stack ?? 'tile'}`;
        return { name, past: Math.max(...rects(el).map((r) => Math.max(r.right - box.right, box.left - r.left, r.bottom - box.bottom))) };
      });
      // Lines each ordinary word takes: one, unless it was broken.
      const words = [...host.querySelectorAll('[data-words]')].flatMap((el) => {
        const text = el.firstChild as Text;
        return [...text.data.matchAll(/\S+/g)].map((m) => {
          const range = document.createRange();
          range.setStart(text, m.index);
          range.setEnd(text, m.index + m[0].length);
          return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
        });
      });
      const size = (el: Element) => {
        const r = el.getBoundingClientRect();
        return [Math.round(r.width), Math.round(r.height)];
      };
      return {
        host: host.scrollWidth - host.clientWidth,
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        fades: host.hasAttribute('data-overflow-end'),
        long,
        words,
        inside: [...host.querySelectorAll('[data-part]')].map(size),
        outside: [...document.querySelectorAll('#outside [data-part]')].map(size),
      };
    });
    expect.soft(found.host, 'the table does not scroll sideways').toBe(0);
    expect.soft(found.page, 'the page does not scroll sideways').toBeLessThanOrEqual(0);
    expect.soft(found.fades, 'no fade over the end of a value').toBe(false);
    expect(found.long).toHaveLength(11);
    for (const { name, past } of found.long) expect.soft(past, `${name}: px past its cell`).toBeLessThanOrEqual(0.5);
    expect(found.words.length).toBeGreaterThan(0);
    expect.soft(new Set(found.words), 'no ordinary word is broken').toEqual(new Set([1]));
    expect(found.inside).toHaveLength(3);
    expect.soft(found.inside, 'tags, badges and buttons keep their size').toEqual(found.outside);
  });
}

test('a table that is not stacked keeps a long value on one line', async ({ page }) => {
  await open(page, 1100, 'stack scrollable');
  const lines = await page.evaluate(() =>
    [...document.querySelectorAll('void-table [data-long]')].map((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
    }),
  );
  expect(lines).toEqual(Array(11).fill(1));
});

for (const wrapped of [false, true]) {
  test(`many actions of a stacked row wrap and stay in the row (${wrapped ? 'in void-actions' : 'directly in the cell'})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await load(page, '/blank');
    await page.evaluate((wrapped) => {
      const buttons = ['Open', 'Rename', 'Duplicate', 'Rotate', 'Archive', 'Revoke'].map((t) => `<void-button variant="ghost" size="sm">${t}</void-button>`).join('');
      document.body.innerHTML = `<main style="padding: 24px"><void-table stack aria-label="Keys"><table><thead><tr><th data-stack="title">Name</th><th data-stack="actions">Actions</th></tr></thead>
        <tbody><tr><td>Deploy key</td><td>${wrapped ? `<void-actions>${buttons}</void-actions>` : buttons}</td></tr></tbody></table></void-table></main>`;
    }, wrapped);
    await settle(page);
    const { lines, out, scrolls } = await page.evaluate(() => {
      const row = document.querySelector('tbody tr')!.getBoundingClientRect();
      const boxes = [...document.querySelectorAll('td void-button')].map((b) => b.getBoundingClientRect());
      return { lines: new Set(boxes.map((b) => Math.round(b.top))).size, out: boxes.filter((b) => b.right > row.right + 0.5).length, scrolls: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    expect(lines).toBe(2);
    expect(out, 'buttons past the end of the row').toBe(0);
    expect(scrolls, 'nothing scrolls sideways').toBeLessThanOrEqual(0);
  });
}
