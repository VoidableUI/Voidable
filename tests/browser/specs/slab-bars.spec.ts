// SPDX-License-Identifier: MIT
//
// The ends of a progress bar and of a slider's track: square under the Slab skin (--void-progress-radius and
// --void-slider-radius), round everywhere else. The slider's thumb is a handle and stays round. Read from screenshots,
// because a computed radius says nothing about a track that clips or about the track a browser draws itself.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
type Skin = 'none' | 'slab' | 'loft';

const BARS = [
  '<void-progress id="p-empty" size="lg" value="0" aria-label="Empty"></void-progress>',
  '<void-progress id="p-value" size="lg" value="50" aria-label="Half"></void-progress>',
  '<void-progress id="p-full" size="lg" value="100" aria-label="Full"></void-progress>',
  '<void-progress id="p-busy" size="lg" indeterminate aria-label="Busy"></void-progress>',
  '<void-slider id="s-mid" size="lg" value="50" aria-label="Middle"></void-slider>',
  '<void-slider id="s-start" size="lg" value="0" aria-label="Start"></void-slider>',
].join('');

async function show(page: Page, skin: Skin, dir = 'ltr', scheme = 'light') {
  await load(page, `/blank?theme=${scheme}`);
  if (skin !== 'none') await page.addStyleTag({ content: readFileSync(join(DIST, `skins/${skin}.css`), 'utf8') });
  await page.evaluate(
    ({ html, skin, dir }) => {
      const root = document.documentElement;
      root.setAttribute('data-anim-speed', 'off');
      root.dir = dir;
      if (skin !== 'none') root.setAttribute('data-void-skin', skin);
      const host = document.getElementById('root')!;
      host.style.cssText = 'padding: 16px; width: 320px; display: grid; gap: 24px';
      host.innerHTML = html;
      // The sliding part of an indeterminate bar, held in the middle of the track, where both its ends show.
      const style = document.createElement('style');
      style.textContent = 'void-progress[indeterminate] .void-progress-fill { animation: none !important; transform: translateX(calc(var(--_void-dir, 1) * 75%)) !important; }';
      document.head.append(style);
    },
    { html: BARS, skin, dir },
  );
  await settle(page);
}

type Box = { x: number; y: number; width: number; height: number };
const box = (page: Page, selector: string): Promise<Box> =>
  page.locator(selector).evaluate((el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return { x, y, width, height };
  });

/** Whether each end of a box is square: its corner pixel has the colour of the pixel halfway down that edge. */
async function squareEnds(page: Page, clip: Box): Promise<{ left: boolean; right: boolean }> {
  const shot = await page.screenshot({ clip, scale: 'css' });
  return page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const { width, height } = bitmap;
    const ctx = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    const at = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data];
    const same = (x: number) => [0, height - 1].every((y) => at(x, y).every((v, i) => Math.abs(v - at(x, height >> 1)[i]!) <= 3));
    return { left: same(0), right: same(width - 1) };
  }, shot.toString('base64'));
}

const PARTS = [
  '#p-empty .void-progress-track',
  '#p-value .void-progress-track',
  '#p-value .void-progress-fill',
  '#p-full .void-progress-fill',
  '#p-busy .void-progress-track',
  '#p-busy .void-progress-fill',
  '#s-mid input',
];

/** The radius of the thumb the theme asks for; a browser does not report the computed style of a thumb. */
const thumbReads = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = [];
    const walk = (rules: CSSRuleList) => {
      for (const rule of rules) {
        if (rule instanceof CSSStyleRule && /range.*slider-thumb$|range.*range-thumb$/.test(rule.selectorText) && rule.style.borderRadius) found.push(rule.style.borderRadius);
        if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules);
      }
    };
    for (const sheet of document.styleSheets) walk(sheet.cssRules);
    return found;
  });

for (const dir of ['ltr', 'rtl']) {
  test(`SlabProgressAndSliderTrackAreSquare (${dir})`, async ({ page }) => {
    await show(page, 'slab', dir);
    for (const part of PARTS) {
      expect.soft(await squareEnds(page, await box(page, part)), part).toEqual({ left: true, right: true });
    }

    // At its lowest value the thumb covers the start of the track: its box is 20px, and its corners show the page.
    const track = await box(page, '#s-start input');
    const thumb = { x: dir === 'ltr' ? track.x : track.x + track.width - 20, y: track.y + track.height / 2 - 10, width: 20, height: 20 };
    expect(await squareEnds(page, thumb), 'the thumb stays round').toEqual({ left: false, right: false });
    const reads = await thumbReads(page);
    expect(reads.length).toBeGreaterThan(0);
    expect(new Set(reads)).toEqual(new Set(['var(--void-radius-full)']));
  });
}

for (const skin of ['none', 'loft'] as const) {
  test(`OtherLooksKeepRoundEnds (${skin})`, async ({ page }) => {
    for (const scheme of ['light', 'dark']) {
      for (const dir of ['ltr', 'rtl']) {
        await show(page, skin, dir, scheme);
        for (const part of PARTS) {
          expect.soft(await squareEnds(page, await box(page, part)), `${part}, ${scheme}, ${dir}`).toEqual({ left: false, right: false });
        }
        // Not a pixel differs from the pill the theme drew before the tokens existed.
        const main = page.locator('#root');
        const now = await main.screenshot();
        await page.addStyleTag({
          content: `.void-progress-track, .void-progress-fill, void-slider input[type="range"] { border-radius: var(--void-radius-full) !important; }
            void-slider input[type="range"]::-moz-range-track { border-radius: var(--void-radius-full) !important; }`,
        });
        expect((await main.screenshot()).equals(now), `${scheme}, ${dir}`).toBe(true);
      }
    }
  });
}
