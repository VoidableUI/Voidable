// SPDX-License-Identifier: MIT
//
// How big controls are drawn with the touch interface: every size of every control is 44px high. It is on where the main
// pointer is a finger, and anywhere with data-void-touch="on"; a laptop with a touch screen keeps the sizes of a mouse
// until then. data-void-touch="off" draws those sizes on a phone too. The area that takes a tap is touch-targets.spec.ts.
//
// The themes and skins come from the theme package's generated export list, so a new one is covered.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test as base, expect, load, settle, type Page } from '../helpers/test';
import { coarse, hitTarget, hybrid } from '../helpers/pointers';
import { hydrate } from '../../../packages/storybook/stories/reference/hydrate.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const DIST = join(ROOT, 'packages/theme/dist');
const { themes, skins } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { themes: string[]; skins: string[] };
type Look = { name: string; attrs: Record<string, string>; css: string[] };
const LOOKS: Look[] = [
  { name: 'no theme attribute', attrs: {}, css: [] },
  ...themes.map((t) => ({ name: `theme ${t}`, attrs: { 'data-void-theme': t }, css: [`themes/${t}.css`] })),
  ...skins.map((s) => ({ name: `skin ${s}`, attrs: { 'data-void-skin': s }, css: [`skins/${s}.css`] })),
  // The densest pair, and a density no theme ships.
  { name: 'skin slab on theme console', attrs: { 'data-void-theme': 'console', 'data-void-skin': 'slab' }, css: ['themes/console.css', 'skins/slab.css'] },
  { name: 'density 0.6', attrs: { style: '--void-density: 0.6' }, css: [] },
];
const SIZES = ['sm', 'md', 'lg'] as const;
type Size = (typeof SIZES)[number];
const ICON = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 8h12"/></svg>';
const OPTIONS = '<void-option value="a">One</void-option>';

/** Every control that stands in a line with a button: the markup at a size, and what is measured in it. */
const CONTROLS: Record<string, { html: (size: Size) => string; box?: string; square?: boolean }> = {
  button: { html: (s) => `<void-button size="${s}">Save</void-button>` },
  'filled button': { html: (s) => `<void-button size="${s}" variant="filled">Save</void-button>` },
  'link button': { html: (s) => `<void-button size="${s}"><a href="#a">Open</a></void-button>` },
  'icon button': { html: (s) => `<void-button size="${s}" variant="ghost" aria-label="More">${ICON}</void-button>`, square: true },
  input: { html: (s) => `<void-input size="${s}" aria-label="Name"></void-input>` },
  search: { html: (s) => `<void-input type="search" size="${s}" aria-label="Search"></void-input>` },
  'number input': { html: (s) => `<void-number-input size="${s}" aria-label="Count" value="1"></void-number-input>` },
  select: { html: (s) => `<void-select size="${s}" aria-label="Region"><select><option>One</option></select></void-select>` },
  combobox: { html: (s) => `<void-combobox size="${s}" aria-label="Find"><void-combobox-content>${OPTIONS}</void-combobox-content></void-combobox>` },
  multiselect: { html: (s) => `<void-multiselect size="${s}" aria-label="Pick"><void-multiselect-content>${OPTIONS}</void-multiselect-content></void-multiselect>` },
  'date picker': { html: (s) => `<void-date-picker size="${s}" aria-label="Day"></void-date-picker>` },
  'time picker': { html: (s) => `<void-time-picker size="${s}" aria-label="Time"></void-time-picker>` },
  'segmented control': { html: (s) => `<void-segmented-control size="${s}" value="a" aria-label="View"><void-segmented-control-item value="a">List</void-segmented-control-item><void-segmented-control-item value="b">Board</void-segmented-control-item></void-segmented-control>` },
  toggle: { html: (s) => `<void-toggle size="${s}" aria-label="Bold">B</void-toggle>`, square: true },
  pagination: { html: (s) => `<void-pagination size="${s}" total="3" value="1"></void-pagination>`, box: '.void-pagination-btn' },
  tabs: { html: (s) => `<void-tabs size="${s}" value="a"><void-tabs-list><void-tabs-trigger value="a">One</void-tabs-trigger><void-tabs-trigger value="b">Two</void-tabs-trigger></void-tabs-list><void-tabs-content value="a">x</void-tabs-content></void-tabs>`, box: 'void-tabs-trigger' },
  'segmented tabs': { html: (s) => `<void-tabs size="${s}" variant="segmented" value="a"><void-tabs-list><void-tabs-trigger value="a">One</void-tabs-trigger><void-tabs-trigger value="b">Two</void-tabs-trigger></void-tabs-list><void-tabs-content value="a">x</void-tabs-content></void-tabs>`, box: 'void-tabs-list' },
};

async function look(page: Page, l: Look): Promise<void> {
  await page.evaluate((attrs) => {
    const root = document.documentElement;
    for (const name of ['data-void-theme', 'data-void-skin', 'style']) root.removeAttribute(name);
    for (const [name, value] of Object.entries(attrs)) root.setAttribute(name, value);
  }, l.attrs);
}

async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate(async (h) => {
    document.body.innerHTML = h;
    await (window as any).__settle(document.body);
  }, html);
  await settle(page);
}

/** The page with every theme and skin loaded, and nothing in motion. */
async function start(page: Page): Promise<void> {
  await load(page, '/blank');
  for (const css of new Set(LOOKS.flatMap((l) => l.css))) await page.addStyleTag({ content: readFileSync(join(DIST, css), 'utf8') });
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important }' });
}

type Measured = Array<{ name: string; size: Size; width: number; height: number; square: boolean }>;

/** Every control at every size, by itself. */
async function measure(page: Page): Promise<Measured> {
  await mount(page, Object.entries(CONTROLS).flatMap(([name, c]) => SIZES.map((s) => `<div data-name="${name}" data-size="${s}" data-box="${c.box ?? ''}" ${c.square ? 'data-square' : ''} style="display: flex; align-items: flex-start; padding: 4px">${c.html(s)}</div>`)).join(''));
  return page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-name]')].map((cell) => {
    const r = (cell.dataset.box ? cell.querySelector(cell.dataset.box)! : cell.firstElementChild!).getBoundingClientRect();
    return { name: cell.dataset.name!, size: cell.dataset.size as Size, width: r.width, height: r.height, square: 'square' in cell.dataset };
  }));
}

/** The heights of the controls of one line, which holds one of each at one size. */
async function line(page: Page, size: Size): Promise<Record<string, number>> {
  await mount(page, `<div id="line" style="display: flex; align-items: center; gap: 8px; width: 4000px">${Object.entries(CONTROLS).map(([name, c]) => `<div data-name="${name}" data-box="${c.box ?? ''}">${c.html(size)}</div>`).join('')}</div>`);
  return page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>('[data-name]')].map((cell) => {
    const r = (cell.dataset.box ? cell.querySelector(cell.dataset.box)! : cell.firstElementChild!).getBoundingClientRect();
    return [cell.dataset.name!, Math.round(r.height * 100) / 100];
  })));
}

const near = (a: number, b: number) => Math.abs(a - b) <= 0.1;
/** What the density of a look makes of a size, where that is more than the least height. */
const at = (page: Page, size: Size) => page.evaluate((s) => {
  const probe = document.body.appendChild(document.createElement('div'));
  probe.style.height = `var(--void-control-height${s === 'md' ? '' : `-${s}`})`;
  const h = probe.getBoundingClientRect().height;
  probe.remove();
  return h;
}, size);

type Touch = 'on' | 'off' | null;
const touch = (page: Page, value: Touch) => page.evaluate((v) => {
  if (v === null) document.documentElement.removeAttribute('data-void-touch');
  else document.documentElement.setAttribute('data-void-touch', v);
}, value);
const steps = async (page: Page) => [await at(page, 'sm'), await at(page, 'md'), await at(page, 'lg')];

/** Where every size is 44px at least: the test function, and what the person chose. */
const DEVICES = [
  { name: 'ControlsAreDrawn44pxOnTouch', mixed: 'MixedLineHasOneHeightOnTouch', run: coarse, set: null },
  { name: 'TouchOnDrawsEverything44px, phone', mixed: 'TouchOnDrawsEverything44px, phone, a mixed line has one height', run: coarse, set: 'on' },
  { name: 'TouchOnDrawsEverything44px, touch laptop', mixed: 'TouchOnDrawsEverything44px, touch laptop, a mixed line has one height', run: hybrid, set: 'on' },
  { name: 'TouchOnDrawsEverything44px, mouse only', mixed: 'TouchOnDrawsEverything44px, mouse only, a mixed line has one height', run: base, set: 'on' },
] as const;

for (const { name, mixed, run, set } of DEVICES) {
  for (const l of LOOKS) {
    run(`${name}: ${l.name}`, async ({ page }) => {
      await start(page);
      await touch(page, set);
      await look(page, l);
      const [sm, md, lg] = await steps(page);
      const step = { sm, md, lg };
      for (const s of SIZES) expect(step[s], `the ${s} step`).toBeGreaterThanOrEqual(43.9);
      for (const m of await measure(page)) {
        const what = `${m.name}, ${m.size}: ${m.width}x${m.height}`;
        expect(near(m.height, step[m.size]), `${what}, the step is ${step[m.size]}`).toBe(true);
        if (m.square) expect(m.width, what).toBeGreaterThanOrEqual(43.9);
      }
    });

    run(`${mixed}: ${l.name}`, async ({ page }) => {
      await start(page);
      await touch(page, set);
      await look(page, l);
      for (const s of SIZES) {
        const heights = await line(page, s);
        expect(Math.max(...Object.values(heights)) - Math.min(...Object.values(heights)), `${s}: ${JSON.stringify(heights)}`).toBeLessThanOrEqual(0.1);
      }
    });
  }
}

/** To a tenth of a pixel, the steps and every control but the segmented tabs, whose tabs stay 44px high to be tapped, as for a mouse. */
async function sizesOfAMouse(page: Page): Promise<void> {
  for (const l of LOOKS) {
    await look(page, l);
    const probe = async () => ({ steps: (await steps(page)).map((h) => Math.round(h * 10) / 10), controls: (await measure(page)).filter((m) => m.name !== 'segmented tabs').map((m) => ({ ...m, width: Math.round(m.width * 10) / 10, height: Math.round(m.height * 10) / 10 })) });
    const drawn = await probe();
    // The page without any touch size at all, which is what a mouse gets.
    await page.evaluate(() => document.documentElement.setAttribute('data-hit-target', 'off'));
    const mouse = await probe();
    await page.evaluate(() => document.documentElement.removeAttribute('data-hit-target'));
    expect(drawn, l.name).toEqual(mouse);
    if (!Object.keys(l.attrs).length) expect(drawn.steps).toEqual([28, 36, 44]);
  }
}

hybrid('TouchLaptopIsUnchangedUntilSwitchedOn', async ({ page }) => {
  await start(page);
  await sizesOfAMouse(page);
  expect(await hitTarget(page), 'the areas are 44px').toBe(44);
  await look(page, LOOKS[0]);
  for (const [value, expected] of [['on', [44, 44, 44]], [null, [28, 36, 44]], ['off', [28, 36, 44]]] as const) {
    await touch(page, value);
    expect(await steps(page), String(value)).toEqual(expected);
  }
});

coarse('TouchOffKeepsMouseSizesOnAPhone', async ({ page }) => {
  await start(page);
  await touch(page, 'off');
  await sizesOfAMouse(page);
  await look(page, LOOKS[0]);
  await mount(page, '<div style="padding: 40px"><void-button size="sm">Save</void-button></div>');
  expect(await reach(page, 'void-button'), 'the area').toBeGreaterThanOrEqual(43);
});

base('data-void-touch="off" and other values change nothing without a touch screen', async ({ page }) => {
  await start(page);
  for (const value of ['off', '', 'auto']) {
    await page.evaluate((v) => document.documentElement.setAttribute('data-void-touch', v), value);
    expect(await steps(page), value).toEqual([28, 36, 44]);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--void-hit-target').trim())).toBe('0px');
  }
});

for (const { name, run } of [{ name: 'phone', run: coarse }, { name: 'touch laptop', run: hybrid }, { name: 'mouse only', run: base }]) {
  run(`data-hit-target="off" wins over data-void-touch="on", ${name}`, async ({ page }) => {
    await start(page);
    await touch(page, 'on');
    await page.evaluate(() => document.documentElement.setAttribute('data-hit-target', 'off'));
    expect(await steps(page)).toEqual([28, 36, 44]);
    await mount(page, '<div style="padding: 40px"><void-checkbox aria-label="a"></void-checkbox></div>');
    expect(await reach(page, 'void-checkbox')).toBeLessThan(30);
  });
}

/** How high the area of an element is through its middle. */
const reach = (page: Page, selector: string) => page.evaluate((sel) => {
  const el = document.querySelector(sel)!;
  const r = el.getBoundingClientRect();
  const mine = (y: number) => { const hit = document.elementFromPoint(r.left + r.width / 2, y); return hit === el || el.contains(hit); };
  const middle = r.top + r.height / 2;
  let [up, down] = [0, 0];
  while (up < 60 && mine(middle - up - 0.5)) up += 0.5;
  while (down < 60 && mine(middle + down + 0.5)) down += 0.5;
  return up + down;
}, selector);

// The rule through the tokens, in WebKit too, which cannot imitate the pointers of a laptop.
coarse('the least height follows --void-hit-target and --void-touch-height in every engine', async ({ page }) => {
  await start(page);
  for (const [hit, height, expected] of [['', '', [44, 44, 44]], ['', '2.5rem', [40, 40, 44]], ['', '0px', [28, 36, 44]], ['3rem', '', [48, 48, 48]], ['0px', '', [28, 36, 44]], ['0px', '2.5rem', [28, 36, 44]]] as const) {
    await page.evaluate(([h, t]) => {
      const { style } = document.documentElement;
      style.setProperty('--void-hit-target', h);
      style.setProperty('--void-touch-height', t);
    }, [hit, height]);
    expect(await steps(page), `${hit} ${height}`).toEqual(expected);
  }
});

coarse('data-hit-target="off" draws the sizes a mouse gets', async ({ page }) => {
  await start(page);
  await page.evaluate(() => document.documentElement.setAttribute('data-hit-target', 'off'));
  expect(await steps(page)).toEqual([28, 36, 44]);
});

// ── The base text size of the application ──

// 44px is the size of a finger: a smaller base text size does not make it smaller, a larger one makes it larger.
for (const { name, run, set } of DEVICES) {
  for (const [text, least] of [[14, 44], [16, 44], [20, 55]] as const) {
    run(`${name}: ${least}px with a base text size of ${text}px`, async ({ page }) => {
      await start(page);
      await page.addStyleTag({ content: `html { font-size: ${text}px }` });
      await touch(page, set);
      expect(await hitTarget(page)).toBe(least);
      expect(await steps(page)).toEqual([least, least, least]);
      for (const m of await measure(page)) expect(near(m.height, least), `${m.name}, ${m.size}: ${m.width}x${m.height}`).toBe(true);
      await mount(page, '<void-nav-bar aria-label="Main"><void-nav-links><a href="#a" aria-current="page">Home</a><a href="#b">Team</a></void-nav-links></void-nav-bar><div style="padding: 60px"><void-checkbox aria-label="a"></void-checkbox></div>');
      expect(await page.locator('void-nav-links > a').first().evaluate((el) => el.getBoundingClientRect().height), 'a menu link in a row').toBeCloseTo(least, 1);
      // Hit-testing rounds at both ends of an area.
      const area = await reach(page, 'void-checkbox');
      expect(area, 'the area of a checkbox').toBeGreaterThanOrEqual(least - 1);
      expect(area, 'the area of a checkbox').toBeLessThanOrEqual(least + 1);
    });
  }
}

base('a base text size of 14px: both ways to switch the touch sizes off still do', async ({ page }) => {
  await start(page);
  await page.addStyleTag({ content: 'html { font-size: 14px }' });
  await touch(page, 'on');
  expect(await steps(page)).toEqual([44, 44, 44]);
  await page.evaluate(() => document.documentElement.setAttribute('data-hit-target', 'off'));
  expect(await steps(page)).toEqual([24.5, 31.5, 38.5]);
  await page.evaluate(() => { document.documentElement.removeAttribute('data-hit-target'); document.documentElement.style.setProperty('--void-hit-target', '0px'); });
  expect(await steps(page)).toEqual([24.5, 31.5, 38.5]);
});

// ── Switching while the page is open ──

for (const { name, run } of [{ name: 'mouse only', run: base }, { name: 'touch laptop', run: hybrid }, { name: 'phone', run: coarse }]) {
  run(`SwitchingKeepsFocusScrollAndOpenDialogs, ${name}`, async ({ page }) => {
    await start(page);
    const rows = (id: string, n: number) => Array.from({ length: n }, (_, i) => `<p style="margin: 0"><void-button size="sm" id="${id}-${i}">Row ${i}</void-button></p>`).join('');
    await mount(page, `<div id="box" style="height: 200px; overflow: auto">${rows('box', 40)}</div>${rows('page', 60)}
      <void-dialog id="dialog"><void-dialog-title>Edit</void-dialog-title><void-input id="field" aria-label="Name" value="Svalbard"></void-input>
      <void-select id="select" aria-label="Region"><select><option>One</option><option>Two</option></select></void-select></void-dialog>`);
    const [first, second]: Touch[] = name === 'phone' ? ['off', 'on'] : ['on', 'off'];
    const state = () => page.evaluate(() => ({ page: Math.round(window.scrollY), box: Math.round(document.getElementById('box')!.scrollTop) }));

    // A page and a box in it that are scrolled. The rows above grow or shrink; a browser may move the position with
    // them (scroll anchoring) or keep the distance, and never goes further than the rows did.
    await page.evaluate(() => { document.getElementById('box')!.scrollTop = 300; window.scrollTo(0, 700); });
    await page.evaluate(() => document.getElementById('page-22')!.focus({ preventScroll: true }));
    await settle(page);
    const before = await state();
    expect(before).toEqual({ page: 700, box: 300 });
    for (const value of [first, second, first]) {
      await touch(page, value);
      await settle(page);
      expect(await at(page, 'sm'), 'the sizes change at once').toBe(value === 'on' ? 44 : 28);
      expect(await page.evaluate(() => document.activeElement?.id)).toBe('page-22');
      const now = await state();
      for (const which of ['page', 'box'] as const) {
        expect(now[which], `${value}: ${which}`).toBeGreaterThanOrEqual(before[which] * (28 / 44) - 2);
        expect(now[which], `${value}: ${which}`).toBeLessThanOrEqual(before[which] * (44 / 28) + 2);
      }
    }

    // An open dialog, the text in its field and the focus and selection in it.
    await page.evaluate(() => { (document.getElementById('dialog') as any).open = true; });
    await settle(page);
    const input = page.locator('#field input');
    await input.focus();
    await input.evaluate((el: HTMLInputElement) => el.setSelectionRange(2, 5));
    for (const value of [second, first]) {
      await touch(page, value);
      await settle(page);
      expect(await page.evaluate(() => {
        const field = document.querySelector<HTMLInputElement>('#field input')!;
        return { open: (document.getElementById('dialog') as any).open, focus: document.activeElement === field, value: field.value, selection: [field.selectionStart, field.selectionEnd] };
      })).toEqual({ open: true, focus: true, value: 'Svalbard', selection: [2, 5] });
      await expect(input).toBeVisible();
    }
  });

  run(`switching keeps a menu and a popover open and at their buttons, ${name}`, async ({ page }) => {
    await start(page);
    await mount(page, `<div style="padding: 60px"><void-dropdown-menu id="menu"><void-dropdown-menu-trigger><void-button size="sm">Menu</void-button></void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item>One</void-dropdown-menu-item><void-dropdown-menu-item>Two</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu></div>`);
    await page.locator('#menu void-button').click();
    await expect(page.locator('#menu void-dropdown-menu-item').first()).toBeVisible();
    const gap = () => page.evaluate(() => document.querySelector('#menu void-dropdown-menu-content')!.getBoundingClientRect().top - document.querySelector('#menu void-button')!.getBoundingClientRect().bottom);
    const before = await gap();
    for (const value of ['on', 'off'] as const) {
      await touch(page, value);
      await settle(page);
      await expect(page.locator('#menu void-dropdown-menu-item').first()).toBeVisible();
      await expect.poll(async () => Math.abs((await gap()) - before), value).toBeLessThanOrEqual(1);
    }
  });
}

// The complete example of the theming guide, as a reader would copy it.
const GUIDE = readFileSync(join(ROOT, 'docs/src/content/docs/getting-started/theming.mdx'), 'utf8');
const EXAMPLE = GUIDE.slice(GUIDE.indexOf('### A switch in your settings')).match(/```html\n([\s\S]*?)```/)![1];

for (const { name, run, first } of [{ name: 'mouse only', run: base, first: false }, { name: 'phone', run: coarse, first: true }]) {
  run(`the switch of the guide: chosen, saved by the server, set before the first paint, and it stays where it is, ${name}`, async ({ page }) => {
    // More of a page above and below the switch, so that switching has something to move.
    const filler = `<void-rows>${'<void-row><void-row-text><span>Row</span></void-row-text><void-button size="sm">Open</void-button></void-row>'.repeat(20)}</void-rows>`;
    const html = EXAMPLE.replace('/voidable/void.css', '/build/theme.css').replace('/voidable/voidable.js', '/build/ui.js')
      .replace('</void-page-head>', `</void-page-head>${filler}`).replace('</void-page>', `${filler}</void-page>`)
      .replace('</head>', '<script>addEventListener("DOMContentLoaded", () => { window.early = document.documentElement.dataset.voidTouch; })</script></head>');
    // The application: it saves what the page sends, and writes the saved choice, or no attribute, into the page.
    let saved: string | undefined;
    const ATTRIBUTE = ' data-void-touch="on"';
    expect(html).toContain(`<html lang="en"${ATTRIBUTE}>`);
    await page.route('**/settings-example', (route) =>
      route.fulfill({ contentType: 'text/html', body: html.replace(`<html lang="en"${ATTRIBUTE}>`, `<html lang="en"${saved ? ` data-void-touch="${saved}"` : ''}>`) }));
    await page.route('**/settings', (route) => {
      expect(route.request().method()).toBe('PATCH');
      saved = route.request().postDataJSON().touch;
      return route.fulfill({ status: 204 });
    });
    await page.goto('/settings-example');
    const control = page.locator('#touch');
    const checked = () => control.evaluate((el: any) => el.checked);
    await expect.poll(checked).toBe(first);
    await page.waitForFunction(() => document.fonts.status === 'loaded');
    await control.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const top = () => control.evaluate((el) => el.getBoundingClientRect().top);
    const before = await top();

    for (const value of [!first, first, !first]) {
      await control.click();
      await expect.poll(checked).toBe(value);
      expect(await at(page, 'sm')).toBe(value ? 44 : 28);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      expect(Math.abs((await top()) - before), 'the switch stays under the pointer').toBeLessThanOrEqual(2);
      expect(await page.evaluate(() => document.activeElement?.closest('#touch') !== null)).toBe(true);
    }
    await expect.poll(() => saved).toBe(first ? 'off' : 'on');
    await page.reload();
    expect(await page.evaluate(() => (window as any).early)).toBe(first ? 'off' : 'on');
    await expect.poll(checked).toBe(!first);
  });
}

base('MouseSizesStayTheSame: without a touch screen a control is as high as its density says', async ({ page }) => {
  await start(page);
  const density: Record<string, number> = { console: 0.8, dune: 1.12, orbit: 0.95, capsule: 1.05, paper: 1.04 };
  for (const l of LOOKS.filter((l) => Object.keys(l.attrs).length < 2)) {
    await look(page, l);
    const d = l.attrs.style ? 0.6 : density[l.attrs['data-void-theme']] ?? 1;
    const slab = l.attrs['data-void-skin'] === 'slab';
    const steps = slab ? [26, 32, 40] : [28, 36, 44];
    for (const [i, s] of SIZES.entries()) expect(await at(page, s), `${l.name}, ${s}`).toBeCloseTo(steps[i] * d, 1);
    for (const m of await measure(page)) {
      // The segmented ones assume an edge of 1px, and Slab's is 2px.
      if (slab && m.name.startsWith('segmented')) continue;
      // Up to 32px the line of text in a control can be higher than the step, by an amount of the engine's own;
      // the text of a large one is bigger.
      const step = steps[SIZES.indexOf(m.size)] * d;
      if (step <= 32 && m.height > step && m.height <= (m.size === 'lg' ? 34 : 33)) continue;
      expect(near(m.height, step), `${l.name}: ${m.name}, ${m.size} is ${m.height}`).toBe(true);
    }
  }
});

// ── Tap areas ──

const small = (n: string) => `<void-button size="sm">${n}</void-button>`;
const icon = (n: string) => `<void-button size="sm" variant="ghost" aria-label="${n}">${ICON}</void-button>`;
const actions = `${small('Open')}${small('Pause')}${small('Reschedule')}${icon('More')}`;
const PLACES: Array<[string, string, string]> = [
  ['row actions of a stacked table', `<void-table stack="always" aria-label="Stations"><table><thead><tr><th data-stack="title">Station</th><th data-stack="actions">Actions</th></tr></thead><tbody><tr><td>Svalbard</td><td>${actions}</td></tr><tr><td>Troll</td><td><void-actions>${actions}</void-actions></td></tr></tbody></table></void-table>`, 'void-button'],
  ['pagination', '<void-pagination total="20" value="6"></void-pagination>', '.void-pagination-btn'],
  ['a toolbar', `<void-toolbar label="Tools">${icon('a')}${icon('b')}<void-toggle size="sm" aria-label="c">c</void-toggle>${small('Open')}${small('Pause')}${icon('d')}${icon('e')}${icon('f')}</void-toolbar>`, 'void-button, void-toggle'],
  ['the actions of an alert', `<void-alert color="warning"><void-alert-description>The link is down.</void-alert-description><void-alert-close><button type="button" aria-label="Dismiss">x</button></void-alert-close><void-alert-actions>${small('Retry')}${small('Use the backup link')}${small('Details')}${icon('More')}</void-alert-actions></void-alert>`, 'void-alert-actions > void-button, void-alert-close > button'],
  ['a segmented control', '<void-segmented-control value="a" aria-label="View"><void-segmented-control-item value="a">List</void-segmented-control-item><void-segmented-control-item value="b">Board</void-segmented-control-item></void-segmented-control>', 'void-segmented-control-item'],
];

// Drawn 44px high, and drawn as for a mouse with areas of 44px. Small buttons that wrap onto two rows 8px apart are 36px
// from row to row, so there an area is as high as that and no more.
const TAPS = [
  { name: 'phone', run: coarse, set: null, least: 44 },
  { name: 'phone, off', run: coarse, set: 'off', least: 28 },
  { name: 'touch laptop', run: hybrid, set: null, least: 28 },
  { name: 'touch laptop, on', run: hybrid, set: 'on', least: 44 },
  { name: 'mouse only, on', run: base, set: 'on', least: 44 },
] as const;
for (const { name, run, set, least } of TAPS) {
  run.describe(`TapAreasDoNotOverlap, ${name}`, () => {
    for (const [place, html, selector] of PLACES) {
      run(place, async ({ page }) => {
        await start(page);
        await touch(page, set);
        await mount(page, `<div style="padding: 40px 0 40px 16px; width: 358px">${html}</div>`);
        const found = await page.evaluate((sel) => [...document.querySelectorAll(sel)].map((el) => {
          const r = el.getBoundingClientRect();
          const mine = (x: number, y: number) => {
            const hit = document.elementFromPoint(x, y);
            return hit === el || el.contains(hit);
          };
          let stolen = 0;
          for (let x = 4; x < r.width - 4; x += 2) for (let y = 1; y < r.height - 1; y += 2) if (!mine(r.left + x, r.top + y)) stolen++;
          const [cx, cy] = [r.left + r.width / 2, r.top + r.height / 2];
          let [up, down] = [0, 0];
          while (up < 60 && mine(cx, cy - up - 0.5)) up += 0.5;
          while (down < 60 && mine(cx, cy + down + 0.5)) down += 0.5;
          return { name: el.textContent || el.getAttribute('aria-label'), stolen, height: up + down };
        }), selector);
        expect(found.length).toBeGreaterThan(1);
        for (const f of found) {
          expect(f.stolen, `${f.name}: ${JSON.stringify(found)}`).toBe(0);
          // Hit-testing rounds at both ends of an area.
          const wraps = place === 'the actions of an alert' && least === 28;
          expect(f.height, `${f.name}: ${JSON.stringify(found)}`).toBeGreaterThanOrEqual(wraps ? 35 : 43);
        }
      });
    }
  });
}

// ── The reference screens ──

const REFERENCE = join(ROOT, 'packages/storybook/stories/reference');
const read = (name: string) => readFileSync(join(REFERENCE, `${name}.html`), 'utf8').replaceAll('"media/', '"/files/image.png?m=');
const SCREENS = ['overview', 'table', 'form', 'settings', 'chat', 'empty', 'live', 'overlays'];

/** The controls that stick out of the page, and how far the page scrolls sideways. */
const leaves = (page: Page) => page.evaluate(() => {
  const width = document.documentElement.clientWidth;
  const scrolls = (el: Element) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return true;
    return false;
  };
  const past = [...document.querySelectorAll('void-button, void-input, void-select, void-segmented-control, void-toggle, .void-pagination-btn, void-number-input')]
    .filter((el) => el.checkVisibility() && !scrolls(el))
    .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.right > width + 0.5 || r.left < -0.5); })
    .map((el) => `${el.localName} "${el.textContent?.trim().slice(0, 20)}"`);
  return { past, page: document.documentElement.scrollWidth - width };
});

const NARROW = [
  { name: 'NothingLeavesThePageOnTouch', run: coarse, set: null, widths: [390, 360] },
  { name: 'NothingLeavesThePageOnTouch, mouse only, on', run: base, set: 'on', widths: [360] },
] as const;

// Longer texts than the reference screens have: a bar gives way by itself, whatever is in it.
const BARS: Array<[string, string]> = [
  ['long buttons', `<strong># ground-ops</strong><void-spacer></void-spacer>${small('Rename channel')}${small('Archive channel')}${small('Invite people')}`],
  ['a long title', `<strong># ground-operations-and-shift-handover for the northern stations</strong><void-spacer></void-spacer>${small('Rename')}${small('Archive')}${small('Invite people')}`],
  ['a title and a caption', `<strong># ground-ops</strong><span data-void-type="caption">Shift handover and anything that needs a second pair of eyes</span><void-spacer></void-spacer>${small('Rename')}${small('Invite people')}`],
];

for (const { name, run, set, widths } of NARROW) {
  for (const width of widths) {
    for (const screen of SCREENS) {
      run(`${name}: ${screen} at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 844 });
        await start(page);
        await touch(page, set);
        const own = ['chat', 'overlays'].includes(screen);
        await mount(page, own ? read(screen) : `<void-shell>${read('nav')}${read(screen)}</void-shell>`);
        await page.evaluate(`(${hydrate.toString()})()`);
        for (const l of LOOKS) {
          await look(page, l);
          await settle(page);
          expect(await leaves(page), l.name).toEqual({ past: [], page: 0 });
        }
      });
    }
  }

  for (const [what, html] of BARS) {
    run(`${name}: a bar with ${what} at 360px`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 844 });
      await start(page);
      await touch(page, set);
      await mount(page, `<void-nav-bar aria-label="Channel">${html}</void-nav-bar>`);
      for (const l of LOOKS) {
        await look(page, l);
        await settle(page);
        expect(await leaves(page), l.name).toEqual({ past: [], page: 0 });
        const { title, buttons, start: from, end } = await page.evaluate(() => {
          const bar = document.querySelector('void-nav-bar')!;
          const box = (el: Element) => { const { left, right, top, bottom } = el.getBoundingClientRect(); return { left, right, top, bottom }; };
          const { paddingLeft, paddingRight } = getComputedStyle(bar);
          return { title: box(bar.querySelector('strong')!), buttons: [...bar.querySelectorAll('void-button')].map(box), start: box(bar).left + parseFloat(paddingLeft), end: box(bar).right - parseFloat(paddingRight) };
        });
        expect(title.left, `${l.name}: the title is at the start`).toBeCloseTo(from, 0);
        // The last button of every row ends where the bar's content does, and no two boxes meet.
        for (const b of buttons) {
          const row = buttons.filter((o) => Math.abs(o.top - b.top) < 1);
          expect(Math.max(...row.map((o) => o.right)), `${l.name}: the buttons are at the end`).toBeCloseTo(end, 0);
          for (const o of [title, ...buttons]) {
            if (o === b) continue;
            expect(b.left < o.right && o.left < b.right && b.top < o.bottom && o.top < b.bottom, `${l.name}: ${JSON.stringify([b, o])}`).toBe(false);
          }
        }
      }
    });
  }
}
