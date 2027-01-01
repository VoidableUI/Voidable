// SPDX-License-Identifier: MIT
//
// Actions of a list row (`<void-list-item-action>`): the row slides with a finger, and the same buttons show at its end
// for a mouse and the keyboard.
//
// Touches are dispatched one frame apart with real timestamps, as in swipe-dismiss.spec.ts. Playwright's WebKit cannot
// construct a Touch, so there the events are plain ones with the same properties, which is all the gesture reads. The
// Chromium tests at the end send touches through the DevTools protocol, so the browser decides what scrolls and clicks.
// What a flick is, to the millisecond, is in packages/ui/tests/swipe-dismiss.test.ts.
import { test, expect, load, settle, expectAnimationsDone, type Page } from '../helpers/test';
import { coarse } from '../helpers/pointers';
import { addAxe } from '../helpers/axe';

/** Puts a finger in the page (`__finger`) and a log of what was pressed (`__log`). */
async function arm(page: Page) {
  await page.evaluate(() => {
    const w = window as any;
    w.__log = [];
    document.addEventListener('click', (e) => {
      const button = (e.target as Element).closest('void-list-item-action button, void-list-item-action void-button');
      if (button) w.__log.push(`${button.closest('void-list-item')!.id} ${button.textContent!.trim()}`);
      else if ((e.target as Element).closest('a')) w.__log.push('link');
    });
    document.addEventListener('void-click', (e) => (e.target as Element).localName === 'void-list-item' && w.__log.push(`open ${(e.target as Element).id}`));
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    let target: Element, x0: number, y0: number, at: [number, number];
    const send = (type: string, fingers = 1) => {
      const point = { identifier: 1, target, clientX: at[0], clientY: at[1] };
      const down = type === 'touchstart' || type === 'touchmove';
      let e: Event;
      try {
        const t = new Touch(point);
        e = new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches: down ? Array(fingers).fill(t) : [], changedTouches: [t] });
      } catch {
        e = new Event(type, { bubbles: true, cancelable: true, composed: true });
        Object.defineProperties(e, { touches: { value: down ? Array(fingers).fill(point) : [] }, changedTouches: { value: [point] } });
      }
      return !target.dispatchEvent(e);
    };
    w.__finger = {
      /** Lands on `selector`, at its centre or `x` px from the left of the screen. */
      down(selector: string, x?: number) {
        target = document.querySelector(selector)!;
        const r = target.getBoundingClientRect();
        x0 = x ?? r.left + r.width / 2;
        y0 = r.top + r.height / 2;
        at = [x0, y0];
        send('touchstart');
      },
      /** Goes to `dx`, `dy` from where it landed, in `steps` frames, and stands still for `hold` more. True: the row took it. */
      async move(dx: number, dy = 0, steps = 8, hold = 0) {
        const from = at;
        let taken = false;
        for (let i = 1; i <= steps; i++) {
          await frame();
          at = [from[0] + ((x0 + dx - from[0]) * i) / steps, from[1] + ((y0 + dy - from[1]) * i) / steps];
          taken = send('touchmove');
        }
        for (let i = 0; i < hold; i++) await frame();
        return taken;
      },
      second: () => void send('touchstart', 2),
      up: () => void send('touchend'),
      cancel: () => void send('touchcancel'),
    };
  });
}

const down = (page: Page, selector: string, x?: number) => page.evaluate(([s, x]) => (window as any).__finger.down(s, x), [selector, x] as const);
const move = (page: Page, dx: number, dy = 0, steps = 8, hold = 0) => page.evaluate((a) => (window as any).__finger.move(...a) as Promise<boolean>, [dx, dy, steps, hold]);
const up = (page: Page) => page.evaluate(() => (window as any).__finger.up());
const log = (page: Page) => page.evaluate(() => (window as any).__log as string[]);
const box = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!;
const action = (row: string, side: string) => `${row} > void-list-item-action[side="${side}"]`;

/** How far the fill of the avatar is from what is behind it: the biggest difference of a channel, of 255. */
const avatarStep = (page: Page, row: string) =>
  page.locator(row).evaluate((el) => {
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
    const paint = (...fills: string[]) => {
      for (const fill of fills) {
        ctx.fillStyle = fill;
        ctx.fillRect(0, 0, 1, 1);
      }
      return ctx.getImageData(0, 0, 1, 1).data;
    };
    const fill = (e: Element) => getComputedStyle(e).backgroundColor;
    const under = paint(getComputedStyle(document.documentElement).getPropertyValue('--void-color-bg'), fill(document.body), fill(el));
    const own = paint(fill(el.querySelector('void-avatar')!));
    return Math.max(...[0, 1, 2].map((i) => Math.abs(own[i]! - under[i]!)));
  });

/** What in the row, the row included, has a focus frame. */
const frames = (page: Page, row: string) =>
  page.locator(row).evaluate((el) =>
    [el, ...el.querySelectorAll('*')].flatMap((e) =>
      [null, '::after', '::before'].filter((pseudo) => {
        const cs = getComputedStyle(e, pseudo);
        return cs.outlineStyle !== 'none' && Number.parseFloat(cs.outlineWidth) > 0 && (!pseudo || cs.content !== 'none');
      }).map((pseudo) => (e === el ? 'row' : e.getAttribute('aria-label') ?? e.textContent!.trim()) + (pseudo ?? '')),
    ),
  );

/** The row is back in its place and nothing is left of the slide. */
async function atRest(page: Page, row = '#priya') {
  await expect(page.locator(row)).not.toHaveAttribute('data-void-swiping');
  await expect(page.locator(row)).toHaveCSS('translate', 'none');
  expect(await page.locator(row).getAttribute('style')).toBeNull();
  await expect(page.locator('void-list[data-void-swiping]')).toHaveCount(0);
}

test.describe('sliding', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ page }) => {
    await load(page, '/list-slide');
    await arm(page);
  });

  for (const [side, dx, word] of [['start', 160, 'Archive'], ['end', -160, 'Delete']] as const) {
    test(`toward the other side of ${side}: it follows the finger, and clicks ${word} once`, async ({ page }) => {
      const before = await box(page, '#priya');
      const icon = page.locator(`${action('#priya', side)} svg`);
      await down(page, '#priya void-row-text');
      expect(await move(page, dx / 2)).toBe(true);
      const row = page.locator('#priya');
      expect((await box(page, '#priya')).x).toBeCloseTo(before.x + dx / 2, 0);
      await expect(row).not.toHaveAttribute('data-void-armed');
      // The colour fills just what the row left, the icon at the outer side.
      const area = await box(page, action('#priya', side));
      expect(area.width).toBeCloseTo(Math.abs(dx) / 2, 0);
      expect(side === 'start' ? area.x : area.x + area.width).toBeCloseTo(side === 'start' ? before.x : before.x + before.width, 0);
      const i = (await icon.boundingBox())!;
      expect(side === 'start' ? i.x - area.x : area.x + area.width - i.x - i.width).toBeLessThan(30);
      const early = await page.locator(action('#priya', side)).evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(await log(page)).toEqual([]);

      await move(page, dx);
      await expect(row).toHaveAttribute('data-void-armed');
      await expectAnimationsDone(row);
      const styles = await page.locator(`${action('#priya', side)} button`).evaluate((el) => [getComputedStyle(el.parentElement!).backgroundColor, getComputedStyle(el).color]);
      expect(styles[0], 'past the threshold the colour is another').not.toBe(early);
      expect(styles[1], 'the word shows on it').not.toBe(styles[0]);
      // Nothing to scroll to at the side.
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);

      await up(page);
      expect(await log(page)).toEqual([`priya ${word}`]);
      // The application kept it.
      await atRest(page);
      expect(await log(page)).toEqual([`priya ${word}`]);
    });
  }

  test('a side without an action does not move, nor one whose button is disabled, nor a row without actions', async ({ page }) => {
    for (const [row, dx] of [['#ann', -160], ['#alex', 160], ['#disabled-action', -160], ['#disabled-action', 160], ['#no-actions', 160]] as const) {
      await page.locator(row).scrollIntoViewIfNeeded();
      const { x } = await box(page, row);
      await down(page, row);
      expect(await move(page, dx), row).toBe(false);
      expect((await box(page, row)).x).toBe(x);
      await up(page);
    }
    expect(await log(page)).toEqual([]);
  });

  test('let go early, it slides back and does nothing', async ({ page }) => {
    await down(page, '#priya');
    await move(page, 100, 0, 8, 12);
    await up(page);
    const seen = await page.evaluate(async () => {
      const row = document.getElementById('priya')!;
      const out: Array<[number, number]> = [];
      for (let i = 0; i < 6; i++) {
        await new Promise((r) => requestAnimationFrame(r));
        out.push([row.getBoundingClientRect().x, row.querySelector('void-list-item-action')!.getBoundingClientRect().width]);
      }
      return out;
    });
    const middle = seen.filter(([x]) => x > 0 && x < 100);
    expect(middle.length, `it passes through the middle: ${seen}`).toBeGreaterThan(0);
    // WebKit moves the row by another clock than it lays out, up to a frame apart. A colour that is too narrow leaves a
    // gap beside the row; what is too wide the list cuts off, and it is never wider than the frame before asked for.
    seen.forEach(([x, width], i) => {
      if (!middle.includes(seen[i]!)) return;
      expect(x - width, `the colour goes back with it, without a gap: ${seen}`).toBeLessThan(3);
      expect(width - (seen[i - 1]?.[0] ?? 100), `and at most a frame after it: ${seen}`).toBeLessThan(3);
    });
    await atRest(page);
    expect(await log(page)).toEqual([]);
  });

  test('going back to under the threshold takes it back', async ({ page }) => {
    await down(page, '#priya');
    await move(page, 170);
    await expect(page.locator('#priya')).toHaveAttribute('data-void-armed');
    await move(page, 60, 0, 8, 12);
    await expect(page.locator('#priya')).not.toHaveAttribute('data-void-armed');
    await up(page);
    await atRest(page);
    expect(await log(page)).toEqual([]);
  });

  test('a flick is enough', async ({ page }) => {
    await down(page, '#priya');
    await move(page, -80, 0, 2);
    await up(page);
    expect(await log(page)).toEqual(['priya Delete']);
  });

  test('a vertical scroll that starts on it is left to the browser', async ({ page }) => {
    await down(page, '#priya');
    expect(await move(page, 20, 80)).toBe(false);
    expect(await move(page, 200, 80)).toBe(false);
    await up(page);
    await atRest(page);
    expect(await log(page)).toEqual([]);
    await expect(page.locator('#priya')).toHaveCSS('touch-action', 'pan-y pinch-zoom');
  });

  test('a touch at the side of the screen is the system\'s', async ({ page }) => {
    for (const [x, dx] of [[10, 160], [380, -160]]) {
      await down(page, '#priya', x);
      expect(await move(page, dx)).toBe(false);
      await up(page);
    }
    expect(await log(page)).toEqual([]);
  });

  test('a box in the row that scrolls sideways goes first, and at its end the row slides', async ({ page }) => {
    await page.locator('#scroller').scrollIntoViewIfNeeded();
    await down(page, '#scroll-box');
    expect(await move(page, -160)).toBe(false);
    await up(page);
    await down(page, '#scroll-box');
    expect(await move(page, 160)).toBe(true);
    await up(page);
    expect(await log(page)).toEqual(['scroller Archive']);
  });

  test('a cancelled touch, and a second finger, put it back', async ({ page }) => {
    await down(page, '#priya');
    await move(page, 160);
    await page.evaluate(() => (window as any).__finger.cancel());
    await atRest(page);
    await down(page, '#priya');
    await move(page, 160);
    await page.evaluate(() => (window as any).__finger.second());
    await up(page);
    await atRest(page);
    expect(await log(page)).toEqual([]);
  });

  test('a row removed during the slide, and one removed by the click', async ({ page }) => {
    await down(page, '#priya void-row-text');
    await move(page, 160);
    await page.evaluate(() => {
      const row = document.getElementById('priya')!;
      (window as any).__row = row;
      row.remove();
    });
    await move(page, 200);
    await up(page);
    await settle(page);
    expect(await log(page)).toEqual([]);
    await expect(page.locator('void-list[data-void-swiping]')).toHaveCount(0);
    // Put back (undo), it is as it was.
    await page.evaluate(() => document.getElementById('inbox')!.prepend((window as any).__row));
    await atRest(page);

    await page.evaluate(() => document.getElementById('inbox')!.addEventListener('click', (e) => (e.target as Element).closest('void-list-item')!.remove(), { once: true }));
    await down(page, '#priya');
    await move(page, 160);
    await up(page);
    await expect(page.locator('#priya')).toHaveCount(0);
    await expect(page.locator('void-list[data-void-swiping]')).toHaveCount(0);
    expect(await log(page)).toEqual(['priya Archive']);
  });

  test('drawn again during the slide: the same row goes on, with its new button; a new row starts at rest', async ({ page }) => {
    await down(page, '#priya void-row-text');
    await move(page, 80);
    // What was under the finger is gone, so its events no longer pass through the row.
    await page.evaluate(() => {
      const row = document.getElementById('priya')!;
      row.innerHTML = row.innerHTML.replace('Archive', 'File away');
    });
    await move(page, 160);
    expect((await box(page, '#priya')).x).toBeCloseTo(160, 0);
    await up(page);
    expect(await log(page)).toEqual(['priya File away']);
    await atRest(page);

    await down(page, '#priya void-row-text');
    await move(page, 160);
    await page.evaluate(() => {
      const list = document.getElementById('inbox')!;
      list.innerHTML = Array.from(list.children, (row) => `<void-list-item id="${row.id}">${row.innerHTML}</void-list-item>`).join('');
    });
    await move(page, 200);
    await up(page);
    await atRest(page);
    expect(await log(page)).toEqual(['priya File away']);
  });

  test('right to left, start is on the right', async ({ page }) => {
    await page.locator('#rtl-row').scrollIntoViewIfNeeded();
    await down(page, '#rtl-row');
    await move(page, -160);
    const area = await box(page, action('#rtl-row', 'start'));
    expect(area.x + area.width).toBeCloseTo(390, 0);
    expect(area.width).toBeCloseTo(160, 0);
    await up(page);
    await atRest(page, '#rtl-row');
    await down(page, '#rtl-row');
    await move(page, 160);
    expect((await box(page, action('#rtl-row', 'end'))).x).toBeCloseTo(0, 0);
    await up(page);
    expect(await log(page)).toEqual(['rtl-row Archive', 'rtl-row Delete']);
  });

  test('with reduced motion it follows the finger and is back at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await down(page, '#priya');
    await move(page, 100, 0, 8, 12);
    expect((await box(page, '#priya')).x).toBeCloseTo(100, 0);
    const after = await page.evaluate(async () => {
      (window as any).__finger.up();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return document.getElementById('priya')!.getBoundingClientRect().x;
    });
    expect(after).toBe(0);
    await atRest(page);
  });

  test('in forced colours the action has an edge, and the colours of a selection once armed', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'WebKit has no forced colours');
    await page.emulateMedia({ forcedColors: 'active' });
    const look = () =>
      page.locator(action('#priya', 'start')).evaluate((el) => {
        const probe = document.createElement('i');
        document.body.append(probe);
        const system = (name: string) => ((probe.style.color = name), getComputedStyle(probe).color);
        const cs = getComputedStyle(el);
        const out = { background: cs.backgroundColor, highlight: system('Highlight'), canvas: system('Canvas'), edge: cs.outlineStyle, ink: getComputedStyle(el.firstElementChild!).color, inkOf: system('HighlightText') };
        probe.remove();
        return out;
      });
    await down(page, '#priya');
    await move(page, 80);
    await expectAnimationsDone(page.locator('#priya'));
    const early = await look();
    expect(early.background).toBe(early.canvas);
    expect(early.edge).toBe('solid');
    await move(page, 160);
    await expectAnimationsDone(page.locator('#priya'));
    const armed = await look();
    expect(armed.background).toBe(armed.highlight);
    expect(armed.ink).toBe(armed.inkOf);
  });

  test('a row that opens something does not open when it slides, nor when its action is pressed', async ({ page }) => {
    await page.locator('#opens').scrollIntoViewIfNeeded();
    await down(page, '#opens');
    await move(page, 160);
    await up(page);
    expect(await log(page)).toEqual(['opens Archive']);
    await page.evaluate(() => (document.querySelector('#opens .delete') as HTMLElement).click());
    expect(await log(page)).toEqual(['opens Archive', 'opens Delete']);
  });

  for (const scheme of ['dark', 'light']) {
    test(`the circle of the avatar shows on a row that slides, ${scheme}`, async ({ page }) => {
      await page.evaluate((t) => (document.documentElement.dataset.theme = t), scheme);
      const rest = await avatarStep(page, '#priya');
      await down(page, '#priya');
      await move(page, 80);
      expect(await avatarStep(page, '#priya')).toBeGreaterThanOrEqual(rest);
      await up(page);
    });
  }

  test('a void-button works as the button', async ({ page }) => {
    await page.locator('#wc-button').scrollIntoViewIfNeeded();
    await down(page, '#wc-button');
    await move(page, -160);
    await up(page);
    expect(await log(page)).toEqual(['wc-button Delete']);
  });
});

test.describe('with a mouse and the keyboard', () => {
  test.beforeEach(async ({ page }) => {
    await load(page, '/list-slide');
    await arm(page);
  });

  /** What of the row shows: its buttons in order from the start, its trailing information, and its height. */
  const shown = (page: Page, row: string) =>
    page.locator(row).evaluate((el) => {
      const buttons = Array.from(el.querySelectorAll<HTMLElement>('void-list-item-action > *'));
      const visible = buttons.filter((b) => getComputedStyle(b.parentElement!).clipPath === 'none');
      const meta = el.querySelector('void-list-item-meta');
      return {
        buttons: visible.sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x).map((b) => b.textContent!.trim()),
        meta: !!meta && getComputedStyle(meta).opacity === '1',
        height: el.getBoundingClientRect().height,
      };
    });

  for (const row of ['#priya', '#plain-text']) {
    test(`pointing at ${row} shows its buttons over the end of the row, which keeps its height`, async ({ page }) => {
      const before = await shown(page, row);
      expect(before).toMatchObject({ buttons: [], meta: true });
      await page.locator(row).hover({ position: { x: 60, y: 10 } });
      expect(await shown(page, row)).toEqual({ buttons: ['Archive', 'Delete'], meta: false, height: before.height });
      const r = await box(page, row);
      for (const b of ['.archive', '.delete']) {
        const it = await box(page, `${row} ${b}`);
        expect(it.y).toBeGreaterThanOrEqual(r.y);
        expect(it.y + it.height).toBeLessThanOrEqual(r.y + r.height);
      }
      await page.locator(`${row} .archive`).click();
      expect(await log(page)).toEqual([`${row.slice(1)} Archive`]);
      await page.mouse.move(0, 0);
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      expect(await shown(page, row)).toEqual(before);
    });
  }

  test('the text ends in an ellipsis before the buttons', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 700 });
    await page.locator('#priya').hover({ position: { x: 60, y: 10 } });
    const text = page.locator('#priya [data-void-type="caption"]');
    expect(await text.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await expect(text).toHaveCSS('text-overflow', 'ellipsis');
    const t = (await text.boundingBox())!;
    const gap = (await box(page, '#priya .archive')).x - t.x - t.width;
    expect(gap).toBeGreaterThan(4);
    expect(gap, 'and uses the room up to them').toBeLessThan(30);
  });

  test('nothing appears with the touch interface on, nor after a touch until the mouse moves again', async ({ page }) => {
    await page.evaluate(() => (document.documentElement.dataset.voidTouch = 'on'));
    await page.locator('#priya').hover({ position: { x: 60, y: 10 } });
    expect((await shown(page, '#priya')).buttons).toEqual([]);
    await page.evaluate(() => delete document.documentElement.dataset.voidTouch);
    expect((await shown(page, '#priya')).buttons).toHaveLength(2);
    await down(page, '#priya');
    await up(page);
    expect((await shown(page, '#priya')).buttons).toEqual([]);
    await page.mouse.move(400, (await box(page, '#sam')).y + 10);
    expect((await shown(page, '#sam')).buttons).toHaveLength(2);
  });

  test('Tab goes through the row and shows the same buttons; what has the focus is never covered', async ({ page, browserName }) => {
    const { height } = await shown(page, '#priya');
    await page.locator('#sam .delete').focus();
    // WebKit's Tab skips links unless Alt is held, as in Safari.
    const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    const focused = () => page.evaluate(() => (document.activeElement!.getAttribute('aria-label') ?? document.activeElement!.textContent!).trim());
    await page.keyboard.press(tab);
    expect(await focused()).toBe('Priya Patel');
    expect(await shown(page, '#priya')).toEqual({ buttons: ['Archive', 'Delete'], meta: false, height });
    await page.keyboard.press(tab);
    expect(await focused()).toBe('Star');
    expect(await shown(page, '#priya')).toEqual({ buttons: ['Archive', 'Delete'], meta: true, height });
    await page.keyboard.press(tab);
    expect(await focused()).toBe('Archive');
    expect(await shown(page, '#priya')).toEqual({ buttons: ['Archive', 'Delete'], meta: false, height });
    await page.keyboard.press(tab);
    expect(await focused()).toBe('Delete');
    await page.keyboard.press('Enter');
    expect(await log(page)).toEqual(['priya Delete']);
    await page.keyboard.press(tab);
    expect((await shown(page, '#priya')).buttons).toEqual([]);
  });

  test('the focus frame is around the whole row for its link, and there is never a second one', async ({ page, browserName }) => {
    const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    await page.locator('#sam .delete').focus();
    for (const frame of ['row', 'Star', 'Archive', 'Delete']) {
      await page.keyboard.press(tab);
      expect(await frames(page, '#priya')).toEqual([frame]);
      if (frame !== 'row') continue;
      const { width, offset, color, ring } = await page.locator('#priya').evaluate((el) => {
        const cs = getComputedStyle(el);
        const probe = document.body.appendChild(document.createElement('i'));
        probe.style.color = 'var(--void-focus-ring-color)';
        const ring = getComputedStyle(probe).color;
        probe.remove();
        return { width: Number.parseFloat(cs.outlineWidth), offset: Number.parseFloat(cs.outlineOffset), color: cs.outlineColor, ring };
      });
      expect(offset, 'just inside the edge, where no list cuts it off').toBe(-width);
      expect(color).toBe(ring);
      const [row, button] = [await box(page, '#priya'), await box(page, '#priya .delete')];
      expect(button.y - row.y, 'the buttons do not touch it').toBeGreaterThanOrEqual(width);
    }
  });

  test('a link or a button directly in the row has the same frame, also in forced colours', async ({ page, browserName }) => {
    await page.evaluate(() => {
      document.querySelector('#plain-text > span')!.innerHTML = '<a href="#x">A file</a>';
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Open' });
      document.querySelector('#wc-button > span')!.replaceWith(button);
    });
    // A key first, so that focus() shows the focus.
    await page.keyboard.press('Shift');
    for (const forcedColors of browserName === 'webkit' ? (['none'] as const) : (['none', 'active'] as const)) {
      await page.emulateMedia({ forcedColors });
      for (const [row, control] of [['#priya', 'a'], ['#plain-text', 'a'], ['#wc-button', ':scope > button']] as const) {
        await page.locator(row).evaluate((el, c) => el.querySelector<HTMLElement>(c)!.focus(), control);
        expect(await frames(page, row), `${row}, forced colours ${forcedColors}`).toEqual(['row']);
      }
    }
  });

  for (const scheme of ['dark', 'light']) {
    test(`the circle of the avatar shows on a row that is pointed at, ${scheme}`, async ({ page }) => {
      await page.evaluate((t) => (document.documentElement.dataset.theme = t), scheme);
      const rest = await avatarStep(page, '#priya');
      expect(rest).toBeGreaterThan(5);
      await page.locator('#priya').hover({ position: { x: 60, y: 10 } });
      expect(await avatarStep(page, '#priya')).toBeGreaterThanOrEqual(rest);
    });
  }

  test('the buttons are in the accessibility tree at rest, and the rows are list items', async ({ page }) => {
    const row = page.locator('#inbox').getByRole('listitem').nth(1);
    await expect(row.getByRole('button', { name: 'Archive' })).toHaveCount(1);
    await expect(row.getByRole('button', { name: 'Delete' })).toHaveCount(1);
  });

  test('500 rows have no listener for a touch; the list has one', async ({ page }) => {
    const count = await page.evaluate(async () => {
      const added: string[] = [];
      const add = EventTarget.prototype.addEventListener;
      EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: any[]) {
        if (type.startsWith('touch')) added.push(`${(this as Element).localName} ${type}`);
        return (add as any).call(this, type, ...rest);
      };
      const row = document.getElementById('priya')!.innerHTML;
      const host = document.createElement('div');
      document.body.append(host);
      host.innerHTML = `<void-list>${`<void-list-item>${row}</void-list-item>`.repeat(500)}</void-list>`;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      EventTarget.prototype.addEventListener = add;
      return added;
    });
    expect(count).toEqual(['void-list touchstart']);
  });

  test('axe finds nothing, at rest, pointed at and with the focus', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'axe runs on Chromium, as in axe.spec.ts');
    await addAxe(page);
    const violations = () => page.evaluate(async () => (await (window as any).axe.run('main')).violations.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.target).join(', ')}`));
    for (const theme of ['dark', 'light']) {
      await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
      await page.mouse.move(0, 0);
      await expectAnimationsDone(page.locator('main'));
      expect(await violations(), `${theme}, at rest`).toEqual([]);
      await page.locator('#priya').hover({ position: { x: 60, y: 10 } });
      await page.locator('#sam .delete').focus();
      await expectAnimationsDone(page.locator('main'));
      expect(await violations(), `${theme}, shown`).toEqual([]);
    }
  });
});

coarse('on a phone nothing appears after a tap, and the keyboard still shows the buttons', async ({ page, browserName }) => {
  await load(page, '/list-slide');
  await page.locator('#plain-text > span').tap();
  await expect(page.locator(action('#plain-text', 'start'))).toHaveCSS('clip-path', 'inset(50%)');
  await page.mouse.move(200, (await box(page, '#priya')).y + 20);
  const clip = page.locator(action('#priya', 'start'));
  await expect(clip).toHaveCSS('clip-path', 'inset(50%)');
  await page.locator('#sam .delete').focus();
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(clip).toHaveCSS('clip-path', 'none');
});

test.describe('with the touch interface', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ page }) => {
    await load(page, '/list-slide');
    await page.evaluate(() => (document.documentElement.dataset.voidTouch = 'on'));
    await arm(page);
  });

  const font = (page: Page, selector: string) => page.locator(selector).evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));

  test('a row with actions is 48px high or more, with the larger name, time and icons', async ({ page }) => {
    const [a, b] = [await box(page, '#plain-text'), await box(page, '#opens')];
    expect(a.height).toBeCloseTo(48, 0);
    expect(b.y - a.y - a.height, 'between two rows').toBeCloseTo(4, 0);
    expect((await box(page, '#priya')).height).toBeGreaterThanOrEqual(48);
    expect(await font(page, '#plain-text > span')).toBeCloseTo(18, 0);
    expect(await font(page, '#priya a')).toBeCloseTo(18, 0);
    expect(await font(page, '#plain-text > void-list-item-meta')).toBeCloseTo(16, 0);
    expect((await box(page, '#priya .star svg')).width).toBeCloseTo(22, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  });

  test('it slides, over an action as high as the row', async ({ page }) => {
    for (const row of ['#priya', '#plain-text']) {
      await page.locator(row).scrollIntoViewIfNeeded();
      const { height } = await box(page, row);
      await down(page, row);
      await move(page, 160);
      const area = await box(page, action(row, 'start'));
      // Up to the line between two rows, which is 1px of the row.
      expect(height - area.height).toBeLessThanOrEqual(1);
      expect(area.width).toBeCloseTo(160, 0);
      expect((await box(page, row)).height).toBe(height);
      expect((await box(page, `${row} .archive svg`)).width).toBeCloseTo(22, 0);
      await up(page);
      await atRest(page, row);
    }
    expect(await log(page)).toEqual(['priya Archive', 'plain-text Archive']);
  });

  test('with the keyboard focus the buttons are 44px high, and they and their frame stay in the row', async ({ page }) => {
    await page.keyboard.press('Shift');
    for (const row of ['#priya', '#plain-text']) {
      const { height } = await box(page, row);
      for (const button of ['.archive', '.delete']) {
        await page.locator(`${row} ${button}`).focus();
        const [r, b] = [await box(page, row), await box(page, `${row} ${button}`)];
        const reach = await page.locator(`${row} ${button}`).evaluate((el) => {
          const cs = getComputedStyle(el);
          return Number.parseFloat(cs.outlineWidth) + Number.parseFloat(cs.outlineOffset);
        });
        expect(r.height).toBe(height);
        expect(b.height).toBeGreaterThanOrEqual(43.9);
        expect(b.width).toBeGreaterThanOrEqual(44);
        expect(b.y - reach).toBeGreaterThanOrEqual(r.y - 0.1);
        expect(b.y + b.height + reach).toBeLessThanOrEqual(r.y + r.height + 0.1);
        expect(b.x - reach).toBeGreaterThanOrEqual(r.x);
        expect(b.x + b.width + reach).toBeLessThanOrEqual(r.x + r.width);
      }
    }
  });
});

test.describe('NarrowRowShowsIconsOnly', () => {
  /** The buttons of a row while `focus` in it has the keyboard focus: their width, and whether the word is drawn. */
  const buttons = (page: Page, row: string, focus: string) =>
    page.locator(row).evaluate((el, focus) => {
      el.querySelector<HTMLElement>(focus)!.focus();
      return Array.from(el.querySelectorAll<HTMLElement>('void-list-item-action > *'), (b) => {
        const range = document.createRange();
        const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
        let word = 0;
        while (walker.nextNode()) {
          range.selectNodeContents(walker.currentNode);
          word += range.getBoundingClientRect().width;
        }
        const icon = b.querySelector('svg, i')?.getBoundingClientRect();
        const r = b.getBoundingClientRect();
        return { width: r.width, word: word > 1, icon: icon?.width ?? 0, off: icon ? Math.abs(icon.x + icon.width / 2 - r.x - r.width / 2) : 0 };
      });
    }, focus);

  const touch = (page: Page) => page.evaluate(() => void (document.documentElement.dataset.voidTouch = 'on'));

  test.beforeEach(async ({ page }) => {
    await load(page, '/list-slide');
    // A key first, so that focus() shows the focus.
    await page.keyboard.press('Shift');
  });

  for (const where of ['a 390px screen', 'a narrow column on a wide screen']) {
    test(`on ${where}, with the touch interface`, async ({ page }) => {
      if (where === 'a 390px screen') await page.setViewportSize({ width: 390, height: 844 });
      else await page.evaluate(() => void (document.getElementById('inbox')!.style.width = '390px'));
      await touch(page);
      const { height } = await box(page, '#priya');
      for (const b of await buttons(page, '#priya', 'a')) {
        expect(b.word).toBe(false);
        expect(b.width).toBeGreaterThanOrEqual(44);
        expect(b.width).toBeLessThan(50);
        expect(b.icon).toBeCloseTo(22, 0);
        expect(b.off, 'the icon is in the middle').toBeLessThan(1);
      }
      expect((await box(page, '#priya')).height).toBe(height);
      expect(await page.locator('#priya a').evaluate((el) => el.parentElement!.scrollWidth <= el.parentElement!.clientWidth), 'the name is whole').toBe(true);
    });
  }

  test('pointed at with a mouse too', async ({ page }) => {
    await page.evaluate(() => void (document.getElementById('inbox')!.style.width = '390px'));
    await page.locator('#priya').hover({ position: { x: 60, y: 10 } });
    expect((await box(page, '#priya .archive')).width).toBeLessThan(50);
  });

  test('the word stays the name', async ({ page, browserName }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await touch(page);
    expect((await buttons(page, '#priya', 'a')).map((b) => b.word)).toEqual([false, false]);
    for (const name of ['Archive', 'Delete']) await expect(page.locator('#priya').getByRole('button', { name, exact: true })).toBeVisible();
    if (browserName !== 'chromium') return;
    // What the browser itself tells a screen reader.
    const cdp = await page.context().newCDPSession(page);
    const { nodes } = (await cdp.send('Accessibility.getFullAXTree')) as { nodes: Array<{ role?: { value: string }; name?: { value: string } }> };
    const names = nodes.filter((n) => n.role?.value === 'button').map((n) => n.name?.value.trim());
    expect(names).toContain('Archive');
    expect(names).toContain('Delete');
  });

  test('a button without an icon keeps its word', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await touch(page);
    await page.evaluate(() => document.querySelector('#priya .delete svg')!.remove());
    const [archive, remove] = await buttons(page, '#priya', 'a');
    expect(archive!.word).toBe(false);
    expect(remove!.word).toBe(true);
    expect(remove!.width).toBeGreaterThan(60);
  });

  test('a void-button, a link and the icon of a font do the same', async ({ page }) => {
    await page.evaluate(() => {
      const svg = document.querySelector('#priya .archive svg')!.outerHTML;
      document.getElementById('inbox')!.style.width = '390px';
      document.querySelector('#priya void-list-item-action[side="start"]')!.innerHTML = `<void-button>${svg} Archive</void-button>`;
      document.querySelector('#priya void-list-item-action[side="end"]')!.innerHTML = '<a href="#x"><i aria-hidden="true" style="display: inline-block; width: 1em; height: 1em"></i> <span>Open</span></a>';
    });
    await settle(page);
    for (const b of await buttons(page, '#priya', 'void-row-text a')) {
      expect(b.word).toBe(false);
      expect(b.icon).toBeGreaterThan(12);
      expect(b.width).toBeLessThan(50);
      expect(b.off).toBeLessThan(1);
    }
  });

  test('a wide row is unchanged, and one button keeps its word longer than two', async ({ page }) => {
    await touch(page);
    for (const b of await buttons(page, '#priya', 'a')) expect(b).toMatchObject({ word: true });
    await page.evaluate(() => void (document.getElementById('inbox')!.style.width = '390px'));
    expect((await buttons(page, '#ann', 'a')).map((b) => b.word)).toEqual([true]);
    await page.evaluate(() => void (document.getElementById('inbox')!.style.width = '300px'));
    expect((await buttons(page, '#ann', 'a')).map((b) => b.word)).toEqual([false]);
  });

  test('while the row slides the icon and the word show', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await touch(page);
    await arm(page);
    await down(page, '#priya');
    await move(page, 160);
    expect(await page.locator('#priya .archive').evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(12);
    expect((await box(page, '#priya .archive')).width).toBeGreaterThan(90);
    await up(page);
    await atRest(page);
  });

  test('a list as wide as its content has room for the words, and still gets narrower in a flex row', async ({ page }) => {
    await page.evaluate(() => void (document.getElementById('inbox')!.style.width = 'fit-content'));
    expect((await buttons(page, '#priya', 'a')).map((b) => b.word)).toEqual([true, true]);
    await page.evaluate(() => {
      const list = document.getElementById('inbox')!;
      list.style.width = '';
      const row = document.createElement('div');
      row.id = 'flex';
      row.style.cssText = 'display: flex; width: 300px';
      list.replaceWith(row);
      row.append(list);
    });
    expect((await box(page, '#inbox')).width).toBeLessThanOrEqual(300);
  });

  /**
   * Puts the list in a column (`.column`) of `layout`, whose slot is `<list>`, and measures the column. `rows` cuts the
   * texts short or makes them long; without `icons` the buttons hold words only, and the list is the plain one it was.
   */
  const column = (page: Page, layout: string, rows: 'short' | 'long', icons = true) =>
    page.evaluate(async ({ layout, rows, icons }) => {
      const w = window as any;
      w.__rows ??= document.getElementById('inbox')!.outerHTML;
      const main = document.querySelector('main')!;
      main.style.cssText = 'margin: 0';
      main.innerHTML = layout.replace('<list>', w.__rows);
      const list = document.getElementById('inbox')!;
      for (const caption of list.querySelectorAll('[data-void-type="caption"]')) caption.textContent = rows === 'short' ? 'Hi' : 'Can you cover Saturday morning? '.repeat(8);
      if (!icons) for (const icon of list.querySelectorAll('void-list-item-action svg')) icon.remove();
      await w.__settle();
      const r = document.querySelector('.column')!.getBoundingClientRect();
      const boxes = Array.from(list.children, (row) => row.getBoundingClientRect());
      return {
        width: Math.round(r.width),
        list: Math.round(list.getBoundingClientRect().width),
        row: Math.round(Math.max(...boxes.map((b) => b.width))),
        sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        rows: boxes.map((b) => [b.y - r.y, b.height].map(Math.round)),
      };
    }, { layout, rows, icons });

  const pane = '<div style="min-width: 0">Reading</div>';
  const SHARE = {
    'flex: 1': `<div style="display: flex"><div class="column" style="flex: 1"><list></div><div style="flex: 3; min-width: 0"></div></div>`,
    '1fr 3fr': `<div style="display: grid; grid-template-columns: 1fr 3fr"><div class="column"><list></div>${pane}</div>`,
  };
  const SAME = {
    'a block': '<div class="column"><list></div>',
    'a fixed column': `<div style="display: flex"><div class="column" style="flex: none; width: 240px"><list></div>${pane}</div>`,
    'void-split': `<void-split><div class="column"><list></div>${pane}</void-split>`,
    'void-list-detail': `<void-list-detail><void-list-detail-list class="column"><list></void-list-detail-list><void-list-detail-content>Reading</void-list-detail-content></void-list-detail>`,
  };

  for (const rows of ['short', 'long'] as const) {
    test(`a column keeps its width, with ${rows} rows`, async ({ page }) => {
      for (const screen of [1200, 800, 390]) {
        await page.setViewportSize({ width: screen, height: 844 });
        for (const [name, layout] of Object.entries(SHARE)) {
          const at = await column(page, layout, rows);
          const on = `${name} on ${screen}px`;
          expect(Math.abs(at.width - screen / 4), on).toBeLessThanOrEqual(1);
          expect([at.list, at.row], on).toEqual([at.width, at.width]);
          expect(at.sideways, on).toBe(false);
        }
        for (const [name, layout] of Object.entries(SAME)) {
          const on = `${name} on ${screen}px`;
          const at = await column(page, layout, rows);
          expect(at, on).toEqual(await column(page, layout, rows, false));
          expect(at.sideways, on).toBe(false);
        }
      }
    });
  }

  test('a parent as wide as its content is no wider than its room', async ({ page }) => {
    for (const [screen, room] of [[1200, 1200], [390, 390], [1200, 260]] as const) {
      await page.setViewportSize({ width: screen, height: 844 });
      for (const own of ['width: fit-content', 'float: left', 'display: inline-block']) {
        const at = await column(page, `<div style="width: ${room}px; max-width: 100%"><div class="column" style="${own}"><list></div></div>`, 'long');
        expect(at.width, `${own} in ${room}px`).toBeLessThanOrEqual(Math.min(room, 450));
        expect(at.width, `${own} in ${room}px`).toBeGreaterThanOrEqual(Math.min(room, 340));
        expect(at.sideways, `${own} in ${room}px`).toBe(false);
      }
    }
  });

  test('the rows stand as in a plain list, also in a list with a height of its own', async ({ page }) => {
    for (const style of ['', 'height: 900px', 'min-height: 900px', 'height: 90px; overflow: auto']) {
      const layout = `<style>#inbox { ${style} }</style><div class="column"><list></div>`;
      for (const touched of ['off', 'on']) {
        await page.evaluate((on) => void (document.documentElement.dataset.voidTouch = on), touched);
        expect(await column(page, layout, 'long'), `${style}, touch ${touched}`).toEqual(await column(page, layout, 'long', false));
      }
    }
  });

  test('rows in an element of their own do not widen a column', async ({ page }) => {
    const widths: number[] = [];
    for (const icons of [true, false]) {
      await column(page, SHARE['flex: 1'], 'short', icons);
      widths.push(await page.evaluate(() => {
        const group = document.createElement('div');
        const list = document.getElementById('inbox')!;
        group.append(...list.children);
        list.append(group);
        return Math.round(document.querySelector('.column')!.getBoundingClientRect().width);
      }));
    }
    expect(widths[0]).toBe(widths[1]);
  });
});

test.describe('through the browser\'s touch input', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'DevTools protocol touch input');
  test.use({ hasTouch: true, viewport: { width: 390, height: 700 } });

  async function drag(page: Page, selector: string, dx: number, dy: number) {
    const b = await box(page, selector);
    const at = (i: number) => ({ x: b.x + b.width / 2 + (dx * i) / 10, y: b.y + b.height / 2 + (dy * i) / 10 });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at(0)] });
    for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at(i)] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await settle(page);
  }

  test('a slide that starts on the link archives and does not open it; a tap does; a vertical drag scrolls', async ({ page }) => {
    await load(page, '/list-slide');
    await arm(page);
    await drag(page, '#sam a', 160, 0);
    await expect.poll(() => log(page)).toEqual(['sam Archive']);
    await atRest(page, '#sam');
    expect(new URL(page.url()).hash).toBe('');
    await page.locator('#ann a').tap();
    await expect.poll(() => log(page)).toEqual(['sam Archive', 'link']);
    await drag(page, '#priya', 5, -120);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(50);
    expect(await log(page)).toEqual(['sam Archive', 'link']);
    await atRest(page);
  });
});
