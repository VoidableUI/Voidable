// SPDX-License-Identifier: MIT
//
// Every button with a word on it has a border or a fill, in every variant, place, theme and skin: owner decision.
// A ghost one is the outline button of its size and colour, box and states. Only an icon-only ghost button draws
// nothing at rest (ghost-button.spec.ts). Where the box ends on its line is in alignment.spec.ts and
// table-stack-actions.spec.ts. If a test here fails, the change is wrong, not the test.
//
// The themes and skins come from the theme package's generated export list, so a new one is covered by itself.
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
const VARIANTS = ['outline', 'filled', 'inverse', 'ghost'];
const COLORS = ['default', 'error', 'warning', 'caution', 'success', 'info', 'notice', 'highlight'];
const ICON = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 8h12"/></svg>';

/** Each variant in each colour, then a ghost one with an icon, as a link and as the trigger of a menu. */
const buttons = [
  ...VARIANTS.flatMap((v) => COLORS.map((c) => `<void-button data-probe size="sm" variant="${v}" color="${c}">Open</void-button>`)),
  `<void-button data-probe size="sm" variant="ghost">${ICON} Open</void-button>`,
  `<void-button data-probe size="sm" variant="ghost" aria-label="Open the station">Open</void-button>`,
  '<void-button data-probe size="sm" variant="ghost"><a href="#a">Open</a></void-button>',
  '<void-dropdown-menu><void-dropdown-menu-trigger><void-button data-probe size="sm" variant="ghost">More</void-button></void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item>Move</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>',
].join('');
const actions = `<void-actions style="flex-wrap: wrap">${buttons}</void-actions>`;
const table = (attrs: string, cell: string) =>
  `<void-table ${attrs} aria-label="Stations"><table><thead><tr><th data-stack="title">Station</th><th data-stack="actions">Actions</th></tr></thead><tbody><tr><td>Troll</td><td>${cell}</td></tr></tbody></table></void-table>`;
const PLACES: Record<string, string> = {
  'table row': table('', actions),
  'stacked table row': table('stack="always"', buttons),
  'void-row': `<void-rows><void-row><void-row-text><span>Troll</span></void-row-text>${actions}</void-row></void-rows>`,
  'section head': `<void-section><void-section-head><h2>Passes</h2>${actions}</void-section-head></void-section>`,
  'page head': `<void-page><void-page-head><h1>Stations</h1>${actions}</void-page-head></void-page>`,
  'card header': `<void-card><void-card-header><void-card-title>Passes</void-card-title>${actions}</void-card-header></void-card>`,
  toolbar: `<void-toolbar label="Stations" style="flex-wrap: wrap">${buttons}</void-toolbar>`,
  'compose input': `<void-compose-input><textarea aria-label="Message"></textarea><void-compose-input-actions style="flex-wrap: wrap">${buttons}</void-compose-input-actions></void-compose-input>`,
  'dialog actions': `<void-dialog open><void-dialog-title>Remove</void-dialog-title><void-dialog-actions style="flex-wrap: wrap">${buttons}</void-dialog-actions></void-dialog>`,
};

async function open(page: Page, look: (typeof LOOKS)[number], scheme: string, html: string): Promise<void> {
  await load(page, `/blank?theme=${scheme}`);
  if (look.css) await page.addStyleTag({ content: readFileSync(join(DIST, look.css), 'utf8') });
  await page.evaluate(
    ({ look, html }) => {
      const root = document.documentElement;
      // Off, so that a colour is read at its end and not on the way to it.
      root.setAttribute('data-anim-speed', 'off');
      if (look.attr) root.setAttribute(look.attr, look.value);
      document.getElementById('root')!.innerHTML = html;
    },
    { look, html },
  );
  await settle(page);
}

for (const look of LOOKS) {
  for (const scheme of SCHEMES) {
    test(`ButtonWithAWordHasABorder: an edge or a fill at 3:1, at rest, everywhere (${look.name}, ${scheme})`, async ({ page }) => {
      await open(page, look, scheme, Object.entries(PLACES).map(([name, html]) => `<section data-place="${name}">${html}</section>`).join(''));
      await page.mouse.move(0, 0);
      const found = await page.evaluate(() => {
        const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
        // Painted, so any notation a browser serialises a mixed colour in reads the same.
        const paint = (colours: string[]) => {
          ctx.clearRect(0, 0, 1, 1);
          for (const c of colours) { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); }
          return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        };
        const lum = (colours: string[]) => { const [r, g, b] = paint(colours); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
        const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        /** The fills under a button, from the page up. */
        const under = (el: Element) => {
          const out: string[] = [];
          for (let n: Node | null = el.parentNode; n; n = n instanceof ShadowRoot ? n.host : ((n as Element).assignedSlot ?? n.parentNode)) if (n instanceof Element) out.unshift(getComputedStyle(n).backgroundColor);
          return [getComputedStyle(document.body).backgroundColor, ...out];
        };
        return [...document.querySelectorAll<HTMLElement>('[data-probe]')].map((b) => {
          const cs = getComputedStyle(b);
          const back = under(b);
          const sides = (['Top', 'Right', 'Bottom', 'Left'] as const).map((s) =>
            parseFloat(cs[`border${s}Width`]) > 0 && cs[`border${s}Style`] === 'solid' ? ratio(lum([...back, cs.backgroundColor, cs[`border${s}Color`]]), lum(back)) : 1,
          );
          return {
            name: `${b.closest<HTMLElement>('[data-place]')!.dataset.place}: ${b.getAttribute('variant')} ${b.getAttribute('color')} "${b.textContent!.trim()}"`,
            seen: b.checkVisibility() && b.getBoundingClientRect().width > 0,
            edge: Math.round(Math.min(...sides) * 100) / 100,
          };
        });
      });
      expect(found.length).toBe(Object.keys(PLACES).length * (VARIANTS.length * COLORS.length + 4));
      expect(found.filter((b) => !b.seen).map((b) => b.name), 'drawn at all').toEqual([]);
      expect(found.filter((b) => b.edge < 3).map((b) => `${b.name}: ${b.edge}:1`)).toEqual([]);
    });
  }
}

const SIZES = ['sm', 'md', 'lg'];
const STATES = ['', 'disabled', 'aria-disabled="true"'];
const CONTENT: Record<string, string> = { word: 'Reply', 'icon and word': `${ICON} Reply`, link: '<a href="#a">Reply</a>', 'word with a name': 'Reply" aria-label="Reply to Ilse' };

for (const look of LOOKS.filter((l) => !l.attr || l.attr === 'data-void-skin' || l.value === 'aurora')) {
  test(`GhostAndOutlineShareTheirBox: replacing one with the other moves nothing (${look.name})`, async ({ page }) => {
    const pair = (v: string) =>
      Object.entries(CONTENT).flatMap(([content, html]) =>
        SIZES.flatMap((size) => ['default', 'error'].flatMap((color) => STATES.map((state) => {
          const [body, name] = html.includes('" aria-label="') ? html.split('" aria-label="') : [html, ''];
          return `<void-button data-name="${content}, ${size}, ${color}, ${state.replaceAll('"', '')}" variant="${v}" size="${size}" color="${color}" ${state} ${name ? `aria-label="${name}"` : ''}>${body}</void-button>`;
        }))),
      ).join('');
    await open(page, look, 'dark', ['outline', 'ghost'].map((v) => `<div data-set="${v}" style="display: flex; flex-wrap: wrap; gap: 8px">${pair(v)}</div>`).join(''));
    const read = (v: string) =>
      page.evaluate((v) => {
        const set = document.querySelector(`[data-set="${v}"]`)!;
        const at = set.getBoundingClientRect();
        return [...set.children].map((b) => {
          const s = getComputedStyle(b);
          const r = b.getBoundingClientRect();
          const inner = b.querySelector('a') ? getComputedStyle(b.querySelector('a')!).padding : '';
          return {
            name: (b as HTMLElement).dataset.name,
            box: [r.left - at.left, r.top - at.top, r.width, r.height].map((n) => Math.round(n * 100) / 100),
            padding: s.padding, inner, radius: s.borderRadius, border: s.border, margin: s.margin,
            look: [s.backgroundColor, s.boxShadow, s.color, s.opacity, s.cursor],
          };
        });
      }, v);
    const ghost = await read('ghost');
    expect(ghost).toHaveLength(Object.keys(CONTENT).length * SIZES.length * 2 * STATES.length);
    expect(ghost).toEqual(await read('outline'));
  });
}

for (const forced of [false, true]) {
  test(`a ghost button with a word has the states of an outline one${forced ? ' in forced colours' : ''}`, async ({ page, browserName }) => {
    test.skip(forced && browserName === 'webkit', 'WebKit has no forced colours');
    if (forced) await page.emulateMedia({ forcedColors: 'active' });
    const button = (id: string, attrs: string) => `<void-button id="${id}" ${attrs}>Reply</void-button>`;
    await open(page, LOOKS[0]!, 'dark', ['', 'color="error"', 'aria-disabled="true"', 'disabled'].map((a, i) => button(`outline${i}`, a) + button(`ghost${i}`, `variant="ghost" ${a}`)).join(' '));
    const look = (b: Locator) => b.evaluate((el) => { const s = getComputedStyle(el); return { fill: s.backgroundColor, edge: s.borderTopColor, shadow: s.boxShadow, ink: s.color, ring: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}` }; });
    for (const i of [0, 1, 2]) {
      const seen: Record<string, Awaited<ReturnType<typeof look>>[]> = { outline: [], ghost: [] };
      for (const v of ['outline', 'ghost']) {
        const b = page.locator(`#${v}${i}`);
        await page.mouse.move(0, 0);
        seen[v]!.push(await look(b));
        await b.hover();
        seen[v]!.push(await look(b));
        await page.mouse.down();
        seen[v]!.push(await look(b));
        await page.mouse.up();
        await page.mouse.move(0, 0);
        await page.keyboard.press('Shift');
        await b.focus();
        seen[v]!.push(await look(b));
      }
      expect(seen.ghost, `button ${i}`).toEqual(seen.outline);
      if (!forced && i < 2) expect(new Set(seen.ghost!.slice(0, 3).map((s) => s.fill)).size, `button ${i}: rest, hover and press differ`).toBe(3);
    }
    expect(await look(page.locator('#ghost3'))).toEqual(await look(page.locator('#outline3')));
  });
}

test('on a touch screen, in a disabled fieldset and in an overlay it is the same button', async ({ browser, baseURL, browserName }) => {
  // Firefox has no isMobile emulation; hasTouch is enough there for (any-hover: none).
  const context = await browser.newContext({ baseURL, hasTouch: true, viewport: { width: 390, height: 844 }, ...(browserName === 'firefox' ? {} : { isMobile: true }) });
  const page = await context.newPage();
  const pair = (more = '') => `<void-button size="sm" ${more}>Pause</void-button><void-button variant="ghost" size="sm" ${more}>Pause</void-button>`;
  await open(page, LOOKS[0]!, 'dark', `
    <void-rows><void-row data-pair><void-row-text><span>Troll</span></void-row-text><void-actions>${pair()}</void-actions></void-row></void-rows>
    <fieldset data-pair disabled>${pair()}</fieldset>
    <void-popover open data-pair><void-popover-trigger><button type="button">Open</button></void-popover-trigger><void-popover-content>${pair()}</void-popover-content></void-popover>`);
  expect(await page.evaluate(() => matchMedia('(any-hover: none)').matches)).toBe(true);
  const pairs = await page.evaluate(() =>
    [...document.querySelectorAll('[data-pair]')].map((p) => [...p.querySelectorAll('void-button')].map((b) => { const s = getComputedStyle(b); return [s.backgroundColor, s.borderTopColor, s.boxShadow, s.color, s.opacity, s.cursor]; })),
  );
  expect(pairs).toHaveLength(3);
  for (const [outline, ghost] of pairs) expect(ghost).toEqual(outline);
  expect(pairs[1]![1]![4]).toBe('0.5');
  await context.close();
});
