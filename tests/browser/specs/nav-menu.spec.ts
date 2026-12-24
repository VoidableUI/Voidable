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
      await page.locator('#one-t').click();
      expectOnScreen(await placed(page, 'one'));
      const scrolled = await page.locator('#one-p').evaluate((el) => {
        el.scrollTo(9999, 9999);
        return el.scrollLeft > 0 && el.scrollTop > 0;
      });
      expect(scrolled).toBe(true);
    });
  });
}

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
