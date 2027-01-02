// SPDX-License-Identifier: MIT
//
// Whether the ends of a box are drawn square or round, read from a screenshot.
import type { Page } from '@playwright/test';

export type Box = { x: number; y: number; width: number; height: number };

/** Whether each end of a box is square: its corner pixel has the colour of the pixel halfway down that edge. */
export async function squareEnds(page: Page, clip: Box): Promise<{ left: boolean; right: boolean }> {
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
