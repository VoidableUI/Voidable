// SPDX-License-Identifier: MIT
//
// An error is known by its form, not only by its colour: void-state draws it as a triangle, point up, and every
// other colour as a dot. With red-green colour blindness the green, orange and red dots look almost the same.
// The form is read from painted pixels, and the word beside it stands where it stands beside a dot.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { themes, skins } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { themes: string[]; skins: string[] };
const LOOKS = [
  { name: 'no theme attribute', attr: '', value: '' },
  ...themes.map((value) => ({ name: `theme ${value}`, attr: 'data-void-theme', value })),
  ...skins.map((value) => ({ name: `skin ${value}`, attr: 'data-void-skin', value })),
];
const ROUND = ['', 'default', 'success', 'info', 'warning', 'caution', 'notice', 'highlight'];
const SIZES = { md: '', lg: 'size="lg"' };
const DIRS = { ltr: 'Offline', rtl: 'متوقف' };

const show = (page: Page, html: string) =>
  page.evaluate((html) => {
    document.getElementById('root')!.innerHTML = html;
    return document.fonts.ready.then(() => undefined);
  }, html);

/** A state without its word, enlarged: all that is painted in the box is the mark, and a pixel is mostly one colour. */
const mark = (attrs: string, dir = 'ltr') =>
  `<div id="shot" dir="${dir}" style="zoom:5;width:32px;padding:8px"><void-state ${attrs}></void-state></div>`;

/**
 * The painted mark: its colour's contrast against the page, and how wide it is near its top, in its middle and near
 * its foot, as a share of its height. The corner of the picture is the page.
 */
async function painted(page: Page) {
  const picture = (await page.locator('#shot').screenshot({ animations: 'allow' })).toString('base64');
  return page.evaluate(async (picture) => {
    const image = new Image();
    image.src = `data:image/png;base64,${picture}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    const at = (x: number, y: number) => [...data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 3)];
    const ground = at(2, 2);
    const away = (colour: number[]) => Math.max(...colour.map((v, i) => Math.abs(v - ground[i]!)));
    // The solid colour is the one furthest from the page: an edge or a ring is a blend of the two.
    let ink = ground;
    for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) if (away(at(x, y)) > away(ink)) ink = at(x, y);
    const widths = Array.from({ length: image.height }, (_, y) => {
      let width = 0;
      for (let x = 0; x < image.width; x++) if (away(at(x, y)) > away(ink) * 0.7) width++;
      return width;
    });
    const top = widths.findIndex(Boolean);
    const height = widths.length - [...widths].reverse().findIndex(Boolean) - top;
    const wide = (share: number) => widths[top + Math.floor(height * share)]! / height;
    const light = (colour: number[]) => {
      const [r, g, b] = colour.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const [low, high] = [light(ink), light(ground)].sort((a, b) => a - b);
    return { contrast: (high! + 0.05) / (low! + 0.05), height, top: wide(0.15), middle: wide(0.5), foot: wide(0.85) };
  }, picture);
}

function expectTriangle(form: Awaited<ReturnType<typeof painted>>, name: string) {
  expect(form.height, `${name}: the mark is painted`).toBeGreaterThan(30);
  expect(form.top, `${name}: a point at the top`).toBeLessThan(0.3);
  expect(form.middle, `${name}: wider in the middle than at the top`).toBeGreaterThan(form.top + 0.2);
  expect(form.foot, `${name}: widest at the foot`).toBeGreaterThan(form.middle + 0.2);
}

function expectRound(form: Awaited<ReturnType<typeof painted>>, name: string) {
  expect(form.height, `${name}: the mark is painted`).toBeGreaterThan(30);
  expect(Math.abs(form.top - form.foot), `${name}: as wide at the top as at the foot`).toBeLessThan(0.1);
  expect(form.middle, `${name}: widest in the middle`).toBeGreaterThan(form.top + 0.15);
}

for (const [dir, word] of Object.entries(DIRS)) {
  test(`ErrorStateIsATriangle: ${dir}, and every other colour is round`, async ({ page }) => {
    await load(page, '/blank');
    for (const [size, attrs] of Object.entries(SIZES)) {
      await show(page, mark(`color="error" ${attrs}`, dir));
      const error = await painted(page);
      expectTriangle(error, `error, ${size}`);
      for (const color of ROUND) {
        await show(page, mark(`${color && `color="${color}"`} ${attrs}`, dir));
        const dot = await painted(page);
        expectRound(dot, `${color || 'no colour'}, ${size}`);
        expect(error.height, `error, ${size}: larger than a dot, so that it does not look weaker`).toBeGreaterThan(dot.height);
      }
    }
  });

  test(`ErrorStateKeepsItsPlace: ${dir}`, async ({ page }) => {
    await load(page, '/blank');
    for (const [size, attrs] of Object.entries(SIZES)) {
      for (const pulse of ['', 'pulse']) {
        const place = async (color: string) => {
          await show(page, `<void-table aria-label="Stations"><table dir="${dir}"><tbody><tr><td>Troll</td><td><void-state color="${color}" ${attrs} ${pulse}>${word}</void-state></td></tr></tbody></table></void-table>`);
          return page.evaluate(() => {
            const range = document.createRange();
            range.selectNodeContents(document.querySelector('void-state')!);
            const { left, right, top, bottom } = range.getBoundingClientRect();
            return { left, right, top, bottom, row: document.querySelector('tr')!.getBoundingClientRect().height };
          });
        };
        expect(await place('error'), `${size} ${pulse}`).toEqual(await place('success'));
      }
    }
  });
}

test('ErrorStatePulses: a ring grows out of the triangle, which stays', async ({ page }) => {
  await load(page, '/blank');
  /** Pixels that are not the page's colour, with the animation held at a moment of its 1.6s. */
  const inked = async (attrs: string, moment: number) => {
    await show(page, mark(attrs));
    await page.evaluate((moment) => {
      for (const animation of document.getAnimations()) {
        animation.pause();
        animation.currentTime = moment;
      }
      return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    }, moment);
    const picture = (await page.locator('#shot').screenshot({ animations: 'allow' })).toString('base64');
    return page.evaluate(async (picture) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob());
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
      let count = 0;
      for (let i = 0; i < data.length; i += 4) if ([0, 1, 2].some((c) => Math.abs(data[i + c]! - data[8 + c]!) > 6)) count++;
      return count;
    }, picture);
  };
  for (const size of Object.values(SIZES)) {
    const still = await inked(`color="error" ${size}`, 0);
    expect(await inked(`color="error" pulse ${size}`, 500), 'with its ring').toBeGreaterThan(still * 1.8);
    expectTriangle(await painted(page), 'inside its ring');
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await show(page, mark('color="error" pulse'));
  expect(await page.evaluate(() => document.getAnimations().length), 'no ring with reduced motion').toBe(0);
  expectTriangle(await painted(page), 'reduced motion');
});

test('ErrorStateStandsOut: 3:1 against the page in every theme and skin, dark and light', async ({ page }) => {
  await load(page, '/blank');
  for (const { attr, value } of LOOKS) {
    if (attr) await page.addStyleTag({ content: readFileSync(join(DIST, attr === 'data-void-skin' ? 'skins' : 'themes', `${value}.css`), 'utf8') });
  }
  await show(page, mark('color="error"'));
  for (const { name, attr, value } of LOOKS) {
    for (const scheme of ['dark', 'light']) {
      await page.evaluate(([attr, value, scheme]) => {
        const root = document.documentElement;
        root.removeAttribute('data-void-theme');
        root.removeAttribute('data-void-skin');
        root.dataset.theme = scheme;
        if (attr) root.setAttribute(attr, value!);
      }, [attr, value, scheme]);
      const form = await painted(page);
      expectTriangle(form, `${name}, ${scheme}`);
      expect.soft(form.contrast, `${name}, ${scheme}`).toBeGreaterThanOrEqual(3);
    }
  }
});

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`forced colours, ${colorScheme}`, () => {
    test.use({ forcedColors: 'active', colorScheme });
    test.skip(({ browserName }) => browserName === 'webkit', 'emulated forced colours repaint nothing in WebKit');

    test('ErrorStateIsATriangle: in forced colours', async ({ page }) => {
      await load(page, '/blank');
      for (const pulse of ['', 'pulse']) {
        await show(page, mark(`color="error" ${pulse}`));
        const form = await painted(page);
        expectTriangle(form, `error ${pulse}`);
        expect(form.contrast, `error ${pulse}`).toBeGreaterThanOrEqual(3);
        await show(page, mark(`color="success" ${pulse}`));
        expectRound(await painted(page), `success ${pulse}`);
      }
    });
  });
}
