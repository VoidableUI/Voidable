// SPDX-License-Identifier: MIT
//
// Pills, round buttons and tracks that are square under the Slab skin and round everywhere else: the values of a
// multiselect and the tags of a tags input (--void-tag-radius), a reaction (--void-reaction-radius), the buttons of a
// carousel (--void-carousel-trigger-radius), the upload bar of a file chip (--void-progress-radius) and the hue track
// of a colour picker (--void-slider-radius). Handles and dots stay round. Read from screenshots, as in
// slab-bars.spec.ts.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';
import { squareEnds, type Box } from '../helpers/square-ends';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
type Skin = 'none' | 'slab' | 'loft';

const SAMPLES = `
  <void-multiselect aria-label="Bands"><void-multiselect-content>
    <void-option value="x" selected>X band</void-option><void-option value="ka">Ka band</void-option>
  </void-multiselect-content></void-multiselect>
  <void-tags-input aria-label="Tags" value='["alpha"]'></void-tags-input>
  <div><void-tag removable>alpha</void-tag></div>
  <div><void-reaction value="a" count="3">A</void-reaction></div>
  <void-file-chip name="notes.txt" bytes="1200" progress="50"></void-file-chip>
  <void-carousel aria-label="Photos" autoplay paused loop>
    <void-carousel-pause><button type="button" aria-label="Play"></button></void-carousel-pause>
    <void-carousel-content>
      <void-carousel-item><div style="height: 160px">One</div></void-carousel-item>
      <void-carousel-item><div style="height: 160px">Two</div></void-carousel-item>
    </void-carousel-content>
    <void-carousel-previous aria-label="Previous"></void-carousel-previous>
    <void-carousel-next aria-label="Next"></void-carousel-next>
    <void-carousel-indicators></void-carousel-indicators>
  </void-carousel>
  <void-color-picker value="#00ffff"></void-color-picker>`;

/** What is square under Slab. */
const PARTS = [
  '.void-multiselect-pill',
  '.void-multiselect-pill-remove',
  '.void-tags-input-tag',
  '.void-tags-input-tag-remove',
  '.void-tag-close',
  'void-reaction',
  '.void-file-chip-progress',
  'void-carousel-previous',
  'void-carousel-next',
  'void-carousel-pause > button',
  '.void-color-picker-hue',
];

/** What stays round under Slab. */
const ROUND = ['void-carousel-indicators > button', '.void-color-picker-area-thumb', '.void-color-picker-hue-thumb'];

async function show(page: Page, skin: Skin, dir = 'ltr', scheme = 'light') {
  await load(page, `/blank?theme=${scheme}`);
  if (skin !== 'none') await page.addStyleTag({ content: readFileSync(join(DIST, `skins/${skin}.css`), 'utf8') });
  // A remove button has no fill, so its shape shows only with one. The upload bar is 2px high: two rows of corners and
  // nothing between them. Everything gets a whole size: WebKit blurs an edge that lies between two pixels.
  await page.addStyleTag({
    content: `.void-multiselect-pill-remove, .void-tags-input-tag-remove, .void-tag-close { background: #c00 !important; opacity: 1 !important; }
      .void-multiselect-pill, .void-tags-input-tag, void-tag { display: flex !important; box-sizing: border-box; inline-size: 90px; block-size: 24px; }
      .void-multiselect-trigger, .void-tags-input { align-items: flex-start !important; }
      .void-multiselect-pill-remove, .void-tags-input-tag-remove, .void-tag-close { margin-inline-start: auto; }
      void-reaction { display: flex !important; box-sizing: border-box; inline-size: 60px; }
      void-file-chip { block-size: 56px; inline-size: 200px; }
      void-carousel { block-size: 200px; }
      .void-file-chip-progress { block-size: 12px !important; background: #888 !important; }`,
  });
  await page.evaluate(
    ({ html, skin, dir }) => {
      const root = document.documentElement;
      root.setAttribute('data-anim-speed', 'off');
      root.dir = dir;
      if (skin !== 'none') root.setAttribute('data-void-skin', skin);
      const host = document.getElementById('root')!;
      host.style.cssText = 'padding: 16px; width: 320px; display: grid; grid-template-rows: 60px 60px 40px 50px 60px 200px 300px; align-items: start; gap: 24px';
      host.innerHTML = html;
    },
    { html: SAMPLES, skin, dir },
  );
  for (const part of PARTS) await expect(page.locator(part), part).toHaveCount(1);
  await settle(page);
}

/** The box as it is drawn: a browser draws an edge that lies between two pixels on one of them. */
const box = (page: Page, selector: string): Promise<Box> =>
  page.locator(selector).evaluate((el) => {
    const { left, top, right, bottom } = el.getBoundingClientRect();
    const [x, y] = [Math.round(left), Math.round(top)];
    return { x, y, width: Math.round(right) - x, height: Math.round(bottom) - y };
  });

for (const dir of ['ltr', 'rtl']) {
  test(`SlabPillsAndTracksAreSquare (${dir})`, async ({ page }) => {
    await show(page, 'slab', dir);
    for (const part of PARTS) {
      expect.soft(await squareEnds(page, await box(page, part)), part).toEqual({ left: true, right: true });
    }
    for (const part of ROUND) {
      const round = await page.locator(part).first().evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) >= el.getBoundingClientRect().width / 2);
      expect.soft(round, `${part} stays round`).toBe(true);
    }
  });
}

for (const skin of ['none', 'loft'] as const) {
  test(`OtherLooksKeepRoundPills (${skin})`, async ({ page }) => {
    for (const scheme of ['light', 'dark']) {
      for (const dir of ['ltr', 'rtl']) {
        await show(page, skin, dir, scheme);
        for (const part of PARTS) {
          expect.soft(await squareEnds(page, await box(page, part)), `${part}, ${scheme}, ${dir}`).toEqual({ left: false, right: false });
        }
        // Not a pixel differs from the shapes the theme drew before these parts read a token.
        const main = page.locator('#root');
        const now = await main.screenshot();
        await page.addStyleTag({ content: `${PARTS.join(', ')} { border-radius: var(--void-radius-full) !important; }` });
        expect((await main.screenshot()).equals(now), `${scheme}, ${dir}`).toBe(true);
      }
    }
  });
}
