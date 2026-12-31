// SPDX-License-Identifier: MIT
//
// A stacked void-table narrower than 30rem (a phone) draws each row as one column: the name, then a line for
// each value with its label at the start and the value at the end. From 30rem the pairs stay tiles.
import { test, expect, load, settle, type Page } from '../helpers/test';

const DATE = 'Nov 18, 2026, 9:15 AM';
const NAME = 'Communications infrastructure team';
const ID = 'key_f02f7cb8-0a4e-4556-a8e2-2f415a3fadf2-8a14c902-d7eeca12';
const table = (head: string, rows: string, attrs = 'stack="48rem"') =>
  `<void-table id="t" ${attrs} aria-label="Keys"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></void-table>`;

async function mount(page: Page, html: string, { width = 390, dir = 'ltr', lang = 'en' } = {}): Promise<void> {
  await page.setViewportSize({ width, height: 844 });
  await load(page, '/blank');
  await page.evaluate(
    ({ html, dir, lang }) => {
      document.documentElement.dir = dir;
      document.documentElement.lang = lang;
      document.body.innerHTML = `<main style="padding: 16px">${html}</main>`;
    },
    { html, dir, lang },
  );
  await settle(page);
}

/** Where a value and its label are in the cell, measured from the start edge. The label is drawn, so its box is
 *  found from what is left of the cell: `below` says the value starts under the label's line. */
const value = (page: Page, selector: string) =>
  page.locator(selector).evaluate((cell) => {
    const rtl = getComputedStyle(cell).direction === 'rtl';
    const range = document.createRange();
    range.selectNodeContents(cell);
    const rects = [...range.getClientRects()].filter((r) => r.width > 1);
    const box = cell.getBoundingClientRect();
    const left = Math.min(...rects.map((r) => r.left));
    const right = Math.max(...rects.map((r) => r.right));
    const top = Math.min(...rects.map((r) => r.top));
    const label = getComputedStyle(cell, '::before');
    return {
      start: rtl ? box.right - right : left - box.left,
      end: rtl ? left - box.left : box.right - right,
      below: top - box.top > parseFloat(label.fontSize),
      oneLine: Math.max(...rects.map((r) => r.top)) < Math.min(...rects.map((r) => r.bottom)),
      label: label.content,
    };
  });
const pageScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const width of [390, 360]) {
  for (const dir of ['ltr', 'rtl']) {
    test(`StackedRowIsOneColumnOnAPhone (${width}px, ${dir})`, async ({ page }) => {
      await mount(
        page,
        table('<th data-stack="title">Name</th><th>Owner</th><th data-align="end">Seats</th><th>Plan</th>', '<tr><td>Alpha</td><td id="a">Ada</td><td id="b">14</td><td id="c"><void-badge>Team</void-badge></td></tr>'),
        { width, dir },
      );
      let previous = await page.locator('tbody td').first().evaluate((c) => c.getBoundingClientRect().bottom);
      for (const id of ['#a', '#b', '#c']) {
        const v = await value(page, id);
        expect.soft(v.below, `${id} is on the line of its label`).toBe(false);
        expect.soft(Math.abs(v.end), `${id} ends at the end of the row`).toBeLessThanOrEqual(1);
        expect.soft(v.start, `${id} leaves room for its label`).toBeGreaterThan(40);
        const box = await page.locator(id).evaluate((c) => ({ top: c.getBoundingClientRect().top, bottom: c.getBoundingClientRect().bottom, row: c.parentElement!.getBoundingClientRect().width, width: c.getBoundingClientRect().width }));
        expect.soft(box.top - previous, 'room between two lines').toBeCloseTo(14, 0);
        expect.soft(box.width).toBeCloseTo(box.row, 0);
        previous = box.bottom;
      }
      const looks = await page.evaluate(() => {
        const label = getComputedStyle(document.getElementById('a')!, '::before');
        return { case: label.textTransform, quiet: label.color !== getComputedStyle(document.getElementById('a')!).color, title: parseFloat(getComputedStyle(document.querySelector('tbody td')!).fontSize) - parseFloat(getComputedStyle(document.getElementById('a')!).fontSize), titleLabel: getComputedStyle(document.querySelector('tbody td')!, '::before').content };
      });
      expect(looks).toEqual({ case: 'none', quiet: true, title: expect.any(Number), titleLabel: 'none' });
      expect(looks.title).toBeGreaterThan(0);
      expect(await pageScroll(page)).toBeLessThanOrEqual(0);
    });
  }
}

for (const dir of ['ltr', 'rtl']) {
  test(`StackedLongValueGoesBelowItsLabel (${dir})`, async ({ page }) => {
    const cells = `<td>Alpha</td><td id="date">${DATE}</td><td id="name"><a href="#x">${NAME}</a></td><td id="id"><code>${ID}</code></td><td id="mixed">Communications platform team <a href="#y">Ada</a></td>`;
    await mount(page, table('<th data-stack="title">Name</th><th>Date it was created in the registry</th><th>Owner of it</th><th>Reference</th><th>Last edited by</th>', `<tr>${cells}</tr>`), { dir, width: 360 });
    for (const id of ['#date', '#name', '#id', '#mixed']) {
      const v = await value(page, id);
      expect.soft(v.below, `${id} is below its label`).toBe(true);
      expect.soft(Math.abs(v.start), `${id} starts at the start`).toBeLessThanOrEqual(1);
      expect.soft(v.end, `${id} stays in its cell`).toBeGreaterThanOrEqual(-0.5);
      expect.soft(v.oneLine, `${id} is ${id === '#id' ? 'broken' : 'whole'}`).toBe(id !== '#id');
    }
    expect(await pageScroll(page)).toBeLessThanOrEqual(0);
    // With more room each of the short ones goes back beside its label.
    await page.setViewportSize({ width: 470, height: 844 });
    await settle(page);
    await expect.poll(async () => (await value(page, '#mixed')).below).toBe(false);
    expect((await value(page, '#name')).below).toBe(false);
  });
}

test('StackedMixedValueStaysTogether', async ({ page }) => {
  await mount(page, table('<th data-stack="title">Name</th><th>Note</th>', '<tr><td>Alpha</td><td id="m">by <a id="l" href="#x">Ada</a>, <void-badge id="b">New</void-badge></td></tr>'));
  const v = await value(page, '#m');
  expect(v).toMatchObject({ below: false, oneLine: true });
  expect(Math.abs(v.end)).toBeLessThanOrEqual(1);
  const lines = await page.locator('#m').evaluate((c) => [getComputedStyle(c, '::before').lineHeight, getComputedStyle(c).lineHeight].map(parseFloat));
  expect(lines[0], 'the label has the line of the value').toBeCloseTo(lines[1]!, 1);
  const gaps = await page.evaluate(() => {
    const cell = document.getElementById('m')!;
    const text = (n: Node, a: number, b: number) => {
      const r = document.createRange();
      r.setStart(n, a);
      r.setEnd(n, b);
      return r.getBoundingClientRect();
    };
    const link = document.getElementById('l')!.getBoundingClientRect();
    return { by: link.left - text(cell.childNodes[0]!, 0, 2).right, comma: text(cell.childNodes[2]!, 0, 1).left - link.right, badge: document.getElementById('b')!.getBoundingClientRect().left - link.right };
  });
  // A space, no space, and a comma with a space: as in a sentence.
  expect(gaps.by).toBeGreaterThan(2);
  expect(gaps.by).toBeLessThan(8);
  expect(Math.abs(gaps.comma)).toBeLessThan(1);
  expect(gaps.badge).toBeLessThan(14);
  expect(await page.evaluate(() => document.getElementById('m')!.childNodes.length), 'the nodes are the ones the author wrote').toBe(4);
});

test('StackedBarTakesTheFullWidth', async ({ page }) => {
  const bars = ['<void-progress value="40" aria-label="Used"></void-progress>', '<progress value="4" max="10" aria-label="Used"></progress>', '<div><span>4 of 10</span><meter value="4" max="10" aria-label="Used" style="inline-size: 100%"></meter></div>'];
  await mount(page, table('<th data-stack="title">Name</th><th>Used</th>', bars.map((b) => `<tr><td>Alpha</td><td>${b}</td></tr>`).join('')));
  const found = await page.evaluate(() =>
    [...document.querySelectorAll('tbody td:last-child')].map((c) => {
      const bar = c.querySelector('void-progress, progress, meter')!.getBoundingClientRect();
      const label = getComputedStyle(c, '::before');
      return { short: Math.round(c.parentElement!.getBoundingClientRect().width - bar.width), content: label.content, label: `${label.width} ${label.position}` };
    }),
  );
  expect(found).toEqual(bars.map(() => ({ short: 0, content: '"Used"', label: '1px absolute' })));
});

test('StackedEmptyCellIsLeftOut', async ({ page }) => {
  const cells = ['', '  \n ', '<!-- if --><!---->', '<img alt="Yes" width="16" height="16">', '<svg width="16" height="16"></svg>', '<input aria-label="Note">'];
  await mount(page, table(`<th data-stack="title">Name</th>${cells.map((_, i) => `<th>C${i}</th>`).join('')}<th>Last</th>`, `<tr><td>Alpha</td>${cells.map((c, i) => `<td id="c${i}">${c}</td>`).join('')}<td id="last">end</td></tr>`));
  const shown = () => page.evaluate(() => [...document.querySelectorAll('tbody td')].map((c) => getComputedStyle(c).display !== 'none'));
  expect(await shown()).toEqual([true, false, false, false, true, true, true, true]);
  // The cells that are left still say which column they are in.
  await expect(page.locator('#last')).toHaveAttribute('aria-colindex', '8');
  await expect(page.locator('thead th').last()).toHaveAttribute('aria-colindex', '8');
  await expect(page.locator('table')).toHaveAttribute('aria-colcount', '8');
  await page.evaluate(() => {
    document.getElementById('c0')!.textContent = 'filled';
    document.getElementById('c1')!.append('filled');
    document.getElementById('c2')!.append('filled');
  });
  await expect.poll(shown).toEqual([true, true, true, true, true, true, true, true]);
  await expect(page.locator('[aria-colindex], [aria-colcount]')).toHaveCount(0);
  await page.evaluate(() => (document.getElementById('c0')!.firstChild!.nodeValue = ' '));
  await expect.poll(shown).toEqual([true, false, true, true, true, true, true, true]);
});

const TOGGLE = '<void-button variant="ghost" size="sm" aria-label="Unfold" aria-expanded="false"><svg viewBox="0 0 16 16" width="16" height="16"><path d="M6 3l5 5-5 5"/></svg></void-button>';
const CHECK = '<input type="checkbox" aria-label="Select">';
for (const dir of ['ltr', 'rtl']) {
  for (const [name, front] of Object.entries({ 'a checkbox': ['select'], 'an unfold button': ['toggle'], both: ['toggle', 'select'], neither: [] as string[] })) {
    test(`StackedLinesStartAtTheTitle: ${name} (${dir})`, async ({ page }) => {
      const head = front.map((f) => `<th data-stack="${f}">${f === 'select' ? CHECK : ''}</th>`).join('');
      const cells = front.map((f) => `<td data-front>${f === 'select' ? CHECK : TOGGLE}</td>`).join('');
      await mount(
        page,
        table(`${head}<th data-stack="title">Name</th><th>Owner</th><th>Used</th><th data-stack="actions">Actions</th>`, `<tr>${cells}<td>Alpha</td><td>Ada</td><td><progress value="1" max="2" aria-label="Used"></progress></td><td><void-button size="sm">Open</void-button></td></tr><tr><td colspan="${front.length + 4}">Detail</td></tr>`),
        { dir },
      );
      const found = await page.evaluate(() => {
        const rtl = document.documentElement.dir === 'rtl';
        const row = document.querySelector('tbody tr')!.getBoundingClientRect();
        const start = (r: DOMRect) => Math.round(rtl ? row.right - r.right : r.left - row.left) + 0; // -0 is 0 too
        const middle = (r: DOMRect) => r.top + r.height / 2;
        const range = document.createRange();
        const title = document.querySelector('tbody td[data-stack="title"]')!;
        range.selectNodeContents(title);
        const text = range.getBoundingClientRect();
        const fronts = [...document.querySelectorAll('[data-front] > *')].map((f) => f.getBoundingClientRect());
        return {
          title: start(text),
          lines: [...document.querySelectorAll('tbody td:not([data-front], [data-stack="title"])')].map((c) => start(c.getBoundingClientRect())),
          off: fronts.map((f) => Math.abs(middle(f) - middle(text))),
          over: fronts.some((f) => (rtl ? f.left < text.right : f.right > text.left)),
        };
      });
      expect(found.title).toBe(front.length * 32);
      expect(found.lines).toEqual([found.title, found.title, found.title, found.title]);
      for (const off of found.off) expect(off, 'beside the title').toBeLessThanOrEqual(3);
      expect(found.over).toBe(false);
    });
  }
}

test('StackedDetailRowHasNoLabel', async ({ page }) => {
  const inside = `<void-table id="in" stack aria-label="Tags"><table><thead><tr><th data-stack="title">Tag</th><th>Size</th></tr></thead><tbody><tr><td>v1</td><td id="size">2 MB</td></tr></tbody></table></void-table>`;
  await mount(page, table('<th data-stack="title">Name</th><th>Owner</th><th>Plan</th>', `<tr><td>Alpha</td><td>Ada</td><td>Team</td></tr><tr><td id="d" colspan="3">Two <b>words</b></td></tr><tr><td id="d2" colspan="3">${inside}</td></tr>`));
  for (const id of ['#d', '#d2']) {
    const s = await page.locator(id).evaluate((c) => ({ label: getComputedStyle(c, '::before').content, display: getComputedStyle(c).display, align: getComputedStyle(c).textAlign, short: Math.round(c.parentElement!.getBoundingClientRect().width - c.getBoundingClientRect().width) }));
    expect(s).toEqual({ label: 'none', display: 'block', align: 'start', short: 0 });
  }
  const v = await value(page, '#size');
  expect(v).toMatchObject({ below: false, label: '"Size"' });
  expect(Math.abs(v.end)).toBeLessThanOrEqual(1);
});

test('WiderStackedTableKeepsItsTiles', async ({ page }) => {
  await mount(page, `<div style="inline-size: 36rem">${table('<th data-stack="select"></th><th data-stack="title">Name</th><th>Owner</th><th>Plan</th><th>Note</th>', `<tr><td>${CHECK}</td><td>Alpha</td><td id="a">Ada</td><td id="b">by <b>me</b></td><td id="c"></td></tr>`)}</div>`, { width: 1000 });
  const look = () =>
    page.evaluate(() => {
      const cells = ['a', 'b', 'c'].map((id) => document.getElementById(id)!);
      const tops = new Set(cells.map((c) => Math.round(c.getBoundingClientRect().top)));
      const label = getComputedStyle(cells[1]!, '::before');
      return { oneRow: tops.size === 1, display: cells.map((c) => getComputedStyle(c).display), label: label.display, case: label.textTransform, row: getComputedStyle(cells[0]!.parentElement!).display };
    });
  expect(await look()).toEqual({ oneRow: true, display: ['block', 'block', 'block'], label: 'block', case: 'uppercase', row: 'grid' });
  // The limit: 480px is a tile, a pixel less a line.
  await page.evaluate(() => (document.querySelector<HTMLElement>('main > div')!.style.inlineSize = '480px'));
  expect((await look()).label).toBe('block');
  await page.evaluate(() => (document.querySelector<HTMLElement>('main > div')!.style.inlineSize = '479px'));
  expect((await look()).display).toEqual(['flex', 'flow-root', 'none']);
  await page.evaluate(() => (document.querySelector<HTMLElement>('main > div')!.style.inlineSize = '50rem'));
  expect((await look()).display).toEqual(['table-cell', 'table-cell', 'table-cell']);
});

for (const dir of ['ltr', 'rtl']) {
  test(`StackedSortRowSaysSortBy (${dir})`, async ({ page }) => {
    const head = `<th data-stack="select">${CHECK}</th><th data-stack="title" data-sort>Name</th><th>Plan</th><th data-sort="number" data-align="end">Seats in use</th><th data-sort="date">Created</th><th data-sort>Owner</th>`;
    const row = `<tr><td>${CHECK}</td><td>Alpha</td><td>Team</td><td>4</td><td>${DATE}</td><td>Ada</td></tr>`;
    const words = () => page.evaluate(() => [...document.querySelectorAll('thead th')].map((t) => getComputedStyle(t, '::before').content).filter((c) => c !== 'none' && c !== 'normal'));
    for (const width of [390, 360, 560]) {
      await mount(page, table(head, row), { width, dir });
      expect(await words(), `${width}px`).toEqual([expect.stringMatching(/^"Sort by"/)]);
      const place = await page.evaluate(() => {
        const rtl = document.documentElement.dir === 'rtl';
        const th = document.querySelector('thead th[data-sort]')!;
        const box = th.getBoundingClientRect();
        const button = th.querySelector('button')!.getBoundingClientRect();
        return { room: rtl ? box.right - button.right : button.left - box.left, line: button.top < box.bottom && button.bottom > box.top && box.height < 30, colour: getComputedStyle(th, '::before').color !== getComputedStyle(th.querySelector('button')!).color };
      });
      expect(place.room, 'the words stand before the first button').toBeGreaterThan(40);
      expect(place).toMatchObject({ line: true, colour: true });
      const arrows = await page.evaluate(() => [...document.querySelectorAll('thead th[data-sort] > button')].flatMap((b) => [getComputedStyle(b, '::after').inlineSize, getComputedStyle(b, '::after').blockSize]).map(parseFloat));
      expect(arrows.filter((n) => !Number.isInteger(n)), 'arrows of whole pixels are all drawn the same size').toEqual([]);
      expect(await pageScroll(page)).toBeLessThanOrEqual(0);
    }
    for (const name of ['Name', 'Seats in use', 'Created', 'Owner']) await expect(page.getByRole('columnheader', { name, exact: true })).toHaveCount(1);
    await page.setViewportSize({ width: 1000, height: 844 });
    expect(await words(), 'not while it is a table').toEqual([]);

    await mount(page, table(`<th data-stack="select">${CHECK}</th><th data-stack="title">Name</th>`, `<tr><td>${CHECK}</td><td>Alpha</td></tr>`), { dir });
    expect(await words(), 'not without a sort button').toEqual([]);
    await mount(page, table(head, row), { dir, lang: 'fr' });
    expect(await words()).toEqual([expect.stringMatching(/^"Trier par"/)]);
  });
}

test('a value out of view in a long table is measured when it is drawn', async ({ page }) => {
  const row = (i: number) => `<tr><td>Key ${i}</td><td class="m">${NAME} <a href="#x">Ada</a></td></tr>`;
  await mount(page, table('<th data-stack="title">Name</th><th>Changed by whom</th>', Array.from({ length: 300 }, (_, i) => row(i)).join('')));
  await expect(page.locator('.m').first()).toHaveAttribute('data-cell', 'below');
  await expect(page.locator('.m').last()).toHaveAttribute('data-cell', 'mixed');
  // The rows above take their real height as they are drawn, which can push the last one out of view again.
  const last = page.locator('.m').last();
  await expect
    .poll(() =>
      last.evaluate((c) => {
        c.scrollIntoView();
        return c.getAttribute('data-cell');
      }),
    )
    .toBe('below');
});
