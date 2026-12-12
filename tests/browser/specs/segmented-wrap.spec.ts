// SPDX-License-Identifier: MIT
//
// A segmented control whose segments do not fit wraps them onto more rows
// instead of clipping (#156), and a state sentence longer than its line wraps
// with the dot level with the first line.
import { test, expect, load, settle } from '../helpers/test';

test.beforeEach(async ({ page }) => load(page, '/segmented-wrap'));

for (const width of [720, 360]) {
  test.describe(`at ${width}px`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await settle(page);
    });

    test('no segment is clipped and the page does not scroll sideways', async ({ page }) => {
      const m = await page.evaluate(() => {
        const host = document.getElementById('seg')!;
        const h = host.getBoundingClientRect();
        const items = [...host.querySelectorAll('void-segmented-control-item')].map((i) => {
          const r = i.getBoundingClientRect();
          return { l: r.left, r: r.right, t: r.top, b: r.bottom, clipped: i.scrollWidth > i.clientWidth + 1 };
        });
        return { h: { l: h.left, r: h.right, t: h.top, b: h.bottom }, items, host: host.scrollWidth - host.clientWidth, doc: document.documentElement.scrollWidth - innerWidth };
      });
      expect(m.host).toBeLessThanOrEqual(0);
      expect(m.doc).toBeLessThanOrEqual(0);
      for (const i of m.items) {
        expect(i.l).toBeGreaterThanOrEqual(m.h.l - 0.5);
        expect(i.r).toBeLessThanOrEqual(m.h.r + 0.5);
        expect(i.t).toBeGreaterThanOrEqual(m.h.t - 0.5);
        expect(i.b).toBeLessThanOrEqual(m.h.b + 0.5);
        expect(i.clipped).toBe(false);
      }
      if (width === 360) expect(new Set(m.items.map((i) => Math.round(i.t))).size).toBeGreaterThan(1);
    });

    test('arrow keys move the selection and its indicator across rows', async ({ page }) => {
      const seg = page.locator('#seg');
      await seg.locator('[value="a"]').focus();
      await page.keyboard.press('ArrowRight');
      await expect(seg.locator('[value="b"]')).toHaveAttribute('aria-checked', 'true');
      await expect(seg.locator('[aria-checked="true"]')).toHaveCount(1);
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('ArrowLeft');
      await expect(seg.locator('[value="f"]')).toHaveAttribute('aria-checked', 'true');
      await expect(seg.locator('[value="f"]')).toBeFocused();
      const bg = await seg.locator('[aria-checked="true"]').evaluate((e) => getComputedStyle(e).backgroundColor);
      const other = await seg.locator('[value="a"]').evaluate((e) => getComputedStyle(e).backgroundColor);
      expect(bg).not.toBe(other);
      await expect(seg.locator('[value="f"]')).toBeInViewport({ ratio: 1 });
    });

    test('a label longer than a row wraps inside its segment', async ({ page }) => {
      const m = await page.evaluate(() => {
        const host = document.getElementById('one')!;
        const item = host.querySelector('void-segmented-control-item')!;
        return { hw: host.scrollWidth - host.clientWidth, iw: item.scrollWidth - item.clientWidth, ih: item.getBoundingClientRect().height };
      });
      expect(m.hw).toBeLessThanOrEqual(0);
      expect(m.iw).toBeLessThanOrEqual(0);
      expect(m.ih).toBeGreaterThan(40);
    });

    test('a long state wraps and keeps its dot level with the first line', async ({ page }) => {
      const m = await page.evaluate(() => {
        const el = document.getElementById('state')!;
        const r = el.getBoundingClientRect();
        const dot = getComputedStyle(el, '::before');
        const lh = parseFloat(getComputedStyle(el).lineHeight);
        return { w: r.width, doc: document.documentElement.clientWidth, h: r.height, lh, mt: parseFloat(dot.marginTop), dh: parseFloat(dot.height) };
      });
      expect(m.w).toBeLessThanOrEqual(m.doc);
      expect(m.h).toBeGreaterThan(m.lh * 1.5);
      expect(m.mt + m.dh / 2).toBeCloseTo(m.lh / 2, 0);
    });
  });
}

test('a short state stays on one line', async ({ page }) => {
  const m = await page.evaluate(() => {
    const el = document.getElementById('plain')!;
    return { h: el.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(el).lineHeight) };
  });
  expect(m.h).toBeCloseTo(m.lh, 0);
});

test('a short control stays on one row', async ({ page }) => {
  const rows = await page.evaluate(() => new Set([...document.querySelectorAll('#short void-segmented-control-item')].map((i) => Math.round(i.getBoundingClientRect().top))).size);
  expect(rows).toBe(1);
});
