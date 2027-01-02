// SPDX-License-Identifier: MIT
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { Page } from '@playwright/test';

/** How many pixels differ clearly between two pictures (PNG, base64); Infinity when they are not the same size. */
export const differ = (page: Page, a: string, b: string): Promise<number> =>
  page.evaluate(async (pictures) => {
    const [one, two] = await Promise.all(pictures.map(async (data) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'image/png' }));
      const ctx = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height }).getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      return { width: bitmap.width, height: bitmap.height, data: ctx.getImageData(0, 0, bitmap.width, bitmap.height).data };
    }));
    if (one.width !== two.width || one.height !== two.height) return Infinity;
    let n = 0;
    for (let i = 0; i < one.data.length; i += 4) if (Math.abs(one.data[i] - two.data[i]) > 48) n++;
    return n;
  }, [a, b]);

/** One sign, or several with less than two pixels between them: the middle of its ink, in device pixels, and how much there is. */
export interface Ink {
  x: number;
  y: number;
  amount: number;
}

/**
 * Where the ink of a picture (PNG) is, from left to right. Ink is what differs from the most common colour, weighted
 * by how much: smoothing that falls on other pixels hardly changes the middle or the amount; a sign that moved or was
 * cut off does.
 */
export const inkOf = (page: Page, picture: Buffer): Promise<Ink[]> =>
  page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'image/png' }));
    const { width, height } = bitmap;
    const ctx = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    const px = ctx.getImageData(0, 0, width, height).data;
    const seen = new Map<string, number>();
    for (let i = 0; i < px.length; i += 4) {
      const colour = `${px[i]},${px[i + 1]},${px[i + 2]}`;
      seen.set(colour, (seen.get(colour) ?? 0) + 1);
    }
    const ground = [...seen].sort((a, b) => b[1] - a[1])[0]![0].split(',').map(Number);
    const signs: { x: number; y: number; amount: number }[] = [];
    let last = -Infinity;
    for (let x = 0; x < width; x++) {
      let [amount, down] = [0, 0];
      for (let y = 0; y < height; y++) {
        const i = (y * width + x) * 4;
        const ink = Math.abs(px[i]! - ground[0]!) + Math.abs(px[i + 1]! - ground[1]!) + Math.abs(px[i + 2]! - ground[2]!);
        amount += ink;
        down += ink * (y + 0.5);
      }
      if (!amount) continue;
      if (x - last > 2) signs.push({ x: 0, y: 0, amount: 0 });
      last = x;
      const sign = signs.at(-1)!;
      sign.x += amount * (x + 0.5);
      sign.y += down;
      sign.amount += amount;
    }
    return signs.map(({ x, y, amount }) => ({ x: x / amount, y: y / amount, amount }));
  }, picture.toString('base64'));

const themeFont = (start: string): string => {
  const dir = join(import.meta.dirname, '../../../packages/theme/dist/fonts');
  return join(dir, readdirSync(dir).find((f) => f.startsWith(start) && f.endsWith('.woff2'))!);
};
const require = createRequire(import.meta.url);

/** Typefaces by the family name a page uses: the two the theme names, and two whose scripts join their letters. */
const FONTS = {
  Inter: () => themeFont('inter-latin-wght-normal'),
  'JetBrains Mono': () => themeFont('jetbrains-mono-latin-wght-normal'),
  'Noto Naskh Arabic': () => require.resolve('@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-400-normal.woff2'),
  'Noto Sans Devanagari': () => require.resolve('@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-400-normal.woff2'),
};

/** Loads typefaces into the page as bytes, which a strict Content-Security-Policy allows too. */
export async function loadFonts(page: Page, ...families: (keyof typeof FONTS)[]): Promise<void> {
  await page.evaluate(async (fonts) => {
    for (const [family, data, weight] of fonts) {
      const face = new FontFace(family, Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), { weight });
      document.fonts.add(await face.load());
    }
    await document.fonts.ready;
  }, families.map((f) => [f, readFileSync(FONTS[f]()).toString('base64'), f.startsWith('Noto') ? '400' : '100 900']));
}

/** The colours (red, green, blue) at some places of a picture (PNG), each given as shares of its width and height. */
export const coloursAt = (page: Page, picture: Buffer, places: [number, number][]): Promise<number[][]> =>
  page.evaluate(async ({ data, places }) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'image/png' }));
    const ctx = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height }).getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    return places.map(([x, y]) => [...ctx.getImageData(Math.floor(x * (bitmap.width - 1)), Math.floor(y * (bitmap.height - 1)), 1, 1).data.slice(0, 3)]);
  }, { data: picture.toString('base64'), places });
