// SPDX-License-Identifier: MIT
//
// Touch swipe-to-dismiss on <void-drawer> and the exported attachSwipeDismiss, the overlay stack helpers
// (openOverlayCount, onOverlayStackChange, dismissTopOverlay) and the CloseWatcher of non-modal overlays.
//
// Touches are dispatched as TouchEvents on the element under the finger, one frame apart, so the gesture code sees
// what a phone sends (touchstart, touchmove..., touchend) with real timestamps. One Chromium test drives the same
// gesture through the DevTools protocol's touch input, as the browser's own input pipeline delivers it.
import { test, expect, load, settle, expectAnimationsDone, type Page } from '../helpers/test';

test.use({ hasTouch: true });

type Point = [number, number];

/**
 * Drags a finger from the centre of `selector` (or `from`, an offset from that centre) through `moves`
 * (offsets from the start), one frame apart, then lifts it (after `hold` extra frames standing still).
 */
async function swipe(page: Page, selector: string, moves: Point[], opts: { from?: Point; hold?: number } = {}) {
  await page.evaluate(
    async ({ selector, moves, from, hold }) => {
      const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
      const el = document.querySelector(selector)!;
      const r = el.getBoundingClientRect();
      const x0 = r.left + r.width / 2 + from[0];
      const y0 = r.top + r.height / 2 + from[1];
      const target = el;
      const touch = (x: number, y: number) => new Touch({ identifier: 7, target, clientX: x, clientY: y });
      const send = (type: string, x: number, y: number, ended = false) => {
        const t = touch(x, y);
        target.dispatchEvent(
          new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches: ended ? [] : [t], targetTouches: ended ? [] : [t], changedTouches: [t] }),
        );
      };
      send('touchstart', x0, y0);
      let last: [number, number] = [x0, y0];
      for (const [dx, dy] of moves) {
        await frame();
        last = [x0 + dx, y0 + dy];
        send('touchmove', last[0], last[1]);
      }
      for (let i = 0; i < hold; i++) await frame();
      send('touchend', last[0], last[1], true);
    },
    { selector, moves, from: opts.from ?? [0, 0], hold: opts.hold ?? 0 },
  );
}

/** Steps from 0 to `to` (a [dx, dy] offset), in `n` equal moves. */
const path = (to: Point, n = 8): Point[] => Array.from({ length: n }, (_, i) => [(to[0] * (i + 1)) / n, (to[1] * (i + 1)) / n]);

/** Waits until the drawer's surface (in its shadow root, which getAnimations on the host does not reach) is still. */
async function surfaceStill(page: Page, id: string) {
  await page.evaluate(async (id) => {
    const surface = document.getElementById(id)!.shadowRoot!.querySelector('dialog')!;
    // `finished` counts too, as in expectAnimationsDone.
    const running = () => surface.getAnimations().filter((a) => a.playState !== 'idle');
    for (let guard = 0; guard < 20 && running().length; guard++) await Promise.allSettled(running().map((a) => a.finished));
  }, id);
}

async function openDrawer(page: Page, id: string) {
  await page.evaluate((id) => ((document.getElementById(id) as any).open = true), id);
  await settle(page);
  await expectAnimationsDone(page.locator(`#${id}`));
  await surfaceStill(page, id);
}

const isOpen = (page: Page, id: string) => page.evaluate((id) => (document.getElementById(id) as any).open as boolean, id);

/** Records the reasons of void-close on `id`. */
const recordClose = (page: Page, id: string) =>
  page.evaluate((id) => {
    const reasons: string[] = ((window as any).__closes ??= {})[id] = [];
    document.getElementById(id)!.addEventListener('void-close', (e: any) => reasons.push(e.detail.reason));
  }, id);
const closes = (page: Page, id: string) => page.evaluate((id) => (window as any).__closes[id] as string[], id);

test.beforeEach(async ({ page }) => {
  await load(page, '/swipe');
});

async function needTouch({ page }: { page: Page }) {
  const touch = await page.evaluate(() => {
    try {
      new TouchEvent('touchstart', { touches: [new Touch({ identifier: 0, target: document.body, clientX: 0, clientY: 0 })] });
      return true;
    } catch {
      return false;
    }
  });
  test.skip(!touch, 'no constructible Touch in this engine (WebKit outside iOS)');
}

test.describe('void-drawer swipe to dismiss', () => {
  test.beforeEach(needTouch);

  const sides: Array<{ id: string; to: Point }> = [
    { id: 'd-right', to: [220, 0] },
    { id: 'd-left', to: [-220, 0] },
    { id: 'd-start', to: [-220, 0] },
    { id: 'd-end', to: [220, 0] },
    { id: 'd-start-rtl', to: [220, 0] },
    { id: 'd-end-rtl', to: [-220, 0] },
    { id: 'd-top', to: [0, -220] },
  ];
  for (const { id, to } of sides) {
    test(`${id} closes when swiped toward its edge, and not the other way`, async ({ page }) => {
      await openDrawer(page, id);
      await recordClose(page, id);
      // Away from the edge: nothing happens.
      await swipe(page, `#${id} void-drawer-title`, path([-to[0], -to[1]]));
      await settle(page);
      expect(await isOpen(page, id)).toBe(true);
      await swipe(page, `#${id} void-drawer-title`, path(to));
      await settle(page);
      expect(await isOpen(page, id)).toBe(false);
      expect(await closes(page, id)).toEqual(['swipe']);
    });
  }

  test('the surface follows the finger and snaps back below the threshold', async ({ page }) => {
    await openDrawer(page, 'd-right');
    const moved = await page.evaluate(async () => {
      const host = document.getElementById('d-right')!;
      const surface = host.shadowRoot!.querySelector('dialog')!;
      const el = host.querySelector('void-drawer-title')!;
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const t = (dx: number) => new Touch({ identifier: 1, target: el, clientX: x + dx, clientY: y });
      const ev = (type: string, dx: number, end = false) =>
        el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches: end ? [] : [t(dx)], changedTouches: [t(dx)] }));
      const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
      const before = surface.getBoundingClientRect().left;
      ev('touchstart', 0);
      for (const dx of [15, 30, 45, 60]) {
        await frame();
        ev('touchmove', dx);
      }
      await frame();
      const during = surface.getBoundingClientRect().left - before;
      const swiping = host.hasAttribute('data-void-swiping');
      const prevented = !el.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, composed: true, touches: [t(70)], changedTouches: [t(70)] }));
      // The finger comes back a little before lifting: no flick.
      await frame();
      ev('touchmove', 40);
      await frame();
      ev('touchend', 40, true);
      return { during, swiping, prevented, after: host.hasAttribute('data-void-swiping'), style: host.getAttribute('style') ?? '' };
    });
    expect(moved.swiping).toBe(true);
    expect(moved.during).toBeGreaterThan(50);
    expect(moved.prevented, 'touchmove default prevented once the drag is ours').toBe(true);
    expect(moved.after).toBe(false);
    expect(moved.style).not.toContain('--_void-drawer-swipe');
    await settle(page);
    await surfaceStill(page, 'd-right');
    expect(await isOpen(page, 'd-right')).toBe(true);
    const left = await page.evaluate(() => document.getElementById('d-right')!.shadowRoot!.querySelector('dialog')!.getBoundingClientRect().right);
    expect(left).toBeCloseTo(page.viewportSize()!.width, 0);
  });

  test('a flick closes it after a short distance', async ({ page }) => {
    await openDrawer(page, 'd-right');
    // 60px in three frames: well under a third of the 384px drawer, but fast.
    await swipe(page, '#d-right void-drawer-title', [[20, 0], [40, 0], [60, 0]]);
    await settle(page);
    expect(await isOpen(page, 'd-right')).toBe(false);
  });

  test('a short slow drag does not close it', async ({ page }) => {
    await openDrawer(page, 'd-right');
    await swipe(page, '#d-right void-drawer-title', [[20, 0], [40, 0], [60, 0]], { hold: 12 });
    await settle(page);
    expect(await isOpen(page, 'd-right')).toBe(true);
  });

  test('a vertical drag in a side drawer is not a swipe', async ({ page }) => {
    await openDrawer(page, 'd-right');
    await swipe(page, '#d-right void-drawer-title', path([60, 200]));
    await settle(page);
    expect(await isOpen(page, 'd-right')).toBe(true);
  });

  test('a bottom sheet scrolls its body first and closes only from the top of it', async ({ page }) => {
    await openDrawer(page, 'd-bottom');
    await page.evaluate(() => (document.getElementById('d-bottom-body')!.scrollTop = 300));
    await swipe(page, '#d-bottom-content', path([0, 220]), { from: [0, -100] });
    await settle(page);
    expect(await isOpen(page, 'd-bottom'), 'scrolled body yields').toBe(true);
    await page.evaluate(() => (document.getElementById('d-bottom-body')!.scrollTop = 0));
    await swipe(page, '#d-bottom-content', path([0, 220]), { from: [0, -100] });
    await settle(page);
    expect(await isOpen(page, 'd-bottom'), 'at the top edge it closes').toBe(false);
  });

  for (const target of ['#range', '#slider', '#no-swipe']) {
    test(`a drag starting on ${target} keeps the control's own gesture`, async ({ page }) => {
      await openDrawer(page, 'd-controls');
      await swipe(page, target, path([250, 0]));
      await settle(page);
      expect(await isOpen(page, 'd-controls')).toBe(true);
    });
  }

  test('hide-close turns the gesture off', async ({ page }) => {
    await openDrawer(page, 'd-forced');
    await swipe(page, '#d-forced void-drawer-title', path([250, 0]));
    await settle(page);
    expect(await isOpen(page, 'd-forced')).toBe(true);
    expect(await page.evaluate(() => document.getElementById('d-forced')!.hasAttribute('data-void-swiping'))).toBe(false);
  });

  test('a cancelled void-close (reason swipe) keeps it open and snaps it back', async ({ page }) => {
    await openDrawer(page, 'd-right');
    await page.evaluate(() => {
      const d = document.getElementById('d-right')!;
      (window as any).__vetoed = [];
      d.addEventListener('void-close', (e: any) => {
        (window as any).__vetoed.push({ reason: e.detail.reason, cancelable: e.cancelable });
        e.preventDefault();
      });
    });
    await swipe(page, '#d-right void-drawer-title', path([250, 0]));
    await settle(page);
    expect(await page.evaluate(() => (window as any).__vetoed)).toEqual([{ reason: 'swipe', cancelable: true }]);
    expect(await isOpen(page, 'd-right')).toBe(true);
    await surfaceStill(page, 'd-right');
    const right = await page.evaluate(() => document.getElementById('d-right')!.shadowRoot!.querySelector('dialog')!.getBoundingClientRect().right);
    expect(right).toBeCloseTo(page.viewportSize()!.width, 0);
  });

  test('with reduced motion it closes without moving the surface', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openDrawer(page, 'd-right');
    const during = await page.evaluate(async () => {
      const host = document.getElementById('d-right')!;
      const surface = host.shadowRoot!.querySelector('dialog')!;
      const el = host.querySelector('void-drawer-title')!;
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const t = (dx: number) => new Touch({ identifier: 1, target: el, clientX: x + dx, clientY: y });
      const ev = (type: string, dx: number, end = false) =>
        el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches: end ? [] : [t(dx)], changedTouches: [t(dx)] }));
      const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
      const before = surface.getBoundingClientRect().left;
      ev('touchstart', 0);
      for (let dx = 25; dx <= 200; dx += 25) {
        await frame();
        ev('touchmove', dx);
      }
      await frame();
      const moved = surface.getBoundingClientRect().left - before;
      ev('touchend', 200, true);
      return moved;
    });
    expect(during).toBe(0);
    await settle(page);
    expect(await isOpen(page, 'd-right')).toBe(false);
  });

  test('a mouse drag does not close it', async ({ page }) => {
    await openDrawer(page, 'd-right');
    const box = (await page.locator('#d-right-text').boundingBox())!;
    await page.mouse.move(box.x + 5, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 300, box.y + box.height / 2, { steps: 10 });
    await page.mouse.up();
    await settle(page);
    expect(await isOpen(page, 'd-right')).toBe(true);
  });

  test('through the browser touch pipeline (Chromium)', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'DevTools protocol touch input');
    await openDrawer(page, 'd-right');
    const box = (await page.locator('#d-right void-drawer-title').boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const y = box.y + box.height / 2;
    const x = box.x + 20;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + i * 25, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await settle(page);
    expect(await isOpen(page, 'd-right')).toBe(false);
  });
});

test.describe('attachSwipeDismiss on a plain element', () => {
  test.beforeEach(needTouch);

  test('follows dynamic side and enabled getters, and the disposer removes it', async ({ page }) => {
    await page.evaluate(() => {
      const w = window as any;
      w.__side = 'bottom';
      w.__enabled = true;
      w.__dismissed = 0;
      w.__progress = [];
      w.__detach = w.VoidUI.attachSwipeDismiss(document.getElementById('plain'), {
        side: () => w.__side,
        enabled: () => w.__enabled,
        onDismiss: () => w.__dismissed++,
        onProgress: (p: number | null, o: number) => w.__progress.push([p, o]),
      });
    });
    const count = () => page.evaluate(() => (window as any).__dismissed as number);
    await swipe(page, '#plain', path([0, 150]));
    expect(await count()).toBe(1);
    const progress = await page.evaluate(() => (window as any).__progress as Array<[number | null, number]>);
    expect(progress.at(-1)).toEqual([null, 0]);
    expect(progress.some(([p, o]) => p !== null && p > 0 && p <= 1 && o > 0)).toBe(true);
    // The inline translate is put back when the drag ends.
    expect(await page.evaluate(() => document.getElementById('plain')!.style.translate)).toBe('');

    // Now it dismisses to the left; down does nothing.
    await page.evaluate(() => ((window as any).__side = 'left'));
    await swipe(page, '#plain', path([0, 150]));
    expect(await count()).toBe(1);
    await swipe(page, '#plain', path([-200, 0]));
    expect(await count()).toBe(2);

    await page.evaluate(() => ((window as any).__enabled = false));
    await swipe(page, '#plain', path([-200, 0]));
    expect(await count()).toBe(2);

    await page.evaluate(() => {
      (window as any).__enabled = true;
      (window as any).__detach();
    });
    await swipe(page, '#plain', path([-200, 0]));
    expect(await count()).toBe(2);
  });

  test('moves the element with the finger and restores its inline translate', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const el = document.getElementById('plain')!;
      el.style.translate = '1px 2px';
      (window as any).VoidUI.attachSwipeDismiss(el, { side: 'bottom', onDismiss: () => {} });
      const b = el.getBoundingClientRect();
      const t = (dy: number) => new Touch({ identifier: 1, target: el, clientX: b.left + 50, clientY: b.top + 50 + dy });
      const ev = (type: string, dy: number, end = false) =>
        el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches: end ? [] : [t(dy)], changedTouches: [t(dy)] }));
      ev('touchstart', 0);
      ev('touchmove', 30);
      const during = el.style.translate;
      ev('touchend', 30, true);
      return { during, after: el.style.translate };
    });
    expect(r.during).toBe('0px 30px');
    expect(r.after).toBe('1px 2px');
  });
});

test.describe('overlay stack helpers', () => {
  test('count, change notifications and top-down dismissal across modal and non-modal overlays', async ({ page }) => {
    await page.evaluate(() => {
      const w = window as any;
      w.__counts = [];
      w.__unsub = w.VoidUI.onOverlayStackChange((n: number) => w.__counts.push(n));
    });
    const count = () => page.evaluate(() => (window as any).VoidUI.openOverlayCount() as number);
    expect(await count()).toBe(0);
    expect(await page.evaluate(() => (window as any).VoidUI.dismissTopOverlay())).toBe(false);

    await page.locator('#pop-t').click();
    await page.locator('#menu-in-t').click();
    await settle(page);
    expect(await count()).toBe(2);

    // A tooltip is not counted.
    await page.locator('#tip-t').hover();
    await expect(page.locator('#tip void-tooltip-content')).toBeVisible();
    expect(await count()).toBe(2);

    expect(await page.evaluate(() => (window as any).VoidUI.dismissTopOverlay())).toBe(true);
    await settle(page);
    expect(await page.evaluate(() => (document.getElementById('menu-in') as any).open)).toBe(false);
    expect(await page.evaluate(() => (document.getElementById('pop') as any).open)).toBe(true);
    expect(await page.evaluate(() => (window as any).VoidUI.dismissTopOverlay())).toBe(true);
    await settle(page);
    expect(await page.evaluate(() => (document.getElementById('pop') as any).open)).toBe(false);
    expect(await count()).toBe(0);

    // A forced-choice dialog takes the request and stays open.
    await page.evaluate(() => ((document.getElementById('dlg-forced') as any).open = true));
    await settle(page);
    expect(await count()).toBe(1);
    expect(await page.evaluate(() => (window as any).VoidUI.dismissTopOverlay())).toBe(true);
    await settle(page);
    expect(await page.evaluate(() => (document.getElementById('dlg-forced') as any).open)).toBe(true);
    await page.evaluate(() => ((document.getElementById('dlg-forced') as any).open = false));
    await settle(page);

    const counts = await page.evaluate(() => (window as any).__counts as number[]);
    expect(counts).toEqual([1, 2, 1, 0, 1, 0]);
    await page.evaluate(() => (window as any).__unsub());
    await page.evaluate(() => ((document.getElementById('dlg') as any).open = true));
    await settle(page);
    expect(await page.evaluate(() => (window as any).__counts.length)).toBe(6);
  });

  test('a listener may unsubscribe while being called', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const ui = (window as any).VoidUI;
      const calls: string[] = [];
      const a = ui.onOverlayStackChange(() => {
        calls.push('a');
        a();
        b();
      });
      const b = ui.onOverlayStackChange(() => calls.push('b'));
      (document.getElementById('dlg') as any).open = true;
      await (window as any).__settle();
      (document.getElementById('dlg') as any).open = false;
      await (window as any).__settle();
      return calls;
    });
    expect(r).toEqual(['a']);
  });
});

test.describe('CloseWatcher on non-modal overlays', () => {
  test.beforeEach(async ({ page }) => {
    const has = await page.evaluate(() => typeof (window as any).CloseWatcher === 'function');
    test.skip(!has, 'no CloseWatcher in this engine');
    // Record every CloseWatcher the page makes, so a test can make the close request Back would.
    await page.evaluate(() => {
      const Native = (window as any).CloseWatcher;
      const live: any[] = ((window as any).__watchers = []);
      (window as any).CloseWatcher = class extends Native {
        constructor(...args: unknown[]) {
          super(...args);
          live.push(this);
          const drop = () => live.splice(live.indexOf(this), 1);
          this.addEventListener('close', drop);
          const destroy = this.destroy.bind(this);
          this.destroy = () => {
            if (live.includes(this)) drop();
            destroy();
          };
        }
      };
    });
  });

  /** What Back does: a close request to the newest watcher. */
  const back = (page: Page) =>
    page.evaluate(() => {
      const live = (window as any).__watchers as any[];
      const w = live[live.length - 1];
      if (w) w.requestClose();
      return !!w;
    });
  const watchers = (page: Page) => page.evaluate(() => (window as any).__watchers.length as number);

  test('Back closes the topmost popover or menu only', async ({ page }) => {
    await recordClose(page, 'pop');
    await recordClose(page, 'menu-in');
    await page.locator('#pop-t').click();
    await page.locator('#menu-in-t').click();
    await settle(page);
    expect(await watchers(page)).toBe(2);
    expect(await back(page)).toBe(true);
    await settle(page);
    expect(await page.evaluate(() => (document.getElementById('menu-in') as any).open)).toBe(false);
    expect(await page.evaluate(() => (document.getElementById('pop') as any).open)).toBe(true);
    expect(await back(page)).toBe(true);
    await settle(page);
    expect(await page.evaluate(() => (document.getElementById('pop') as any).open)).toBe(false);
    expect(await closes(page, 'menu-in')).toEqual(['escape']);
    expect(await closes(page, 'pop')).toEqual(['escape']);
    expect(await watchers(page)).toBe(0);
  });

  test('a popover inside a dialog closes alone; the dialog stays', async ({ page }) => {
    await recordClose(page, 'dlg');
    await page.evaluate(() => ((document.getElementById('dlg') as any).open = true));
    await settle(page);
    await page.locator('#pop-in-t').click();
    await settle(page);
    expect(await watchers(page)).toBe(1);
    await back(page);
    await settle(page);
    expect(await page.evaluate(() => (document.getElementById('pop-in') as any).open)).toBe(false);
    expect(await page.evaluate(() => (document.getElementById('dlg') as any).open)).toBe(true);
    expect(await closes(page, 'dlg')).toEqual([]);
  });

  test('a cancelled void-close keeps the popover open and watched', async ({ page }) => {
    await page.locator('#pop-t').click();
    await settle(page);
    await page.evaluate(() => document.getElementById('pop')!.addEventListener('void-close', (e) => e.preventDefault(), { once: true }));
    await back(page);
    await settle(page);
    expect(await page.evaluate(() => (document.getElementById('pop') as any).open)).toBe(true);
    expect(await watchers(page)).toBe(1);
    await back(page);
    await settle(page);
    expect(await page.evaluate(() => (document.getElementById('pop') as any).open)).toBe(false);
  });

  test('Escape unbound with keys suppresses the close request on Escape', async ({ page }) => {
    await page.locator('#pop-keys-t').click();
    await settle(page);
    await page.keyboard.press('Escape');
    await settle(page);
    expect(await page.evaluate(() => (document.getElementById('pop-keys') as any).open)).toBe(true);
  });

  test('Escape closes a popover once (no second void-close)', async ({ page }) => {
    await recordClose(page, 'pop');
    await page.locator('#pop-t').click();
    await settle(page);
    await page.keyboard.press('Escape');
    await settle(page);
    expect(await closes(page, 'pop')).toEqual(['escape']);
    expect(await watchers(page)).toBe(0);
  });

  test('closing by code or an outside press destroys the watcher', async ({ page }) => {
    await page.locator('#pop-t').click();
    await settle(page);
    expect(await watchers(page)).toBe(1);
    await page.evaluate(() => ((document.getElementById('pop') as any).open = false));
    await settle(page);
    expect(await watchers(page)).toBe(0);
    await page.locator('#pop-t').click();
    await settle(page);
    await page.mouse.click(5, 5);
    await settle(page);
    expect(await page.evaluate(() => (document.getElementById('pop') as any).open)).toBe(false);
    expect(await watchers(page)).toBe(0);
  });

  test('tooltips take no watcher', async ({ page }) => {
    await page.locator('#tip-t').hover();
    await expect(page.locator('#tip void-tooltip-content')).toBeVisible();
    expect(await watchers(page)).toBe(0);
  });

  test("a dialog's native cancel goes through void-close, also with a tooltip open inside it", async ({ page }) => {
    await recordClose(page, 'dlg');
    await page.evaluate(() => ((document.getElementById('dlg') as any).open = true));
    await settle(page);
    await page.locator('#tip-in-t').hover();
    await expect(page.locator('#tip-in void-tooltip-content')).toBeVisible();
    // The dialog's own close request, as Back sends it to a modal <dialog>.
    await page.evaluate(() => (document.getElementById('dlg')!.shadowRoot!.querySelector('dialog') as any).requestClose());
    await settle(page);
    expect(await page.evaluate(() => (document.getElementById('dlg') as any).open)).toBe(false);
    expect(await closes(page, 'dlg')).toEqual(['escape']);
  });
});
