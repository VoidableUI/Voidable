// SPDX-License-Identifier: MIT
//
// Real-browser checks for <void-switch> inline labels and [block] full-width row layout:
// full-width host + end-pinned track, grouped start-edge icon+text, RTL, unshrunk wrapping track,
// and coarse-pointer host min-block-size without overflowing ::after hit targets.
import { test as base, expect, load, settle, type Page } from '../helpers/test';

async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate((markup) => {
    const main = document.querySelector('main') ?? document.body;
    main.innerHTML = markup;
  }, html);
  await settle(page);
}

const coarse = base.extend({
  context: async ({ browser, browserName, playwright, baseURL }, use) => {
    const options = {
      baseURL,
      hasTouch: true,
      viewport: { width: 1000, height: 800 },
      ...(browserName === 'firefox' ? {} : { isMobile: true }),
    };
    if (browserName === 'firefox') {
      const own = await playwright.firefox.launch({
        firefoxUserPrefs: { 'ui.primaryPointerCapabilities': 1, 'ui.allPointerCapabilities': 1 },
      });
      const context = await own.newContext(options);
      await use(context);
      await context.close();
      await own.close();
      return;
    }
    const context = await browser.newContext(options);
    await use(context);
    await context.close();
  },
});

base.beforeEach(async ({ page }) => load(page, '/blank'));

base('void-switch[block] fills container width, pins track to end, and toggles on label click', async ({ page }) => {
  await mount(page, `
    <div id="wrap" style="width: 320px;">
      <void-switch id="sw" block name="alerts">Email alerts</void-switch>
    </div>
  `);

  const wrapBox = await page.locator('#wrap').boundingBox();
  const sw = page.locator('#sw');
  const swBox = await sw.boundingBox();
  const trackBox = await page.locator('#sw .void-switch-track').boundingBox();
  expect(wrapBox && swBox && trackBox).toBeTruthy();
  expect(Math.abs(swBox!.width - wrapBox!.width)).toBeLessThanOrEqual(1);
  expect(Math.abs((swBox!.x + swBox!.width) - (trackBox!.x + trackBox!.width))).toBeLessThanOrEqual(2);

  await page.evaluate(() => {
    const w = window as unknown as { __changes: Array<{ value: string; checked: boolean }> };
    w.__changes = [];
    document.getElementById('sw')?.addEventListener('void-change', (e) => {
      w.__changes.push((e as CustomEvent).detail);
    });
  });

  // Click near the start edge (the label text), not only the track.
  await page.mouse.click(swBox!.x + 12, swBox!.y + swBox!.height / 2);
  await settle(page);

  await expect(sw).toHaveAttribute('checked', '');
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  const changes = await page.evaluate(() => (window as unknown as { __changes: Array<{ value: string; checked: boolean }> }).__changes);
  expect(changes).toEqual([{ value: 'on', checked: true }]);
});

base('void-switch[block] keeps icon and text grouped on the start edge', async ({ page }) => {
  await mount(page, `
    <div style="width: 320px;">
      <void-switch id="sw" block>
        <svg id="icon" aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"></svg>
        <span id="label">Dark mode</span>
      </void-switch>
    </div>
  `);

  const swBox = await page.locator('#sw').boundingBox();
  const iconBox = await page.locator('#icon').boundingBox();
  const labelBox = await page.locator('#label').boundingBox();
  const trackBox = await page.locator('#sw .void-switch-track').boundingBox();
  expect(swBox && iconBox && labelBox && trackBox).toBeTruthy();

  const iconToLabelGap = labelBox!.x - (iconBox!.x + iconBox!.width);
  const labelToTrackGap = trackBox!.x - (labelBox!.x + labelBox!.width);
  expect(iconToLabelGap).toBeGreaterThanOrEqual(0);
  expect(iconToLabelGap).toBeLessThanOrEqual(16);
  expect(labelToTrackGap).toBeGreaterThan(80);
});

base('void-switch[block] pins track to the left (inline-end) in RTL', async ({ page }) => {
  await mount(page, `
    <div dir="rtl" style="width: 320px;">
      <void-switch id="sw" block><span id="label">التنبيهات</span></void-switch>
    </div>
  `);

  const swBox = await page.locator('#sw').boundingBox();
  const labelBox = await page.locator('#label').boundingBox();
  const trackBox = await page.locator('#sw .void-switch-track').boundingBox();
  expect(swBox && labelBox && trackBox).toBeTruthy();

  expect(Math.abs(trackBox!.x - swBox!.x)).toBeLessThanOrEqual(2);
  expect(labelBox!.x).toBeGreaterThan(trackBox!.x + trackBox!.width);
});

base('void-switch[block] wraps long label text without shrinking the track', async ({ page }) => {
  await mount(page, `
    <div style="width: 200px;">
      <void-switch id="sw" block>Notify me whenever a scheduled deployment fails twice in a row</void-switch>
    </div>
  `);

  const swBox = await page.locator('#sw').boundingBox();
  const trackBox = await page.locator('#sw .void-switch-track').boundingBox();
  expect(swBox && trackBox).toBeTruthy();
  expect(trackBox!.width).toBeGreaterThanOrEqual(34);
  expect(swBox!.height).toBeGreaterThan(trackBox!.height);
});

base('void-switch[block] honours --void-hit-target on host height', async ({ page }) => {
  await mount(page, `
    <div style="width: 280px; --void-hit-target: 44px;">
      <void-switch id="sw" block>Alerts</void-switch>
    </div>
  `);

  const swBox = await page.locator('#sw').boundingBox();
  expect(swBox).toBeTruthy();
  expect(swBox!.height).toBeGreaterThanOrEqual(44);
});

coarse('coarse pointer uses host min-block-size without ::after overflow on stacked [block] rows', async ({ page }) => {
  await load(page, '/blank');
  const isCoarse = await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches);
  expect(isCoarse).toBe(true);

  await mount(page, `
    <div style="display: flex; flex-direction: column; width: 280px;">
      <void-switch id="first" block>First row</void-switch>
      <void-switch id="second" block>Second row</void-switch>
    </div>
  `);

  const firstBox = await page.locator('#first').boundingBox();
  const secondBox = await page.locator('#second').boundingBox();
  expect(firstBox && secondBox).toBeTruthy();
  expect(firstBox!.height).toBeGreaterThanOrEqual(44);
  expect(secondBox!.height).toBeGreaterThanOrEqual(44);

  const afterContent = await page.locator('#first').evaluate((el) => getComputedStyle(el, '::after').content);
  expect(afterContent).toBe('none');

  // Tapping at the top edge of the second row hits the second switch, never the first's ::after.
  await page.mouse.click(secondBox!.x + secondBox!.width / 2, secondBox!.y + 2);
  await settle(page);
  await expect(page.locator('#first')).not.toHaveAttribute('checked', '');
  await expect(page.locator('#second')).toHaveAttribute('checked', '');
});
