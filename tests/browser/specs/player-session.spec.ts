// SPDX-License-Identifier: MIT
//
// <void-player fullscreen="lightbox">: on a device with hover the browser's full screen of the video becomes the
// lightbox (`nofullscreen` in `controlslist`, and an entered full screen left at once where an engine ignores it), on a
// touch device without hover it stays the browser's. <void-player media-session>: the page's Media Session is claimed
// only while a participating player plays or waits for the session's play, and handed back as soon as none does.
import { test, expect, load, settle, type Page } from '../helpers/test';

const controlsList = (page: Page, id: string) => page.evaluate((id) => document.getElementById(id)!.getAttribute('controlslist'), id);
const isOpen = (page: Page, id: string) => page.evaluate((id) => (document.getElementById(id) as any).open as boolean, id);
const ready = (page: Page, id: string) =>
  expect.poll(() => page.evaluate((id) => (document.getElementById(id) as HTMLMediaElement).readyState, id), { message: `${id} loaded` }).toBeGreaterThanOrEqual(2);

test.describe('void-player fullscreen="lightbox"', () => {
  test('a desktop: nofullscreen beside the author\'s tokens, taken back only when it is the player\'s own', async ({ page }) => {
    await load(page, '/player-session');
    expect(await controlsList(page, 'fs-video')).toBe('nodownload nofullscreen');
    expect(await controlsList(page, 'fs-own-video')).toBe('nofullscreen');
    // The engines that have the property read the same tokens.
    expect(await page.evaluate(() => {
      const v = document.getElementById('fs-video') as HTMLVideoElement & { controlsList?: DOMTokenList };
      return v.controlsList ? v.controlsList.contains('nofullscreen') && v.controlsList.contains('nodownload') : true;
    })).toBe(true);
    await page.evaluate(() => {
      for (const id of ['fs', 'fs-own']) (document.getElementById(id) as any).fullscreen = 'native';
    });
    await settle(page);
    expect(await controlsList(page, 'fs-video')).toBe('nodownload');
    expect(await controlsList(page, 'fs-own-video')).toBe('nofullscreen');
    await page.evaluate(() => ((document.getElementById('fs') as any).fullscreen = 'lightbox'));
    await settle(page);
    expect(await controlsList(page, 'fs-video')).toBe('nodownload nofullscreen');
    // Taken out of the page: the video is left as the author wrote it.
    await page.evaluate(() => {
      const player = document.getElementById('fs')!;
      (window as any).__video = player.querySelector('video');
      player.remove();
    });
    expect(await page.evaluate(() => (window as any).__video.getAttribute('controlslist'))).toBe('nodownload');
  });

  test('an older WebKit\'s webkitbeginfullscreen is left at once and opens the lightbox, as from its button', async ({ page }) => {
    await load(page, '/player-session');
    await page.evaluate(() => {
      const log: string[] = ((window as any).__log = []);
      const player = document.getElementById('fs')!;
      const video = document.getElementById('fs-video') as any;
      video.webkitExitFullscreen = () => log.push('video-exit');
      (document as any).webkitExitFullscreen = () => log.push('doc-exit');
      for (const type of ['void-open', 'void-show']) player.addEventListener(type, (e) => log.push(`${type}:${(e as CustomEvent).detail.reason}`));
      video.dispatchEvent(new Event('webkitbeginfullscreen'));
    });
    await expect.poll(() => isOpen(page, 'fs')).toBe(true);
    await settle(page);
    await expect(page.locator('#fs > .void-lightbox-viewer #fs-video')).toBeVisible();
    expect(await page.evaluate(() => (window as any).__log)).toEqual(['doc-exit', 'video-exit', 'void-open:trigger', 'void-show:trigger']);
  });

  test('a fullscreenchange that put the video in full screen calls exitFullscreen and opens the lightbox once', async ({ page }) => {
    await load(page, '/player-session');
    await page.evaluate(() => {
      const log: string[] = ((window as any).__log = []);
      const player = document.getElementById('fs')!;
      const video = document.getElementById('fs-video')!;
      let element: Element | null = video;
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => element });
      document.exitFullscreen = () => {
        log.push('exit');
        element = null;
        return Promise.resolve();
      };
      player.addEventListener('void-open', (e) => log.push(`void-open:${(e as CustomEvent).detail.reason}`));
      // Heard on the element and again on the document.
      video.dispatchEvent(new Event('fullscreenchange', { bubbles: true }));
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    await expect.poll(() => isOpen(page, 'fs')).toBe(true);
    expect(await page.evaluate(() => (window as any).__log)).toEqual(['exit', 'void-open:trigger']);
  });

  test('a fullscreenchange of something else, or a leaving one, opens nothing', async ({ page }) => {
    await load(page, '/player-session');
    await page.evaluate(() => {
      const other = document.createElement('div');
      document.body.append(other);
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => other });
      document.exitFullscreen = () => Promise.resolve();
      document.dispatchEvent(new Event('fullscreenchange'));
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => null });
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    await settle(page);
    expect(await isOpen(page, 'fs')).toBe(false);
  });
});

test.describe('void-player fullscreen="lightbox" on a touch device without hover', () => {
  test.use({ hasTouch: true, isMobile: true });
  test('keeps the browser\'s own full screen', async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', 'Firefox has no isMobile emulation');
    await load(page, '/player-session');
    expect(await page.evaluate(() => matchMedia('(hover: none) and (pointer: coarse)').matches)).toBe(true);
    expect(await controlsList(page, 'fs-video')).toBe('nodownload');
    await page.evaluate(() => document.getElementById('fs-video')!.dispatchEvent(new Event('webkitbeginfullscreen')));
    await settle(page);
    expect(await isOpen(page, 'fs')).toBe(false);
  });
});

test.describe('void-player media-session', () => {
  test.beforeEach(async ({ page, browserName }) => {
    // Every handler the page sets is kept, so the test can act as the operating system's controls.
    await page.addInitScript(() => {
      if (typeof MediaSession === 'undefined') return;
      const handlers: Record<string, unknown> = ((window as any).__handlers = {});
      const set = MediaSession.prototype.setActionHandler;
      MediaSession.prototype.setActionHandler = function (action: MediaSessionAction, fn: MediaSessionActionHandler | null) {
        handlers[action] = fn;
        set.call(this, action, fn);
      };
      // WebKit's getter reports its own view of what plays; what the page wrote is what is tested.
      const state = Object.getOwnPropertyDescriptor(MediaSession.prototype, 'playbackState')!;
      (window as any).__state = 'none';
      Object.defineProperty(MediaSession.prototype, 'playbackState', {
        configurable: true,
        get() {
          return state.get!.call(this);
        },
        set(value: MediaSessionPlaybackState) {
          (window as any).__state = value;
          state.set!.call(this, value);
        },
      });
    });
    await load(page, '/player-session');
    test.skip(!(await page.evaluate(() => 'mediaSession' in navigator)), `${browserName} has no Media Session`);
    for (const id of ['a-audio', 'b-video', 'plain-audio']) await ready(page, id);
  });

  const session = (page: Page) =>
    page.evaluate(() => {
      const ms = navigator.mediaSession;
      const h = (window as any).__handlers as Record<string, unknown>;
      return {
        state: (window as any).__state as string,
        title: ms.metadata?.title ?? null,
        handlers: ['play', 'pause', 'stop'].filter((a) => typeof h[a] === 'function'),
      };
    });
  const action = (page: Page, name: 'play' | 'pause' | 'stop') =>
    page.evaluate((name) => ((window as any).__handlers[name] as (d: object) => void)({ action: name }), name);
  const play = (page: Page, id: string) => page.evaluate((id) => (document.getElementById(id) as HTMLMediaElement).play(), id);
  const pause = (page: Page, id: string) => page.evaluate((id) => (document.getElementById(id) as HTMLMediaElement).pause(), id);
  const paused = (page: Page, id: string) => page.evaluate((id) => (document.getElementById(id) as HTMLMediaElement).paused, id);
  const released = { state: 'none', title: null, handlers: [] };

  /** Plays the first player and pauses it from the session: it waits for the session's play. */
  async function waiting(page: Page): Promise<void> {
    await play(page, 'a-audio');
    await expect.poll(() => session(page)).toEqual({ state: 'playing', title: 'First recording', handlers: ['play', 'pause', 'stop'] });
    await action(page, 'pause');
    await expect.poll(() => paused(page, 'a-audio')).toBe(true);
    await expect.poll(() => session(page)).toMatchObject({ state: 'paused', title: 'First recording' });
  }

  test('claims nothing at rest, nor for a player without media-session', async ({ page }) => {
    expect(await session(page)).toEqual(released);
    await play(page, 'plain-audio');
    await expect.poll(() => paused(page, 'plain-audio')).toBe(false);
    expect(await session(page)).toEqual(released);
  });

  test('pause from the session waits, a second pause keeps waiting, play goes on', async ({ page }) => {
    await waiting(page);
    await action(page, 'pause');
    await settle(page);
    expect(await session(page)).toMatchObject({ state: 'paused' });
    await action(page, 'play');
    await expect.poll(() => paused(page, 'a-audio')).toBe(false);
    await expect.poll(() => session(page)).toMatchObject({ state: 'playing' });
  });

  test('a modifier key alone keeps the wait', async ({ page }) => {
    await waiting(page);
    await page.locator('#a-audio').focus();
    for (const key of ['Shift', 'Control', 'Alt', 'Meta']) await page.keyboard.press(key);
    await settle(page);
    expect(await session(page)).toMatchObject({ state: 'paused' });
    await action(page, 'play');
    await expect.poll(() => paused(page, 'a-audio')).toBe(false);
  });

  for (const [name, end] of [
    ['another key', async (page: Page) => { await page.locator('#a-audio').focus(); await page.keyboard.press('k'); }],
    ['a press', async (page: Page) => { await page.locator('#a').dispatchEvent('pointerdown'); }],
    ['seeking', async (page: Page) => { await page.evaluate(() => ((document.getElementById('a-audio') as HTMLMediaElement).currentTime = 0.2)); }],
    ['the session\'s stop', async (page: Page) => { await action(page, 'stop'); }],
    ['removing media-session', async (page: Page) => { await page.evaluate(() => document.getElementById('a')!.removeAttribute('media-session')); }],
    ['taking the player out', async (page: Page) => { await page.evaluate(() => document.getElementById('a')!.remove()); }],
  ] as const) {
    test(`${name} ends the wait and hands the session back`, async ({ page }) => {
      await waiting(page);
      await end(page);
      await expect.poll(() => session(page)).toEqual(released);
    });
  }

  test('a user pause and the end of the recording hand the session back', async ({ page }) => {
    await play(page, 'a-audio');
    await expect.poll(() => session(page)).toMatchObject({ state: 'playing' });
    await pause(page, 'a-audio');
    await expect.poll(() => session(page)).toEqual(released);
    await page.evaluate(() => {
      const m = document.getElementById('a-audio') as HTMLMediaElement;
      m.currentTime = Math.max(0, m.duration - 0.1);
      return m.play();
    });
    await expect.poll(() => paused(page, 'a-audio'), { timeout: 10_000 }).toBe(true);
    await expect.poll(() => session(page)).toEqual(released);
  });

  test('hands over between players: stays while one plays, names it, and only the one paused by the session goes on', async ({ page }) => {
    await play(page, 'a-audio');
    await play(page, 'b-video');
    await expect.poll(() => session(page)).toMatchObject({ state: 'playing' });
    await pause(page, 'a-audio');
    await expect.poll(() => session(page)).toMatchObject({ state: 'playing', title: 'Second recording' });
    await action(page, 'pause');
    await expect.poll(() => paused(page, 'b-video')).toBe(true);
    await action(page, 'play');
    await expect.poll(() => paused(page, 'b-video')).toBe(false);
    expect(await paused(page, 'a-audio')).toBe(true);
    await pause(page, 'b-video');
    await expect.poll(() => session(page)).toEqual(released);
  });
});
