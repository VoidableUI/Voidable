// SPDX-License-Identifier: MIT
//
// <void-player lightbox>: the picture of a video that is moved into the lightbox while it plays. An engine without
// `Element.moveBefore` (WebKit) takes the element out of the page and puts it back, which may disturb the video sink:
// the clock would run on over a black or frozen frame. So the clock and the picture are both checked, before, in and
// after the lightbox: the picture as the video hands it to a canvas, and as the browser paints it. The page has one
// video, so only one decodes.
//
// Not checked, because it is the engine's: once a video that has played gets a new box (moved, or only hidden and shown
// again with `display: none`), WebKitGTK keeps its `readyState` at 2 while it plays on. It fires `waiting` with no
// `playing` after it, and the promise of `play()` stays pending until the video is loaded again. Pausing it round the
// move does not help. So the promise is not awaited here.
import { test, expect, load, settle, expectAnimationsDone, expectPerceivable, type Page } from '../helpers/test';

const isOpen = (page: Page) => page.evaluate(() => (document.getElementById('clip') as any).open as boolean);
const parentOf = (page: Page) =>
  page.evaluate(() => {
    const p = document.getElementById('clip-video')!.parentElement!;
    return p.id || p.className;
  });

type Picture = { contrast: number; pixels: string };

/** The video's clock, and its current frame drawn to a canvas: the range of brightness in it, and its pixels. */
const frame = (page: Page) =>
  page.evaluate(() => {
    const m = document.getElementById('clip-video') as HTMLVideoElement;
    return { time: m.currentTime, paused: m.paused, ...((window as any).__picture(m) as Picture) };
  });

/** Seconds played from one time to a later one: the clip is ten seconds long and starts over. */
const played = (from: number, to: number) => (to - from + 10) % 10;

/** The middle of the video as the browser paints it on the page, clear of the button in its corner. */
async function painted(page: Page): Promise<Picture> {
  const b = (await page.locator('#clip-video').boundingBox())!;
  const clip = { x: b.x + b.width / 4, y: b.y + b.height / 4, width: b.width / 2, height: b.height / 2 };
  const shot = (await page.screenshot({ clip })).toString('base64');
  return page.evaluate(async (shot) => {
    const image = new Image();
    image.src = `data:image/png;base64,${shot}`;
    await image.decode();
    return (window as any).__picture(image) as Picture;
  }, shot);
}

/** Playing is asked for, not awaited (see the top of the file). */
const play = (page: Page) =>
  page.evaluate(() => {
    (document.getElementById('clip-video') as HTMLVideoElement).play().catch(() => {});
  });

/** The video plays, and shows it: the clock advances, no frame is blank and the picture changes. */
async function expectPlaying(page: Page, where: string): Promise<void> {
  const first = await frame(page);
  const firstPainted = await painted(page);
  expect(first.contrast, `${where}: the frame has a picture`).toBeGreaterThan(50);
  expect(firstPainted.contrast, `${where}: the painted frame has a picture`).toBeGreaterThan(50);
  await expect.poll(async () => played(first.time, (await frame(page)).time), { message: `${where}: the time advances` }).toBeGreaterThan(0.3);
  await expect.poll(async () => (await frame(page)).pixels !== first.pixels, { message: `${where}: the picture changes` }).toBe(true);
  await expect.poll(async () => (await painted(page)).pixels !== firstPainted.pixels, { message: `${where}: the painted picture changes` }).toBe(true);
  const last = await frame(page);
  expect(last.contrast, `${where}: a later frame has a picture`).toBeGreaterThan(50);
  expect(last.paused, `${where}: it plays`).toBe(false);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).__picture = (source: CanvasImageSource): Picture => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 36 });
      const context = canvas.getContext('2d')!;
      context.drawImage(source, 0, 0, 64, 36);
      const { data } = context.getImageData(0, 0, 64, 36);
      let min = 255;
      let max = 0;
      for (let i = 0; i < data.length; i += 4) {
        const light = (data[i] + data[i + 1] + data[i + 2]) / 3;
        min = Math.min(min, light);
        max = Math.max(max, light);
      }
      return { contrast: max - min, pixels: Array.from(data).join() };
    };
  });
});

test('a video moved into the lightbox while it plays goes on playing with its picture, and plays again on the page', async ({ page }) => {
  await load(page, '/player-lightbox-playing');
  await play(page);
  await expect.poll(async () => (await frame(page)).time).toBeGreaterThan(0.5);
  await expectPlaying(page, 'on the page');

  const before = await frame(page);
  await page.getByRole('button', { name: 'Expand video: Moving clip' }).click();
  const viewer = page.locator('#clip > .void-lightbox-viewer');
  await expectPerceivable(viewer);
  await expectAnimationsDone(viewer);
  expect(await parentOf(page)).toBe('void-lightbox-viewer-content');
  expect(played(before.time, (await frame(page)).time), 'it went on from its place').toBeLessThan(5);
  await expectPlaying(page, 'in the lightbox');

  // Closing pauses it: nothing plays on unasked. Its place and picture are kept, and it can be played on.
  const shown = await frame(page);
  await page.keyboard.press('Escape');
  await expect.poll(() => isOpen(page)).toBe(false);
  await settle(page);
  expect(await parentOf(page)).toBe('clip');
  const back = await frame(page);
  expect(back.paused, 'paused on the page').toBe(true);
  expect(played(shown.time, back.time), 'it kept its place').toBeLessThan(5);
  expect(back.contrast, 'the paused frame has a picture').toBeGreaterThan(50);
  expect((await painted(page)).contrast, 'the paused video is painted').toBeGreaterThan(50);
  await play(page);
  await expectPlaying(page, 'back on the page');
});
