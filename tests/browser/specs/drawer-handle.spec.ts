// SPDX-License-Identifier: MIT
//
// A bottom drawer with a handle (`handle`): what it draws, its height, the ways to close it. And every bottom drawer
// above the keyboard of a phone. No engine here has such a keyboard, so `window.visualViewport` is replaced by one the
// test sets: what a phone reports is taken from the documentation of Safari and Chrome, not measured.
import { test, expect, load, settle, type Page } from '../helpers/test';
import { addAxe } from '../helpers/axe';

const H = 844;
test.use({ viewport: { width: 390, height: H }, hasTouch: true });

type View = { height: number; offsetTop?: number; scale?: number };

const setView = (page: Page, view: View) =>
  page.evaluate((view) => {
    const fake = (window as any).__view;
    Object.assign(fake, { offsetTop: 0, scale: 1 }, view);
    fake.dispatchEvent(new Event('resize'));
  }, view);

/** Waits until the surface, which is in the shadow root, stands still. */
async function still(page: Page, id: string) {
  await settle(page);
  await page.evaluate(async (id) => {
    const surface = document.getElementById(id)!.shadowRoot!.querySelector('dialog')!;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    await frame();
    await frame();
    const running = () => surface.getAnimations().filter((a) => a.playState !== 'idle');
    for (let guard = 0; guard < 20 && running().length; guard++) await Promise.allSettled(running().map((a) => a.finished));
    await frame();
  }, id);
}

async function open(page: Page, id: string) {
  await page.evaluate((id) => ((document.getElementById(id) as any).open = true), id);
  await still(page, id);
}

const box = (page: Page, id: string) =>
  page.evaluate((id) => {
    const surface = document.getElementById(id)!.shadowRoot!.querySelector('dialog')!;
    const { top, bottom, height } = surface.getBoundingClientRect();
    return { top, bottom, height };
  }, id);
const isOpen = (page: Page, id: string) => page.evaluate((id) => (document.getElementById(id) as any).open as boolean, id);

/** What is drawn of the close button: null without one, else whether a finger at its centre lands on it. */
const closeShows = (page: Page, id: string) =>
  page.evaluate((id) => {
    const root = document.getElementById(id)!.shadowRoot!;
    const close = root.querySelector('button')!;
    const r = close.getBoundingClientRect();
    if (!r.width) return null;
    return root.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === close;
  }, id);

/** Three times the duration, so that a busy machine still draws several frames on the way. */
const slow = (page: Page) => page.evaluate(() => document.documentElement.setAttribute('data-anim-speed', 'slowest'));

async function swipeDown(page: Page, selector: string, by = 250) {
  const touch = await page.evaluate(() => {
    try {
      return !!new Touch({ identifier: 0, target: document.body, clientX: 0, clientY: 0 });
    } catch {
      return false;
    }
  });
  test.skip(!touch, 'no constructible Touch in this engine (WebKit outside iOS)');
  await page.evaluate(
    async ({ selector, by }) => {
      const [host, part] = selector.split('::');
      const el = (part ? document.querySelector(host)!.shadowRoot!.querySelector(`[part="${part}"]`) : document.querySelector(host))!;
      const r = el.getBoundingClientRect();
      const send = (type: string, dy: number) => {
        const t = new Touch({ identifier: 1, target: el, clientX: r.left + r.width / 2, clientY: r.top + Math.min(r.height / 2, 20) + dy });
        const on = type === 'touchend' ? [] : [t];
        el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches: on, targetTouches: on, changedTouches: [t] }));
      };
      send('touchstart', 0);
      for (let i = 1; i <= 8; i++) {
        await new Promise((r) => requestAnimationFrame(r));
        send('touchmove', (by * i) / 8);
      }
      send('touchend', by);
    },
    { selector, by },
  );
  await settle(page);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const fake = Object.assign(new EventTarget(), { height: innerHeight, width: innerWidth, offsetTop: 0, offsetLeft: 0, scale: 1 });
    (window as any).__view = fake;
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake });
  });
  await load(page, '/drawer-handle');
  await setView(page, { height: H });
});

test.describe('the handle', () => {
  test('is a small bar in the middle on top, and no one but the eye meets it', async ({ page }) => {
    await open(page, 'sheet');
    const handle = await page.evaluate(() => {
      const root = document.getElementById('sheet')!.shadowRoot!;
      const el = root.querySelector('[part="handle"]') as HTMLElement;
      const r = el.getBoundingClientRect();
      const s = root.querySelector('dialog')!.getBoundingClientRect();
      const title = document.querySelector('#sheet void-drawer-title')!.getBoundingClientRect();
      return { middle: r.left + r.width / 2, width: r.width, height: r.height, from: r.top - s.top, over: title.top >= r.bottom, hidden: el.getAttribute('aria-hidden'), tab: el.tabIndex, paint: getComputedStyle(el).backgroundColor };
    });
    expect(handle).toMatchObject({ middle: 195, width: 40, height: 4, over: true, hidden: 'true', tab: -1 });
    expect(handle.from).toBeGreaterThan(8);
    expect(handle.from).toBeLessThan(16);
    expect(handle.paint).not.toBe('rgba(0, 0, 0, 0)');
    await addAxe(page);
    const violations = await page.evaluate(async () => (await (window as any).axe.run('#sheet')).violations.map((v: any) => v.id));
    expect(violations).toEqual([]);
  });

  test('is only there with the attribute, at the bottom, and comes and goes with both', async ({ page }) => {
    const has = (id: string) => page.evaluate((id) => !!document.getElementById(id)!.shadowRoot!.querySelector('[part="handle"]'), id);
    expect([await has('sheet'), await has('plain'), await has('side')]).toEqual([true, false, false]);
    await page.evaluate(() => {
      (document.getElementById('sheet') as any).side = 'right';
      document.getElementById('plain')!.setAttribute('handle', '');
    });
    await settle(page);
    expect([await has('sheet'), await has('plain')]).toEqual([false, true]);
  });

  test('a swipe that starts on it closes the drawer', async ({ page }) => {
    await open(page, 'sheet');
    await swipeDown(page, '#sheet::handle', 200);
    expect(await isOpen(page, 'sheet')).toBe(false);
  });
});

test.describe('height', () => {
  test('without a handle a bottom drawer keeps its fixed height', async ({ page }) => {
    await open(page, 'plain');
    expect(await box(page, 'plain')).toEqual({ top: H - 384, bottom: H, height: 384 });
  });

  test('with one it is as tall as its content', async ({ page }) => {
    await open(page, 'sheet');
    const { height, bottom } = await box(page, 'sheet');
    expect(bottom).toBe(H);
    const content = await page.evaluate(() => {
      const last = document.getElementById('sheet-body')!.getBoundingClientRect();
      return { spill: document.getElementById('sheet-body')!.scrollHeight - document.getElementById('sheet-body')!.clientHeight, end: last.bottom };
    });
    expect(height).toBeLessThan(260);
    expect(content).toEqual({ spill: 0, end: H });
  });

  test('size="sm" with buttons shows its whole text', async ({ page }) => {
    await open(page, 'small');
    const r = await page.evaluate(() => {
      const body = document.querySelector('#small void-drawer-body')!;
      return { spill: body.scrollHeight - body.clientHeight, spare: body.getBoundingClientRect().bottom - document.getElementById('small-text')!.getBoundingClientRect().bottom };
    });
    expect(r.spill).toBe(0);
    expect(r.spare).toBeLessThan(20);
  });

  test('long content takes almost the whole window, and the body scrolls', async ({ page }) => {
    await open(page, 'search');
    const { top, bottom } = await box(page, 'search');
    expect(bottom).toBe(H);
    expect(top).toBeGreaterThan(40);
    expect(top).toBeLessThan(90);
  });

  /** Changes the content and samples the top edge, each frame, until it stands still. */
  const edge = (page: Page, px: number, ms = 700) =>
    page.evaluate(async ({ px, ms }) => {
      const surface = document.getElementById('sheet')!.shadowRoot!.querySelector('dialog')!;
      const body = document.getElementById('sheet-body')!;
      const visible = () => surface.getBoundingClientRect().top;
      const tops = [visible()];
      let extra = document.getElementById('extra');
      if (!extra) {
        extra = document.createElement('div');
        extra.id = 'extra';
        body.append(extra);
      }
      extra.style.height = `${px}px`;
      let lines = false;
      const end = performance.now() + ms;
      while (performance.now() < end) {
        await new Promise((r) => requestAnimationFrame(r));
        // After the observers of this frame: a task later.
        await new Promise((r) => setTimeout(r));
        tops.push(visible());
        lines ||= document.getElementById('sheet')!.hasAttribute('data-overflowing');
      }
      return { tops, lines, bottom: surface.getBoundingClientRect().bottom };
    }, { px, ms });

  test('grows and shrinks with its content while open, without a jump', async ({ page }) => {
    await open(page, 'sheet');
    await slow(page);
    for (const px of [400, 20]) {
      const { tops, lines, bottom } = await edge(page, px, 1500);
      const [from, to] = [tops[0], tops.at(-1)!];
      expect(Math.abs(to - from), 'the edge moved').toBeGreaterThan(300);
      // The first frame after the change is still near the start, and the edge only goes one way.
      expect(Math.abs(tops[1] - from), `first frame: ${tops.slice(0, 6)}`).toBeLessThan(Math.abs(to - from) * 0.6);
      const way = Math.sign(to - from);
      for (let i = 1; i < tops.length; i++) expect((tops[i] - tops[i - 1]) * way, `step ${i}: ${tops.slice(0, 20)}`).toBeGreaterThanOrEqual(-1);
      expect(tops.filter((t) => Math.abs(t - from) > 2 && Math.abs(t - to) > 2).length, 'frames on the way').toBeGreaterThan(1);
      expect(lines, 'no line of a scrolling body flashes up').toBe(false);
      expect(bottom).toBeCloseTo(H, 0);
    }
  });

  test('grows at once with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, 'sheet');
    const { tops } = await edge(page, 400);
    expect(tops[1]).toBeCloseTo(tops.at(-1)!, 0);
  });

  test('a change while it slides to its new height is followed too', async ({ page }) => {
    await open(page, 'sheet');
    const grown = (await edge(page, 400)).tops.at(-1)!;
    const end = await page.evaluate(async () => {
      const extra = document.getElementById('extra')!;
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      extra.style.height = '20px';
      await wait(80);
      extra.style.height = '400px';
      await wait(900);
      return document.getElementById('sheet')!.shadowRoot!.querySelector('dialog')!.getBoundingClientRect().top;
    });
    expect(end).toBeCloseTo(grown, 0);
  });

  test('a swipe down in a scrolled list scrolls the list first', async ({ page }) => {
    await open(page, 'search');
    await page.evaluate(() => (document.getElementById('search-list')!.scrollTop = 300));
    await swipeDown(page, '#search-list', 400);
    expect(await isOpen(page, 'search'), 'the list has room above').toBe(true);
    await page.evaluate(() => (document.getElementById('search-list')!.scrollTop = 0));
    await swipeDown(page, '#search-list', 400);
    expect(await isOpen(page, 'search'), 'the list is at its top').toBe(false);
  });

  test('a real touch scrolls the list, and the drawer stays (Chromium)', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'DevTools protocol touch input');
    await open(page, 'search');
    await page.evaluate(() => (document.getElementById('search-list')!.scrollTop = 600));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 190, y: 400 }] });
    for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 190, y: 400 + i * 20 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await settle(page);
    expect(await page.evaluate(() => document.getElementById('search-list')!.scrollTop)).toBeLessThan(600);
    expect(await isOpen(page, 'search')).toBe(true);
  });
});

test.describe('hide-close', () => {
  test('with a handle, the swipe, Escape and a press outside close it', async ({ page }) => {
    await page.evaluate(() => {
      const w = window as any;
      w.__reasons = [];
      document.getElementById('quiet')!.addEventListener('void-close', (e: any) => w.__reasons.push(e.detail.reason));
    });
    await open(page, 'quiet');
    await page.keyboard.press('Escape');
    await settle(page);
    expect(await isOpen(page, 'quiet')).toBe(false);
    await open(page, 'quiet');
    await page.mouse.click(100, 50);
    await settle(page);
    expect(await page.evaluate(() => (window as any).__reasons)).toEqual(['escape', 'outside']);
    await open(page, 'quiet');
    await swipeDown(page, '#quiet void-drawer-title');
    expect(await isOpen(page, 'quiet')).toBe(false);
    expect(await page.evaluate(() => (window as any).__reasons)).toEqual(['escape', 'outside', 'swipe']);
  });

  test('with a handle, the close button is out of sight until the keyboard reaches it', async ({ page, browserName }) => {
    await open(page, 'quiet');
    expect(await closeShows(page, 'quiet')).toBe(false);
    await expect(page.getByRole('dialog', { name: 'Actions' }).getByRole('button', { name: 'Close' })).toHaveCount(1);
    // Focus starts on the content, not on a button nobody sees.
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('quiet-btn');
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab');
    expect(await closeShows(page, 'quiet')).toBe(true);
    await page.keyboard.press('Enter');
    await settle(page);
    expect(await isOpen(page, 'quiet')).toBe(false);
  });

  test('opened by touch with nothing else to focus, the button stays out of sight', async ({ page }) => {
    await page.evaluate(() => document.getElementById('opener')!.addEventListener('click', () => ((document.getElementById('empty') as any).open = true)));
    await page.locator('#opener').tap();
    await still(page, 'empty');
    expect(await isOpen(page, 'empty')).toBe(true);
    expect(await closeShows(page, 'empty')).toBe(false);
    await page.keyboard.press('Escape');
    await settle(page);
    expect(await isOpen(page, 'empty')).toBe(false);
  });

  for (const id of ['plain-forced', 'side']) {
    test(`${id}: keeps its meaning without a handle at the bottom`, async ({ page }) => {
      await open(page, id);
      expect(await closeShows(page, id)).toBe(null);
      await page.keyboard.press('Escape');
      await page.mouse.click(2, 2);
      await settle(page);
      expect(await isOpen(page, id)).toBe(true);
      await swipeDown(page, `#${id} void-drawer-title`);
      expect(await isOpen(page, id)).toBe(true);
    });
  }
});

test.describe('the keyboard of a phone', () => {
  const KEYS = 336;

  for (const scrolled of [0, 900]) {
    for (const id of ['search', 'plain', 'form', 'small']) {
      test(`${id}: ends above it and gets the room back (page scrolled by ${scrolled}px)`, async ({ page }) => {
        await page.evaluate((y) => scrollTo(0, y), scrolled);
        await open(page, id);
        const before = await box(page, id);
        await setView(page, { height: H - KEYS });
        await still(page, id);
        const during = await box(page, id);
        expect(during.bottom).toBeCloseTo(H - KEYS, 0);
        expect(during.top).toBeGreaterThanOrEqual(0);
        await setView(page, { height: H });
        await still(page, id);
        expect(await box(page, id)).toEqual(before);
      });
    }
  }

  test('the field and its results are both in sight', async ({ page }) => {
    await open(page, 'search');
    await page.locator('#search-field').focus();
    await setView(page, { height: H - KEYS });
    await still(page, 'search');
    const r = await page.evaluate(() => {
      const rect = (id: string) => document.getElementById(id)!.getBoundingClientRect();
      return { field: rect('search-field').top, list: [rect('search-list').top, rect('search-list').bottom] };
    });
    expect(r.field).toBeGreaterThan(0);
    expect(r.list[1]).toBeLessThanOrEqual(H - KEYS);
    expect(r.list[1] - r.list[0]).toBeGreaterThan(200);
  });

  test('follows the view when the browser moved it to show the field', async ({ page }) => {
    await open(page, 'search');
    await setView(page, { height: H - KEYS, offsetTop: 120 });
    await still(page, 'search');
    const { top, bottom } = await box(page, 'search');
    expect(bottom).toBeCloseTo(H - KEYS + 120, 0);
    expect(top).toBeGreaterThanOrEqual(120);
    await page.evaluate(() => {
      const fake = (window as any).__view;
      fake.offsetTop = 0;
      fake.dispatchEvent(new Event('scroll'));
    });
    expect((await box(page, 'search')).bottom).toBeCloseTo(H - KEYS, 0);
  });

  test('a zoomed page is not a keyboard, and a zoomed page with one is', async ({ page }) => {
    await open(page, 'search');
    await setView(page, { height: H / 2, scale: 2, offsetTop: 200 });
    expect((await box(page, 'search')).bottom).toBe(H);
    await setView(page, { height: (H - KEYS) / 1.25, scale: 1.25, offsetTop: 60 });
    expect((await box(page, 'search')).bottom).toBeCloseTo(H - KEYS, 0);
  });

  test('a page that is resized itself gets nothing extra', async ({ page }) => {
    await open(page, 'search');
    await page.setViewportSize({ width: 390, height: H - KEYS });
    await setView(page, { height: H - KEYS });
    await still(page, 'search');
    const { top, bottom } = await box(page, 'search');
    expect(bottom).toBeCloseTo(H - KEYS, 1);
    expect(top).toBeGreaterThan(0);
  });

  test('the focused field of a long body stays in sight, and the page does not move', async ({ page }) => {
    await open(page, 'form');
    await page.locator('#form-field').focus();
    await setView(page, { height: H - 500 });
    await still(page, 'form');
    const r = await page.evaluate(() => {
      const rect = (id: string) => document.getElementById(id)!.getBoundingClientRect();
      return { field: rect('form-field'), body: rect('form-body'), y: scrollY };
    });
    expect(r.field.top).toBeGreaterThanOrEqual(r.body.top - 1);
    expect(r.field.bottom).toBeLessThanOrEqual(r.body.bottom + 1);
    expect(r.y).toBe(0);
  });

  test('a morph that rewrites the host while someone types leaves the drawer above the keyboard', async ({ page }) => {
    await open(page, 'search');
    await setView(page, { height: H - KEYS });
    await page.evaluate(() => document.getElementById('search')!.removeAttribute('style'));
    await settle(page);
    expect((await box(page, 'search')).bottom).toBeCloseTo(H - KEYS, 0);
  });

  test('closed with the keyboard open, it starts afresh the next time', async ({ page }) => {
    await open(page, 'search');
    const before = await box(page, 'search');
    await setView(page, { height: H - KEYS });
    await page.keyboard.press('Escape');
    await still(page, 'search');
    await setView(page, { height: H });
    await open(page, 'search');
    expect(await box(page, 'search')).toEqual(before);
  });

  test('a drawer at another side does not move', async ({ page }) => {
    await open(page, 'side');
    const before = await box(page, 'side');
    await setView(page, { height: H - KEYS });
    expect(await box(page, 'side')).toEqual(before);
  });
});

test.describe('moved in the document while it is open', () => {
  const KEYS = 336;

  for (const how of ['append', 'moveBefore'] as const) {
    /** Moves the drawer into a new element. */
    const move = async (page: Page, id: string) => {
      const has = await page.evaluate((how) => how in Element.prototype, how);
      test.skip(!has, 'no Element.moveBefore in this engine');
      await page.evaluate(({ id, how }) => {
        const place = document.createElement('section');
        document.body.append(place);
        const drawer = document.getElementById(id)!;
        if (how === 'append') place.append(drawer);
        else (place as any).moveBefore(drawer, null);
      }, { id, how });
      await still(page, id);
      expect(await isOpen(page, id)).toBe(true);
    };

    for (const id of ['search', 'plain']) {
      test(`${how}, ${id}: a keyboard that opens later is seen`, async ({ page }) => {
        await open(page, id);
        const before = await box(page, id);
        await move(page, id);
        expect(await box(page, id)).toEqual(before);
        await setView(page, { height: H - KEYS });
        await still(page, id);
        expect((await box(page, id)).bottom).toBeCloseTo(H - KEYS, 0);
        await setView(page, { height: H });
        await still(page, id);
        expect(await box(page, id)).toEqual(before);
      });

      test(`${how}, ${id}: with the keyboard open it stays above it`, async ({ page }) => {
        await open(page, id);
        const before = await box(page, id);
        await setView(page, { height: H - KEYS });
        await move(page, id);
        expect((await box(page, id)).bottom).toBeCloseTo(H - KEYS, 0);
        await setView(page, { height: H });
        await still(page, id);
        expect(await box(page, id)).toEqual(before);
      });
    }

    test(`${how}: content that grows afterwards still moves the edge without a jump`, async ({ page }) => {
      await open(page, 'sheet');
      await move(page, 'sheet');
      await slow(page);
      const tops = await page.evaluate(async () => {
        const surface = document.getElementById('sheet')!.shadowRoot!.querySelector('dialog')!;
        const extra = document.createElement('div');
        extra.style.height = '400px';
        const tops = [surface.getBoundingClientRect().top];
        document.getElementById('sheet-body')!.append(extra);
        const end = performance.now() + 1500;
        while (performance.now() < end) {
          await new Promise((r) => requestAnimationFrame(r));
          await new Promise((r) => setTimeout(r));
          tops.push(surface.getBoundingClientRect().top);
        }
        return tops;
      });
      const [from, to] = [tops[0], tops.at(-1)!];
      expect(from - to).toBeGreaterThan(300);
      expect(from - tops[1], `first frame: ${tops.slice(0, 6)}`).toBeLessThan((from - to) * 0.6);
    });
  }

  test('taken out of the document, it listens to nothing', async ({ page }) => {
    await open(page, 'search');
    const left = await page.evaluate(async () => {
      const view = (window as any).__view as EventTarget;
      const drawer = document.getElementById('search') as any;
      let count = 0;
      const [add, remove] = [view.addEventListener, view.removeEventListener];
      view.addEventListener = function (...a: any) { count++; return (add as any).apply(this, a); };
      view.removeEventListener = function (...a: any) { count--; return (remove as any).apply(this, a); };
      drawer.remove();
      const removed = count;
      // An update of a drawer that is not in the page starts nothing.
      drawer.size = 'lg';
      drawer.open = true;
      await drawer.updateComplete;
      return { removed, after: count };
    });
    expect(left).toEqual({ removed: -2, after: -2 });
  });
});
