// Image: loading, failure and expiry, the frame, and the lightbox.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test, expect, load, settle, scrollLocked, expectPerceivable, expectAnimationsDone, type Page } from '../helpers/test';
import { coloursAt } from '../helpers/pixels';

async function record(page: Page): Promise<void> {
  await page.evaluate(() => {
    const log: unknown[] = ((window as any).__log = []);
    for (const name of ['void-expire', 'void-open', 'void-close']) {
      document.addEventListener(name, (e) => log.push([name, (e.target as Element).id, (e as CustomEvent).detail.reason, (e as CustomEvent).detail.src].filter((x) => x !== undefined)), true);
    }
  });
}
const log = (page: Page): Promise<any[]> => page.evaluate(() => (window as any).__log);
const viewer = (page: Page, id: string) => page.locator(`#${id} > .void-lightbox-viewer`);
const opener = (page: Page, id: string) => page.locator(`#${id} > .void-image-open`);
const large = (page: Page, id: string) => page.locator(`#${id} .void-lightbox-viewer-stage > img`);
const loaded = (page: Page, selector: string) =>
  expect.poll(() => page.evaluate((s) => (document.querySelector(s) as HTMLImageElement)?.naturalWidth ?? 0, selector)).toBeGreaterThan(0);

test.beforeEach(async ({ page }) => {
  await load(page, '/image');
  await record(page);
});

test('keeps the author\'s image and reserves its space; only a lightbox gets a button', async ({ page }) => {
  const plain = page.locator('#plain');
  await expect(plain.locator('img')).toHaveCount(1);
  await expect(plain.locator('button')).toHaveCount(0);
  const box = await plain.locator('img').boundingBox();
  expect([box!.width, box!.height]).toEqual([320, 200]);
  await expect(page.getByRole('button', { name: 'Settings page' })).toHaveAttribute('aria-haspopup', 'dialog');
  await expect(opener(page, 'other')).toHaveAccessibleName('View image');
});

test('is busy until the picture is there, with the frame at its final size', async ({ page }) => {
  await page.evaluate(() => {
    const el = document.createElement('void-image');
    el.id = 'late';
    el.innerHTML = '<img src="/files/image.png?w=200&h=100&delay=600&late" width="200" height="100" alt="Late">';
    document.querySelector('#slow')!.after(el);
  });
  const late = page.locator('#late');
  await expect(late).toHaveAttribute('aria-busy', 'true');
  const before = await late.boundingBox();
  await expect(late).not.toHaveAttribute('aria-busy', 'true');
  expect(await late.boundingBox()).toEqual(before);
});

test('a portrait is capped, a wide one is scaled, and neither is stretched; a tiny one keeps a frame to press', async ({ page }) => {
  for (const id of ['one', 'two', 'solo', 'unsized']) {
    await loaded(page, `#${id} > img`);
    const r = await page.evaluate((id) => {
      const img = document.querySelector(`#${id} > img`) as HTMLImageElement;
      const b = img.getBoundingClientRect();
      return { w: b.width, h: b.height, ratio: img.naturalWidth / img.naturalHeight, host: img.parentElement!.getBoundingClientRect().width, off: img.parentElement!.getBoundingClientRect().top + img.parentElement!.getBoundingClientRect().height / 2 - (b.top + b.height / 2), parent: img.parentElement!.parentElement!.clientWidth };
    }, id);
    expect(r.h, id).toBeLessThanOrEqual(384.5);
    expect(r.host, id).toBeLessThanOrEqual(r.parent + 0.5);
    // The frame is as wide as the picture (or its minimum) and the picture is in the middle of it.
    expect(r.host, `${id}: no bars beside the picture`).toBeLessThanOrEqual(Math.max(r.w, 44) + 2.5);
    expect(Math.abs(r.off), id).toBeLessThan(1);
    expect(Math.abs(r.w / r.h / r.ratio - 1), `${id} is ${r.w}x${r.h}`).toBeLessThan(0.02);
  }
  const small = await page.locator('#three').boundingBox();
  expect(Math.min(small!.width, small!.height)).toBeGreaterThanOrEqual(35.9);
  const img = await page.locator('#three > img').boundingBox();
  expect([img!.width, img!.height]).toEqual([12, 12]);
});

test('opens from the keyboard as a modal, closes with Escape, and focus returns to the image', async ({ page }) => {
  await opener(page, 'solo').focus();
  await page.keyboard.press('Enter');
  await expectPerceivable(viewer(page, 'solo'));
  await expect(page.locator('#solo')).toHaveAttribute('open', '');
  await expect(page.getByRole('dialog', { name: 'Image viewer' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close' })).toBeFocused();
  expect(await scrollLocked(page)).toBe(true);
  // One image: nothing to move to.
  await expect(page.getByRole('button', { name: 'Next image' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Download image' })).toHaveAttribute('href', '/files/image.png?w=1200&h=800');
  await page.keyboard.press('Escape');
  await expect(viewer(page, 'solo')).toBeHidden();
  await expect(opener(page, 'solo')).toBeFocused();
  expect(await scrollLocked(page)).toBe(false);
  expect(await log(page)).toEqual([['void-open', 'solo', 'keyboard'], ['void-close', 'solo', 'escape']]);
});

test('a group opens as one gallery in document order, and the arrow keys stop at its ends', async ({ page }) => {
  await opener(page, 'two').click();
  await expectPerceivable(viewer(page, 'two'));
  await expect(large(page, 'two')).toHaveAttribute('alt', 'Wide');
  await expect(page.locator('.void-lightbox-viewer-count')).toHaveText('2 / 3');
  await page.keyboard.press('ArrowRight');
  await expect(large(page, 'two')).toHaveAttribute('alt', 'Small');
  await expect(page.locator('#two .void-lightbox-viewer-status')).toHaveText('Image 3 of 3, Small');
  await expect(page.getByRole('button', { name: 'Next image' })).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(large(page, 'two')).toHaveAttribute('alt', 'Small');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(large(page, 'two')).toHaveAttribute('alt', 'Portrait');
  await expect(page.getByRole('button', { name: 'Previous image' })).toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('button', { name: 'Next image' }).click();
  await expect(large(page, 'two')).toHaveAttribute('alt', 'Wide');
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(viewer(page, 'two')).toBeHidden();
  await expect(opener(page, 'two')).toBeFocused();
  expect(await log(page)).toEqual([['void-open', 'two', 'trigger'], ['void-close', 'two', 'close-button']]);
});

test('every large picture fits the window whole and undistorted', async ({ page }) => {
  await opener(page, 'one').click();
  for (const _ of [0, 1, 2]) {
    await loaded(page, '#one .void-lightbox-viewer-stage > img');
    const r = await large(page, 'one').evaluate((img: HTMLImageElement) => {
      const b = img.getBoundingClientRect();
      return { top: b.top, left: b.left, right: innerWidth - b.right, bottom: innerHeight - b.bottom, skew: b.width / b.height / (img.naturalWidth / img.naturalHeight), w: b.width, natural: img.naturalWidth, alt: img.alt };
    });
    expect(Math.min(r.top, r.left, r.right, r.bottom), JSON.stringify(r)).toBeGreaterThanOrEqual(0);
    expect(Math.abs(r.skew - 1), JSON.stringify(r)).toBeLessThan(0.02);
    expect(r.w).toBeLessThanOrEqual(r.natural + 0.5);
    await page.keyboard.press('ArrowRight');
  }
});

for (const width of [390, 1280]) {
  test(`the gallery buttons do not cover a wide picture at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await opener(page, 'two').click();
    await loaded(page, '#two .void-lightbox-viewer-stage > img');
    const img = (await large(page, 'two').boundingBox())!;
    for (const name of ['Previous image', 'Next image']) {
      const b = (await page.getByRole('button', { name }).boundingBox())!;
      const apart = b.x + b.width <= img.x || b.x >= img.x + img.width || b.y >= img.y + img.height || b.y + b.height <= img.y;
      expect(apart, name).toBe(true);
    }
  });
}

test('a press beside the picture closes it, a press on it does not', async ({ page }) => {
  await opener(page, 'solo').click();
  await loaded(page, '#solo .void-lightbox-viewer-stage > img');
  await large(page, 'solo').click();
  await expect(page.locator('#solo')).toHaveAttribute('open', '');
  const stage = await page.locator('#solo .void-lightbox-viewer-stage').boundingBox();
  await page.mouse.click(stage!.x + 3, stage!.y + 3);
  await expect(viewer(page, 'solo')).toBeHidden();
  expect((await log(page)).at(-1)).toEqual(['void-close', 'solo', 'outside']);
});

test('the arrow keys can be changed, and follow the reading direction', async ({ page }) => {
  await page.evaluate(() => {
    document.getElementById('one')!.setAttribute('keys', '{"next":["j"]}');
    document.getElementById('two')!.dir = 'rtl';
  });
  await opener(page, 'one').click();
  await page.keyboard.press('ArrowRight');
  await expect(large(page, 'one')).toHaveAttribute('alt', 'Portrait');
  await page.keyboard.press('j');
  await expect(large(page, 'one')).toHaveAttribute('alt', 'Wide');
  await page.keyboard.press('Escape');
  await opener(page, 'two').click();
  await page.keyboard.press('ArrowLeft');
  await expect(large(page, 'two')).toHaveAttribute('alt', 'Small');
});

test('an image that failed before the element existed asks once for a link, and shows the new one', async ({ page, allowPageErrors }) => {
  allowPageErrors.value = true;
  // It failed before record() listened: the state is there, and a second failure of the same link asks nothing.
  await expect(page.locator('#broken')).toHaveAttribute('failed', '');
  await expect(opener(page, 'broken')).toHaveCount(0);
  await page.evaluate(() => {
    const img = document.querySelector('#broken > img') as HTMLImageElement;
    (window as any).__img = img;
    img.src = '/files/image.png?status=403&again';
  });
  await expect.poll(() => log(page)).toEqual([['void-expire', 'broken', 'error', '/files/image.png?status=403&again']]);
  await page.evaluate(() => ((window as any).__img.src = '/files/image.png?w=300&h=200&fresh'));
  await expect(page.locator('#broken')).not.toHaveAttribute('failed', '');
  await expect(opener(page, 'broken')).toHaveCount(1);
  expect(await page.evaluate(() => (window as any).__img === document.querySelector('#broken > img'))).toBe(true);
  expect(await log(page)).toHaveLength(1);
});

test('a fresh link while the lightbox is open is applied in place, on the same image', async ({ page }) => {
  await opener(page, 'one').click();
  await page.keyboard.press('ArrowRight');
  await loaded(page, '#one .void-lightbox-viewer-stage > img');
  await page.evaluate(() => {
    (window as any).__large = document.querySelector('#one .void-lightbox-viewer-stage > img');
    document.querySelector<HTMLImageElement>('#two > img')!.src = '/files/image.png?w=3000&h=120&sig=2';
  });
  await expect(large(page, 'one')).toHaveAttribute('src', '/files/image.png?w=3000&h=120&sig=2');
  await expect(page.getByRole('link', { name: 'Download image' })).toHaveAttribute('href', '/files/image.png?w=3000&h=120&sig=2');
  expect(await page.evaluate(() => (window as any).__large === document.querySelector('#one .void-lightbox-viewer-stage > img'))).toBe(true);
  await expect(page.locator('#one')).toHaveAttribute('open', '');
  await expect(page.locator('.void-lightbox-viewer-count')).toHaveText('2 / 3');
  expect((await log(page)).map((x) => x[0])).toEqual(['void-open']);
});

test('download-src is the address of the Download link, follows the gallery and changes in place', async ({ page }) => {
  const link = page.getByRole('link', { name: 'Download image' });
  await page.evaluate(() => document.getElementById('two')!.setAttribute('download-src', '/files/two?save'));
  await opener(page, 'one').click();
  await expect(link).toHaveAttribute('href', '/files/image.png?w=400&h=2400');
  await expect(link).toHaveAttribute('target', '_blank');
  await page.keyboard.press('ArrowRight');
  await expect(link).toHaveAttribute('href', '/files/two?save');
  await expect(link).not.toHaveAttribute('target');
  await link.focus();
  await page.evaluate(() => document.getElementById('two')!.setAttribute('download-src', '/files/two?save&sig=2'));
  await expect(link).toHaveAttribute('href', '/files/two?save&sig=2');
  await page.evaluate(() => document.getElementById('two')!.removeAttribute('download-src'));
  await expect(link).toHaveAttribute('href', '/files/image.png?w=3000&h=120');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toBeFocused();
});

test('download-src on another origin is saved: no new tab, and the page stays', async ({ page, context }) => {
  const asked: string[] = [];
  const server = createServer((req, res) => {
    asked.push(req.url!);
    res.writeHead(200, { 'content-type': 'image/png', 'content-disposition': 'attachment; filename="settings.png"' });
    res.end('picture');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  try {
    const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/shot?save=1`;
    expect(new URL(address).origin).not.toBe(new URL(page.url()).origin);
    await page.evaluate((src) => {
      (window as any).__same = true;
      document.getElementById('solo')!.setAttribute('download-src', src);
    }, address);
    const here = page.url();
    await opener(page, 'solo').click();
    const started = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Download image' }).click();
    const download = await started;
    expect(download.url()).toBe(address);
    expect(download.suggestedFilename()).toBe('settings.png');
    expect(await download.failure()).toBeNull();
    expect(asked).toContain('/shot?save=1');
    // The same document, with the lightbox still open, in the only tab.
    expect(page.url()).toBe(here);
    expect(await page.evaluate(() => (window as any).__same)).toBe(true);
    await expect(page.locator('#solo')).toHaveAttribute('open', '');
    expect(context.pages()).toHaveLength(1);
  } finally {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
});

test('expires asks ahead of time, once, from the image it is on', async ({ page }) => {
  await page.evaluate(() => document.getElementById('solo')!.setAttribute('expires', new Date(Date.now() + 10_000).toISOString()));
  await expect.poll(() => log(page)).toEqual([['void-expire', 'solo', 'expires', '/files/image.png?w=1200&h=800']]);
  await settle(page);
  await opener(page, 'solo').click();
  expect((await log(page)).filter((x) => x[0] === 'void-expire')).toHaveLength(1);
});

test('opens and closes from code, and a cancelled close keeps it open', async ({ page }) => {
  await page.evaluate(() => ((document.getElementById('solo') as any).open = true));
  await expectPerceivable(viewer(page, 'solo'));
  await page.evaluate(() => document.getElementById('solo')!.addEventListener('void-close', (e) => e.preventDefault(), { once: true }));
  await page.keyboard.press('Escape');
  await expect(page.locator('#solo')).toHaveAttribute('open', '');
  await page.evaluate(() => document.getElementById('solo')!.removeAttribute('open'));
  await expect(viewer(page, 'solo')).toBeHidden();
  expect(await scrollLocked(page)).toBe(false);
});

test('the image on show leaving the page returns to the one the gallery was opened from', async ({ page }) => {
  await opener(page, 'one').click();
  await page.keyboard.press('ArrowRight');
  await expect(large(page, 'one')).toHaveAttribute('alt', 'Wide');
  await page.evaluate(() => {
    document.getElementById('two')!.remove();
    (document.getElementById('one') as any).requestUpdate();
  });
  await expect(large(page, 'one')).toHaveAttribute('alt', 'Portrait');
  await page.evaluate(() => document.getElementById('one')!.remove());
  expect(await scrollLocked(page)).toBe(false);
});

// Measured on what is drawn: a solid fill over the picture has an unremarkable computed style.
for (const mode of ['light', 'dark', 'forced colours'] as const) {
  for (const [id, attribute] of [['solo', 'lightbox'], ['other', 'lightbox-group']] as const) {
    test(`the picture stays visible under the pointer and while pressed, and its edge shows the hover: ${attribute}, ${mode}`, async ({ page, browserName }) => {
      const forced = mode === 'forced colours';
      test.skip(forced && browserName !== 'chromium', 'forced colours are checked in Chromium');
      await page.emulateMedia(forced ? { forcedColors: 'active' } : { colorScheme: mode });
      await loaded(page, `#${id} > img`);
      const image = page.locator(`#${id}`);
      await image.scrollIntoViewIfNeeded();
      // One place in each of the two colours of the picture, and the edge of the frame at half its height.
      const look = async () => {
        await expectAnimationsDone(image);
        const [one, two, edge] = await coloursAt(page, await image.screenshot(), [[0.75, 0.25], [0.25, 0.75], [0, 0.5]]);
        return { one: one!, two: two!, edge: edge! };
      };
      const apart = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));

      await page.mouse.move(0, 0);
      const rest = await look();
      expect(apart(rest.one, rest.two), 'the picture has two colours').toBeGreaterThan(100);

      const check = async (state: string) => {
        const now = await look();
        expect(apart(now.one, now.two), `${state}: the two colours still differ`).toBeGreaterThan(0.75 * apart(rest.one, rest.two));
        expect(apart(now.one, rest.one), `${state}: the first colour is close to what it was`).toBeLessThan(45);
        expect(apart(now.two, rest.two), `${state}: the second colour is close to what it was`).toBeLessThan(45);
        if (!forced) expect(apart(now.edge, rest.edge), `${state}: the edge is stronger`).toBeGreaterThan(80);
        return now;
      };
      await opener(page, id).hover();
      const hovered = await check('hovered');
      await page.mouse.down();
      const pressed = await check('pressed');
      if (!forced) expect(apart(pressed.one, rest.one), 'pressed is a little more than hovered').toBeGreaterThan(apart(hovered.one, rest.one));
      await page.mouse.move(0, 0);
      await page.mouse.up();
    });
  }
}
