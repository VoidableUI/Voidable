// SPDX-License-Identifier: MIT
//
// Rows of lists with the touch interface: 48px high with a bigger name, count and icon, and the small buttons in them
// are as high as the row. On a phone by itself, anywhere else with data-void-touch="on"; without it a row has the sizes
// of a mouse. Buttons and fields are touch-control-size.spec.ts, areas in general touch-targets.spec.ts.
import { test as base, expect, load, settle, type Page } from '../helpers/test';
import { coarse, hybrid } from '../helpers/pointers';

const icon = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 8h12"/></svg>';
const button = (id: string, label: string) => `<void-button id="${id}" size="sm" variant="ghost" aria-label="${label}">${icon}</void-button>`;
const menu = (id: string) =>
  `<void-dropdown-menu><void-dropdown-menu-trigger>${button(id, 'More')}</void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item id="${id}-item">Rename</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>`;
const LONG = 'field-reports-from-the-northern-stations-and-the-islands';
const count = '<void-badge class="count" style="margin-inline-start: auto">128</void-badge>';
/** A row with a chevron, a star and a "more" button. */
const full = (id: string, name: string, badge = '') =>
  `<void-list-item id="${id}" interactive>${button(`${id}-fold`, 'Collapse')}${icon}<a class="name" href="#${id}">${name}</a>${badge}${button(`${id}-star`, 'Star')}${menu(`${id}-more`)}</void-list-item>`;

const OPTIONS = '<void-option value="a">One</void-option><void-option value="b">Two</void-option>';
const LISTS = `
  <void-list aria-label="Channels">
    <void-list-item id="plain" interactive>${icon}<span class="name">general</span>${count}</void-list-item>
    <void-list-item id="chosen" interactive selected>${icon}<span class="name">${LONG}</span><span class="count" data-void-type="caption">12</span></void-list-item>
    <void-list-item id="link">${icon}<a class="name" href="#link">support</a></void-list-item>
    ${full('full', LONG, count)}
  </void-list>
  <void-list aria-label="Chosen by the application"><void-list-item id="mine" selected><span class="name">One</span></void-list-item><void-list-item id="other"><span class="name">Two</span></void-list-item></void-list>
  <void-list dividers aria-label="Orders"><void-list-item id="line-1" interactive>Order 1</void-list-item><void-list-item id="line-2" interactive>Order 2</void-list-item></void-list>
  <void-list><void-list-item id="still">Does nothing</void-list-item></void-list>
  <void-nav-links orientation="vertical" aria-label="Pages"><a id="nav-1" href="#1" aria-current="page">${icon}<span class="name">Overview</span><void-badge class="count">4</void-badge></a><a id="nav-2" href="#2">Stations</a></void-nav-links>`;
/** Rows that are at least 44px high and keep their text: [id, what is measured in it]. */
const OTHERS = `
  <void-tree aria-label="Files"><void-tree-item value="a" open><void-tree-item-label id="tree">src</void-tree-item-label><void-tree-group><void-tree-item value="b"><void-tree-item-label id="tree-leaf">a.ts</void-tree-item-label></void-tree-item></void-tree-group></void-tree-item></void-tree>
  <void-menu open aria-label="Commands"><void-menu-search><input aria-label="Search"></void-menu-search><void-menu-content><void-menu-item id="command">New file</void-menu-item></void-menu-content></void-menu>
  <void-collapsible><void-collapsible-trigger id="fold">Filters</void-collapsible-trigger><void-collapsible-content>x</void-collapsible-content></void-collapsible>
  <void-rows style="--void-rows-padding: 4px"><void-row id="row-link"><void-row-text><a href="#r">One line</a></void-row-text></void-row></void-rows>
  <void-combobox open aria-label="Find"><void-combobox-content><void-option id="combo" value="a">One</void-option></void-combobox-content></void-combobox>
  <void-multiselect id="multi" aria-label="Pick"><void-multiselect-content>${OPTIONS}</void-multiselect-content></void-multiselect>
  <void-dropdown-menu id="dm"><void-dropdown-menu-trigger><void-button>Menu</void-button></void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item>Rename</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>`;

async function show(page: Page, html: string, opts: { touch?: string; dir?: string; hitTarget?: string } = {}): Promise<void> {
  await load(page, '/blank');
  await page.evaluate(async ({ html, opts }) => {
    const root = document.documentElement;
    root.dataset.animSpeed = 'off';
    if (opts.touch) root.dataset.voidTouch = opts.touch;
    if (opts.hitTarget) root.dataset.hitTarget = opts.hitTarget;
    if (opts.dir) root.dir = opts.dir;
    document.body.style.margin = '0';
    document.body.innerHTML = `<main style="padding: 16px">${html}</main>`;
    await (window as any).__settle(document.body);
  }, { html, opts });
  await settle(page);
}

interface Row { height: number; top: number; bottom: number; start: number; font: number; name?: { font: number; left: number; right: number; cut: boolean }; count?: { font: number; left: number }; icon?: { width: number; height: number; gap: number } }

const rows = (page: Page) => page.evaluate(() => {
  const out: Record<string, any> = {};
  for (const el of document.querySelectorAll<HTMLElement>('void-list-item[id], void-nav-links > a')) {
    const r = el.getBoundingClientRect();
    const px = (e: Element) => Number.parseFloat(getComputedStyle(e).fontSize);
    const name = el.querySelector<HTMLElement>('.name');
    const badge = el.querySelector('.count');
    const svg = el.querySelector(':scope > svg');
    const n = name?.getBoundingClientRect();
    const s = svg?.getBoundingClientRect();
    out[el.id] = {
      height: r.height, top: r.top, bottom: r.bottom, start: Number.parseFloat(getComputedStyle(el).paddingInlineStart), font: px(el),
      ...(name && n && { name: { font: px(name), left: n.left, right: n.right, cut: name.scrollWidth > name.clientWidth } }),
      ...(badge && { count: { font: px(badge), left: badge.getBoundingClientRect().left } }),
      ...(s && n && { icon: { width: s.width, height: s.height, gap: n.left - s.right } }),
    };
  }
  return out;
}) as Promise<Record<string, Row>>;

const box = (page: Page, selector: string) => page.locator(selector).evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
});
const TAPPED = ['plain', 'chosen', 'link', 'full', 'mine', 'other', 'line-1', 'line-2', 'nav-1', 'nav-2'];
const px = (value: number, expected: number, what: string) => expect(Math.abs(value - expected), `${what}: ${value}, not ${expected}`).toBeLessThanOrEqual(0.1);

/** Every size in the table of the theming guide. */
async function expectTouchSizes(page: Page): Promise<void> {
  const all = await rows(page);
  for (const id of TAPPED) {
    const row = all[id]!;
    px(row.height, 48, `${id}, height`);
    px(row.start, 12, `${id}, padding`);
    px(row.name?.font ?? row.font, 18, `${id}, name`);
    if (row.count) px(row.count.font, 16, `${id}, count`);
    if (row.count && row.name) expect(row.name.right, `${id}: the name ends before the count`).toBeLessThanOrEqual(row.count.left);
    if (row.icon) {
      px(row.icon.width, 22, `${id}, icon`);
      px(row.icon.height, 22, `${id}, icon`);
      px(row.icon.gap, 12, `${id}, icon to name`);
    }
  }
  for (const [a, b] of [['plain', 'chosen'], ['chosen', 'link'], ['link', 'full'], ['mine', 'other'], ['nav-1', 'nav-2']]) px(all[b!]!.top - all[a!]!.bottom, 4, `between ${a} and ${b}`);
  px(all['line-2']!.top - all['line-1']!.bottom, 0, 'a list with lines has no gap');
  px(all.still!.height, 44, 'a row that does nothing');
  px(all.still!.font, 16, 'a row that does nothing, text');
  for (const id of ['full-fold', 'full-star', 'full-more']) {
    const b = await box(page, `#${id}`);
    px(b.width, 48, `${id}, width`);
    px(b.height, 48, `${id}, height`);
    const svg = await box(page, `#${id} > svg`);
    px(svg.width, 22, `${id}, icon`);
  }
}

const SIZES = ['sm', 'md', 'lg'] as const;
const BADGES = `
  ${SIZES.map((size) => `<void-badge id="alone-${size}" size="${size}">3</void-badge>`).join('')}
  <void-list aria-label="Rows">${SIZES.map((size) => `<void-list-item interactive><span>One</span><void-badge id="list-${size}" size="${size}">3</void-badge></void-list-item>`).join('')}</void-list>
  <void-shell nav="side"><void-sidebar aria-label="Main"><void-nav-links aria-label="Pages">${SIZES.map((size) => `<a href="#${size}">One <void-badge id="nav-${size}" size="${size}">3</void-badge></a>`).join('')}</void-nav-links></void-sidebar><main></main></void-shell>`;
const badgeFonts = (page: Page, where: string) => page.evaluate(({ where, sizes }) =>
  sizes.map((size) => Number.parseFloat(getComputedStyle(document.getElementById(`${where}-${size}`)!).fontSize)), { where, sizes: [...SIZES] });

base('ABadgeInARowKeepsItsSizeWithoutTouch, and has at least 16px with it', async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await show(page, BADGES, { touch: 'off' });
    const alone = await badgeFonts(page, 'alone');
    expect(new Set(alone).size, 'three sizes').toBe(3);
    expect(await badgeFonts(page, 'list'), `list, ${width}`).toEqual(alone);
    expect(await badgeFonts(page, 'nav'), `links of a sidebar, ${width}`).toEqual(alone);
    await show(page, BADGES, { touch: 'on' });
    expect(await badgeFonts(page, 'list'), `list with touch, ${width}`).toEqual([16, 16, 16]);
    // On a narrow screen the sidebar is a bar, whose links keep their sizes.
    expect(await badgeFonts(page, 'nav'), `links of a sidebar with touch, ${width}`).toEqual(width === 390 ? alone : [16, 16, 16]);
  }
});

const DEVICES = [
  { name: 'phone', run: coarse, touch: undefined },
  { name: 'mouse only, switched on', run: base, touch: 'on' },
] as const;

for (const { name, run, touch } of DEVICES) {
  run(`RowsHaveTheTouchSizes: ${name}, in a page`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await show(page, LISTS, { touch });
    await expectTouchSizes(page);
    const { chosen, full: row } = await rows(page);
    expect(chosen!.name!.cut && row!.name!.cut, 'a long name is cut off').toBe(true);
    expect(row!.name!.right - row!.name!.left, 'room for the name beside a chevron, a count and two buttons').toBeGreaterThan(100);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), 'nothing sticks out').toBeLessThanOrEqual(390);
  });

  run(`RowsHaveTheTouchSizes: ${name}, in a drawer`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await show(page, `<void-drawer side="left" aria-label="Channels" open><void-drawer-body>${LISTS}</void-drawer-body></void-drawer>`, { touch });
    await expectTouchSizes(page);
  });

  run(`RowsHaveTheTouchSizes: ${name}, the sidebar of a wide page, and links in a bar keep theirs`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const shell = '<void-shell nav="side"><void-sidebar aria-label="Main"><void-nav-links aria-label="Pages"><a id="side-1" href="#1">One</a><a id="side-2" href="#2">Two</a></void-nav-links></void-sidebar><main><void-nav-links aria-label="Bar"><a id="bar" href="#3">Bar</a></void-nav-links></main></void-shell>';
    await show(page, shell, { touch });
    const all = await rows(page);
    px(all['side-1']!.height, 48, 'sidebar');
    px(all['side-1']!.font, 18, 'sidebar, text');
    px(all['side-2']!.top - all['side-1']!.bottom, 4, 'sidebar, gap');
    px(all.bar!.height, 44, 'bar');
    px(all.bar!.font, 16, 'bar, text');
    // On a narrow screen the sidebar is a bar.
    await page.setViewportSize({ width: 390, height: 844 });
    await settle(page);
    const narrow = await rows(page);
    px(narrow['side-1']!.height, 44, 'sidebar as a bar');
    px(narrow['side-1']!.font, 16, 'sidebar as a bar, text');
  });

  run(`RowsHaveTheTouchSizes: ${name}, the other rows are at least 44px and keep their text`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await show(page, OTHERS, { touch });
    await page.evaluate(() => { for (const id of ['multi', 'dm']) (document.getElementById(id) as any).open = true; });
    await settle(page);
    const drawn = (selector: string) => page.locator(selector).first().evaluate((el) => {
      const own = el.getBoundingClientRect().height;
      // A list that is closed has no boxes: its rows have a least height all the same.
      return { height: Math.max(own, Number.parseFloat(getComputedStyle(el).minHeight) || 0), font: getComputedStyle(el).fontSize };
    });
    const found: Record<string, { height: number; font: string }> = {};
    for (const s of ['#tree', '#tree-leaf', '#command', '#fold', '#row-link', '#combo', '#multi void-option', '#dm void-dropdown-menu-item']) {
      found[s] = await drawn(s);
      expect(found[s].height, s).toBeGreaterThanOrEqual(43.9);
    }
    await page.evaluate(() => document.documentElement.setAttribute('data-hit-target', 'off'));
    await settle(page);
    for (const [s, { font }] of Object.entries(found)) expect((await drawn(s)).font, `${s}, text`).toBe(font);
  });
}

/** The sizes of a mouse, and the very same boxes as a page without any touch size. */
async function expectMouseSizes(page: Page): Promise<void> {
  const all = await rows(page);
  // The name with three buttons wraps, as it always did.
  for (const id of ['plain', 'link', 'mine', 'line-1', 'nav-1', 'still']) px(all[id]!.height, 36, id);
  for (const id of TAPPED) px(all[id]!.name?.font ?? all[id]!.font, 16, `${id}, text`);
  px((await box(page, '#full-star')).height, 28, 'a small button');
  const boxes = () => page.evaluate(() => [...document.querySelectorAll('main *')].map((el) => { const r = el.getBoundingClientRect(); return `${el.localName}#${el.id} ${[r.x, r.y, r.width, r.height].map((n) => n.toFixed(1))}`; }));
  const drawn = await boxes();
  await page.evaluate(() => { document.documentElement.setAttribute('data-hit-target', 'off'); });
  await settle(page);
  expect(drawn).toEqual(await boxes());
}

base('RowsKeepTheirSizeWithoutTheTouchInterface: mouse only', async ({ page }) => {
  await show(page, LISTS);
  await expectMouseSizes(page);
});

hybrid('RowsKeepTheirSizeWithoutTheTouchInterface: a laptop with a touch screen', async ({ page }) => {
  await show(page, LISTS);
  await expectMouseSizes(page);
  await page.evaluate(() => { delete document.documentElement.dataset.hitTarget; document.documentElement.dataset.voidTouch = 'on'; });
  await settle(page);
  px((await rows(page)).plain!.height, 48, 'switched on');
});

coarse('RowsKeepTheirSizeWithoutTheTouchInterface: a phone with "off"', async ({ page }) => {
  await show(page, LISTS, { touch: 'off' });
  await expectMouseSizes(page);
});

base('data-hit-target="off" wins over data-void-touch="on" for rows too', async ({ page }) => {
  await show(page, LISTS, { touch: 'on', hitTarget: 'off' });
  await expectMouseSizes(page);
});

for (const { name, run, touch } of DEVICES) {
  run(`a long list scrolls to the selected row and shows all of it: ${name}`, async ({ page }) => {
    await show(page, `<div id="box" style="height: 400px; overflow: auto"><void-list aria-label="Many">${Array.from({ length: 200 }, (_, i) => `<void-list-item id="n${i}" interactive${i === 150 ? ' selected' : ''}><span>Row ${i}</span></void-list-item>`).join('')}</void-list></div>`, { touch });
    await page.locator('#n150').evaluate((el) => el.scrollIntoView({ block: 'nearest' }));
    const [list, row] = [await box(page, '#box'), await box(page, '#n150')];
    px(row.height, 48, 'height');
    expect(row.top).toBeGreaterThanOrEqual(list.top - 0.5);
    expect(row.bottom).toBeLessThanOrEqual(list.bottom + 0.5);
  });

  for (const dir of ['ltr', 'rtl']) {
    for (const [kind, badge] of [['a long name', ''], ['a long name and a badge', count]]) {
      run(`TapNextToAnIconDoesNotOpenTheRow: ${name}, ${dir}, ${kind}`, async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await show(page, `<void-list aria-label="Rows">${full('a', 'before')}${full('b', LONG, badge)}${full('c', 'after')}</void-list>`, { touch, dir });
        await page.evaluate(() => {
          const w = window as any;
          w.log = [];
          document.addEventListener('click', (e) => { e.preventDefault(); w.log.push(`click ${(e.target as Element).closest('void-button, a, void-list-item')?.id}`); });
          document.addEventListener('void-click', (e) => { if ((e.target as Element).localName === 'void-list-item') w.log.push(`row ${(e.target as Element).id}`); });
        });
        const log = () => page.evaluate(() => (window as any).log.splice(0) as string[]);
        const areas: Array<{ left: number; right: number }> = [];
        for (const id of ['b-fold', 'b-star', 'b-more']) {
          const r = await box(page, `#${id}`);
          areas.push(r);
          px(r.width, 48, id);
          for (const x of [r.left + 1, r.right - 1]) {
            for (const y of [r.top + 1, r.bottom - 1]) {
              await page.mouse.click(x, y);
              expect(await log(), `${id} at ${x},${y}`).toEqual([`click ${id}`]);
              if (run === coarse) {
                await page.touchscreen.tap(x, y);
                await expect.poll(() => page.evaluate(() => (window as any).log.length)).toBeGreaterThan(0);
                expect(await log(), `${id} touched at ${x},${y}`).toEqual([`click ${id}`]);
              }
            }
          }
        }
        areas.sort((p, q) => p.left - q.left);
        for (let i = 1; i < areas.length; i++) expect(areas[i]!.left, 'no area lies over the next').toBeGreaterThanOrEqual(areas[i - 1]!.right - 0.1);
        // The menu is closed again, and the rest of the row selects it.
        await page.keyboard.press('Escape');
        const row = await box(page, '#b');
        const icon = await box(page, '#b > svg');
        for (const [x, y] of [[(icon.left + icon.right) / 2, row.top + 2], [(icon.left + icon.right) / 2, row.bottom - 2]]) {
          await page.mouse.click(x!, y!);
          expect(await log(), `the row at ${x},${y}`).toContain('row b');
        }
        const n = await box(page, '#b > a');
        await page.mouse.click((n.left + n.right) / 2, (n.top + n.bottom) / 2);
        expect(await log(), 'the link of the row').toContain('row b');
      });
    }
  }
}

base('only the row, and a link or a button with a word in it, fire void-click', async ({ page }) => {
  await show(page, `<void-list aria-label="Rows">${full('a', 'general')}<void-list-item id="b" interactive><void-checkbox id="check" aria-label="Pick"></void-checkbox><void-switch id="switch"><span id="switch-text">Notify</span></void-switch><label id="label">Note <input aria-label="Note"></label><span id="text">Order</span><void-toggle id="toggle" aria-label="Pin">P</void-toggle><void-button id="word">Open</void-button><button id="native">Open 2</button><button id="glyph" aria-label="Close">${icon}</button></void-list-item></void-list>`);
  await page.evaluate(() => {
    const w = window as any;
    w.log = [];
    document.addEventListener('void-click', (e) => { if ((e.target as Element).localName === 'void-list-item') w.log.push((e.target as Element).id); });
  });
  const log = () => page.evaluate(() => (window as any).log.splice(0) as string[]);
  for (const [id, fired] of [['a-star', []], ['a-more', []], ['a-more-item', []], ['a > a', ['a']], ['check', []], ['switch', []], ['switch-text', []], ['toggle', []], ['glyph', []], ['text', ['b']], ['word', ['b']], ['native', ['b']]] as Array<[string, string[]]>) {
    await page.locator(`#${id}`).click();
    expect(await log(), id).toEqual(fired);
  }
  await page.locator('#label').click({ position: { x: 4, y: 8 } });
  expect(await log(), 'the text of a label').toEqual([]);
  await page.locator('#a-star').focus();
  await page.keyboard.press('Enter');
  expect(await log(), 'the keyboard on an icon button').toEqual([]);
});
