// SPDX-License-Identifier: MIT
//
// <void-nav-menu>: disclosure navigation (links and buttons, never an application menu) whose panels are overlays.
// Where a panel opens is checked with CSS anchor positioning and with the JavaScript positioner, in both reading
// directions and at a phone's width.
import { test, expect, load, settle, expectPerceivable, expectAnimationsDone, type Page } from '../helpers/test';

const item = (id: string, panel: string) =>
  `<void-nav-menu-item id="${id}"><void-nav-menu-trigger><button id="${id}-t" type="button">${id}</button></void-nav-menu-trigger>
    <void-nav-menu-content id="${id}-p">${panel}</void-nav-menu-content></void-nav-menu-item>`;
const LINKS = '<a href="#1">Analytics and reporting</a><br><a href="#2">Automation</a>';
const BAR = `<void-nav-menu id="menu" aria-label="Site">
  <void-nav-menu-item current><void-nav-menu-trigger><a id="home" href="#home">Home</a></void-nav-menu-trigger></void-nav-menu-item>
  ${item('one', LINKS)}${item('two', LINKS)}</void-nav-menu>`;

async function mount(page: Page, html: string, { dir = 'ltr', script = false } = {}): Promise<void> {
  await load(page, '/blank');
  await page.evaluate(({ html, dir, script }) => {
    if (script) (document as any)[Symbol.for('@voidable/ui:overlay-force-fallback')] = true;
    document.documentElement.dir = dir;
    document.getElementById('root')!.innerHTML = html;
  }, { html, dir, script });
  await settle(page);
}

/** The panel's box once it is placed, with what it is placed against and the size of the window. */
async function placed(page: Page, id: string) {
  await expectPerceivable(page.locator(`#${id}-p`));
  await expectAnimationsDone(page.locator(`#${id}-p`));
  await settle(page);
  return page.evaluate((id) => {
    const box = (sel: string) => {
      const { left, right, top, bottom, width } = document.querySelector(sel)!.getBoundingClientRect();
      return { left, right, top, bottom, width };
    };
    const root = document.documentElement;
    return { panel: box(`#${id}-p`), entry: box(`#${id}`), width: root.clientWidth, height: root.clientHeight, scroll: root.scrollWidth };
  }, id);
}

function expectOnScreen({ panel, width, height, scroll }: Awaited<ReturnType<typeof placed>>): void {
  expect(panel.left).toBeGreaterThanOrEqual(-0.5);
  expect(panel.top).toBeGreaterThanOrEqual(-0.5);
  expect(panel.right).toBeLessThanOrEqual(width + 0.5);
  expect(panel.bottom).toBeLessThanOrEqual(height + 0.5);
  expect(scroll, 'the page does not scroll sideways').toBeLessThanOrEqual(width);
}

for (const script of [false, true]) {
  test.describe(script ? 'panels placed by the script' : 'panels', () => {
    for (const dir of ['ltr', 'rtl'] as const) {
      test(`${dir}: a panel starts at its entry, and at the end of the bar it lines up with the other edge`, async ({ page }) => {
        await mount(page, `<div style="display: flex">${BAR}</div>`, { dir, script });
        await page.locator('#one-t').click();
        let at = await placed(page, 'one');
        expectOnScreen(at);
        expect(Math.abs(at.panel.top - at.entry.bottom)).toBeLessThanOrEqual(1);
        const start = dir === 'ltr' ? 'left' : 'right';
        const end = dir === 'ltr' ? 'right' : 'left';
        expect(Math.abs(at.panel[start] - at.entry[start])).toBeLessThanOrEqual(1);

        await mount(page, `<div style="display: flex; justify-content: flex-end">${BAR}</div>`, { dir, script });
        await page.locator('#two-t').click();
        at = await placed(page, 'two');
        expectOnScreen(at);
        expect(Math.abs(at.panel[end] - at.entry[end])).toBeLessThanOrEqual(1);
      });

      test(`${dir}: a vertical menu opens its panels beside the entry, towards the end`, async ({ page }) => {
        await mount(page, `<void-nav-menu orientation="vertical" width="10rem" aria-label="Side">${item('one', LINKS)}</void-nav-menu>`, { dir, script });
        await page.locator('#one-t').click();
        const at = await placed(page, 'one');
        expectOnScreen(at);
        expect(Math.abs(at.panel.top - at.entry.top)).toBeLessThanOrEqual(1);
        if (dir === 'ltr') expect(Math.abs(at.panel.left - at.entry.right)).toBeLessThanOrEqual(1);
        else expect(Math.abs(at.panel.right - at.entry.left)).toBeLessThanOrEqual(1);
      });
    }

    test('on a phone a vertical menu as wide as the page opens its panels under the entry', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await mount(page, `<void-nav-menu orientation="vertical" width="100%" aria-label="Side">${item('one', LINKS)}</void-nav-menu>`, { script });
      await page.locator('#one-t').click();
      const at = await placed(page, 'one');
      expectOnScreen(at);
      expect(Math.abs(at.panel.top - at.entry.bottom)).toBeLessThanOrEqual(1);
    });

    test('a panel larger than a phone stays on the screen and scrolls inside', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 500 });
      await mount(page, `<void-nav-menu aria-label="Site">${item('one', '<div style="width: 36rem; height: 60rem">Wide</div>')}</void-nav-menu>`, { script });
      // By key: this panel covers its button, so on a slow machine a mouse on its way to a click opens it by hovering
      // and then has nothing left to press.
      await page.locator('#one-t').press('Enter');
      expectOnScreen(await placed(page, 'one'));
      const scrolled = await page.locator('#one-p').evaluate((el) => {
        el.scrollTo(9999, 9999);
        return el.scrollLeft > 0 && el.scrollTop > 0;
      });
      expect(scrolled).toBe(true);
    });
  });
}

/**
 * Opens and closes the panel of `one` and records, frame by frame, how far it is from its place, then its box at rest
 * and how it was placed. Slowed down, so that a busy machine still paints frames in between.
 */
async function slide(page: Page) {
  return page.evaluate(async () => {
    const entry = document.getElementById('one') as HTMLElement & { open: boolean };
    const panel = document.getElementById('one-p')!;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const offset = () => (getComputedStyle(panel).translate + ' 0px').split(' ').slice(0, 2).map((v) => parseFloat(v) || 0);
    const shown = () => getComputedStyle(panel).display !== 'none';
    const until = async (done: () => boolean) => {
      const seen: number[][] = [];
      for (const end = performance.now() + 5000; performance.now() < end && !done(); await frame()) if (shown()) seen.push(offset());
      return seen;
    };
    // Still for a few frames, so that an entry played a second time is seen.
    let quiet = 0;
    const still = () => (quiet = panel.getAnimations().length ? 0 : quiet + 1) > 5;
    let runs = 0;
    const count = (e: TransitionEvent) => { if (e.target === panel && e.propertyName === 'translate') runs++; };
    panel.addEventListener('transitionrun', count);
    entry.open = true;
    while (!panel.matches(':popover-open')) await frame();
    const opening = await until(still);
    panel.removeEventListener('transitionrun', count);
    const { left, top } = panel.getBoundingClientRect();
    const rest = { offset: offset(), left, top, opacity: getComputedStyle(panel).opacity, mode: panel.dataset.voidPosition };
    entry.open = false;
    while (panel.matches(':popover-open')) await frame();
    const closing = await until(() => !shown());
    return { opening, runs, rest, closing, exits: CSS.supports('overlay: auto') };
  });
}

for (const script of [false, true]) {
  for (const [name, orientation, dir, axis, sign] of [
    ['horizontal', 'horizontal', 'ltr', 1, 1],
    ['vertical', 'vertical', 'ltr', 0, 1],
    ['vertical, right to left', 'vertical', 'rtl', 0, -1],
  ] as const) {
    test(`a panel slides into its place and out of it: ${name}${script ? ', placed by the script' : ''}`, async ({ page }) => {
      await mount(page, `<void-nav-menu orientation="${orientation}" width="10rem" aria-label="Site">${item('one', LINKS)}</void-nav-menu>`, { dir, script });
      await page.evaluate(() => document.documentElement.setAttribute('data-anim-speed', 'slowest'));
      const { opening, runs, rest, closing, exits } = await slide(page);
      expect(runs, 'it slides in once').toBe(1);
      // Firefox and WebKit have no `overlay` property and take a closed popover away at once, whatever its transition.
      if (!exits) expect(closing).toEqual([]);
      for (const seen of exits ? [opening, closing] : [opening]) {
        const moved = seen.map((o) => o[axis]! * sign);
        expect(Math.max(...moved), 'it moves').toBeGreaterThan(0);
        expect(Math.max(...moved)).toBeLessThanOrEqual(4);
        expect(Math.min(...moved)).toBeGreaterThanOrEqual(0);
        expect(seen.every((o) => o[1 - axis] === 0), 'along one axis').toBe(true);
      }
      expect(rest.offset).toEqual([0, 0]);

      // Without animations it is in the same place, at once.
      await page.evaluate(() => document.documentElement.setAttribute('data-anim-speed', 'off'));
      const off = await slide(page);
      expect([...off.opening, ...off.closing].every(([x, y]) => x === 0 && y === 0), 'nothing slides').toBe(true);
      expect(off.rest).toEqual(rest);
    });
  }
}

test('reduced motion: a panel does not slide', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mount(page, BAR);
  const { opening, rest, closing } = await slide(page);
  expect([...opening, rest.offset, ...closing].every(([x, y]) => x === 0 && y === 0)).toBe(true);
});

test('a panel flipped above its entry, or touching the edge of the window, ends in its place', async ({ page }) => {
  await mount(page, `<div id="bar" style="position: fixed; bottom: 0">${BAR}</div>`);
  const byCss = await page.evaluate(() => {
    const el = document.getElementById('one') as HTMLElement & { open: boolean };
    el.open = true;
    return CSS.supports('position-area: block-end');
  });
  let at = await placed(page, 'one');
  expectOnScreen(at);
  expect(Math.abs(at.panel.bottom - at.entry.top)).toBeLessThanOrEqual(1);
  await expect(page.locator('#one-p')).toHaveCSS('translate', 'none');
  await expect(page.locator('#one-p')).toHaveAttribute('data-void-position', byCss ? 'anchor' : 'fixed');

  // Exactly enough room below: the slide starts beyond the edge, the panel's place does not.
  const height = at.panel.bottom - at.panel.top;
  await page.evaluate(() => { (document.getElementById('one') as any).open = false; });
  await expect(page.locator('#one-p')).toBeHidden();
  await page.locator('#bar').evaluate((el, h) => { el.style.bottom = `${h}px`; }, Math.ceil(height));
  await page.evaluate(() => { (document.getElementById('one') as any).open = true; });
  at = await placed(page, 'one');
  expectOnScreen(at);
  expect(Math.abs(at.panel.top - at.entry.bottom)).toBeLessThanOrEqual(1);
  await expect(page.locator('#one-p')).toHaveAttribute('data-void-position', byCss ? 'anchor' : 'fixed');
});

test('an ancestor that clips does not clip a panel', async ({ page }) => {
  await mount(page, `<div style="overflow: hidden; transform: translateX(0)">${BAR}</div>`);
  await page.locator('#one-t').click();
  await expectPerceivable(page.locator('#one-p a').last());
});

test('the menu is a navigation landmark of links and buttons', async ({ page }) => {
  await mount(page, BAR);
  const nav = page.getByRole('navigation', { name: 'Site' });
  await expect(nav.getByRole('link')).toHaveText(['Home']);
  await expect(nav.getByRole('button')).toHaveText(['one', 'two']);
  await page.locator('#one-t').click();
  await expect(nav.getByRole('link')).toHaveText(['Home', 'Analytics and reporting', 'Automation']);
  await expect(nav.getByRole('button', { expanded: true })).toHaveText(['one']);
});

test('landmarks do not nest in a navigation bar', async ({ page }) => {
  await mount(page, `<void-nav-bar aria-label="Primary">${BAR}</void-nav-bar>`);
  await expect(page.getByRole('navigation')).toHaveCount(1);
  await expect(page.getByRole('group', { name: 'Site' })).toHaveCount(1);
});

test('the keyboard: opening leaves focus on the button, Escape returns to it, tabbing on closes the panel', async ({ page }) => {
  await mount(page, BAR);
  const first = page.locator('#one-p a').first();
  await page.locator('#one-t').focus();
  await page.keyboard.press('Enter');
  await expectPerceivable(first);
  await expect(page.locator('#one-t')).toBeFocused();
  // As Tab does; WebKit leaves links out of the tab order by default, so focus is moved by script.
  await first.focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('#one-p')).toBeHidden();
  await expect(page.locator('#one-t')).toBeFocused();
  await page.keyboard.press('Enter');
  await expectPerceivable(first);
  await page.locator('#two-t').focus();
  await expect(page.locator('#one-p')).toBeHidden();
  await expect(page.locator('#two-t')).toBeFocused();
});

test('the pointer: hovering moves the panel along, crossing into it keeps it, and Escape closes it', async ({ page }) => {
  await mount(page, BAR);
  await page.locator('#one-t').hover();
  await expectPerceivable(page.locator('#one-p'));
  await page.locator('#two-t').hover();
  await expectPerceivable(page.locator('#two-p'));
  await expect(page.locator('#one-p')).toBeHidden();
  await page.locator('#two-p a').first().hover();
  // Longer than the delay after which leaving the item would close it.
  await page.evaluate(() => new Promise((r) => setTimeout(r, 450)));
  await expect(page.locator('#two')).toHaveJSProperty('open', true);
  await page.keyboard.press('Escape');
  await expect(page.locator('#two-p')).toBeHidden();
});

test('a press outside closes the panel, and Escape in an overlay inside it closes only that', async ({ page }) => {
  await mount(page, `${`<void-nav-menu aria-label="Site">${item('one', '<void-popover id="pop"><void-popover-trigger><button id="pop-t">More</button></void-popover-trigger><void-popover-content id="pop-p"><button>In</button></void-popover-content></void-popover>')}</void-nav-menu>`}<p id="out" style="margin-top: 20rem">Outside</p>`);
  await page.locator('#one-t').click();
  await page.locator('#pop-t').click();
  await expectPerceivable(page.locator('#pop-p'));
  await page.keyboard.press('Escape');
  await expect(page.locator('#pop-p')).toBeHidden();
  await expectPerceivable(page.locator('#one-p'));
  await page.locator('#out').click();
  await expect(page.locator('#one-p')).toBeHidden();
});

test('an item open in the markup shows its panel before its siblings are upgraded; of two, the last stays open', async ({ page, pageErrors }) => {
  const opened = (html: string, id: string) => html.replace(`id="${id}"`, `id="${id}" open`);
  await mount(page, opened(BAR, 'one'));
  await expectPerceivable(page.locator('#one-p a').first());
  await expect(page.locator('#one-t')).toHaveAttribute('aria-expanded', 'true');
  await page.locator('#two-t').click();
  await expectPerceivable(page.locator('#two-p a').first());
  await expect(page.locator('#one-p')).toBeHidden();

  await mount(page, opened(opened(BAR, 'one'), 'two'));
  await expectPerceivable(page.locator('#two-p a').first());
  await expect(page.locator('#one-p')).toBeHidden();
  await expect(page.locator('#one')).toHaveJSProperty('open', false);
  expect(pageErrors).toEqual([]);
});
