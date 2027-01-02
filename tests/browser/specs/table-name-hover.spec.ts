// SPDX-License-Identifier: MIT
//
// The name of a row: the fill its row gets while the name is hovered or focused reaches 12px past the text at
// both ends and moves nothing, and its weight stands out in the typeface of every theme.
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';

const THEMES = readdirSync(join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist/themes'))
  .filter((f) => f.endsWith('.css') && !f.endsWith('.min.css'))
  .map((f) => f.slice(0, -'.css'.length));

const table = (attrs = '', rowAttrs = '') => `<void-table id="t" ${attrs} aria-label="Stations"><table>
  <thead><tr><th data-stack="title">Station</th><th>Country</th><th data-align="end">Height</th></tr></thead>
  <tbody>
    <tr><td><a href="#a">Troll</a></td><td>Norway</td><td>1270 m</td></tr>
    <tr id="row" ${rowAttrs}><td><a id="name" href="#b">Svalbard</a></td><td>Norway</td><td>458 m</td></tr>
    <tr><td><a href="#c">Kiruna</a></td><td>Sweden</td><td>390 m</td></tr>
  </tbody></table></void-table>`;

const gutter = (px: number, html: string) => `<main style="padding: 24px ${px}px">${html}</main>`;

async function mount(page: Page, html: string, width: number, dir = 'ltr'): Promise<void> {
  await page.setViewportSize({ width, height: 844 });
  await load(page, '/blank');
  await page.evaluate(
    ({ html, dir }) => {
      document.documentElement.dir = dir;
      document.body.style.margin = '0';
      document.body.innerHTML = html;
    },
    { html, dir },
  );
  await settle(page);
}

/** The place of every cell, of the text in it and of every row, and how far the page scrolls sideways. */
const places = (page: Page) =>
  page.evaluate(() => {
    const box = (r: DOMRect) => [r.x, r.y, r.width, r.height];
    const text = (el: Element) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return box(range.getBoundingClientRect());
    };
    return {
      boxes: [...document.querySelectorAll('#t, #t table, #t tr, #t :is(th, td)')].map((el) => box(el.getBoundingClientRect())),
      text: [...document.querySelectorAll('#t :is(th, td)')].map(text),
      sideways: [document.scrollingElement!, document.getElementById('t')!].map((el) => el.scrollWidth - el.clientWidth),
    };
  });

/** The colours of one line of pixels across the page, a little below the top of the row, where it has no text. */
async function line(page: Page): Promise<number[]> {
  const { y, width } = await page.locator('#row').evaluate((r) => ({ y: Math.ceil(r.getBoundingClientRect().y) + 3, width: innerWidth }));
  const png = (await page.screenshot({ clip: { x: 0, y, width, height: 1 }, scale: 'css', animations: 'disabled' })).toString('base64');
  return page.evaluate(async (b64) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = 1;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    const { data } = ctx.getImageData(0, 0, bitmap.width, 1);
    return Array.from({ length: bitmap.width }, (_, x) => (data[x * 4]! << 16) | (data[x * 4 + 1]! << 8) | data[x * 4 + 2]!);
  }, png);
}

/** The first and last pixel that the fill changed, and whether everything between them changed. */
function filled(rest: number[], over: number[]) {
  const changed = rest.flatMap((c, x) => (c === over[x] ? [] : [x]));
  const start = changed[0] ?? NaN;
  const end = (changed.at(-1) ?? NaN) + 1;
  return { start, end, whole: changed.length === end - start };
}

interface Place { html: string; width?: number; past?: number }
const PLACES: Record<string, Place> = {
  'page, 1440px': { html: gutter(24, table()) },
  'page, 390px': { html: gutter(16, table()), width: 390 },
  'page with 4px beside the table, 390px': { html: gutter(4, table()), width: 390, past: 4 },
  card: { html: gutter(24, `<void-card><void-card-body>${table()}</void-card-body></void-card>`) },
  'small card, 390px': { html: gutter(16, `<void-card size="sm"><void-card-body>${table()}</void-card-body></void-card>`), width: 390 },
  compact: { html: gutter(24, table('compact')) },
  'panel without padding around a card': { html: gutter(24, `<void-panel style="--void-panel-padding: 0"><void-card><void-card-body>${table()}</void-card-body></void-card></void-panel>`) },
  'sticky column': { html: gutter(24, table('sticky-column')) },
  'scrollable, and it fits': { html: gutter(24, table('scrollable')) },
  'scrollable with a sticky column, and it fits': { html: gutter(24, table('scrollable sticky-column')) },
  'stacked, tiles': { html: gutter(24, table('stack="always"')) },
  'stacked, 390px': { html: gutter(16, table('stack')), width: 390 },
  'stacked with 4px beside it, 390px': { html: gutter(4, table('stack')), width: 390, past: 4 },
  'edge set by the page': { html: gutter(24, table('style="--void-table-edge: 8px"')), past: 4 },
  'rows can be selected': { html: gutter(24, table('selectable')), past: 0 },
};

test.describe('NameHoverFillReachesPastTheText', () => {
  for (const [place, { html, width = 1440, past = 12 }] of Object.entries(PLACES)) {
    for (const dir of ['ltr', 'rtl']) {
      test(`${place}, ${dir}`, async ({ page }) => {
        await mount(page, html, width, dir);
        const before = await places(page);
        expect(before.sideways, 'nothing scrolls sideways').toEqual([0, 0]);
        const rest = await line(page);
        const row = (await page.locator('#row').boundingBox())!;

        await page.locator('#name').hover();
        const hovered = filled(rest, await line(page));
        expect(hovered.whole, 'one fill, with no gap').toBe(true);
        expect(Math.abs(row.x - hovered.start - past), `at the left: ${JSON.stringify(hovered)}`).toBeLessThanOrEqual(1);
        expect(Math.abs(hovered.end - row.x - row.width - past), `at the right: ${JSON.stringify(hovered)}`).toBeLessThanOrEqual(1);
        expect(await places(page)).toEqual(before);

        await page.mouse.move(0, 0);
        await page.keyboard.press('Shift');
        await page.locator('#name').focus();
        expect(filled(rest, await line(page))).toEqual(hovered);
        expect(await places(page)).toEqual(before);
      });
    }
  }

  // In a box the fill stays inside the border, also where the table reaches the edge of the box.
  const card = (attrs = '') => `<void-card id="box" padding="none"><void-card-body>${table(attrs)}</void-card-body></void-card>`;
  const panel = (style = '', html = table()) => `<void-panel id="box" style="${style}">${html}</void-panel>`;
  const BOXES: Record<string, { html: string; past: number }> = {
    'card with padding="none"': { html: card(), past: 0 },
    'card with padding="none", compact': { html: card('compact'), past: 0 },
    'panel with padding 0': { html: panel('--void-panel-padding: 0'), past: 0 },
    'panel with padding 0, in its body': { html: panel('--void-panel-padding: 0', `<void-panel-body>${table()}</void-panel-body>`), past: 0 },
    'panel with padding 0, scrollable': { html: panel('--void-panel-padding: 0', table('scrollable')), past: 0 },
    'panel with a padding of 4px': { html: panel('--void-panel-padding: 4px'), past: 4 },
    'panel with its normal padding': { html: panel(), past: 12 },
  };
  for (const [box, { html, past }] of Object.entries(BOXES)) {
    for (const dir of ['ltr', 'rtl']) {
      test(`the fill stays inside a ${box}, ${dir}`, async ({ page }) => {
        await mount(page, gutter(24, html), 1440, dir);
        const before = await places(page);
        const rest = await line(page);
        const row = (await page.locator('#row').boundingBox())!;
        const inner = await page.locator('#box').evaluate((b) => {
          const start = b.getBoundingClientRect().x + b.clientLeft;
          return { start, end: start + b.clientWidth };
        });
        await page.locator('#name').hover();
        const { start, end, whole } = filled(rest, await line(page));
        expect(whole, 'one fill, with no gap').toBe(true);
        expect(start, 'the edge of the box at the left').toBeGreaterThanOrEqual(Math.floor(inner.start));
        expect(end, 'the edge of the box at the right').toBeLessThanOrEqual(Math.ceil(inner.end));
        expect(Math.abs(row.x - start - past), 'past the row at the left').toBeLessThanOrEqual(1);
        expect(Math.abs(end - row.x - row.width - past), 'past the row at the right').toBeLessThanOrEqual(1);
        expect(await places(page)).toEqual(before);
      });
    }
  }

  // A region that scrolls cuts off what is painted outside it, and room inside it would move the columns.
  for (const attrs of ['scrollable', 'scrollable sticky-column']) {
    for (const dir of ['ltr', 'rtl']) {
      test(`${attrs}, and it scrolls: the fill ends at the region, and nothing moves, ${dir}`, async ({ page }) => {
        await mount(page, gutter(16, `<div style="inline-size: 160px">${table(attrs)}</div>`), 390, dir);
        await expect(page.locator('#t')).toHaveAttribute('data-overflowing', '');
        const before = await places(page);
        expect(before.sideways[0]).toBe(0);
        const rest = await line(page);
        const region = (await page.locator('#t').boundingBox())!;
        await page.locator('#name').hover();
        const { start, end } = filled(rest, await line(page));
        expect(start).toBeGreaterThanOrEqual(region.x);
        expect(end).toBeLessThanOrEqual(region.x + region.width);
        expect(await places(page)).toEqual(before);
      });
    }
  }

  test('a scrollable table that fits becomes a region again when it is narrowed', async ({ page }) => {
    await mount(page, gutter(24, `<div id="box">${table('scrollable')}</div>`), 1440);
    await page.locator('#box').evaluate((b) => (b.style.inlineSize = '160px'));
    await expect(page.locator('#t')).toHaveAttribute('data-overflowing', '');
    await expect(page.locator('#t')).toHaveCSS('overflow-x', 'auto');
    await page.locator('#box').evaluate((b) => (b.style.inlineSize = ''));
    await expect(page.locator('#t')).not.toHaveAttribute('data-overflowing');
    await expect(page.locator('#t')).toHaveCSS('overflow-x', 'visible');
  });

  // The page is measured at once and in the frames after: the table must not reach out of it in any of them.
  const GROWN = { 'larger text': 'font-size: 60px', 'wider cells, at the same height': 'letter-spacing: 40px; white-space: nowrap' };
  for (const [how, css] of Object.entries(GROWN)) {
    for (const dir of ['ltr', 'rtl']) {
      test(`a scrollable table that outgrows its place never widens the page: ${how}, ${dir}`, async ({ page }) => {
        await mount(page, gutter(16, `<div id="box">${table('scrollable')}</div>`), 390, dir);
        await expect(page.locator('#t')).toHaveAttribute('data-fits', '');
        const result = await page.evaluate(async (css) => {
          const host = document.getElementById('t')!;
          const errors: string[] = [];
          addEventListener('error', (e) => errors.push(e.message));
          new ResizeObserver(() => {}).observe(document.getElementById('box')!);
          const frame = () => new Promise(requestAnimationFrame);
          const over = () => document.scrollingElement!.scrollWidth - innerWidth;
          const style = document.head.appendChild(document.createElement('style'));
          const wider: number[] = [];
          const states: string[] = [];
          for (let i = 0; i < 5; i++) {
            for (const rule of [`#t td { ${css} }`, '']) {
              style.textContent = rule;
              wider.push(over());
              for (let f = 0; f < 6; f++) {
                await frame();
                wider.push(over());
              }
              states.push(`${getComputedStyle(host).overflowX} ${host.getAttribute('role')}`);
            }
          }
          return { wider: Math.max(...wider), states: [...new Set(states)], errors };
        }, css);
        // Too wide, it is a region that scrolls; then it fits again.
        expect(result).toEqual({ wider: 0, states: ['auto region', 'visible null'], errors: [] });
      });
    }
  }

  test('a scrollable table whose <table> is replaced still notices that its cells get wider', async ({ page }) => {
    await mount(page, gutter(16, table('scrollable')), 390);
    await page.locator('#t').evaluate((t) => t.querySelector('table')!.replaceWith(t.querySelector('table')!.cloneNode(true)));
    await settle(page);
    await page.addStyleTag({ content: '#t td { letter-spacing: 40px; white-space: nowrap }' });
    await expect(page.locator('#t')).toHaveAttribute('data-overflowing', '');
    await expect(page.locator('#t')).toHaveCSS('overflow-x', 'auto');
  });
});

test('NameStandsOutInPaper', async ({ page }) => {
  expect(THEMES).toContain('paper');
  await mount(page, gutter(24, table()), 1440);
  const weight = () => page.locator('#name').evaluate((a) => getComputedStyle(a).fontWeight);
  expect(await weight(), 'no theme').toBe('500');
  for (const theme of THEMES) {
    await page.addStyleTag({ url: `/build/${theme}.css` });
    await page.evaluate((t) => (document.documentElement.dataset.voidTheme = t), theme);
    expect(await weight(), theme).toBe(theme === 'paper' ? '700' : '500');
  }
  // A theme with a typeface of its own inside Paper.
  await page.evaluate(() => {
    document.documentElement.dataset.voidTheme = 'paper';
    document.querySelector('main')!.dataset.voidTheme = 'console';
  });
  expect(await weight(), 'console inside paper').toBe('500');
});
