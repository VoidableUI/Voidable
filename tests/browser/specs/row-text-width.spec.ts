// SPDX-License-Identifier: MIT
//
// The second line of a void-list-item uses the free width of the row, up to the control at its end, wherever the
// void-row-text stands in it. A void-row keeps the reading width: its text is a description to read.
import { test, expect, load, settle, type Page } from '../helpers/test';

const ITEMS = ['direct', 'identity', 'checkbox', 'time'] as const;

async function open(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await load(page, '/row-text-width');
}

const measure = (page: Page, id: string) => page.evaluate((i) => {
  const row = document.getElementById(i)!;
  const text = row.querySelector('void-row-text')!;
  const caption = text.querySelector('[data-void-type="caption"]')!;
  const end = row.querySelector('[data-end]')!;
  const lines = (el: Element) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
  };
  return {
    lines: lines(caption),
    endLines: lines(end),
    cutOff: caption.scrollWidth > caption.clientWidth,
    width: text.getBoundingClientRect().width,
    gap: end.getBoundingClientRect().left - text.getBoundingClientRect().right,
    measure: 34 * parseFloat(getComputedStyle(document.documentElement).fontSize),
  };
}, id);

/** Where everything in the rows of the list is. */
const layout = (page: Page) => page.evaluate(() => [...document.querySelectorAll('#list, #list *')].map((el) => {
  const r = el.getBoundingClientRect();
  return [el.localName, r.x, r.y, r.width, r.height].join(' ');
}));

test.describe('RowTextUsesTheRow', () => {
  for (const id of ITEMS) {
    test(`at 1440px a long caption is on one line: ${id}`, async ({ page }) => {
      await open(page, 1440);
      const m = await measure(page, id);
      expect(m.width, 'the sample is longer than a reading width').toBeGreaterThan(m.measure);
      expect(m.lines).toBe(1);
      expect(m.endLines).toBe(1);
      expect(m.cutOff).toBe(false);
      expect(m.gap).toBeGreaterThan(0);
    });
  }

  for (const width of [1440, 800, 390]) {
    test(`at ${width}px a caption longer than the row ends before the control`, async ({ page }) => {
      await open(page, width);
      await page.evaluate(() => {
        for (const c of document.querySelectorAll('#list void-row-text [data-void-type="caption"]')) c.textContent = `${c.textContent} `.repeat(4);
      });
      await settle(page);
      for (const id of ITEMS) {
        const m = await measure(page, id);
        expect(m.gap, id).toBeGreaterThan(0);
        if (width === 1440) expect(m.endLines, `${id}: what is at the end stays on one line`).toBe(1);
      }
    });
  }

  test('at 390px the rows are as with a reading width', async ({ page }) => {
    await open(page, 390);
    const now = await layout(page);
    await page.addStyleTag({ content: '#list void-row-text { max-width: var(--void-measure) !important; }' });
    await settle(page);
    expect(await layout(page)).toEqual(now);
  });

  test('a void-row keeps the reading width', async ({ page }) => {
    await open(page, 1440);
    const m = await measure(page, 'row');
    expect(m.width).toBeLessThanOrEqual(m.measure + 0.5);
  });
});
