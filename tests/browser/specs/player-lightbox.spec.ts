// SPDX-License-Identifier: MIT
//
// <void-player lightbox>: a video shown large in the lightbox of <void-image>, alone and in a gallery with images,
// documents and other videos. The video plays inline, opens from its own button or from code, moves into the
// lightbox and back without losing its place, pauses when it leaves the show, keeps reporting expired links and
// seeking by `seek-step` while another element's lightbox has it, and fits the stage whole, 16:9 or 9:16.
import { test, expect, load, settle, expectAnimationsDone, expectPerceivable, type Page } from '../helpers/test';

const viewer = (page: Page, id: string) => page.locator(`#${id} > .void-lightbox-viewer`);
const parentOf = (page: Page, id: string) =>
  page.evaluate((id) => {
    const p = document.getElementById(id)!.parentElement!;
    return p.id || p.className;
  }, id);
const video = (page: Page, id: string) =>
  page.evaluate((id) => {
    const m = document.getElementById(id) as HTMLVideoElement;
    return { time: m.currentTime, paused: m.paused, ready: m.readyState, src: m.currentSrc.split('?')[1] ?? '' };
  }, id);
/** Runs `code` with the video as `m`. */
const media = (page: Page, id: string, code: string) => page.evaluate(([id, code]) => new Function('m', code)(document.getElementById(id)), [id, code] as const);
const ready = (page: Page, id: string) => expect.poll(async () => (await video(page, id)).ready, { message: `${id} loaded` }).toBeGreaterThanOrEqual(1);
const events = (page: Page) => page.evaluate(() => (window as any).__events.splice(0) as string[]);
const open = (page: Page, id: string) => page.evaluate((id) => (document.getElementById(id) as any).open as boolean, id);

/**
 * Records where the video is each time it is paused from code. It has to be in the lightbox still: WebKit starts a video
 * again a moment after it was moved while playing, also when it was paused right after the move.
 */
const recordPauses = (page: Page, id: string) =>
  page.evaluate((id) => {
    const m = document.getElementById(id) as HTMLVideoElement;
    const log: string[] = ((window as any).__pauses = []);
    m.pause = () => {
      log.push(m.parentElement!.id || m.parentElement!.className);
      HTMLMediaElement.prototype.pause.call(m);
    };
  }, id);
const pauses = (page: Page) => page.evaluate(() => (window as any).__pauses as string[]);

async function opened(page: Page, id: string): Promise<void> {
  await expectPerceivable(viewer(page, id));
  await expectAnimationsDone(viewer(page, id));
  await settle(page);
}

async function record(page: Page): Promise<void> {
  await page.evaluate(() => {
    const log: string[] = ((window as any).__events = []);
    for (const el of document.querySelectorAll('void-player, void-image, void-lightbox')) {
      for (const type of ['void-open', 'void-close', 'void-show', 'void-hide', 'void-download', 'void-expire']) {
        el.addEventListener(type, (e) => {
          const d = (e as CustomEvent).detail ?? {};
          log.push(`${el.id}:${type}:${d.reason ?? d.href?.split('/').pop() ?? ''}`);
        });
      }
    }
  });
}

test.describe('void-player with a lightbox', () => {
  test.beforeEach(async ({ page }) => {
    await load(page, '/player-lightbox');
    await record(page);
  });

  test('plays where it is: its header and caption are not on the page, an audio player gets no button', async ({ page }) => {
    await ready(page, 'solo-video');
    await expect(page.locator('#solo-video')).toBeVisible();
    for (const id of ['solo-header', 'solo-caption', 'v1-header', 'v1-caption']) await expect(page.locator(`#${id}`)).toBeHidden();
    const button = page.getByRole('button', { name: 'Expand video: Release walkthrough' });
    await expect(button).toBeVisible();
    await expect(button).toHaveAttribute('aria-haspopup', 'dialog');
    await expect(page.locator('#sound > .void-player-open')).toHaveCount(0);
    // A press on the video is the video's: it plays, nothing opens.
    const box = (await page.locator('#solo-video').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 3);
    await settle(page);
    expect(await open(page, 'solo')).toBe(false);
    expect(await parentOf(page, 'solo-video')).toBe('solo');
    // The button sits at the top end of the frame, inside it.
    const b = (await button.boundingBox())!;
    expect(b.y - box.y).toBeLessThan(16);
    expect(box.x + box.width - (b.x + b.width)).toBeLessThan(16);
  });

  for (const from of ['v1', 'img']) {
    test(`a focused button the application removes from the caption leaves the keys working, opened from ${from === 'v1' ? 'the player itself' : 'an image of its gallery'}`, async ({ page }) => {
      await page.evaluate(() => {
        const like = Object.assign(document.createElement('button'), { type: 'button', id: 'v1-like', textContent: 'Like' });
        document.getElementById('v1-caption')!.append(like);
      });
      await page.evaluate((id) => ((document.getElementById(id) as any).open = true), from);
      await opened(page, from);
      if (from === 'img') await page.keyboard.press('ArrowRight');
      const count = page.locator(`#${from} .void-lightbox-viewer-count`);
      await expect(count).toHaveText('2 / 5');
      await page.locator('#v1-like').focus();
      await expect(page.locator('#v1-like')).toBeFocused();
      await page.evaluate(() => document.getElementById('v1-like')!.remove());
      await expect(page.getByRole('button', { name: 'Close' })).toBeFocused();
      expect(await open(page, from)).toBe(true);
      await page.keyboard.press('ArrowLeft');
      await expect(count).toHaveText('1 / 5');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
    });
  }

  test('the button opens it with the video in the stage, header and caption round it; Escape puts it back', async ({ page }) => {
    await ready(page, 'solo-video');
    const before = (await page.locator('#solo').boundingBox())!;
    await page.getByRole('button', { name: 'Expand video: Release walkthrough' }).click();
    await opened(page, 'solo');
    await expect(page.getByRole('dialog')).toHaveAccessibleName('Video viewer');
    await expect(page.getByRole('button', { name: 'Close' })).toBeFocused();
    expect(await parentOf(page, 'solo-video')).toBe('void-lightbox-viewer-content');
    await expect(viewer(page, 'solo').locator('.void-lightbox-viewer-stage #solo-video')).toBeVisible();
    const [header, box, caption] = await Promise.all(['#solo-header', '#solo-video', '#solo-caption'].map(async (s) => (await page.locator(s).boundingBox())!));
    expect(header.y + header.height).toBeLessThanOrEqual(box.y);
    expect(caption.y).toBeGreaterThanOrEqual(box.y + box.height);
    // The frame on the page keeps its room while the video is away.
    const lent = (await page.locator('#solo').boundingBox())!;
    expect([Math.round(lent.width), Math.round(lent.height)]).toEqual([Math.round(before.width), Math.round(before.height)]);
    const link = page.getByRole('link', { name: 'Download video' });
    await expect(link).toHaveAttribute('href', '/files/clip.webm?save');
    await expect(link).not.toHaveAttribute('target', /.*/);
    await page.keyboard.press('Escape');
    await expect.poll(() => open(page, 'solo')).toBe(false);
    await settle(page);
    expect(await parentOf(page, 'solo-video')).toBe('solo');
    await expect(page.locator('#solo > .void-player-open')).toBeFocused();
    await expect(page.locator('#solo-header')).toBeHidden();
    expect(await events(page)).toEqual(['solo:void-open:trigger', 'solo:void-show:trigger', 'solo:void-close:escape', 'solo:void-hide:escape']);
  });

  test('opens and closes from code; a playing video goes on playing in it and pauses when it closes', async ({ page, browserName }) => {
    await ready(page, 'solo-video');
    await media(page, 'solo-video', 'm.currentTime = 2; return m.play()');
    await expect.poll(async () => (await video(page, 'solo-video')).time).toBeGreaterThan(2.1);
    await page.evaluate(() => ((document.getElementById('solo') as any).open = true));
    await opened(page, 'solo');
    expect(await parentOf(page, 'solo-video')).toBe('void-lightbox-viewer-content');
    const moved = await video(page, 'solo-video');
    // It was not loaded again: the place is kept (and with Element.moveBefore, it never stopped).
    expect(moved.time).toBeGreaterThan(2);
    if (browserName === 'chromium') expect(moved.paused).toBe(false);
    await recordPauses(page, 'solo-video');
    await page.evaluate(() => ((document.getElementById('solo') as any).open = false));
    await expect.poll(async () => (await video(page, 'solo-video')).paused).toBe(true);
    expect(await pauses(page)).toEqual(['void-lightbox-viewer-content']);
    await settle(page);
    expect(await parentOf(page, 'solo-video')).toBe('solo');
    expect((await video(page, 'solo-video')).time).toBeGreaterThan(2);
    expect(await events(page)).toEqual(['solo:void-open:api', 'solo:void-show:api', 'solo:void-close:api', 'solo:void-hide:api']);
  });

  test('a gallery of videos, an image and a document: browsing lends each its parts and pauses the one left', async ({ page }) => {
    await ready(page, 'v1-video');
    await media(page, 'v1-video', 'return m.play()');
    await page.locator('#v1 > .void-player-open').click();
    await opened(page, 'v1');
    await expect(page.locator('#v1 .void-lightbox-viewer-count')).toHaveText('2 / 5');
    await recordPauses(page, 'v1-video');
    await expect(viewer(page, 'v1').locator('#v1-header')).toBeVisible();
    await expect(viewer(page, 'v1').locator('#v1-caption')).toBeVisible();
    // The arrows on the lightbox's buttons browse.
    await page.keyboard.press('ArrowRight');
    await settle(page);
    await expect(page.locator('#v1 .void-lightbox-viewer-count')).toHaveText('3 / 5');
    expect((await video(page, 'v1-video')).paused).toBe(true);
    expect(await pauses(page)).toEqual(['void-lightbox-viewer-content']);
    expect(await parentOf(page, 'v1-video')).toBe('v1');
    expect(await parentOf(page, 'tall-video')).toBe('void-lightbox-viewer-content');
    await expect(page.locator('#v1 .void-lightbox-viewer-title')).toHaveText('Portrait clip');
    await expect(page.locator('#v1-header')).toBeHidden();
    // On to the document, the second video and back; the audio player is no part of the gallery.
    await page.keyboard.press('ArrowRight');
    await settle(page);
    await expect(viewer(page, 'v1').locator('#doc-content')).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await settle(page);
    await expect(page.locator('#v1 .void-lightbox-viewer-count')).toHaveText('5 / 5');
    expect(await parentOf(page, 'v2-video')).toBe('void-lightbox-viewer-content');
    // Without download-src the Download link is the video's own link, in a new tab, and asks the video shown first.
    const link = page.getByRole('link', { name: 'Download video' });
    await expect(link).toHaveAttribute('href', '/files/clip.webm?sig=1&v2');
    await expect(link).toHaveAttribute('target', '_blank');
    await page.evaluate(() => document.getElementById('v2')!.addEventListener('void-download', (e) => e.preventDefault(), { once: true }));
    await link.click();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await settle(page);
    await expect(page.locator('#v1 .void-lightbox-viewer-count')).toHaveText('1 / 5');
    await expect(viewer(page, 'v1').locator('.void-lightbox-viewer-stage > img')).toBeVisible();
    for (const id of ['v1-video', 'tall-video', 'v2-video']) expect(await parentOf(page, id), id).toBe(id.replace('-video', ''));
    await page.keyboard.press('Escape');
    await expect.poll(() => open(page, 'v1')).toBe(false);
    await expect(page.locator('#v1 > .void-player-open')).toBeFocused();
    expect(await events(page)).toEqual([
      'v1:void-open:trigger',
      'v1:void-show:trigger',
      'v1:void-hide:browse',
      'tall:void-show:browse',
      'tall:void-hide:browse',
      'doc:void-show:browse',
      'doc:void-hide:browse',
      'v2:void-show:browse',
      'v2:void-download:clip.webm?sig=1&v2',
      'v2:void-hide:browse',
      'doc:void-show:browse',
      'doc:void-hide:browse',
      'tall:void-show:browse',
      'tall:void-hide:browse',
      'v1:void-show:browse',
      'v1:void-hide:browse',
      'img:void-show:browse',
      'v1:void-close:escape',
      'img:void-hide:escape',
    ]);
  });

  test('on the video the arrows seek by seek-step; on the buttons they browse', async ({ page }) => {
    await ready(page, 'v1-video');
    await page.evaluate(() => ((document.getElementById('v1') as any).open = true));
    await opened(page, 'v1');
    await page.locator('#v1-video').focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await video(page, 'v1-video')).time).toBeCloseTo(5, 1);
    await page.keyboard.press('ArrowLeft');
    await expect.poll(async () => (await video(page, 'v1-video')).time).toBeCloseTo(0, 1);
    await expect(page.locator('#v1 .void-lightbox-viewer-count')).toHaveText('2 / 5');
    await page.getByRole('button', { name: 'Close' }).focus();
    await page.keyboard.press('ArrowLeft');
    await settle(page);
    await expect(page.locator('#v1 .void-lightbox-viewer-count')).toHaveText('1 / 5');
    expect((await video(page, 'v1-video')).time).toBeCloseTo(0, 1);
  });

  test('after a press on the native controls in the lightbox the arrows seek, and on the Close button they browse', async ({ page, browserName }) => {
    // Chromium keeps the focus inside its native controls after a press, and draws them the same in every engine only
    // there; the other engines leave the focus on the video.
    test.skip(browserName !== 'chromium', 'Only Chromium keeps the focus inside its native controls; their layout is per engine');
    const focus = () =>
      page.evaluate(() => {
        const m = document.getElementById('v1-video')!;
        return m.matches(':focus') ? 'media' : m.matches(':focus-within') ? 'controls' : 'outside';
      });
    const at = (t: number) =>
      media(page, 'v1-video', `m.pause(); return new Promise((done) => { m.addEventListener("seeked", () => requestAnimationFrame(() => done()), { once: true }); m.currentTime = ${t}; })`);
    const seeks = async () => {
      await at(4);
      await page.keyboard.press('ArrowRight');
      await expect.poll(async () => (await video(page, 'v1-video')).time).toBeCloseTo(9, 1);
      await page.keyboard.press('ArrowLeft');
      await expect.poll(async () => (await video(page, 'v1-video')).time).toBeCloseTo(4, 1);
      await expect(page.locator('#v1 .void-lightbox-viewer-count')).toHaveText('2 / 5');
    };
    await ready(page, 'v1-video');
    await page.evaluate(() => ((document.getElementById('v1') as any).open = true));
    await opened(page, 'v1');
    const b = (await page.locator('#v1-video').boundingBox())!;
    const play = { x: b.x + 25, y: b.y + b.height - 45 };

    await page.mouse.click(play.x, play.y);
    await expect.poll(async () => (await video(page, 'v1-video')).paused).toBe(false);
    await expect.poll(focus).toBe('media');
    await page.mouse.click(play.x, play.y);
    await expect.poll(async () => (await video(page, 'v1-video')).paused).toBe(true);
    await expect.poll(focus).toBe('media');
    await seeks();

    await page.mouse.click(b.x + 25 + (b.width - 50) * 0.3, b.y + b.height - 17);
    await expect.poll(async () => (await video(page, 'v1-video')).time).toBeLessThan(4.5);
    await expect.poll(focus).toBe('media');
    await seeks();

    await page.getByRole('button', { name: 'Close' }).focus();
    await page.keyboard.press('ArrowLeft');
    await settle(page);
    await expect(page.locator('#v1 .void-lightbox-viewer-count')).toHaveText('1 / 5');
  });

  for (const delay of [0, 50]) {
    test(`in the lightbox, the native play button plays and pauses the video on a ${delay ? 'held' : 'quick'} press, and the arrows seek afterwards`, async ({ page, browserName }) => {
      await ready(page, 'v1-video');
      await media(page, 'v1-video', 'm.muted = true');
      await page.evaluate(() => ((document.getElementById('v1') as any).open = true));
      await opened(page, 'v1');
      const b = (await page.locator('#v1-video').boundingBox())!;
      // Where each engine draws the play button: WebKit in the middle until the video plays, then in its bar.
      const first = browserName === 'webkit' ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : { x: b.x + 25, y: b.y + b.height - (browserName === 'firefox' ? 20 : 45) };
      const second = browserName === 'webkit' ? { x: b.x + 30, y: b.y + b.height - 22 } : first;
      await page.mouse.click(first.x, first.y, { delay });
      await expect.poll(async () => (await video(page, 'v1-video')).paused).toBe(false);
      await page.mouse.move(second.x, second.y);
      await page.mouse.click(second.x, second.y, { delay });
      await expect.poll(async () => (await video(page, 'v1-video')).paused).toBe(true);
      await expect.poll(() => page.evaluate(() => { const m = document.getElementById('v1-video')!; return m.matches(':focus') ? 'media' : m.matches(':focus-within') ? 'controls' : document.activeElement?.outerHTML.slice(0, 80); })).toBe('media');
      await media(page, 'v1-video', 'return new Promise((done) => { m.addEventListener("seeked", () => requestAnimationFrame(() => done()), { once: true }); m.currentTime = 4; })');
      await page.keyboard.press('ArrowRight');
      await expect.poll(async () => (await video(page, 'v1-video')).time).toBeCloseTo(9, 1);
      await page.keyboard.press('ArrowLeft');
      await expect.poll(async () => (await video(page, 'v1-video')).time).toBeCloseTo(4, 1);
      await expect(page.locator('#v1 .void-lightbox-viewer-count')).toHaveText('2 / 5');
    });
  }

  test('lent to an image\'s lightbox, the video still seeks, keeps its place on a new link and reports a failed one', async ({ page, allowPageErrors }) => {
    allowPageErrors.value = true;
    await ready(page, 'v1-video');
    await page.locator('#img > .void-image-open').click();
    await opened(page, 'img');
    await page.keyboard.press('ArrowRight');
    await settle(page);
    // The video is in the image's dialog now.
    await expect(viewer(page, 'img').locator('#v1-video')).toBeVisible();
    await page.locator('#v1-video').focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await video(page, 'v1-video')).time).toBeCloseTo(10, 0);
    // The player hears of a new place from `seeking`, which a new link drops when it comes before the event.
    await media(page, 'v1-video', 'return new Promise((done) => { m.addEventListener("seeking", () => done(), { once: true }); m.currentTime = 6; })');
    await expect.poll(async () => (await video(page, 'v1-video')).time).toBeCloseTo(6, 1);
    await media(page, 'v1-video', 'm.src = "/files/clip.webm?sig=2&v1"');
    await expect.poll(() => video(page, 'v1-video')).toMatchObject({ src: 'sig=2&v1', paused: true });
    await expect.poll(async () => (await video(page, 'v1-video')).time).toBeCloseTo(6, 1);
    await events(page);
    await media(page, 'v1-video', 'm.src = "/files/clip.webm?status=403"');
    await expect.poll(() => events(page)).toEqual(['v1:void-expire:error']);
    // Still in the gallery: Escape from the video closes the lightbox, and the video goes home.
    await page.keyboard.press('Escape');
    await expect.poll(() => open(page, 'img')).toBe(false);
    await settle(page);
    expect(await parentOf(page, 'v1-video')).toBe('v1');
  });

  test('in its own lightbox a player keeps its own video, not one lent to it by the gallery', async ({ page }) => {
    const own = () =>
      page.evaluate(() => ['v1', 'v2'].map((id) => (document.getElementById(id) as any)._media?.id ?? null));
    await ready(page, 'v2-video');
    await page.evaluate(() => ((document.getElementById('v1') as any).open = true));
    await opened(page, 'v1');
    const close = page.getByRole('button', { name: 'Close' });
    await close.focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
    await settle(page);
    await expect(page.locator('#v1 .void-lightbox-viewer-count')).toHaveText('5 / 5');
    expect(await parentOf(page, 'v2-video')).toBe('void-lightbox-viewer-content');
    expect(await own()).toEqual(['v1-video', 'v2-video']);
    // Lent to v1's viewer, v2's video seeks once, by v2's step.
    await page.locator('#v2-video').focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await video(page, 'v2-video')).time).toBeCloseTo(5, 1);
    await expect(page.locator('#v1 .void-lightbox-viewer-count')).toHaveText('5 / 5');
  });
});

test.describe('void-player and void-image in the content of an outer void-lightbox', () => {
  test.beforeEach(async ({ page }) => {
    await load(page, '/player-lightbox');
  });
  const count = (page: Page) => page.locator('#outer-a > .void-lightbox-viewer .void-lightbox-viewer-count');
  const at = (page: Page, t: number) =>
    media(page, 'nested-video', `m.pause(); return new Promise((done) => { if (Math.abs(m.currentTime - ${t}) < 0.01) return done(); m.addEventListener("seeked", () => requestAnimationFrame(() => done()), { once: true }); m.currentTime = ${t}; })`);
  const seeks = async (page: Page) => {
    await at(page, 4);
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await video(page, 'nested-video')).time).toBeCloseTo(9, 1);
    await page.keyboard.press('ArrowLeft');
    await expect.poll(async () => (await video(page, 'nested-video')).time).toBeCloseTo(4, 1);
    await expect(count(page)).toHaveText('1 / 2');
  };
  async function openOuter(page: Page): Promise<void> {
    await ready(page, 'nested-video');
    await page.evaluate(() => ((document.getElementById('outer-a') as any).open = true));
    await opened(page, 'outer-a');
    await expect(viewer(page, 'outer-a').locator('.void-lightbox-viewer-content #nested-video')).toBeVisible();
  }

  test('the player keeps its video: the arrows seek on the video and on the player, and leave the gallery alone', async ({ page }) => {
    await openOuter(page);
    await page.locator('#nested-video').focus();
    await seeks(page);
    await page.locator('#nested-note').focus();
    await seeks(page);
  });

  test('on the buttons of the outer lightbox the arrows browse its gallery and do not seek', async ({ page }) => {
    await openOuter(page);
    await at(page, 4);
    await page.getByRole('button', { name: 'Close' }).focus();
    await page.keyboard.press('ArrowRight');
    await settle(page);
    await expect(count(page)).toHaveText('2 / 2');
    expect((await video(page, 'nested-video')).time).toBeCloseTo(4, 1);
    await viewer(page, 'outer-a').locator('.void-lightbox-viewer-previous').focus();
    await page.keyboard.press('ArrowLeft');
    await settle(page);
    await expect(count(page)).toHaveText('1 / 2');
    expect((await video(page, 'nested-video')).time).toBeCloseTo(4, 1);
    // Back on show, the video is still the player's.
    await page.locator('#nested-video').focus();
    await seeks(page);
  });

  test('after a press on the native controls the arrows still seek the nested video', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium keeps the focus inside its native controls; their layout is per engine');
    await openOuter(page);
    const b = (await page.locator('#nested-video').boundingBox())!;
    const play = { x: b.x + 25, y: b.y + b.height - 45 };
    await page.mouse.click(play.x, play.y);
    await expect.poll(async () => (await video(page, 'nested-video')).paused).toBe(false);
    await page.mouse.click(play.x, play.y);
    await expect.poll(async () => (await video(page, 'nested-video')).paused).toBe(true);
    await seeks(page);
  });

  test('a void-image keeps its image while the outer lightbox shows it', async ({ page }) => {
    const adopted = () =>
      page.evaluate(() => {
        const el = document.getElementById('nested-image')!;
        return {
          img: (el as any)._img?.id ?? null,
          ratio: el.style.getPropertyValue('--_void-image-ratio'),
          button: !!el.querySelector(':scope > .void-image-open'),
        };
      });
    await expect.poll(adopted).toEqual({ img: 'nested-img', ratio: '1.5', button: true });
    await page.evaluate(() => ((document.getElementById('outer-b') as any).open = true));
    await opened(page, 'outer-b');
    await expect(viewer(page, 'outer-b').locator('.void-lightbox-viewer-content #nested-img')).toBeVisible();
    await expect.poll(adopted).toEqual({ img: 'nested-img', ratio: '1.5', button: true });
  });
});

/**
 * Whether the browser draws its native controls on the video: a still picture of it, hovered, differs from one without
 * `controls`. Chromium drew no bar at all on a video moved with `Element.moveBefore` until `controls` was set again
 * (taking the second picture sets it again, so this is asked once per move).
 */
async function controlsPainted(page: Page, id: string): Promise<boolean> {
  const el = page.locator(`#${id}`);
  await el.hover();
  // The native controls fade in: the picture is taken once two in a row agree.
  let last: Buffer = Buffer.alloc(0);
  await expect
    .poll(async () => {
      const shot = await el.screenshot({ animations: 'disabled', caret: 'hide' });
      const same = shot.equals(last);
      last = shot;
      return same;
    }, { message: `${id} settled` })
    .toBe(true);
  const bare = await page.evaluate(async (id) => {
    const m = document.getElementById(id) as HTMLVideoElement;
    m.controls = false;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    return true;
  }, id);
  expect(bare).toBe(true);
  const without = await el.screenshot({ animations: 'disabled', caret: 'hide' });
  await page.evaluate((id) => ((document.getElementById(id) as HTMLVideoElement).controls = true), id);
  return !last.equals(without);
}

/** Where each engine draws the play button of a paused video that has not played yet. */
function playButton(browserName: string, b: { x: number; y: number; width: number; height: number }) {
  if (browserName === 'webkit') return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  return { x: b.x + 25, y: b.y + b.height - (browserName === 'firefox' ? 20 : 45) };
}

test.describe('void-player with a lightbox: native controls after a move', () => {
  test.beforeEach(async ({ page }) => {
    await load(page, '/player-lightbox');
  });

  test('opened from its button, the paused video shows its native controls in the lightbox, plays from them and shows them again on the page', async ({ page, browserName }) => {
    await ready(page, 'solo-video');
    expect(await controlsPainted(page, 'solo-video'), 'on the page').toBe(true);
    await page.getByRole('button', { name: 'Expand video: Release walkthrough' }).click();
    await opened(page, 'solo');
    expect(await parentOf(page, 'solo-video')).toBe('void-lightbox-viewer-content');
    expect(await controlsPainted(page, 'solo-video'), 'in the lightbox').toBe(true);
    const b = (await page.locator('#solo-video').boundingBox())!;
    const play = playButton(browserName, b);
    await page.mouse.click(play.x, play.y);
    await expect.poll(async () => (await video(page, 'solo-video')).paused).toBe(false);
    await page.keyboard.press('Escape');
    await expect.poll(() => open(page, 'solo')).toBe(false);
    await settle(page);
    expect(await parentOf(page, 'solo-video')).toBe('solo');
    await expect.poll(async () => (await video(page, 'solo-video')).paused).toBe(true);
    expect(await controlsPainted(page, 'solo-video'), 'back on the page').toBe(true);
  });

  test('browsed to in a gallery, a paused video shows its native controls, again after browsing away and back, and on the page', async ({ page }) => {
    await ready(page, 'v1-video');
    await page.locator('#img > .void-image-open').click();
    await opened(page, 'img');
    await page.keyboard.press('ArrowRight');
    await settle(page);
    await expect(viewer(page, 'img').locator('#v1-video')).toBeVisible();
    expect(await controlsPainted(page, 'v1-video'), 'browsed to').toBe(true);
    await page.getByRole('button', { name: 'Close' }).focus();
    await page.keyboard.press('ArrowRight');
    await settle(page);
    expect(await parentOf(page, 'v1-video')).toBe('v1');
    await page.keyboard.press('ArrowLeft');
    await settle(page);
    await expect(viewer(page, 'img').locator('#v1-video')).toBeVisible();
    expect(await controlsPainted(page, 'v1-video'), 'browsed back to').toBe(true);
    await page.keyboard.press('Escape');
    await expect.poll(() => open(page, 'img')).toBe(false);
    await settle(page);
    expect(await parentOf(page, 'v1-video')).toBe('v1');
    expect(await controlsPainted(page, 'v1-video'), 'back on the page').toBe(true);
  });

  for (const host of ['wrap-video', 'wrap-player']) {
    test(`a void-lightbox shows the native controls of the paused video in its content (${host === 'wrap-video' ? 'bare' : 'in a void-player'})`, async ({ page }) => {
      await page.locator(`#${host}-open`).click();
      await opened(page, host);
      await expect(viewer(page, host).locator(`#${host}-video`)).toBeVisible();
      expect(await controlsPainted(page, `${host}-video`)).toBe(true);
    });
  }

  test('a playing video goes on from the same place, and a video without controls gets none', async ({ page, browserName }) => {
    await ready(page, 'solo-video');
    await media(page, 'solo-video', 'm.currentTime = 2; return m.play()');
    await expect.poll(async () => (await video(page, 'solo-video')).time).toBeGreaterThan(2.1);
    await page.getByRole('button', { name: 'Expand video: Release walkthrough' }).click();
    await opened(page, 'solo');
    const moved = await video(page, 'solo-video');
    expect(moved.time).toBeGreaterThan(2);
    // Element.moveBefore (Chromium) moves it without stopping it.
    if (browserName === 'chromium') {
      expect(moved.paused).toBe(false);
      await expect.poll(async () => (await video(page, 'solo-video')).time).toBeGreaterThan(moved.time);
    }
    expect(await page.evaluate(() => (document.getElementById('solo-video') as HTMLVideoElement).controls)).toBe(true);
    await page.keyboard.press('Escape');
    await expect.poll(() => open(page, 'solo')).toBe(false);

    await page.getByRole('button', { name: 'Expand video: Silent clip' }).click();
    await opened(page, 'bare');
    expect(await parentOf(page, 'bare-video')).toBe('void-lightbox-viewer-content');
    await expect(page.locator('#bare-video')).not.toHaveAttribute('controls');
    await page.keyboard.press('Escape');
    await expect.poll(() => open(page, 'bare')).toBe(false);
    await settle(page);
    expect(await parentOf(page, 'bare-video')).toBe('bare');
    await expect(page.locator('#bare-video')).not.toHaveAttribute('controls');
  });
});

/** The video's box lies inside the stage and the window, clear of the bar and the gallery buttons. */
async function fitsStage(page: Page, host: string, videoId: string): Promise<void> {
  const g = await page.evaluate(
    ([host, videoId]) => {
      const dialog = document.querySelector(`#${host} > .void-lightbox-viewer`)!;
      const r = (el: Element | null) => (el ? el.getBoundingClientRect().toJSON() : null);
      const v = document.getElementById(videoId)!;
      const content = v.closest('void-lightbox-content');
      return {
        video: r(v),
        stage: r(dialog.querySelector('.void-lightbox-viewer-stage')),
        bar: r(dialog.querySelector('.void-lightbox-viewer-bar')),
        previous: r(dialog.querySelector('.void-lightbox-viewer-previous')),
        next: r(dialog.querySelector('.void-lightbox-viewer-next')),
        caption: r(dialog.querySelector('.void-lightbox-viewer-caption:not([hidden])')),
        window: { width: innerWidth, height: innerHeight },
        scrolls: content ? content.scrollHeight > content.clientHeight + 1 || content.scrollWidth > content.clientWidth + 1 : false,
        ratio: v.getBoundingClientRect().width / v.getBoundingClientRect().height,
      };
    },
    [host, videoId] as const,
  );
  const { video: v, stage: s } = g;
  expect(v && s, 'measured').toBeTruthy();
  expect(v!.width).toBeGreaterThan(50);
  expect(v!.height).toBeGreaterThan(50);
  const inside = (a: DOMRect, b: { x: number; y: number; width: number; height: number }) =>
    a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5;
  expect(inside(v!, s!), `video ${JSON.stringify(v)} in stage ${JSON.stringify(s)}`).toBe(true);
  expect(inside(v!, { x: 0, y: 0, ...g.window }), 'video in the window').toBe(true);
  expect(v!.y).toBeGreaterThanOrEqual(g.bar!.y + g.bar!.height - 0.5);
  if (g.caption) expect(g.caption.y).toBeGreaterThanOrEqual(v!.y + v!.height - 0.5);
  const apart = (a: DOMRect, b: DOMRect | null) => !b || a.x + a.width <= b.x + 0.5 || b.x + b.width <= a.x + 0.5 || a.y + a.height <= b.y + 0.5 || b.y + b.height <= a.y + 0.5;
  expect(apart(v!, g.previous), 'clear of Previous').toBe(true);
  expect(apart(v!, g.next), 'clear of Next').toBe(true);
  expect(g.scrolls, 'no scrollbar in the content').toBe(false);
}

for (const scheme of ['dark', 'light'] as const) {
  for (const size of [{ width: 1440, height: 900 }, { width: 1024, height: 480 }, { width: 390, height: 844 }]) {
    test.describe(`geometry, ${scheme}, ${size.width}x${size.height}`, () => {
      test.use({ viewport: size });
      test.beforeEach(async ({ page }) => {
        await load(page, `/player-lightbox?theme=${scheme}`);
      });

      test('on the page a video with a lightbox is capped in height, 16:9 and 9:16 alike', async ({ page }) => {
        await ready(page, 'solo-video');
        for (const [id, ratio] of [['solo', 16 / 9], ['tall', 9 / 16]] as const) {
          const frame = (await page.locator(`#${id}`).boundingBox())!;
          const v = (await page.locator(`#${id}-video`).boundingBox())!;
          expect(frame.height, id).toBeLessThanOrEqual(24 * 16 + 2.5);
          expect(v.width / v.height, id).toBeCloseTo(ratio, 1);
          expect(frame.x + frame.width, id).toBeLessThanOrEqual(size.width);
        }
      });

      for (const [id, from] of [['solo-video', 'solo'], ['tall-video', 'tall']] as const) {
        test(`the lightbox of a player fits ${from === 'solo' ? '16:9' : '9:16'} whole in its stage`, async ({ page }) => {
          await page.evaluate((id) => ((document.getElementById(id) as any).open = true), from);
          await opened(page, from);
          await fitsStage(page, from, id);
        });
      }

      for (const host of ['wrap-video', 'wrap-tall', 'wrap-player']) {
        test(`a void-lightbox around a ${host.replace('wrap-', '')} fits it whole, without a scrollbar`, async ({ page }) => {
          await page.evaluate((id) => ((document.getElementById(id) as any).open = true), host);
          await opened(page, host);
          await fitsStage(page, host, `${host}-video`);
        });
      }
    });
  }
}
