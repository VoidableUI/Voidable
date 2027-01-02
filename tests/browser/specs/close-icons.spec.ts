// SPDX-License-Identifier: MIT
//
// The x of close and remove buttons is drawn by the theme (packages/theme/src/cross.css), and the character the
// components write for a page without the theme is hidden: one shape, in the middle of its button in every size, skin and font and in forced colours. What an author puts in a
// button stays. The touch areas are in touch-targets.spec.ts.
import sharp from 'sharp';
import { test, expect, load, settle, type Locator, type Page } from '../helpers/test';

/** Every button with the x: its accessible name, its box and the size of its icon, in px. */
const BUTTONS: Record<string, { at: string; name: string; box: number; icon: number }> = {
  alert: { at: '#alert button', name: 'Dismiss', box: 20, icon: 14 },
  'filled alert': { at: '#alert-filled button', name: 'Dismiss', box: 20, icon: 14 },
  banner: { at: '#banner button', name: 'Dismiss', box: 20, icon: 14 },
  toast: { at: '#toast button', name: 'Dismiss', box: 20, icon: 14 },
  'small tag': { at: '#tag-sm button', name: 'Remove Small', box: 14, icon: 12 },
  tag: { at: '#tag button', name: 'Remove Medium', box: 14, icon: 12 },
  'large tag': { at: '#tag-lg button', name: 'Remove Large', box: 14, icon: 12 },
  'small tags input': { at: '#tags-sm button', name: 'Remove one', box: 14, icon: 12 },
  'tags input': { at: '#tags button', name: 'Remove one', box: 14, icon: 12 },
  'large tags input': { at: '#tags-lg button', name: 'Remove one', box: 14, icon: 12 },
  multiselect: { at: '#multi button', name: 'Remove React', box: 14, icon: 12 },
  'file upload': { at: '#upload .void-file-upload-remove', name: 'Remove report.pdf', box: 14, icon: 12 },
  'file chip': { at: '#chip button', name: 'Remove notes.txt', box: 28, icon: 16 },
};
const MODALS: Record<string, { at: string; name: string; box: number; icon: number }> = {
  dialog: { at: '#dialog [part="close"]', name: 'Close', box: 24, icon: 16 },
  drawer: { at: '#drawer [part="close"]', name: 'Close', box: 24, icon: 16 },
  lightbox: { at: '.void-lightbox-viewer-close', name: 'Close', box: 36, icon: 16 },
};

type Box = { x: number; y: number; width: number; height: number };

/** A picture of part of the window: the colour of each of its pixels, and how many of them make one px (two in Safari's device). */
async function picture(page: Page, clip: Box) {
  const { data, info } = await sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (px: number, py: number) => [0, 1, 2].map((c) => data[(py * info.width + px) * info.channels + c]!);
  return { at, width: info.width, height: info.height, scale: info.width / clip.width };
}

/** The whole pixels round a box, `by` px further out on each side (further in when negative). */
function around(box: Box, by: number): Box {
  const x = Math.floor(box.x - by), y = Math.floor(box.y - by);
  return { x, y, width: Math.ceil(box.x + box.width + by) - x, height: Math.ceil(box.y + box.height + by) - y };
}

/**
 * The box a button is painted in, found by filling it with a colour nothing else has. It is not always the box the
 * page reports: where the page is scrolled by a fraction of a pixel, Playwright's Firefox takes a picture of a fixed
 * lightbox a whole pixel lower, button and x together.
 */
async function painted(page: Page, button: Locator, box: Box): Promise<Box> {
  const before = await button.evaluate((el: HTMLElement) => {
    const style = el.getAttribute('style');
    const fill = { 'forced-color-adjust': 'none', transition: 'none', background: '#f0f', 'border-color': '#f0f', color: '#f0f' };
    for (const [name, value] of Object.entries(fill)) el.style.setProperty(name, value, 'important');
    return style;
  });
  const clip = around(box, 3);
  const { at, width, height, scale } = await picture(page, clip);
  await button.evaluate((el, style) => (style === null ? el.removeAttribute('style') : el.setAttribute('style', style)), before);
  const xs: number[] = [], ys: number[] = [];
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const [r, g, b] = at(px, py) as [number, number, number];
      if (Math.min(r, b) - g > 128) { xs.push(px); ys.push(py); }
    }
  }
  expect(xs.length, 'the button is painted').toBeGreaterThan(0);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x: clip.x + x / scale, y: clip.y + y / scale, width: (Math.max(...xs) + 1 - x) / scale, height: (Math.max(...ys) + 1 - y) / scale };
}

/** Where the x is drawn against the middle of the painted button, and how large, read from a picture of it. */
async function ink(page: Page, button: Locator, icon: number): Promise<{ dx: number; dy: number; width: number; height: number }> {
  await button.scrollIntoViewIfNeeded();
  const box = (await button.boundingBox())!;
  // Round the x (a quarter of its icon is empty on each side), clear of the border of the button or of the tag it is in.
  const clip = around(box, -((Math.min(box.width, box.height) - icon) / 2 + icon / 8));
  const { at, width, height, scale } = await picture(page, clip);
  const ground = at(Math.floor(width / 2), 0);
  let sum = 0, sx = 0, sy = 0, most = 0;
  const weight: number[] = [];
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const w = Math.max(...at(px, py).map((v, c) => Math.abs(v - ground[c]!)));
      weight.push(w);
      most = Math.max(most, w);
      sum += w; sx += w * (px + 0.5); sy += w * (py + 0.5);
    }
  }
  expect(most, 'an x is drawn').toBeGreaterThan(40);
  const drawn = weight.flatMap((w, i) => (w > most * 0.25 ? [[i % width, Math.floor(i / width)]] : []));
  const span = (axis: 0 | 1) => Math.max(...drawn.map((p) => p[axis]!)) - Math.min(...drawn.map((p) => p[axis]!)) + 1;
  const fill = await painted(page, button, box);
  return {
    dx: clip.x + sx / sum / scale - (fill.x + fill.width / 2),
    dy: clip.y + sy / sum / scale - (fill.y + fill.height / 2),
    width: span(0) / scale,
    height: span(1) / scale,
  };
}

async function expectX(page: Page, set: typeof BUTTONS, label: string): Promise<void> {
  for (const [name, { at, icon }] of Object.entries(set)) {
    const m = await ink(page, page.locator(at).first(), icon);
    const what = `${name}, ${label}: ${JSON.stringify(m)}`;
    // Half a pixel is what an engine rounds the place of an icon to; a button may itself start between two pixels.
    expect(Math.abs(m.dx), what).toBeLessThanOrEqual(0.75);
    expect(Math.abs(m.dy), what).toBeLessThanOrEqual(0.75);
    // The x takes 8.5 of the 16 units of its icon.
    expect(Math.abs(m.width - (icon * 8.5) / 16), what).toBeLessThanOrEqual(2);
    expect(Math.abs(m.height - m.width), what).toBeLessThanOrEqual(1);
  }
}

/** Shows each modal in turn, without the movement of its entrance. */
async function eachModal(page: Page, visit: (set: typeof BUTTONS) => Promise<void>): Promise<void> {
  for (const [id, entry] of Object.entries(MODALS)) {
    if (id === 'lightbox') await page.locator('#box-open').click();
    else await page.evaluate((i) => void ((document.getElementById(i) as any).open = true), id);
    const close = page.locator(entry.at);
    await expect(close).toBeVisible();
    await settle(page);
    await visit({ [id]: entry });
    await close.click();
    await expect(close).toBeHidden();
  }
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await load(page, '/close-icons');
  await page.evaluate(() => document.documentElement.setAttribute('data-anim-speed', 'off'));
  await page.locator('#upload input[type="file"]').setInputFiles({ name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') });
  await settle(page);
});

for (const skin of ['none', 'slab', 'loft']) {
  test(`the x is in the middle of its button, skin ${skin}`, async ({ page }) => {
    if (skin !== 'none') await page.evaluate((s) => document.documentElement.setAttribute('data-void-skin', s), skin);
    await settle(page);
    await expectX(page, BUTTONS, skin);
    await eachModal(page, (set) => expectX(page, set, skin));
  });
}

// Only Firefox scrolls to a fraction of a pixel. How far the page goes depends on its fonts, so it is set here.
test('the x is in the middle of its button over a page scrolled by a fraction of a pixel', async ({ page }) => {
  for (const part of [0, 0.25, 0.5, 0.75]) {
    await page.evaluate((more) => {
      document.querySelector('main')!.style.paddingBlockEnd = `${600 + more}px`;
      window.scrollTo(0, document.documentElement.scrollHeight);
      (document.getElementById('box') as any).open = true;
    }, part);
    await settle(page);
    await expectX(page, { lightbox: MODALS.lightbox! }, `scrolled ${part} further`);
    await page.locator(MODALS.lightbox!.at).click();
    await expect(page.locator(MODALS.lightbox!.at)).toBeHidden();
  }
});

test('the x is drawn in forced colours', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await settle(page);
  await expectX(page, BUTTONS, 'forced colours');
  await eachModal(page, (set) => expectX(page, set, 'forced colours'));
});

test('one shape for all, which does not change with the font', async ({ page }) => {
  const look = (at: string) =>
    page.locator(at).first().evaluate((el) => {
      const s = getComputedStyle(el, '::before');
      return { mask: s.maskImage, size: s.width };
    });
  const before = Object.fromEntries(await Promise.all(Object.entries(BUTTONS).map(async ([n, b]) => [n, await look(b.at)] as const)));
  expect(new Set(Object.values(before).map((l) => l.mask)).size).toBe(1);
  await page.addStyleTag({ content: ':root { --void-font-sans: monospace; } button, void-button { font: 900 40px/3 serif !important; }' });
  await settle(page);
  for (const [name, { at, icon }] of Object.entries(BUTTONS)) {
    expect(before[name]!.size, name).toBe(`${icon}px`);
    expect(await look(at), name).toEqual(before[name]);
  }
});

test('names and boxes', async ({ page }) => {
  const check = async (set: typeof BUTTONS) => {
    for (const [what, { at, name, box }] of Object.entries(set)) {
      const button = page.locator(at).first();
      // The chosen options in the multiselect's field are aria-hidden: its description names them.
      if (what === 'multiselect') await expect(button, what).toHaveAttribute('aria-label', name);
      else await expect(button, what).toHaveAccessibleName(name);
      const r = (await button.boundingBox())!;
      expect(Math.abs(r.width - box), `${what}: ${r.width} wide`).toBeLessThan(1);
      expect(Math.abs(r.height - box), `${what}: ${r.height} high`).toBeLessThan(1);
    }
  };
  await check(BUTTONS);
  await eachModal(page, check);
});

/** The size the character in a button is drawn in, with the x beside it; undefined when the button holds none. */
const character = (button: Locator) =>
  button.evaluate((el) => {
    if (el.textContent !== '\u00d7') return undefined;
    const range = document.createRange();
    range.selectNodeContents(el);
    return { character: range.getBoundingClientRect().width, drawn: getComputedStyle(el, '::before').maskImage !== 'none' };
  });

test('only one x is seen in a button that holds the character', async ({ page }) => {
  // What an application's reset does, outside any layer: it must not bring the character back.
  await page.addStyleTag({ content: 'button { font: inherit; }' });
  await page.evaluate(() => void (window as any).VoidUI.toast({ title: 'Made by toast()', duration: 0 }));
  await settle(page);
  const one = { character: 0, drawn: true };
  for (const at of ['#tag button', '#tags button', '#multi button', '#upload .void-file-upload-remove', '.void-toast-dismiss']) {
    expect(await character(page.locator(at).first()), at).toEqual(one);
  }
  await expectX(page, { 'toast()': { at: '.void-toast-dismiss', name: 'Dismiss', box: 20, icon: 14 } }, 'beside the character');
  for (const id of ['dialog', 'drawer']) {
    await page.evaluate((i) => void ((document.getElementById(i) as any).open = true), id);
    const close = page.locator(MODALS[id]!.at);
    await expect(close).toBeVisible();
    expect(await character(close), id).toEqual(one);
    await close.click();
  }
});

test("an author's own content stays, with no x beside it", async ({ page }) => {
  for (const id of ['own-text', 'own-char', 'own-svg']) {
    const button = page.locator(`#${id} button`);
    expect(await button.evaluate((el) => getComputedStyle(el, '::before').content), id).toBe('none');
  }
  await expect(page.locator('#own-text button')).toHaveText('Hide');
  await expect(page.locator('#own-char button')).toHaveText('\u00d7');
  await expect(page.locator('#own-svg svg')).toBeVisible();
});
