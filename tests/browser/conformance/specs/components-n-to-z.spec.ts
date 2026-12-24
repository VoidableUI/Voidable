// SPDX-License-Identifier: MIT
//
// Modern Web Guidance on the navigation bar and drawer, toasts, progress,
// skeletons, spinners, tabs, toolbars and tooltips, on the elements of
// @voidable/ui. A test is named after the id of its recommendation in
// ../manifest.json, which holds the full text; what an existing spec already
// proves is mapped there and not repeated here.
import { test, expect, load, settle, expectAnimationsDone, expectedFailure, type Page } from '../../helpers/test';

/** Puts `html` on an empty page and waits for its components. */
async function mount(page: Page, html: string): Promise<void> {
  await load(page, '/blank');
  await page.evaluate((h) => (document.getElementById('root')!.innerHTML = h), html);
  await settle(page);
}

const focusedId = (page: Page) => page.evaluate(() => document.activeElement?.id ?? '');

test.describe('navigation bar', () => {
  const MENU = `<void-nav-menu id="menu" aria-label="Site">
      <void-nav-menu-item current><void-nav-menu-trigger><a id="home" href="#home">Home</a></void-nav-menu-trigger></void-nav-menu-item>
      <void-nav-menu-item id="item"><void-nav-menu-trigger><button id="products" type="button">Products</button></void-nav-menu-trigger>
        <void-nav-menu-content id="panel"><a href="#a">Analytics and reporting</a></void-nav-menu-content></void-nav-menu-item>
    </void-nav-menu>`;

  test('navbar/46e4c170: a navigation menu is exposed as links and buttons, not as an application menu', async ({ page }) => {
    expectedFailure('untracked:nav-menu-menubar-roles', 'the menu is a menubar, its link a menuitem and its panel a menu without items');
    await mount(page, MENU);
    await page.locator('#products').click();
    await expect(page.locator('#item')).toHaveAttribute('open', '');
    await expect(page.locator('#menu').getByRole('link', { name: 'Home' })).toBeVisible({ timeout: 1000 });
    const roles = await page.evaluate(() => [...document.querySelectorAll('#menu, #menu *')].map((e) => e.getAttribute('role')).filter((r) => r && /^menu/.test(r)));
    expect(roles).toEqual([]);
    await expect(page.locator('#products')).not.toHaveAttribute('aria-haspopup');
  });

  test('navbar/a02d225c: the link to the current page has aria-current="page", which the theme styles', async ({ page }) => {
    await mount(page, `<void-nav-bar><void-nav-links><a id="here" href="#1">Overview</a><a href="#2">Stations</a></void-nav-links></void-nav-bar>${MENU}`);
    const look = () => page.locator('#here').evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).boxShadow]);
    const plain = await look();
    await page.locator('#here').evaluate((el) => el.setAttribute('aria-current', 'page'));
    await expect.poll(async () => (await look()).every((v, i) => v !== plain[i])).toBe(true);
    // The menu writes it on the link of its current item, and on no other.
    await expect(page.locator('#home')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('#menu [aria-current]')).toHaveCount(1);
  });

  test('navbar/88c6e7b6: a second-level trigger is a button with aria-expanded and aria-controls', async ({ page }) => {
    await mount(page, MENU);
    await expect(page.locator('#products')).toHaveJSProperty('localName', 'button');
    await expect(page.locator('#products')).toHaveAttribute('aria-controls', 'panel');
    await expect(page.locator('#products')).toHaveAttribute('aria-expanded', /true|false/);
    await expect(page.locator('#menu').locator('details, summary')).toHaveCount(0);
  });

  test('navbar/c0235d41: aria-expanded of a submenu trigger follows its panel', async ({ page }) => {
    await mount(page, MENU);
    const products = page.locator('#products');
    await expect(products).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#panel')).toBeHidden();
    await products.focus();
    await page.keyboard.press('Enter');
    await expect(products).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#panel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(products).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#panel')).toBeHidden();
  });

  test('navbar/d2c329c8: the panel of the last item stays on the screen', async ({ page }) => {
    expectedFailure('untracked:nav-menu-panel-off-screen', 'the panel is absolutely positioned at the start of its item and never flips');
    await mount(page, `<div style="display: flex; justify-content: flex-end">${MENU}</div>`);
    await page.locator('#products').click();
    await expect(page.locator('#panel')).toBeVisible();
    await expectAnimationsDone(page.locator('#panel'));
    const box = await page.locator('#panel').evaluate((el) => ({ right: el.getBoundingClientRect().right, width: document.documentElement.clientWidth }));
    expect(box.right).toBeLessThanOrEqual(box.width);
  });

  test('navbar/fc24ea8a: a navigation drawer stays open while the window is resized', async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 800 });
    await mountDrawer(page);
    await page.locator('#burger').click();
    await expect(page.locator('#link')).toBeVisible();
    for (const width of [500, 390, 640]) {
      await page.setViewportSize({ width, height: 800 });
      await settle(page);
      await expect(page.locator('#drawer')).toHaveJSProperty('open', true);
      await expect(page.locator('#link')).toBeVisible();
    }
  });
});

/** A hamburger and the drawer it opens, wired through their documented events. */
async function mountDrawer(page: Page, attrs = ''): Promise<void> {
  await mount(page, `<void-hamburger id="burger" aria-label="Main navigation"></void-hamburger><button id="outside">Outside</button>
    <void-drawer id="drawer" side="left" ${attrs}><void-drawer-title>Navigation</void-drawer-title>
      <void-drawer-body><void-nav-links orientation="vertical"><a id="link" href="#1">Overview</a></void-nav-links></void-drawer-body></void-drawer>`);
  await page.evaluate(() => {
    const burger = document.getElementById('burger') as any;
    const drawer = document.getElementById('drawer') as any;
    burger.addEventListener('void-open', () => (drawer.open = true));
    drawer.addEventListener('void-close', () => (burger.open = false));
  });
}

test.describe('navigation drawer', () => {
  const surface = (page: Page) => page.locator('#drawer').locator('dialog');
  const open = async (page: Page) => {
    await page.locator('#burger').click();
    await expect(page.locator('#link')).toBeVisible();
    await expectAnimationsDone(surface(page));
  };

  test('navigation-drawer/fd03cdcc: aria-expanded of the menu button follows the drawer', async ({ page }) => {
    await mountDrawer(page);
    const burger = page.locator('#burger');
    await expect(burger).toHaveAttribute('aria-expanded', 'false');
    await open(page);
    await expect(burger).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(page.locator('#link')).toBeHidden();
    await expect(burger).toHaveAttribute('aria-expanded', 'false');
  });

  test('navigation-drawer/751890b3: the open drawer is a dialog named by its title', async ({ page }) => {
    await mountDrawer(page);
    await open(page);
    await expect(page.getByRole('dialog', { name: 'Navigation' })).toBeVisible();
  });

  test('navigation-drawer/e3f17bcc: the drawer is a native dialog opened as a modal', async ({ page }) => {
    await mountDrawer(page);
    await open(page);
    expect(await surface(page).evaluate((d) => ({ native: d instanceof HTMLDialogElement, modal: d.matches(':modal') }))).toEqual({ native: true, modal: true });
  });

  test('navigation-drawer/9a98e6fd: a dimmed backdrop covers the page behind the open drawer', async ({ page }) => {
    await mountDrawer(page);
    await open(page);
    const backdrop = () =>
      surface(page).evaluate((d) => {
        const s = getComputedStyle(d, '::backdrop');
        return { opacity: s.opacity, display: s.display, position: s.position, background: s.backgroundColor };
      });
    await expect.poll(async () => (await backdrop()).opacity).toBe('1');
    const b = await backdrop();
    expect(b.display).not.toBe('none');
    expect(b.position).toBe('fixed');
    expect(b.background).not.toBe('rgba(0, 0, 0, 0)');
  });

  test('navigation-drawer/76578c61: on a phone the drawer leaves part of the backdrop to press', async ({ page }) => {
    expectedFailure('untracked:drawer-covers-phone', 'the default drawer is 24rem wide, up to the whole width of the screen');
    await page.setViewportSize({ width: 360, height: 800 });
    await mountDrawer(page);
    await open(page);
    const width = await surface(page).evaluate((d) => d.getBoundingClientRect().width);
    // Room for a 24px target beside it.
    expect(width).toBeLessThanOrEqual(360 - 24);
  });

  test('navigation-drawer/a913963b: nothing outside the open drawer takes focus or a press, and it does again after', async ({ page }) => {
    await mountDrawer(page);
    await page.evaluate(() => {
      (window as any).pressed = 0;
      document.getElementById('outside')!.addEventListener('click', () => (window as any).pressed++);
    });
    const outside = page.locator('#outside');
    const box = (await outside.boundingBox())!;
    const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
    await open(page);
    await outside.evaluate((el) => el.focus());
    expect(await focusedId(page)).not.toBe('outside');
    expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, at)).not.toBe('outside');
    await page.keyboard.press('Escape');
    await expect(page.locator('#link')).toBeHidden();
    await outside.evaluate((el) => el.focus());
    expect(await focusedId(page)).toBe('outside');
    await outside.click();
    expect(await page.evaluate(() => (window as any).pressed)).toBe(1);
  });

  test('navigation-drawer/aa7ca7c2: focus goes back to the menu button when the drawer closes', async ({ page }) => {
    await mountDrawer(page);
    await page.locator('#burger').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#link')).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.getElementById('drawer')!.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator('#link')).toBeHidden();
    await expect(page.locator('#burger')).toBeFocused();
  });

  test('navigation-drawer/18c82175: the backdrop fades as the drawer is swiped away', async ({ page }) => {
    await mountDrawer(page);
    await open(page);
    // The gesture itself is driven by touch in specs/swipe-dismiss.spec.ts; this is what the theme draws of its progress.
    const opacity = (progress: number) =>
      page.locator('#drawer').evaluate((el: HTMLElement, p) => {
        el.setAttribute('data-void-swiping', '');
        el.style.setProperty('--_void-drawer-swipe-progress', String(p));
        return Number(getComputedStyle(el.shadowRoot!.querySelector('dialog')!, '::backdrop').opacity);
      }, progress);
    expect(await opacity(0)).toBeCloseTo(1);
    expect(await opacity(0.4)).toBeCloseTo(0.6);
    expect(await opacity(0.9)).toBeCloseTo(0.1);
  });
});

test.describe('toasts', () => {
  const toast = (page: Page, options: object) => page.evaluate((o) => void (window as any).VoidUI.toast(o), { duration: 0, ...options });

  test('persistent-toast-notifications/4ca11e23: a press on the page leaves the toast', async ({ page }) => {
    await mount(page, '<button id="b">Page</button>');
    await toast(page, { description: 'Saved' });
    await expect(page.locator('void-toast')).toBeVisible();
    await page.locator('#b').click();
    await page.mouse.click(300, 400);
    await page.keyboard.press('Escape');
    await settle(page);
    await expect(page.locator('void-toast')).toBeVisible();
  });

  test('persistent-toast-notifications/64a48bfd: toasts shown together do not cover one another', async ({ page }) => {
    await mount(page, '');
    for (const description of ['One', 'Two', 'Three']) await toast(page, { description });
    await expect(page.locator('void-toast')).toHaveCount(3);
    await settle(page);
    const boxes = await page.locator('void-toast').evaluateAll((all) => all.map((t) => t.getBoundingClientRect()).map((r) => [r.top, r.bottom]));
    for (let i = 1; i < boxes.length; i++) expect(boxes[i]![0]).toBeGreaterThanOrEqual(boxes[i - 1]![1]!);
  });

  test('persistent-toast-notifications/3fd980e9: every toast goes into one named region', async ({ page }) => {
    await mount(page, '');
    for (const description of ['One', 'Two']) await toast(page, { description });
    await expect(page.locator('void-toast-container')).toHaveCount(1);
    const region = page.getByRole('region', { name: 'Notifications' });
    await expect(region).toHaveAttribute('aria-label', 'Notifications');
    await expect(region.locator('void-toast')).toHaveCount(2);
  });

  test('persistent-toast-notifications/4d98bd33: a toast has a close button that works from the keyboard', async ({ page }) => {
    await mount(page, '<button id="b">Page</button>');
    await toast(page, { description: 'Saved' });
    await page.locator('#b').focus();
    await page.keyboard.press('Tab');
    const close = page.locator('void-toast').getByRole('button', { name: 'Dismiss' });
    await expect(close).toBeFocused();
    await expect(close).toHaveJSProperty('localName', 'button');
    await page.keyboard.press('Enter');
    await expect(page.locator('void-toast')).toHaveCount(0);
  });

  test('persistent-toast-notifications/44c1648f: closing a toast moves focus to the next one, then back to where the user was', async ({ page }) => {
    expectedFailure('untracked:toast-focus-return', 'after the last toast, focus goes to the last control of the page and not to the one the user came from');
    await mount(page, '<button id="save">Save</button><button id="other">Other</button><button id="last">Last</button>');
    await toast(page, { description: 'One' });
    await toast(page, { description: 'Two' });
    await page.locator('#save').focus();
    const close = page.locator('void-toast').getByRole('button', { name: 'Dismiss' });
    await close.first().click();
    await expect(page.locator('void-toast')).toHaveCount(1);
    await close.first().focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('void-toast')).toHaveCount(0);
    await expect(page.locator('#save')).toBeFocused({ timeout: 1000 });
  });
});

test.describe('progress', () => {
  test('progress/858fe9a6: a determinate bar exposes its value on its own scale', async ({ page }) => {
    await mount(page, '<void-progress id="p" value="3" max="8" aria-label="Files"></void-progress>');
    const bar = page.getByRole('progressbar', { name: 'Files' });
    await expect(bar).toHaveAttribute('aria-valuenow', '3');
    await expect(bar).toHaveAttribute('aria-valuemin', '0');
    await expect(bar).toHaveAttribute('aria-valuemax', '8');
    const drawn = () => page.locator('#p').evaluate((el) => el.querySelector('.void-progress-fill')!.getBoundingClientRect().width / el.getBoundingClientRect().width);
    await expect.poll(drawn).toBeCloseTo(3 / 8, 2);
  });

  test('progress/954b37f0: an indeterminate bar has no value', async ({ page }) => {
    await mount(page, '<void-progress id="p" value="3" max="8" indeterminate aria-label="Files"></void-progress>');
    await expect(page.locator('#p')).not.toHaveAttribute('aria-valuenow');
    await page.locator('#p').evaluate((el: any) => (el.indeterminate = false));
    await expect(page.locator('#p')).toHaveAttribute('aria-valuenow', '3');
    await page.locator('#p').evaluate((el: any) => (el.indeterminate = true));
    await expect(page.locator('#p')).not.toHaveAttribute('aria-valuenow');
  });

  test('progress/f85eeb66: aria-label and aria-labelledby name the bar', async ({ page }) => {
    await mount(page, '<span id="l">Upload</span><void-progress id="a" value="3" aria-labelledby="l"></void-progress><void-progress id="b" value="3" aria-label="Files"></void-progress>');
    await expect(page.locator('#a')).toHaveAccessibleName('Upload');
    await expect(page.locator('#b')).toHaveAccessibleName('Files');
  });
});

test.describe('skeleton', () => {
  const animation = (page: Page) => page.locator('#s').evaluate((el) => getComputedStyle(el).animationName);

  test('skeleton/fc482d10: a skeleton is still for a user who asked for less motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mount(page, '<void-skeleton id="s"></void-skeleton>');
    expect(await animation(page)).toBe('none');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect.poll(() => animation(page)).not.toBe('none');
  });

  test('skeleton/5fd3181f: a placeholder is hidden from assistive technology', async ({ page }) => {
    await mount(page, '<void-skeleton></void-skeleton><void-skeleton shape="circular"></void-skeleton><void-skeleton shape="rectangular"></void-skeleton>');
    for (const s of await page.locator('void-skeleton').all()) await expect(s).toHaveAttribute('aria-hidden', 'true');
  });

  test('skeleton/7987c39c: placeholders are visible in forced colours', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only in Playwright');
    expectedFailure('untracked:skeleton-forced-colors', 'the fill of a skeleton is replaced by the page colour');
    await page.emulateMedia({ forcedColors: 'active' });
    await mount(page, '<void-skeleton id="s"></void-skeleton>');
    const drawn = await page.locator('#s').evaluate((el) => {
      const s = getComputedStyle(el);
      const canvas = getComputedStyle(document.body).backgroundColor;
      return (s.backgroundColor !== canvas && s.backgroundColor !== 'rgba(0, 0, 0, 0)') || (s.borderTopStyle !== 'none' && parseFloat(s.borderTopWidth) > 0) || (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0);
    });
    expect(drawn).toBe(true);
  });
});

test.describe('spinner', () => {
  const ring = (page: Page) =>
    page.locator('#s').evaluate((el) => {
      const s = getComputedStyle(el, '::before');
      const box = el.getBoundingClientRect();
      return { arc: s.borderTopColor, track: s.borderLeftColor, width: parseFloat(s.borderTopWidth), animation: s.animationName, seconds: parseFloat(s.animationDuration), size: [box.width, box.height] };
    });

  test('spinner/660a34ab: a spinner says that something is loading, and what', async ({ page }) => {
    await mount(page, '<void-spinner></void-spinner><void-spinner label="Loading orders"></void-spinner>');
    await expect(page.getByRole('status', { name: 'Loading', exact: true })).toBeVisible();
    await expect(page.getByRole('status', { name: 'Loading orders' })).toBeVisible();
  });

  test('spinner/caf879fa: a spinner draws a ring', async ({ page }) => {
    await mount(page, '<void-spinner id="s"></void-spinner>');
    await expect(page.locator('#s')).toBeVisible();
    const r = await ring(page);
    expect(r.size).toEqual([24, 24]);
    expect(r.width).toBeGreaterThan(0);
    expect(r.arc).not.toBe('rgba(0, 0, 0, 0)');
  });

  test('spinner/e3b15073: with reduced motion the spinner turns much slower and does not stop', async ({ page }) => {
    await mount(page, '<void-spinner id="s"></void-spinner>');
    const normal = await ring(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(async () => (await ring(page)).seconds).toBeGreaterThanOrEqual(normal.seconds * 3);
    expect((await ring(page)).animation).toBe(normal.animation);
    expect(normal.animation).not.toBe('none');
  });

  test('spinner/b61ac403: with reduced motion the arc still stands out from the track', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mount(page, '<void-spinner id="s"></void-spinner>');
    const r = await ring(page);
    expect(r.width).toBeGreaterThan(0);
    expect(r.arc).not.toBe(r.track);
  });
});

test.describe('tabs', () => {
  const TABS = (attrs = '') => `<button id="before">Before</button>
    <void-tabs id="t" value="a" ${attrs}>
      <void-tabs-list aria-label="Sections"><void-tabs-trigger value="a">One</void-tabs-trigger><void-tabs-trigger value="b">Two</void-tabs-trigger><void-tabs-trigger value="c">Three</void-tabs-trigger></void-tabs-list>
      <void-tabs-content value="a">Panel one</void-tabs-content><void-tabs-content value="b">Panel two</void-tabs-content><void-tabs-content value="c">Panel three</void-tabs-content>
    </void-tabs><button id="after">After</button>`;
  const tab = (page: Page, name: string) => page.locator('#t').getByRole('tab', { name });

  /** Which tabs are selected and which panels show. */
  const state = (page: Page) =>
    page.evaluate(() => ({
      selected: [...document.querySelectorAll('#t [role=tab][aria-selected="true"]')].map((e) => e.getAttribute('value')),
      shown: [...document.querySelectorAll('#t [role=tabpanel]')].filter((e) => e.checkVisibility()).map((e) => e.getAttribute('value')),
      stops: [...document.querySelectorAll('#t [role=tabpanel][tabindex="0"]')].map((e) => e.getAttribute('value')),
    }));

  test('tabs/4901d485: a name on the list of tabs names the tablist', async ({ page }) => {
    await mount(page, TABS());
    await expect(page.getByRole('tablist', { name: 'Sections' })).toBeVisible();
  });

  test('tabs/6e70f690: the tablist holds nothing that takes focus but its tabs', async ({ page }) => {
    await mount(page, TABS());
    const others = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#t [role=tablist] *')].filter((e) => e.tabIndex >= 0 && e.getAttribute('role') !== 'tab').length);
    expect(others).toBe(0);
  });

  test('tabs/db0563eb: every panel, hidden ones too, is a tabpanel labelled by its tab', async ({ page }) => {
    await mount(page, TABS());
    const panels = await page.evaluate(() =>
      [...document.querySelectorAll('#t void-tabs-content')].map((p) => [p.getAttribute('role'), document.getElementById(p.getAttribute('aria-labelledby') ?? '')?.textContent]),
    );
    expect(panels).toEqual([['tabpanel', 'One'], ['tabpanel', 'Two'], ['tabpanel', 'Three']]);
  });

  test('tabs/5172988f: without JavaScript only the panel marked active shows', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(`${baseURL}/blank`);
    await page.setContent(`<!doctype html><link rel="stylesheet" href="${baseURL}/build/theme.css"><void-tabs value="b">
      <void-tabs-list><void-tabs-trigger value="a">One</void-tabs-trigger><void-tabs-trigger value="b" active>Two</void-tabs-trigger></void-tabs-list>
      <void-tabs-content id="a" value="a">Panel one</void-tabs-content><void-tabs-content id="b" value="b" active>Panel two</void-tabs-content></void-tabs>`);
    await expect(page.locator('#b')).toBeVisible();
    await expect(page.locator('#a')).toBeHidden();
    await context.close();
  });

  test('tabs/84e7ab06: a click selects the tab, and it alone is selected, shown and a stop', async ({ page }) => {
    await mount(page, TABS());
    expect(await state(page)).toEqual({ selected: ['a'], shown: ['a'], stops: ['a'] });
    await tab(page, 'Three').click();
    await expect.poll(() => state(page)).toEqual({ selected: ['c'], shown: ['c'], stops: ['c'] });
    await tab(page, 'Two').click();
    await expect.poll(() => state(page)).toEqual({ selected: ['b'], shown: ['b'], stops: ['b'] });
  });

  test('tabs/b80f2cf1: Tab enters the tablist on the selected tab, also after the arrows moved elsewhere', async ({ page }) => {
    await mount(page, TABS());
    await tab(page, 'Two').click();
    await page.locator('#before').focus();
    await page.keyboard.press('Tab');
    await expect(tab(page, 'Two')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(tab(page, 'Three')).toBeFocused();
    await page.locator('#before').focus();
    await page.keyboard.press('Tab');
    await expect(tab(page, 'Two')).toBeFocused();
  });

  test('tabs/acf13cf1: activation is the same for every tab: by Enter or Space, or on focus when automatic', async ({ page }) => {
    await mount(page, TABS());
    await tab(page, 'One').focus();
    for (const [key, name, value, was] of [['Enter', 'Two', 'b', 'a'], ['Space', 'Three', 'c', 'b']] as const) {
      await page.keyboard.press('ArrowRight');
      await expect(tab(page, name)).toBeFocused();
      expect((await state(page)).selected).toEqual([was]);
      await page.keyboard.press(key);
      await expect.poll(async () => (await state(page)).selected).toEqual([value]);
    }
    await mount(page, TABS('activation="auto"'));
    await tab(page, 'One').focus();
    for (const value of ['b', 'c', 'a']) {
      await page.keyboard.press('ArrowRight');
      await expect.poll(async () => (await state(page)).selected).toEqual([value]);
    }
  });

  test('tabs/8a22e58d: a row with too many tabs stays one row and scrolls to every tab', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    const names = Array.from({ length: 10 }, (_, i) => `Section ${i + 1}`);
    await mount(page, `<void-tabs id="t" value="0"><void-tabs-list aria-label="S">${names.map((n, i) => `<void-tabs-trigger value="${i}">${n}</void-tabs-trigger>`).join('')}</void-tabs-list></void-tabs>`);
    const row = await page.locator('#t void-tabs-list').evaluate((list: HTMLElement) => ({
      tops: new Set([...list.children].map((t) => (t as HTMLElement).offsetTop)).size,
      overflows: list.scrollWidth > list.clientWidth,
      page: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }));
    expect(row).toEqual({ tops: 1, overflows: true, page: false });
    // The keyboard and the pointer both reach the last one.
    await tab(page, 'Section 1').first().focus();
    await page.keyboard.press('End');
    await expect(tab(page, 'Section 10')).toBeFocused();
    await expect(tab(page, 'Section 10')).toBeInViewport({ ratio: 0.9 });
    await page.keyboard.press('Enter');
    await expect(tab(page, 'Section 10')).toHaveAttribute('aria-selected', 'true');
  });

  test('tabs/8e99c802: the selected tab has a line the others lack', async ({ page }) => {
    await mount(page, TABS());
    const lines = await page.evaluate(() =>
      [...document.querySelectorAll('#t void-tabs-trigger')].map((t) => {
        const s = getComputedStyle(t, '::before');
        return s.content !== 'none' && s.borderTopStyle === 'solid' && parseFloat(s.borderTopWidth) > 0;
      }),
    );
    expect(lines).toEqual([true, false, false]);
  });
});

test.describe('toolbar', () => {
  const TOOLBAR = `<void-toolbar id="tb" label="Formatting">
      <void-toggle-group aria-label="Style" multiple><void-toggle id="g" value="b" aria-label="Bold">B</void-toggle></void-toggle-group>
      <void-divider id="d" orientation="vertical"></void-divider>
      <void-toggle id="mark" aria-label="Marks">M</void-toggle>
      <void-tooltip id="tip"><void-tooltip-trigger><void-button id="undo" variant="ghost" aria-label="Undo"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"></svg></void-button></void-tooltip-trigger><void-tooltip-content id="hint">Take the last change back</void-tooltip-content></void-tooltip>
    </void-toolbar>`;

  test('toolbar/8ba406dd: the label of a toolbar is its aria-label', async ({ page }) => {
    await mount(page, TOOLBAR);
    await expect(page.locator('#tb')).toHaveAttribute('aria-label', 'Formatting');
    await expect(page.getByRole('toolbar', { name: 'Formatting' })).toBeVisible();
  });

  test('toolbar/9be06293: a toggle group in a toolbar is a named group, and a divider a separator', async ({ page }) => {
    await mount(page, TOOLBAR);
    const bar = page.getByRole('toolbar');
    await expect(bar.getByRole('group', { name: 'Style' }).getByRole('button', { name: 'Bold' })).toBeVisible();
    await expect(page.locator('#d')).toHaveRole('separator');
    await expect(page.locator('#d')).toHaveAttribute('aria-orientation', 'vertical');
  });

  test('toolbar/9d071541: a toggle flips aria-pressed, and a plain button has none', async ({ page }) => {
    await mount(page, TOOLBAR);
    const mark = page.locator('#mark');
    await expect(mark).toHaveAttribute('aria-pressed', 'false');
    await mark.click();
    await expect(mark).toHaveAttribute('aria-pressed', 'true');
    await mark.click();
    await expect(mark).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#undo').click();
    await expect(page.locator('#undo')).not.toHaveAttribute('aria-pressed');
  });

  test('toolbar/e2fe904b: the tooltip of a control in a row opens above or below it', async ({ page }) => {
    await mount(page, `<div style="padding-block: 5rem">${TOOLBAR}</div>`);
    await page.locator('#undo').hover();
    await expect(page.locator('#hint')).toBeVisible();
    await expectAnimationsDone(page.locator('#hint'));
    const [hint, button] = [(await page.locator('#hint').boundingBox())!, (await page.locator('#undo').boundingBox())!];
    expect(hint.y + hint.height <= button.y + 1 || hint.y >= button.y + button.height - 1).toBe(true);
  });
});

test.describe('tooltip', () => {
  const TIP = (name: string, text: string) => `<div style="padding: 5rem"><void-tooltip id="tip" delay="0"><void-tooltip-trigger><button id="b" type="button" aria-label="${name}">B</button></void-tooltip-trigger><void-tooltip-content id="c">${text}</void-tooltip-content></void-tooltip></div>`;

  test('tooltip/e4b8d6cc: every tooltip gets an id of its own', async ({ page }) => {
    const one = '<void-tooltip><void-tooltip-trigger><button>B</button></void-tooltip-trigger><void-tooltip-content>Text</void-tooltip-content></void-tooltip>';
    await mount(page, one + one + one);
    const ids = await page.locator('void-tooltip-content').evaluateAll((all) => all.map((e) => e.id));
    expect(ids.every(Boolean)).toBe(true);
    expect(new Set(ids).size).toBe(3);
  });

  test('tooltip/94aaa167: the text of a tooltip is content in the document, and the trigger holds no copy', async ({ page }) => {
    await mount(page, TIP('Bold', 'Makes the text heavier'));
    await page.locator('#b').hover();
    await expect(page.locator('#c')).toBeVisible();
    await expect(page.locator('#c')).toHaveText('Makes the text heavier');
    const copies = await page.evaluate(() => [...document.querySelectorAll('#tip, #b')].flatMap((e) => [...e.attributes]).filter((a) => a.name === 'title' || a.value.includes('heavier')).map((a) => a.name));
    expect(copies).toEqual([]);
  });

  test('tooltip/106de6db: the pointer can move onto the tooltip without closing it', async ({ page }) => {
    expectedFailure('untracked:tooltip-not-hoverable', 'the content takes no pointer events and closes as the pointer leaves the trigger');
    await mount(page, TIP('Bold', 'Makes the text heavier'));
    await page.locator('#b').hover();
    await expect(page.locator('#c')).toBeVisible();
    await expectAnimationsDone(page.locator('#c'));
    const box = (await page.locator('#c').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
    await settle(page);
    await expect(page.locator('#tip')).toHaveAttribute('open', '', { timeout: 1000 });
    await page.keyboard.press('Escape');
    await expect(page.locator('#c')).toBeHidden();
  });

  test('tooltip/3ea4113b: a tooltip that repeats the name of its trigger does not describe it too', async ({ page }) => {
    expectedFailure('untracked:tooltip-repeats-name', 'the trigger is always described by the content, so its name is read twice');
    await mount(page, TIP('Bold', 'Bold'));
    await expect(page.locator('#b')).toHaveAccessibleName('Bold');
    await expect(page.locator('#b')).toHaveAccessibleDescription('', { timeout: 1000 });
  });
});
