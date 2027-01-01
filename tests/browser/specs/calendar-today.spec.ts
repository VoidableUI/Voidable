// SPDX-License-Identifier: MIT
//
// The mark of today in a calendar, and of the current month and year: a short straight line under the number, clear
// of the rounded corners and of the focus ring. It shows in every state of the day, and nothing moves for it.
import { test, expect, load, settle, type Page } from '../helpers/test';
import { differ } from '../helpers/pixels';

const TODAY = '2026-11-18';

async function mount(page: Page, html: string) {
  await page.clock.setFixedTime(new Date(`${TODAY}T12:00:00`));
  await load(page, '/blank');
  await page.evaluate((html) => { document.getElementById('root')!.innerHTML = html; }, html);
  await settle(page);
}

/** The line against its day: its width and thickness, its distance from the middle and the bottom, and the room under the number. */
const measure = (page: Page, selector: string) =>
  page.locator(selector).evaluate((day) => {
    const line = getComputedStyle(day, '::after');
    const box = day.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(day);
    const text = range.getBoundingClientRect();
    return {
      content: line.content,
      shadow: getComputedStyle(day).boxShadow,
      width: parseFloat(line.width),
      height: parseFloat(line.borderBottomWidth),
      bottom: parseFloat(line.bottom),
      offCentre: Math.abs(parseFloat(line.left) + parseFloat(line.marginLeft) + parseFloat(line.width) / 2 - box.width / 2),
      numberOffCentre: Math.abs((text.top + text.bottom) / 2 - (box.top + box.bottom) / 2),
      sameColour: line.borderBottomColor === getComputedStyle(day).color,
      dayWidth: box.width,
      current: day.getAttribute('aria-current'),
    };
  });

const STATES = { plain: '', selected: `value="${TODAY}"`, 'not available': 'min="2026-11-19"' };

for (const size of ['sm', 'md', 'lg']) {
  for (const [state, attrs] of Object.entries(STATES)) {
    test(`today has a short line under its number: ${size}, ${state}`, async ({ page }) => {
      await mount(page, `<void-calendar size="${size}" ${attrs}></void-calendar>`);
      const mark = await measure(page, '.void-calendar-day.today');
      expect(mark.content).toBe('""');
      expect(mark.shadow).toBe('none');
      expect(mark.height).toBe(2);
      expect(mark.width).toBeGreaterThan(8);
      expect(mark.width, 'the line is short').toBeLessThan(mark.dayWidth / 2);
      expect(mark.offCentre).toBeLessThanOrEqual(0.5);
      expect(mark.numberOffCentre, 'the number stays in the middle').toBeLessThanOrEqual(1);
      expect(mark.bottom, 'the line is clear of the focus ring').toBeGreaterThan(2);
      expect(mark.sameColour).toBe(true);
      expect(mark.current).toBe('date');
    });
  }
}

test('the date picker marks today the same way', async ({ page }) => {
  await mount(page, '<void-calendar></void-calendar><void-date-picker aria-label="Date" open></void-date-picker>');
  await expect(page.locator('void-date-picker .void-calendar-day.today')).toBeVisible();
  expect(await measure(page, 'void-date-picker .void-calendar-day.today')).toEqual(await measure(page, '#root > void-calendar .void-calendar-day.today'));
});

test('the current month and year have the same line', async ({ page }) => {
  await mount(page, '<void-calendar></void-calendar>');
  for (const part of ['.void-calendar-month.current', '.void-calendar-year.current']) {
    await page.locator('.void-calendar-title').click();
    await settle(page);
    const mark = await measure(page, part);
    expect(mark).toMatchObject({ content: '""', shadow: 'none', height: 2, width: 12, sameColour: true });
    expect(mark.offCentre).toBeLessThanOrEqual(0.5);
  }
});

for (const forcedColors of ['none', 'active'] as const) {
  test(`the line is seen in every state of the day, forced colours ${forcedColors}`, async ({ page, browserName }) => {
    test.skip(forcedColors === 'active' && browserName !== 'chromium', 'forced-colors emulation is Chromium-only in Playwright');
    await page.emulateMedia({ forcedColors });
    for (const [state, attrs] of Object.entries({ ...STATES, hover: '', focus: '' })) {
      await mount(page, `<void-calendar ${attrs}></void-calendar>`);
      const day = page.locator('.void-calendar-day.today');
      if (state === 'hover') await day.hover();
      if (state === 'focus') { await page.keyboard.press('Tab'); await day.focus(); }
      const withLine = await day.screenshot({ animations: 'disabled' });
      await page.addStyleTag({ content: '.void-calendar-day.today::after { display: none !important; }' });
      const without = await day.screenshot({ animations: 'disabled' });
      // 12 by 2 pixels.
      expect(await differ(page, without.toString('base64'), withLine.toString('base64')), state).toBeGreaterThanOrEqual(20);
    }
  });
}
