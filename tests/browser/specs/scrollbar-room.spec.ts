// SPDX-License-Identifier: MIT
//
// A sideways scrollbar that takes no room of its own (an overlay scrollbar) never lies on the last line of what it
// scrolls: that text can be selected over its whole height. Where the bar has room of its own, or nothing overflows,
// no room is added.
//
// Overlay bars: Playwright hides Chromium's scrollbars, so they are switched on, in the overlay mode of its own flag:
// up to 15px tall under the pointer, and they take the press, as on macOS. WebKit's are overlay bars as it is, but
// take no mouse here. Classic bars: Chromium's own, and WebKit's through its scrollbar pseudo-elements. Playwright
// gives Firefox `scrollbar-width: none`, so there the spec checks that a bar that is never shown gets no room.
import { test as base, expect, load, settle, type Page } from '../helpers/test';

const ROOM = 16;

/** The same tests in a browser whose scrollbars lie over the content, or beside it. */
const withBars = (overlay: boolean) =>
  base.extend<object, { bars: void }>({
    launchOptions: [
      async ({ launchOptions, browserName }, use) => {
        if (browserName === 'chromium') {
          // The last --enable-features wins; the first of these is Playwright's own.
          const args = [...(launchOptions.args ?? []), ...(overlay ? ['--enable-features=CDPScreenshotNewSurface,OverlayScrollbar:mode/overlay'] : [])];
          await use({ ...launchOptions, ignoreDefaultArgs: ['--hide-scrollbars'], args });
        } else await use(launchOptions);
      },
      { scope: 'worker' },
    ],
  });

async function open(page: Page, query = ''): Promise<void> {
  await page.setViewportSize({ width: 900, height: 2000 });
  await page.addInitScript(() => {
    (window as any).loopErrors = [];
    window.addEventListener('error', (e) => /ResizeObserver/.test(e.message) && (window as any).loopErrors.push(e.message));
    // Something around every scroller follows its size, as an application might.
    addEventListener('DOMContentLoaded', () => {
      const ro = new ResizeObserver(() => {});
      for (const el of document.querySelectorAll('main, [data-case]')) ro.observe(el);
    });
  });
  await load(page, `/scrollbar-room${query}`);
  await page.evaluate(() => {
    const log = document.getElementById('log') as any;
    log.append(Array.from({ length: 30 }, (_, i) => `line ${i} ${'and more of the same '.repeat(8)}`));
    for (const area of document.querySelectorAll('void-scroll-area')) area.querySelector('.void-scroll-area-viewport')!.setAttribute('data-scroller', '');
  });
  await settle(page);
}

const CASES = ['table', 'table-sticky', 'code', 'diff', 'diff-body', 'log', 'area-horizontal', 'area-both', 'board'];

/** With the scroller at its end: how far its last line ends above its lower edge, and how tall its bar is. */
const measure = (page: Page, name: string) =>
  page.locator(`[data-case="${name}"]`).evaluate((root) => {
    const scroller = root.querySelector<HTMLElement>('[data-scroller]')!;
    scroller.scrollTop = scroller.scrollHeight;
    const lines = root.querySelectorAll('[data-last], [data-void-log-line]');
    const last = Array.from(lines).reduce((a, b) => (a.getBoundingClientRect().bottom > b.getBoundingClientRect().bottom ? a : b));
    const cs = getComputedStyle(scroller);
    const below = scroller.getBoundingClientRect().bottom - parseFloat(cs.borderBottomWidth) - last.getBoundingClientRect().bottom;
    return {
      overflows: scroller.scrollWidth > scroller.clientWidth + 1,
      below,
      bar: scroller.offsetHeight - scroller.clientHeight - parseFloat(cs.borderTopWidth) - parseFloat(cs.borderBottomWidth),
      marked: scroller.hasAttribute('data-overlay-scrollbar'),
    };
  });

const height = (page: Page, selector: string) => page.locator(selector).evaluate((el) => el.getBoundingClientRect().height);

/**
 * Takes the table's bar by its thumb and drags it 100px to the right; returns how far that scrolled the table.
 *
 * Chromium shows an overlay bar when the page loads and fades it out a moment later. Then it cannot be taken, on a plain
 * element either, and the pointer alone does not bring it back: scrolling does, and the bar stays while the pointer is on it.
 */
async function dragBar(page: Page, up: number): Promise<number> {
  const scrolled = () => page.locator('#wide').evaluate((el) => el.scrollLeft);
  const box = (await page.locator('#wide').boundingBox())!;
  const y = box.y + box.height - up;
  await page.mouse.move(box.x + 55, y - 20);
  await page.mouse.move(box.x + 60, y, { steps: 3 });
  await page.mouse.wheel(20, 0);
  await expect.poll(scrolled).toBe(20);
  await page.mouse.down();
  await page.mouse.move(box.x + 160, y, { steps: 5 });
  await page.mouse.up();
  return (await scrolled()) - 20;
}

/** Presses near the start of the element's text, `up` px above the lower edge of its letters, and drags along it. */
async function dragAlong(page: Page, selector: string, up: number): Promise<string> {
  const box = await page.locator(selector).first().evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const { x, y, height } = range.getBoundingClientRect();
    return { x, y, height };
  });
  const y = box.y + box.height - up;
  await page.mouse.move(box.x + 30, y - 12);
  await page.mouse.move(box.x + 20, y, { steps: 3 });
  await page.mouse.down();
  await page.mouse.move(box.x + 110, y, { steps: 6 });
  await page.mouse.up();
  return page.evaluate(() => {
    const text = String(getSelection());
    getSelection()!.removeAllRanges();
    return text.trim();
  });
}

const overlay = withBars(true);
overlay.describe('overlay scrollbars', () => {
  overlay.skip(({ browserName }) => browserName === 'firefox', 'Playwright hides the scrollbars of Firefox');

  for (const name of CASES) {
    overlay(`${name}: the last line ends above the bar`, async ({ page }) => {
      await open(page);
      await expect.poll(async () => (await measure(page, name)).below).toBeGreaterThanOrEqual(ROOM - 0.5);
      const { overflows, bar } = await measure(page, name);
      expect(overflows).toBe(true);
      expect(bar, 'this browser draws overlay scrollbars').toBeLessThan(2);
    });
  }

  overlay('the text of the last row is selected by a drag along its lower edge', async ({ page }) => {
    await open(page);
    await expect(page.locator('#wide')).toHaveAttribute('data-overlay-scrollbar', '');
    for (const up of [1, 2, 4, 6]) expect(await dragAlong(page, '#wide [data-last] td', up), `${up}px above the edge`).toMatch(/\w{3}/);
    expect(await page.locator('#wide').evaluate((el) => el.scrollLeft)).toBe(0);
  });

  overlay('the bar scrolls the table when it is dragged, in the room under the last row', async ({ page, browserName }) => {
    overlay.skip(browserName !== 'chromium', 'only Chromium moves a scrollbar for a synthetic mouse here');
    await open(page);
    await expect(page.locator('#wide')).toHaveAttribute('data-overlay-scrollbar', '');
    expect(await dragBar(page, 4)).toBeGreaterThan(20);
    expect(await page.evaluate(() => String(getSelection()))).toBe('');
  });

  overlay('the last line of code is selected by a drag along its lower edge', async ({ page }) => {
    await open(page);
    await expect(page.locator('#code pre')).toHaveAttribute('data-overlay-scrollbar', '');
    for (const up of [1, 2, 4]) expect(await dragAlong(page, '#code [data-last]', up)).toMatch(/\w{3}/);
  });

  overlay('the table still scrolls, keeps its header and first column in place, and keeps its room', async ({ page }) => {
    await open(page);
    const table = page.locator('#sticky');
    await expect(table).toHaveAttribute('data-overlay-scrollbar', '');
    await table.hover();
    await page.mouse.wheel(120, 0);
    await expect.poll(() => table.evaluate((el) => el.scrollLeft)).toBeGreaterThan(50);
    await table.evaluate((el) => (el.scrollTop = el.scrollHeight));
    const at = await table.evaluate((el) => {
      const host = el.getBoundingClientRect();
      const head = el.querySelector('th')!.getBoundingClientRect();
      const cell = el.querySelector('[data-last] td')!.getBoundingClientRect();
      return { head: head.top - host.top, headStart: head.left - host.left, cell: cell.left - host.left };
    });
    for (const offset of Object.values(at)) expect(Math.abs(offset)).toBeLessThanOrEqual(1);
    await expect(table).toHaveAttribute('data-overflow-start', '');
    await expect(table).toHaveAttribute('data-overlay-scrollbar', '');
  });

  overlay('right to left: the room is there and the last row is free', async ({ page }) => {
    await open(page);
    await page.evaluate(() => (document.documentElement.dir = 'rtl'));
    await settle(page);
    expect((await measure(page, 'table')).below).toBeGreaterThanOrEqual(ROOM - 0.5);
  });

  overlay('no room under a table that fits, and none under a row of tabs, which shows no bar', async ({ page }) => {
    await open(page);
    await expect(page.locator('#wide')).toHaveAttribute('data-overlay-scrollbar', '');
    expect(await height(page, '#fits')).toBeCloseTo(await height(page, '#fits table'), 0);
    for (const selector of ['#fits', '#tabs void-tabs-list']) await expect(page.locator(selector)).toHaveCSS('padding-bottom', '0px');
  });

  overlay('the room comes and goes with the overflow, once, and wakes no resize loop', async ({ page }) => {
    await open(page);
    const wide = page.locator('#wide');
    await expect(wide).toHaveAttribute('data-overlay-scrollbar', '');
    const changes = await page.evaluate(async () => {
      const seen: string[] = [];
      const observer = new MutationObserver((records) => {
        for (const r of records) seen.push((r.target as Element).hasAttribute('data-overlay-scrollbar') ? 'room' : 'none');
      });
      observer.observe(document.getElementById('wide')!, { attributes: true, attributeFilter: ['data-overlay-scrollbar'] });
      const frames = async () => {
        for (let i = 0; i < 8; i++) await new Promise((done) => requestAnimationFrame(done));
      };
      const main = document.querySelector('main')!;
      main.style.width = '100rem';
      await frames();
      main.style.width = '30rem';
      await frames();
      return seen;
    });
    expect(changes).toEqual(['none', 'room']);
    expect(await page.evaluate(() => (window as any).loopErrors)).toEqual([]);
  });

  overlay('a scroll area follows content that is added later', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const area = document.createElement('void-scroll-area');
      area.id = 'late';
      area.setAttribute('orientation', 'horizontal');
      area.innerHTML = '<p style="margin: 0">Short</p>';
      document.querySelector('main')!.append(area);
    });
    await settle(page);
    const viewport = page.locator('#late > .void-scroll-area-viewport');
    await expect(viewport).toHaveCSS('padding-bottom', '0px');
    await page.locator('#late').evaluate((el) => el.insertAdjacentHTML('beforeend', '<p style="margin: 0; width: 60rem">Wide</p>'));
    await expect(viewport).toHaveCSS('padding-bottom', `${ROOM}px`);
    await page.locator('#late').evaluate((el) => el.setAttribute('orientation', 'vertical'));
    await expect(viewport).toHaveCSS('padding-bottom', '0px');
  });

  overlay('a log that follows stays at its end when the room appears', async ({ page }) => {
    await open(page);
    const body = page.locator('#log void-log-view-body');
    await expect(body).toHaveAttribute('data-overlay-scrollbar', '');
    await expect.poll(() => body.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThanOrEqual(1);
    await expect(page.locator('#log')).toHaveAttribute('follow', '');
  });
});

const classic = withBars(false);
classic.describe('classic scrollbars, or none', () => {
  classic.beforeEach(async ({ page, browserName }) => {
    await open(page);
    if (browserName === 'webkit') {
      await page.addStyleTag({ content: '* { scrollbar-width: auto !important; scrollbar-color: auto !important } ::-webkit-scrollbar { width: 12px; height: 12px }' });
      // The pseudo-elements count for a box that is laid out anew.
      const show = (display: string) => page.evaluate((value) => (document.querySelector('main')!.style.display = value), display);
      await show('none');
      await settle(page);
      await show('flex');
      await settle(page);
    }
  });

  classic('no scroller gets extra room', async ({ page, browserName }) => {
    for (const name of CASES.filter((c) => c !== 'board')) {
      await expect.poll(async () => (await measure(page, name)).marked, { message: name }).toBe(false);
      const { overflows, bar } = await measure(page, name);
      expect(overflows, name).toBe(true);
      if (browserName !== 'firefox') expect(bar, `${name}: this browser draws classic scrollbars`).toBeGreaterThan(4);
    }
    await expect(page.locator('#wide')).toHaveCSS('padding-bottom', '0px');
    await expect(page.locator('#code pre')).toHaveCSS('padding-bottom', await page.locator('#code pre').evaluate((el) => getComputedStyle(el).paddingTop));
  });

  // A table that fits does not clip. Its bar comes with the clipping, and makes the table and the box around it taller.
  classic('a table that no longer fits gets its bar without a resize loop', async ({ page, browserName }) => {
    await page.evaluate(() => {
      const box = document.createElement('div');
      box.id = 'box';
      box.innerHTML = `<void-table id="narrowed" label="Stations" scrollable><table>
        <thead><tr><th>Station</th><th>Country</th><th>Height</th></tr></thead>
        <tbody><tr><td>Svalbard</td><td>Norway</td><td>458 m</td></tr></tbody></table></void-table>`;
      document.querySelector('main')!.append(box);
      new ResizeObserver(() => {}).observe(box);
    });
    const table = page.locator('#narrowed');
    const state = () =>
      table.evaluate((el: HTMLElement) => ({ overflow: getComputedStyle(el).overflowX, bar: el.offsetHeight - el.clientHeight > 4, room: el.hasAttribute('data-overlay-scrollbar') }));
    const style = (property: 'width' | 'display', value: string) =>
      page.locator('#box').evaluate((el, [p, v]) => el.style.setProperty(p!, v!), [property, value]);
    const fits = { overflow: 'visible', bar: false, room: false };
    const scrolls = { overflow: 'auto', bar: browserName !== 'firefox', room: false };

    await expect.poll(state).toEqual(fits);
    for (let i = 0; i < 3; i++) {
      await style('width', '120px');
      await expect.poll(state).toEqual(scrolls);
      await settle(page);
      await style('width', '');
      await expect.poll(state).toEqual(fits);
      await settle(page);
    }

    // Cells that get wider at the same width of the box.
    const grow = (on: boolean) => table.evaluate((el, on) => el.querySelectorAll('td').forEach((td) => (td.style.letterSpacing = on ? '80px' : '')), on);
    for (let i = 0; i < 3; i++) {
      await grow(true);
      await expect.poll(state).toEqual(scrolls);
      await settle(page);
      await grow(false);
      await expect.poll(state).toEqual(fits);
      await settle(page);
    }

    // Narrowed while it is not drawn: it clips from the start when it is shown.
    await style('display', 'none');
    await settle(page);
    await style('width', '120px');
    await style('display', '');
    expect(await table.evaluate((el) => getComputedStyle(el).overflowX)).toBe('auto');
    await expect.poll(state).toEqual(scrolls);
    await settle(page);
    expect(await page.evaluate(() => (window as any).loopErrors)).toEqual([]);
  });

  classic('the bar scrolls the table when it is dragged', async ({ page, browserName }) => {
    classic.skip(browserName !== 'chromium', 'only Chromium moves a scrollbar for a synthetic mouse here');
    expect(await dragBar(page, 4)).toBeGreaterThan(20);
  });
});
