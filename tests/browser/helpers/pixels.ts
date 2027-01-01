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
