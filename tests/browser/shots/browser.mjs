// SPDX-License-Identifier: MIT
//
// The browser every capture uses, and the context that pins what varies between
// machines or runs. Shared by the page capture and the story capture.
import { chromium } from '@playwright/test';
import { HEIGHTS } from './lib.mjs';

/** How often one image is taken before the last take is kept, marked `unreliable` (see `takeShot`). */
export const MAX_TAKES = 4;

export const FIXED_TIME = '2026-01-15T12:00:00Z';

// Partial raster repaints only the invalidated part of a tile over its old pixels, so the antialiasing of a
// curve (a gauge, a donut) would depend on how many frames were painted before the photograph.
// Checker imaging paints the page without a photograph that is still being decoded and adds it in a later
// frame: of 150 photographs of a page whose image arrived last, 10 showed an empty box in its place. The load
// event and `complete` do not wait for that frame.
export const LAUNCH_ARGS = ['--disable-partial-raster', '--disable-checker-imaging', '--disable-gpu', '--disable-gpu-compositing', '--disable-lcd-text', '--font-render-hinting=none', '--force-color-profile=srgb', '--hide-scrollbars', '--disable-font-subpixel-positioning', '--disable-skia-runtime-opts'];

export async function launch() {
  return chromium.launch({ args: LAUNCH_ARGS, ...(process.env.VOID_CHROMIUM_PATH ? { executablePath: process.env.VOID_CHROMIUM_PATH } : {}) });
}

/** A browser context with everything that varies between machines or runs pinned. */
export async function newContext(browser, { width, scheme, forcedColors = 'none' }) {
  const context = await browser.newContext({
    viewport: { width, height: HEIGHTS[width] ?? 900 },
    deviceScaleFactor: 1,
    colorScheme: scheme,
    reducedMotion: 'reduce',
    forcedColors,
    locale: 'en-US',
    timezoneId: 'UTC',
    serviceWorkers: 'block',
  });
  await context.clock.setFixedTime(new Date(FIXED_TIME));
  return context;
}

/** Waits for the page's images: the load event does not wait for one that a component adds later. */
async function imagesLoaded(page) {
  // A lazy image outside the viewport is not requested until it comes near.
  await page.waitForFunction(() => [...document.images].every((img) => img.complete || img.loading === 'lazy'), null, { timeout: 15000 });
}

/**
 * Photographs the whole page into `path`. False when the photograph cannot be trusted and the page must be
 * loaded again: for a page taller than the viewport, Chromium now and then (5 of 300 photographs of one tooltip page) lays the page
 * out in a 1x1 viewport and back while it photographs. An anchored overlay flips to fit in there and keeps the
 * side it flipped to, so a tooltip is drawn on the other side of its trigger. Sizing the viewport to the page
 * instead would avoid it, but moves what is placed by the viewport (dialogs, toasts, `vh` heights).
 *
 * The caller takes the picture at most MAX_TAKES times. When it cannot trust the last take either, it keeps it and
 * marks the shot `unreliable`: the picture is compared like any other, and the run names it (names.mjs).
 */
export async function takeShot(page, path) {
  await imagesLoaded(page);
  await page.evaluate(() => {
    window.__collapsed = false;
    window.addEventListener('resize', () => (window.__collapsed ||= window.innerWidth <= 1));
  });
  await page.screenshot({ path, fullPage: true, animations: 'disabled', caret: 'hide', scale: 'css' });
  return page.evaluate(() => !window.__collapsed);
}
