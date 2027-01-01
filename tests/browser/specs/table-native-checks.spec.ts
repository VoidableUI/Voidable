// SPDX-License-Identifier: MIT
//
// Plain checkboxes and radio buttons in a table take the theme's accent, and the mark the browser draws on it can be
// read: the check, the line of the mixed state and the dot, in every theme and skin, dark and light.
//
// The themes and skins come from the theme package's generated export list, so a new one is covered by itself.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, load, settle, type Locator, type Page } from '../helpers/test';

const { themes, skins } = JSON.parse(readFileSync(join(import.meta.dirname, '../../../packages/theme/dist/exports.json'), 'utf8')) as { themes: string[]; skins: string[] };
const LOOKS = [
  { name: 'default', attr: '' },
  ...themes.map((name) => ({ name, attr: `data-void-theme="${name}"` })),
  ...skins.map((name) => ({ name, attr: `data-void-skin="${name}"` })),
];

const TABLE = `<void-table selectable aria-label="People"><table>
  <thead><tr><th data-stack="select"><input class="mixed" type="checkbox" aria-label="Select all rows"></th><th>Name</th><th>Lead</th></tr></thead>
  <tbody>
    <tr data-value="a"><td><input class="checked" type="checkbox" checked aria-label="Select Ada"></td><td>Ada</td><td><input class="radio" type="radio" checked aria-label="Ada leads"></td></tr>
    <tr data-value="b"><td><input class="off" type="checkbox" aria-label="Select Bo"></td><td>Bo</td><td><input type="radio" aria-label="Bo leads"></td></tr>
  </tbody></table></void-table>`;

async function mount(page: Page, html: string): Promise<void> {
  await load(page, '/blank');
  await page.evaluate((h) => { document.getElementById('root')!.innerHTML = h; }, html);
  await settle(page);
  for (const all of await page.locator('input.mixed').all()) await expect(all).toHaveJSProperty('indeterminate', true);
}

/** In a picture of the control: the share of its pixels in the accent, and the share that reads at 3:1 or more on the
    accent in the middle of the control, where only the mark is. */
async function look(control: Locator): Promise<{ fill: number; mark: number }> {
  const png = (await control.screenshot()).toString('base64');
  return control.evaluate(async (el, data) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'image/png' }));
    const { width, height } = bitmap;
    const ctx = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = getComputedStyle(el).accentColor;
    ctx.fillRect(0, 0, 1, 1);
    const accent = [...ctx.getImageData(0, 0, 1, 1).data];
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0);
    const px = ctx.getImageData(0, 0, width, height).data;
    const lum = (c: ArrayLike<number>) => {
      const [r, g, b] = [c[0]!, c[1]!, c[2]!].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const on = lum(accent);
    let fill = 0, mark = 0, middle = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const c = px.subarray((y * width + x) * 4, (y * width + x) * 4 + 3);
        if ([0, 1, 2].every((i) => Math.abs(c[i]! - accent[i]!) <= 6)) fill++;
        if (Math.abs(x / width - 0.5) > 0.25 || Math.abs(y / height - 0.5) > 0.25) continue;
        middle++;
        const l = lum(c);
        if ((Math.max(l, on) + 0.05) / (Math.min(l, on) + 0.05) >= 3) mark++;
      }
    }
    return { fill: fill / (width * height), mark: mark / middle };
  }, png);
}

test.describe('at 3x', () => {
  test.use({ deviceScaleFactor: 3 });
  for (const scheme of ['dark', 'light']) {
    test(`PlainChecksInATableTakeTheAccentAndTheirMarkIsReadable (${scheme})`, async ({ page }) => {
      await mount(page, LOOKS.map(({ attr }) => `<section ${attr} data-theme="${scheme}" style="background: var(--void-color-bg); padding: 8px">${TABLE}</section>`).join(''));
      // theme.css holds no theme and no skin: without its own stylesheet, each would be the default look again.
      for (const name of [...themes, ...skins]) await page.addStyleTag({ url: `/build/${name}.css` });
      await settle(page);
      const accents = await page.locator('input.checked').evaluateAll((all) => all.map((el) => getComputedStyle(el).accentColor));
      const accent = (name: string) => accents[LOOKS.findIndex((l) => l.name === name)];
      expect(accent('aurora'), 'the theme files are loaded: Aurora has its own accent').not.toBe(accent('default'));
      for (const [i, { name }] of LOOKS.entries()) {
        const section = page.locator('section').nth(i);
        for (const kind of ['checked', 'mixed', 'radio']) {
          const seen = await look(section.locator(`input.${kind}`));
          expect.soft(seen.fill, `${name}, ${kind}: drawn in the accent`).toBeGreaterThan(0.2);
          expect.soft(seen.mark, `${name}, ${kind}: the mark is readable on the accent`).toBeGreaterThan(0.05);
        }
      }
    });
  }
});

test('AnAccentColorTheApplicationSetsOnTheInputWins', async ({ page }) => {
  await mount(page, `<style>input { accent-color: rgb(200, 0, 0) }</style>${TABLE}`);
  await expect(page.locator('input.checked')).toHaveCSS('accent-color', 'rgb(200, 0, 0)');
});

test('ForcedColorsDrawPlainChecksAsTheBrowserDoes', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await mount(page, TABLE);
  for (const kind of ['checked', 'mixed', 'radio', 'off']) {
    const control = page.locator(`input.${kind}`);
    const themed = await control.screenshot();
    await control.evaluate((el) => { el.style.accentColor = 'auto'; });
    expect(themed.equals(await control.screenshot()), `${kind}: the same as without an accent`).toBe(true);
  }
});
