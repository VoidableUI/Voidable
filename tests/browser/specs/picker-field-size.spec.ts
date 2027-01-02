// SPDX-License-Identifier: MIT
//
// The field of a date picker and of a time picker takes the height, the padding and the text of its size from the same
// steps as an input, so that the fields and the button of one row line up at every size. Both used to be as high as the
// medium size whatever `size` said.
import { test, expect, load, settle, type Page } from '../helpers/test';
import { coarse } from '../helpers/pointers';

const SIZES = ['sm', 'md', 'lg'] as const;
type Size = (typeof SIZES)[number];
const MOUSE = { sm: 28, md: 36, lg: 44 };

const row = (size: Size) => `<div id="row" style="display: flex; align-items: flex-start; gap: 8px">
  <void-input size="${size}" aria-label="Name" value="Ada"></void-input>
  <void-select size="${size}" aria-label="Region"><select><option>One</option></select></void-select>
  <void-date-picker size="${size}" aria-label="Day" value="2026-03-11"></void-date-picker>
  <void-time-picker size="${size}" aria-label="Time" value="08:45"></void-time-picker>
  <void-button size="${size}">Save</void-button>
</div>`;

async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate(async (h) => {
    document.body.innerHTML = h;
    await (window as any).__settle(document.body);
  }, html);
  await settle(page);
}

/** The top and the height of every control of the row, and of the field it draws. */
const boxes = (page: Page) => page.evaluate(() => [...document.querySelectorAll('#row > *')].flatMap((host) =>
  [host, host.querySelector('input, select')].filter((el) => el !== null).map((el) => {
    const { top, height } = el.getBoundingClientRect();
    return { what: `${host.localName} ${el.localName}`, top: Math.round(top * 10) / 10, height: Math.round(height * 10) / 10 };
  })));

async function expectRow(page: Page, height: number): Promise<void> {
  const all = await boxes(page);
  expect(all).toHaveLength(9);
  for (const box of all) expect(box, box.what).toEqual({ what: box.what, top: all[0].top, height });
}

for (const size of SIZES) {
  test(`${size}: an input, a select, both pickers and a button have one height`, async ({ page }) => {
    await load(page, '/blank');
    await mount(page, row(size));
    await expectRow(page, MOUSE[size]);
    await page.evaluate(() => document.documentElement.setAttribute('data-void-touch', 'on'));
    await settle(page);
    await expectRow(page, 44);
  });

  coarse(`${size}: all are 44px high on a phone`, async ({ page }) => {
    await load(page, '/blank');
    await mount(page, row(size));
    await expectRow(page, 44);
  });

  for (const dir of ['ltr', 'rtl'] as const) {
    test(`${size}, ${dir}: the text is that of an input, and the button is inside the field and beside the text`, async ({ page }) => {
      await load(page, '/blank');
      await page.evaluate((d) => { document.documentElement.dir = d; }, dir);
      await mount(page, row(size));
      for (const touch of ['off', 'on']) {
        await page.evaluate((t) => document.documentElement.setAttribute('data-void-touch', t), touch);
        await settle(page);
        const measured = await page.evaluate(() => {
          const look = (el: Element) => { const s = getComputedStyle(el); return { text: s.fontSize, padding: s.paddingInlineStart }; };
          return {
            input: look(document.querySelector('void-input input')!),
            pickers: [...document.querySelectorAll('void-date-picker, void-time-picker')].map((host) => {
              const field = host.querySelector('input')!;
              const f = field.getBoundingClientRect();
              const b = host.querySelector('.void-date-picker-icon, .void-time-picker-icon')!.getBoundingClientRect();
              const rtl = getComputedStyle(field).direction === 'rtl';
              return {
                look: look(field),
                // From the end edge of the field to the far and the near edge of the button.
                start: rtl ? b.right - f.left : f.right - b.left,
                end: rtl ? b.left - f.left : f.right - b.right,
                room: parseFloat(getComputedStyle(field).paddingInlineEnd) + parseFloat(getComputedStyle(field).borderInlineEndWidth),
                above: b.top - f.top,
                below: f.bottom - b.bottom,
              };
            }),
          };
        });
        expect(measured.pickers).toHaveLength(2);
        for (const p of measured.pickers) {
          expect(p.look).toEqual(measured.input);
          expect(p.end).toBeGreaterThanOrEqual(0);
          expect(p.start, 'the button ends before the text').toBeLessThanOrEqual(p.room + 0.1);
          expect(p.above).toBeGreaterThanOrEqual(0);
          expect(p.below).toBeGreaterThanOrEqual(0);
        }
      }
    });
  }
}
