// SPDX-License-Identifier: MIT
//
// The targets of <void-color-picker>. With the touch interface every ready colour, the hue track, the text input and
// the button of the compact picker take taps in at least 44 by 44px, and no target takes the taps of another. Drawn as
// for a mouse on a touch screen, an area ends halfway to the next colour. With a mouse alone nothing differs.
import { test as base, expect, load, settle, type Page } from '../helpers/test';
import { coarse, hybrid } from '../helpers/pointers';

const SIZES = ['sm', 'md', 'lg'] as const;
type Size = (typeof SIZES)[number];
const COLOURS = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#8b5cf6', '#ec4899', '#000000', '#ffffff'];
const COLUMNS: Record<Size, number> = { sm: 3, md: 4, lg: 5 };
const picker = (size: Size, more = '') => `<void-color-picker aria-label="Colour" size="${size}" value="#3b82f6" swatches='${JSON.stringify(COLOURS)}' ${more}></void-color-picker>`;

async function start(page: Page, touch: string | null): Promise<void> {
  await load(page, '/blank');
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important }' });
  await page.evaluate((v) => { if (v) document.documentElement.setAttribute('data-void-touch', v); }, touch);
}

async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate(async (h) => {
    document.body.innerHTML = h;
    await (window as any).__settle(document.body);
  }, html);
  await settle(page);
}

type Target = { name: string; left: number; right: number; top: number; bottom: number; width: number; height: number; drawn: number[] };

/**
 * The area in which a tap reaches each target, found by asking the page what is at a point, outwards from the middle
 * of what is drawn. Because only one element answers for a point, areas that overlap show as one being cut short.
 */
const targets = (page: Page, selector = '.void-color-picker-swatch, .void-color-picker-hue, .void-color-picker-input'): Promise<Target[]> => page.evaluate((sel) => {
  return [...document.querySelectorAll(sel)].map((el) => {
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
    const mine = (px: number, py: number) => { const hit = document.elementFromPoint(px, py); return hit === el || el.contains(hit); };
    const reach = (dx: number, dy: number) => {
      let n = 0;
      while (n < 400 && mine(x + dx * (n + 0.25), y + dy * (n + 0.25))) n += 0.25;
      return n;
    };
    const [left, right, up, down] = [reach(-1, 0), reach(1, 0), reach(0, -1), reach(0, 1)];
    return {
      name: el.getAttribute('aria-label') ?? el.className,
      left: x - left + scrollX, right: x + right + scrollX, top: y - up + scrollY, bottom: y + down + scrollY,
      width: left + right, height: up + down,
      drawn: [r.width, r.height].map((n) => Math.round(n * 10) / 10),
    };
  });
}, selector);

/** The areas the styles ask for, before one covers another: the boxes of the ::after of each colour. */
const asked = (page: Page) => page.evaluate(() => [...document.querySelectorAll('.void-color-picker-swatch')].map((el) => {
  const r = el.getBoundingClientRect();
  const s = getComputedStyle(el, '::after');
  const [w, h] = [parseFloat(s.width), parseFloat(s.height)];
  const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
  return { left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2 };
}));

function expectApart(all: Array<Pick<Target, 'left' | 'right' | 'top' | 'bottom'>>, slack: number): void {
  for (const [i, a] of all.entries()) {
    for (const b of all.slice(i + 1)) {
      const over = Math.min(Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      expect(over, `${JSON.stringify(a)} and ${JSON.stringify(b)}`).toBeLessThanOrEqual(slack);
    }
  }
}

/** How many colours are in the first row. */
const perRow = (all: Target[]) => {
  const colours = all.filter((t) => t.name.startsWith('#'));
  return colours.filter((t) => Math.abs(t.top - colours[0].top) < 5).length;
};

for (const { name, run, set } of [
  { name: 'phone', run: coarse, set: null },
  { name: 'phone, on', run: coarse, set: 'on' },
  { name: 'touch laptop, on', run: hybrid, set: 'on' },
  { name: 'mouse only, on', run: base, set: 'on' },
] as const) {
  run(`every target is 44px and none overlaps another, ${name}`, async ({ page }) => {
    await start(page, set);
    for (const size of SIZES) {
      await mount(page, `<div style="padding: 20px; width: 280px; box-sizing: border-box">${picker(size)}</div>`);
      const found = await targets(page);
      expect(found).toHaveLength(COLOURS.length + 2);
      for (const t of found) {
        const at = `${size} ${JSON.stringify(t)}`;
        // Measured in steps of a quarter pixel from the middle, and Firefox answers in whole pixels; the exact size is below.
        expect(t.width, at).toBeGreaterThanOrEqual(43);
        expect(t.height, at).toBeGreaterThanOrEqual(43);
        if (t.name.startsWith('#')) expect(t.drawn, at).toEqual([32, 32]);
      }
      expectApart(found, 0.5);
      const areas = await asked(page);
      for (const a of areas) expect(Math.min(a.right - a.left, a.bottom - a.top), `${size} ${JSON.stringify(a)}`).toBeGreaterThanOrEqual(43.9);
      expectApart(areas, 0.05);
      expect(perRow(found), size).toBe(COLUMNS[size]);
    }
  });

  run(`the button and the input of the compact picker are 44px, ${name}`, async ({ page }) => {
    await start(page, set);
    for (const size of SIZES) {
      await mount(page, `<div style="padding: 20px">${picker(size, 'compact')}</div>`);
      const [input] = await targets(page, '.void-color-picker-compact-input');
      expect(input.width, size).toBeGreaterThanOrEqual(43);
      expect(input.height, size).toBeGreaterThanOrEqual(43);
      const button = await page.locator('.void-color-picker-compact-trigger').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { width: el.querySelector('input')!.getBoundingClientRect().left - r.left, height: r.height };
      });
      expect(button.width, size).toBeGreaterThanOrEqual(43.9);
      expect(button.height, size).toBeGreaterThanOrEqual(43.9);
    }
  });
}

for (const { name, run, set } of [
  { name: 'touch laptop', run: hybrid, set: null },
  { name: 'phone, off', run: coarse, set: 'off' },
] as const) {
  run(`drawn as for a mouse, an area ends halfway to the next colour, ${name}`, async ({ page }) => {
    await start(page, set);
    for (const size of SIZES) {
      await mount(page, `<div style="padding: 20px">${picker(size)}</div>`);
      const found = await targets(page);
      for (const t of found.filter((one) => one.name.startsWith('#'))) {
        expect(t.drawn, size).toEqual([24, 24]);
        expect(Math.abs(t.width - 32), JSON.stringify(t)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(t.height - 32), JSON.stringify(t)).toBeLessThanOrEqual(0.5);
      }
      expectApart(found, 0.5);
      expect(perRow(found), size).toBe(COLUMNS[size]);
    }
  });
}

base('with a mouse the colours keep their size, their gap and nothing around them', async ({ page }) => {
  await start(page, null);
  for (const [size, width, track] of [['sm', 96, 8], ['md', 128, 12], ['lg', 160, 16]] as const) {
    await mount(page, picker(size));
    const found = await page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const [a, b] = [...document.querySelectorAll('.void-color-picker-swatch')].map((el) => el.getBoundingClientRect());
      return { width: box('.void-color-picker').width, track: box('.void-color-picker-hue').height, colour: a.width, gap: b.left - a.right, after: getComputedStyle(document.querySelector('.void-color-picker-swatch')!, '::after').content };
    });
    expect(found).toEqual({ width, track, colour: 24, gap: 8, after: 'none' });
  }
});

coarse('a tap at the corner of an area picks that colour, also after the one beside it was tapped', async ({ page }) => {
  await start(page, null);
  await mount(page, `<div style="padding: 20px">${picker('md')}</div>`);
  const areas = await asked(page);
  for (const [i, a] of areas.entries()) {
    for (const [x, y] of [[a.left + 1, a.top + 1], [a.right - 1, a.bottom - 1]]) {
      await page.touchscreen.tap(x, y);
      await expect(page.locator('void-color-picker')).toHaveAttribute('value', COLOURS[i]);
    }
  }
});

base('the area of a colour does not grow with it under the pointer', async ({ page }) => {
  await start(page, 'on');
  await mount(page, `<div style="padding: 20px">${picker('md')}</div>`);
  const [, second, third] = await asked(page);
  await page.mouse.move((second.left + second.right) / 2, (second.top + second.bottom) / 2);
  await expect(page.locator('.void-color-picker-swatch').nth(1)).not.toHaveCSS('transform', 'none');
  const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.getAttribute('aria-label'), [third.left + 1, (third.top + third.bottom) / 2]);
  expect(hit).toBe(COLOURS[2]);
});

for (const [text, columns, inPopup] of [['14px', 4, 4], ['18px', 4, 4], ['20px', 4, 4], ['32px', 3, 2]] as const) {
  base(`fits a page 320px wide, base text size ${text}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await start(page, 'on');
    await page.evaluate((v) => { document.documentElement.style.fontSize = v; }, text);
    for (const more of ['', 'compact open']) {
      await mount(page, `<div style="padding: 16px">${picker('md', more)}</div>`);
      const found = await targets(page);
      expect(perRow(found), more).toBe(more ? inPopup : columns);
      for (const t of found) expect(Math.min(t.width, t.height), JSON.stringify(t)).toBeGreaterThanOrEqual(43);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), more).toBeLessThanOrEqual(320);
    }
  });
}
