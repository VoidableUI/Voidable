// SPDX-License-Identifier: MIT
//
// Touch targets (#100, #106): when any pointer is coarse (`any-pointer: coarse`: a touch screen on a machine whose
// primary pointer is a mouse counts) every control's hit area is at least
// --void-hit-target (44px), also where it is drawn smaller. A real tap lands just outside
// the drawn box and must still activate the control; in a dense group a tap between two
// controls goes to the nearer one; with a fine pointer nothing is added.
//
// Most controls are drawn 44px high there (touch-control-size.spec.ts), so nothing of their area
// lies outside the box. The tests of the area itself set --void-touch-height: 0px, which draws them
// as for a mouse: the area is what a control has that an application makes smaller.
//
// The coarse pointer is emulated per engine (touch plus mobile emulation in Chromium and
// WebKit, the primary-pointer preference in Firefox), and every test first asserts that
// `(pointer: coarse)` really matches, so a run that emulated nothing fails instead of passing.
import { test as base, expect, load, settle, type Page } from '../helpers/test';
import { coarse, hitTarget, hybrid } from '../helpers/pointers';

type Pt = { x: number; y: number; width: number; height: number };
type Side = 'top' | 'bottom' | 'left' | 'right';

/** Records, for each click, whether it landed on the element held in `__target`. */
async function arm(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as any;
    if (w.__armed) return;
    w.__armed = true;
    document.addEventListener(
      'click',
      (e) => {
        const t = w.__target as Element | null;
        const hit = e.composedPath()[0] as Node;
        w.__hit = !!t && (t === hit || t.contains(hit));
        const el = hit as Element;
        w.__hitDesc = `${el.localName}${el.id ? `#${el.id}` : ''}${el.className && typeof el.className === 'string' ? `.${el.className}` : ''}`;
      },
      true,
    );
  });
}

async function rect(page: Page, selector: string): Promise<Pt> {
  return page.locator(selector).first().evaluate((el) => {
    // Scroll only when it is not in view, so two neighbours measured one after the other do not move between.
    const before = el.getBoundingClientRect();
    if (before.top < 60 || before.bottom > innerHeight - 60 || before.left < 0 || before.right > innerWidth) el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
}

function outside(r: Pt, side: Side, gap: number): { x: number; y: number } {
  if (side === 'bottom') return { x: r.x + r.width / 2, y: r.y + r.height + gap };
  if (side === 'top') return { x: r.x + r.width / 2, y: r.y - gap };
  if (side === 'right') return { x: r.x + r.width + gap, y: r.y + r.height / 2 };
  return { x: r.x - gap, y: r.y + r.height / 2 };
}

/**
 * Clicks at an exact point and reports whether the click landed on `selector` (null: no click at all).
 *
 * It is a pointer click, not `touchscreen.tap`, on purpose: the engines adjust a touch tap to the nearest
 * control within a finger's radius, which would find a control whose hit area never grew. A click goes to
 * exactly what hit-testing says is under the point, which is what the hit area is. One test below does tap.
 */
async function tapAt(page: Page, selector: string, point: { x: number; y: number }): Promise<boolean | null> {
  await page.evaluate((sel) => {
    const w = window as any;
    w.__target = document.querySelector(sel);
    w.__hit = null;
  }, selector);
  await page.mouse.click(point.x, point.y);
  await settle(page);
  return page.evaluate(() => (window as any).__hit);
}

/** What the last click landed on, for failure messages. */
async function landedOn(page: Page): Promise<string> {
  return page.evaluate(() => String((window as any).__hitDesc));
}

async function matches(page: Page, query: string): Promise<boolean> {
  return page.evaluate((q) => matchMedia(q).matches, query);
}

async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate(async (h) => {
    document.body.innerHTML = `<div id="case" style="position: absolute; inset: 0 0 auto">${h}</div>`;
    document.body.style.cssText = 'margin: 0; padding: 0';
    await (window as any).__settle(document.body);
  }, html);
  await settle(page);
}

/** Drags with one finger from a point. */
async function touchDrag(page: Page, browserName: string, from: { x: number; y: number }, by: { x: number; y: number }): Promise<void> {
  if (browserName === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + (by.x * i) / 5, y: from.y + (by.y * i) / 5 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    return;
  }
  // Playwright has no touch drag outside Chromium: the pointer events of one, sent to what is under the finger.
  await page.evaluate(({ from, by }) => {
    const target = document.elementFromPoint(from.x, from.y)!;
    const fire = (type: string, part: number) =>
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: from.x + by.x * part, clientY: from.y + by.y * part }));
    fire('pointerdown', 0);
    for (let i = 1; i <= 5; i++) fire('pointermove', i / 5);
    fire('pointerup', 1);
  }, { from, by });
}

coarse.describe('the actions of a file chip', () => {
  const act = (n: string) => `<void-button size="sm" variant="ghost" aria-label="${n}"><svg viewBox="0 0 16 16" width="16" height="16"></svg></void-button>`;
  const menu = `<void-dropdown-menu><void-dropdown-menu-trigger>${act('c')}</void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item>Rename</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>`;
  const CASES: Array<[string, string, string]> = [
    ['one', 'href="#f"', menu],
    ['one and remove', 'href="#f" removable', menu],
    ['three', 'href="#f"', act('a') + act('b') + menu],
    ['two between Retry and remove', 'error="No" removable', act('a') + menu],
    ['one between Retry and remove', 'error="No" removable', menu],
  ];
  for (const dir of ['ltr', 'rtl']) {
    for (const [name, attrs, inner] of CASES) {
      coarse(`${name}, ${dir}: each has 44px, or half the gap where it has a neighbour`, async ({ page }) => {
        await load(page, '/touch-targets');
        await mount(page, `<div dir="${dir}" style="padding: 40px"><void-file-chip name="a.txt" ${attrs}><void-file-chip-actions>${inner}</void-file-chip-actions></void-file-chip></div>`);
        const found = await page.locator('void-file-chip').evaluate((chip) => {
          const all = [...chip.querySelectorAll('.void-file-chip-retry, void-button, .void-file-chip-remove')]
            .map((el) => ({ el, r: el.getBoundingClientRect() }))
            .sort((a, b) => a.r.left - b.r.left);
          return all.map(({ el, r }, i) => {
            const y = r.top + r.height / 2;
            const x = r.left + r.width / 2;
            const mine = (px: number, py: number) => {
              const hit = document.elementFromPoint(px, py);
              return hit === el || el.contains(hit);
            };
            const reach = (dx: number, dy: number) => {
              let n = 0;
              while (n < 80 && mine(x + dx * (n + 0.5), y + dy * (n + 0.5))) n += 0.5;
              return n;
            };
            const [left, right] = [all[i - 1], all[i + 1]];
            return {
              name: el.getAttribute('aria-label'),
              own: r.width,
              width: reach(-1, 0) + reach(1, 0),
              height: reach(0, -1) + reach(0, 1),
              // How far the area goes past the middle of the gap, on either side.
              over: Math.max(left ? (left.r.right + r.left) / 2 - (x - reach(-1, 0)) : 0, right ? x + reach(1, 0) - (r.right + right.r.left) / 2 : 0),
              gaps: (left ? (r.left - left.r.right) / 2 : 0) + (right ? (right.r.left - r.right) / 2 : 0),
              between: !!left && !!right,
            };
          });
        });
        for (const c of found) {
          const at = JSON.stringify(found);
          expect(c.height, at).toBeGreaterThanOrEqual(43);
          expect(c.over, at).toBeLessThanOrEqual(1);
          // Hit-testing rounds at both edges of an area, a pixel each, and the steps are half a pixel.
          expect(c.width, at).toBeGreaterThanOrEqual((c.between ? Math.min(44, c.own + c.gaps) : 44) - 3);
        }
      });
    }
  }
});

/** Controls whose hit area grows past the drawn box: [name, selector, the sides to tap just outside]. */
const GROWN: Array<[string, string, Side[]]> = [
  ['button', '#b-md', ['bottom', 'top']],
  ['small button', '#b-sm', ['bottom', 'top']],
  ['icon button', '#b-icon', ['bottom', 'right', 'left']],
  ['checkbox', '#cb', ['bottom', 'top']],
  ['radio', '#rd', ['bottom']],
  ['switch', '#sw', ['bottom', 'top']],
  ['toggle', '#tg', ['bottom', 'top']],
  ['reaction', '#rx', ['bottom', 'top']],
  ['emoji picker quick button', '#ep .void-emoji-picker-quick-btn', ['bottom']],
  ['emoji picker skin tone', '#ep .void-emoji-picker-tone[data-tone="medium"]', ['bottom', 'top']],
  ['file chip retry', '#chip .void-file-chip-retry', ['bottom', 'top']],
  ['file chip remove', '#chip .void-file-chip-remove', ['bottom', 'right']],
  ['hamburger', '#hb', ['bottom', 'right']],
  ['tag remove', '#tag .void-tag-close', ['bottom', 'right']],
  ['collapsible action beside the trigger', '#col-a', ['bottom', 'top', 'left', 'right']],
  ['collapsible action at the end', '#col-b', ['bottom', 'top', 'left', 'right']],
  ['alert close', '#alert-close > button', ['bottom', 'right']],
  ['code copy', '#code-copy > button', ['bottom', 'left']],
  ['log previous match', '#log-previous > button', ['bottom', 'top']],
  ['log next match', '#log-next > button', ['bottom', 'top']],
  ['log copy', '#log-copy > button', ['bottom', 'top']],
  ['log jump to latest', '#log-latest > button', ['bottom', 'top', 'left', 'right']],
  ['banner close', '#banner-close > button', ['bottom', 'right']],
  ['toast close', '#toast-close > button', ['bottom', 'right']],
  ['breadcrumb link', '#bc-home', ['bottom', 'top']],
  ['pagination button', '#pg .void-pagination-btn:nth-of-type(3)', ['bottom', 'top']],
  ['tab', '#tab-two', ['top']],
  ['strip tab', '#tab-strip-two', ['top']],
  ['enclosed tab', '#tab-enclosed-two', ['top']],
  ['underline tab', '#tab-underline-two', ['top']],
  ['calendar previous', '#cal .void-calendar-nav', ['bottom']],
  ['carousel previous', '#car-prev', ['bottom', 'top']],
  ['carousel next', '#car-next', ['bottom', 'top']],
  ['carousel pause', '#car-pause > button', ['bottom']],
  ['table sort', '#tbl th[data-sort] > button', ['bottom']],
  ['table row checkbox', '#row-cb', ['bottom', 'top']],
];

/** Controls whose own box reaches the minimum (a pseudo-element could not grow them: their neighbours touch). */
const BOXES: Array<[string, string]> = [
  ['accordion trigger', '#acc-t'],
  ['collapsible trigger', '#col-t'],
  ['tree row', '#tree-leaf > void-tree-item-label'],
  ['tree row with a description', '#tree-two'],
  ['menu item', '#mi-1'],
  ['large button', '#b-lg'],
  ['pin cell', '#pin .void-pin-cell'],
  ['commentable diff line', '#diff-comment-line'],
  ['collapsible diff title', '#diff-collapsible-title'],
  ['diff expand bar', '#diff-expand-bar'],
];

coarse.describe('coarse pointer', () => {
  coarse.beforeEach(async ({ page }) => {
    await load(page, '/touch-targets');
    expect(await matches(page, '(pointer: coarse)'), 'the engine reports a coarse pointer').toBe(true);
    expect(await matches(page, '(any-pointer: coarse)'), 'the engine reports a coarse pointer among the pointers').toBe(true);
    expect(await hitTarget(page)).toBe(44);
    // Nothing in motion while a rect is measured (a selected dot scales, a slide slides).
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-anim-speed', 'off');
      document.documentElement.style.setProperty('--void-touch-height', '0px');
    });
    await settle(page);
    await arm(page);
  });

  for (const [name, selector, sides] of GROWN) {
    for (const side of sides) {
      coarse(`${name}: a tap just outside its ${side} edge activates it`, async ({ page }) => {
        const r = await rect(page, selector);
        // The point is outside the drawn box and inside the 44px area (room is (44 - size) / 2 on each side).
        const room = (44 - (side === 'top' || side === 'bottom' ? r.height : r.width)) / 2;
        expect(room, `${name} is ${r.width}x${r.height}: smaller than 44 on the tapped axis`).toBeGreaterThan(2.5);
        const hit = await tapAt(page, selector, outside(r, side, 2));
        expect(hit, `${name}: the tap 2px outside the ${side} edge`).toBe(true);
      });
    }
  }

  for (const [name, selector] of BOXES) {
    coarse(`${name}: is at least 44px tall and a tap near its bottom edge activates it`, async ({ page }) => {
      const r = await rect(page, selector);
      expect(r.height).toBeGreaterThanOrEqual(43.9);
      const hit = await tapAt(page, selector, { x: r.x + r.width / 2, y: r.y + r.height - 2 });
      expect(hit).toBe(true);
    });
  }

  // An exception to the 44px rule (the splitter's separator, below, is the other). The sidebar clips what lies past its edge, and inwards are the controls of
  // its rows, so the separator's area grows over the sidebar's own inline padding and never over its content: a
  // strip that took 44px made the button at the end of a row unreachable, for a mouse on a touch laptop too. The
  // width can be changed from the keyboard as well.
  coarse.describe('sidebar separator: its area never covers the content of the sidebar', () => {
    const SEPARATOR = '<void-sidebar-separator></void-sidebar-separator>';
    // A button at both ends: the separator lies at the end of a row, or at its start with side="end".
    const star = (i: number, end: string) =>
      `<button type="button" class="${end}" aria-label="${end} ${i}" style="inline-size: 24px; block-size: 24px; padding: 0; border: 0; border-radius: 0">*</button>`;
    const rows = Array.from({ length: 40 }, (_, i) =>
      `<div class="row" style="display: flex; align-items: center; padding: 4px 8px">${star(i, 'first')}<a href="#r${i}" style="flex: 1">Row ${i}</a>${star(i, 'last')}</div>`).join('');
    type SidebarSide = 'start' | 'end';
    const bar = (side: SidebarSide, style: string) =>
      `<void-sidebar id="case-sb" resizable side="${side}" width="240px" min-width="180px" max-width="480px" aria-label="Case" style="${style}"><div>${rows}</div>${SEPARATOR}</void-sidebar>`;
    const plain = (side: SidebarSide, dir: string, style: string) =>
      `<div dir="${dir}" style="display: flex; height: 600px">${side === 'end' ? `<main style="flex: 1">Content</main>${bar(side, style)}` : `${bar(side, style)}<main style="flex: 1">Content</main>`}</div>`;
    const LAYOUTS: Record<string, (side: SidebarSide, dir: string) => string> = {
      'full-width rows, no padding': (side, dir) => plain(side, dir, 'overflow-y: auto'),
      'a shell': (side, dir) =>
        `<void-shell nav="side" dir="${dir}">${side === 'end' ? `<main>Content</main>${bar(side, '')}` : `${bar(side, '')}<main>Content</main>`}</void-shell>`,
    };

    /** Whether the inner edge is the right one. */
    const atRight = (side: SidebarSide, dir: string) => (side === 'end') === (dir === 'rtl');
    const width = (page: Page) => page.locator('#case-sb').evaluate((el) => el.getBoundingClientRect().width);

    /** How far the separator's area reaches in from the inner edge of the sidebar's padding box, in whole pixels. */
    const reach = (page: Page, right: boolean) =>
      page.locator('#case-sb').evaluate((el, onRight) => {
        const s = el.getBoundingClientRect();
        const edge = s.left + el.clientLeft + (onRight ? el.clientWidth : 0);
        let n = 0;
        while (n < 100 && document.elementFromPoint(onRight ? edge - n - 0.5 : edge + n + 0.5, s.top + 200)?.localName === 'void-sidebar-separator') n++;
        return n;
      }, right);

    for (const [name, html] of Object.entries(LAYOUTS)) {
      for (const side of ['start', 'end'] as const) {
        for (const dir of ['ltr', 'rtl']) {
          coarse(`${name}, side="${side}", ${dir}: a press anywhere on the buttons at the ends of a row reaches them`, async ({ page }) => {
            await mount(page, html(side, dir));
            const sidebar = page.locator('#case-sb');
            expect(await sidebar.evaluate((el) => el.scrollHeight - el.clientHeight), 'the sidebar scrolls').toBeGreaterThan(200);
            for (const [part, end] of [0, 0.5, 1].flatMap((p) => [[p, 'first'], [p, 'last']] as Array<[number, string]>)) {
              const box = await sidebar.evaluate((el, [p, which]) => {
                el.scrollTop = (el.scrollHeight - el.clientHeight) * Number(p);
                const s = el.getBoundingClientRect();
                const star = [...el.querySelectorAll(`.${which}`)].find((b) => b.getBoundingClientRect().top > s.top + 250)!;
                el.querySelector('#star')?.removeAttribute('id');
                star.id = 'star';
                const r = star.getBoundingClientRect();
                const missed: string[] = [];
                // Whole pixels: Chromium and WebKit round a half one up, into the neighbour.
                for (let x = 0; x < r.width; x++) {
                  for (let y = 0; y < r.height; y++) {
                    const hit = document.elementFromPoint(r.left + x, r.top + y);
                    if (hit !== star) missed.push(`${x},${y}: ${hit?.localName}`);
                  }
                }
                return { x: r.x, y: r.y, width: r.width, height: r.height, missed: missed.length, first: missed[0] };
              }, [part, end]);
              expect(box.missed, `${end} button, scrolled to ${part}: ${JSON.stringify(box)}`).toBe(0);
              for (const [x, y] of [[1, 1], [box.width - 1, 1], [box.width / 2, box.height / 2], [1, box.height - 1], [box.width - 1, box.height - 1]]) {
                expect(await tapAt(page, '#star', { x: box.x + x, y: box.y + y }), `at ${x},${y} landed on ${await landedOn(page)}`).toBe(true);
              }
            }
            expect(await width(page), 'no press resized it').toBe(240);
          });
        }
      }
    }

    coarse('it is the padding, no narrower than the 8px strip and no wider than the hit target', async ({ page }) => {
      for (const side of ['start', 'end'] as const) {
        for (const dir of ['ltr', 'rtl']) {
          for (const [padding, expected] of [[0, 8], [4, 8], [20, 20], [60, 44]]) {
            // The other side's padding is different, so measuring the wrong one shows.
            const inner = side === 'end' ? 'start' : 'end';
            await mount(page, plain(side, dir, `overflow-y: auto; padding-inline: 30px; padding-inline-${inner}: ${padding}px`));
            const n = await reach(page, atRight(side, dir));
            expect(Math.abs(n - expected), `${side} ${dir}, padding ${padding}px: reaches ${n}px`).toBeLessThanOrEqual(1);
          }
        }
      }
    });

    for (const side of ['start', 'end'] as const) {
      for (const dir of ['ltr', 'rtl']) {
        coarse(`side="${side}", ${dir}: a drag by mouse and by touch, and the keys, still resize`, async ({ page, browserName }) => {
          await mount(page, plain(side, dir, 'overflow-y: auto; padding-inline: 20px'));
          const right = atRight(side, dir);
          const out = right ? 1 : -1;
          const separator = page.locator('void-sidebar-separator');
          // A point in the grown part of the area: past the 8px strip, still over the padding.
          const grab = async () => {
            const b = (await separator.boundingBox())!;
            return { x: right ? b.x + b.width - 16 : b.x + 16, y: b.y + 300 };
          };

          let from = await grab();
          await page.mouse.move(from.x, from.y);
          await page.mouse.down();
          await page.mouse.move(from.x + 60 * out, from.y, { steps: 5 });
          await page.mouse.up();
          expect(await width(page), 'mouse').toBe(300);

          from = await grab();
          await touchDrag(page, browserName, from, { x: 40 * out, y: 0 });
          await expect.poll(() => width(page), 'touch').toBe(340);

          await separator.press(right ? 'ArrowRight' : 'ArrowLeft');
          await expect.poll(() => width(page), 'arrow key').toBe(350);
          await separator.press('Enter');
          await expect.poll(() => width(page), 'Enter').toBe(240);
        });
      }
    }
  });

  // Small controls closer together than their areas: the space between two may go to either, the drawn box of each is
  // its own, all of it. A later control lies over an earlier one, so an area that is only centred takes the earlier
  // one's edge.
  coarse.describe('small controls close together: a press anywhere on a drawn box reaches that control', () => {
    const reaction = (i: number, attrs = '') => `<void-reaction size="sm" value="r${i}" aria-label="r${i}" ${attrs}>*</void-reaction>`;
    const many = (attrs = '') => Array.from({ length: 12 }, (_, i) => reaction(i, attrs)).join('');
    const tip = (i: number) =>
      `<void-tooltip><void-tooltip-trigger>${reaction(i, 'variant="filled" pressed')}</void-tooltip-trigger><void-tooltip-content>Ada</void-tooltip-content></void-tooltip>`;
    const add = '<void-popover><void-popover-trigger><void-button size="sm" variant="filled" aria-label="Add">+</void-button></void-popover-trigger><void-popover-content>Pick</void-popover-content></void-popover>';
    const PICKER = 'quick=\'["a","b","c","d","e","f","g","h","i","j"]\'';
    const EMOJI = '.void-emoji-picker-quick-btn, .void-emoji-picker-cell, .void-emoji-picker-tone, .void-emoji-picker-tab, .void-emoji-picker-search';
    // The width makes each row wrap, so neighbours are tested both ways.
    const row = (gap: number, dir: string, html: string) => `<div dir="${dir}" style="display: flex; flex-wrap: wrap; gap: ${gap}px; inline-size: 150px">${html}</div>`;
    const actions = Array.from({ length: 12 }, (_, i) => `<void-button size="sm" variant="ghost">b${i}</void-button>`).join('');
    const stacked = (cell: string) => `<void-table stack="always" aria-label="Keys" style="inline-size: 150px"><table><thead><tr><th data-stack="title">Name</th><th data-stack="actions">Actions</th></tr></thead><tbody><tr><td>Deploy</td><td>${cell}</td></tr></tbody></table></void-table>`;
    const CASES: Array<[string, string, string]> = [
      ['emoji picker', `<void-emoji-picker ${PICKER} style="inline-size: 260px"></void-emoji-picker>`, EMOJI],
      ['small emoji picker', `<void-emoji-picker size="sm" ${PICKER} style="inline-size: 260px"></void-emoji-picker>`, EMOJI],
      ['emoji picker at a low density', `<div data-void-theme style="--void-density: 0.75"><void-emoji-picker ${PICKER} style="inline-size: 230px"></void-emoji-picker></div>`, EMOJI],
      ['sticker picker in a narrow place', `<void-sticker-picker size="sm" columns="8" stickers='${JSON.stringify(Array.from({ length: 24 }, (_, i) => ({ value: `${i}`, label: `S${i}`, src: '/files/image.png?w=64&h=64', category: `C${i % 3}` })))}' style="inline-size: 230px"></void-sticker-picker>`, '.void-sticker-picker-cell, .void-sticker-picker-tab, .void-sticker-picker-search'],
      ['reactions 4px apart', row(4, 'ltr', many()), 'void-reaction'],
      ['reactions 4px apart, rtl', row(4, 'rtl', many()), 'void-reaction'],
      ['reactions that touch', row(0, 'ltr', many()), 'void-reaction'],
      ['reaction bar', `<void-reaction-bar style="inline-size: 150px">${many()}</void-reaction-bar>`, 'void-reaction'],
      ['reaction bar, rtl', `<void-reaction-bar dir="rtl" style="inline-size: 150px">${many()}</void-reaction-bar>`, 'void-reaction'],
      ['reaction bar with filled reactions, tooltips and an add button', `<void-reaction-bar style="inline-size: 150px">${many('variant="filled" pressed')}${tip(20)}${tip(21)}${tip(22)}${add}</void-reaction-bar>`, 'void-reaction, void-popover-trigger > void-button'],
      ['toolbar of small buttons', `<void-toolbar label="Tools" style="inline-size: 150px">${Array.from({ length: 12 }, (_, i) => `<void-button size="sm" variant="ghost" aria-label="b${i}">*</void-button>`).join('')}</void-toolbar>`, 'void-button'],
      ['row actions of a stacked table, wrapped', stacked(actions), 'void-button'],
      ['row actions of a stacked table in void-actions, wrapped', stacked(`<void-actions>${actions}</void-actions>`), 'void-button'],
    ];

    async function mount(page: Page, html: string): Promise<void> {
      await page.evaluate(async (h) => {
        document.body.innerHTML = `<div id="case" style="position: absolute; inset: 60px auto auto 60px">${h}</div>`;
        await (window as any).__settle(document.body);
      }, html);
      await settle(page);
    }

    /** The points of each drawn box, `step` pixels apart, that hit-testing gives to something else. */
    const stolen = (page: Page, selector: string, step: number) =>
      page.locator('#case').evaluate((root, [sel, step]) => {
        const missed: string[] = [];
        let count = 0;
        for (const [i, el] of [...root.querySelectorAll(sel)].entries()) {
          const r = el.getBoundingClientRect();
          // What scrolls: a cell cut off by the edge of the grid is not all there to press.
          const grid = el.closest('.void-emoji-picker-grid')?.getBoundingClientRect();
          if (grid && (r.top < grid.top || r.bottom > grid.bottom)) continue;
          count++;
          // Rounded corners belong to nobody: inset by the radius along one axis at a time.
          const cs = getComputedStyle(el);
          const radius = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, r.width / 2, r.height / 2);
          // Not the last pixel before the far edges: hit-testing rounds up there, so of two boxes that touch the second
          // gets it, plain boxes without any area too.
          for (let x = 0.75; x < r.width - 1; x += step) {
            for (let y = 0.75; y < r.height - 1; y += step) {
              const dx = Math.max(radius - x, x - (r.width - radius), 0);
              const dy = Math.max(radius - y, y - (r.height - radius), 0);
              if (Math.hypot(dx, dy) > radius - 1 && dx > 0 && dy > 0) continue;
              const hit = document.elementFromPoint(r.left + x, r.top + y);
              if (hit !== el && !el.contains(hit)) missed.push(`${i} at ${x},${y} of ${r.width}x${r.height}: ${hit?.localName}.${hit?.className} ${hit?.getAttribute('aria-label') ?? ''}`);
            }
          }
        }
        return { count, missed: missed.length, first: missed.slice(0, 5) };
      }, [selector, step] as const);

    for (const [name, html, selector, drawn] of CASES.flatMap((c) => [[...c, 'small'], [...c, 'as on a phone']] as const)) {
      coarse(`${name}, drawn ${drawn}`, async ({ page }) => {
        if (drawn !== 'small') await page.evaluate(() => document.documentElement.style.removeProperty('--void-touch-height'));
        await mount(page, html);
        // The bigger boxes have more than twice the points.
        const step = drawn === 'small' ? 1 : 2;
        const at = await stolen(page, selector, step);
        expect(at.count).toBeGreaterThan(9);
        expect(at, 'at rest').toEqual({ count: at.count, missed: 0, first: [] });
        // Under the pointer a control may be drawn in another way, translucent for one, which changes what lies over what.
        const boxes = await page.locator('#case').evaluate((root, sel) => [...root.querySelectorAll(sel)].slice(0, 40).map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        }), selector);
        for (const i of [1, Math.floor(boxes.length / 2), boxes.length - 1]) {
          await page.mouse.move(boxes[i].x, boxes[i].y);
          await settle(page);
          expect(await stolen(page, selector, step), `with the pointer on number ${i}`).toEqual({ count: at.count, missed: 0, first: [] });
        }
      });
    }

    /** The size of the area round the centre of an element that hit-testing gives to it. */
    const area = (page: Page, selector: string) =>
      page.locator(selector).first().evaluate((el) => {
        const r = el.getBoundingClientRect();
        const [cx, cy] = [r.left + r.width / 2, r.top + r.height / 2];
        const run = (dx: number, dy: number) => {
          let n = 0;
          while (n < 60 && el.contains(document.elementFromPoint(cx + dx * (n + 0.5), cy + dy * (n + 0.5)))) n++;
          return n;
        };
        return { width: run(-1, 0) + run(1, 0), height: run(0, -1) + run(0, 1) };
      });

    coarse('with free space round it each keeps an area of 44px', async ({ page }) => {
      const free = (html: string) => `<div style="padding: 40px">${html}</div>`;
      for (const [name, html, selector] of [
        ['a reaction', free(reaction(1)), 'void-reaction'],
        ['a reaction in a bar', free(`<void-reaction-bar>${reaction(1)}</void-reaction-bar>`), 'void-reaction'],
        ['the last of a bar with room between', free(`<void-reaction-bar style="gap: 40px">${reaction(1)}${reaction(2)}</void-reaction-bar>`), 'void-reaction:last-child'],
        ['a small icon button', free('<void-button size="sm" aria-label="Add">+</void-button>'), 'void-button'],
        ['a button after another with room between', free('<div style="display: flex; gap: 40px"><void-button size="sm" aria-label="A">+</void-button><void-button id="second" size="sm" aria-label="B">+</void-button></div>'), '#second'],
      ]) {
        await mount(page, html);
        const a = await area(page, `#case ${selector}`);
        expect(a.width, `${name}: ${JSON.stringify(a)}`).toBeGreaterThanOrEqual(43);
        expect(a.height, `${name}: ${JSON.stringify(a)}`).toBeGreaterThanOrEqual(43);
      }
    });

    coarse('the emoji of a wide picker have an area of 44px where there is room', async ({ page }) => {
      await mount(page, '<void-emoji-picker style="inline-size: 640px"></void-emoji-picker>');
      const a = await area(page, '#case .void-emoji-picker-row:nth-child(2) .void-emoji-picker-gridcell:nth-child(2) > button');
      expect(a.width, JSON.stringify(a)).toBeGreaterThanOrEqual(43);
    });
  });

  for (const dir of ['ltr', 'rtl']) {
    coarse(`the picker button of a date field takes a tap beside it, up to the edges of the field, ${dir}`, async ({ page, browserName }) => {
      coarse.skip(browserName !== 'webkit', 'only WebKit draws no picker button of its own, so only there the component adds one');
      await mount(page, `<div dir="${dir}" style="padding: 60px"><void-input id="when" type="date" aria-label="When" error="No date" style="width: 300px"></void-input></div>`);
      const reach = () => page.locator('#when .void-input-picker').evaluate((button) => {
        const r = button.getBoundingClientRect();
        const f = button.parentElement!.querySelector('input')!.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        const far = (dx: number, dy: number) => {
          let n = 0;
          while (n < 80 && button.contains(document.elementFromPoint(x + dx * (n + 0.5), y + dy * (n + 0.5)))) n += 0.5;
          return n;
        };
        const [left, right, top, bottom] = [far(-1, 0), far(1, 0), far(0, -1), far(0, 1)];
        return { drawn: r.width, width: left + right, height: top + bottom, field: f.height, past: Math.max(x + right - f.right, f.left - (x - left), f.top - (y - top), y + bottom - f.bottom) };
      });
      const on = await reach();
      const at = JSON.stringify(on);
      expect(on.drawn, at).toBe(24);
      // Hit-testing rounds at both edges of an area, a pixel each.
      expect(on.width, at).toBeGreaterThanOrEqual(42);
      expect(on.height, at).toBeGreaterThanOrEqual(Math.min(44, on.field) - 2);
      expect(on.past, 'not past the field').toBeLessThanOrEqual(1);

      const r = await rect(page, '#when .void-input-picker');
      for (const side of ['top', 'bottom', 'left', 'right'] as const) {
        expect(await tapAt(page, '#when .void-input-picker', outside(r, side, 3)), side).toBe(true);
      }

      await page.evaluate(() => document.documentElement.setAttribute('data-hit-target', 'off'));
      await settle(page);
      expect((await reach()).width).toBeLessThanOrEqual(25);
    });
  }

  coarse('a tap in the gutter of a commentable diff line asks for a comment on it', async ({ page }) => {
    await page.evaluate(() => {
      (window as any).__comments = [];
      document.getElementById('diff-comment')!.addEventListener('void-diff-comment', (e) => (window as any).__comments.push((e as CustomEvent).detail));
    });
    const r = await rect(page, '#diff-comment-line');
    await page.mouse.click(r.x + 6, r.y + r.height - 4);
    expect(await page.evaluate(() => (window as any).__comments)).toEqual([{ side: 'right', line: 2 }]);
  });

  coarse('a tap on a collapsible diff title opens it, and a tap on an expand bar asks for the lines', async ({ page }) => {
    await page.evaluate(() => {
      (window as any).__expands = [];
      document.getElementById('diff-expand')!.addEventListener('void-diff-expand', (e) => (window as any).__expands.push((e as CustomEvent).detail));
    });
    await expect(page.locator('#diff-collapsible-title')).toHaveAttribute('role', 'button');
    await expect(page.locator('#diff-expand-bar')).toHaveAttribute('role', 'button');
    const title = await rect(page, '#diff-collapsible-title');
    await page.touchscreen.tap(title.x + title.width / 2, title.y + title.height - 3);
    await expect(page.locator('#diff-collapsible')).toHaveAttribute('open', '');
    const bar = await rect(page, '#diff-expand-bar');
    await page.touchscreen.tap(bar.x + bar.width / 2, bar.y + bar.height - 3);
    await expect.poll(() => page.evaluate(() => (window as any).__expands)).toEqual([{ direction: 'all', start: 1, end: 9, hunk: 'h1' }]);
  });

  coarse('dropdown menu items and combobox options are at least 44px tall', async ({ page }) => {
    await page.evaluate(() => {
      (document.getElementById('dd') as any).open = true;
      (document.getElementById('combo') as any).open = true;
    });
    await settle(page);
    for (const sel of ['#ddi-1', '#opt-1', '#opt-2']) {
      await expect.poll(async () => (await rect(page, sel)).height, { message: sel }).toBeGreaterThanOrEqual(43.9);
    }
  });

  coarse('a tiny image is 44px to press, and the buttons of its lightbox take a tap beside them', async ({ page }) => {
    const r = await rect(page, '#image > .void-image-open');
    expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(41.9);
    await page.evaluate(() => ((document.getElementById('image') as any).open = true));
    await settle(page);
    for (const part of ['zoom-in', 'fit', 'zoom-out', 'download', 'close']) {
      const selector = `#image .void-lightbox-viewer-${part}`;
      expect(await tapAt(page, selector, outside(await rect(page, selector), 'bottom', 2)), part).toBe(true);
    }
  });

  coarse('the expand button of a video takes a tap beside it, over the video, and opens its lightbox', async ({ page }) => {
    const selector = '#player > .void-player-open';
    const r = await rect(page, selector);
    // Drawn smaller than the target: the tap lands outside what is drawn.
    expect(r.height).toBeLessThan(41);
    for (const side of ['bottom', 'left'] as const) {
      expect(await tapAt(page, selector, outside(await rect(page, selector), side, 4)), `${side}: ${await landedOn(page)}`).toBe(true);
      await expect.poll(() => page.evaluate(() => (document.getElementById('player') as any).open)).toBe(true);
      await page.evaluate(() => ((document.getElementById('player') as any).open = false));
      await settle(page);
    }
  });

  coarse('the buttons of the lightbox of a void-lightbox take a tap beside them, the gallery buttons too', async ({ page }) => {
    await page.evaluate(() => ((document.getElementById('lightbox') as any).open = true));
    await settle(page);
    // Close last: a tap on it ends the lightbox.
    for (const part of ['download', 'previous', 'close']) {
      const selector = `#lightbox .void-lightbox-viewer-${part}`;
      expect(await tapAt(page, selector, outside(await rect(page, selector), part === 'previous' ? 'top' : 'bottom', 2)), part).toBe(true);
    }
  });

  coarse('the slider takes a tap beside its track', async ({ page }) => {
    const r = await rect(page, '#slider input');
    expect(r.height).toBeGreaterThanOrEqual(43.9);
    const before = await page.evaluate(() => Number((document.querySelector('#slider input') as HTMLInputElement).value));
    // 16px above the 4px track: outside what is drawn, inside the 44px box.
    const hit = await tapAt(page, '#slider input', { x: r.x + r.width * 0.8, y: r.y + r.height / 2 - 16 });
    expect(hit).toBe(true);
    expect(await page.evaluate(() => Number((document.querySelector('#slider input') as HTMLInputElement).value))).toBeGreaterThan(before + 30);
  });

  coarse('the slider track is drawn where it was: 4px, centred in the field', async ({ page }) => {
    const track = await page.evaluate(() => {
      const el = document.querySelector('#slider input') as HTMLInputElement;
      const cs = getComputedStyle(el);
      return { height: cs.height, bg: cs.backgroundClip, margin: cs.marginTop };
    });
    expect(track.height).toBe('4px');
    expect(track.bg).toBe('content-box');
    expect(parseFloat(track.margin)).toBeCloseTo(-20, 0);
  });

  coarse('--void-touch-height: 0px: nothing moves, the drawn boxes are the ones a fine pointer gets', async ({ page }) => {
    const sizes = (p: Page) =>
      p.evaluate(() => ['#b-md', '#b-sm', '#cb', '#sw', '#tg', '#hb', '#tab-one', '#pg', '#tbl', '#slider'].map((s) => {
        const r = document.querySelector(s)!.getBoundingClientRect();
        return [s, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10];
      }));
    const on = await sizes(page);
    await page.evaluate(() => document.documentElement.setAttribute('data-hit-target', 'off'));
    await settle(page);
    expect(await sizes(page)).toEqual(on);
  });

  coarse('data-hit-target="off" turns it off: the same tap goes to nothing', async ({ page }) => {
    const r = await rect(page, '#b-md');
    await page.evaluate(() => document.documentElement.setAttribute('data-hit-target', 'off'));
    await settle(page);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--void-hit-target').trim())).toBe('0px');
    expect(await tapAt(page, '#b-md', outside(r, 'bottom', 2))).not.toBe(true);
  });

  coarse('--void-hit-target sets the minimum: 0px off, a larger length grows it', async ({ page }) => {
    await page.addStyleTag({ content: ':root { --void-hit-target: 3.5rem; }' });
    const r = await rect(page, '#b-md');
    // 56px area on a 36px button: 10px each side; 8px below the edge is inside it, and 2px would be inside 44 too.
    expect(await tapAt(page, '#b-md', outside(r, 'bottom', 8))).toBe(true);
  });

  coarse('a real touch tap on a control activates it', async ({ page }) => {
    const r = await rect(page, '#b-md');
    await page.evaluate(() => {
      const w = window as any;
      w.__target = document.querySelector('#b-md');
      w.__hit = null;
    });
    await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
    expect(await page.evaluate(() => (window as any).__hit)).toBe(true);
  });

  coarse('link button: tapping the centre or the extended edge hits the inner link and navigates', async ({ page }) => {
    const r = await rect(page, '#b-link-a');
    expect(await tapAt(page, '#b-link-a', { x: r.x + r.width / 2, y: r.y + r.height / 2 })).toBe(true);
    expect(new URL(page.url()).hash).toBe('#b-link');

    await page.evaluate(() => {
      history.replaceState(null, '', `${location.pathname}${location.search}`);
    });
    const r2 = await rect(page, '#b-link-a');
    expect(await tapAt(page, '#b-link-a', outside(r2, 'bottom', 2))).toBe(true);
    expect(new URL(page.url()).hash).toBe('#b-link');
  });

  coarse('native button inside void-button: tapping the centre hits the inner button', async ({ page }) => {
    const r = await rect(page, '#b-native-btn');
    expect(await tapAt(page, '#b-native-btn', { x: r.x + r.width / 2, y: r.y + r.height / 2 })).toBe(true);
  });

  coarse('link button with data-hit-target="off": a tap outside the link misses it', async ({ page }) => {
    const r = await rect(page, '#b-link-a');
    await page.evaluate(() => document.documentElement.setAttribute('data-hit-target', 'off'));
    await settle(page);
    expect(await tapAt(page, '#b-link-a', outside(r, 'bottom', 2))).not.toBe(true);
  });

  coarse('the area stops at its size: a tap well outside goes to nothing', async ({ page }) => {
    const r = await rect(page, '#b-md');
    expect(await tapAt(page, '#b-md', outside(r, 'bottom', 12))).not.toBe(true);
  });

  /**
   * Two neighbours along an axis: a click 1px from one's edge never goes to the other, and where the
   * neighbour grows (`grows`) it goes to the nearer one, which is the cap at half the gap.
   */
  async function nearerWins(page: Page, selA: string, selB: string, axis: 'x' | 'y', grows: boolean): Promise<void> {
    // Measured again before every click: a click may select a segment or a dot, which moves its neighbours a little.
    const points = async () => {
      const a = await rect(page, selA);
      const b = await rect(page, selB);
      const gap = axis === 'x' ? b.x - (a.x + a.width) : b.y - (a.y + a.height);
      expect(gap, 'the neighbours have room between them').toBeGreaterThanOrEqual(1.9);
      const mid = axis === 'x' ? a.y + a.height / 2 : a.x + a.width / 2;
      return {
        nearA: axis === 'x' ? { x: a.x + a.width + 1, y: mid } : { x: mid, y: a.y + a.height + 1 },
        nearB: axis === 'x' ? { x: b.x - 1, y: mid } : { x: mid, y: b.y - 1 },
      };
    };
    expect(await tapAt(page, selB, (await points()).nearA), `1px from the first one's edge landed on ${await landedOn(page)}`).not.toBe(true);
    expect(await tapAt(page, selA, (await points()).nearB), `1px from the second one's edge landed on ${await landedOn(page)}`).not.toBe(true);
    if (grows) {
      expect(await tapAt(page, selA, (await points()).nearA), `the first one's growth landed on ${await landedOn(page)}`).toBe(true);
      expect(await tapAt(page, selB, (await points()).nearB), `the second one's growth landed on ${await landedOn(page)}`).toBe(true);
    }
  }

  coarse('toggle group: a tap between two toggles goes to the nearer one', async ({ page }) => {
    await nearerWins(page, '#tgg-a', '#tgg-b', 'x', true);
    // Across the row each one still has its full 44px.
    const a = await rect(page, '#tgg-a');
    expect(await tapAt(page, '#tgg-a', outside(a, 'bottom', 2))).toBe(true);
  });

  coarse('vertical toggle group: a tap between two toggles goes to the nearer one', async ({ page }) => {
    await nearerWins(page, '#tgv-a', '#tgv-b', 'y', true);
    const a = await rect(page, '#tgv-a');
    expect(await tapAt(page, '#tgv-a', outside(a, 'right', 2))).toBe(true);
  });

  coarse('toolbar: a tap between two controls goes to the nearer one', async ({ page }) => {
    await nearerWins(page, '#tb-a', '#tb-b', 'x', true);
    await nearerWins(page, '#tb-b', '#tb-c', 'x', true);
    // Small controls: across the row each one still has its full 44px.
    const a = await rect(page, '#tb-a');
    expect(a.height).toBeLessThan(44);
    expect(await tapAt(page, '#tb-a', outside(a, 'bottom', 2))).toBe(true);
  });

  coarse('vertical toolbar: a tap between two controls goes to the nearer one', async ({ page }) => {
    await nearerWins(page, '#tbv-a', '#tbv-b', 'y', true);
    const a = await rect(page, '#tbv-a');
    expect(await tapAt(page, '#tbv-a', outside(a, 'right', 2))).toBe(true);
  });

  coarse('pagination: a tap between two buttons goes to the nearer one', async ({ page }) => {
    await nearerWins(page, '#pg .void-pagination-btn:nth-of-type(2)', '#pg .void-pagination-btn:nth-of-type(3)', 'x', true);
  });

  coarse('segmented control: a tap between two segments never goes to the farther one', async ({ page }) => {
    // The control scrolls, so its segments cannot grow past it; the gap between them is nobody's.
    await nearerWins(page, '#seg-a', '#seg-b', 'x', false);
    const b = await rect(page, '#seg-b');
    expect(await tapAt(page, '#seg-b', { x: b.x + b.width / 2, y: b.y + b.height / 2 })).toBe(true);
  });

  coarse('checkbox and radio groups: a tap between two rows goes to the nearer one', async ({ page }) => {
    await nearerWins(page, '#cbg-a', '#cbg-b', 'y', true);
    await nearerWins(page, '#rgg-a', '#rgg-b', 'y', true);
  });

  coarse('carousel dots: a tap between two dots goes to the nearer one', async ({ page }) => {
    const dots = '#car-dots > button';
    await expect(page.locator(dots)).toHaveCount(3);
    await nearerWins(page, `${dots}:nth-of-type(1)`, `${dots}:nth-of-type(2)`, 'x', true);
    // Across the row a dot has its full 44px.
    const a = await rect(page, `${dots}:nth-of-type(1)`);
    expect(await tapAt(page, `${dots}:nth-of-type(1)`, outside(a, 'bottom', 10))).toBe(true);
  });

  for (const [tag, name] of [['dlg', 'dialog'], ['drw', 'drawer'], ['drw-handle', 'drawer with a handle']]) {
    coarse(`${name}: a tap just outside the close button closes it`, async ({ page }) => {
      // No slide-in to measure through.
      await page.evaluate(() => document.documentElement.setAttribute('data-anim-speed', 'off'));
      for (const side of ['right', 'left', 'top', 'bottom'] as const) {
        await page.evaluate((id) => ((document.getElementById(id) as any).open = true), tag);
        await settle(page);
        const r = await page.evaluate((id) => {
          const close = (document.getElementById(id) as any).shadowRoot.querySelector('[part="close"]') as HTMLElement;
          const b = close.getBoundingClientRect();
          return { x: b.x, y: b.y, width: b.width, height: b.height };
        }, tag);
        expect(r.width).toBeLessThan(40);
        const at = outside(r, side, 2);
        await page.mouse.click(at.x, at.y);
        await expect.poll(() => page.evaluate((id) => (document.getElementById(id) as any).open, tag), side).toBe(false);
      }
    });
  }

  coarse('drawer with a handle: the area of the close button is 44px and stays below the handle', async ({ page }) => {
    await page.evaluate(() => document.documentElement.setAttribute('data-anim-speed', 'off'));
    // As narrow as a phone gets, where the two are closest.
    await page.setViewportSize({ width: 320, height: 640 });
    await page.evaluate(() => ((document.getElementById('drw-handle') as any).open = true));
    await settle(page);
    const r = await page.evaluate(() => {
      const root = document.getElementById('drw-handle')!.shadowRoot!;
      const close = root.querySelector('[part="close"]')!;
      const box = close.getBoundingClientRect();
      const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
      const reach = (dx: number, dy: number) => {
        let n = 0;
        while (n < 80 && root.elementFromPoint(x + dx * (n + 0.5), y + dy * (n + 0.5)) === close) n += 0.5;
        return n;
      };
      const handle = root.querySelector('[part="handle"]')!.getBoundingClientRect();
      const top = reach(0, -1);
      return { width: reach(-1, 0) + reach(1, 0), height: top + reach(0, 1), clear: y - top - handle.bottom };
    });
    // Hit-testing rounds at both edges, a pixel each.
    expect(r.width).toBeGreaterThanOrEqual(42);
    expect(r.height).toBeGreaterThanOrEqual(42);
    expect(r.clear).toBeGreaterThanOrEqual(0);
  });
});

// A fine pointer: nothing is added.
base.describe('fine pointer', () => {
  // scripts/touch.mjs of the theme repeats the rules of the media query for this: every area has to be there.
  base.describe('data-void-touch="on" gives the areas of a touch screen', () => {
    base.beforeEach(async ({ page }) => {
      await load(page, '/touch-targets');
      await page.evaluate(() => {
        const root = document.documentElement;
        root.setAttribute('data-anim-speed', 'off');
        root.setAttribute('data-void-touch', 'on');
        // Drawn as for a mouse, so that the area lies outside the box.
        root.style.setProperty('--void-touch-height', '0px');
      });
      await settle(page);
      await arm(page);
    });

    // Asked of the page and not tapped: a tap would close the tag, the toast or the alert that the next one needs.
    base('every area', async ({ page }) => {
      for (const [name, selector, sides] of GROWN) {
        for (const side of sides) {
          const at = outside(await rect(page, selector), side, 2);
          const hit = await page.locator(selector).first().evaluate((el, p) => {
            let found = document.elementFromPoint(p.x, p.y);
            // The close button of a dialog is a part in its shadow root.
            const root = el.getRootNode();
            if (found && root instanceof ShadowRoot && root.host === found) found = root.elementFromPoint(p.x, p.y);
            return !!found && (el.contains(found) || (found.getRootNode() as ShadowRoot).host === el);
          }, at);
          expect.soft(hit, `${name}, ${side}`).toBe(true);
        }
      }
    });

    base('rows that touch are 44px high', async ({ page }) => {
      for (const [name, selector] of BOXES) expect.soft((await rect(page, selector)).height, name).toBeGreaterThanOrEqual(43.5);
    });
  });

  base('no hit-area box is generated and the knob is 0px', async ({ page }) => {
    await load(page, '/touch-targets');
    expect(await matches(page, '(pointer: coarse)')).toBe(false);
    expect(await matches(page, '(any-pointer: coarse)')).toBe(false);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--void-hit-target').trim())).toBe('0px');
    const pseudo = await page.evaluate(() => {
      const probes: Array<[string, string, '::before' | '::after']> = [
        ['#b-md', '#b-md', '::after'], ['#cb', '#cb', '::after'], ['#sw', '#sw', '::after'], ['#tg', '#tg', '::after'],
        ['#hb', '#hb', '::after'], ['#tag', '#tag .void-tag-close', '::after'], ['#alert', '#alert-close > button', '::after'],
        ['#bc', '#bc-home', '::after'], ['#pg', '#pg .void-pagination-btn', '::after'], ['#tab', '#tab-one', '::after'],
        ['#car', '#car-prev', '::after'], ['#car-pause', '#car-pause > button', '::after'], ['#cal', '#cal .void-calendar-nav', '::after'], ['#tbl', '#tbl th[data-sort] > button', '::before'],
        ['#sb', '#sb-sep', '::after'],
      ];
      return probes.map(([id, sel, which]) => [id, getComputedStyle(document.querySelector(sel)!, which).content, getComputedStyle(document.querySelector(sel)!).position]);
    });
    for (const [id, content] of pseudo) expect(content, `${id} has no pseudo-element at a fine pointer`).toBe('none');
    // Nor does the control take a containing block for one: its position is what it was before this change.
    const positions = Object.fromEntries(pseudo.map(([id, , position]) => [id, position]));
    expect(positions['#b-md']).not.toBe('relative');
    expect(positions['#hb']).not.toBe('relative');
    // A checkbox always is one, for its hidden native input (hidden-input-scroll.spec.ts).
    expect(positions['#cb']).toBe('relative');
  });

  base('the sizes of the controls are the same as before', async ({ page }) => {
    await load(page, '/touch-targets');
    const heights = await page.evaluate(() => ['#b-md', '#b-sm', '#b-lg', '#tab-one'].map((s) => Math.round(document.querySelector(s)!.getBoundingClientRect().height)));
    expect(heights).toEqual([36, 28, 44, 36]);
  });

  base('the diff title and expand bar keep their own height', async ({ page }) => {
    await load(page, '/touch-targets');
    const heights = await page.evaluate(() => ['#diff-collapsible-title', '#diff-expand-bar'].map((s) => document.querySelector(s)!.getBoundingClientRect().height));
    for (const h of heights) {
      expect(h).toBeGreaterThan(10);
      expect(h).toBeLessThan(40);
    }
  });
});

// The other exception to the 44px rule. Controls lie on both sides of a splitter's separator, so its area is 24px
// across where the main pointer is a finger, and the line plus --void-space-1 on each side where it is not, touch
// screen or not. 44px took nearly all of a 24px button beside the line.
const POINTERS = [
  { name: 'coarse main pointer', run: coarse, main: 'coarse', any: true, across: 24, clear: 12 },
  { name: 'fine main pointer and a touch screen', run: hybrid, main: 'fine', any: true, across: 9, clear: 4 },
  { name: 'fine pointer only', run: base, main: 'fine', any: false, across: 9, clear: 4 },
] as const;

for (const { name, run, main, any, across, clear } of POINTERS) {
  run.describe(`splitter separator, ${name}`, () => {
    run.beforeEach(async ({ page }) => {
      await load(page, '/touch-targets');
      expect(await matches(page, `(pointer: ${main})`), 'the engine reports the main pointer').toBe(true);
      expect(await matches(page, '(any-pointer: coarse)'), 'the engine reports whether there is a touch screen').toBe(any);
      await arm(page);
    });

    type Orientation = 'horizontal' | 'vertical';
    // 401px split in half: the 1px line lies on whole pixels, 200 to 201.
    const splitter = (orientation: Orientation, dir: string) => {
      // Nothing here is positioned: positioned content of the second pane would lie over the area and hide its size.
      const pane = (id: string, edge: 'start' | 'end') =>
        `<void-splitter-item size="50"><div style="display: flex; flex-direction: ${orientation === 'vertical' ? 'column' : 'row'}; align-items: center; justify-content: ${edge}; box-sizing: border-box; block-size: 100%; padding: ${clear}px"><button type="button" id="${id}" aria-label="${id}" style="flex: none; inline-size: 24px; block-size: 24px; padding: 0; border: 0; border-radius: 0">*</button></div></void-splitter-item>`;
      const size = orientation === 'vertical' ? 'width: 200px; height: 401px' : 'width: 401px; height: 200px';
      return `<div dir="${dir}" style="padding: 40px"><void-splitter id="case-sp" orientation="${orientation}" style="${size}">${pane('before', 'end')}<void-splitter-separator></void-splitter-separator>${pane('after', 'start')}</void-splitter></div>`;
    };

    /** How many pixels the area reaches past the line on each side, along the axis of the split. */
    const reach = (page: Page, orientation: Orientation) =>
      page.locator('#case-sp > void-splitter-separator').evaluate((el, vertical) => {
        const r = el.getBoundingClientRect();
        const count = (step: 1 | -1) => {
          let n = 0;
          for (; n < 100; n++) {
            // Whole pixels: Chromium and WebKit round a half one up, into the neighbour.
            const at = step === 1 ? (vertical ? r.bottom : r.right) + n : (vertical ? r.top : r.left) - 1 - n;
            // Away from the middle of the line, where the grip is, and from the buttons.
            const hit = vertical ? document.elementFromPoint(r.left + 20, at) : document.elementFromPoint(at, r.top + 20);
            if (hit !== el) break;
          }
          return n;
        };
        return { line: vertical ? r.height : r.width, before: count(-1), after: count(1) };
      }, orientation === 'vertical');

    /** The size of the first pane along the split. */
    const first = (page: Page, orientation: Orientation) =>
      page.locator('#case-sp > void-splitter-item').first().evaluate((el, vertical) => el.getBoundingClientRect()[vertical ? 'height' : 'width'], orientation === 'vertical');

    for (const orientation of ['horizontal', 'vertical'] as const) {
      for (const dir of ['ltr', 'rtl']) {
        run(`${orientation}, ${dir}: the area is ${across}px across, centred on the line`, async ({ page }) => {
          await mount(page, splitter(orientation, dir));
          const r = await reach(page, orientation);
          expect(r.line).toBe(1);
          // Half a pixel on each side of 24px: engines round it their own way.
          expect(Math.abs(r.before - (across - 1) / 2), JSON.stringify(r)).toBeLessThanOrEqual(0.5);
          expect(Math.abs(r.after - (across - 1) / 2), JSON.stringify(r)).toBeLessThanOrEqual(0.5);
        });

        run(`${orientation}, ${dir}: a press anywhere on a button ${clear}px from the line reaches it`, async ({ page }) => {
          await mount(page, splitter(orientation, dir));
          for (const id of ['before', 'after']) {
            const box = await page.locator(`#${id}`).evaluate((el) => {
              const r = el.getBoundingClientRect();
              const missed: string[] = [];
              for (let x = 0; x < r.width; x++) {
                for (let y = 0; y < r.height; y++) {
                  const hit = document.elementFromPoint(r.left + x, r.top + y);
                  if (hit !== el) missed.push(`${x},${y}: ${hit?.localName}`);
                }
              }
              return { x: r.x, y: r.y, width: r.width, height: r.height, missed: missed.length, first: missed[0] };
            });
            expect(box.missed, `${id}: ${JSON.stringify(box)}`).toBe(0);
            for (const [x, y] of [[1, 1], [23, 1], [12, 12], [1, 23], [23, 23]]) {
              expect(await tapAt(page, `#${id}`, { x: box.x + x, y: box.y + y }), `${id} at ${x},${y} landed on ${await landedOn(page)}`).toBe(true);
            }
          }
          expect(await first(page, orientation), 'no press resized it').toBe(200);
        });

        run(`${orientation}, ${dir}: a drag by mouse and by touch, and the keys, still resize`, async ({ page, browserName }) => {
          await mount(page, splitter(orientation, dir));
          const vertical = orientation === 'vertical';
          const out = !vertical && dir === 'rtl' ? -1 : 1;
          const separator = page.locator('#case-sp > void-splitter-separator');
          // A point in the area beside the line, near its outer end.
          const grab = async () => {
            const b = (await separator.boundingBox())!;
            const off = 0.5 + (clear - 2) * out;
            return vertical ? { x: b.x + 20, y: b.y + off } : { x: b.x + off, y: b.y + 20 };
          };
          const by = (n: number) => (vertical ? { x: 0, y: n * out } : { x: n * out, y: 0 });
          const near = (size: number, what: string) => expect.poll(async () => Math.abs((await first(page, orientation)) - size), what).toBeLessThanOrEqual(1);

          const from = await grab();
          await page.mouse.move(from.x, from.y);
          await page.mouse.down();
          await page.mouse.move(from.x + by(60).x, from.y + by(60).y, { steps: 5 });
          await page.mouse.up();
          await near(260, 'mouse');

          await touchDrag(page, browserName, await grab(), by(40));
          await near(300, 'touch');

          const before = await first(page, orientation);
          await separator.press(vertical ? 'ArrowDown' : out === 1 ? 'ArrowRight' : 'ArrowLeft');
          await expect.poll(() => first(page, orientation), 'arrow key').toBeGreaterThan(before);
        });
      }
    }

    run('--void-hit-target caps it, and off leaves the line plus 4px on each side', async ({ page }) => {
      const grows = main === 'coarse';
      for (const orientation of ['horizontal', 'vertical'] as const) {
        await mount(page, splitter(orientation, 'ltr'));
        for (const [value, expected] of [['0px', 9], ['17px', grows ? 17 : 9], ['56px', across], ['off', 9]] as const) {
          await page.evaluate((v) => {
            const root = document.documentElement;
            root.toggleAttribute('data-hit-target', false);
            root.style.removeProperty('--void-hit-target');
            if (v === 'off') root.setAttribute('data-hit-target', 'off');
            else root.style.setProperty('--void-hit-target', v);
          }, value);
          const r = await reach(page, orientation);
          expect(Math.abs(r.before - (expected - 1) / 2), `${orientation}, ${value}: ${JSON.stringify(r)}`).toBeLessThanOrEqual(0.5);
          expect(Math.abs(r.after - (expected - 1) / 2), `${orientation}, ${value}: ${JSON.stringify(r)}`).toBeLessThanOrEqual(0.5);
        }
      }
    });
  });
}

// Rows of lists and their small buttons, as they are drawn on a phone: touch-rows.spec.ts has their sizes.
coarse.describe('rows of a list', () => {
  const act = (id: string) => `<void-button id="${id}" size="sm" variant="ghost" aria-label="${id}"><svg viewBox="0 0 16 16" width="16" height="16"></svg></void-button>`;
  const HTML = `<div style="padding: 40px; max-width: 400px">
    <void-list aria-label="Rows"><void-list-item id="row-a" interactive><span>One</span></void-list-item><void-list-item id="row-b" interactive>${act('fold')}<span style="flex: 1">Two</span>${act('star')}${act('more')}</void-list-item></void-list>
    <void-list><void-list-item><a id="row-link" href="#row-link">Three</a></void-list-item></void-list>
    <void-nav-links orientation="vertical" aria-label="Pages"><a id="nav-link" href="#nav-link">Four</a></void-nav-links></div>`;
  for (const [id, least] of [['row-a', 48], ['row-b', 48], ['row-link', 48], ['nav-link', 48], ['fold', 48], ['star', 48], ['more', 48]] as Array<[string, number]>) {
    coarse(`${id}: is ${least}px tall and a tap near its top and bottom edge activates it`, async ({ page }) => {
      await load(page, '/touch-targets');
      await mount(page, HTML);
      await arm(page);
      const r = await rect(page, `#${id}`);
      expect(r.height).toBeGreaterThanOrEqual(least - 0.1);
      const x = id === 'row-b' ? r.x + r.width / 2 : r.x + Math.min(r.width / 2, 24);
      for (const y of [r.y + 2, r.y + r.height - 2]) expect(await tapAt(page, `#${id}`, { x, y }), await landedOn(page)).toBe(true);
    });
  }
});
