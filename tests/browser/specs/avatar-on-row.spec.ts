// SPDX-License-Identifier: MIT
//
// An avatar without a picture keeps its circle on a selected or hovered row:
// its fill at rest is the same colour as the fill of such a row. Compared as
// painted pixels, in every skin and the default theme, dark and light.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Locator, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { skins } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { skins: string[] };

const avatar = '<void-avatar initials="A" alt="Ada"></void-avatar>';
const html = `
<void-list><void-list-item id="list" interactive selected>${avatar} Ada</void-list-item><void-list-item id="list-rest" interactive>${avatar} Ada</void-list-item></void-list>
<void-tree aria-label="Team" value="a"><void-tree-item id="tree" value="a" open style="--void-tree-item-height: 3rem"><void-tree-item-label>${avatar} Ada</void-tree-item-label>
  <void-tree-group><void-tree-item id="tree-rest" value="b"><void-tree-item-label>${avatar} Bo</void-tree-item-label></void-tree-item></void-tree-group></void-tree-item></void-tree>
<void-table><table><tbody><tr id="row" aria-selected="true"><td>Lead</td><td>${avatar}</td></tr></tbody></table></void-table>`;

/** The painted colour just inside the avatar's edge, and the row's beside it. */
async function fills(page: Page, row: Locator) {
  const box = (await row.locator('void-avatar').first().boundingBox())!;
  const y = box.y + box.height / 2;
  const pixel = async (x: number) => {
    const png = await page.screenshot({ clip: { x: Math.round(x), y: Math.round(y), width: 1, height: 1 } });
    return page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas').getContext('2d')!;
      c.drawImage(img, 0, 0);
      return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
    }, png.toString('base64'));
  };
  const [inside, outside] = [await pixel(box.x + 4), await pixel(box.x - 3)];
  return Math.max(...inside.map((v, i) => Math.abs(v - outside[i])));
}

for (const skin of ['', ...skins]) {
  for (const scheme of ['dark', 'light'] as const) {
    test(`an avatar stands out from a selected and a hovered row (${skin || 'default'}, ${scheme})`, async ({ page }) => {
      await load(page, 'blank');
      if (skin) await page.addStyleTag({ content: readFileSync(join(DIST, `skins/${skin}.css`), 'utf8') });
      await page.evaluate(([h, s, k]) => {
        document.documentElement.dataset.theme = s;
        document.documentElement.dataset.animSpeed = 'off';
        if (k) document.documentElement.dataset.voidSkin = k;
        document.body.innerHTML = h;
      }, [html, scheme, skin]);
      await settle(page);
      for (const id of ['list', 'tree', 'row']) {
        expect(await fills(page, page.locator(`#${id}`)), `${id}, selected`).toBeGreaterThan(12);
      }
      const [ink, fill] = await page.locator('#row').evaluate((e: HTMLTableRowElement) => [getComputedStyle(e.cells[0]).color, getComputedStyle(e).backgroundColor]);
      expect(ink, 'the text of a selected table row is not the colour of its fill').not.toBe(fill);
      const rest = await page.locator('#tree-rest void-avatar').evaluate((e) => getComputedStyle(e).backgroundColor);
      expect(rest, 'an item nested in a selected one is at rest').toBe(await page.locator('#list-rest void-avatar').evaluate((e) => getComputedStyle(e).backgroundColor));
      await page.locator('#list-rest').hover();
      expect(await fills(page, page.locator('#list-rest')), 'list, hovered').toBeGreaterThan(12);
      await page.locator('#tree-rest').hover();
      expect(await fills(page, page.locator('#tree-rest')), 'tree, hovered').toBeGreaterThan(12);
    });
  }
}
