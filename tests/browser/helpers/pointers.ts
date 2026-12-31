// SPDX-License-Identifier: MIT
//
// `test` with the pointers of a phone, and with those of a laptop that has a touch screen. The plain `test` of ./test
// has a mouse and nothing else.
import { test as base, type Page } from './test';

/** The main pointer is a finger: a phone or a tablet. */
export const coarse = base.extend({
  context: async ({ browser, browserName, playwright, baseURL }, use) => {
    const options = { baseURL, hasTouch: true, viewport: { width: 1000, height: 800 }, ...(browserName === 'firefox' ? {} : { isMobile: true }) };
    if (browserName === 'firefox') {
      // Firefox cannot emulate a mobile device; its primary pointer is a preference (1 is coarse).
      const own = await playwright.firefox.launch({ firefoxUserPrefs: { 'ui.primaryPointerCapabilities': 1, 'ui.allPointerCapabilities': 1 } });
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

/**
 * A fine main pointer together with a touch screen (a laptop). Chromium takes it as a launch setting and Firefox as
 * preferences; Playwright's WebKit has neither, so there the source test in packages/theme/test/hit-target.test.mjs
 * is what says that the splitter follows the main pointer.
 */
export const hybrid = base.extend({
  context: async ({ browserName, playwright, baseURL }, use) => {
    base.skip(browserName === 'webkit', 'WebKit cannot emulate a fine main pointer together with a touch screen');
    // Blink: 2 is coarse, 4 is fine. Gecko: 1 is coarse, 2 is fine, 4 is hover.
    const own = browserName === 'firefox'
      ? await playwright.firefox.launch({ firefoxUserPrefs: { 'ui.primaryPointerCapabilities': 6, 'ui.allPointerCapabilities': 7 } })
      : await playwright.chromium.launch({ executablePath: process.env.VOID_CHROMIUM_PATH || undefined, args: ['--blink-settings=availablePointerTypes=6,primaryPointerType=4'] });
    const context = await own.newContext({ baseURL, viewport: { width: 1000, height: 800 } });
    await use(context);
    await context.close();
    await own.close();
  },
});

/** What --void-hit-target comes to, in pixels. */
export const hitTarget = (page: Page) => page.evaluate(() => {
  const probe = document.body.appendChild(document.createElement('div'));
  probe.style.cssText = 'position: absolute; height: var(--void-hit-target)';
  const { height } = probe.getBoundingClientRect();
  probe.remove();
  return height;
});
