// Player: a new link goes on from the same place. The files come from a server that answers byte ranges.
import { test, expect, load, type Page } from '../helpers/test';

async function record(page: Page): Promise<void> {
  await page.evaluate(() => {
    const log: unknown[] = ((window as any).__log = []);
    document.addEventListener('void-expire', (e) => log.push([(e.target as Element).id, (e as CustomEvent).detail.reason, (e as CustomEvent).detail.src]), true);
  });
}
const log = (page: Page): Promise<any[]> => page.evaluate(() => (window as any).__log);
const state = (page: Page, id: string) =>
  page.evaluate((id) => {
    const m = document.querySelector(`#${id} audio, #${id} video`) as HTMLMediaElement;
    return { time: m.currentTime, paused: m.paused, rate: m.playbackRate, ready: m.readyState, src: m.currentSrc.split('?')[1] ?? '', error: m.error?.code ?? 0 };
  }, id);
/** Runs `code` with the media element as `m`; resolves what it returns. */
const media = (page: Page, id: string, code: string) =>
  page.evaluate(([id, code]) => new Function('m', code)(document.querySelector(`#${id} audio, #${id} video`)), [id, code] as const);
const ready = (page: Page, id: string) => expect.poll(async () => (await state(page, id)).ready, { message: `${id} loaded` }).toBeGreaterThanOrEqual(1);
/** Seeks to 6 s and waits until it is there. */
const seek = (page: Page, id: string) => media(page, id, 'return new Promise((done) => { m.addEventListener("seeked", () => requestAnimationFrame(() => done()), { once: true }); m.currentTime = 6; })');

test.beforeEach(async ({ page }) => {
  await load(page, '/player');
  await record(page);
});

for (const [id, name] of [['audio', 'tone.wav'], ['video', 'clip.webm']] as const) {
  test(`${id}: a paused one stays paused at the same place and speed on a new link`, async ({ page }) => {
    await ready(page, id);
    await media(page, id, 'm.playbackRate = 1.5');
    await seek(page, id);
    await media(page, id, `window.__m = m; m.src = "/files/${name}?sig=2"`);
    await expect.poll(() => state(page, id)).toMatchObject({ paused: true, rate: 1.5, src: 'sig=2' });
    await expect.poll(async () => (await state(page, id)).time).toBeCloseTo(6, 1);
    expect(await media(page, id, 'return window.__m === m')).toBe(true);
    expect(await log(page)).toEqual([]);
  });

  test(`${id}: a playing one goes on playing from where it was`, async ({ page }) => {
    await ready(page, id);
    await seek(page, id);
    await media(page, id, 'm.muted = true; return m.play()');
    await expect.poll(async () => (await state(page, id)).time).toBeGreaterThan(6.2);
    const before = (await state(page, id)).time;
    await media(page, id, `window.__low = Infinity; m.addEventListener("playing", () => { window.__low = Math.min(window.__low, m.currentTime); }); m.src = "/files/${name}?sig=2"`);
    await expect.poll(async () => { const s = await state(page, id); return s.src === 'sig=2' && !s.paused && s.time > before; }).toBe(true);
    // It never played the beginning again.
    expect(await page.evaluate(() => (window as any).__low)).toBeGreaterThan(5.5);
  });

  test(`${id}: a link that fails is reported once, and the place survives until one works`, async ({ page, allowPageErrors }) => {
    allowPageErrors.value = true;
    await ready(page, id);
    await seek(page, id);
    await media(page, id, `m.src = "/files/${name}?status=403"`);
    await expect.poll(() => log(page)).toEqual([[id, 'error', `/files/${name}?status=403`]]);
    await media(page, id, `m.src = "/files/${name}?status=403&n=2"`);
    await expect.poll(() => log(page)).toHaveLength(2);
    await media(page, id, `m.src = "/files/${name}?sig=3"`);
    await expect.poll(async () => (await state(page, id)).time).toBeCloseTo(6, 1);
    expect(await state(page, id)).toMatchObject({ paused: true, error: 0 });
    expect(await log(page)).toHaveLength(2);
  });
}

test('two new links in a row keep the place', async ({ page }) => {
  await ready(page, 'audio');
  await seek(page, 'audio');
  await media(page, 'audio', 'm.src = "/files/tone.wav?sig=2&delay=300"; setTimeout(() => { m.src = "/files/tone.wav?sig=3"; }, 50)');
  await expect.poll(() => state(page, 'audio')).toMatchObject({ src: 'sig=3', paused: true });
  await expect.poll(async () => (await state(page, 'audio')).time).toBeCloseTo(6, 1);
});

test('a press of pause while the new link loads is kept', async ({ page }) => {
  await ready(page, 'audio');
  await seek(page, 'audio');
  await media(page, 'audio', 'm.muted = true; return m.play()');
  await media(page, 'audio', 'm.src = "/files/tone.wav?sig=2&delay=400"; setTimeout(() => { m.play().catch(() => {}); m.pause(); }, 50)');
  await expect.poll(async () => (await state(page, 'audio')).ready).toBeGreaterThanOrEqual(1);
  await expect.poll(async () => (await state(page, 'audio')).time).toBeGreaterThan(5.9);
  expect((await state(page, 'audio')).paused).toBe(true);
});

test('preload="none": nothing loads on a new link until it is played', async ({ page, browserName }) => {
  const asked: string[] = [];
  page.on('request', (r) => r.url().includes('lazy') && asked.push(r.url()));
  await media(page, 'lazy', 'm.src = "/files/tone.wav?sig=2&lazy"');
  if (browserName !== 'webkit') expect((await state(page, 'lazy')).ready).toBe(0);
  // WebKit loads a bare <audio preload="none"> too: the attribute is a hint.
  if (browserName !== 'webkit') expect(asked).toEqual([]);
  await media(page, 'lazy', 'm.muted = true; return m.play()');
  await expect.poll(async () => (await state(page, 'lazy')).time).toBeGreaterThan(0.2);
});

test('a new link on a <source> is loaded, and goes on from the same place', async ({ page, allowPageErrors }) => {
  allowPageErrors.value = true;
  await ready(page, 'sources');
  await seek(page, 'sources');
  await media(page, 'sources', 'm.querySelector("source").src = "/files/clip.webm?status=403&s"');
  await expect.poll(() => log(page)).toEqual([['sources', 'error', '/files/clip.webm?status=403&s']]);
  await media(page, 'sources', 'm.querySelector("source").src = "/files/clip.webm?sig=2&s"');
  await expect.poll(async () => (await state(page, 'sources')).time).toBeCloseTo(6, 1);
});

test('one added to the page while it chooses its source asks for nothing; one whose sources had failed asks once', async ({ page, allowPageErrors }) => {
  allowPageErrors.value = true;
  await page.evaluate(async () => {
    const add = (id: string, inner: string) => {
      const el = document.createElement('void-player');
      el.id = id;
      el.innerHTML = inner;
      document.querySelector('void-page')!.append(el);
      return el;
    };
    add('new-src', '<audio controls src="/files/tone.wav?sig=1&new"></audio>');
    add('new-source', '<audio controls><source src="/files/tone.wav?sig=1&new2"></audio>');
    // This one fails outside a player, and is put into one afterwards.
    const late = document.createElement('audio');
    late.innerHTML = '<source src="/files/tone.wav?status=403&late">';
    const failed = new Promise((done) => late.querySelector('source')!.addEventListener('error', done, { once: true }));
    document.body.append(late);
    await failed;
    const el = document.createElement('void-player');
    el.id = 'late';
    el.append(late);
    document.querySelector('void-page')!.append(el);
  });
  await ready(page, 'new-src');
  await ready(page, 'new-source');
  await expect.poll(() => log(page)).toEqual([['late', 'error', '/files/tone.wav?status=403&late']]);
});

test('expires asks ahead of time, once', async ({ page }) => {
  await page.evaluate(() => document.getElementById('video')!.setAttribute('expires', new Date(Date.now() + 10_000).toISOString()));
  await expect.poll(() => log(page)).toEqual([['video', 'expires', '/files/clip.webm?sig=1']]);
  await media(page, 'video', 'm.src = "/files/clip.webm?sig=2"');
  await ready(page, 'video');
  expect(await log(page)).toHaveLength(1);
});

test('the frame fits its container and the video keeps its proportions', async ({ page }) => {
  await ready(page, 'video');
  await page.evaluate(() => (document.querySelector<HTMLElement>('#video')!.parentElement!.style.width = '200px'));
  const r = await page.locator('#video video').boundingBox();
  expect(r!.width).toBeLessThanOrEqual(200);
  expect(r!.width / r!.height).toBeCloseTo(320 / 180, 1);
});
