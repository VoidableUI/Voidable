// SPDX-License-Identifier: MIT
//
// An icon-only ghost button draws nothing at rest: owner decision. No fill, no
// border, no shadow, in any theme, skin, scheme, colour, size or place, before
// the component is defined too, and nothing left behind after a tap. The fill
// belongs to hover and press. A ghost button with a word on it is drawn as an
// outline one: word-button-border.spec.ts. If a test here fails, the change is
// wrong, not the test.
//
// The themes and skins come from the theme package's generated export list, so
// a new one is covered without touching this file. The same rule is checked on
// the built CSS, without a browser, by packages/theme/test/ghost-rest.test.mjs.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Locator, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { themes, skins } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { themes: string[]; skins: string[] };
const LOOKS = [
  { name: 'no theme attribute', attr: null, value: '', css: null },
  ...themes.map((t) => ({ name: `theme ${t}`, attr: 'data-void-theme', value: t, css: `themes/${t}.css` })),
  ...skins.map((s) => ({ name: `skin ${s}`, attr: 'data-void-skin', value: s, css: `skins/${s}.css` })),
];
const SCHEMES = ['dark', 'light'] as const;
const COLORS = ['', 'default', 'error', 'warning', 'caution', 'success', 'info', 'notice', 'highlight'];
const SIZES = ['sm', 'md', 'lg'];
const ICON = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 8h12"/></svg>';

/** Every colour and size by itself, some as the trigger of a menu, a popover and a tooltip, then the states. */
const buttons = () => {
  const out: string[] = [];
  for (const color of COLORS) {
    for (const size of SIZES) {
      const attrs = `variant="ghost" size="${size}"${color ? ` color="${color}"` : ''}`;
      const button = `<void-button ${attrs} aria-label="Reply">${ICON}</void-button>`;
      out.push(button);
      // As a trigger the button is the same element: one size of the default and of a coloured one is enough.
      if (size !== 'sm' || !['', 'error'].includes(color)) continue;
      out.push(`<void-dropdown-menu><void-dropdown-menu-trigger>${button}</void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item>Move</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>`);
      out.push(`<void-popover><void-popover-trigger>${button}</void-popover-trigger><void-popover-content>Details</void-popover-content></void-popover>`);
    }
  }
  for (const state of ['disabled', 'aria-disabled="true"']) out.push(`<void-button variant="ghost" ${state} aria-label="Reply">${ICON}</void-button>`);
  out.push('<void-button variant="ghost" aria-label="Reply"><i></i></void-button>', `<void-tooltip><void-tooltip-trigger><void-button variant="ghost" aria-label="Reply">${ICON}</void-button></void-tooltip-trigger><void-tooltip-content>Reply</void-tooltip-content></void-tooltip>`);
  return out.join('');
};
const probe = ['', 'color="error"'].map((c) => `<void-button data-hover variant="ghost" ${c} aria-label="Hover">${ICON}</void-button>`).join('');
const wrap = (html: string) => `<div style="display: flex; flex-wrap: wrap; gap: 8px">${html}</div>`;

const PLACES: Record<string, string> = {
  page: wrap(probe + buttons()),
  sidebar: `<div style="display: flex"><void-sidebar aria-label="Navigation">${wrap(probe + buttons())}</void-sidebar></div>`,
  media: `<void-media><void-media-content>${wrap(probe + buttons())}</void-media-content></void-media>`,
  glass: `<void-media><void-media-content><void-glass>${wrap(probe + buttons())}</void-glass></void-media-content></void-media>`,
  toolbar: `<void-toolbar label="Actions" style="flex-wrap: wrap"><void-button>Outline</void-button>${probe}${buttons()}<void-button>Outline</void-button></void-toolbar>`,
  row: `<void-rows><void-row><void-row-text><span>Ilse Maren</span></void-row-text><void-actions style="flex-wrap: wrap"><void-button>Outline</void-button>${probe}${buttons()}</void-actions></void-row></void-rows>`,
  table: `<void-table><table><tbody><tr><td>Ilse Maren</td><td data-stack="actions" style="white-space: normal">${wrap(probe + buttons())}</td></tr></tbody></table></void-table>`,
  'stacked table': `<void-table stack="always"><table><thead><tr><th>Name</th><th data-stack="actions">Actions</th></tr></thead><tbody><tr><td>Ilse Maren</td><td>${probe}${buttons()}</td></tr></tbody></table></void-table>`,
};

async function open(page: Page, look: (typeof LOOKS)[number], scheme: string): Promise<void> {
  await load(page, `/blank?theme=${scheme}`);
  if (look.css) await page.addStyleTag({ content: readFileSync(join(DIST, look.css), 'utf8') });
  await page.evaluate(
    ({ look, places }) => {
      const root = document.documentElement;
      // Off, so that a colour is read at its end and not on the way to it.
      root.setAttribute('data-anim-speed', 'off');
      if (look.attr) root.setAttribute(look.attr, look.value);
      document.getElementById('root')!.innerHTML = Object.entries(places)
        .map(([name, html]) => `<section data-place="${name}">${html}</section>`)
        .join('');
    },
    { look, places: PLACES },
  );
  await settle(page);
}

/** What each ghost button draws, itself, in its pseudo-elements and in the control inside it; empty when it draws nothing. */
const drawn = (page: Page, selector = 'void-button[variant="ghost"]') =>
  page.evaluate((selector) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    // Painted, so any notation a browser serialises a mixed colour in reads the same.
    const alpha = (colour: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000';
      ctx.fillStyle = colour;
      ctx.fillRect(0, 0, 1, 1);
      return ctx.getImageData(0, 0, 1, 1).data[3];
    };
    const out = new Set<string>();
    let count = 0;
    for (const button of document.querySelectorAll<HTMLElement>(selector)) {
      count++;
      const place = button.closest<HTMLElement>('[data-place]')?.dataset.place;
      const say = (what: string) => out.add(`${place}: ${(button.cloneNode() as Element).outerHTML.replace('</void-button>', '')} ${what}`);
      const parts: [string, CSSStyleDeclaration][] = [['', getComputedStyle(button)]];
      for (const pseudo of ['::before', '::after']) {
        const cs = getComputedStyle(button, pseudo);
        if (cs.content !== 'none' && cs.content !== 'normal') parts.push([pseudo, cs]);
      }
      for (const inner of button.querySelectorAll(':scope > :is(a, button)')) parts.push([inner.localName, getComputedStyle(inner)]);
      for (const [part, cs] of parts) {
        if (alpha(cs.backgroundColor)) say(`${part} background-color ${cs.backgroundColor}`);
        if (cs.backgroundImage !== 'none') say(`${part} background-image ${cs.backgroundImage}`);
        for (const side of ['Top', 'Right', 'Bottom', 'Left'] as const) {
          if (parseFloat(cs[`border${side}Width`]) > 0 && cs[`border${side}Style`] !== 'none' && alpha(cs[`border${side}Color`])) say(`${part} border ${cs[`border${side}Color`]}`);
        }
        if (cs.boxShadow !== 'none') say(`${part} box-shadow ${cs.boxShadow}`);
      }
    }
    return { count, drawn: [...out] };
  }, selector);

const filled = async (button: Locator) => {
  const id = `probe-${Math.random().toString(36).slice(2)}`;
  await button.evaluate((b, id) => b.setAttribute('data-probe', id), id);
  const { drawn: d } = await drawn(button.page(), `[data-probe="${id}"]`);
  return d.some((s) => s.includes('background-color'));
};

for (const look of LOOKS) {
  for (const scheme of SCHEMES) {
    test(`IconOnlyGhostButtonDrawsNothingAtRest: a fill on hover only (${look.name}, ${scheme})`, async ({ page }) => {
      await open(page, look, scheme);
      await page.mouse.move(0, 0);
      const rest = await drawn(page);
      expect(rest.count).toBeGreaterThan(Object.keys(PLACES).length * COLORS.length * SIZES.length);
      expect(rest.drawn).toEqual([]);

      for (const place of Object.keys(PLACES)) {
        for (const button of await page.locator(`[data-place="${place}"] [data-hover]`).all()) {
          await button.hover();
          await expect.poll(() => filled(button), { message: `${place}: a fill on hover` }).toBe(true);
          await page.mouse.move(0, 0);
          await expect.poll(() => filled(button), { message: `${place}: none once the pointer has left` }).toBe(false);
        }
      }
    });
  }
}

test('IconOnlyGhostButtonDrawsNothingAtRest: before the component is defined too', async ({ page }) => {
  // The page without its script: nothing upgrades.
  await page.route('**/*.js', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
  await page.goto('/blank');
  await page.evaluate((icon) => {
    document.documentElement.setAttribute('data-anim-speed', 'off');
    const button = `<void-button variant="ghost" aria-label="More">${icon}</void-button>`;
    document.getElementById('root')!.innerHTML =
      `<section data-place="page">${button}<void-button variant="ghost" color="error" aria-label="Remove"><i></i></void-button></section>` +
      `<section data-place="menu"><void-dropdown-menu><void-dropdown-menu-trigger>${button}</void-dropdown-menu-trigger></void-dropdown-menu></section>` +
      '<section><void-button id="word" variant="ghost">Reply</void-button></section>';
  }, ICON);
  expect(await page.evaluate(() => customElements.get('void-button'))).toBeUndefined();
  expect(await drawn(page, '[data-place] void-button')).toEqual({ count: 3, drawn: [] });
  // The theme is there, or the test would prove nothing: a word has its edge already.
  expect((await drawn(page, '#word')).drawn.some((d) => d.includes('border'))).toBe(true);
});

test('nothing stays on an icon-only ghost button after a tap', async ({ browser, baseURL, browserName }) => {
  // The engines keep :hover on a tapped element until the next tap; the fill must not stay with it.
  // Firefox has no isMobile emulation; hasTouch is enough there for (hover: none).
  const context = await browser.newContext({ baseURL, hasTouch: true, viewport: { width: 1000, height: 800 }, ...(browserName === 'firefox' ? {} : { isMobile: true }) });
  const page = await context.newPage();
  for (const look of LOOKS.filter((l) => !l.attr || l.attr === 'data-void-skin')) {
    await open(page, look, 'dark');
    for (const place of Object.keys(PLACES)) {
      const button = page.locator(`[data-place="${place}"] [data-hover]`).first();
      await button.tap();
      // Polled: Chromium ends the press a moment after the finger has left. A hover fill would never go.
      await expect.poll(async () => (await drawn(page)).drawn, { message: `${look.name}, ${place}` }).toEqual([]);
    }
  }
  await context.close();
});

// A default button, ghost or outline, takes no colour from the accent: owner
// decision, #sharkfin#3384 and #sharkfin#3389.
for (const scheme of SCHEMES) {
  test(`a default button hovers and presses with a neutral tint under a green accent (${scheme})`, async ({ page }) => {
    await open(page, LOOKS[0], scheme);
    await page.evaluate(() => {
      const root = document.documentElement;
      // No neutral tint either, so that a neutral fill is exactly grey.
      for (const [knob, value] of [['accent-hue', '150'], ['accent-chroma', '0.15'], ['neutral-chroma', '0']]) root.style.setProperty(`--void-${knob}`, value);
      document.getElementById('root')!.innerHTML = ['', 'variant="outline"', 'variant="ghost"']
        .flatMap((v) => ['', 'color="default"', 'color="error"'].map((c) => `<void-button ${v} ${c}>Reply</void-button>`))
        .concat(['', 'color="default"', 'color="error"'].map((c) => `<void-button variant="ghost" ${c} aria-label="Reply"><i></i></void-button>`))
        .concat('<void-button variant="filled">Reply</void-button>')
        .join('');
    });
    await settle(page);

    /** The button's fill painted over mid grey: how far its channels are apart, and how far it is from the grey. */
    const fill = (button: Locator) =>
      button.evaluate((b) => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
        for (const colour of ['rgb(128, 128, 128)', getComputedStyle(b).backgroundColor]) {
          ctx.fillStyle = colour;
          ctx.fillRect(0, 0, 1, 1);
        }
        const rgb = [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
        return { spread: Math.max(...rgb) - Math.min(...rgb), drawn: Math.max(...rgb.map((c) => Math.abs(c - 128))) };
      });

    // The accent is green here, or the test would prove nothing.
    expect((await fill(page.locator('void-button[variant="filled"]'))).spread).toBeGreaterThan(40);

    for (const button of await page.locator('void-button:not([variant="filled"])').all()) {
      const name = await button.evaluate((b) => (b.cloneNode() as Element).outerHTML);
      const coloured = (await button.getAttribute('color')) === 'error';
      const check = async (state: string) => {
        await expect.poll(async () => (await fill(button)).drawn, { message: `${name}: a fill on ${state}` }).toBeGreaterThan(3);
        const { spread } = await fill(button);
        if (coloured) expect(spread, `${name}: its tone on ${state}`).toBeGreaterThan(5);
        else expect(spread, `${name}: neutral on ${state}`).toBeLessThanOrEqual(1);
      };
      await button.hover();
      await check('hover');
      await page.mouse.down();
      await check('press');
      await page.mouse.up();
      await page.mouse.move(0, 0);
    }
  });
}
