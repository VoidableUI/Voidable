// SPDX-License-Identifier: MIT
//
// The rows of a void-description-list on a phone: a long label or a long value
// wraps inside the row, a short one beside it stays on one line, and nothing,
// one unbroken word included, makes the page scroll sideways.
import { test, expect, load, settle, type Page } from '../helpers/test';

interface Side { lines: number; left: number; right: number }
interface Row { label: Side; value: Side; gap: number }

/** The text of each side of a pair, measured from the start edge of the list (so right to left reads the same). */
async function measure(page: Page, id: string): Promise<Row & { width: number }> {
  return page.evaluate((rowId) => {
    const row = document.getElementById(rowId)!;
    const list = document.getElementById('list')!.getBoundingClientRect();
    const rtl = getComputedStyle(row).direction === 'rtl';
    // The boxes of the text alone: an element in the value has a box of its own, at another height.
    const lines = (el: Element) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const rects: DOMRect[] = [];
      while (walker.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(walker.currentNode);
        rects.push(...range.getClientRects());
      }
      return rects;
    };
    const side = (el: Element) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const rects = [...range.getClientRects()];
      const left = Math.min(...rects.map((r) => r.left));
      const right = Math.max(...rects.map((r) => r.right));
      return {
        lines: new Set(lines(el).map((r) => Math.round(r.top))).size,
        left: rtl ? list.right - right : left - list.left,
        right: rtl ? list.right - left : right - list.left,
      };
    };
    return {
      label: side(row.querySelector('dt')!),
      value: side(row.querySelector('dd:last-child')!),
      gap: parseFloat(getComputedStyle(row).columnGap),
      width: list.width,
    };
  }, id);
}

for (const width of [390, 320]) {
  for (const dir of ['ltr', 'rtl']) {
    test.describe(`${width} px, ${dir}`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await load(page, '/description-list-wrap');
        await page.evaluate((d) => document.documentElement.setAttribute('dir', d), dir);
        await settle(page);
      });

      test('the page does not scroll sideways and every pair stays inside the list', async ({ page }) => {
        const root = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
        expect(root[0]).toBeLessThanOrEqual(root[1]!);
        for (const id of ['fits', 'long-label', 'nowrap-value', 'state-value', 'long-value', 'both', 'word-label', 'word-value', 'word-both', 'two-values']) {
          const row = await measure(page, id);
          expect(row.label.left, id).toBeGreaterThanOrEqual(-0.5);
          expect(row.value.left - row.label.right, id).toBeGreaterThanOrEqual(row.gap - 0.5);
          expect(row.value.right, id).toBeLessThanOrEqual(row.width + 0.5);
        }
      });

      // The value has an ordinary space, then cannot break, then is not text.
      for (const id of ['long-label', 'nowrap-value', 'state-value', 'word-label']) {
        test(`${id}: the label wraps and the value keeps one line at the end of the row`, async ({ page }) => {
          const { label, value, width: list } = await measure(page, id);
          expect(label.lines).toBeGreaterThan(1);
          expect(value.lines).toBe(1);
          expect(Math.abs(value.right - list)).toBeLessThanOrEqual(1);
        });
      }

      for (const id of ['long-value', 'word-value']) {
        test(`${id}: the value wraps and the label keeps one line`, async ({ page }) => {
          const { label, value } = await measure(page, id);
          expect(label.lines).toBe(1);
          expect(value.lines).toBeGreaterThan(1);
        });
      }

      for (const id of ['both', 'word-both']) {
        test(`${id}: both sides wrap`, async ({ page }) => {
          const { label, value } = await measure(page, id);
          expect(label.lines).toBeGreaterThan(1);
          expect(value.lines).toBeGreaterThan(1);
        });
      }

      test('a pair that fits, and one with two values, stay on one line', async ({ page }) => {
        for (const id of ['fits', 'two-values']) {
          const { label, value, width: list } = await measure(page, id);
          expect(label.lines, id).toBe(1);
          expect(value.lines, id).toBe(1);
          expect(Math.abs(value.right - list), id).toBeLessThanOrEqual(1);
        }
        const tops = await page.locator('#two-values > *').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().bottom));
        expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(10);
      });
    });
  }
}
