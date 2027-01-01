// SPDX-License-Identifier: MIT
//
// The control of a void-row drops below its text only where the two really do
// not fit beside each other: the text asks for its own width, and for no more
// than --void-rows-label-width (10rem). Every kind of control, on a phone.
import { test, expect, load, settle, type Page } from '../helpers/test';

const CAPTION = 'How much room each row of the table takes, from tight rows that show the most at once to roomy rows that are easier to read.';

async function open(page: Page, width: number, dir: string, scale: number): Promise<void> {
  await page.setViewportSize({ width, height: 844 });
  await load(page, '/row-fit');
  await page.evaluate(([d, s]) => {
    document.documentElement.setAttribute('dir', d as string);
    document.documentElement.style.fontSize = `${(s as number) * 100}%`;
  }, [dir, scale] as const);
  await settle(page);
}

interface Row { id: string; beside: boolean; fits: boolean; slack: number; atEnd: boolean; overflow: number; fills: boolean }

/** Where each control is, and whether the text's own width (at most 10rem) and the control fit in the row. */
const rows = (page: Page, list: string): Promise<Row[]> =>
  page.evaluate((list) => [...document.querySelectorAll<HTMLElement>(`#${list} > void-row`)].map((row) => {
    const [text, control] = [...row.children] as HTMLElement[];
    const r = row.getBoundingClientRect();
    const t = text.getBoundingClientRect();
    const rtl = getComputedStyle(row).direction === 'rtl';
    const own = (el: HTMLElement) => {
      const copy = el.cloneNode(true) as HTMLElement;
      copy.removeAttribute('id');
      copy.style.cssText = 'position:absolute;width:max-content;min-width:0;max-width:none;white-space:nowrap';
      el.parentElement!.append(copy);
      const w = copy.getBoundingClientRect().width;
      copy.remove();
      return w;
    };
    const lines = [...(text.querySelector('void-row-text') ?? text).children] as HTMLElement[];
    const avatar = text.querySelector('void-avatar');
    const beforeText = avatar ? avatar.getBoundingClientRect().width + parseFloat(getComputedStyle(text).columnGap) : 0;
    const label = 10 * parseFloat(getComputedStyle(document.documentElement).fontSize);
    const need = lines.length ? Math.min(label, beforeText + Math.max(...lines.map(own))) : label;
    const c = control.getBoundingClientRect();
    // A control that wraps inside itself asks for the width of its unwrapped content.
    const wants = control.matches('span') ? own(control) : c.width;
    const slack = r.width - need - parseFloat(getComputedStyle(row).columnGap) - wants;
    return {
      id: row.id,
      beside: c.top < t.bottom - 0.5,
      fits: slack >= 0,
      slack,
      atEnd: Math.abs(rtl ? c.left - r.left : r.right - c.right) < 1,
      overflow: Math.max(r.left - c.left, c.right - r.right, r.left - t.left, t.right - r.right),
      fills: lines.every((l) => Math.abs(l.getBoundingClientRect().width - l.parentElement!.getBoundingClientRect().width) < 1),
    };
  }), list);

for (const width of [390, 320]) {
  for (const dir of ['ltr', 'rtl']) {
    for (const scale of [1, 2]) {
      test.describe(`${width}px ${dir} at ${scale * 100}% text`, () => {
        test.beforeEach(({ page }) => open(page, width, dir, scale));

        test('ShortLabelKeepsItsFieldBeside', async ({ page }) => {
          const all = await rows(page, 'short');
          expect(all).toHaveLength(11);
          for (const row of all) {
            // Within a pixel of the edge, rounding decides.
            if (Math.abs(row.slack) > 1) expect(row.beside, `${row.id}: beside its label (${row.slack.toFixed(1)}px to spare)`).toBe(row.fits);
            if (row.beside) expect(row.atEnd, `${row.id}: at the end of the row`).toBe(true);
            expect(row.fills, `${row.id}: the text fills its column`).toBe(true);
          }
          if (scale === 1) for (const id of ['offset', 'price', 'switch', 'select', 'badge', 'link']) expect(all.find((r) => r.id === id)!.beside, id).toBe(true);
        });

        test('LongCaptionNeverMovesTheControl', async ({ page }) => {
          const setCaption = async (caption: string) => {
            await page.evaluate((c) => document.querySelectorAll('.caption').forEach((el) => (el.textContent = c)), caption);
            await settle(page);
            return rows(page, 'long');
          };
          // A caption of just over 10rem and one of many lines ask for the same width.
          const some = await setCaption('A caption a little over the label width');
          const long = await setCaption(CAPTION);
          expect(long.map((r) => [r.id, r.beside])).toEqual(some.map((r) => [r.id, r.beside]));
          for (const row of long) if (Math.abs(row.slack) > 1) expect(row.beside, row.id).toBe(row.fits);
          if (scale === 1) for (const row of long) expect(row.beside || !row.fits, row.id).toBe(true);
          if (scale === 1) for (const id of ['long-switch', 'long-link', 'long-identity', 'bare']) expect(long.find((r) => r.id === id)!.beside, id).toBe(true);
        });

        test('nothing is wider than the screen', async ({ page }) => {
          await page.evaluate((c) => document.querySelectorAll('.caption').forEach((el) => (el.textContent = c)), CAPTION);
          await settle(page);
          for (const list of ['short', 'long']) for (const row of await rows(page, list)) expect(row.overflow, row.id).toBeLessThanOrEqual(0.5);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        });
      });
    }
  }
}

test('RowTextKeepsOwnWidths: a skeleton, an icon and a badge in the text are not stretched', async ({ page }) => {
  await open(page, 390, 'ltr', 1);
  const share = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#own-width :is(void-skeleton, svg, void-badge)')].map((el) => [el.localName, el.getBoundingClientRect().width, el.parentElement!.getBoundingClientRect().width] as const));
  expect(share.map(([name]) => name)).toEqual(['void-skeleton', 'void-skeleton', 'svg', 'void-badge']);
  expect(share[0]![1]).toBeCloseTo(share[0]![2] * 0.6, 0);
  expect(share[1]![1]).toBeCloseTo(share[1]![2] * 0.4, 0);
  expect(share[2]![1]).toBe(16);
  expect(share[3]![1]).toBeLessThan(share[3]![2] / 2);
});
