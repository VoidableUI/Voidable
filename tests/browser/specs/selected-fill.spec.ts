// SPDX-License-Identifier: MIT
//
// What is selected or hovered is as easy to see in a raised top bar, a drawer, a dialog, a popover or a menu as on
// the page. These surfaces are lighter than the page in dark, so a fill made from the page's colour all but
// disappeared on them.
// Compared as painted pixels, in every theme and skin.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, expectAnimationsDone, type Locator, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { themes, skins } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { themes: string[]; skins: string[] };

/** The least difference from the surface, of 255. On the page it is 18 to 20. */
const LEAST = 15;

const gap = '<div class="gap" style="height: 12px"></div>';
const content = `${gap}<void-nav-links orientation="vertical" aria-label="Main"><a class="current" href="#a" aria-current="page">Home</a><a href="#b">Team</a></void-nav-links>
<void-list><void-list-item class="item" interactive>Ada</void-list-item></void-list>
<void-button class="button"><button type="button" style="min-width: 8rem">Go</button></void-button>`;

/** Each surface: its markup, the element to open, and what is hovered in it. */
const SURFACES: Record<string, { html: string; open?: string; hover?: string[] }> = {
  page: { html: `<div>${content}</div>` },
  sidebar: { html: `<void-sidebar style="height: 20rem">${content}</void-sidebar>` },
  'top bar': { html: `<void-nav-bar variant="elevated"><div style="width: 20rem">${content}</div></void-nav-bar>` },
  drawer: { html: `<void-drawer><void-drawer-title>Title</void-drawer-title><void-drawer-body>${content}</void-drawer-body></void-drawer>`, open: 'void-drawer' },
  dialog: { html: `<void-dialog><void-dialog-title>Title</void-dialog-title><void-dialog-body>${content}</void-dialog-body></void-dialog>`, open: 'void-dialog' },
  popover: { html: `<void-popover><void-popover-trigger><button type="button">Open</button></void-popover-trigger><void-popover-content>${content}</void-popover-content></void-popover>`, open: 'void-popover' },
  menu: { html: `<void-dropdown-menu><void-dropdown-menu-trigger><button type="button">Open</button></void-dropdown-menu-trigger><void-dropdown-menu-content>${gap}<void-dropdown-menu-item class="item"><button type="button">Rename</button></void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>`, open: 'void-dropdown-menu', hover: ['.item'] },
};

/** The painted colour a little inside the end edge of an element, clear of its text and its corners. */
async function painted(page: Page, element: Locator): Promise<number[]> {
  const box = (await element.boundingBox())!;
  const png = await page.screenshot({ clip: { x: Math.round(box.x + box.width - 10), y: Math.round(box.y + box.height / 2), width: 1, height: 1 } });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas').getContext('2d')!;
    c.drawImage(img, 0, 0);
    return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
  }, png.toString('base64'));
}

const difference = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));

test.describe('SelectedFillStandsOutOnEverySurface', () => {
  for (const [kind, name] of [['themes', ''], ...themes.map((t) => ['themes', t]), ...skins.map((s) => ['skins', s])] as [string, string][]) {
    test(`${name || 'default'}, dark`, async ({ page }) => {
      await load(page, 'blank');
      if (name) await page.addStyleTag({ path: join(DIST, `${kind}/${name}.css`) });
      await page.evaluate(([attribute, value]) => {
        document.documentElement.dataset.theme = 'dark';
        document.documentElement.dataset.animSpeed = 'off';
        if (value) document.documentElement.setAttribute(attribute!, value);
      }, [kind === 'skins' ? 'data-void-skin' : 'data-void-theme', name]);
      const found: Record<string, number> = {};
      for (const [surface, { html, open, hover = ['.item', '.button'] }] of Object.entries(SURFACES)) {
        await page.mouse.move(0, 0);
        await page.evaluate((h) => { document.getElementById('root')!.innerHTML = h; }, html);
        await settle(page);
        if (open) {
          await page.locator(open).evaluate((e: HTMLElement & { open: boolean }) => { e.open = true; });
          await expect(page.locator('.gap')).toBeVisible();
          await expectAnimationsDone(page.locator(open));
          await settle(page);
        }
        const ground = await painted(page, page.locator('.gap'));
        if (surface !== 'menu') found[`${surface}: current link`] = difference(await painted(page, page.locator('.current')), ground);
        for (const selector of hover) {
          await page.locator(selector).hover();
          await expectAnimationsDone(page.locator(selector));
          await settle(page);
          found[`${surface}: hovered ${selector.slice(1)}`] = difference(await painted(page, page.locator(selector)), ground);
        }
        if (open) await page.locator(open).evaluate((e: HTMLElement & { open: boolean }) => { e.open = false; });
      }
      expect(Object.keys(found)).toHaveLength(19);
      expect(Object.entries(found).filter(([, d]) => d < LEAST), JSON.stringify(found)).toEqual([]);
    });
  }
});
