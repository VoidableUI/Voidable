// SPDX-License-Identifier: MIT
//
// The check of the chosen option in the list of a combobox: on that row only, at its end after the second text, with
// its room kept free in every row, and never read as text. The time picker's is in time-picker.spec.ts.
import { test, expect, load, settle, type Page } from '../helpers/test';

const icon = '<void-option-start><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="6"/></svg></void-option-start>';
const option = (value: string, label: string, second = '') =>
  `<void-option value="${value}">${icon}${label}${second && `<void-option-description>${second}</void-option-description>`}</void-option>`;
const LONG = 'A long name of a place that does not fit on one line of a narrow list and goes on below it';

async function mount(page: Page, options: string, { value = 'b', width = '20rem' } = {}): Promise<void> {
  await page.evaluate(({ html, width }) => {
    const root = document.getElementById('root')!;
    root.style.inlineSize = width;
    root.innerHTML = html;
  }, { html: `<void-combobox id="c" aria-label="Clear after" value="${value}"><void-combobox-content>${options}</void-combobox-content></void-combobox>`, width });
  await settle(page);
  await page.locator('#c input').click();
  await expect(page.locator('#c void-combobox-content')).toHaveCSS('opacity', '1');
}

/** The values of the rows that show a check. */
const checked = (page: Page) => page.locator('#c void-option').evaluateAll((rows) => rows
  .filter((o) => { const s = getComputedStyle(o, '::after'); return s.content !== 'none' && s.visibility === 'visible' && s.maskImage.includes('svg'); })
  .map((o) => o.getAttribute('value')));

/** Per row, measured from its end: where the check begins, and where the nearest text ends. */
const ends = (page: Page) => page.locator('#c void-option').evaluateAll((rows) => rows.map((o) => {
  const box = o.getBoundingClientRect();
  const rtl = getComputedStyle(o).direction === 'rtl';
  const check = getComputedStyle(o, '::after');
  const range = document.createRange();
  range.selectNodeContents(o);
  const text = Math.min(...[...range.getClientRects()].filter((r) => r.width > 0).map((r) => (rtl ? r.left - box.left : box.right - r.right)));
  return { check: parseFloat(check.insetInlineEnd) + parseFloat(check.inlineSize), text };
}));

test.beforeEach(async ({ page }) => {
  await load(page, '/blank');
});

test('only the chosen option has the check, and it moves with the choice', async ({ page }) => {
  await mount(page, option('a', '30 minutes') + option('b', '24 hours') + option('c', 'One week'));
  expect(await checked(page)).toEqual(['b']);
  // The highlight is not the choice.
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowDown');
  expect(await checked(page)).toEqual(['b']);
  await page.locator('#c void-option[value="c"]').click();
  await page.locator('#c input').press('ArrowDown');
  await expect(page.locator('#c void-combobox-content')).toBeVisible();
  expect(await checked(page)).toEqual(['c']);
  await page.locator('#c').evaluate((el: any) => { el.value = ''; });
  await settle(page);
  expect(await checked(page)).toEqual([]);
});

for (const dir of ['ltr', 'rtl']) {
  test(`${dir}: the second texts end in one line, before the room of the check`, async ({ page }) => {
    await page.evaluate((d) => { document.documentElement.dir = d; }, dir);
    await mount(page, option('a', '30 minutes', 'Until 10:30') + option('b', '24 hours', 'Until tomorrow') + option('c', 'One week', 'Until Thursday'));
    const rows = await ends(page);
    for (const row of rows) {
      expect(row.text).toBeCloseTo(rows[0]!.text, 0);
      expect(row.text).toBeGreaterThanOrEqual(row.check + 8);
    }
  });

  test(`${dir}: a long label wraps before the check`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.evaluate((d) => { document.documentElement.dir = d; }, dir);
    await mount(page, option('a', 'Lisbon') + option('b', LONG) + option('c', LONG, 'Until Thursday'), { width: '16rem' });
    const heights = await page.locator('#c void-option').evaluateAll((rows) => rows.map((o) => o.getBoundingClientRect().height));
    expect(heights[1]).toBeGreaterThan(heights[0]! * 1.4);
    for (const row of await ends(page)) expect(row.text).toBeGreaterThanOrEqual(row.check + 8);
  });
}

test('a screen reader hears that the option is selected, and no check', async ({ page }) => {
  await mount(page, option('a', '30 minutes', 'Until 10:30') + option('b', '24 hours', 'Until tomorrow'));
  await expect(page.getByRole('listbox')).toMatchAriaSnapshot(`
    - listbox:
      - option /^30 minutes ?Until 10:30$/
      - option /^24 hours ?Until tomorrow$/ [selected]
  `);
});
