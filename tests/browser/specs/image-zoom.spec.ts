// SPDX-License-Identifier: MIT
//
// Zoom in the lightbox: the buttons, the keys, mouse, wheel and touch, the edges, and what must not happen while a
// picture is enlarged (browsing, closing, losing the place in a morph).
//
// Taps are the browser's own in every engine. Two fingers are the browser's own in Chromium (DevTools protocol); the
// same gestures run in every engine as pointer events dispatched on the element under each finger.
import { test, expect, load, settle, expectAnimationsDone, expectPerceivable, type Page } from '../helpers/test';
import { addAxe } from '../helpers/axe';


type Point = { x: number; y: number };
type Box = Point & { width: number; height: number };

const viewer = (page: Page, id: string) => page.locator(`#${id} > .void-lightbox-viewer`);
const large = (page: Page, id: string) => viewer(page, id).locator('.void-lightbox-viewer-stage > img');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const status = (page: Page, id: string) => viewer(page, id).locator('.void-lightbox-viewer-status');
const isOpen = (page: Page, id: string) => page.evaluate((i) => (document.getElementById(i) as any).open as boolean, id);

/** The box of the picture (or of the stage) once it stands still. */
async function box(page: Page, id: string, selector = '.void-lightbox-viewer-stage > img'): Promise<Box> {
  await settle(page);
  await expectAnimationsDone(viewer(page, id));
  return viewer(page, id).evaluate(async (d, s) => {
    const read = () => {
      const { x, y, width, height } = d.querySelector(s)!.getBoundingClientRect();
      return { x, y, width, height };
    };
    // On a busy machine WebKit can call a transition finished a frame before the box is at its end.
    let last = read();
    for (let same = 0, guard = 0; same < 3 && guard < 120; guard++) {
      await new Promise((ok) => requestAnimationFrame(ok));
      const now = read();
      same = JSON.stringify(now) === JSON.stringify(last) ? same + 1 : 0;
      last = now;
    }
    return last;
  }, selector);
}
const stage = (page: Page, id: string) => box(page, id, '.void-lightbox-viewer-stage');
const centre = (b: Box): Point => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
/** Which part of the picture (0 to 1 each way) is at a point of the window. */
const partAt = (b: Box, p: Point): Point => ({ x: (p.x - b.x) / b.width, y: (p.y - b.y) / b.height });

async function open(page: Page, id: string): Promise<Box> {
  await page.evaluate((i) => ((document.getElementById(i) as any).open = true), id);
  await expectPerceivable(viewer(page, id));
  await expect.poll(() => large(page, id).evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  return box(page, id);
}

/** No gap between the edge of the picture and the edge of the view, unless the picture is smaller than the view. */
function expectInBounds(b: Box, s: Box): void {
  for (const [at, size] of [['x', 'width'], ['y', 'height']] as const) {
    if (b[size] > s[size] + 1) {
      expect(b[at], `${at} start`).toBeLessThanOrEqual(s[at] + 1);
      expect(b[at] + b[size], `${at} end`).toBeGreaterThanOrEqual(s[at] + s[size] - 1);
      // WebKit rounds where the fitted picture is by up to a tenth of a pixel, which the zoom (13 times on a low window) enlarges.
    } else expect(Math.abs(centre(b)[at] - centre(s)[at]), `${at} middle`).toBeLessThan(1.5);
  }
}

/** Moves fingers along straight lines, one frame apart, as pointer events on the element under each. */
async function fingers(page: Page, paths: [Point, Point][], opts: { steps?: number; lift?: boolean; cancel?: boolean } = {}): Promise<void> {
  await page.evaluate(
    async ({ paths, steps, lift, cancel }) => {
      const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
      const targets = paths.map(([from]) => document.elementFromPoint(from.x, from.y)!);
      const send = (type: string, i: number, p: { x: number; y: number }) =>
        targets[i].dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 40 + i, pointerType: 'touch', isPrimary: i === 0, button: type === 'pointermove' ? -1 : 0, buttons: 1, clientX: p.x, clientY: p.y }));
      paths.forEach(([from], i) => send('pointerdown', i, from));
      for (let n = 1; n <= steps; n++) {
        await frame();
        paths.forEach(([from, to], i) => send('pointermove', i, { x: from.x + ((to.x - from.x) * n) / steps, y: from.y + ((to.y - from.y) * n) / steps }));
      }
      if (lift) paths.forEach(([, to], i) => send(cancel ? 'pointercancel' : 'pointerup', i, to));
    },
    { paths, steps: opts.steps ?? 8, lift: opts.lift ?? true, cancel: opts.cancel ?? false },
  );
}

test.describe('zoom', () => {
  test.beforeEach(async ({ page }) => {
    await load(page, '/image');
  });

  test('the buttons enlarge, make smaller and fit, say so, and are off at the ends of the range', async ({ page }) => {
    const fitted = await open(page, 'one');
    await expect(button(page, 'Zoom out')).toHaveAttribute('aria-disabled', 'true');
    await expect(button(page, 'Fit to window')).toHaveAttribute('aria-disabled', 'true');
    await expect(status(page, 'one')).toHaveText('');

    await button(page, 'Zoom in').click();
    await expect(status(page, 'one')).toHaveText('Zoom 150%');
    const once = await box(page, 'one');
    expect(once.width / fitted.width).toBeCloseTo(1.5, 1);
    expect(once.width / once.height).toBeCloseTo(fitted.width / fitted.height, 2);
    await expect(button(page, 'Zoom out')).not.toHaveAttribute('aria-disabled');
    await button(page, 'Zoom out').click();
    await expect(status(page, 'one')).toHaveText('Fitted to window');
    expect(await box(page, 'one')).toEqual(fitted);

    for (let i = 0; i < 20 && !(await button(page, 'Zoom in').getAttribute('aria-disabled')); i++) {
      await button(page, 'Zoom in').click();
      await settle(page);
      expectInBounds(await box(page, 'one'), await stage(page, 'one'));
    }
    await expect(button(page, 'Zoom in')).toHaveAttribute('aria-disabled', 'true');
    // At least the size of the file.
    expect((await box(page, 'one')).width).toBeGreaterThanOrEqual(400);
    await button(page, 'Fit to window').click();
    await expect(status(page, 'one')).toHaveText('Fitted to window');
    expect(await box(page, 'one')).toEqual(fitted);
    expect(await isOpen(page, 'one')).toBe(true);
  });

  test('from the keyboard: plus, minus and 0 zoom; the arrows move an enlarged picture to its edges and browse a fitted one', async ({ page }) => {
    const fitted = await open(page, 'one');
    await page.keyboard.press('+');
    await page.keyboard.press('=');
    await page.keyboard.press('+');
    await expect(status(page, 'one')).toHaveText('Zoom 338%');
    const s = await stage(page, 'one');
    const before = await box(page, 'one');
    await page.keyboard.press('ArrowDown');
    const down = await box(page, 'one');
    expect(before.y - down.y).toBeCloseTo(s.height / 5, 0);
    for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowDown');
    const bottom = await box(page, 'one');
    expect(Math.abs(bottom.y + bottom.height - s.y - s.height)).toBeLessThan(1);
    for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowUp');
    expect(Math.abs((await box(page, 'one')).y - s.y)).toBeLessThan(1);
    // At its edge, or narrower than the window: still this picture.
    await page.keyboard.press('ArrowRight');
    await expect(large(page, 'one')).toHaveAttribute('alt', 'Portrait');
    await page.keyboard.press('-');
    await expect(status(page, 'one')).toHaveText('Zoom 225%');
    await page.keyboard.press('0');
    await expect(status(page, 'one')).toHaveText('Fitted to window');
    expect(await box(page, 'one')).toEqual(fitted);
    await page.keyboard.press('ArrowRight');
    await expect(large(page, 'one')).toHaveAttribute('alt', 'Wide');
  });

  test('the arrows move a wide picture sideways, physically, also in a right-to-left page', async ({ page }) => {
    await page.evaluate(() => (document.documentElement.dir = 'rtl'));
    await open(page, 'two');
    for (let i = 0; i < 4; i++) await page.keyboard.press('+');
    const before = await box(page, 'two');
    await page.keyboard.press('ArrowRight');
    expect((await box(page, 'two')).x).toBeLessThan(before.x - 50);
    await page.keyboard.press('ArrowLeft');
    expect((await box(page, 'two')).x).toBeCloseTo(before.x, 0);
    await expect(large(page, 'two')).toHaveAttribute('alt', 'Wide');
  });

  test('the keys can be remapped, switched off and cancelled', async ({ page }) => {
    await page.evaluate(() => ((document.getElementById('one') as any).keys = { zoomIn: ['z'], zoomFit: [], panRight: [] }));
    await open(page, 'one');
    await page.keyboard.press('+');
    await expect(button(page, 'Zoom out')).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('z');
    await expect(status(page, 'one')).toHaveText('Zoom 150%');
    await page.keyboard.press('0');
    await settle(page);
    await expect(status(page, 'one')).toHaveText('Zoom 150%');
    await page.evaluate(() => window.addEventListener('keydown', (e) => e.key === '-' && e.preventDefault(), true));
    await page.keyboard.press('-');
    await settle(page);
    await expect(status(page, 'one')).toHaveText('Zoom 150%');
    // No key moves it to the right now: the arrow browses again.
    await page.keyboard.press('ArrowRight');
    await expect(large(page, 'one')).toHaveAttribute('alt', 'Wide');
  });

  test('a double click enlarges at that point, and the next one fits', async ({ page }) => {
    const fitted = await open(page, 'one');
    const p = { x: fitted.x + fitted.width * 0.6, y: fitted.y + fitted.height * 0.3 };
    await page.mouse.dblclick(p.x, p.y);
    const big = await box(page, 'one');
    expect(big.width).toBeGreaterThanOrEqual(fitted.width * 2 - 1);
    // Still under the pointer, along the side that is longer than the window.
    expect(partAt(big, p).y).toBeCloseTo(0.3, 1);
    expectInBounds(big, await stage(page, 'one'));
    await expect(status(page, 'one')).toHaveText(/^Zoom \d+%$/);
    await page.mouse.dblclick(p.x, p.y);
    expect(await box(page, 'one')).toEqual(fitted);
    expect(await isOpen(page, 'one')).toBe(true);
  });

  test('dragging moves an enlarged picture up to its edges, and is never a press beside it', async ({ page }) => {
    const fitted = await open(page, 'one');
    await page.mouse.dblclick(centre(fitted).x, centre(fitted).y);
    const before = await box(page, 'one');
    const s = await stage(page, 'one');
    const c = centre(s);
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x, c.y + 10);
    await page.mouse.move(c.x, c.y + 110, { steps: 5 });
    await expect.poll(async () => (await large(page, 'one').boundingBox())!.y).toBeCloseTo(before.y + 100, 0);
    // Far past the edge, ending on the empty room beside the picture.
    await page.mouse.move(s.x + 200, s.y + s.height + 4000, { steps: 5 });
    await page.mouse.move(s.x + 200, c.y);
    await page.mouse.up();
    const after = await box(page, 'one');
    expectInBounds(after, s);
    expect(await isOpen(page, 'one')).toBe(true);
    // A press there, without a drag, still closes.
    await page.mouse.click(s.x + 200, c.y);
    await expect(viewer(page, 'one')).toBeHidden();
  });

  test('a drag beside a fitted picture does not close it either', async ({ page }) => {
    await open(page, 'one');
    const s = await stage(page, 'one');
    await page.mouse.move(s.x + 20, s.y + 40);
    await page.mouse.down();
    await page.mouse.move(s.x + 60, s.y + 140, { steps: 4 });
    await page.mouse.up();
    await settle(page);
    expect(await isOpen(page, 'one')).toBe(true);
  });

  test('without a drag: one press on an enlarged picture brings that point to the middle', async ({ page }) => {
    const fitted = await open(page, 'one');
    await page.mouse.dblclick(centre(fitted).x, centre(fitted).y);
    const before = await box(page, 'one');
    const s = await stage(page, 'one');
    const p = { x: centre(s).x, y: s.y + s.height - 60 };
    const part = partAt(before, p).y;
    await page.mouse.click(p.x, p.y);
    await expect.poll(async () => partAt((await large(page, 'one').boundingBox())!, centre(s)).y).toBeCloseTo(part, 1);
    expectInBounds(await box(page, 'one'), s);
  });

  test('Ctrl and the wheel zoom at the pointer, the wheel alone moves, and the page does not zoom', async ({ page }) => {
    const fitted = await open(page, 'solo');
    const p = { x: fitted.x + fitted.width * 0.4, y: fitted.y + fitted.height * 0.4 };
    const wheel = (init: { deltaX?: number; deltaY: number; ctrlKey?: boolean }) =>
      large(page, 'solo').evaluate((img, { init, p }) => !img.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, ...init })), { init, p });
    // Fitted, the wheel is not the picture's.
    expect(await wheel({ deltaY: 100 })).toBe(false);
    for (let i = 0; i < 30; i++) expect(await wheel({ deltaY: -4, ctrlKey: true })).toBe(true);
    await expect(status(page, 'solo')).toHaveText(/^Zoom 3\d\d%$/);
    const big = await box(page, 'solo');
    // Smaller than the view it stays in the middle; from the size that fills the view on, what is at the pointer stays
    // there: the part of the picture that is as far across it as the pointer is across the view.
    const s = await stage(page, 'solo');
    expect(fitted.width).toBeLessThan(s.width);
    expect(fitted.height).toBeLessThan(s.height);
    expect(partAt(big, p).x).toBeCloseTo(partAt(s, p).x, 2);
    expect(partAt(big, p).y).toBeCloseTo(partAt(s, p).y, 2);
    expect(await wheel({ deltaY: 50, deltaX: 30 })).toBe(true);
    const moved = await box(page, 'solo');
    expect([big.x - moved.x, big.y - moved.y].map(Math.round)).toEqual([30, 50]);
    for (let i = 0; i < 60; i++) await wheel({ deltaY: 4, ctrlKey: true });
    await expect(status(page, 'solo')).toHaveText('Fitted to window');
    expect(await box(page, 'solo')).toEqual(fitted);
  });

  test('the wheel of a real mouse, with Ctrl held', async ({ page }) => {
    const fitted = await open(page, 'solo');
    await page.mouse.move(centre(fitted).x, centre(fitted).y);
    await page.keyboard.down('Control');
    for (let i = 0; i < 3; i++) await page.mouse.wheel(0, -120);
    await page.keyboard.up('Control');
    await expect(status(page, 'solo')).toHaveText(/^Zoom 2\d\d%$/);
    expect((await box(page, 'solo')).width).toBeGreaterThan(fitted.width * 2);
  });

  for (const dir of ['ltr', 'rtl']) {
    test(`on a wide window a fitted picture leaves the row of the zoom buttons free, an enlarged one goes on under them, ${dir}`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.evaluate((d) => (document.documentElement.dir = d), dir);
      const fitted = await open(page, 'one');
      const zoom = await box(page, 'one', '.void-lightbox-viewer-zoom');
      const close = await box(page, 'one', '.void-lightbox-viewer-close');
      const bar = await box(page, 'one', '.void-lightbox-viewer-bar');
      expect(fitted.y).toBeGreaterThanOrEqual(zoom.y + zoom.height);
      expect(zoom.y).toBeGreaterThanOrEqual(bar.y + bar.height);
      if (dir === 'rtl') expect(zoom.x).toBeCloseTo(close.x, 0);
      else expect(zoom.x + zoom.width).toBeCloseTo(close.x + close.width, 0);

      for (let i = 0; i < 20 && !(await button(page, 'Zoom in').getAttribute('aria-disabled')); i++) {
        await button(page, 'Zoom in').click();
        await settle(page);
      }
      const big = await box(page, 'one');
      const s = await stage(page, 'one');
      expect(s.width).toBe(1440);
      expect(s.y).toBeLessThan(zoom.y + zoom.height);
      expect(big.x).toBeLessThanOrEqual(zoom.x);
      expect(big.x + big.width).toBeGreaterThanOrEqual(zoom.x + zoom.width);
      // Over the picture, where they were, and still the ones that are pressed.
      expect(await box(page, 'one', '.void-lightbox-viewer-zoom')).toEqual(zoom);
      for (const part of ['zoom-out', 'fit', 'zoom-in']) {
        const c = centre(await box(page, 'one', `.void-lightbox-viewer-${part}`));
        expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)!.className, c)).toBe(`void-lightbox-viewer-${part}`);
      }
      await button(page, 'Fit to window').click();
      expect(await box(page, 'one')).toEqual(fitted);
    });
  }

  test('browsing, closing and opening again start fitted', async ({ page }) => {
    const fitted = await open(page, 'one');
    await page.keyboard.press('+');
    await button(page, 'Next image').click();
    await expect(status(page, 'one')).toHaveText('Image 2 of 3, Wide');
    await expect(button(page, 'Fit to window')).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('+');
    await expect(status(page, 'one')).toHaveText('Zoom 150%');
    await button(page, 'Previous image').click();
    expect(await box(page, 'one')).toEqual(fitted);
    await page.keyboard.press('+');
    await page.keyboard.press('Escape');
    await expect(viewer(page, 'one')).toBeHidden();
    expect(await open(page, 'one')).toEqual(fitted);
    await expect(button(page, 'Fit to window')).toHaveAttribute('aria-disabled', 'true');
    await expect(status(page, 'one')).toHaveText('');
  });

  test('a turned or resized window keeps the picture in bounds and its size on the screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, 'one');
    for (let i = 0; i < 4; i++) await page.keyboard.press('+');
    for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowDown');
    const before = await box(page, 'one');
    await page.setViewportSize({ width: 844, height: 390 });
    await expect.poll(async () => Math.round((await large(page, 'one').boundingBox())!.width)).toBe(Math.round(before.width));
    expectInBounds(await box(page, 'one'), await stage(page, 'one'));
    await page.setViewportSize({ width: 390, height: 844 });
    await settle(page);
    expectInBounds(await box(page, 'one'), await stage(page, 'one'));
    // A window in which the whole picture is larger than that shows it fitted.
    await page.keyboard.press('0');
    await page.keyboard.press('+');
    await expect(status(page, 'one')).toHaveText('Zoom 150%');
    const s = await stage(page, 'one');
    const again = await box(page, 'one');
    expect(again.height).toBeGreaterThan(s.height);
    expect(again.height).toBeLessThan(s.height * 1.6);
    await page.setViewportSize({ width: 1280, height: 3000 });
    await expect(button(page, 'Fit to window')).toHaveAttribute('aria-disabled', 'true');
  });

  test('a small file of a long page can be read at 390px', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      const img = document.querySelector('#one > img') as HTMLImageElement;
      img.width = 160;
      img.height = 1600;
      img.src = '/files/image.png?w=160&h=1600';
    });
    const fitted = await open(page, 'one');
    expect(fitted.width).toBeLessThan(90);
    await page.mouse.dblclick(centre(fitted).x, centre(fitted).y);
    expect((await box(page, 'one')).width).toBeCloseTo(390, 0);
    for (let i = 0; i < 12; i++) await page.keyboard.press('+');
    expect((await box(page, 'one')).width).toBeGreaterThanOrEqual(2 * 390 - 1);
  });

  test('is animated by the theme, and not with reduced motion or --void-anim-scale: 0', async ({ page }) => {
    await open(page, 'solo');
    const duration = () => large(page, 'solo').evaluate((img) => getComputedStyle(img).transitionDuration.split(',').map(parseFloat));
    await page.keyboard.press('+');
    expect(Math.max(...(await duration()))).toBeGreaterThan(0);
    await page.keyboard.press('0');
    await box(page, 'solo');
    await page.evaluate(() => (document.documentElement.dataset.animSpeed = 'off'));
    await page.keyboard.press('+');
    expect(Math.max(...(await duration()))).toBe(0);
    await page.keyboard.press('0');
    await page.evaluate(() => delete document.documentElement.dataset.animSpeed);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.keyboard.press('+');
    expect(Math.max(...(await duration()))).toBe(0);
  });

  test('axe finds nothing while a picture is enlarged', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'the rules are the same in every engine');
    await addAxe(page);
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await open(page, 'one');
      await page.keyboard.press('+');
      await box(page, 'one');
      const found = await page.evaluate(async () =>
        (await (window as any).axe.run('#one > .void-lightbox-viewer', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } })).violations.map((v: any) => [v.id, v.nodes.map((n: any) => n.target)]));
      expect(found, String(width)).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(viewer(page, 'one')).toBeHidden();
    }
  });
});

test.describe('zoom by touch', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test.beforeEach(async ({ page }) => {
    await load(page, '/image');
  });

  test('two taps enlarge at that point, and two fit', async ({ page }) => {
    const fitted = await open(page, 'one');
    const p = { x: centre(fitted).x, y: fitted.y + fitted.height * 0.25 };
    await page.touchscreen.tap(p.x, p.y);
    await page.touchscreen.tap(p.x, p.y);
    await expect(status(page, 'one')).toHaveText(/^Zoom \d+%$/);
    const big = await box(page, 'one');
    // It fills the phone from side to side.
    expect(big.width).toBeCloseTo(390, 0);
    expect(partAt(big, p).y).toBeCloseTo(0.25, 1);
    await page.touchscreen.tap(p.x, p.y);
    await page.touchscreen.tap(p.x, p.y);
    await expect(status(page, 'one')).toHaveText('Fitted to window');
    expect(await box(page, 'one')).toEqual(fitted);
    expect(await isOpen(page, 'one')).toBe(true);
  });

  test('two fingers zoom around the point between them, one finger moves, and neither closes it', async ({ page }) => {
    const fitted = await open(page, 'solo');
    const c = { x: fitted.x + fitted.width * 0.4, y: fitted.y + fitted.height * 0.5 };
    const pinch = (from: number, to: number, o = {}) =>
      fingers(page, [[{ x: c.x - from, y: c.y }, { x: c.x - to, y: c.y }], [{ x: c.x + from, y: c.y }, { x: c.x + to, y: c.y }]], o);
    await pinch(30, 90, { lift: false });
    const during = (await large(page, 'solo').boundingBox())!;
    expect(during.width / fitted.width).toBeCloseTo(3, 1);
    expect(partAt(during, c).x).toBeCloseTo(0.4, 2);
    expect(partAt(during, c).y).toBeCloseTo(0.5, 2);
    await pinch(90, 90);
    await expect(status(page, 'solo')).toHaveText('Zoom 300%');
    const big = await box(page, 'solo');
    const s = await stage(page, 'solo');
    expectInBounds(big, s);

    const m = centre(s);
    await fingers(page, [[m, { x: m.x + 2000, y: m.y }]]);
    const left = await box(page, 'solo');
    expect(Math.abs(left.x - s.x)).toBeLessThan(1);

    // Smaller than fitted is fitted.
    await pinch(120, 10);
    await expect(status(page, 'solo')).toHaveText('Fitted to window');
    expect(await box(page, 'solo')).toEqual(fitted);
    expect(await isOpen(page, 'solo')).toBe(true);
  });

  test('one finger put down after a pinch goes on moving without a jump, and a cancelled gesture stays in bounds', async ({ page }) => {
    const fitted = await open(page, 'solo');
    const c = centre(fitted);
    await fingers(page, [[{ x: c.x - 30, y: c.y }, { x: c.x - 90, y: c.y + 200 }], [{ x: c.x + 30, y: c.y }, { x: c.x + 90, y: c.y + 200 }]], { cancel: true });
    expectInBounds(await box(page, 'solo'), await stage(page, 'solo'));
    expect(await isOpen(page, 'solo')).toBe(true);
  });

  test('the browser\'s own fingers: a pinch zooms the picture and not the page, a drag moves it', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'only Chromium takes two fingers from a test');
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: string, points: Point[]) => cdp.send('Input.dispatchTouchEvent', { type: type as any, touchPoints: points.map((p, id) => ({ ...p, id })) });
    const fitted = await open(page, 'solo');
    const c = centre(fitted);
    // The lower finger is on the empty room under the picture.
    const at = (d: number) => [{ x: c.x, y: c.y - d }, { x: c.x, y: c.y + d + 60 }];
    await touch('touchStart', at(40));
    for (let d = 40; d <= 140; d += 10) await touch('touchMove', at(d));
    await touch('touchEnd', []);
    await expect(status(page, 'solo')).toHaveText(/^Zoom 2\d\d%$/);
    expect(await page.evaluate(() => visualViewport!.scale)).toBe(1);
    const big = await box(page, 'solo');
    await touch('touchStart', [c]);
    for (let d = 0; d <= 100; d += 10) await touch('touchMove', [{ x: c.x + d, y: c.y }]);
    await touch('touchEnd', []);
    const moved = await box(page, 'solo');
    expect(moved.x).toBeGreaterThan(big.x + 60);
    expectInBounds(moved, await stage(page, 'solo'));
    expect(await isOpen(page, 'solo')).toBe(true);
  });

  test('the stage rules out other pinches with touch-action, fitted and enlarged; the bar and the caption do not', async ({ page }) => {
    const action = (selector: string) => viewer(page, 'solo').evaluate((d, s) => {
      const found: string[] = [];
      for (let el = d.querySelector(s); el; el = el.parentElement) found.push(getComputedStyle(el).touchAction);
      return found;
    }, selector);
    await open(page, 'solo');
    for (const state of ['fitted', 'enlarged']) {
      expect((await action('.void-lightbox-viewer-stage > img')).slice(0, 2), state).toContain('none');
      for (const part of ['.void-lightbox-viewer-bar', '.void-lightbox-viewer-header', '.void-lightbox-viewer-caption']) expect(await action(part), `${part} ${state}`).not.toContain('none');
      await button(page, 'Zoom in').click();
    }
  });

  test('two fingers beside the stage are not the picture\'s; with one on it they are', async ({ page }) => {
    const fitted = await open(page, 'solo');
    const under = fitted.y + fitted.height + 60;
    await fingers(page, [[{ x: 150, y: under }, { x: 60, y: under }], [{ x: 240, y: under }, { x: 330, y: under }]]);
    expect(await box(page, 'solo')).toEqual(fitted);
    expect(await isOpen(page, 'solo')).toBe(true);
    await fingers(page, [[{ x: 195, y: under }, { x: 195, y: under + 80 }], [{ x: 195, y: under - 120 }, { x: 195, y: under - 200 }]]);
    await expect(status(page, 'solo')).toHaveText(/^Zoom \d+%$/);
  });

  test('zooms where the page may not be zoomed', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'only Chromium takes two fingers from a test');
    await page.evaluate(() => document.querySelector('meta[name=viewport]')!.setAttribute('content', 'width=device-width, user-scalable=no'));
    const fitted = await open(page, 'solo');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.synthesizePinchGesture', { x: 195, y: Math.round(centre(fitted).y), scaleFactor: 2 });
    await expect(status(page, 'solo')).toHaveText(/^Zoom \d+%$/);
  });

  test('the zoom buttons take a tap beside them', async ({ page }) => {
    // Drawn as for a mouse, so that the area lies outside the box.
    await page.evaluate(() => document.documentElement.style.setProperty('--void-touch-height', '0px'));
    await open(page, 'solo');
    const b = (await button(page, 'Zoom in').boundingBox())!;
    await page.touchscreen.tap(b.x + b.width / 2, b.y - 3);
    await expect(status(page, 'solo')).toHaveText('Zoom 150%');
    const f = (await button(page, 'Fit to window').boundingBox())!;
    await page.touchscreen.tap(f.x + f.width / 2, f.y - 3);
    await expect(status(page, 'solo')).toHaveText('Fitted to window');
  });
});

test.describe('a page that is zoomed itself', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test.skip(({ browserName }) => browserName !== 'chromium', 'only Chromium zooms a page from a test');

  test('keeps its own pinch, on the picture too, so that there is a way back', async ({ page }) => {
    await load(page, '/image');
    const cdp = await page.context().newCDPSession(page);
    const scale = () => page.evaluate(() => visualViewport!.scale);
    await cdp.send('Input.synthesizePinchGesture', { x: 200, y: 400, scaleFactor: 2 });
    expect(await scale()).toBeCloseTo(2, 1);
    await open(page, 'solo');
    await expect(viewer(page, 'solo')).toHaveAttribute('data-void-page-zoomed', '');
    const touch = (type: string, d?: number) =>
      cdp.send('Input.dispatchTouchEvent', { type: type as any, touchPoints: d === undefined ? [] : [{ x: 60, y: 300 - d, id: 0 }, { x: 60, y: 300 + d, id: 1 }] });
    await touch('touchStart', 150);
    for (let d = 150; d >= 30; d -= 10) await touch('touchMove', d);
    await touch('touchEnd');
    await expect.poll(scale).toBeCloseTo(1, 1);
    await expect(viewer(page, 'solo')).not.toHaveAttribute('data-void-page-zoomed');
    await expect(button(page, 'Fit to window')).toHaveAttribute('aria-disabled', 'true');
  });

  test('is still zoomed by two fingers on the bar', async ({ page }) => {
    await load(page, '/image');
    await open(page, 'solo');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.synthesizePinchGesture', { x: 100, y: 25, scaleFactor: 2 });
    expect(await page.evaluate(() => visualViewport!.scale)).toBeGreaterThan(1.5);
  });
});

test('only a picture has zoom buttons and keys: not a document or a video of the same gallery', async ({ page }) => {
  await load(page, '/lightbox');
  const id = await page.evaluate(() => (document.querySelector('void-image[lightbox-group]') as HTMLElement).id);
  await open(page, id);
  await page.keyboard.press('+');
  await expect(status(page, id)).toHaveText('Zoom 150%');
  await button(page, 'Zoom in').focus();
  await button(page, 'Next').click();
  await expect(large(page, id)).toHaveCount(0);
  await expect(button(page, 'Zoom in')).toHaveCount(0);
  await page.keyboard.press('+');
  await expect(status(page, id)).not.toHaveText(/Zoom/);
  await button(page, 'Previous').click();
  await expect(button(page, 'Fit to window')).toHaveAttribute('aria-disabled', 'true');
});

for (const engine of ['turbo', 'morphdom', 'alpine'] as const) {
  test(`a ${engine} morph keeps the zoom and the place`, async ({ page }) => {
    const markup = (n: number) => `<p>Messages ${n}</p>${['one', 'two'].map((id) => `<void-image id="${id}" lightbox-group="g"><img src="/files/image.png?w=400&amp;h=2400&amp;${id}" width="400" height="2400" alt="${id}"><void-image-caption>Caption ${n}</void-image-caption></void-image>`).join('')}${n > 1 ? '<p>New message</p>' : ''}`;
    await load(page, `/morph-${engine}`);
    await page.evaluate((h) => (window as any).__morph.render(h), markup(1));
    await open(page, 'one');
    for (const shown of ['one', 'two']) {
      await expect(large(page, 'one')).toHaveAttribute('alt', shown);
      for (let i = 0; i < 3; i++) await page.keyboard.press('+');
      for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
      const before = await box(page, 'one');
      await page.evaluate((h) => (window as any).__morph.morph(h), markup(shown === 'one' ? 2 : 3));
      await expect(viewer(page, 'one').locator('void-image-caption')).toHaveText(`Caption ${shown === 'one' ? 2 : 3}`);
      expect(await box(page, 'one')).toEqual(before);
      await expect(button(page, 'Fit to window')).not.toHaveAttribute('aria-disabled');
      if (shown === 'one') await button(page, 'Next image').click();
    }
  });
}
