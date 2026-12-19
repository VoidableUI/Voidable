// SPDX-License-Identifier: MIT
//
// A void-row-text's link or button is stretched over its containing block (data.css). In a
// void-row that is the row; in a void-table the cell holding the row text must be, and
// anywhere else the row text itself, so the stretched box never reaches the nearest positioned
// ancestor and covers the page above it (a toolbar over a table swallowed every click).
import { test, expect, load, type Page } from '../helpers/test';

const PAGE = `
  <section id="frame" style="position: relative">
    <void-toolbar id="toolbar">
      <button id="tool" type="button">Refresh</button>
    </void-toolbar>
    <void-table id="table" hoverable>
      <table>
        <thead><tr><th>Station</th><th>Status</th><th>Downlink</th></tr></thead>
        <tbody>
          <tr id="r1">
            <td id="c1"><void-row-text><a id="l1" href="#s1">Svalbard 1</a><span data-void-type="caption">78.23° N</span></void-row-text></td>
            <td id="s1">Online</td>
            <td>12 TB</td>
          </tr>
          <tr id="r2">
            <td id="c2"><void-row-text><button id="b2" type="button">Awarua</button><span data-void-type="caption">46.53° S</span></void-row-text></td>
            <td id="s2">Online</td>
            <td>9 TB</td>
          </tr>
        </tbody>
      </table>
    </void-table>
    <void-table id="sticky" sticky-column scrollable>
      <table>
        <thead><tr><th>Station</th><th>Status</th></tr></thead>
        <tbody>
          <tr><td id="sc"><void-row-text><a id="sl" href="#sticky">Kiruna 3</a></void-row-text></td><td id="ss">Online</td></tr>
        </tbody>
      </table>
    </void-table>
    <div id="plain">
      <p id="above">Above the plain row text.</p>
      <void-row-text id="prt"><a id="pl" href="#plain">Tromsø 2</a><span data-void-type="caption">69.66° N</span></void-row-text>
      <p id="below">Below the plain row text.</p>
    </div>
  </section>`;

async function mount(page: Page): Promise<void> {
  await page.evaluate(async (h) => {
    const d = document.createElement('div');
    d.innerHTML = h;
    document.getElementById('root')!.append(d);
    (window as any).__tools = 0;
    (window as any).__presses = 0;
    document.getElementById('tool')!.addEventListener('click', () => (window as any).__tools++);
    document.getElementById('b2')!.addEventListener('click', () => (window as any).__presses++);
    await (window as any).__settle(d);
  }, PAGE);
}

/** The id of what a click at the centre of `sel` lands on (the topmost element there). */
const hitAt = (page: Page, sel: string) =>
  page.evaluate((s) => {
    const r = document.querySelector(s)!.getBoundingClientRect();
    return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.id ?? '';
  }, sel);

const hash = (page: Page) => page.evaluate(() => location.hash);

async function clickInside(page: Page, sel: string, dx: number, dy: number): Promise<void> {
  const box = (await page.locator(sel).boundingBox())!;
  await page.mouse.click(box.x + (dx < 0 ? box.width + dx : dx), box.y + (dy < 0 ? box.height + dy : dy));
}

test.describe('a stretched row-text control stays in its cell or its own box', () => {
  test.beforeEach(async ({ page }) => {
    await load(page, '/blank');
    await mount(page);
  });

  test('the toolbar above the table still takes clicks', async ({ page }) => {
    expect(await hitAt(page, '#tool')).toBe('tool');
    await page.locator('#tool').click();
    await page.mouse.click(...(await centre(page, '#tool')));
    expect(await page.evaluate(() => (window as any).__tools)).toBe(2);
    expect(await hash(page)).toBe('');
  });

  test('the whole title cell follows the link or presses the button', async ({ page }) => {
    for (const [dx, dy] of [[3, 3], [-3, -3]]) {
      await page.evaluate(() => (location.hash = ''));
      await clickInside(page, '#c1', dx, dy);
      expect(await hash(page)).toBe('#s1');
    }
    await clickInside(page, '#c2', -3, -3);
    expect(await page.evaluate(() => (window as any).__presses)).toBe(1);
  });

  test('other cells, rows and the header are not covered', async ({ page }) => {
    expect(await hitAt(page, '#s1')).toBe('s1');
    expect(await hitAt(page, '#s2')).toBe('s2');
    expect(await hitAt(page, '#table thead th:first-child')).not.toBe('l1');
    const pos = await page.evaluate(() => getComputedStyle(document.getElementById('c1')!).position);
    expect(pos).toBe('relative');
    // The row keeps its own hover fill; the cell adds none of its own.
    await page.locator('#s1').hover();
    const fills = await page.evaluate(() => ({
      cell: getComputedStyle(document.getElementById('c1')!).backgroundColor,
      other: getComputedStyle(document.getElementById('s1')!).backgroundColor,
    }));
    expect(fills.cell).toBe(fills.other);
  });

  test('a sticky first column stays sticky and still contains the link', async ({ page }) => {
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('sc')!).position)).toBe('sticky');
    expect(await hitAt(page, '#ss')).toBe('ss');
    await clickInside(page, '#sc', -3, -3);
    expect(await hash(page)).toBe('#sticky');
  });

  test('row text outside a row or a cell covers only itself', async ({ page }) => {
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('prt')!).position)).toBe('relative');
    expect(await hitAt(page, '#above')).toBe('above');
    expect(await hitAt(page, '#below')).toBe('below');
    expect(await hitAt(page, '#tool')).toBe('tool');
    await clickInside(page, '#prt', -3, -3);
    expect(await hash(page)).toBe('#plain');
  });

  test('a void-row is still clickable from edge to edge', async ({ page }) => {
    await page.evaluate(() => {
      const rows = document.createElement('void-rows');
      rows.innerHTML = '<void-row id="row"><void-row-text><a id="rl" href="#row">Punta Arenas</a></void-row-text><void-badge>Online</void-badge></void-row>';
      document.getElementById('root')!.append(rows);
    });
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('#row > void-row-text')!).position)).toBe('static');
    await clickInside(page, '#row', -3, -3);
    expect(await hash(page)).toBe('#row');
  });
});

async function centre(page: Page, sel: string): Promise<[number, number]> {
  const b = (await page.locator(sel).boundingBox())!;
  return [b.x + b.width / 2, b.y + b.height / 2];
}
