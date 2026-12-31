// SPDX-License-Identifier: MIT
//
// A menu in a row (void-nav-links in a bar, and in the row a sidebar becomes on a narrow screen): the link to the
// current page has no box, only brighter text and a line on the bottom edge of the bar, as wide as what the link
// holds. In a sidebar beside the page it keeps its fill and the line at its start. With the touch interface a link in a row
// is drawn 44px high, and the icon of the current link has the colour of the line everywhere.
//
// Where the line is, is read from painted pixels: it is drawn by a pseudo-element, whose place no API gives.
import { test, expect, load, settle, type Page } from '../helpers/test';

const THEMES = ['void', 'dune', 'console', 'orbit', 'capsule', 'aurora', 'iris', 'paper'];
const SKINS = ['none', 'loft', 'slab'];

const ICON = '<svg class="icon" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="4" aria-hidden="true"><path d="M2 8h12"/></svg>';
const LINKS = `
  <a id="one" href="#a" aria-current="page">${ICON}<span>Overview</span><void-badge id="count">5</void-badge></a>
  <a id="two" href="#b">${ICON}<span>Stations</span></a>
  <a id="three" href="#c"><span>Settings</span></a>`;
const side = `
  <void-shell nav="side"><void-sidebar id="frame"><void-brand><a href="#home">Brand</a></void-brand>
    <void-nav-links id="links">${LINKS}</void-nav-links></void-sidebar><main><void-page><p>Content</p></void-page></main></void-shell>`;
const bar = (links = 'id="links"', attrs = '') => `
  <void-shell><void-nav-bar id="frame" ${attrs}><void-brand><a href="#home">Brand</a></void-brand>
    <void-nav-links ${links}>${LINKS}</void-nav-links></void-nav-bar><main><void-page><p>Content</p></void-page></main></void-shell>`;

type Look = { theme?: string; skin?: string; scheme?: string; dir?: string; narrow?: string };
async function look(page: Page, { theme = 'aurora', skin = 'none', scheme = 'dark', dir = 'ltr', narrow }: Look = {}) {
  await page.evaluate(([theme, skin, scheme, dir, narrow]) => {
    const root = document.documentElement;
    root.setAttribute('data-void-theme', theme!);
    root.setAttribute('data-theme', scheme!);
    root.setAttribute('dir', dir!);
    if (skin === 'none') root.removeAttribute('data-void-skin');
    else root.setAttribute('data-void-skin', skin!);
    if (narrow) root.setAttribute('data-void-narrow', narrow);
  }, [theme, skin, scheme, dir, narrow] as const);
}

/** Puts the markup on a page that has every theme and skin loaded and no transitions. */
async function mount(page: Page, html: string, width: number, as: Look = {}) {
  await page.setViewportSize({ width, height: 800 });
  // Once per test: the stylesheets take longer than everything else.
  if (!page.url().endsWith('/blank')) {
    await load(page, '/blank');
    for (const name of [...THEMES, 'loft', 'slab']) await page.addStyleTag({ url: `/build/${name}.css` });
    await page.addStyleTag({ content: 'body { margin: 0 } *, *::before, *::after { transition: none !important }' });
  }
  await page.evaluate(() => { for (const name of ['data-void-narrow', 'data-hit-target', 'data-void-touch']) document.documentElement.removeAttribute(name); document.body.removeAttribute('style'); });
  await look(page, as);
  await page.evaluate((h) => { document.body.innerHTML = h; }, html);
  await settle(page);
}

/**
 * Where the current link's line is painted, against its own box, what it holds and the frame's inner bottom edge.
 * `bottom` is the box of the line's colour under the text; `start` and `end` count its pixels at the link's sides.
 */
async function line(page: Page, link = '#one') {
  // Not animations: 'disabled': Firefox then draws the row as if it were scrolled, with its start faded.
  const shot = (await page.screenshot()).toString('base64');
  return page.evaluate(async ([b64, sel]) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }));
    const ctx = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height }).getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bitmap, 0, 0);
    // Read once: a read per pixel takes WebKit minutes.
    const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    const scale = bitmap.width / innerWidth;
    const a = document.querySelector<HTMLElement>(sel!)!;
    const probe = document.createElement('div');
    const forced = matchMedia('(forced-colors: active)').matches;
    probe.style.cssText = `position: fixed; forced-color-adjust: none; background: ${forced ? 'Highlight' : 'var(--void-item-border-selected)'}`;
    a.parentElement!.append(probe);
    const one = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!;
    // Highlight may be translucent: painted over the canvas colour.
    if (forced) { const back = document.createElement('div'); back.style.cssText = 'forced-color-adjust: none; background: Canvas'; probe.append(back); one.fillStyle = getComputedStyle(back).backgroundColor; one.fillRect(0, 0, 1, 1); }
    one.fillStyle = getComputedStyle(probe).backgroundColor;
    one.fillRect(0, 0, 1, 1);
    const want = one.getImageData(0, 0, 1, 1).data;
    probe.remove();
    const is = (x: number, y: number) => {
      const at = (Math.floor(y * scale) * bitmap.width + Math.floor(x * scale)) * 4;
      return [0, 1, 2].every((i) => Math.abs(data[at + i]! - want[i]!) <= 12);
    };
    const box = a.getBoundingClientRect();
    const kids = [...a.children].map((c) => c.getBoundingClientRect());
    const content = { left: Math.min(...kids.map((k) => k.left)), right: Math.max(...kids.map((k) => k.right)), bottom: Math.max(...kids.map((k) => k.bottom)) };
    const frame = document.querySelector('#frame')!;
    const edge = frame.getBoundingClientRect().bottom - parseFloat(getComputedStyle(frame).borderBottomWidth);
    const found = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
    for (let y = Math.ceil(content.bottom); y < edge + 8; y++) for (let x = Math.max(0, Math.floor(box.left) - 20); x < Math.min(innerWidth, box.right + 20); x++) {
      if (!is(x + 0.5, y + 0.5)) continue;
      found.left = Math.min(found.left, x); found.right = Math.max(found.right, x + 1);
      found.top = Math.min(found.top, y); found.bottom = Math.max(found.bottom, y + 1);
    }
    // The middle half of the height, so that neither the line at the bottom nor a rounded corner counts.
    const column = (x: number) => { let n = 0; for (let y = box.top + box.height / 4; y < box.bottom - box.height / 4; y++) if (is(x, y)) n++; return n; };
    const [l, r] = [Math.max(column(box.left + 0.5), column(box.left + 1.5)), Math.max(column(box.right - 0.5), column(box.right - 1.5))];
    const rtl = getComputedStyle(a).direction === 'rtl';
    return { found, content, box: { top: box.top, bottom: box.bottom, height: box.height }, edge, start: rtl ? r : l, end: rtl ? l : r };
  }, [shot, link] as const);
}

type Line = Awaited<ReturnType<typeof line>>;
/** The line lies on the bottom edge of the bar, as wide as what the link holds, and nothing is at the link's sides. */
function expectUnder(l: Line, at = '') {
  const why = `${at} ${JSON.stringify(l)}`;
  expect(Math.abs(l.found.left - l.content.left), why).toBeLessThanOrEqual(1);
  expect(Math.abs(l.found.right - l.content.right), why).toBeLessThanOrEqual(1);
  expect(Math.abs(l.found.bottom - l.edge), why).toBeLessThanOrEqual(1);
  expect(l.found.bottom - l.found.top, why).toBeGreaterThanOrEqual(2);
  expect(l.found.bottom - l.found.top, why).toBeLessThanOrEqual(4);
  expect([l.start, l.end], why).toEqual([0, 0]);
}

const ROWS: [string, string, number][] = [['the bar', bar(), 1440], ['the bar at 390px', bar(), 390], ['the row of a sidebar', side, 390]];

for (const dir of ['ltr', 'rtl']) {
  test(`NarrowSidebarLineAtBottom, ${dir}`, async ({ page }) => {
    await mount(page, side, 390, { dir });
    expectUnder(await line(page));
  });

  test(`WideSidebarLineAtStart, ${dir}`, async ({ page }) => {
    await mount(page, side, 1440, { dir });
    const l = await line(page);
    expect(l.start, JSON.stringify(l)).toBeGreaterThan(10);
    expect(l.end).toBe(0);
    expect(await page.locator('#one').evaluate((a) => getComputedStyle(a).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  });

  test(`CurrentLinkLineIsAsWideAsItsContent, ${dir}`, async ({ page }) => {
    for (const [name, html, width] of ROWS) {
      await mount(page, html, width, { dir });
      expectUnder(await line(page), name);
    }
  });
}

test('a vertical menu outside the narrow row keeps the line at its start', async ({ page }) => {
  for (const width of [390, 1440]) {
    await mount(page, `<div id="frame"><void-nav-links orientation="vertical">${LINKS}</void-nav-links></div>`, width);
    expect((await line(page)).start).toBeGreaterThan(10);
    // A sidebar that no shell turns into a bar.
    await mount(page, `<void-sidebar id="frame"><void-nav-links>${LINKS}</void-nav-links></void-sidebar>`, width);
    expect((await line(page)).start).toBeGreaterThan(10);
  }
});

test('the row follows data-void-narrow', async ({ page }) => {
  await mount(page, side, 1000, { narrow: 'lg' });
  expectUnder(await line(page), 'lg at 1000px');
  await mount(page, side, 500, { narrow: 'sm' });
  expectUnder(await line(page), 'sm at 500px');
  await mount(page, side, 700, { narrow: 'sm' });
  expect((await line(page)).start, 'sm at 700px').toBeGreaterThan(10);
  await mount(page, side, 390, { narrow: 'off' });
  expect((await line(page)).start, 'off at 390px').toBeGreaterThan(10);
});

test('CurrentLinkInARowHasNoBox: at rest, on hover and after a click, in every theme and skin', async ({ page }) => {
  for (const [name, html, width] of ROWS) {
    await mount(page, html, width);
    const boxes = async (state: string) => {
      const problems: string[] = [];
      for (const skin of SKINS) for (const theme of THEMES) for (const scheme of ['dark', 'light']) {
        await look(page, { theme, skin, scheme });
        problems.push(...await page.evaluate(() => [...document.querySelectorAll('#links > a')].flatMap((a) => {
          const s = getComputedStyle(a);
          return s.backgroundColor === 'rgba(0, 0, 0, 0)' && s.backgroundImage === 'none' && s.boxShadow === 'none' && s.borderBlockEndWidth === '0px' && s.borderInlineStartWidth === '0px' ? [] : [`${a.id}: ${s.backgroundColor}, ${s.boxShadow}, ${s.borderWidth}`];
        })).then((all) => all.map((p) => `${name}, ${state}, ${theme}, ${skin}, ${scheme}: ${p}`)));
      }
      return problems;
    };
    expect(await boxes('at rest')).toEqual([]);
    await page.locator('#one').hover();
    expect(await boxes('hover on the current link')).toEqual([]);
    await page.locator('#two').hover();
    expect(await boxes('hover on another link')).toEqual([]);
    await page.locator('#two').click();
    expect(await boxes('after a click')).toEqual([]);
  }
});

test('the current link of a row and its line keep their contrast, in every theme and skin, on the page, over a picture and on glass', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  const surfaces: [string, string, string][] = [
    ['the bar', bar(), ''],
    ['the row of a sidebar', side, ''],
    ['over a white picture', bar('id="links"', 'data-void-surface="media"'), 'white'],
    ['on glass over white', bar('id="links"', 'data-void-surface="glass"'), 'white'],
    ['on glass over black', bar('id="links"', 'data-void-surface="glass"'), 'black'],
  ];
  const problems: string[] = [];
  for (const [name, html, behind] of surfaces) {
    await mount(page, html, name.includes('sidebar') ? 390 : 1440);
    for (const skin of SKINS) for (const theme of THEMES) for (const scheme of ['dark', 'light']) {
      await look(page, { theme, skin, scheme });
      problems.push(...await page.evaluate(([behind]) => {
        const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
        const paint = (...layers: string[]) => {
          ctx.clearRect(0, 0, 1, 1);
          for (const c of layers) { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); }
          const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
          return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
        };
        const ratio = (x: number, y: number) => (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
        const a = document.querySelector('#one')!;
        const frame = document.querySelector('#frame')!;
        const probe = Object.assign(document.createElement('i'), { style: 'background: var(--void-color-bg)' });
        frame.append(probe);
        // Over a picture the bar has the scrim as its ground, which is what --void-color-bg is there.
        const ground = [getComputedStyle(document.querySelector('void-shell')!).backgroundColor, ...(behind ? [behind] : []), getComputedStyle(probe).backgroundColor];
        probe.remove();
        const on = (colour: string) => ratio(paint(...ground, colour), paint(...ground));
        const found: [string, number, number][] = [
          ['text', on(getComputedStyle(a).color), 4.5],
          ['line', on(getComputedStyle(a, '::before').borderBlockEndColor), 3],
          ['icon', on(getComputedStyle(a.querySelector('svg')!).color), 3],
        ];
        return found.filter(([, r, least]) => r < least).map(([what, r]) => `${what} ${r.toFixed(2)}`);
      }, [behind] as const).then((all) => all.map((p) => `${name}, ${theme}, ${skin}, ${scheme}: ${p}`)));
    }
  }
  expect(problems).toEqual([]);
});

test('NothingMovesWhenTheCurrentLinkChanges', async ({ page }) => {
  for (const forced of [false, true]) {
    if (forced) await page.emulateMedia({ forcedColors: 'active' });
    for (const [name, html, width] of ROWS) for (const skin of SKINS) {
      await mount(page, html, width, { skin });
      // Where a row that is wider than the screen is scrolled to does not count: it scrolls to the current link by design.
      const rects = () => page.evaluate(() => {
        const row = document.querySelector('#links')!;
        return [...document.querySelectorAll('#frame, #links, #links > a, #links > a > *')].map((e) => { const r = e.getBoundingClientRect(); return [r.x + (e.closest('#links > a') ? row.scrollLeft : 0), r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10); });
      });
      const before = await rects();
      await page.evaluate(() => { document.querySelector('#one')!.removeAttribute('aria-current'); document.querySelector('#two')!.setAttribute('aria-current', 'page'); });
      await settle(page);
      expect(await rects(), `${name}, ${skin}, forced colours ${forced}`).toEqual(before);
    }
  }
});

test('an application that sets the surface token gets a filled link, and an icon in the colour of its text', async ({ page }) => {
  for (const [name, html, width] of [...ROWS, ['the sidebar', side, 1440] as const]) {
    await mount(page, html, width);
    const colours = () => page.locator('#one').evaluate((a) => ({ fill: getComputedStyle(a).backgroundColor, text: getComputedStyle(a).color, icon: getComputedStyle(a.querySelector('svg')!).color }));
    const set = (css: string) => page.evaluate((c) => { document.body.style.cssText = c; }, css);
    await set('--void-nav-links-item-surface-selected: rgb(200, 220, 255); --void-nav-links-item-ink-selected: rgb(0, 0, 90)');
    expect(await colours(), name).toMatchObject({ fill: 'rgb(200, 220, 255)', text: 'rgb(0, 0, 90)' });
    const same = async (at: string) => {
      const [text, icon] = await page.locator('#one').evaluate((a) => [a, a.querySelector('svg')!].map((e) => {
        const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!;
        ctx.fillStyle = getComputedStyle(e).color;
        ctx.fillRect(0, 0, 1, 1);
        return [...ctx.getImageData(0, 0, 1, 1).data];
      }));
      expect(icon, `${name}, ${at}`).toEqual(text);
    };
    await same('both tokens');
    await set('--void-nav-links-item-ink-selected: rgb(255, 200, 0)');
    await same('the ink alone');
    await set('--void-nav-links-item-surface-selected: rgb(0, 60, 40)');
    await same('the surface alone');
  }
});

for (const scheme of ['dark', 'light']) {
  test(`CurrentLinkIconHasTheAccent, ${scheme}`, async ({ page }) => {
    for (const [name, html, width] of [...ROWS, ['the sidebar', side, 1440] as const]) {
      await mount(page, html, width, { scheme });
      const read = () => page.evaluate(() => {
        const probe = Object.assign(document.createElement('i'), { style: 'color: var(--void-item-border-selected)' });
        document.querySelector('#links')!.append(probe);
        const accent = getComputedStyle(probe).color;
        probe.remove();
        const c = (s: string) => getComputedStyle(document.querySelector(s)!).color;
        return { accent, icon: c('#one > svg'), text: c('#one > span'), other: c('#two > svg'), otherText: c('#two'), badge: c('#count'), badgeFill: getComputedStyle(document.querySelector('#count')!).backgroundColor };
      });
      const now = await read();
      expect(now.icon, name).toBe(now.accent);
      expect(now.text, name).not.toBe(now.accent);
      expect(now.other, name).toBe(now.otherText);
      // The badge is drawn the same in a link that is not the current one.
      await page.evaluate(() => document.querySelector('#one')!.removeAttribute('aria-current'));
      const off = await read();
      expect([off.badge, off.badgeFill], name).toEqual([now.badge, now.badgeFill]);
      expect(off.icon, name).not.toBe(now.icon);
    }
  });
}

test('which icons the accent reaches', async ({ page }) => {
  const svg = (attrs = '') => `<svg ${attrs} width="16" height="16" viewBox="0 0 16 16"><path stroke="currentColor" d="M2 8h12"/></svg>`;
  await mount(page, `<void-nav-bar><void-nav-links id="links"><a id="one" href="#a" aria-current="page">
    ${svg('id="svg"')}<span id="wrapped" aria-hidden="true">${svg()}</span><i id="font" aria-hidden="true"></i>
    <span id="words">Overview</span><span id="number" aria-hidden="true">5</span><void-badge id="badge">${svg('id="in-badge"')}New</void-badge>
    <svg id="own" width="16" height="16" viewBox="0 0 16 16"><path fill="rgb(255, 0, 0)" d="M2 2h12v12z"/></svg></a></void-nav-links></void-nav-bar>`, 1440);
  const c = (sel: string, p = 'color') => page.locator(sel).evaluate((e, p) => getComputedStyle(e).getPropertyValue(p), p);
  const accent = await c('#svg');
  const text = await c('#one');
  expect(accent).not.toBe(text);
  expect([await c('#wrapped'), await c('#font')]).toEqual([accent, accent]);
  expect([await c('#words'), await c('#number')]).toEqual([text, text]);
  expect(await c('#in-badge')).toBe(await c('#badge'));
  expect(await c('#own path', 'fill')).toBe('rgb(255, 0, 0)');
});

test('in a filled link of the Slab skin the icon follows the text, in its row the accent', async ({ page }) => {
  for (const scheme of ['dark', 'light']) for (const theme of ['void', 'aurora']) {
    await mount(page, side, 1440, { skin: 'slab', scheme, theme });
    expect(await page.locator('#one > svg').evaluate((e) => getComputedStyle(e).color)).toBe(await page.locator('#one').evaluate((e) => getComputedStyle(e).color));
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.locator('#one > svg').evaluate((e) => getComputedStyle(e).color)).toBe(await page.locator('#one').evaluate((e) => getComputedStyle(e, '::before').borderBlockEndColor));
  }
});

test('forced colours: the line of a row is at the bottom, and the icon follows the text', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  for (const dir of ['ltr', 'rtl']) for (const [name, html, width] of ROWS) {
    await mount(page, html, width, { dir });
    test.skip(!(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)), 'this engine does not emulate forced colours');
    expectUnder(await line(page), `${name}, ${dir}`);
    expect(await page.locator('#one > svg').evaluate((e) => getComputedStyle(e).color)).toBe(await page.locator('#one').evaluate((e) => getComputedStyle(e).color));
  }
  await mount(page, side, 1440);
  expect((await line(page)).start).toBeGreaterThan(10);
});

test('the line stays on the edge of a bar that is higher than usual, or that wraps, and under a link that has others below it', async ({ page }) => {
  const at = (inner: string, links = '', width = 1000) => mount(page, `<void-shell><void-nav-bar id="frame">${inner}<void-nav-links id="links" style="${links}">${LINKS}</void-nav-links></void-nav-bar><main></main></void-shell>`, width);
  await at('<div style="height: 60px">Tall</div>');
  expectUnder(await line(page), 'a tall bar');
  await at('<div style="width: 900px">Wide</div>');
  expectUnder(await line(page), 'the links on a second row of the bar');
  await mount(page, bar().replace('<void-nav-links', '<nav aria-label="Main"><void-nav-links').replace('</void-nav-links>', '</void-nav-links></nav>'), 1000);
  expectUnder(await line(page), 'in a nav');
  // Links that wrap: the current one is on the first line of two.
  await at('', 'flex-wrap: wrap; width: 200px');
  const l = await line(page);
  const next = await page.locator('#three').evaluate((e) => e.getBoundingClientRect().top);
  expect(next).toBeGreaterThan(l.box.bottom);
  expect(l.found.bottom, JSON.stringify(l)).toBeLessThanOrEqual(next);
  expect(Math.abs(l.found.bottom - l.box.bottom)).toBeLessThanOrEqual(1);
});

// Whether three links fit a phone depends on the machine's font, so this row is always wider than the screen.
for (const dir of ['ltr', 'rtl']) {
  test(`a row wider than the screen keeps the line under its link, at rest and scrolled, ${dir}`, async ({ page }) => {
    const more = ['Reports', 'Integrations', 'Members', 'Billing'].map((name) => `<a href="#${name}"><span>${name}</span></a>`).join('');
    for (const [name, html] of [ROWS[1]!, ROWS[2]!]) {
      const long = html.replace(' aria-current="page"', '').replace('id="two"', 'id="two" aria-current="page"').replace('</void-nav-links>', `${more}</void-nav-links>`);
      await mount(page, long, 390, { dir });
      const row = page.locator('#links');
      expect(await row.evaluate((e) => e.scrollWidth - e.clientWidth), name).toBeGreaterThan(100);
      for (const by of [0, 40]) {
        await row.evaluate((e, x) => { e.scrollLeft = getComputedStyle(e).direction === 'rtl' ? -x : x; }, by);
        await settle(page);
        expectUnder(await line(page, '#two'), `${name}, scrolled by ${by}`);
      }
    }
  });
}

const coarse = test.extend({
  context: async ({ browser, browserName, playwright, baseURL }, use) => {
    // Firefox emulates no mobile device; its primary pointer is a preference (1 is coarse).
    const own = browserName === 'firefox' ? await playwright.firefox.launch({ firefoxUserPrefs: { 'ui.primaryPointerCapabilities': 1, 'ui.allPointerCapabilities': 1 } }) : null;
    const context = await (own ?? browser).newContext({ baseURL, hasTouch: true, viewport: { width: 390, height: 800 }, ...(own ? {} : { isMobile: true }) });
    await use(context);
    await context.close();
    await own?.close();
  },
});

const heights = (page: Page) => page.locator('#links > a').evaluateAll((all) => all.map((a) => Math.round(a.getBoundingClientRect().height)));

coarse('NavLinksAreDrawn44pxOnTouch', async ({ page }) => {
  for (const skin of SKINS) for (const [name, html] of [ROWS[1]!, ROWS[2]!]) {
    await mount(page, html, 390, { skin });
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
    expect(await heights(page), `${name}, ${skin}`).toEqual([44, 44, 44]);
    if (skin === 'none') {
      const l = await line(page);
      expectUnder(l, name);
      expect(Math.abs(l.box.bottom - l.edge), 'the drawn link ends at the edge of the bar').toBeLessThanOrEqual(1);
    }
    const size = await page.locator('#one').evaluate((a) => getComputedStyle(a).fontSize);
    for (const off of ['data-void-touch', 'data-hit-target']) {
      await page.evaluate((name) => document.documentElement.setAttribute(name, 'off'), off);
      expect(await heights(page), `${name}, ${skin}, ${off}="off"`).toEqual(skin === 'slab' ? [26, 26, 26] : [28, 28, 28]);
      expect(await page.locator('#one').evaluate((a) => getComputedStyle(a).fontSize)).toBe(size);
      await page.evaluate((name) => document.documentElement.removeAttribute(name), off);
    }
  }
});

test('data-void-touch="on" draws the links 44px high with a mouse too, and the line stays on the edge of the bar', async ({ page }) => {
  for (const skin of SKINS) for (const [name, html, width] of ROWS) {
    await mount(page, html, width, { skin });
    await page.evaluate(() => document.documentElement.setAttribute('data-void-touch', 'on'));
    expect(await heights(page), `${name}, ${skin}`).toEqual([44, 44, 44]);
    if (skin === 'none') expectUnder(await line(page), name);
  }
});

coarse('a tap leaves nothing behind on the link', async ({ page }) => {
  await mount(page, bar(), 390);
  const read = () => page.locator('#two').evaluate((a) => { const s = getComputedStyle(a); return [s.color, s.backgroundColor, s.boxShadow]; });
  const before = await read();
  await page.locator('#two').tap();
  // The page sees a touch screen as one that cannot hover (Firefox keeps the mouse's answer here).
  coarse.skip(await page.evaluate(() => matchMedia('(hover: hover)').matches), 'this engine still reports hover with touch emulated');
  expect(await read()).toEqual(before);
});

test('without a touch screen the links and the bar are as high as before', async ({ page }) => {
  await mount(page, bar(), 1440);
  expect(await heights(page)).toEqual([28, 28, 28]);
  expect(await page.locator('#frame').evaluate((e) => e.getBoundingClientRect().height)).toBe(57);
  await mount(page, side, 390);
  expect(await heights(page)).toEqual([28, 28, 28]);
  await mount(page, side, 1440);
  expect(await heights(page)).toEqual([36, 36, 36]);
});
