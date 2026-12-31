// SPDX-License-Identifier: MIT
//
// `format="long"`: the date picker writes its date in words, in the language and
// order of the locale, and still reads numbers, ISO and its own words.
import { test, expect, load, type Page } from '../helpers/test';

const LANGUAGES = [
  { locale: 'en-US', thisYear: 'Wed, March 11', nextYear: 'Thu, March 11, 2027', typed: '3/12/2026', then: 'Thu, March 12', numbers: 'MM/DD/YYYY' },
  { locale: 'de-DE', thisYear: 'Mi., 11. März', nextYear: 'Do., 11. März 2027', typed: '12.3.2026', then: 'Do., 12. März', numbers: 'DD.MM.YYYY' },
  { locale: 'ja-JP', thisYear: '3月11日(水)', nextYear: '2027年3月11日(木)', typed: '2026/3/12', then: '3月12日(木)', numbers: 'YYYY/MM/DD' },
];

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 2, 5, 12));
  await load(page, '/blank');
});

async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate(async (h) => {
    const d = document.createElement('div');
    d.id = 'case';
    d.innerHTML = h;
    document.body.append(d);
    (window as any).changes = [];
    d.addEventListener('void-change', (e: any) => (window as any).changes.push(e.detail.value));
    await (window as any).__settle(d);
  }, html);
}

const picker = (attributes: string) => `<void-date-picker id="dp" aria-label="Start" format="long" ${attributes}></void-date-picker>`;
const field = (page: Page) => page.getByRole('combobox', { name: 'Start' });
const changes = (page: Page) => page.evaluate(() => (window as any).changes as string[]);

for (const { locale, thisYear, nextYear, typed, then, numbers } of LANGUAGES) {
  test.describe(locale, () => {
    test('writes this year without the year and another with it', async ({ page }) => {
      await mount(page, picker(`locale="${locale}" value="2026-03-11"`));
      await expect(field(page)).toHaveValue(thisYear);
      await page.locator('#dp').evaluate((el) => el.setAttribute('value', '2027-03-11'));
      await expect(field(page)).toHaveValue(nextYear);
      await expect(page.locator('#dp')).toHaveAttribute('value', '2027-03-11');
    });

    test('reads numbers in the order of the locale, and ISO', async ({ page }) => {
      await mount(page, picker(`locale="${locale}" value="2026-03-11"`));
      await field(page).fill(typed);
      await expect(field(page)).toHaveValue(typed);
      await page.keyboard.press('Tab');
      await expect(field(page)).toHaveValue(then);
      await field(page).fill('2027-03-11');
      await field(page).press('Enter');
      await expect(field(page)).toHaveValue(nextYear);
      expect(await changes(page)).toEqual(['2026-03-12', '2027-03-11']);
    });

    test('leaving the field, or writing its own words again, changes nothing', async ({ page }) => {
      await mount(page, picker(`locale="${locale}" value="2026-03-11"`));
      await field(page).focus();
      await page.keyboard.press('Tab');
      await field(page).fill('');
      await field(page).fill(thisYear);
      await page.keyboard.press('Tab');
      await expect(field(page)).toHaveValue(thisYear);
      await expect(field(page)).not.toHaveAttribute('aria-invalid', /.*/);
      expect(await changes(page)).toEqual([]);
    });

    test('a refused text stays, and the message names the numbers it reads', async ({ page }) => {
      await mount(page, picker(`locale="${locale}"`));
      await field(page).fill('soon');
      await page.keyboard.press('Tab');
      await expect(field(page)).toHaveValue('soon');
      await expect(field(page)).toHaveAccessibleDescription(`Enter a date as ${numbers} or YYYY-MM-DD.`);
      expect(await changes(page)).toEqual([]);
    });

    test('min and max are explained in words', async ({ page }) => {
      await mount(page, picker(`locale="${locale}" min="2026-03-11" max="2027-03-11"`));
      await field(page).fill('2026-03-10');
      await page.keyboard.press('Tab');
      await expect(field(page)).toHaveAccessibleDescription(`Choose ${thisYear} or a later date.`);
      await field(page).fill('2027-03-12');
      await page.keyboard.press('Tab');
      await expect(field(page)).toHaveAccessibleDescription(`Choose ${nextYear} or an earlier date.`);
      expect(await changes(page)).toEqual([]);
    });
  });
}

test('follows the closest lang, also when it changes', async ({ page }) => {
  await mount(page, `<div id="part" lang="de">${picker('value="2026-03-11"')}</div>`);
  await expect(field(page)).toHaveValue('Mi., 11. März');
  await page.locator('#part').evaluate((el) => el.setAttribute('lang', 'ja'));
  await expect(field(page)).toHaveValue('3月11日(水)');
});

test('text being edited is not rewritten, and words written before it still count', async ({ page }) => {
  await mount(page, picker('value="2026-03-11"'));
  await field(page).focus();
  await page.keyboard.press('End');
  await page.keyboard.type('x');
  await page.keyboard.press('Backspace');
  await page.locator('#dp').evaluate((el) => el.setAttribute('locale', 'de-DE'));
  await page.locator('#dp').evaluate((el) => el.setAttribute('color', 'warning'));
  await expect(page.locator('#dp')).toHaveJSProperty('locale', 'de-DE');
  await expect(field(page)).toHaveValue('Wed, March 11');
  await page.keyboard.press('Tab');
  await expect(field(page)).toHaveValue('Mi., 11. März');
  expect(await changes(page)).toEqual([]);
});

test('the days before min cannot be chosen; a chosen day is written in words', async ({ page }) => {
  await mount(page, picker('value="2026-03-11" min="2026-03-10"'));
  await page.locator('#dp .void-date-picker-icon').click();
  const day = (name: string) => page.locator('#dp').getByRole('button', { name });
  await expect(day('Monday, March 9, 2026')).toBeDisabled();
  await expect(day('Tuesday, March 10, 2026')).toBeEnabled();
  await day('Monday, March 9, 2026').click({ force: true });
  await expect(field(page)).toHaveValue('Wed, March 11');
  // The keyboard stops at min as well.
  await day('Wednesday, March 11, 2026').press('ArrowUp');
  await expect(day('Tuesday, March 10, 2026')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(field(page)).toHaveValue('Tue, March 10');
  expect(await changes(page)).toEqual(['2026-03-10']);
});

test('text that does not fit ends in an ellipsis and stays whole for a screen reader', async ({ page }) => {
  await mount(page, `<div style="width: 9rem">${picker('value="2027-09-30" style="width: 100%"')}</div>`);
  const input = field(page);
  await expect(input).toHaveCSS('text-overflow', 'ellipsis');
  expect(await input.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await expect(input).toHaveValue('Thu, September 30, 2027');
  // The default format is drawn as before.
  await page.locator('#dp').evaluate((el) => el.removeAttribute('format'));
  await expect(input).toHaveCSS('text-overflow', 'clip');
  await expect(input).toHaveValue('09/30/2027');
});

test('the form submits the ISO date', async ({ page }) => {
  await mount(page, `<form id="f">${picker('name="when" value="2026-03-11"')}</form>`);
  expect(await page.evaluate(() => new FormData(document.getElementById('f') as HTMLFormElement).get('when'))).toBe('2026-03-11');
});
