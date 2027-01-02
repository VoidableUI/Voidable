// SPDX-License-Identifier: MIT
//
// An outline button with color="accent" has its word, its icons and its edge in the accent of the theme, on a faint fill
// of it, and shows hover and pressed as the red one does (red-outline-button.spec.ts). A filled one is the filled button
// without a colour, and nothing changes on an inverse one. lint:contrast checks the word and the edge on every surface.
//
// The themes and skins come from the theme package's generated export list, so a new one is covered by itself.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { themes, skins } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { themes: string[]; skins: string[] };
/** A theme, a skin, or a skin on a theme with a green accent. */
const LOOKS: { name: string; theme?: string; skin?: string }[] = [
  { name: 'no theme attribute' },
  ...themes.map((theme) => ({ name: `theme ${theme}`, theme })),
  ...skins.flatMap((skin) => [{ name: `skin ${skin}`, skin }, { name: `skin ${skin} on theme aurora`, skin, theme: 'aurora' }]),
];
const SCHEMES = ['dark', 'light'] as const;
const ICON = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 8h12" stroke="currentColor"/></svg>';

async function open(page: Page, look: (typeof LOOKS)[number], scheme: string, html: string) {
  await load(page, `/blank?theme=${scheme}`);
  for (const css of [look.theme && `themes/${look.theme}.css`, look.skin && `skins/${look.skin}.css`]) {
    if (css) await page.addStyleTag({ content: readFileSync(join(DIST, css), 'utf8') });
  }
  await page.evaluate(({ theme, skin, html }) => {
    const root = document.documentElement;
    // Off, so that a colour is read at its end and not on the way to it.
    root.setAttribute('data-anim-speed', 'off');
    if (theme) root.setAttribute('data-void-theme', theme);
    if (skin) root.setAttribute('data-void-skin', skin);
    document.getElementById('root')!.innerHTML = html;
  }, { theme: look.theme, skin: look.skin, html });
  await settle(page);
  await page.mouse.move(0, 0);
}

/** What is drawn, with the contrast of the word on its fill and of the edge against what lies under the button. */
const drawn = (page: Page, selector: string, token = '--void-color-accent') =>
  page.evaluate(([selector, token]) => {
    const el = document.querySelector<HTMLElement>(selector!)!;
    const probe = el.parentElement!.appendChild(document.createElement('span'));
    probe.style.color = `var(${token})`;
    const want = getComputedStyle(probe).color;
    probe.remove();
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
    const paint = (colors: string[]) => {
      ctx.clearRect(0, 0, 1, 1);
      for (const c of colors) { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); }
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const lum = (rgb: number[]) => rgb.reduce((sum, c, i) => { const v = c / 255; return sum + [0.2126, 0.7152, 0.0722][i]! * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
    const ratio = (a: string[], b: string[]) => { const [x, y] = [lum(paint(a)), lum(paint(b))]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const under: string[] = [];
    for (let n = el.parentElement; n; n = n.parentElement) under.unshift(getComputedStyle(n).backgroundColor);
    const style = getComputedStyle(el);
    const on = [...under, style.backgroundColor];
    return {
      inColour: [el, ...el.querySelectorAll('a, button, svg')].every((n) => getComputedStyle(n).color === want),
      fullEdge: style.borderTopColor === want,
      line: style.boxShadow.includes(`${want} 0px 0px 0px 1px inset`),
      shadow: style.boxShadow,
      fill: paint(on).join(),
      word: ratio([...on, style.color], on),
      edge: ratio([...on, style.borderTopColor], under),
    };
  }, [selector, token]);

const WORDS = [
  `<void-button id="b0" color="accent">${ICON} Approve</void-button>`,
  '<void-button id="b1" variant="ghost" color="accent">Approve</void-button>',
  '<void-button id="b2" color="accent"><a href="#a">Approve</a></void-button>',
  '<void-button id="b3" color="accent"><button type="button">Approve</button></void-button>',
];

for (const look of LOOKS) {
  test(`AccentOutlineButton: word, edge and fill at rest, on hover and pressed (${look.name})`, async ({ page }) => {
    for (const scheme of SCHEMES) {
      await open(page, look, scheme, WORDS.join(''));
      for (const i of WORDS.keys()) expect((await drawn(page, `#b${i}`)).inColour, `${scheme}: button ${i}`).toBe(true);
      const rest = await drawn(page, '#b0');
      expect(rest, scheme).toMatchObject({ fullEdge: false, line: false });
      await page.locator('#b0').hover();
      const hover = await drawn(page, '#b0');
      expect(hover, scheme).toMatchObject({ inColour: true, fullEdge: true, line: false, shadow: rest.shadow });
      await page.mouse.down();
      const pressed = await drawn(page, '#b0');
      expect(pressed, scheme).toMatchObject({ inColour: true, fullEdge: true, line: true });
      if (rest.shadow !== 'none') expect(pressed.shadow, `${scheme}: the shadow of the skin stays`).toContain(rest.shadow);
      await page.mouse.up();
      expect(new Set([rest.fill, hover.fill, pressed.fill]).size, `${scheme}: three fills`).toBe(3);
      for (const [state, { word, edge }] of Object.entries({ rest, hover, pressed })) {
        expect(word, `${scheme}, ${state}: word`).toBeGreaterThanOrEqual(4.5);
        expect(edge, `${scheme}, ${state}: edge`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  test(`AccentButtonFilledAndInverse: as without the colour (${look.name})`, async ({ page }) => {
    const styles = (id: string) => page.locator(id).evaluate((el) => {
      const s = getComputedStyle(el);
      return [s.color, s.backgroundColor, s.borderTopColor, s.boxShadow, s.opacity];
    });
    for (const scheme of SCHEMES) {
      await open(page, look, scheme, `<void-list><void-list-item selected>${['filled', 'inverse'].map((v) => `<void-button id="${v}" variant="${v}">Approve</void-button><void-button id="${v}-accent" variant="${v}" color="accent">Approve</void-button>`).join('')}</void-list-item></void-list>`);
      for (const variant of ['filled', 'inverse']) {
        for (const act of [() => page.mouse.move(0, 0), (id: string) => page.locator(id).hover()]) {
          await act(`#${variant}`);
          const plain = await styles(`#${variant}`);
          await act(`#${variant}-accent`);
          expect(await styles(`#${variant}-accent`), `${scheme}: ${variant}`).toEqual(plain);
        }
      }
    }
  });
}

for (const look of LOOKS.filter((l) => l.skin || !l.theme)) {
  test(`AccentOutlineButtonInASelectedRow: the accent, or the ink of a row that inverts (${look.name})`, async ({ page }) => {
    for (const scheme of SCHEMES) {
      await open(page, look, scheme, '<void-list><void-list-item selected>Station <void-button id="b" color="accent">Approve</void-button></void-list-item></void-list>');
      const token = look.skin === 'slab' ? '--void-item-ink-selected' : '--void-color-accent';
      for (const act of [() => page.mouse.move(0, 0), () => page.locator('#b').hover(), () => page.mouse.down()]) {
        await act();
        const now = await drawn(page, '#b', token);
        expect(now.inColour, scheme).toBe(true);
        expect(now.word, `${scheme}: word`).toBeGreaterThanOrEqual(4.5);
        expect(now.edge, `${scheme}: edge`).toBeGreaterThanOrEqual(3);
      }
      await page.mouse.up();
    }
  });
}

test('AccentButtonUnavailableOrIcon: disabled colours, and no box around an icon', async ({ page }) => {
  await open(page, { name: '', theme: 'aurora' }, 'dark', `<void-button id="off" color="accent" aria-disabled="true">Approve</void-button>
    <void-button id="icon" variant="ghost" color="accent" aria-label="Approve">${ICON}</void-button>`);
  expect((await drawn(page, '#off', '--void-color-text-disabled')).inColour).toBe(true);
  const rest = await drawn(page, '#off');
  await page.locator('#off').hover();
  await page.mouse.down();
  expect(await drawn(page, '#off')).toEqual(rest);
  await page.mouse.up();
  await page.mouse.move(0, 0);
  expect(await drawn(page, '#icon')).toMatchObject({ inColour: true, shadow: 'none' });
  expect(await page.locator('#icon').evaluate((b) => [getComputedStyle(b).backgroundColor, getComputedStyle(b).borderTopColor])).toEqual(['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)']);
});
