// SPDX-License-Identifier: MIT
//
// A full row of a list, and a full link of a sidebar: the count and the icon are never squeezed, the name gives way
// first and never disappears, and the icon buttons and toggles can be seen in every row, also in one that is inverted. The sizes of rows with
// the touch interface are touch-rows.spec.ts.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { skins, themes } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { skins: string[]; themes: string[] };

const icon = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 8h12" stroke="currentColor"/></svg>';
const button = (id: string, attrs = '') => `<void-button id="${id}" size="sm" variant="ghost" aria-label="${id}" ${attrs}>${icon}</void-button>`;
const menu = (id: string) => `<void-dropdown-menu><void-dropdown-menu-trigger>${button(id)}</void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item>Rename</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>`;
const count = '<void-badge class="count" style="margin-inline-start: auto">1284</void-badge>';
const LONG = 'field-reports-from-the-northern-stations-and-the-islands';

interface Look { skin?: string; theme?: string; scheme?: string; touch?: string }
async function show(page: Page, html: string, { skin = '', theme = '', scheme = 'dark', touch = 'off' }: Look = {}): Promise<void> {
  await load(page, '/blank');
  if (skin) await page.addStyleTag({ content: readFileSync(join(DIST, `skins/${skin}.css`), 'utf8') });
  if (theme) await page.addStyleTag({ content: readFileSync(join(DIST, `themes/${theme}.css`), 'utf8') });
  await page.evaluate(([h, k, t, s, touch]) => {
    Object.assign(document.documentElement.dataset, { theme: s, animSpeed: 'off', voidTouch: touch, ...(k && { voidSkin: k }), ...(t && { voidTheme: t }) });
    document.body.style.margin = '0';
    document.body.innerHTML = h!;
  }, [html, skin, theme, scheme, touch]);
  await settle(page);
}

const row = (id: string, name: string) => `<void-list-item id="${id}" interactive>${button(`${id}-fold`)}${icon}<a class="name" href="#${id}">${name}</a>${count}${button(`${id}-star`)}${menu(`${id}-more`)}</void-list-item>`;
const link = (id: string, name: string) => `<a id="${id}" href="#${id}">${icon}<span class="name">${name}</span>${count}</a>`;
/** A row with an action behind it, whose star and time stand in the part at its end. */
const acts = `<void-list-item id="acts" interactive>${icon}<span class="name">${LONG.replaceAll('-', ' ')}</span>${count}<void-list-item-meta>${button('acts-star')}</void-list-item-meta><void-list-item-action side="end" color="error"><button type="button">Delete</button></void-list-item-action></void-list-item>`;
const ROWS = `<void-list aria-label="Rows">${row('long', LONG)}${row('short', 'QA')}${acts}</void-list>
  <void-nav-links orientation="vertical" aria-label="Pages">${link('nav-long', LONG)}${link('nav-short', 'QA')}</void-nav-links>`;

const measure = (page: Page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>('void-list-item, void-nav-links > a')].map((el) => {
  const width = (e: Element) => e.getBoundingClientRect().width;
  /** As wide as it is where nothing squeezes it. */
  const free = (e: Element) => {
    const copy = e.cloneNode(true) as HTMLElement;
    copy.style.cssText = 'position: absolute; inline-size: max-content;';
    el.append(copy);
    const w = width(copy);
    copy.remove();
    return w;
  };
  const [name, badge] = [el.querySelector('.name')!, el.querySelector('.count')!];
  const end = el.getBoundingClientRect().right;
  const lines = name.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(name).lineHeight);
  return [el.id, { nameLines: Math.round(lines), name: width(name), nameFree: free(name), badge: width(badge), badgeFree: free(badge), icon: width(el.querySelector(':scope > svg')!), badgeOut: badge.getBoundingClientRect().right - end, nameToBadge: badge.getBoundingClientRect().left - name.getBoundingClientRect().right }];
})));

for (const touch of ['off', 'on']) {
  for (const width of [390, 312, 240]) {
    test(`BadgeIsNeverSqueezedAndNameNeverGone: ${width}px, touch interface ${touch}`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await show(page, `<div style="inline-size: ${width}px">${ROWS}</div>`, { touch });
      for (const [id, m] of Object.entries(await measure(page))) {
        expect(Math.abs(m.badge - m.badgeFree), `${id}: the badge is ${m.badge}px wide, its content needs ${m.badgeFree}px`).toBeLessThanOrEqual(0.1);
        expect(m.icon, `${id}: the icon`).toBeCloseTo(touch === 'on' ? 22 : 16, 1);
        expect(m.name, `${id}: the name`).toBeGreaterThanOrEqual(Math.min(64, m.nameFree) - 0.1);
        expect(m.nameToBadge, `${id}: the name ends before the badge`).toBeGreaterThanOrEqual(0);
        if (id === 'acts') expect(m.nameLines, 'acts: the name is cut off, not wrapped').toBe(1);
        if (id.startsWith('nav')) expect(m.badgeOut, `${id}: the badge is inside the link`).toBeLessThanOrEqual(0);
      }
    });
  }
}

for (const touch of ['off', 'on']) {
  test(`AListIsNotWidenedByANameOnOneLine: in a grid and a flex row, touch interface ${touch}`, async ({ page }) => {
    await show(page, ['grid', 'flex'].map((display) => `<div style="display: ${display}; inline-size: 300px"><void-list aria-label="${display}">${acts.replaceAll('acts', `acts-${display}`)}</void-list></div>`).join(''), { touch });
    for (const list of await page.locator('void-list').all()) expect((await list.boundingBox())!.width).toBeLessThanOrEqual(300);
  });
}

test('ANameMakesAListAsWideAsItself: the least width is no width of a list that fits its content', async ({ page }) => {
  await show(page, `<div style="display: inline-block"><void-list aria-label="Rows"><void-list-item id="fit" interactive>${icon}<span class="name">A name of a few words</span>${count}</void-list-item></void-list></div><br>
    <div style="display: inline-block"><void-nav-links orientation="vertical" aria-label="Pages">${link('nav-fit', 'A name of a few words')}</void-nav-links></div>`, { touch: 'on' });
  for (const [id, m] of Object.entries(await measure(page))) expect(Math.abs(m.name - m.nameFree), id).toBeLessThanOrEqual(1);
});

/** Ink, fill of the row and page as they end up on the screen, each an [r, g, b]. */
const colours = (page: Page, selector: string) => page.locator(selector).evaluate((el) => {
  const c = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
  const probe = document.body.appendChild(document.createElement('i'));
  probe.style.color = 'var(--void-color-page)';
  const page = getComputedStyle(probe).color;
  probe.remove();
  const over = (...layers: string[]) => {
    c.clearRect(0, 0, 1, 1);
    for (const l of [page, ...layers]) { c.fillStyle = l; c.fillRect(0, 0, 1, 1); }
    return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const s = getComputedStyle(el);
  const fill = getComputedStyle(el.closest('void-list-item') ?? el).backgroundColor;
  return { css: s.color, ink: over(fill, s.backgroundColor, s.color), under: over(fill, s.backgroundColor), row: over(fill), edge: over(fill, s.borderTopColor), inkOnRow: over(fill, s.color) };
});
const token = (page: Page, name: string) => page.evaluate((name) => {
  const probe = document.body.appendChild(document.createElement('i'));
  probe.style.color = `var(${name})`;
  const { color } = getComputedStyle(probe);
  probe.remove();
  return color;
}, name);
const contrast = (a: number[], b: number[]) => {
  const lum = (rgb: number[]) => {
    const [r, g, b] = rgb.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const edge = (page: Page, id: string) => page.locator(`#${id}`).evaluate((el) => getComputedStyle(el).borderTopColor);
const toggle = (id: string, attrs = '') => `<void-toggle id="${id}" size="sm" aria-label="${id}" ${attrs}>${icon}</void-toggle>`;
const CONTROLS = `<button id="before">Before</button>${toggle('alone-off')}${toggle('alone', 'pressed')}${toggle('alone-filled', 'variant="filled" pressed')}<void-list aria-label="Rows" style="inline-size: 30rem">
  <void-list-item id="row" interactive><span>One</span>${button('star')}${toggle('pin')}${toggle('pinned', 'pressed')}${button('red', 'color="error"')}${button('off', 'aria-disabled="true"')}${menu('more')}<void-list-item-meta>${button('meta-star')}</void-list-item-meta></void-list-item>
  <void-list-item id="chosen" interactive selected><span id="chosen-name">Two</span>${button('c-star')}${toggle('c-pin')}${toggle('c-pinned', 'pressed')}${toggle('c-filled', 'variant="filled" pressed')}${menu('c-more')}<void-list-item-meta>${button('c-meta-star')}</void-list-item-meta></void-list-item>
</void-list>
<void-list dividers aria-label="Lines"><void-list-item><span>Three</span>${button('line-star')}</void-list-item></void-list>`;

const looks: Look[] = [{}, ...skins.map((skin) => ({ skin })), ...themes.map((theme) => ({ theme }))];
for (const look of looks) {
  for (const scheme of ['dark', 'light']) {
    test(`ButtonsInARowAreSeen: ${look.skin ?? look.theme ?? 'default'}, ${scheme}`, async ({ page }) => {
      await show(page, CONTROLS, { ...look, scheme });
      const [gray, full] = [await token(page, '--void-color-text-secondary'), await token(page, '--void-color-text')];
      const css = async (id: string) => (await colours(page, `#${id}`)).css;
      expect(gray).not.toBe(full);
      expect(await css('row'), 'the name').toBe(gray);

      // A ghost icon button has the full colour at rest, as anywhere else; a toggle that is not pressed is gray.
      const atRest = (id: string) => (id === 'pin' ? gray : full);
      for (const id of ['star', 'pin', 'more', 'meta-star', 'line-star']) {
        const rest = await colours(page, `#${id}`);
        expect(rest.css, `${id} at rest`).toBe(atRest(id));
        expect(contrast(rest.ink, rest.under), `${id} on the row`).toBeGreaterThanOrEqual(3);
      }
      await page.locator('#row > span').hover();
      for (const id of ['star', 'pin']) {
        const hovered = await colours(page, `#${id}`);
        expect(hovered.css, `${id}: the pointer is on the row, not on the button`).toBe(atRest(id));
        expect(contrast(hovered.ink, hovered.under), `${id}, on the hover fill of the row`).toBeGreaterThanOrEqual(3);
      }
      for (const id of ['star', 'pin', 'more', 'meta-star', 'line-star']) {
        await page.locator(`#${id}`).hover();
        expect(await css(id), `${id}, hover`).toBe(full);
      }
      await page.mouse.move(0, 0);
      for (const id of ['star', 'pin', 'more', 'meta-star', 'line-star']) {
        await page.locator('#before').focus();
        await page.keyboard.press('Shift');
        await page.locator(`#${id}`).focus();
        expect(await css(id), `${id}, focus`).toBe(full);
      }

      // What says something by its colour keeps it.
      expect(await css('pinned')).toBe(full);
      expect([gray, full]).not.toContain(await css('red'));
      expect(await css('off')).toBe(await token(page, '--void-color-text-disabled'));

      // The selected row, which may invert the page.
      const name = await css('chosen-name');
      for (const id of ['c-star', 'c-pin', 'c-pinned', 'c-more', 'c-meta-star']) {
        const c = await colours(page, `#${id}`);
        expect(c.css, `${id}, selected row`).toBe(name);
        expect(contrast(c.ink, c.under), `${id}, selected row`).toBeGreaterThanOrEqual(4.5);
      }
      for (const [id, alone] of [['c-pin', 'alone-off'], ['c-pinned', 'alone'], ['c-filled', 'alone-filled']] as const) {
        const c = await colours(page, `#${id}`);
        if (look.skin === 'slab') expect(contrast(c.edge, c.row), `${id}: the edge on the inverted row`).toBeGreaterThanOrEqual(3);
        else expect(await edge(page, id), `${id}: the edge it has outside a list`).toBe(await edge(page, alone));
      }
      const filled = await colours(page, '#c-filled');
      expect(contrast(filled.ink, filled.under), 'c-filled').toBeGreaterThanOrEqual(3);
      await page.locator('#c-star').hover();
      const c = await colours(page, '#c-star');
      expect(c.css).toBe(name);
      expect(c.under, 'hover is seen on the selected row').not.toEqual(c.row);

      // The edge of a toggle is light only while the pointer is on the toggle itself.
      for (const [row, ids] of [['row', ['pin', 'pinned']], ['chosen', ['c-pin', 'c-pinned', 'c-filled']]] as const) {
        for (const id of ids) {
          await page.mouse.move(0, 0);
          const rest = await edge(page, id);
          await page.locator(`#${row} > span`).first().hover();
          expect(await edge(page, id), `${id}: the pointer is on the row`).toBe(rest);
          await page.locator(`#${id}`).hover();
          const on = await colours(page, `#${id}`);
          expect(contrast(on.edge, on.row), `${id}: the pointer is on the toggle`).toBeGreaterThanOrEqual(3);
          if (look.skin !== 'slab') expect(await edge(page, id), `${id}: the edge turns light`).not.toBe(rest);
        }
      }
    });
  }
}

test('TheNumberInABadgeIsCentred: by its figures and capitals, and the badge keeps its size', async ({ page }) => {
  const badges = ['sm', 'md', 'lg'].flatMap((size) => ['3', '128', 'HE'].map((text) => `<void-badge size="${size}">${text}</void-badge>`));
  await show(page, badges.map((badge) => `<p style="margin: 8px">${badge}</p>`).join(''));
  for (const badge of await page.locator('void-badge').all()) {
    const { height, least } = await badge.evaluate((el) => ({ height: el.getBoundingClientRect().height, least: Number.parseFloat(getComputedStyle(el).minHeight) }));
    expect(Math.abs(height - least), `${height}px high, not ${least}px`).toBeLessThanOrEqual(0.1);
  }
  // Ten times as large, where the room a font leaves above and below its letters is pixels and not a part of one.
  await show(page, '<void-badge id="big" style="--void-badge-font-size: 140px; --void-badge-height: 220px; --void-badge-padding: 80px; margin: 8px">HE</void-badge>', { scheme: 'light' });
  const png = (await page.locator('#big').screenshot()).toString('base64');
  const { above, below } = await page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const c = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')!;
    c.drawImage(image, 0, 0);
    const [left, width] = [Math.round(image.width * 0.3), Math.round(image.width * 0.4)];
    const fill = c.getImageData(image.width >> 1, 8, 1, 1).data[0]!;
    const drawn = Array.from({ length: image.height }, (_, y) => y).filter((y) => y > 4 && y < image.height - 4 && c.getImageData(left, y, width, 1).data.some((v, i) => i % 4 === 0 && Math.abs(v - fill) > 128));
    return { above: drawn[0]!, below: image.height - 1 - drawn.at(-1)! };
  }, png);
  // Without text-box the line is centred, and the letters are as far off as the font has them.
  const trims = await page.evaluate(() => CSS.supports('text-box', 'trim-both cap alphabetic'));
  expect(Math.abs(above - below), `${above}px above the letters, ${below}px below`).toBeLessThanOrEqual(trims ? 2 : 8);
});

test('ABadgeIsNotSqueezedInAnyRow: its text stays inside', async ({ page }) => {
  await show(page, '<div style="display: flex; inline-size: 60px"><span style="white-space: nowrap">A long name</span><void-badge id="count">1284</void-badge></div>');
  const spill = await page.locator('#count').evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getBoundingClientRect().right - el.getBoundingClientRect().right;
  });
  expect(spill).toBeLessThanOrEqual(0);
});
