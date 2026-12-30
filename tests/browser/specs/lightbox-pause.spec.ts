// SPDX-License-Identifier: MIT
//
// A video stops when its lightbox closes, in a <void-player> and written straight into a <void-lightbox>, as an <audio>
// does there, and stays stopped, unless the page plays it again: a play() in `void-hide` lasts, on every way out. WebKit undoes a pause made during a seek: when the seek ends the video plays on, without a call of its
// `play()`. That happens in some closes only, so here the test does what the engine does, in every engine: it starts
// the video past the element's own `play()`. player-lightbox-playing.spec.ts closes a lightbox during a real seek.
import { test, expect, load, settle, type Page } from '../helpers/test';

const paused = (page: Page, id: string) => page.evaluate((id) => (document.getElementById(`${id}-media`) as HTMLMediaElement).paused, id);

const viewer = (page: Page, id: string) => page.locator(`#${id} > .void-lightbox-viewer`);

const WAYS_OUT: [string, (page: Page, id: string) => Promise<void>][] = [
  ['Escape', (page) => page.keyboard.press('Escape')],
  ['the close button', (page, id) => viewer(page, id).locator('.void-lightbox-viewer-close').click()],
  ['open = false', (page, id) => page.evaluate((id) => void ((document.getElementById(id) as any).open = false), id)],
  ['browsing away', (page, id) => viewer(page, id).locator(`.void-lightbox-viewer-${id === 'sound' ? 'previous' : 'next'}`).click()],
];

/**
 * Opens the lightbox with its button and plays what is in it, with its sound: the press allows that, and WebKit stops
 * the clock of a muted video that is not on the page, which the content of a closed <void-lightbox> is not.
 */
async function playInLightbox(page: Page, id: string): Promise<void> {
  await page.locator(id === 'player' ? '#player > .void-player-open' : `#${id} > void-lightbox-trigger > button`).click();
  await settle(page);
  await page.evaluate((id) => {
    const m = document.getElementById(`${id}-media`) as HTMLMediaElement;
    m.muted = false;
    m.play().catch(() => {});
  }, id);
  await expect.poll(() => page.evaluate((id) => (document.getElementById(`${id}-media`) as HTMLMediaElement).currentTime, id)).toBeGreaterThan(0);
  expect(await paused(page, id), 'it plays in the lightbox').toBe(false);
}

/** Closes the lightbox while the video in it seeks. */
async function closeWhileSeeking(page: Page, id: string): Promise<void> {
  await playInLightbox(page, id);
  await page.evaluate((id) => {
    (document.getElementById(`${id}-media`) as HTMLMediaElement).currentTime = 3;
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
        const m = document.getElementById(`${id}-media`) as HTMLMediaElement;
        m.addEventListener('play', () => queueMicrotask(() => done(m.paused)), { once: true });
        (by === 'engine' ? HTMLMediaElement.prototype.play.call(m) : m.play()).catch(() => {});
      }),
    [id, by] as const,
  );

for (const [id, name] of [['player', 'the video of a <void-player>'], ['plain', 'the video of a <void-lightbox>'], ['sound', 'the audio of a <void-lightbox>']]) {
  test(`${name} closed while it seeks stays paused when the engine starts it again`, async ({ page }) => {
    await load(page, '/lightbox-pause');
    await closeWhileSeeking(page, id);
    // It can come back more than once.
    expect(await start(page, id, 'engine'), 'paused again').toBe(true);
    expect(await start(page, id, 'engine'), 'and again').toBe(true);
  });

  test(`${name} plays when the page asks for it right after the lightbox closed`, async ({ page }) => {
    await load(page, '/lightbox-pause');
    await closeWhileSeeking(page, id);
    expect(await start(page, id, 'page')).toBe(false);
    await settle(page);
    expect(await paused(page, id)).toBe(false);
    expect(await page.evaluate((id) => Object.hasOwn(document.getElementById(`${id}-media`)!, 'play'), id), 'its own play() is back').toBe(false);
  });

  for (const [way, leave] of WAYS_OUT) {
    test(`${name} is paused once, before void-hide, and a play() there lasts: ${way}`, async ({ page }) => {
      await load(page, '/lightbox-pause');
      await playInLightbox(page, id);
      await page.evaluate((id) => {
        const m = document.getElementById(`${id}-media`) as HTMLMediaElement;
        const log: string[] = ((window as any).__log = []);
        const pause = m.pause.bind(m);
        m.pause = () => {
          log.push('pause');
          pause();
        };
        document.getElementById(id)!.addEventListener('void-hide', () => {
          log.push(`void-hide ${m.paused ? 'paused' : 'playing'}`);
          m.play().catch((e) => log.push(String(e)));
        });
      }, id);
      await leave(page, id);
      await expect.poll(() => page.evaluate(() => (window as any).__log.length)).toBeGreaterThan(1);
      await settle(page);
      const at = await page.evaluate((id) => (document.getElementById(`${id}-media`) as HTMLMediaElement).currentTime, id);
      // The clock moves on, so it really plays (it may start over: the media loops).
      await expect.poll(() => page.evaluate((id) => (document.getElementById(`${id}-media`) as HTMLMediaElement).currentTime, id)).not.toBe(at);
      expect(await paused(page, id), 'it plays').toBe(false);
      expect(await page.evaluate(() => (window as any).__log)).toEqual(['pause', 'void-hide paused']);
    });
  }

  test(`${name} plays on when a listener of void-close keeps the lightbox open`, async ({ page }) => {
    await load(page, '/lightbox-pause');
    await playInLightbox(page, id);
    await page.evaluate((id) => {
      const el = document.getElementById(id)!;
      const log: string[] = ((window as any).__log = []);
      el.addEventListener('void-close', (e) => {
        e.preventDefault();
        log.push('void-close');
      });
      for (const type of ['void-hide', 'pause']) el.addEventListener(type, () => log.push(type), true);
    }, id);
    await viewer(page, id).locator('.void-lightbox-viewer-close').click();
    await settle(page);
    expect(await page.evaluate(() => (window as any).__log)).toEqual(['void-close']);
    expect(await paused(page, id)).toBe(false);
  });
}

test('the video plays when the user starts it on its own controls right after the lightbox closed', async ({ page }) => {
  await load(page, '/lightbox-pause');
  await closeWhileSeeking(page, 'player');
  // The native controls start it past its play() too: the focus on them says that it was the user.
  await page.evaluate(() => {
    const m = document.getElementById('player-media') as HTMLMediaElement;
    m.controls = true;
    m.tabIndex = 0;
    m.focus();
  });
  expect(await start(page, 'player', 'engine')).toBe(false);
});
