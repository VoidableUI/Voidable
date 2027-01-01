// SPDX-License-Identifier: MIT
//
// The rail: a collapsed sidebar shows its links, brand, buttons and menu triggers as icons. The names stay in the
// document (and in the accessible name) and appear beside the icon on hover and on keyboard focus.
import { test, expect, expectAnimationsDone, load, settle, styledBeforeScript, type Page } from '../helpers/test';
import { addAxe } from '../helpers/axe';
import { coarse } from '../helpers/pointers';

const icon = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="8" cy="8" r="6"/></svg>';

const sidebar = (attrs = 'collapsed') => `
  <void-sidebar id="nav" ${attrs}>
    <void-brand><a href="#home">${icon}Meridian</a></void-brand>
    <void-dropdown-menu>
      <void-dropdown-menu-trigger><void-button id="switcher">${icon}<span>Northwind</span></void-button></void-dropdown-menu-trigger>
      <void-dropdown-menu-content><void-dropdown-menu-item>Contoso</void-dropdown-menu-item></void-dropdown-menu-content>
    </void-dropdown-menu>
    <void-nav-links>
      <span data-void-type="label">Network</span>
      <a id="overview" href="#overview" aria-current="page">${icon}<span>Overview</span></a>
      <a id="inbox" href="#inbox">${icon}<span>Inbox</span><void-spacer></void-spacer><span id="count">12</span></a>
      <a id="bare" href="#bare">${icon}Ground stations</a>
      <span id="group" data-void-type="label">Account</span>
      <a id="plain" href="#plain">Reports</a>
      <a id="wrapped" href="#wrapped"><span>Members</span><void-spacer></void-spacer><span>3</span></a>
    </void-nav-links>
    <void-spacer></void-spacer>
    <void-button id="toggle">${icon}<span>Toggle sidebar</span></void-button>
  </void-sidebar>`;

const shell = (attrs?: string, order = 'first') => {
  const main = '<main><button id="outside">Outside</button></main>';
  return `<void-shell nav="side">${order === 'first' ? sidebar(attrs) + main : main + sidebar(attrs)}</void-shell>`;
};

/** Every item of the rail: its accessible name. */
const LINKS = { overview: 'Overview', inbox: 'Inbox 12', bare: 'Ground stations', plain: 'Reports', wrapped: 'Members 3' };

async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate((h) => {
    document.getElementById('case')?.remove();
    const d = document.createElement('div');
    d.id = 'case';
    d.innerHTML = h;
    document.body.replaceChildren(d);
    document.body.style.margin = '0';
  }, html);
  await settle(page);
}

const setCollapsed = async (page: Page, on: boolean) => {
  await page.locator('#nav').evaluate((el: any, force) => el.toggle(force), on);
  await settle(page);
  await expect.poll(() => page.locator('#nav').evaluate((el) => el.getAnimations().length)).toBe(0);
};

/** What of the text of `selector` can be seen: the characters whose box meets the box of the item that clips it. */
const seen = (page: Page, selector: string) =>
  page.locator(selector).evaluate((item) => {
    const box = item.getBoundingClientRect();
    let out = '';
    const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode as Text;
      if (getComputedStyle(text.parentElement!).color === 'rgba(0, 0, 0, 0)') continue;
      for (let i = 0; i < text.data.length; i++) {
        if (!text.data[i]!.trim()) continue;
        const range = document.createRange();
        range.setStart(text, i);
        range.setEnd(text, i + 1);
        const r = range.getBoundingClientRect();
        // The middle of the letter: a box may reach over the line it is on.
        const x = r.left + Math.min(r.width, 8) / 2;
        const y = (r.top + r.bottom) / 2;
        if (r.width && x > box.left && x < box.right && y > box.top && y < box.bottom) out += text.data[i];
      }
    }
    return out;
  });

const name = (page: Page) => page.locator('.void-sidebar-name');
const boxOf = (page: Page, selector: string) => page.locator(selector).evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await load(page, '/blank');
});

for (const [where, html] of [['in a shell', shell()], ['outside a shell', `<div style="display: flex; height: 700px">${sidebar()}</div>`]] as const) {
  test(`${where}: 64px wide, square items with a 20px icon in the middle and no words`, async ({ page }) => {
    await mount(page, html);
    expect((await boxOf(page, '#nav')).width).toBe(64);
    for (const id of ['overview', 'inbox', 'bare', 'switcher', 'toggle']) {
      const m = await page.locator(`#${id}`).evaluate((el) => {
        const r = el.getBoundingClientRect();
        const s = el.querySelector('svg')!.getBoundingClientRect();
        const nav = el.closest('void-sidebar')!;
        const n = nav.getBoundingClientRect();
        return {
          w: r.width, h: r.height, icon: s.width,
          x: s.left + s.width / 2 - (r.left + r.width / 2), y: s.top + s.height / 2 - (r.top + r.height / 2),
          rail: r.left + r.width / 2 - (n.left + nav.clientWidth / 2),
        };
      });
      expect([m.w, m.h, m.icon], id).toEqual([44, 44, 20]);
      for (const off of [m.x, m.y, m.rail]) expect(Math.abs(off), `${id} ${JSON.stringify(m)}`).toBeLessThanOrEqual(0.51);
      expect(await seen(page, `#${id}`), id).toBe('');
    }
    expect(await seen(page, 'void-brand')).toBe('');
    // Without an icon: the first letter, in the middle.
    expect([await seen(page, '#plain'), await seen(page, '#wrapped')]).toEqual(['R', 'M']);
  });

  test(`${where}: nothing scrolls sideways, in either state`, async ({ page }) => {
    await mount(page, html);
    for (const on of [true, false]) {
      await setCollapsed(page, on);
      const m = await page.evaluate(() => {
        const nav = document.getElementById('nav')!;
        nav.scrollLeft = 50;
        const links = nav.querySelector('void-nav-links')!;
        return { nav: nav.scrollLeft, links: links.scrollWidth - links.clientWidth, page: document.documentElement.scrollWidth - innerWidth };
      });
      expect(m).toEqual({ nav: 0, links: 0, page: 0 });
    }
  });
}

test('a rail that scrolls beside a classic scrollbar keeps its items whole', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 260 });
  await mount(page, shell());
  const m = await page.locator('#nav').evaluate((nav) => {
    const a = nav.querySelector('a[id]')!.getBoundingClientRect();
    return { scrolls: nav.scrollHeight > nav.clientHeight, w: a.width, h: a.height, inside: a.right <= nav.getBoundingClientRect().left + nav.clientWidth };
  });
  expect(m).toEqual({ scrolls: true, w: 44, h: 44, inside: true });
});

test('expanded again, the names are back and focus is on the same link', async ({ page }) => {
  await mount(page, shell(''));
  const before = await seen(page, '#inbox');
  expect(before).toBe('Inbox12');
  await page.locator('#inbox').focus();
  await setCollapsed(page, true);
  expect(await seen(page, '#inbox')).toBe('');
  await expect(page.locator('#inbox')).toBeFocused();
  await setCollapsed(page, false);
  expect(await seen(page, '#inbox')).toBe(before);
  await expect(page.locator('#inbox')).toBeFocused();
  expect(await seen(page, '#plain')).toBe('Reports');
});

test('the accessible names are the same in both states, counts and group labels included', async ({ page, browserName }) => {
  // Written by a framework: no white space between the elements.
  await mount(page, shell('').replace(/>\s+</g, '><'));
  const tree = async () => {
    for (const [id, text] of Object.entries(LINKS)) await expect(page.locator(`#${id}`)).toHaveAccessibleName(text);
    await expect(page.locator('#switcher')).toHaveAccessibleName('Northwind');
    await expect(page.locator('void-brand a')).toHaveAccessibleName('Meridian');
    return page.locator('#nav').ariaSnapshot();
  };
  const expanded = await tree();
  await setCollapsed(page, true);
  expect(await tree()).toBe(expanded);
  // The name beside the icon adds nothing to it.
  await page.keyboard.press('Shift');
  await page.locator('#inbox').focus();
  await expect(name(page)).toBeVisible();
  expect((await page.locator('#nav').ariaSnapshot()).replace(' [active]', '')).toBe(expanded);
  await expect(page.locator('#inbox')).toHaveAccessibleDescription('');

  if (browserName !== 'chromium') return;
  // What the browser itself hands to a screen reader, which knows of size, clipping and ::first-letter.
  const cdp = await page.context().newCDPSession(page);
  const { nodes } = (await cdp.send('Accessibility.getFullAXTree')) as { nodes: any[] };
  const links = nodes.filter((n) => n.role?.value === 'link' && !n.ignored).map((n) => n.name.value.replace(/\s+/g, ' ').trim());
  expect(links.sort()).toEqual(['Meridian', ...Object.values(LINKS)].sort());
});

test('the count is a dot at the icon, and an empty one is none', async ({ page }) => {
  await mount(page, shell());
  const m = await page.evaluate(() => {
    const dot = document.getElementById('count')!;
    const d = dot.getBoundingClientRect();
    const s = document.querySelector('#inbox svg')!.getBoundingClientRect();
    return { w: d.width, h: d.height, fill: getComputedStyle(dot).backgroundColor, meets: d.left < s.right + 4 && d.right > s.right - 4 && d.top < s.top + 4 && d.bottom > s.top - 6 };
  });
  expect(m).toMatchObject({ w: 8, h: 8, meets: true });
  expect(m.fill).not.toBe('rgba(0, 0, 0, 0)');
  await page.evaluate(() => { document.getElementById('count')!.textContent = ''; });
  expect((await boxOf(page, '#count')).width).toBe(0);
});

test('a count of 0 is no dot, until it is another number; its name and the expanded sidebar keep the 0', async ({ page }) => {
  await mount(page, shell().replace('id="count">12', 'id="count"> 0 '));
  // What is painted: the corner of the icon with the count there and without it.
  const dot = async () => {
    const { x, y, width, height } = await boxOf(page, '#inbox');
    const clip = { x, y, width, height };
    const shown = await page.screenshot({ clip });
    await page.locator('#count').evaluate((el) => { el.style.opacity = '0'; });
    const without = await page.screenshot({ clip });
    await page.locator('#count').evaluate((el) => { el.style.opacity = ''; });
    return !shown.equals(without);
  };
  const write = (text: string) => page.locator('#count').evaluate((el, t) => { el.textContent = t; }, text);
  expect(await dot()).toBe(false);
  await expect(page.locator('#inbox')).toHaveAccessibleName('Inbox 0');
  await write('1');
  expect(await dot()).toBe(true);
  await write('0');
  expect(await dot()).toBe(false);

  await page.keyboard.press('Shift');
  await page.locator('#inbox').focus();
  await expect(name(page)).toHaveText('Inbox 0');

  await setCollapsed(page, false);
  expect(await seen(page, '#inbox')).toBe('Inbox0');
  await expect(page.locator('#inbox')).toHaveAccessibleName('Inbox 0');
  expect(await dot()).toBe(true);
});

test('a group label is a line, the first one nothing', async ({ page }) => {
  await mount(page, shell());
  expect(await seen(page, '#group')).toBe('');
  const m = await page.evaluate(() => {
    const [first, second] = [...document.querySelectorAll<HTMLElement>('[data-void-type="label"]')];
    return { first: getComputedStyle(first!).clipPath, line: getComputedStyle(second!).borderBlockStartWidth };
  });
  expect(m).toEqual({ first: 'inset(50%)', line: '1px' });
});

test.describe('the name', () => {
  test('on keyboard focus it is there at once, follows Tab, and goes with Escape and with the focus', async ({ page, browserName }) => {
    await mount(page, shell());
    await page.keyboard.press('Shift');
    await page.locator('#overview').focus();
    await expect(name(page)).toHaveText('Overview');
    // Safari's Tab passes links by; Option+Tab does not.
    const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    await page.keyboard.press(tab);
    await expect(page.locator('#inbox')).toBeFocused();
    await expect(name(page)).toHaveText('Inbox 12');
    await expect(name(page)).toHaveCount(1);
    const at = async () => {
      const [n, i] = [await boxOf(page, '.void-sidebar-name'), await boxOf(page, '#inbox')];
      return Math.abs((n.top + n.bottom) / 2 - (i.top + i.bottom) / 2) <= 1 && n.left >= i.right;
    };
    await expect.poll(at).toBe(true);
    await page.keyboard.press('Escape');
    await expect(name(page)).toHaveCount(0);
    await expect(page.locator('#inbox')).toBeFocused();
    await page.keyboard.press(tab);
    await expect(name(page)).toHaveText('Ground stations');
    await page.locator('#outside').focus();
    await expect(name(page)).toHaveCount(0);
  });

  test('on hover it appears past the edge of the sidebar, can be pointed at, and goes with the pointer', async ({ page }) => {
    await mount(page, shell());
    await page.locator('#inbox').hover();
    await expect(name(page)).toHaveText('Inbox 12');
    const [n, nav] = [await boxOf(page, '.void-sidebar-name'), await boxOf(page, '#nav')];
    expect(Math.abs(n.left - nav.right - 8), JSON.stringify([n, nav])).toBeLessThanOrEqual(0.51);
    // On top, not cut off by the sidebar.
    expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.className, [n.right - 3, n.top + n.height / 2])).toBe('void-sidebar-name');
    await page.mouse.move(n.right - 3, n.top + n.height / 2);
    await page.evaluate(() => new Promise((r) => setTimeout(r, 300)));
    await expect(name(page)).toBeVisible();
    await page.locator('#overview').hover();
    await expect(name(page)).toHaveText('Overview');
    await page.keyboard.press('Escape');
    await expect(name(page)).toHaveCount(0);
    await page.locator('#toggle').hover();
    await expect(name(page)).toHaveText('Toggle sidebar');
    await page.locator('#outside').hover();
    await expect(name(page)).toHaveCount(0);
  });

  test('the pointer gives a link a fill, and leaves the current one as it is', async ({ page }) => {
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important }' });
    await mount(page, shell());
    const fill = (id: string) => page.locator(id).evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await fill('#inbox')).toBe('rgba(0, 0, 0, 0)');
    const current = await fill('#overview');
    await page.locator('#inbox').hover();
    expect(await fill('#inbox')).not.toBe('rgba(0, 0, 0, 0)');
    await page.locator('#overview').hover();
    expect(await fill('#overview')).toBe(current);
    expect(await fill('#inbox')).toBe('rgba(0, 0, 0, 0)');
  });

  for (const [title, html, dir, left] of [
    ['right-to-left', shell(), 'rtl', true],
    ['side="end"', shell('collapsed side="end"', 'last'), 'ltr', true],
    ['side="end", right-to-left', shell('collapsed side="end"', 'last'), 'rtl', false],
  ] as const) {
    test(`${title}: it is on the side of the page`, async ({ page }) => {
      await page.evaluate((d) => { document.documentElement.dir = d; }, dir);
      await mount(page, html);
      await page.locator('#inbox').hover();
      await expect(name(page)).toBeVisible();
      const [n, i, nav] = [await boxOf(page, '.void-sidebar-name'), await boxOf(page, '#inbox'), await boxOf(page, '#nav')];
      expect(left ? n.right <= i.left : n.left >= i.right, JSON.stringify({ n, i })).toBe(true);
      expect(Math.abs((left ? nav.left - n.right : n.left - nav.right) - 8), JSON.stringify({ n, nav })).toBeLessThanOrEqual(0.51);
      expect([i.width, i.height, await seen(page, '#inbox'), await seen(page, '#bare')]).toEqual([44, 44, '', '']);
    });
  }

  test('a menu opens without it, by mouse and by key, and the name does not come over the open menu', async ({ page, browserName }) => {
    await mount(page, shell());
    const menu = page.locator('void-dropdown-menu-content');
    await page.locator('#switcher').hover();
    await expect(name(page)).toHaveText('Northwind');
    await page.locator('#switcher').click();
    await expect(menu).toBeVisible();
    await expect(name(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await page.mouse.move(600, 400);
    await page.locator('void-brand a').focus();
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
    await expect(name(page)).toHaveText('Northwind');
    await page.keyboard.press('Enter');
    await expect(menu).toBeVisible();
    await expect(name(page)).toHaveCount(0);
  });

  test('none while expanded, and it goes when the sidebar expands', async ({ page }) => {
    await mount(page, shell(''));
    await page.keyboard.press('Shift');
    await page.locator('#inbox').focus();
    await settle(page);
    await expect(name(page)).toHaveCount(0);
    await setCollapsed(page, true);
    await page.locator('#overview').focus();
    await expect(name(page)).toBeVisible();
    await setCollapsed(page, false);
    await expect(name(page)).toHaveCount(0);
  });

  test('no void-open or void-close, and toggle() still reports its own events', async ({ page }) => {
    await mount(page, shell());
    await page.evaluate(() => {
      (window as any).__seen = [];
      for (const t of ['void-open', 'void-close', 'void-collapse', 'void-expand']) document.addEventListener(t, (e) => (window as any).__seen.push(e.type), true);
    });
    await page.locator('#overview').hover();
    await expect(name(page)).toBeVisible();
    await setCollapsed(page, false);
    await setCollapsed(page, true);
    expect(await page.evaluate(() => (window as any).__seen)).toEqual(['void-expand', 'void-collapse']);
  });
});

test('in the narrow layout a collapsed sidebar is the same bar as an expanded one', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const layout = () => page.evaluate(() => [...document.querySelectorAll('#nav, #nav :is(a, span, void-button, void-brand)')].map((el) => {
    const r = el.getBoundingClientRect();
    return `${el.localName}#${el.id} ${r.x} ${r.y} ${r.width} ${r.height}`;
  }));
  await mount(page, shell(''));
  const expanded = await layout();
  await mount(page, shell());
  expect(await layout()).toEqual(expanded);
  await page.keyboard.press('Shift');
  await page.locator('#inbox').focus();
  await settle(page);
  await expect(name(page)).toHaveCount(0);
});

test('it is a rail before the script runs, with everything where it stays', async ({ page }) => {
  const boxes = () => page.evaluate(() => [...document.querySelectorAll('#nav :is(a, svg, void-button)')].map((el) => {
    const r = el.getBoundingClientRect();
    return [el.id, r.x, r.y, r.width, r.height].join(' ');
  }));
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route('**/build/ui.js', async (route) => { await held; await route.continue(); });
  await page.route('**/blank', async (route) => {
    const response = await route.fetch();
    const body = `<style>body { margin: 0; }</style>${shell()}<p id="after"></p>`;
    await route.fulfill({ response, body: (await response.text()).replace(/<body[^>]*>/, (tag) => tag + body) });
  });
  await page.goto('/blank', { waitUntil: 'commit' });
  await styledBeforeScript(page);
  expect(await page.evaluate(() => customElements.get('void-sidebar') === undefined)).toBe(true);
  const before = await boxes();
  expect((await boxOf(page, '#nav')).width).toBe(64);
  release();
  await page.waitForFunction(() => !!customElements.get('void-sidebar'));
  await settle(page);
  expect(before).toEqual(await boxes());
});

test('axe finds nothing in the rail, with a name shown', async ({ page }) => {
  await mount(page, shell());
  await page.keyboard.press('Shift');
  await page.locator('#inbox').focus();
  await expect(name(page)).toBeVisible();
  // Half faded in, its text has too little contrast.
  await expectAnimationsDone(name(page));
  await addAxe(page);
  const violations = await page.evaluate(async () => (await (window as any).axe.run('#nav')).violations.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.html).join(' ')}`));
  expect(violations).toEqual([]);
});

coarse('with a finger every item is 44px, and a tap follows the link without showing a name', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await load(page, '/blank');
  await mount(page, shell());
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
  const boxes = await page.evaluate(() => [...document.querySelectorAll('#nav a[id], #nav void-button, #nav void-brand')].map((el) => { const r = el.getBoundingClientRect(); return [r.width, r.height]; }));
  expect(boxes).toEqual(boxes.map(() => [44, 44]));
  await page.locator('#inbox').tap();
  await expect(page).toHaveURL(/#inbox$/);
  await page.evaluate(() => new Promise((r) => setTimeout(r, 300)));
  await expect(name(page)).toHaveCount(0);
});
