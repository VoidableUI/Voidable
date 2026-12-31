// SPDX-License-Identifier: MIT
//
// CompactNumberField: at the end of a row and in a toolbar a number field with min and max is as wide as its longest
// allowed number; in a form it is as wide as the other fields.
import { test, expect, load, settle, type Page } from '../helpers/test';

const width = (page: Page, id: string) => page.locator(`#${id}`).evaluate((el) => el.getBoundingClientRect().width);

/** The longest allowed value of each field, as its min or max writes it. */
const LONGEST = { digits: 999, unit: -50, decimal: -99.75, price: 8888.88, right: 300, toolbar: 500 };

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test.describe(`CompactNumberField at ${viewport.width}px`, () => {
    test.use({ viewport });
    for (const scale of [1, 2]) {
      test(`the longest value is fully visible at ${scale * 100}% text`, async ({ page }) => {
        await load(page, '/number-compact');
        await page.evaluate((scale) => (document.documentElement.style.fontSize = `${scale * 100}%`), scale);
        for (const [id, value] of Object.entries(LONGEST)) {
          await page.locator(`#${id}`).evaluate((el, value) => ((el as HTMLElement & { value: number }).value = value), value);
          await settle(page);
          const m = await page.locator(`#${id}`).evaluate((el) => {
            const input = el.querySelector('input')!;
            const cs = getComputedStyle(input);
            // The text's own width: a scrollWidth is rounded and leaves out what the padding hides.
            const text = document.createElement('span');
            text.textContent = input.value;
            text.style.cssText = `position:absolute;white-space:pre;font:${cs.font};font-variant-numeric:${cs.fontVariantNumeric};letter-spacing:${cs.letterSpacing}`;
            document.body.append(text);
            const need = text.getBoundingClientRect().width;
            text.remove();
            const room = input.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
            return { need, room, host: el.getBoundingClientRect().width, parent: el.parentElement!.getBoundingClientRect().width };
          });
          expect(m.host, `${id} fits its row`).toBeLessThanOrEqual(m.parent);
          // A prefix, a unit and seven characters beside two buttons are wider than a phone at 200% text: the field
          // then takes the whole row, as it always did, and the text scrolls in it.
          if (id === 'price' && scale === 2 && viewport.width === 390) {
            expect(m.host, `${id} takes the whole row`).toBeCloseTo(m.parent, 0);
            continue;
          }
          expect(m.room, `${id}: room for ${value}`).toBeGreaterThanOrEqual(m.need);
          expect(m.room, `${id}: no wider than its number needs`).toBeLessThan(m.need * 1.6 + 8);
        }
      });
    }

    test('in a form it is as wide as the other fields, and alone it keeps its width', async ({ page }) => {
      await load(page, '/number-compact');
      expect(await width(page, 'field')).toBeCloseTo(await width(page, 'text'), 0);
      expect(await width(page, 'alone')).toBeCloseTo(await width(page, 'alone-open'), 0);
    });

    test('without both bounds it keeps the width it had', async ({ page }) => {
      await load(page, '/number-compact');
      expect(await width(page, 'open')).toBeCloseTo(await width(page, 'alone-open'), 0);
    });

    test('the buttons keep their size', async ({ page }) => {
      await load(page, '/number-compact');
      const size = (id: string) => page.locator(`#${id} .void-number-input-btn-inc`).evaluate((el) => { const r = el.getBoundingClientRect(); return [r.width, r.height]; });
      const [a, b] = [await size('digits'), await size('field')];
      expect(a[0]).toBeCloseTo(b[0], 0);
      expect(a[1]).toBeCloseTo(b[1], 0);
    });
  });
}
