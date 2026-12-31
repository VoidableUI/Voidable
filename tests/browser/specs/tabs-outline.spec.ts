// SPDX-License-Identifier: MIT
//
// The default look of void-tabs (variant folder): one visible line runs along the content and up around the open tab,
// the open tab has a level bar on top, and the other tabs are lower, filled shapes standing on the line. The skins draw
// the same with their tokens: Slab in heavy ink, Loft as a soft tray without lines. Colours of lines and shapes are read
// from the computed styles; what the corners clip, and what shows through the open tab, from screenshots.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { themes } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { themes: string[] };
const SKINS = ['none', 'slab', 'loft'] as const;
type Skin = (typeof SKINS)[number];

const row = (id: string, { open = 'b', size = 'md', badge = '' } = {}) => {
  const tab = (value: string, label: string, more = '') => `<void-tabs-trigger value="${value}"${more}>${label}${badge}</void-tabs-trigger>`;
  return `<void-tabs id="${id}" value="${open}" size="${size}"><void-tabs-list>${tab('a', 'One')}${tab('b', 'Two')}${tab('c', 'Three')}${tab('d', 'Four', ' disabled')}</void-tabs-list><void-tabs-content value="${open}">Content</void-tabs-content></void-tabs>`;
};

async function show(page: Page, html: string, { skin = 'none', scheme = 'light', dir = 'ltr' }: { skin?: Skin; scheme?: string; dir?: string } = {}) {
  await load(page, `/blank?theme=${scheme}`);
  if (skin !== 'none') await page.addStyleTag({ path: join(DIST, `skins/${skin}.css`) });
  await page.evaluate(
    ({ html, skin, dir }) => {
      const root = document.documentElement;
      root.setAttribute('data-anim-speed', 'off');
      root.dir = dir;
      if (skin !== 'none') root.setAttribute('data-void-skin', skin);
      document.getElementById('root')!.innerHTML = html;
    },
    { html, skin, dir },
  );
  await settle(page);
}

/**
 * The pixels of a box of the page, as rows of [r, g, b]. Without `animations: 'disabled'`: in Firefox that runs the
 * scroll-driven fade of the row to its end, which fades the first tab. Transitions are off (data-anim-speed).
 */
async function picture(page: Page, clip: { x: number; y: number; width: number; height: number }) {
  const shot = await page.screenshot({ clip, scale: 'css' });
  return page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const { width, height } = bitmap;
    const ctx = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    const { data } = ctx.getImageData(0, 0, width, height);
    return Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => [...data.slice((y * width + x) * 4, (y * width + x) * 4 + 3)]));
  }, shot.toString('base64'));
}

const near = (a: number[], b: number[], by: number) => a.every((v, i) => Math.abs(v - b[i]!) <= by);

/** Boxes and drawn styles of the row and its tabs. */
const drawn = (page: Page, id: string) =>
  page.evaluate((id) => {
    const host = document.getElementById(id)!;
    const list = host.querySelector('void-tabs-list')!;
    const box = (el: Element) => {
      const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
      return { left, right, top, bottom, width, height };
    };
    return {
      host: box(host),
      list: box(list),
      content: box(host.querySelector('void-tabs-content')!),
      tabs: [...list.querySelectorAll('void-tabs-trigger')].map((t) => {
        const [cs, shape] = [getComputedStyle(t), getComputedStyle(t, '::before')];
        return {
          box: box(t),
          background: cs.backgroundColor,
          shape: { left: parseFloat(shape.left), right: parseFloat(shape.right), top: parseFloat(shape.top), fill: shape.backgroundColor, borderTop: parseFloat(shape.borderTopWidth), borderTopColor: shape.borderTopColor, borderLeft: parseFloat(shape.borderLeftWidth), clip: shape.clipPath },
        };
      }),
    };
  }, id);

for (const skin of SKINS) {
  test(`OpenTabBarIsLevel: ${skin}`, async ({ page }) => {
    // Round corners, a thick bar in a colour of its own, and a tab on whole pixels.
    await show(page, `<div style="--void-tabs-trigger-border-selected: rgb(255, 0, 0); --void-tabs-trigger-border-width-selected: 6px; --void-tabs-radius: 10px">${row('t', { open: 'a' })}</div>`, { skin });
    const tab = (await drawn(page, 't')).tabs[0]!.box;
    const width = Math.floor(tab.width);
    const px = await picture(page, { x: tab.left, y: tab.top, width, height: 14 });
    const red = (y: number, x: number) => px[y]![x]![0]! - px[y]![x]![1]! > 120;
    const foot = (x: number) => px.map((_, y) => red(y, x)).lastIndexOf(true);
    // The last row of the bar is the same from side to side, also under the corners.
    const feet = Array.from({ length: width - 4 }, (_, i) => foot(i + 2));
    expect(new Set(feet)).toEqual(new Set([5]));
    // The corners clip it: its first row begins later than its last.
    expect(red(0, 1)).toBe(false);
    expect(red(0, Math.round(width / 2))).toBe(true);
  });

  for (const dir of ['ltr', 'rtl']) {
    test(`FirstTabStartsAtTheContentEdge: ${skin}, ${dir}`, async ({ page }) => {
      await show(page, row('open-first', { open: 'a' }) + row('closed-first'), { skin, dir });
      for (const id of ['open-first', 'closed-first']) {
        const m = await drawn(page, id);
        const side = dir === 'ltr' ? 'left' : 'right';
        expect(Math.abs(m.tabs[0]!.box[side] - m.content[side]), id).toBeLessThanOrEqual(0.5);
        expect(m.tabs[0]!.shape[side], `${id}: the shape starts there too`).toBe(0);
      }
    });
  }

  test(`RowHeightAndContentStayWhereTheyWere: ${skin}`, async ({ page }) => {
    const sizes = ['sm', 'md', 'lg'];
    // The control heights, which the row had before it was drawn this way.
    const heights = skin === 'slab' ? [26, 32, 40] : [28, 36, 44];
    await show(page, sizes.map((size) => row(size, { size }) + row(`${size}-badge`, { size, badge: ' <void-badge>12</void-badge>' })).join(''), { skin });
    for (const [i, size] of sizes.entries()) {
      for (const id of [size, `${size}-badge`]) {
        const m = await drawn(page, id);
        expect(m.list.height, id).toBeCloseTo(heights[i]!, 0);
        expect(m.content.top - m.host.top, `${id}: content`).toBeCloseTo(heights[i]!, 0);
        for (const tab of m.tabs) expect(tab.box.height, id).toBeCloseTo(heights[i]!, 0);
      }
    }
  });

  test(`OpenTabOpensIntoItsBackground: ${skin}`, async ({ page }) => {
    const label = '<span style="visibility: hidden">Two</span>';
    const place = (id: string) => row(id).replace('>Two<', `>${label}<`);
    await show(page, `${place('page')}<void-card><void-card-body>${place('card')}</void-card-body></void-card><void-sidebar style="height: auto">${place('side')}</void-sidebar>`, { skin });
    for (const id of ['page', 'card', 'side']) {
      const m = await drawn(page, id);
      const { box, background } = m.tabs[1]!;
      expect(background, id).toBe('rgba(0, 0, 0, 0)');
      // One column down the middle of the tab, from under its bar to the content: one colour, with no line across.
      const x = Math.round((box.left + box.right) / 2);
      const top = Math.round(box.top) + 8;
      const column = await picture(page, { x, y: top, width: 1, height: Math.round(box.bottom) + 4 - top });
      for (const [y, [pixel]] of column.entries()) expect(near(pixel!, column.at(-1)![0]!, 1), `${id}: ${y + 8}px down the tab, ${pixel}`).toBe(true);
    }
  });

  for (const scheme of ['light', 'dark']) {
    test(`ClosedTabsHaveAShape: ${skin}, ${scheme}`, async ({ page }) => {
      await show(page, row('t'), { skin, scheme });
      const before = await drawn(page, 't');
      const page_ = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      for (const i of [0, 2]) {
        const { fill, top } = before.tabs[i]!.shape;
        expect(fill, `tab ${i}`).not.toBe('rgba(0, 0, 0, 0)');
        expect(fill, `tab ${i}`).not.toBe(page_);
        // Lower than the open tab; Loft is one tray, as high as the tab.
        if (skin === 'loft') expect(top).toBe(0);
        else expect(top).toBeGreaterThanOrEqual(2);
      }
      await page.locator('#t void-tabs-trigger[value="c"]').hover();
      await expect.poll(async () => (await drawn(page, 't')).tabs[2]!.shape.fill, 'hover makes the fill stronger').not.toBe(before.tabs[2]!.shape.fill);
    });
  }

  test(`OpenTabIsMarkedInForcedColours: ${skin}`, async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'forced colours are emulated in Chromium');
    await page.emulateMedia({ forcedColors: 'active' });
    await show(page, row('t'), { skin });
    const highlight = await page.evaluate(() => {
      const probe = document.body.appendChild(document.createElement('i'));
      probe.style.cssText = 'forced-color-adjust: none; color: Highlight';
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    });
    const { tabs } = await drawn(page, 't');
    expect(tabs[1]!.shape.borderTop).toBeGreaterThanOrEqual(2);
    expect(tabs[1]!.shape.borderTopColor).toBe(highlight);
    expect(tabs[1]!.shape.clip).toBe('none');
    // The line runs on under the other tabs, in the colour of text.
    const line = await page.locator('#t void-tabs-trigger[value="a"]').evaluate((el) => {
      const { borderBottomWidth, borderBottomColor } = getComputedStyle(el);
      return { width: parseFloat(borderBottomWidth), hidden: borderBottomColor === getComputedStyle(document.body).backgroundColor };
    });
    expect(line.width).toBeGreaterThanOrEqual(1);
    expect(line.hidden).toBe(false);
    // The others keep an outline, in another colour.
    expect(tabs[0]!.shape.borderTop).toBeGreaterThanOrEqual(1);
    expect(tabs[0]!.shape.borderTopColor).not.toBe(highlight);
  });

  test(`contrast in every theme, dark and light: ${skin}`, async ({ page }) => {
    await show(page, `${row('page')}<void-card><void-card-body>${row('card')}</void-card-body></void-card><void-sidebar style="height: auto">${row('side')}</void-sidebar>`, { skin });
    for (const theme of themes) await page.addStyleTag({ path: join(DIST, `themes/${theme}.css`) });
    const found = await page.evaluate(
      ({ themes, skin }) => {
        const root = document.documentElement;
        const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
        const lum = (layers: string[]) => {
          ctx.clearRect(0, 0, 1, 1);
          for (const c of layers) {
            ctx.fillStyle = c;
            ctx.fillRect(0, 0, 1, 1);
          }
          const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
          return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
        };
        const ratio = (over: string, below: string[]) => {
          const [a, b] = [lum([...below, over]), lum(below)];
          return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        };
        const low: string[] = [];
        let checked = 0;
        for (const theme of themes)
          for (const scheme of ['dark', 'light']) {
            root.setAttribute('data-void-theme', theme);
            root.setAttribute('data-theme', scheme);
            for (const id of ['page', 'card', 'side']) {
              // Every fill behind the row, from the page inwards.
              const behind: string[] = [];
              for (let el: Element | null = document.getElementById(id); el; el = el.parentElement) behind.unshift(getComputedStyle(el).backgroundColor);
              const tabs = document.getElementById(id)!.querySelectorAll('void-tabs-trigger');
              const [closed, open] = [tabs[0]!, tabs[1]!];
              const [openStyle, outline] = [getComputedStyle(open), getComputedStyle(open, '::before')];
              const bar = /linear-gradient\((.+\)),/.exec(openStyle.backgroundImage)![1]!;
              const colour = CSS.supports('color', bar) ? bar : bar.slice(0, bar.indexOf(')') + 1);
              const fill = getComputedStyle(closed, '::before').backgroundColor;
              const check = (what: string, value: number, least: number) => {
                checked++;
                if (!(value >= least)) low.push(`${theme} ${scheme} ${id}: ${what} ${value.toFixed(2)}`);
              };
              check('bar', ratio(colour, behind), 3);
              check('bar against a closed tab', ratio(colour, [...behind, fill]), 3);
              if (skin !== 'loft') check('outline', ratio(outline.borderLeftColor, behind), 3);
              check('text of the open tab', ratio(openStyle.color, behind), 4.5);
              check('text of a closed tab', ratio(getComputedStyle(closed).color, [...behind, fill]), 4.5);
            }
          }
        return { low, checked };
      },
      { themes, skin },
    );
    expect(found.low).toEqual([]);
    expect(found.checked).toBe(themes.length * 2 * 3 * (skin === 'loft' ? 4 : 5));
  });
}

test('the public tokens an application may have set keep their meaning', async ({ page }) => {
  await show(page, `<div style="--void-tabs-rule: 3px solid rgb(1, 2, 3); --void-tabs-rule-between: 1px solid rgb(4, 5, 6); --void-tabs-trigger-border-width-selected: 0px; --void-tabs-trigger-surface-selected: rgb(7, 8, 9); --void-tabs-surface: rgb(9, 9, 9)">${row('t', { open: 'a' })}</div>`);
  const { tabs } = await drawn(page, 't');
  expect(tabs[0]!.shape).toMatchObject({ borderLeft: 3, borderTop: 3, borderTopColor: 'rgb(1, 2, 3)' });
  expect(tabs[0]!.shape.clip).toMatch(/^inset\(0px/);
  expect(tabs[0]!.background).toBe('rgb(7, 8, 9)');
  expect(tabs[2]!.shape.borderLeft).toBe(1);
  // The tray belongs to strip, enclosed and segmented.
  expect(tabs[2]!.shape.fill).not.toBe('rgb(9, 9, 9)');
});
