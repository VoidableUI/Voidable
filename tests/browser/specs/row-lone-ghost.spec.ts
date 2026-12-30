// SPDX-License-Identifier: MIT
//
// Where nothing can hover, a ghost button that is the only button at the end of a void-row has the box of an
// outline button, on the row's edge: a phone has no hover to show that it is a button. Beside another button, as
// an icon-only button, elsewhere, and wherever a pointer can hover, it draws nothing (ghost-button.spec.ts).
import type { Browser } from '@playwright/test';
import { test, expect, load, settle, type Page } from '../helpers/test';

const ICON = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 8h12"/></svg>';
const ghost = (attrs = '', label = 'Pause') => `<void-button data-probe variant="ghost" size="sm" ${attrs}>${label}</void-button>`;
const menu = (button: string) =>
  `<void-dropdown-menu><void-dropdown-menu-trigger>${button}</void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item>Move</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>`;

/** The end of a row, and the outline button its ghost button must look like. */
const BOXED: Record<string, [string, string]> = {
  'directly in the row': [ghost(), ''],
  'default size': ['<void-button data-probe variant="ghost">Pause</void-button>', ''],
  'a link button': [ghost('', '<a href="#a">Open</a>'), ''],
  'an icon and a label': [ghost('', `${ICON} Pause`), ''],
  'beside a state': [`<void-actions><void-state color="success">Tracking</void-state>${ghost()}</void-actions>`, ''],
  'beside a switch': [`<void-actions><void-switch aria-label="On"></void-switch>${ghost()}</void-actions>`, ''],
  'a menu trigger': [menu(ghost()), ''],
  'a menu trigger in void-actions': [`<void-actions>${menu(ghost())}</void-actions>`, ''],
  disabled: [ghost('disabled'), 'disabled'],
  'aria-disabled': [ghost('aria-disabled="true"'), 'aria-disabled="true"'],
};
/** The end of a row where no ghost button changes. */
const BARE: Record<string, string> = {
  'icon only': ghost('aria-label="Pause"', ICON),
  'icon-only menu trigger': menu(ghost('aria-label="More"', ICON)),
  'icon only in void-actions': `<void-actions>${ghost('aria-label="Pause"', ICON)}</void-actions>`,
  'beside a filled button': `<void-actions>${ghost()}<void-button size="sm" variant="filled">Save</void-button></void-actions>`,
  'after an outline button': `<void-actions><void-button size="sm">Open</void-button>${ghost()}</void-actions>`,
  'after a menu': `<void-actions>${menu(ghost('aria-label="More"', ICON))}${ghost()}</void-actions>`,
  'two ghost buttons': `<void-actions>${ghost()}${ghost('', 'Edit')}</void-actions>`,
  'in a toolbar': `<void-toolbar label="Tools">${ghost()}</void-toolbar>`,
  'in an overlay of the row': `<void-popover><void-popover-trigger><void-button size="sm">Open</void-button></void-popover-trigger><void-popover-content>${ghost()}</void-popover-content></void-popover>`,
};
const OUTSIDE = `<void-section><void-section-head><h2>Keys</h2>${ghost()}</void-section-head><void-actions>${ghost()}</void-actions></void-section>`;

async function open(browser: Browser, baseURL: string | undefined, touch: boolean, look: { scheme?: string; skin?: string | null; dir?: string } = {}): Promise<Page> {
  // Firefox has no isMobile emulation; hasTouch is enough there for (any-hover: none).
  const mobile = touch && browser.browserType().name() !== 'firefox' ? { isMobile: true } : {};
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, ...(touch ? { hasTouch: true, ...mobile } : {}) });
  const page = await context.newPage();
  await load(page, `/blank?theme=${look.scheme ?? 'dark'}`);
  if (look.skin) await page.addStyleTag({ url: `/build/${look.skin}.css` });
  expect(await page.evaluate(() => matchMedia('(any-hover: none)').matches), 'any-hover: none').toBe(touch);
  await page.evaluate(
    ({ look, boxed, bare, outside }) => {
      const root = document.documentElement;
      // Off, so that a colour is read at its end and not on the way to it.
      root.setAttribute('data-anim-speed', 'off');
      if (look.skin) root.setAttribute('data-void-skin', look.skin);
      if (look.dir) root.setAttribute('dir', look.dir);
      const row = (group: string, name: string, end: string) => `<void-row data-group="${group}" data-case="${name}"><void-row-text><span>Svalbard 1</span></void-row-text>${end}</void-row>`;
      document.getElementById('root')!.innerHTML =
        `<void-rows>${Object.entries(boxed).map(([name, [end]]) => row('boxed', name, end)).join('')}${Object.entries(bare).map(([name, end]) => row('bare', name, end)).join('')}</void-rows>` +
        `<div data-group="bare" data-case="outside a row">${outside}</div>` +
        `<div>${Object.entries(boxed).map(([name, [, attrs]]) => `<void-button data-like="${name}" size="sm" ${attrs}>Pause</void-button>`).join('')}</div>`;
    },
    { look, boxed: BOXED, bare: BARE, outside: OUTSIDE },
  );
  await settle(page);
  return page;
}

/** What each probed button draws at rest, and the outline button it is compared with. */
const looks = (page: Page, group: string) =>
  page.evaluate((group) => {
    const look = (el: Element | null) => {
      if (!el) return null;
      const s = getComputedStyle(el);
      return { fill: s.backgroundColor, edge: s.borderTopColor, shadow: s.boxShadow, opacity: s.opacity };
    };
    return [...document.querySelectorAll<HTMLElement>(`[data-group="${group}"]`)].flatMap((at) =>
      [...at.querySelectorAll('[data-probe]')].map((b) => ({ name: at.dataset.case!, is: look(b)!, like: look(document.querySelector(`[data-like="${at.dataset.case}"]`)) })),
    );
  }, group);
const CLEAR = 'rgba(0, 0, 0, 0)';

for (const scheme of ['dark', 'light']) {
  for (const skin of [null, 'loft']) {
    test(`on a touch screen the only ghost button of a row looks like an outline one, no other does (${scheme}, skin: ${skin ?? 'none'})`, async ({ browser, baseURL }) => {
      const page = await open(browser, baseURL, true, { scheme, skin });
      const boxed = await looks(page, 'boxed');
      expect(boxed.map((b) => b.name)).toEqual(Object.keys(BOXED));
      for (const { name, is, like } of boxed) {
        expect(is, name).toEqual(like);
        expect(is.edge, `${name}: an edge`).not.toBe(CLEAR);
      }
      for (const { name, is } of await looks(page, 'bare')) expect({ fill: is.fill, edge: is.edge, shadow: is.shadow }, name).toEqual({ fill: CLEAR, edge: CLEAR, shadow: 'none' });
      await page.context().close();
    });
  }
}

test('where a pointer can hover no ghost button of a row draws anything', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL, false);
  for (const group of ['boxed', 'bare']) {
    const all = await looks(page, group);
    expect(all.length).toBeGreaterThan(8);
    for (const { name, is } of all) expect({ fill: is.fill, edge: is.edge, shadow: is.shadow }, name).toEqual({ fill: CLEAR, edge: CLEAR, shadow: 'none' });
  }
  await page.context().close();
});

for (const dir of ['ltr', 'rtl']) {
  test(`the box ends on the edge of the row, and an icon-only one stays there (${dir})`, async ({ browser, baseURL }) => {
    const page = await open(browser, baseURL, true, { dir });
    const ends = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-group="boxed"], [data-case="icon only"]')].map((row) => {
        const [r, b] = [row.getBoundingClientRect(), row.querySelector('[data-probe]')!.getBoundingClientRect()];
        return { name: row.dataset.case, past: getComputedStyle(row).direction === 'rtl' ? r.left - b.left : b.right - r.right };
      }),
    );
    expect(ends).toHaveLength(Object.keys(BOXED).length + 1);
    for (const { name, past } of ends) expect(Math.abs(past), name).toBeLessThanOrEqual(0.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'nothing scrolls sideways').toBeLessThanOrEqual(0);
    await page.context().close();
  });
}

test('a coloured one has an edge of its tone, at 3:1 on the page', async ({ browser, baseURL }) => {
  for (const scheme of ['dark', 'light']) {
    const page = await open(browser, baseURL, true, { scheme });
    const ratios = await page.evaluate(() => {
      const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
      const over = (...colours: string[]) => {
        for (const c of colours) { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); }
        const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const button = document.querySelector('[data-case="directly in the row"] [data-probe]')!;
      const paper = getComputedStyle(document.body).backgroundColor;
      return ['error', 'warning', 'caution', 'success', 'info', 'notice', 'highlight'].map((color) => {
        button.setAttribute('color', color);
        // As painted: the edge lies over the button's own fill.
        const [a, b] = [over(paper), over(paper, getComputedStyle(button).backgroundColor, getComputedStyle(button).borderTopColor)];
        return { color, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
      });
    });
    for (const { color, ratio } of ratios) expect(ratio, `${scheme}, ${color}`).toBeGreaterThanOrEqual(3);
    await page.context().close();
  }
});

test('in a disabled fieldset it looks as when it is disabled itself', async ({ browser, baseURL }) => {
  for (const scheme of ['dark', 'light']) {
    const page = await open(browser, baseURL, true, { scheme });
    await page.evaluate(() => {
      const row = (attrs: string) => `<void-rows><void-row><void-row-text><span>Svalbard 1</span></void-row-text><void-button variant="ghost" size="sm" ${attrs}>Pause</void-button></void-row></void-rows>`;
      document.getElementById('root')!.innerHTML = `<div id="own">${row('disabled')}</div><fieldset id="set" disabled>${row('')}</fieldset>`;
    });
    await settle(page);
    const look = (at: string) =>
      page.locator(`${at} void-button`).evaluate((el) => {
        const s = getComputedStyle(el);
        return { fill: s.backgroundColor, edge: s.borderTopColor, shadow: s.boxShadow, colour: s.color, opacity: s.opacity, cursor: s.cursor };
      });
    const own = await look('#own');
    expect(own.opacity, scheme).toBe('0.5');
    expect(await look('#set'), scheme).toEqual(own);
    await page.context().close();
  }
});
