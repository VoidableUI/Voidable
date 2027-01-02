// SPDX-License-Identifier: MIT
//
// The sidebar layout of the gem's install generator on a phone: the sidebar is a bar with a menu button, and the
// button opens the links in a drawer. The tests put ten links into the one partial an application adds its links to.
import { test, expect, settle, type Page } from '../shared';
import type { Locator } from '@playwright/test';
import { coarse, hitTarget } from '../../helpers/pointers';
import { open, signUp, toggleLayout } from './account';

const PHONE = { width: 390, height: 844 };
const LINKS = ['Categories', 'Samples', 'Orders', 'Customers', 'Invoices', 'Products', 'Suppliers', 'Reports', 'Team members', 'Integrations'];
const PATHS: Record<string, string> = { Categories: '/categories', Samples: '/samples' };

/** What the server sends, with ten links in place of the demo's one, wherever the page renders the partial. */
async function tenLinks(page: Page) {
  await page.route(/\/(categories|samples)(\?.*)?$/, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const here = new URL(route.request().url()).pathname;
    const items = LINKS.map((name) => {
      const path = PATHS[name] ?? `/samples?${name}`;
      return `<div class="sidebar-nav-item${path === here ? ' active' : ''}"><a href="${path}">${name}</a></div>`;
    }).join('');
    const body = (await response.text()).replace(/<div class="sidebar-nav-item">[^]*?<\/div>/g, items);
    await route.fulfill({ response, body });
  });
}

const button = (page: Page) => page.locator('.app-menu-btn');
const menu = (page: Page) => page.getByRole('dialog', { name: 'Menu' });
/** What the drawer holds. The dialog is in its shadow root, so a query inside the dialog finds only the close button. */
const inMenu = (page: Page) => page.locator('#app-menu');
const openMenu = async (page: Page) => {
  await button(page).click();
  await expect(menu(page)).toBeVisible();
  await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
};
/** Closed, and nothing of it left behind: the page scrolls and the button says so. */
const expectClosed = async (page: Page) => {
  await expect(inMenu(page)).not.toHaveAttribute('open');
  await expect(menu(page)).toBeHidden();
  await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY), 'the page is not locked').not.toBe('hidden');
};
const noSidewaysScroll = (page: Page) =>
  page.evaluate(() => {
    const body = document.querySelector('#app-menu void-drawer-body')!;
    return [document.documentElement.scrollWidth - innerWidth, body.scrollWidth - body.clientWidth].map((n) => Math.max(0, n));
  });

// Somebody new, who chose the sidebar: the layout is saved with the signed-in person. Runs for the `coarse` tests too.
test.beforeEach(async ({ page }) => {
  await signUp(page);
  await open(page, '/categories');
  await toggleLayout(page);
  await page.setViewportSize(PHONE);
  await tenLinks(page);
});
// Turbo fetches a link the pointer is on; such a request may still run when the test is over.
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

test('the page starts below the bar, and only one list of links is exposed at a time', async ({ page }) => {
  await open(page, '/categories');
  const bar = (await page.locator('.app-shell > void-sidebar').boundingBox())!;
  const main = (await page.locator('.app-main').boundingBox())!;
  expect(bar.height).toBeLessThanOrEqual(64);
  expect(main.y).toBeCloseTo(bar.y + bar.height, 0);
  await expect(page.getByRole('link', { name: 'Orders' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'View Settings' })).toBeVisible();

  await openMenu(page);
  await expect(page.getByRole('link', { name: 'Orders' })).toHaveCount(1);
  await expect(inMenu(page).getByRole('heading', { name: 'Menu' })).toBeVisible();

  const ids = await page.evaluate(() => [...document.querySelectorAll('[id]')].map((e) => e.id));
  expect(ids.filter((id, i) => ids.indexOf(id) !== i), 'ids that appear twice').toEqual([]);
});

test('Escape and the close button close it, and focus returns to the menu button', async ({ page }) => {
  await open(page, '/categories');
  await expect(button(page)).toHaveAccessibleName('Menu');
  await button(page).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'View Settings' }), 'the order of Tab is the order on the screen').toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expectClosed(page);
  await expect(button(page)).toBeFocused();

  await openMenu(page);
  await menu(page).getByRole('button', { name: 'Close' }).click();
  await expectClosed(page);
  await expect(button(page)).toBeFocused();
});

test('the current page is marked, following a link closes it, and going back shows it closed', async ({ page }) => {
  await open(page, '/categories');
  await page.evaluate(() => ((window as any).samePage = true));
  await openMenu(page);
  await expect(inMenu(page).locator('.sidebar-nav-item.active')).toHaveText('Categories');
  await inMenu(page).getByRole('link', { name: 'Samples' }).click();
  await page.waitForURL('**/samples');
  await expectClosed(page);
  await expect(inMenu(page).locator('.sidebar-nav-item.active')).toHaveText('Samples');

  await page.goBack();
  await page.waitForURL('**/categories');
  await expect(inMenu(page).locator('.sidebar-nav-item.active')).toHaveText('Categories');
  await expectClosed(page);

  // Back and forward with the menu open: the page Turbo keeps in its cache has it closed.
  await openMenu(page);
  await page.goForward();
  await page.waitForURL('**/samples');
  await expectClosed(page);
  await page.goBack();
  await page.waitForURL('**/categories');
  await expectClosed(page);
  await openMenu(page);
  expect(await page.evaluate(() => (window as any).samePage), 'Turbo made every visit').toBe(true);
});

test('a click that opens a new tab leaves it open', async ({ page }) => {
  await open(page, '/categories');
  await openMenu(page);
  const [tab] = await Promise.all([
    page.context().waitForEvent('page'),
    inMenu(page).getByRole('link', { name: 'Samples' }).click({ modifiers: ['ControlOrMeta'] }),
  ]);
  await tab.waitForLoadState();
  await tab.close();
  await expect(menu(page)).toBeVisible();
});

test('a page refresh that morphs leaves it open, and the button still says so', async ({ page }) => {
  await open(page, '/categories');
  await openMenu(page);
  const method = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        document.head.insertAdjacentHTML('beforeend', '<meta name="turbo-refresh-method" content="morph">');
        document.addEventListener('turbo:render', (e) => resolve((e as CustomEvent).detail.renderMethod), { once: true });
        (window as any).Turbo.visit(location.href, { action: 'replace' });
      }),
  );
  expect(method).toBe('morph');
  await settle(page);
  await expect(menu(page)).toBeVisible();
  await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
});

test('it closes when the window becomes wide, which shows the sidebar as it was', async ({ page }) => {
  await open(page, '/categories');
  await openMenu(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(inMenu(page)).not.toHaveAttribute('open');
  await expect(menu(page)).toBeHidden();
  await expect(button(page)).toBeHidden();
  await expect(page.getByRole('link', { name: 'Orders' })).toHaveCount(1);
  await expect(page.locator('.app-shell').getByRole('link', { name: 'Sign out' })).toBeVisible();
  expect((await page.locator('.app-main').boundingBox())!.x).toBe(220);
});

// The demo gives somebody signed out the topbar. What the drawer holds for them is in the gem's generated_files_test.rb.
test("the sidebar's footer is in it: the address and Sign out, which works from there", async ({ page }) => {
  await open(page, '/categories');
  const address = page.locator('.app-shell .sidebar-user-email');
  const email = (await address.textContent())!;
  expect(email).toMatch(/^[-0-9a-f]{36}@example\.com$/);
  await expect(address).toBeHidden();
  await openMenu(page);
  await expect(inMenu(page).getByText(email)).toBeVisible();
  expect(await noSidewaysScroll(page)).toEqual([0, 0]);
  await inMenu(page).getByRole('link', { name: 'Sign out' }).click();
  // The demo goes to its start page, which has no layout.
  await page.waitForURL((url) => url.pathname === '/');
  await open(page, '/categories');
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
});

test('the theme switch in the bar saves the choice', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await open(page, '/categories');
  await page.getByRole('button', { name: 'View Settings' }).click();
  const saved = page.waitForResponse((r) => r.request().method() === 'PATCH' && new URL(r.url()).pathname === '/theme');
  await page.locator('#theme-toggle').click();
  expect((await saved).status()).toBe(204);
  await open(page, '/categories');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

for (const text of [100, 200]) {
  test(`nothing overlaps or scrolls sideways, text at ${text}%`, async ({ page }) => {
    await open(page, '/categories');
    await page.evaluate((text) => (document.documentElement.style.fontSize = `${text}%`), text);
    await settle(page);
    const boxes = [];
    for (const part of ['.app-menu-btn', '.sidebar-brand-name', '.sidebar-footer .settings-btn']) {
      boxes.push({ part, ...(await page.locator(`.app-shell ${part}`).boundingBox())! });
    }
    for (const [i, box] of boxes.entries()) {
      expect(box.x, `${box.part} is on the screen, after the one before it`).toBeGreaterThanOrEqual(i ? boxes[i - 1].x + boxes[i - 1].width : 0);
      expect(box.x + box.width, `${box.part} ends on the screen`).toBeLessThanOrEqual(PHONE.width);
    }
    const name = await page.locator('.sidebar-brand-name').evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return { cut: el.scrollWidth - el.clientWidth, lines: range.getClientRects().length };
    });
    expect(name, "the application's name is whole, in one line").toEqual({ cut: 0, lines: 1 });
    await openMenu(page);
    expect(await noSidewaysScroll(page)).toEqual([0, 0]);
    const last = inMenu(page).getByRole('link', { name: 'Sign out' });
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
  });
}

/** How far a tap around the middle of a control still lands on it, in pixels, and whether the middle of each of its edges does. */
const tapArea = (control: Locator) =>
  control.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
    const root = el.getRootNode() as Document | ShadowRoot;
    const lands = (px: number, py: number) => el.contains(root.elementFromPoint(px, py));
    const reach = (dx: number, dy: number) => {
      let n = 0;
      while (n < 400 && lands(x + dx * (n + 0.5), y + dy * (n + 0.5))) n += 0.5;
      return n;
    };
    const [left, right, up, down] = [reach(-1, 0), reach(1, 0), reach(0, -1), reach(0, 1)];
    return {
      width: left + right,
      height: up + down,
      bottom: y + down,
      ownBox: lands(r.left + 1, y) && lands(r.right - 1, y) && lands(x, r.top + 1) && lands(x, r.bottom - 1),
    };
  });

for (const text of [100, 200]) {
  coarse(`with a finger the buttons have an area of 44px and take no taps from each other, text at ${text}%`, async ({ page }, info) => {
    await open(page, '/categories');
    await page.evaluate((text) => (document.documentElement.style.fontSize = `${text}%`), text);
    await settle(page);
    expect(await hitTarget(page)).toBeGreaterThanOrEqual(44);

    const sizes: Record<string, string> = {};
    const check = async (name: string, control: Locator) => {
      const area = await tapArea(control);
      sizes[name] = `${area.width} x ${area.height}`;
      expect(area.width, `${name}: width`).toBeGreaterThanOrEqual(44);
      expect(area.height, `${name}: height`).toBeGreaterThanOrEqual(44);
      expect(area.ownBox, `${name}: no neighbour lies over it`).toBe(true);
      return area;
    };
    const bar = (await page.locator('.app-shell > void-sidebar').boundingBox())!;
    for (const [name, control] of [['menu', button(page)], ['settings', page.getByRole('button', { name: 'View Settings' })]] as const) {
      expect((await check(name, control)).bottom, `${name}: ends in the bar, above the page`).toBeLessThanOrEqual(bar.y + bar.height);
    }
    expect((await tapArea(page.locator('.app-content-header-search input'))).ownBox, 'the search field keeps its taps').toBe(true);

    await button(page).tap();
    await expect(menu(page)).toBeVisible();
    await page.waitForFunction(() => !document.querySelector('#app-menu')!.shadowRoot!.querySelector('dialog')!.getAnimations().length);
    await check('close', menu(page).getByRole('button', { name: 'Close' }));
    await check('first link', inMenu(page).getByRole('link', { name: 'Categories' }));
    info.annotations.push({ type: 'tap areas', description: JSON.stringify(sizes) });
  });
}
