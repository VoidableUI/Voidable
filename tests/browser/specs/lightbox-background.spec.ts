// SPDX-License-Identifier: MIT
//
// The background of the lightbox and the line around what it shows, measured from painted pixels: solid black over
// any page, a line that shows where a black picture ends, and the page showing through only where the application
// asks for it.
import { test, expect, load, settle, expectAnimationsDone, expectPerceivable, type Page } from '../helpers/test';

const black = (w: number, h: number) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%"/></svg>`)}`;
const picture = (id: string, w: number, h: number) =>
  `<void-image id="${id}" lightbox><img src="${black(w, h)}" width="${w}" height="${h}" alt="stations.png" style="width: 8rem"><void-image-caption>The stations.</void-image-caption></void-image>`;
const text = 'The queue was empty at nine and full again at ten. '.repeat(120);

const viewer = (page: Page, id: string) => page.locator(`#${id} > .void-lightbox-viewer`);
type Box = { x: number; y: number; width: number; height: number };
type Shot = { width: number; height: number; data: number[] };

async function show(page: Page, body: string, id: string, scheme = 'dark'): Promise<void> {
  await load(page, `/blank?theme=${scheme}`);
  await page.evaluate((html) => {
    document.body.style.cssText = 'background: #fff; color: #000';
    document.body.insertAdjacentHTML('beforeend', html);
  }, `${body}<p>${text}</p>`);
  await settle(page);
  await open(page, id);
}

async function open(page: Page, id: string): Promise<void> {
  await page.evaluate((i) => ((document.getElementById(i) as any).open = true), id);
  await still(page, id);
  await page.mouse.move(0, 0);
}

async function still(page: Page, id: string): Promise<void> {
  await expectPerceivable(viewer(page, id));
  await settle(page);
  await expectAnimationsDone(viewer(page, id));
  await settle(page);
}

/** The painted pixels of a region, as rows of RGBA. */
async function pixels(page: Page, clip: Box): Promise<Shot> {
  const png = await page.screenshot({ clip });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const c = canvas.getContext('2d')!;
    c.drawImage(img, 0, 0);
    return { width: img.width, height: img.height, data: [...c.getImageData(0, 0, img.width, img.height).data] };
  }, png.toString('base64'));
}
const brightest = (s: Shot) => s.data.reduce((most, v, i) => (i % 4 < 3 && v > most ? v : most), 0);

const box = (page: Page, id: string, selector = '.void-lightbox-viewer-stage > img'): Promise<Box> =>
  viewer(page, id).evaluate((d, s) => {
    const { x, y, width, height } = d.querySelector(s)!.getBoundingClientRect();
    return { x, y, width, height };
  }, selector);

/**
 * How bright the line is at the middle of each side of a box (top, right, bottom, left): the brightest pixel within
 * 2px of the edge, in the window.
 */
async function sides(page: Page, b: Box): Promise<number[]> {
  const { width, height } = page.viewportSize()!;
  // A third of the way along, clear of the buttons beside and below an enlarged picture.
  const x = Math.max(b.x, 0) + (Math.min(b.x + b.width, width) - Math.max(b.x, 0)) / 3;
  const y = Math.max(b.y, 0) + (Math.min(b.y + b.height, height) - Math.max(b.y, 0)) / 3;
  const across = (edge: number, size: number) => {
    const from = Math.max(0, Math.round(edge) - 2);
    return [from, Math.min(size, Math.round(edge) + 2) - from];
  };
  const row = (edge: number) => { const [at, n] = across(edge, height); return { x: Math.round(x), y: at, width: 1, height: n }; };
  const column = (edge: number) => { const [at, n] = across(edge, width); return { x: at, y: Math.round(y), width: n, height: 1 }; };
  const found: number[] = [];
  for (const clip of [row(b.y), column(b.x + b.width), row(b.y + b.height), column(b.x)]) found.push(brightest(await pixels(page, clip)));
  return found;
}
function expectLine(line: number[], what: string): void {
  for (const [i, side] of ['top', 'right', 'bottom', 'left'].entries()) expect(line[i], `${what}: ${side}`).toBeGreaterThan(30);
}

for (const width of [390, 1440]) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: width === 390 ? 844 : 900 } });

    for (const scheme of ['dark', 'light']) {
      test(`ViewerIsSolid: nothing of a ${scheme} page shows beside the picture or in the bar`, async ({ page }) => {
        await show(page, picture('p', 300, 200), 'p', scheme);
        const img = await box(page, 'p');
        const close = await box(page, 'p', '.void-lightbox-viewer-close');
        const bar = await box(page, 'p', '.void-lightbox-viewer-bar');
        const name = await viewer(page, 'p').locator('.void-lightbox-viewer-title').evaluate((el) => {
          const r = document.createRange();
          r.selectNodeContents(el);
          return r.getBoundingClientRect().right;
        });
        const download = await box(page, 'p', '.void-lightbox-viewer-download');
        expect(close.x).toBeGreaterThan(download.x);
        // The bar between the file name and the buttons, and the whole height beside the picture, below the bar.
        const inBar = { x: Math.ceil(name) + 2, y: 0, width: Math.floor(download.x - name) - 6, height: Math.floor(bar.height) };
        const beside = { x: 0, y: Math.ceil(img.y), width: Math.floor(img.x) - 3, height: Math.floor(img.height) };
        expect(inBar.width).toBeGreaterThan(40);
        expect(beside.width).toBeGreaterThan(20);
        expect(brightest(await pixels(page, inBar)), 'the bar').toBe(0);
        expect(brightest(await pixels(page, beside)), 'beside the picture').toBe(0);
      });
    }

    test('PictureHasALine: on all four sides of a black picture, which keeps its box', async ({ page }) => {
      for (const [id, w, h] of [['small', 200, 120], ['wide', 3000, 1000], ['high', 1000, 3000]] as const) {
        await show(page, picture(id, w, h), id);
        const b = await box(page, id);
        expectLine(await sides(page, b), id);
        // Without the line the picture is where it was, as large as it was.
        await page.addStyleTag({ content: '.void-lightbox-viewer { --_void-lightbox-line: none !important; }' });
        await settle(page);
        expect(await box(page, id), id).toEqual(b);
        expect(Math.max(...(await sides(page, b))), `${id} without the line`).toBeLessThan(20);
      }
    });

    test('PictureHasALine: one line of the same width around an enlarged picture, also at the edges of the window', async ({ page }) => {
      await show(page, picture('p', 1600, 1200), 'p');
      const visible = async () => {
        const b = await box(page, 'p');
        const s = await box(page, 'p', '.void-lightbox-viewer-stage');
        return { b, s };
      };
      for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Zoom in' }).click();
      await still(page, 'p');
      const { b, s } = await visible();
      expect(b.width).toBeGreaterThan(s.width);
      // In the middle it runs over the edges: no line at the sides of the window.
      const y = Math.round(s.y + s.height / 3);
      expect(brightest(await pixels(page, { x: 0, y, width: 3, height: 1 })), 'left edge of the window').toBe(0);
      // Moved to its left end, the line is there, as thin as ever.
      for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowLeft');
      await still(page, 'p');
      const left = await pixels(page, { x: 0, y, width: 6, height: 1 });
      const lit = Array.from({ length: 6 }, (_, i) => left.data[i * 4]).filter((v) => v > 20);
      // One pixel, or two where it falls between them: scaled with the picture it would be more than three.
      expect([1, 2]).toContain(lit.length);
      for (let i = 0; i < 24; i++) await page.keyboard.press('ArrowRight');
      await still(page, 'p');
      expect(brightest(await pixels(page, { x: width - 3, y, width: 3, height: 1 })), 'right end').toBeGreaterThan(30);
      // Fitted again, the line is the picture's own.
      await page.keyboard.press('0');
      await still(page, 'p');
      expectLine(await sides(page, await box(page, 'p')), 'fitted again');
    });

    test('a video and a document have the line, a card keeps its own edge', async ({ page }) => {
      const content = (id: string, inner: string) => `<void-lightbox id="${id}" label="${id}"><void-lightbox-trigger><button type="button">${id}</button></void-lightbox-trigger><void-lightbox-content>${inner}</void-lightbox-content></void-lightbox>`;
      const video = `<video muted preload="none" width="320" height="180" poster="${black(320, 180)}"></video>`;
      const all: [string, string, string][] = [
        ['player', `<void-player id="player" lightbox label="Clip">${video}</void-player>`, '.void-lightbox-viewer-content > video'],
        ['wrapped', content('wrapped', video), 'void-lightbox-content > video'],
        ['report', content('report', '<p>Page 1</p>'), 'void-lightbox-content'],
        ['card', content('card', '<void-card><void-card-body>Page 1</void-card-body></void-card>'), 'void-card'],
      ];
      for (const [id, html, selector] of all) {
        await show(page, html, id);
        expectLine(await sides(page, await box(page, id, selector)), id);
      }
      await expect(page.locator('#card void-lightbox-content')).toHaveCSS('outline-style', 'none');
    });
  });
}

for (const scheme of ['dark', 'light']) {
  test(`ViewerScrimCanBeSet: 0.7 is the layer of before over a ${scheme} page, and the ends of the range`, async ({ page }) => {
    await show(page, picture('p', 300, 200), 'p', scheme);
    await page.locator('p').evaluateAll((all) => all.forEach((p) => p.remove()));
    const corner = { x: 2, y: 400, width: 2, height: 2 };
    for (const [value, alpha] of [['0.7', 0.85], ['0', 0.64], ['1', 0.94], ['5', 0.94], ['-1', 0.64]] as const) {
      await page.evaluate((v) => document.documentElement.style.setProperty('--void-lightbox-scrim', v), value);
      await settle(page);
      expect(Math.abs(brightest(await pixels(page, corner)) - 255 * (1 - alpha)), `at ${value}`).toBeLessThanOrEqual(1);
    }
    await page.evaluate(() => document.documentElement.style.removeProperty('--void-lightbox-scrim'));
    await settle(page);
    expect(brightest(await pixels(page, corner))).toBe(0);
  });
}
