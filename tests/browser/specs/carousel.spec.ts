// SPDX-License-Identifier: MIT
//
// The slides of <void-carousel> are a scroller that snaps: `index` follows what the
// user scrolls to, and the slides follow `index`.
import { test, expect, load, settle, type Page } from '../helpers/test';

const slides = (n: number, content = (i: number) => `Slide ${i}`) =>
  Array.from({ length: n }, (_, i) => `<void-carousel-item><div style="height: 80px">${content(i + 1)}</div></void-carousel-item>`).join('');
const carousel = (attrs = '', items = slides(4)) => `<div id="box" style="width: 400px"><void-carousel id="car" aria-label="Photos" ${attrs}>
  <void-carousel-content>${items}</void-carousel-content>
  <void-carousel-previous aria-label="Previous slide"></void-carousel-previous><void-carousel-next aria-label="Next slide"></void-carousel-next>
  <void-carousel-indicators></void-carousel-indicators></void-carousel></div>`;
const VERTICAL = 'orientation="vertical" style="height: 200px"';

/** Mounts `html` and records every void-change in `window.changes`. */
async function mount(page: Page, html: string, query = ''): Promise<void> {
  await load(page, `/blank${query}`);
  await page.evaluate((html) => {
    (window as any).changes = [];
    document.addEventListener('void-change', (e) => (window as any).changes.push((e as CustomEvent).detail));
    document.getElementById('root')!.innerHTML = html;
  }, html);
  await settle(page);
}

const changes = (page: Page) => page.evaluate(() => (window as any).changes as Array<{ value: number; index: number; previous: number }>);
/** The slide that fills the window exactly (0-based), or null between two slides. */
const shown = (page: Page) =>
  page.locator('#car').evaluate((el) => {
    const box = el.querySelector('void-carousel-content')!.getBoundingClientRect();
    const i = [...el.querySelectorAll('void-carousel-item')].findIndex((s) => {
      const r = s.getBoundingClientRect();
      return Math.abs(r.left - box.left) <= 1 && Math.abs(r.top - box.top) <= 1;
    });
    return i < 0 ? null : i;
  });
/** The slide in the window, `index`, the marked slide and the marked dot all say `n`. */
async function expectAt(page: Page, n: number): Promise<void> {
  await expect.poll(() => shown(page)).toBe(n);
  await expect(page.locator('#car')).toHaveJSProperty('index', n);
  await expect(page.locator('void-carousel-item').nth(n)).toHaveAttribute('active', '');
  await expect(page.locator('void-carousel-item[active]')).toHaveCount(1);
  await expect(page.locator('void-carousel-indicators > button').nth(n)).toHaveAttribute('aria-selected', 'true');
}
async function overSlides(page: Page): Promise<void> {
  const box = (await page.locator('void-carousel-content').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
}
const setIndex = (page: Page, n: number) => page.locator('#car').evaluate((el, n) => ((el as any).index = n), n);

test('a wheel or trackpad scrolls to the next slide, and index and void-change follow', async ({ page }) => {
  await mount(page, carousel());
  await overSlides(page);
  await page.mouse.wheel(300, 0);
  await expectAt(page, 1);
  expect(await changes(page)).toEqual([{ value: 1, index: 1, previous: 0 }]);
  await page.mouse.wheel(-300, 0);
  await expectAt(page, 0);
  expect(await changes(page)).toHaveLength(2);
});

test('a vertical carousel scrolls down', async ({ page }) => {
  await mount(page, carousel(VERTICAL));
  await overSlides(page);
  const height = (await page.locator('void-carousel-content').boundingBox())!.height;
  await page.mouse.wheel(0, height * 0.75);
  await expectAt(page, 1);
  await page.getByRole('button', { name: 'Next slide' }).click();
  await expectAt(page, 2);
});

test('right to left, the next slide is to the left', async ({ page }) => {
  await mount(page, `<div dir="rtl">${carousel()}</div>`);
  await overSlides(page);
  await page.mouse.wheel(-300, 0);
  await expectAt(page, 1);
  await page.getByRole('button', { name: 'Next slide' }).click();
  await expectAt(page, 2);
  await setIndex(page, 0);
  await expectAt(page, 0);
});

test('Tab to a link on a slide out of view goes to that slide', async ({ page, browserName }) => {
  await mount(page, carousel('', slides(3, (i) => `<button>Buy ${i}</button>`)));
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  await page.getByRole('button', { name: 'Buy 1' }).focus();
  for (const n of [1, 2]) {
    await page.keyboard.press(tab);
    await expect(page.getByRole('button', { name: `Buy ${n + 1}` })).toBeFocused();
    await expectAt(page, n);
  }
  expect((await changes(page)).map((c) => c.value)).toEqual([1, 2]);
});

test('the slides are a tab stop with a name, and its arrow keys go through them', async ({ page }) => {
  await mount(page, `<void-carousel id="car" aria-label="Photos"><void-carousel-content>${slides(3)}</void-carousel-content><void-carousel-indicators></void-carousel-indicators></void-carousel>`);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('group', { name: 'Slides', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expectAt(page, 1);
  await page.keyboard.press('ArrowLeft');
  await expectAt(page, 0);
});

test('a jump over several slides fires one void-change, and none when the application sets index', async ({ page }) => {
  await mount(page, carousel());
  await page.locator('void-carousel-indicators > button').nth(3).click();
  await expectAt(page, 3);
  expect(await changes(page)).toEqual([{ value: 3, index: 3, previous: 0 }]);
  await setIndex(page, 1);
  await expectAt(page, 1);
  expect(await changes(page)).toHaveLength(1);
});

test('a carousel starts at its index, also when it is shown later', async ({ page }) => {
  await mount(page, carousel('index="2"'));
  expect(await shown(page)).toBe(2);
  await mount(page, `<div id="wrap" style="display: none">${carousel('index="2"')}</div>`);
  await page.evaluate(() => (document.getElementById('wrap')!.style.display = ''));
  await expectAt(page, 2);
  await page.evaluate(() => (document.getElementById('wrap')!.style.display = 'none'));
  await settle(page);
  await setIndex(page, 1);
  await page.evaluate(() => (document.getElementById('wrap')!.style.display = ''));
  await expectAt(page, 1);
  expect(await changes(page)).toEqual([]);
});

test('a resize, a change of direction and a move in the document keep the slide', async ({ page }) => {
  await mount(page, carousel('index="2"'));
  for (const width of ['250px', '610px', '333.3px']) {
    await page.evaluate((w) => (document.getElementById('box')!.style.width = w), width);
    await settle(page);
    await expectAt(page, 2);
  }
  await page.evaluate(() => document.getElementById('root')!.prepend(document.getElementById('box')!));
  await settle(page);
  await expectAt(page, 2);
  await page.locator('#car').evaluate((el: any) => { el.style.height = '200px'; el.orientation = 'vertical'; });
  await settle(page);
  await expectAt(page, 2);
  expect(await changes(page)).toEqual([]);
});

test('slides that come and go leave index as it is, within the slides there are', async ({ page }) => {
  await mount(page, carousel('index="2"'));
  await page.locator('void-carousel-content').evaluate((el) => {
    const slide = document.createElement('void-carousel-item');
    slide.textContent = 'New';
    el.prepend(slide);
  });
  await settle(page);
  await expectAt(page, 2);
  await setIndex(page, 4);
  await expectAt(page, 4);
  await page.locator('void-carousel-item').last().evaluate((el) => el.remove());
  await settle(page);
  await expectAt(page, 3);
  expect(await changes(page)).toEqual([]);
});

test('with loop, Next after a scroll to the last slide goes to the first', async ({ page }) => {
  await mount(page, carousel('loop', slides(2)));
  await overSlides(page);
  await page.mouse.wheel(300, 0);
  await expectAt(page, 1);
  await page.getByRole('button', { name: 'Next slide' }).click();
  await expectAt(page, 0);
});

test('narrower slides: the last one can be current though it cannot reach the start', async ({ page }) => {
  await mount(page, carousel());
  await page.addStyleTag({ content: 'void-carousel-item { flex-basis: 50% }' });
  await settle(page);
  await setIndex(page, 3);
  await expect.poll(() => page.locator('void-carousel-content').evaluate((el) => el.scrollLeft)).toBe(400);
  await settle(page);
  await expect(page.locator('#car')).toHaveJSProperty('index', 3);
  await page.getByRole('button', { name: 'Previous slide' }).click();
  await page.getByRole('button', { name: 'Previous slide' }).click();
  await expect(page.locator('#car')).toHaveJSProperty('index', 1);
  await expect.poll(() => page.locator('void-carousel-content').evaluate((el) => el.scrollLeft)).toBe(200);
  await overSlides(page);
  await page.mouse.wheel(250, 0);
  await expect(page.locator('#car')).toHaveJSProperty('index', 3);
});

test.describe('touch', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'only Chromium can be sent a real touch drag');
  test.use({ hasTouch: true });

  /** Drags a finger over the slides by `dx`, `dy` and lifts it. */
  async function swipe(page: Page, dx: number, dy = 0, lift = true): Promise<() => Promise<void>> {
    const cdp = await page.context().newCDPSession(page);
    const box = (await page.locator('void-carousel-content').boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 10, y: y + (dy * i) / 10 }] });
    const up = async () => void (await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }));
    if (lift) await up();
    return up;
  }

  test('a swipe goes to the next slide and back', async ({ page }) => {
    await mount(page, carousel());
    await swipe(page, -190);
    await expectAt(page, 1);
    await swipe(page, 190);
    await expectAt(page, 0);
  });

  test('a swipe goes up in a vertical carousel', async ({ page }) => {
    await mount(page, carousel(VERTICAL));
    // The arrows stand above and below the slides, not over them.
    const [up, track, down] = await Promise.all(['previous', 'content', 'next'].map(async (p) => (await page.locator(`void-carousel-${p}`).boundingBox())!));
    expect(up.y + up.height).toBeLessThanOrEqual(track.y);
    expect(down.y).toBeGreaterThanOrEqual(track.y + track.height);
    await swipe(page, 0, -90);
    await expectAt(page, 1);
  });

  test('autoplay waits for the finger', async ({ page }) => {
    await mount(page, carousel('autoplay loop interval="300"'));
    const up = await swipe(page, -40, 0, false);
    const before = (await changes(page)).length;
    // Nothing says that a slide will not come, so give it the time of three.
    await page.evaluate(() => new Promise((r) => setTimeout(r, 1000)));
    expect((await changes(page)).length).toBe(before);
    await up();
    await expect.poll(async () => (await changes(page)).length).toBeGreaterThan(before);
  });
});
