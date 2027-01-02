// SPDX-License-Identifier: MIT
//
// The word and the icons of a red outline button are red, in every theme, skin and scheme: owner decision, for red
// only. So is a ghost button with a word, which is drawn as the outline one. The fill grows a little on hover and
// again when pressed, and the word keeps 4.5:1. The edge shows the state: the full red on hover, and a second line inside
// it when pressed. If a test here fails, the change is wrong, not the test. lint:contrast checks the same
// pairs on every surface and for every setting of the knobs.
//
// The themes and skins come from the theme package's generated export list, so a new one is covered by itself.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { themes, skins } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { themes: string[]; skins: string[] };
const LOOKS = [
  { name: 'no theme attribute', attr: null, value: '', css: null },
  ...themes.map((t) => ({ name: `theme ${t}`, attr: 'data-void-theme', value: t, css: `themes/${t}.css` })),
  ...skins.map((s) => ({ name: `skin ${s}`, attr: 'data-void-skin', value: s, css: `skins/${s}.css` })),
];
const SCHEMES = ['dark', 'light'] as const;
const ICON = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 8h12" stroke="currentColor"/></svg>';

const RED = [
  `<void-button data-red color="error">${ICON} Remove</void-button>`,
  '<void-button data-red variant="ghost" color="error">Remove</void-button>',
  '<void-button data-red color="error"><a href="#a">Remove</a></void-button>',
  '<void-button data-red color="error"><button type="button">Remove</button></void-button>',
  '<void-button data-red color="error" disabled>Remove</void-button>',
].join('');
const OTHERS = ['default', 'warning', 'caution', 'highlight', 'success', 'info', 'notice'].map((c) => `<void-button data-text color="${c}">Open</void-button>`).join('');
const PAGE = `<void-card><void-card-body>${RED}${OTHERS}
  <void-button data-filled variant="filled" color="error">Remove</void-button><void-button data-filled variant="filled">Open</void-button>
  <void-button data-off color="error" aria-disabled="true">Remove</void-button></void-card-body></void-card>`;

async function open(page: Page, look: (typeof LOOKS)[number], scheme: string, html: string): Promise<void> {
  await load(page, `/blank?theme=${scheme}`);
  if (look.css) await page.addStyleTag({ content: readFileSync(join(DIST, look.css), 'utf8') });
  await page.evaluate(({ look, html }) => {
    const root = document.documentElement;
    // Off, so that a colour is read at its end and not on the way to it.
    root.setAttribute('data-anim-speed', 'off');
    if (look.attr) root.setAttribute(look.attr, look.value);
    document.getElementById('root')!.innerHTML = html;
  }, { look, html });
  await settle(page);
  await page.mouse.move(0, 0);
}

/** The colour of each label, icons and inner controls included, and what a token is in the same place. */
const colours = (page: Page, selector: string, token: string) =>
  page.evaluate(([selector, token]) => [...document.querySelectorAll<HTMLElement>(selector!)].map((el) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${token})`;
    el.parentElement!.append(probe);
    const want = getComputedStyle(probe).color;
    probe.remove();
    return { want, got: [...new Set([el, ...el.querySelectorAll('a, button, svg')].map((n) => getComputedStyle(n).color))] };
  }), [selector, token]);

const expectToken = async (page: Page, selector: string, token: string, count: number) => {
  const found = await colours(page, selector, token);
  expect(found).toHaveLength(count);
  for (const { want, got } of found) expect(got, `${selector} is ${token}`).toEqual([want]);
};

/** The fill and the label of the first match, painted over what lies under it, with the contrast between them. */
const painted = (page: Page, selector: string) =>
  page.evaluate((selector) => {
    const el = document.querySelector<HTMLElement>(selector)!;
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
    const paint = (colors: string[]) => {
      ctx.clearRect(0, 0, 1, 1);
      for (const c of colors) { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); }
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const lum = (rgb: number[]) => rgb.reduce((sum, c, i) => { const v = c / 255; return sum + [0.2126, 0.7152, 0.0722][i]! * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
    const fills: string[] = [];
    for (let n: Element | null = el; n; n = n.parentElement) fills.unshift(getComputedStyle(n).backgroundColor);
    const fill = paint(fills);
    const [x, y] = [lum(fill), lum(paint([...fills, getComputedStyle(el).color]))];
    return { fill, ratio: (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) };
  }, selector);

/** The edge and the line inside it: which of them are the full red. The shadow a skin gives the button must stay. */
const edge = (page: Page, selector: string) =>
  page.evaluate((selector) => {
    const style = getComputedStyle(document.querySelector(selector)!);
    const probe = document.body.appendChild(document.createElement('span'));
    probe.style.color = 'var(--void-color-error)';
    const red = getComputedStyle(probe).color;
    probe.remove();
    return { full: style.borderTopColor === red, line: style.boxShadow.includes(`${red} 0px 0px 0px 1px inset`), shadow: style.boxShadow };
  }, selector);

for (const look of LOOKS) {
  test(`RedOutlineButtonIsRed: word and icon, at rest, on hover and pressed (${look.name})`, async ({ page }) => {
    for (const scheme of SCHEMES) {
      await open(page, look, scheme, PAGE);
      await expectToken(page, '[data-red]', '--void-color-error', 5);
      await expectToken(page, '[data-text]', '--void-color-text', 7);
      await expectToken(page, '[data-filled]', '--void-color-text-on-accent', 2);
      await expectToken(page, '[data-off]', '--void-color-text-disabled', 1);

      const rest = await painted(page, '[data-red]');
      const atRest = await edge(page, '[data-red]');
      expect(atRest, `${scheme}: edge at rest`).toMatchObject({ full: false, line: false });
      await page.locator('[data-red]').first().hover();
      const hover = await painted(page, '[data-red]');
      expect(await edge(page, '[data-red]'), `${scheme}: edge on hover`).toEqual({ full: true, line: false, shadow: atRest.shadow });
      await page.mouse.down();
      const pressed = await painted(page, '[data-red]');
      const held = await edge(page, '[data-red]');
      expect(held, `${scheme}: edge when pressed`).toMatchObject({ full: true, line: true });
      if (atRest.shadow !== 'none') expect(held.shadow, `${scheme}: the shadow of the skin stays`).toContain(atRest.shadow);
      await page.mouse.up();
      for (const [state, { ratio }] of Object.entries({ rest, hover, pressed })) expect(ratio, `${scheme}, ${state}`).toBeGreaterThanOrEqual(4.5);
      // Redder at each step: how far red is above the other two channels.
      const redness = ([r, g, b]: number[]) => r! - (g! + b!) / 2;
      expect(redness(hover.fill), `${scheme}: hover is redder than rest`).toBeGreaterThan(redness(rest.fill));
      expect(redness(pressed.fill), `${scheme}: pressed is redder than hover`).toBeGreaterThan(redness(hover.fill));
    }
  });
}

test('RedOutlineButtonPressedLine: not on a filled, an icon or an unavailable button', async ({ page }) => {
  await open(page, LOOKS[0]!, 'dark', `<void-button variant="filled" color="error">Remove</void-button>
    <void-button variant="ghost" color="error" aria-label="Remove">${ICON}</void-button>
    <void-button color="error" aria-disabled="true">Remove</void-button><void-button color="caution">Open</void-button>`);
  for (const button of await page.locator('void-button').all()) {
    await button.hover();
    await page.mouse.down();
    expect(await button.evaluate((b) => getComputedStyle(b).boxShadow)).toBe('none');
    await page.mouse.up();
  }
  const off = page.locator('[aria-disabled="true"]');
  const colour = () => off.evaluate((b) => getComputedStyle(b).borderTopColor);
  await page.mouse.move(0, 0);
  const rest = await colour();
  await off.hover();
  expect(await colour()).toBe(rest);
});

const row = (attrs: string) => `<void-list><void-list-item ${attrs}>Station
  <void-button data-row color="error">Remove</void-button>
  <void-button data-icon variant="ghost" color="error" aria-label="Remove">${ICON}</void-button>
  <void-button data-off color="error" aria-disabled="true">Remove</void-button></void-list-item></void-list>`;

for (const look of LOOKS.filter((l) => !l.name.startsWith('theme'))) {
  test(`RedOutlineButtonInASelectedRow: red, or the ink of a row that inverts (${look.name})`, async ({ page }) => {
    for (const scheme of SCHEMES) {
      await open(page, look, scheme, row('selected'));
      await expectToken(page, '[data-row]', look.value === 'slab' ? '--void-item-ink-selected' : '--void-color-error', 1);
      await expectToken(page, '[data-icon]', '--void-color-error', 1);
      await expectToken(page, '[data-off]', '--void-color-text-disabled', 1);
      expect((await painted(page, '[data-row]')).ratio, scheme).toBeGreaterThanOrEqual(4.5);
      await open(page, look, scheme, row(''));
      await expectToken(page, '[data-row]', '--void-color-error', 1);
    }
  });
}

test('RedOutlineButtonInForcedColours: the label is the one of every button', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium emulates forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  await open(page, LOOKS[0]!, 'dark', `<void-button id="plain">${ICON} Open</void-button><void-button id="red" color="error">${ICON} Remove</void-button>`);
  const label = (id: string) => page.evaluate((id) => [id, `${id} svg`].map((s) => getComputedStyle(document.querySelector(s)!).color), id);
  expect(await label('#red')).toEqual(await label('#plain'));
});
