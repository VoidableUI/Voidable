// SPDX-License-Identifier: MIT
//
// Closing a toast, an alert and a banner by touch: close-on-swipe and close-on-two-finger-tap.
//
// Touches are dispatched as TouchEvents one frame apart, with real timestamps, in the engines that can construct them.
// The Chromium tests send the same gestures through the DevTools protocol, so the browser's own input pipeline decides
// what scrolls, what clicks and what opens a menu. The rules for what is a gesture are in
// packages/ui/tests/touch-dismiss.test.ts.
import { test, expect, load, settle, expectAnimationsDone, type Page } from '../helpers/test';

test.use({ hasTouch: true });

type Point = { x: number; y: number };
const BOTH = 'close-on-swipe close-on-two-finger-tap';

/** Puts a notice with a link and a button first on the page (a toast in its container), with something to scroll below. */
async function put(page: Page, name: string, attributes: string) {
  await page.evaluate(
    async ([name, attributes]) => {
      const notice =
        `<void-${name} id="notice" ${name === 'toast' ? 'duration="0"' : ''} ${attributes}>` +
        `<void-${name}-description>Your changes were saved.</void-${name}-description>` +
        `<void-${name}-actions><button type="button" id="undo">Undo this change</button></void-${name}-actions>` +
        `<void-${name}-close><button type="button" aria-label="Dismiss">x</button></void-${name}-close></void-${name}>`;
      document.body.insertAdjacentHTML('afterbegin', name === 'toast' ? `<void-toast-container placement="top-left">${notice}</void-toast-container>` : notice);
      document.body.insertAdjacentHTML('beforeend', '<div style="height: 3000px"></div>');
      const log: string[] = ((window as any).__log = []);
      const el = document.getElementById('notice') as any;
      el.addEventListener('void-close', (e: CustomEvent) => log.push(e.detail.reason));
      document.getElementById('undo')!.addEventListener('click', () => log.push('click'));
      await el.updateComplete;
    },
    [name, attributes],
  );
  await settle(page);
  await expectAnimationsDone(page.locator('#notice'));
}

const log = (page: Page) => page.evaluate(() => (window as any).__log as string[]);
const keep = (page: Page) => page.evaluate(() => document.getElementById('notice')!.addEventListener('void-close', (e) => e.preventDefault()));
const notice = (page: Page) => page.locator('#notice');
const left = (page: Page) => page.evaluate(() => document.getElementById('notice')!.getBoundingClientRect().left);

/**
 * Plays fingers on `selector`, one frame a step: each finger is its offsets from the centre of the element, the first
 * where it lands. Returns the notice's shift, opacity and whether the last move was taken from the browser, while the
 * fingers are still down. `hold` stands still for that many frames before lifting.
 */
async function touch(page: Page, selector: string, fingers: Array<Array<[number, number]>>, hold = 0) {
  return page.evaluate(
    async ({ selector, fingers, hold }) => {
      const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
      const target = document.querySelector(selector)!;
      const host = document.getElementById('notice')!;
      const before = host.getBoundingClientRect().left;
      const r = target.getBoundingClientRect();
      const at = (step: number) =>
        fingers.map((f, identifier) => {
          const [dx, dy] = f[Math.min(step, f.length - 1)];
          return new Touch({ identifier, target, clientX: r.left + r.width / 2 + dx, clientY: r.top + r.height / 2 + dy });
        });
      const send = (type: string, touches: Touch[], changedTouches: Touch[]) =>
        !target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches, targetTouches: touches, changedTouches }));
      const steps = Math.max(...fingers.map((f) => f.length));
      const down = at(0);
      down.forEach((t, i) => send('touchstart', down.slice(0, i + 1), [t]));
      let taken = false;
      for (let step = 1; step < steps; step++) {
        await frame();
        taken = send('touchmove', at(step), at(step));
      }
      for (let i = 0; i < Math.max(1, hold); i++) await frame();
      const during = { shift: host.getBoundingClientRect().left - before, opacity: Number(getComputedStyle(host).opacity), taken };
      const up = at(steps);
      up.forEach((t, i) => send('touchend', up.slice(i + 1), [t]));
      return during;
    },
    { selector, fingers, hold },
  );
}

/** One finger going to `to` in eight moves. */
const path = (x: number, y = 0): Array<[number, number]> => Array.from({ length: 9 }, (_, i) => [(x * i) / 8, (y * i) / 8]);

test.beforeEach(async ({ page }) => {
  await load(page, '/swipe');
});

for (const name of ['toast', 'alert', 'banner']) {
  const text = `#notice void-${name}-description`;

  test.describe(`${name} closed by touch`, () => {
    test.beforeEach(async ({ page }) => {
      const constructible = await page.evaluate(() => {
        try {
          return !!new Touch({ identifier: 0, target: document.body });
        } catch {
          return false;
        }
      });
      test.skip(!constructible, 'no constructible Touch in this engine (WebKit outside iOS)');
    });

    test('neither gesture does anything without its attribute', async ({ page }) => {
      await put(page, name, '');
      expect(await touch(page, text, [path(200)])).toEqual({ shift: 0, opacity: 1, taken: false });
      await touch(page, text, [[[-20, 0]], [[20, 0]]]);
      expect(await log(page)).toEqual([]);
      await expect(notice(page)).toHaveCount(1);
    });

    for (const dx of [100, -100]) {
      test(`a swipe to the ${dx > 0 ? 'right' : 'left'} moves and fades it, then closes it`, async ({ page }) => {
        await put(page, name, 'close-on-swipe');
        const during = await touch(page, text, [path(dx)]);
        expect(during.shift).toBeCloseTo(dx, 0);
        expect(during.opacity).toBeLessThan(1);
        expect(during.taken).toBe(true);
        await expect(notice(page)).toHaveCount(0);
        expect(await log(page)).toEqual(['swipe']);
      });
    }

    test('a short slow swipe, and a cancelled one, snap back', async ({ page }) => {
      await put(page, name, 'close-on-swipe');
      const start = await left(page);
      expect((await touch(page, text, [path(40)], 12)).shift).toBeCloseTo(40, 0);
      await expectAnimationsDone(notice(page));
      expect(await left(page)).toBeCloseTo(start, 0);
      expect(await log(page)).toEqual([]);
      await keep(page);
      await touch(page, text, [path(150)]);
      await expectAnimationsDone(notice(page));
      expect(await left(page)).toBeCloseTo(start, 0);
      await expect(notice(page)).toHaveCSS('opacity', '1');
      expect(await log(page)).toEqual(['swipe']);
    });

    test('with reduced motion a swipe closes it without moving it', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await put(page, name, 'close-on-swipe');
      expect((await touch(page, text, [path(100)])).shift).toBe(0);
      expect(await log(page)).toEqual(['swipe']);
    });

    test('a two-finger tap closes it; a pinch and a two-finger drag do not', async ({ page }) => {
      await put(page, name, BOTH);
      await touch(page, text, [path(-60), path(60)]);
      await touch(page, text, [path(100), path(120)]);
      expect(await log(page)).toEqual([]);
      await touch(page, text, [[[-20, 0]], [[20, 0]]]);
      await expect(notice(page)).toHaveCount(0);
      expect(await log(page)).toEqual(['two-finger-tap']);
    });
  });

  test.describe(`${name} closed through the browser's touch input`, () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'DevTools protocol touch input');

    /** Sends `steps` (the fingers that are down in each) and lifts them one after the other. */
    async function input(page: Page, steps: Point[][]) {
      const cdp = await page.context().newCDPSession(page);
      const points = (step: Point[]) => step.map(({ x, y }, id) => ({ x, y, id }));
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(steps[0]) });
      for (const step of steps.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(step) });
      for (let n = steps.at(-1)!.length - 1; n >= 0; n--) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: points(steps.at(-1)!).slice(0, n) });
      }
      await settle(page);
    }
    const centre = async (page: Page, selector: string): Promise<Point> => {
      const b = (await page.locator(selector).boundingBox())!;
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    const line = (from: Point, dx: number, dy: number) => Array.from({ length: 11 }, (_, i) => [{ x: from.x + (dx * i) / 10, y: from.y + (dy * i) / 10 }]);

    test('a tap on its button clicks, and a swipe that starts there closes without a click', async ({ page }) => {
      await put(page, name, `${BOTH} close-on-right-click`);
      const button = await centre(page, '#undo');
      await input(page, [[button]]);
      await expect.poll(() => log(page)).toEqual(['click']);
      await input(page, line(button, 120, 0));
      await expect(notice(page)).toHaveCount(0);
      expect(await log(page)).toEqual(['click', 'swipe']);
    });

    test('a vertical drag on it scrolls the page', async ({ page }) => {
      await put(page, name, BOTH);
      // Room above, so an alert and a banner, which move with the page, are still in view when it is scrolled.
      await page.evaluate(() => (document.body.style.paddingTop = '100px'));
      await page.evaluate(() => addEventListener('scrollend', () => ((window as any).__ends = ((window as any).__ends ?? 0) + 1)));
      const ends = () => page.evaluate(() => (window as any).__ends ?? 0);
      const scrolled = () => page.evaluate(() => scrollY);
      const from = await centre(page, text);
      await input(page, line({ x: from.x, y: from.y + 200 }, 0, -200));
      // A quick drag ends in a fling, which goes on through a `scrollTo`: wait until it is over.
      await expect.poll(ends, 'a drag on the page scrolls it').toBe(1);
      expect(await scrolled()).toBeGreaterThan(50);
      await page.evaluate(() => scrollTo(0, 100));
      await expect.poll(ends).toBe(2);
      expect(await scrolled()).toBe(100);
      const on = await centre(page, text);
      expect(on.y, 'the notice is in view').toBeGreaterThan(0);
      // Finger down moves the page up.
      await input(page, line(on, 5, 80));
      await expect.poll(scrolled, 'a drag on the notice scrolls the page').toBeLessThan(100);
      expect(await log(page)).toEqual([]);
      await expect(notice(page)).toHaveCount(1);
    });

    test('with all three gestures on, a two-finger tap closes once', async ({ page }) => {
      await put(page, name, `${BOTH} close-on-right-click`);
      await keep(page);
      await page.evaluate(() => addEventListener('contextmenu', (e) => ((window as any).__menu = e.defaultPrevented)));
      const { x, y } = await centre(page, text);
      await input(page, [[{ x: x - 20, y }, { x: x + 20, y }]]);
      await expect.poll(() => log(page)).toEqual(['two-finger-tap']);
      // Chromium sends its contextmenu for the tap, if it does, before the page is idle again.
      await page.evaluate(() => new Promise((r) => requestIdleCallback(r)));
      expect(await log(page)).toEqual(['two-finger-tap']);
      expect(await page.evaluate(() => (window as any).__menu ?? true), 'no menu').toBe(true);
    });

    test('a mouse drag selects its text', async ({ page }) => {
      await put(page, name, BOTH);
      const b = (await page.locator(text).boundingBox())!;
      await page.mouse.move(b.x + 2, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + 120, b.y + b.height / 2, { steps: 5 });
      await page.mouse.up();
      expect(await page.evaluate(() => String(getSelection()).length)).toBeGreaterThan(3);
      expect(await log(page)).toEqual([]);
      await expect(notice(page)).toHaveCount(1);
    });
  });
}

test('a swipe on an alert in a drawer closes the alert, not the drawer', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'no constructible Touch in this engine (WebKit outside iOS)');
  await page.evaluate(() => {
    document.getElementById('d-right-text')!.insertAdjacentHTML(
      'beforebegin',
      '<void-alert id="notice" close-on-swipe><void-alert-description>Saved</void-alert-description><void-alert-close><button type="button" aria-label="Dismiss">x</button></void-alert-close></void-alert>',
    );
    (document.getElementById('d-right') as any).open = true;
  });
  await settle(page);
  await expectAnimationsDone(page.locator('#d-right'));
  await touch(page, '#notice void-alert-description', [path(200)]);
  await settle(page);
  await expect(notice(page)).toHaveCount(0);
  expect(await page.evaluate(() => (document.getElementById('d-right') as any).open)).toBe(true);
});
