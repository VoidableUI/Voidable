// SPDX-License-Identifier: MIT
//
// The narrow-screen switch (#119): the layout changes at 48rem by default, `data-void-narrow`
// on <html> moves it (sm 36rem, md 48rem, lg 64rem) or turns it off (the wide layout at any width).
import { test, expect, load, settle, type Page } from '../helpers/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const state = (page: Page) =>
  page.evaluate(() => {
    const cs = (sel: string) => getComputedStyle(document.querySelector(sel)!);
    return {
      shellDir: cs('#side').flexDirection,
      sideLinks: cs('#side void-nav-links').overflowX,
      barLinks: cs('#bar void-nav-links').overflowX,
      hideNarrow: cs('#hide-narrow').display,
      hideWide: cs('#hide-wide').display,
    };
  });

const setNarrow = (page: Page, value: string | null) =>
  page.evaluate((v) => (v === null ? document.documentElement.removeAttribute('data-void-narrow') : document.documentElement.setAttribute('data-void-narrow', v)), value);

/** [attribute, viewport width, is the narrow layout expected] */
const CASES: [string | null, number, boolean][] = [
  [null, 768, true],
  [null, 769, false],
  ['md', 768, true],
  ['md', 800, false],
  ['sm', 576, true],
  ['sm', 600, false],
  ['sm', 700, false],
  ['lg', 1024, true],
  ['lg', 1100, false],
  ['lg', 800, true],
  ['off', 300, false],
  ['off', 720, false],
  ['off', 1200, false],
  ['bogus', 700, true],
];

for (const [attr, width, narrow] of CASES) {
  test(`data-void-narrow=${attr ?? '(none)'} at ${width}px is ${narrow ? 'narrow' : 'wide'}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await load(page, '/narrow');
    await setNarrow(page, attr);
    const s = await state(page);
    expect(s.shellDir).toBe(narrow ? 'column' : 'row');
    expect(s.sideLinks === 'auto').toBe(narrow);
    expect(s.barLinks === 'auto').toBe(narrow);
    expect(s.hideNarrow).toBe(narrow ? 'none' : 'block');
    // data-void-hide="wide" goes whenever the layout is wide: with `off`, always.
    expect(s.hideWide).toBe(narrow ? 'block' : 'none');
  });
}

test('the link of the current page stays clear of the fade when a webfont arrives after the row was scrolled to it', async ({ page }) => {
  // Held back until the row is laid out in the fallback face, as on a slow connection.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/late-face.woff2', async (route) => {
    await held;
    await route.fulfill({ contentType: 'font/woff2', path: require.resolve('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2') });
  });
  await page.setViewportSize({ width: 390, height: 800 });
  await load(page, '/blank');
  await page.evaluate((html) => { document.body.innerHTML = html; }, `
    <style>
      @font-face { font-family: 'Late Face'; src: url('/late-face.woff2') format('woff2'); font-display: swap; size-adjust: 140%; }
      #late a { font-family: 'Late Face', monospace; font-size: 14px; }
    </style>
    <void-shell>
      <void-nav-bar>
        <void-brand><a href="#a">Brand</a></void-brand>
        <void-nav-links id="late">
          <a href="#a">Overview</a><a href="#b">Stations</a><a href="#c">Passes</a><a href="#d">Settings</a><a href="#e" aria-current="page">Live</a>
        </void-nav-links>
      </void-nav-bar>
      <main></main>
    </void-shell>
  `);
  test.skip(!(await page.evaluate(() => CSS.supports('scroll-initial-target', 'nearest'))), 'the row opens at its start without scroll-initial-target');

  const row = () =>
    page.evaluate(() => {
      const links = document.getElementById('late')!;
      const first = links.querySelector('a')!.getBoundingClientRect();
      const fade = parseFloat(getComputedStyle(links).paddingInlineEnd);
      return {
        max: links.scrollWidth - links.clientWidth,
        first: first.width,
        // How far the current link reaches into the faded end of the row.
        faded: Math.round(links.querySelector('[aria-current]')!.getBoundingClientRect().right - (links.getBoundingClientRect().right - fade)),
      };
    });
  const before = await row();
  // In the fallback face every link after the first snaps to the same place, the end of the row.
  expect(before.max).toBeGreaterThan(0);
  expect(before.max).toBeLessThan(before.first);
  expect(before.faded).toBeLessThanOrEqual(0);

  release();
  // In the wider face they no longer do.
  await expect.poll(async () => { const r = await row(); return r.max > r.first; }).toBe(true);
  await settle(page);
  expect((await row()).faded).toBeLessThanOrEqual(0);
});
