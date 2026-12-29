// SPDX-License-Identifier: MIT
//
// A touch that scrolls does not activate the row it began on (packages/ui/src/touch-scroll.ts).
//
// Chromium takes real touch input through the DevTools protocol: it clicks after a drag of up to 15 px. Firefox and
// WebKit take only a tap from Playwright, so there the drag is dispatched, and the tap is real.
import type { CDPSession } from '@playwright/test';
import { test, expect, load, settle, type Page } from '../helpers/test';

test.use({ hasTouch: true, viewport: { width: 800, height: 1100 } });

type Seen = { clicks: string[]; acted: string[] };

test.beforeEach(async ({ page }) => {
  await load(page, '/touch-scroll');
  await page.evaluate(() => {
    const seen: Seen = ((window as any).__seen = { clicks: [], acted: [] });
    const name = (e: Event) => (e.target as Element).textContent!.trim();
    document.addEventListener('click', (e) => seen.clicks.push(name(e)), true);
    for (const type of ['void-click', 'void-change', 'void-sort']) document.addEventListener(type, (e) => seen.acted.push(type));
  });
});

/** What happened since the last call: the browser's clicks, and what components made of them. */
const seen = (page: Page): Promise<Seen> =>
  page.evaluate(() => {
    const s = (window as any).__seen as Seen;
    return { clicks: s.clicks.splice(0), acted: s.acted.splice(0) };
  });

/** A point on the element: near its left edge, `down` px from its top. */
async function point(page: Page, selector: string, down = 20): Promise<{ x: number; y: number }> {
  const box = (await page.locator(selector).first().boundingBox())!;
  return { x: box.x + 30, y: box.y + down };
}

/** Resolves when `selector` has not moved for ten frames. */
const still = (page: Page, selector: string): Promise<void> =>
  page.locator(selector).evaluate(async (el) => {
    for (let same = 0, last = el.scrollTop; same < 10; same++) {
      await new Promise((r) => requestAnimationFrame(r));
      if (el.scrollTop !== last) same = 0;
      last = el.scrollTop;
    }
  });

test.describe('real touch input (Chromium)', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'DevTools protocol touch input');
  let cdp: CDPSession;
  test.beforeEach(async ({ page }) => {
    cdp = await page.context().newCDPSession(page);
  });

  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0, timestamp?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, timestamp, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const drag = async ({ x, y }: { x: number; y: number }, dx: number, dy: number, steps = 4) => {
    await send('touchStart', x, y);
    for (let i = 1; i <= steps; i++) await send('touchMove', x + (dx * i) / steps, y + (dy * i) / steps);
    await send('touchEnd');
  };
  /** A flick of 120 px in 60 ms, by the events' own times: how fast the test runs does not change its speed. */
  const fling = async ({ x, y }: { x: number; y: number }) => {
    const start = Date.now() / 1000;
    await send('touchStart', x, y, start);
    for (let i = 1; i <= 6; i++) await send('touchMove', x, y - i * 20, start + i / 100);
    await send('touchEnd', 0, 0, start + 0.07);
  };

  for (const [where, selector, down] of [['one scroller', '#one', 150], ['a nested scroller', '#inner', 100]] as const) {
    test(`${where}: a drag inside the browser's own slop clicks, and activates nothing`, async ({ page }) => {
      const at = await point(page, selector, down);
      for (const px of [12, 14]) {
        await drag(at, 0, -px);
        await expect.poll(async () => (await seen(page)).clicks.length, `${px} px`).toBe(1);
        await settle(page);
        expect((await seen(page)).acted, `${px} px`).toEqual([]);
      }
      await drag(at, 0, -5);
      await expect.poll(async () => (await seen(page)).acted, 'a finger that rolls').toEqual(['void-click']);
    });

    test(`${where}: a slow drag and a fling activate nothing; a tap once it has settled does`, async ({ page }) => {
      const at = await point(page, selector, down);
      await drag(at, 0, -90, 12);
      await still(page, selector);
      await fling(at);
      await still(page, selector);
      expect(await page.locator(selector).evaluate((el) => el.scrollTop)).toBeGreaterThan(200);
      expect((await seen(page)).acted).toEqual([]);
      // The box has stood still for ten frames; a press counts as stopping it for 300 ms.
      await page.waitForFunction((t) => performance.now() - t > 350, await page.evaluate(() => performance.now()));
      await send('touchStart', at.x, at.y);
      await send('touchEnd');
      await expect.poll(async () => (await seen(page)).acted).toEqual(['void-click']);
    });

    test(`${where}: the tap that stops a fling activates nothing`, async ({ page }) => {
      const at = await point(page, selector, down);
      await fling(at);
      // Still moving: two frames in a row at different places.
      await page.locator(selector).evaluate(async (el) => {
        for (let last = -1; el.scrollTop === last || last < 0; ) {
          last = el.scrollTop;
          await new Promise((r) => requestAnimationFrame(r));
        }
      });
      await send('touchStart', at.x, at.y);
      await send('touchEnd');
      await still(page, selector);
      expect((await seen(page)).acted).toEqual([]);
    });
  }

  test('a button in a scroller: the same', async ({ page }) => {
    const at = await point(page, '#buttons void-button', 10);
    await drag(at, 0, -13);
    await expect.poll(async () => (await seen(page)).clicks.length).toBe(1);
    await settle(page);
    expect((await seen(page)).acted).toEqual([]);
    await drag(at, 0, 0);
    await expect.poll(async () => (await seen(page)).acted).toEqual(['void-click']);
  });

  test('tabs in a scrolling row, and a sort button', async ({ page }) => {
    for (const [selector, event] of [['#tabs void-tabs-trigger:nth-child(2)', 'void-change'], ['#table th button', 'void-sort']] as const) {
      const box = (await page.locator(selector).boundingBox())!;
      const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await drag(at, -13, 0);
      await expect.poll(async () => (await seen(page)).clicks.length, selector).toBe(1);
      await settle(page);
      expect((await seen(page)).acted, selector).toEqual([]);
      await drag(at, 0, 0);
      await expect.poll(async () => (await seen(page)).acted, selector).toEqual([event]);
    }
  });

  test('a list that the page keeps scrolling after a touch scroll takes taps', async ({ page }) => {
    const at = await point(page, '#one', 150);
    await drag(at, 0, -90, 12);
    // From here on it follows new content, as a chat does.
    await page.locator('#one').evaluate((el) => {
      const list = el.querySelector('void-list')!;
      const follow = () => {
        const row = document.createElement('void-list-item');
        row.toggleAttribute('interactive', true);
        row.textContent = 'New';
        list.append(row);
        el.scrollTop = el.scrollHeight;
        (window as any).__follow = requestAnimationFrame(follow);
      };
      follow();
    });
    await page.waitForFunction((t) => performance.now() - t > 500, await page.evaluate(() => performance.now()));
    await send('touchStart', at.x, at.y);
    await send('touchEnd');
    await expect.poll(async () => (await seen(page)).acted).toEqual(['void-click']);
    await page.evaluate(() => cancelAnimationFrame((window as any).__follow));
  });
});

test('a real tap works, also right after the page scrolled the list itself', async ({ page }) => {
  for (const to of [0, 400, 80]) {
    await page.locator('#one').evaluate((el, top) => el.scrollTo(0, top), to);
    const { x, y } = await point(page, '#one', 150);
    await page.touchscreen.tap(x, y);
    await expect.poll(async () => (await seen(page)).acted).toEqual(['void-click']);
  }
});

test('a mouse that moves while pressed still clicks', async ({ page }) => {
  const { x, y } = await point(page, '#rows void-list-item', 5);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 20, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await seen(page)).acted).toEqual(['void-click']);
});

test('the events of a drag that an engine ends in a click activate nothing', async ({ page }) => {
  const acted = await page.evaluate(async () => {
    const box = document.getElementById('one')!;
    const row = box.querySelectorAll('void-list-item')[3];
    let acted = 0;
    row.addEventListener('void-click', () => acted++);
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const at = (y: number) => ({ bubbles: true, composed: true, cancelable: true, clientX: 60, clientY: y });
    const pointer = (type: string, y: number) => row.dispatchEvent(new PointerEvent(type, { ...at(y), isPrimary: true, pointerId: 9, pointerType: 'touch' }));
    const press = async (move: number, scroll: number) => {
      pointer('pointerdown', 200);
      await frame();
      pointer('pointermove', 200 - move);
      box.scrollTop += scroll;
      await frame();
      await frame();
      pointer('pointerup', 200 - move);
      row.dispatchEvent(new MouseEvent('click', { ...at(200 - move), detail: 1 }));
      const n = acted;
      acted = 0;
      return n;
    };
    const wait = () => new Promise((r) => setTimeout(r, 350));
    const out = { drag: await press(40, 40), stops: await press(0, 0), next: await press(0, 0), withFinger: 0, page: 0 };
    await wait();
    out.withFinger = await press(8, 8);
    await wait();
    out.page = await press(0, 120);
    return out;
  });
  expect(acted).toEqual({ drag: 0, stops: 0, next: 1, withFinger: 0, page: 1 });
});
