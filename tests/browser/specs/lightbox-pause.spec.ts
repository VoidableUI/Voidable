// SPDX-License-Identifier: MIT
//
// A video stops when its lightbox closes, in a <void-player> and written straight into a <void-lightbox>, and stays
// stopped. WebKit undoes a pause made during a seek: when the seek ends the video plays on, without a call of its
// `play()`. That happens in some closes only, so here the test does what the engine does, in every engine: it starts
// the video past the element's own `play()`. player-lightbox-playing.spec.ts closes a lightbox during a real seek.
import { test, expect, load, settle, type Page } from '../helpers/test';

const paused = (page: Page, id: string) => page.evaluate((id) => (document.getElementById(`${id}-video`) as HTMLVideoElement).paused, id);

/** Opens the lightbox, plays the video in it, and closes it while the video seeks. */
async function closeWhileSeeking(page: Page, id: string): Promise<void> {
  await page.evaluate((id) => ((document.getElementById(id) as any).open = true), id);
  await settle(page);
  await page.evaluate((id) => {
    (document.getElementById(`${id}-video`) as HTMLVideoElement).play().catch(() => {});
  }, id);
  await expect.poll(() => page.evaluate((id) => (document.getElementById(`${id}-video`) as HTMLVideoElement).currentTime, id)).toBeGreaterThan(0);
  expect(await paused(page, id), 'it plays in the lightbox').toBe(false);
  await page.evaluate((id) => {
    (document.getElementById(`${id}-video`) as HTMLVideoElement).currentTime = 3;
    (document.getElementById(id) as any).open = false;
  }, id);
  await settle(page);
  expect(await paused(page, id), 'closing pauses it').toBe(true);
}

/** Starts the video and says whether it is paused once its `play` event has been heard by everyone. */
const start = (page: Page, id: string, by: 'engine' | 'page') =>
  page.evaluate(
    ([id, by]) =>
      new Promise<boolean>((done) => {
        const m = document.getElementById(`${id}-video`) as HTMLVideoElement;
        m.addEventListener('play', () => queueMicrotask(() => done(m.paused)), { once: true });
        (by === 'engine' ? HTMLMediaElement.prototype.play.call(m) : m.play()).catch(() => {});
      }),
    [id, by] as const,
  );

for (const [id, name] of [['player', 'a <void-player>'], ['plain', 'a <void-lightbox>']]) {
  test(`the video of ${name} closed while it seeks stays paused when the engine starts it again`, async ({ page }) => {
    await load(page, '/lightbox-pause');
    await closeWhileSeeking(page, id);
    // It can come back more than once.
    expect(await start(page, id, 'engine'), 'paused again').toBe(true);
    expect(await start(page, id, 'engine'), 'and again').toBe(true);
  });

  test(`the video of ${name} plays when the page asks for it right after the lightbox closed`, async ({ page }) => {
    await load(page, '/lightbox-pause');
    await closeWhileSeeking(page, id);
    expect(await start(page, id, 'page')).toBe(false);
    await settle(page);
    expect(await paused(page, id)).toBe(false);
    expect(await page.evaluate((id) => Object.hasOwn(document.getElementById(`${id}-video`)!, 'play'), id), 'its own play() is back').toBe(false);
  });
}

test('the video plays when the user starts it on its own controls right after the lightbox closed', async ({ page }) => {
  await load(page, '/lightbox-pause');
  await closeWhileSeeking(page, 'player');
  // The native controls start it past its play() too: the focus on them says that it was the user.
  await page.evaluate(() => {
    const m = document.getElementById('player-video') as HTMLVideoElement;
    m.controls = true;
    m.tabIndex = 0;
    m.focus();
  });
  expect(await start(page, 'player', 'engine')).toBe(false);
});
