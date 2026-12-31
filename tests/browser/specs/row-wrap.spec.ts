// SPDX-License-Identifier: MIT
//
// void-row wraps predictably: the text column asks for the width of its text
// and never for more than --void-rows-label-width, so a longer caption wraps
// inside the column instead of pushing the control onto a second line; where
// that width and the control do not fit, the control wraps. In every skin,
// both schemes and right to left. Every kind of control: row-fit.spec.ts.
import { test, expect, load, settle, type Page } from '../helpers/test';

const SKINS = ['none', 'loft', 'slab'] as const;
const SCHEMES = ['dark', 'light'] as const;
const DIRS = ['ltr', 'rtl'] as const;
const SHORT = 'Rows.';
const LONG = 'How much room each row of the table takes, from tight rows that show the most at once to roomy rows that are easier to read and to touch on a small screen.';

async function open(page: Page, skin: string, scheme: string, dir: string): Promise<void> {
  await page.setViewportSize({ width: 1100, height: 900 });
  await load(page, `/row-wrap?theme=${scheme}`);
  await page.evaluate(([s, d]) => {
    if (s !== 'none') document.documentElement.setAttribute('data-void-skin', s);
    document.documentElement.setAttribute('dir', d);
  }, [skin, dir]);
  await settle(page);
}

interface Layout { wrapped: boolean; controlTop: number; controlInline: number; textLines: number; overflow: number }

/** Sets the caption of a row and measures where its control ends up. */
async function measure(page: Page, suffix: '' | '-wrap', caption: string): Promise<Layout> {
  await page.evaluate(([s, c]) => { document.getElementById(`caption${s}`)!.textContent = c; }, [suffix, caption]);
  await settle(page);
  return page.evaluate((s) => {
    const row = document.getElementById(`row${s}`)!.getBoundingClientRect();
    const text = document.getElementById(`text${s}`)!.getBoundingClientRect();
    const control = document.getElementById(`control${s}`)!.getBoundingClientRect();
    const cap = document.getElementById(`caption${s}`)!;
    const rtl = getComputedStyle(cap).direction === 'rtl';
    return {
      wrapped: control.top >= text.bottom - 0.5,
      controlTop: Math.round(control.top - row.top),
      controlInline: Math.round(rtl ? row.right - control.right : control.left - row.left),
      textLines: Math.round(cap.getBoundingClientRect().height / parseFloat(getComputedStyle(cap).lineHeight)),
      overflow: Math.max(row.left - control.left, control.right - row.right),
    };
  }, suffix);
}

for (const skin of SKINS) {
  for (const scheme of SCHEMES) {
    for (const dir of DIRS) {
      test.describe(`${skin} ${scheme} ${dir}`, () => {
        test.beforeEach(async ({ page }) => open(page, skin, scheme, dir));

        for (const suffix of ['', '-wrap'] as const) {
          test(`a long caption wraps in its column and leaves the control in place${suffix ? ' (row with flex-wrap)' : ''}`, async ({ page }) => {
            const short = await measure(page, suffix, SHORT);
            const long = await measure(page, suffix, LONG);
            expect(short.wrapped).toBe(false);
            expect(long.wrapped).toBe(false);
            expect(long.textLines).toBeGreaterThan(1);
            expect(long.controlInline).toBe(short.controlInline);
            expect(long.overflow).toBeLessThanOrEqual(0.5);
          });
        }

        test('where not even a short label fits beside it, the control wraps', async ({ page }) => {
          await page.evaluate(() => { document.getElementById('box')!.style.width = '260px'; });
          for (const caption of [SHORT, LONG]) {
            const m = await measure(page, '', caption);
            expect(m.wrapped, caption).toBe(true);
            expect(m.overflow, caption).toBeLessThanOrEqual(0.5);
          }
        });

        test('--void-rows-label-width moves the threshold of a long text, and a short one stays beside its control', async ({ page }) => {
          expect((await measure(page, '', LONG)).wrapped).toBe(false);
          await page.evaluate(() => { document.getElementById('row')!.style.setProperty('--void-rows-label-width', '20rem'); });
          expect((await measure(page, '', LONG)).wrapped).toBe(true);
          expect((await measure(page, '', SHORT)).wrapped).toBe(false);
        });

        test('a control wider than a narrow row stays inside it', async ({ page }) => {
          const m = await page.evaluate(() => {
            const row = document.getElementById('row-tiny')!.getBoundingClientRect();
            const c = document.getElementById('control-tiny')!.getBoundingClientRect();
            return { left: row.left - c.left, right: c.right - row.right, doc: document.documentElement.scrollWidth - innerWidth };
          });
          expect(m.left).toBeLessThanOrEqual(0.5);
          expect(m.right).toBeLessThanOrEqual(0.5);
          expect(m.doc).toBeLessThanOrEqual(0);
        });
      });
    }
  }
}

test('void-row-text in a table cell keeps its own layout', async ({ page }) => {
  await open(page, 'none', 'dark', 'ltr');
  const m = await page.evaluate(() => {
    const s = getComputedStyle(document.getElementById('cell-text')!);
    return { basis: s.flexBasis, grow: s.flexGrow, gap: s.rowGap };
  });
  expect(m).toEqual({ basis: 'auto', grow: '0', gap: '0px' });
});
