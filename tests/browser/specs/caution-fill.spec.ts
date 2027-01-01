// SPDX-License-Identifier: MIT
//
// Filled caution is one yellow, in light mode as in dark, with black text: owner decision. In light mode the darker
// caution colour is its edge, because yellow does not show on a white page. If a test here fails, the change is
// wrong, not the test. lint:contrast checks the same pairs for every setting of the knobs.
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

/** What is filled, and the element that is drawn with the fill. */
const FILLED: Record<string, { html: string; drawn?: string }> = {
  button: { html: '<void-button variant="filled" color="caution">Restart</void-button>' },
  badge: { html: '<void-badge color="caution">At risk</void-badge>' },
  alert: { html: '<void-alert variant="filled" color="caution">Check the antenna</void-alert>' },
  banner: { html: '<void-banner variant="filled" color="caution"><void-banner-description>Check the antenna</void-banner-description></void-banner>' },
  toggle: { html: '<void-toggle variant="filled" color="caution" pressed>Hold</void-toggle>' },
  reaction: { html: '<void-reaction variant="filled" color="caution" pressed count="3" label="Eyes">o</void-reaction>' },
  checkbox: { html: '<void-checkbox color="caution" checked>Hold</void-checkbox>', drawn: '.void-checkbox-box' },
  radio: { html: '<void-radio color="caution" checked value="a">Hold</void-radio>', drawn: '.void-radio-circle' },
};
const all = Object.entries(FILLED).map(([name, { html }]) => `<p data-name="${name}">${html}</p>`).join('');
const PLACES = `<section data-place="page">${all}</section><section data-place="sidebar"><void-sidebar>${all}</void-sidebar></section><void-card data-place="card"><void-card-body>${all}</void-card-body></void-card><void-dialog open data-place="dialog"><void-dialog-title>Restart</void-dialog-title><void-dialog-body>${all}</void-dialog-body></void-dialog>`;

async function open(page: Page, look: (typeof LOOKS)[number], html: string): Promise<void> {
  await load(page, '/blank?theme=dark');
  if (look.css) await page.addStyleTag({ content: readFileSync(join(DIST, look.css), 'utf8') });
  await page.evaluate(({ look, html }) => {
    const root = document.documentElement;
    // Off, so that a colour is read at its end and not on the way to it.
    root.setAttribute('data-anim-speed', 'off');
    if (look.attr) root.setAttribute(look.attr, look.value);
    document.getElementById('root')!.innerHTML = html;
  }, { look, html });
  await settle(page);
}

const setScheme = async (page: Page, scheme: 'dark' | 'light') => {
  await page.evaluate((s) => document.documentElement.setAttribute('data-theme', s), scheme);
  await settle(page);
};

/** The fill, the text on it and the edge of each, painted over what lies under it, opacity included. */
const read = (page: Page) =>
  page.evaluate((drawn) => {
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
    const paint = (under: string[], own: string[], opacity = 1) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.globalAlpha = 1;
      for (const c of under) { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); }
      const back = [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
      for (const c of own) { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); }
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v, i) => Math.round(v * opacity + back[i]! * (1 - opacity)));
    };
    const lum = (rgb: number[]) => { const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
    const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)]; return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100; };
    return [...document.querySelectorAll<HTMLElement>('[data-name]')].map((p) => {
      const name = p.dataset.name!;
      const el = drawn[name] ? p.querySelector(drawn[name])! : p.firstElementChild!;
      const under: string[] = [];
      for (let n: Node | null = el.parentNode; n; n = n instanceof ShadowRoot ? n.host : ((n as Element).assignedSlot ?? n.parentNode)) if (n instanceof Element) under.unshift(getComputedStyle(n).backgroundColor);
      const s = getComputedStyle(el);
      const thumb = el.querySelector('.void-radio-dot');
      const o = Number(s.opacity);
      const fill = paint(under, [s.backgroundColor], o);
      const ink = paint(under, [s.backgroundColor, thumb ? getComputedStyle(thumb).backgroundColor : s.color], o);
      const edge = paint(under, [s.backgroundColor, s.borderTopColor], o);
      return { name: `${p.closest<HTMLElement>('[data-place]')?.dataset.place ?? ''} ${name}`, fill: fill.join(' '), ink: ratio(ink, fill), edge: parseFloat(s.borderTopWidth) > 0 ? ratio(edge, paint(under, [])) : 1 };
    });
  }, Object.fromEntries(Object.entries(FILLED).map(([k, v]) => [k, v.drawn ?? ''])));

for (const look of LOOKS) {
  test(`FilledCautionIsYellowInLight: the same yellow in light and dark, with an edge (${look.name})`, async ({ page }) => {
    await open(page, look, PLACES);
    await page.mouse.move(0, 0);
    const dark = await read(page);
    await setScheme(page, 'light');
    const light = await read(page);
    expect(light).toHaveLength(Object.keys(FILLED).length * 4);
    expect(light.map((f) => `${f.name}: ${f.fill}`)).toEqual(dark.map((f) => `${f.name}: ${f.fill}`));
    // One yellow for everything in a place, and yellow: much red and green, little blue.
    for (const place of ['page', 'sidebar', 'card', 'dialog']) expect(new Set(light.filter((f) => f.name.startsWith(`${place} `)).map((f) => f.fill)).size, place).toBe(1);
    const [r, g, b] = light[0]!.fill.split(' ').map(Number);
    expect(Math.min(r!, g!)).toBeGreaterThan(180);
    expect(b!).toBeLessThan(g! - 50);
    for (const found of [dark, light]) {
      expect(found.filter((f) => f.ink < 4.5).map((f) => `${f.name}: text ${f.ink}:1`)).toEqual([]);
      expect(found.filter((f) => f.edge < 3).map((f) => `${f.name}: edge ${f.edge}:1`)).toEqual([]);
    }
  });
}

test('a filled caution button in light mode has the states of the other filled buttons', async ({ page }) => {
  const button = (name: string, attrs: string) => `<p data-name="${name}"><void-button variant="filled" ${attrs}>Restart</void-button></p>`;
  const set = (state: string) => button(`caution ${state}`, `color="caution" ${state}`) + button(`error ${state}`, `color="error" ${state}`);
  await open(page, LOOKS[0]!, set('') + set('disabled') + set('aria-disabled="true"'));
  await setScheme(page, 'light');
  const style = (n: number) => page.locator('void-button').nth(n).evaluate((el) => { const s = getComputedStyle(el); return { opacity: s.opacity, ring: s.outlineStyle === 'none' ? 'none' : `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`, cursor: s.cursor }; });
  const seen: Awaited<ReturnType<typeof style>>[][] = [[], []];
  // Focus first: a ring is drawn while the keyboard is what was used last.
  await page.keyboard.press('Shift');
  for (const i of [0, 1]) {
    await page.locator('void-button').nth(i).focus();
    seen[i]!.push(await style(i));
  }
  expect(seen[0]![0]!.ring).toMatch(/^solid 2px/);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  for (const i of [0, 1]) {
    const b = page.locator('void-button').nth(i);
    seen[i]!.push(await style(i));
    await b.hover();
    seen[i]!.push(await style(i));
    if (i === 0) { const [hovered] = await read(page); expect(hovered!.ink).toBeGreaterThanOrEqual(4.5); expect(hovered!.edge).toBeGreaterThanOrEqual(3); }
    await page.mouse.down();
    seen[i]!.push(await style(i));
    if (i === 0) { const [pressed] = await read(page); expect(pressed!.ink).toBeGreaterThanOrEqual(4.5); expect(pressed!.edge).toBeGreaterThanOrEqual(3); }
    await page.mouse.up();
    await page.mouse.move(0, 0);
    seen[i]!.push(await style(i + 2), await style(i + 4));
  }
  expect(seen[0]!.map((s) => s.opacity)).toEqual(['1', '1', '0.9', '0.8', '0.5', '1']);
  expect(seen[0]).toEqual(seen[1]);
  // aria-disabled shows no colour, whatever the tone.
  const [caution, error] = await Promise.all([4, 5].map((n) => page.locator('void-button').nth(n).evaluate((el) => { const s = getComputedStyle(el); return [s.backgroundColor, s.color, s.borderTopColor]; })));
  expect(caution).toEqual(error);
});

test('a count, a tag and the current search match have the same yellow in light mode, a bare dot and a switch keep the darker colour', async ({ page }) => {
  await open(page, LOOKS[0]!, `<void-button variant="filled" color="caution">Restart</void-button>
    <void-indicator color="caution" count="5"><span>Inbox</span></void-indicator>
    <void-indicator color="caution"><span>Inbox</span></void-indicator>
    <void-tags-input variant="filled"><span class="void-tags-input-tag" data-color="caution">Hold</span></void-tags-input>
    <void-switch color="caution" checked>Hold</void-switch>
    <pre data-void-log-text><mark aria-current="true">wind</mark></pre>`);
  await setScheme(page, 'light');
  const look = (selector: string, n = 0) => page.locator(selector).nth(n).evaluate((el) => {
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
    const paint = (c: string) => { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data].join(' '); };
    const s = getComputedStyle(el);
    return { fill: paint(s.backgroundColor), ink: paint(s.color) };
  });
  const button = await look('void-button');
  expect(button.ink).toBe('0 0 0 255');
  expect(await look('.void-indicator-dot')).toEqual(button);
  expect(await look('.void-tags-input-tag')).toEqual(button);
  expect(await look('mark')).toEqual(button);
  expect((await look('.void-indicator-dot', 1)).fill).toBe('101 81 24 255');
  expect((await look('.void-switch-track')).fill).toBe('101 81 24 255');
});

test('text with a type role keeps the text colour of the page in a notice or a badge that is not filled', async ({ page }) => {
  const roles = '<b data-void-type="value">12</b> <span data-void-type="body">Text</span> <code data-void-type="code">id</code> <void-identity>Name</void-identity>';
  await open(page, LOOKS[0]!, `<p id="page">${roles}</p>${['void-alert', 'void-banner', 'void-badge', 'void-button'].map((tag) => `<${tag} data-host>${roles}</${tag}>`).join('')}`);
  for (const scheme of ['dark', 'light'] as const) {
    await setScheme(page, scheme);
    const colours = (selector: string) => page.locator(`${selector} > :is([data-void-type], void-identity)`).evaluateAll((all) => all.map((el) => getComputedStyle(el).color));
    const expected = await colours('#page');
    expect(expected).toHaveLength(4);
    for (const tag of ['void-alert', 'void-banner', 'void-badge', 'void-button']) expect(await colours(tag), `${tag}, ${scheme}`).toEqual(expected);
  }
});
