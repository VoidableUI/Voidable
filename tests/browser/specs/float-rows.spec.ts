// SPDX-License-Identifier: MIT
//
// The rows of a menu or list in a floating box: they lie inside the box on every side, their corners are the box's
// less that distance, a square box has square rows, and the text of a row starts where the box's other text does.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test as base, expect, expectAnimationsDone, load, settle, type Locator, type Page } from '../helpers/test';
import { coarse } from '../helpers/pointers';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
/** --void-space-1 at density 1; Capsule's density makes it 4.2px. */
const INSET = 4;

const LOOKS = {
  aurora: { attrs: { 'data-void-theme': 'aurora' }, square: false },
  capsule: { attrs: { 'data-void-theme': 'capsule' }, square: false },
  slab: { attrs: { 'data-void-skin': 'slab' }, square: true },
  sharp: { attrs: { 'data-void-theme': 'aurora', 'data-shape': 'sharp' }, square: true },
} as const;

const options = (n: number) => Array.from({ length: n }, (_, i) => `<void-option value="${i}">Row ${i}</void-option>`).join('');
const picker = (tag: string, inner: string) => `<${tag} id="it" aria-label="Rows"><${tag}-content>${inner}</${tag}-content></${tag}>`;

interface Case {
  html: (rows: number) => string;
  open: (page: Page) => Promise<void>;
  /** Moves the highlight to the first row. */
  first: (page: Page) => Promise<void>;
  /** To the last row. */
  last: (page: Page) => Promise<void>;
  box: string;
  row: string;
  /** From the inner edge of the box to the text (or the checkbox) of a row. */
  text: number;
}

const CASES: Record<string, Case> = {
  'dropdown menu': {
    html: (n) => `<void-dropdown-menu id="it"><void-dropdown-menu-trigger><button>Open</button></void-dropdown-menu-trigger><void-dropdown-menu-content>${Array.from({ length: n }, (_, i) => `<void-dropdown-menu-item>Row ${i}</void-dropdown-menu-item>`).join('')}</void-dropdown-menu-content></void-dropdown-menu>`,
    open: (page) => page.locator('#it button').press('Enter'),
    first: (page) => page.keyboard.press('Home'),
    last: (page) => page.keyboard.press('End'),
    box: 'void-dropdown-menu-content', row: 'void-dropdown-menu-item', text: 12,
  },
  menu: {
    html: (n) => `<void-menu id="it" open><void-menu-content>${Array.from({ length: n }, (_, i) => `<void-menu-item>Row ${i}</void-menu-item>`).join('')}</void-menu-content></void-menu>`,
    open: (page) => page.locator('#it void-menu-item').first().focus(),
    first: (page) => page.keyboard.press('Home'),
    last: (page) => page.keyboard.press('End'),
    box: 'void-menu', row: 'void-menu-item', text: 12,
  },
  combobox: {
    html: (n) => picker('void-combobox', options(n)),
    open: (page) => page.locator('#it input').click(),
    first: (page) => page.keyboard.press('ArrowDown'),
    last: (page) => page.keyboard.press('ArrowUp'),
    box: 'void-combobox-content', row: 'void-option', text: 12,
  },
  multiselect: {
    html: (n) => picker('void-multiselect', options(n)),
    open: (page) => page.locator('#it [role=combobox]').click(),
    first: (page) => page.keyboard.press('Home'),
    last: (page) => page.keyboard.press('End'),
    box: 'void-multiselect-content', row: 'void-option', text: 12,
  },
};

/** The page with every look loaded, and nothing in motion. */
async function start(page: Page, look: keyof typeof LOOKS, html: string, dir = 'ltr'): Promise<void> {
  await load(page, '/blank');
  for (const css of ['themes/aurora.css', 'themes/capsule.css', 'skins/slab.css']) await page.addStyleTag({ content: readFileSync(join(DIST, css), 'utf8') });
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important }' });
  await page.evaluate(async ([attrs, h, d]) => {
    for (const [name, value] of Object.entries(attrs)) document.documentElement.setAttribute(name, value);
    document.documentElement.dir = d;
    document.body.innerHTML = `<div style="padding: 40px; inline-size: 300px">${h}</div>`;
    await (window as any).__settle(document.body);
  }, [LOOKS[look].attrs, html, dir] as const);
  await settle(page);
}

async function open(page: Page, c: Case): Promise<{ box: Locator; rows: Locator }> {
  await c.open(page);
  const box = page.locator(c.box);
  await expect(box).toBeVisible();
  await expectAnimationsDone(box);
  return { box, rows: page.locator(`#it ${c.row}`) };
}

/** The row against the inside of its box (the border left out), as distances from start, end, top and bottom. */
const measure = (page: Page, c: Case, index: number) =>
  page.evaluate(([boxSel, rowSel, i]) => {
    const box = document.querySelector<HTMLElement>(boxSel)!;
    const row = document.querySelectorAll<HTMLElement>(`#it ${rowSel}`)[i]!;
    const [b, r, bs, rs] = [box.getBoundingClientRect(), row.getBoundingClientRect(), getComputedStyle(box), getComputedStyle(row)];
    const edge = parseFloat(bs.borderTopWidth);
    // A classic scrollbar takes its width from the end side.
    const bar = box.offsetWidth - box.clientWidth - 2 * edge;
    const rtl = bs.direction === 'rtl';
    const [left, right] = [r.left - b.left - edge, b.right - r.right - edge];
    return {
      start: rtl ? right : left, end: (rtl ? left : right) - bar, top: r.top - b.top - edge, bottom: b.bottom - r.bottom - edge,
      text: (rtl ? right : left) + parseFloat(rs.borderInlineStartWidth) + parseFloat(rs.paddingInlineStart),
      radius: rs.borderRadius, boxRadius: parseFloat(bs.borderRadius), height: r.height, density: parseFloat(bs.getPropertyValue('--void-density')),
      fill: rs.backgroundColor, outline: rs.outlineStyle,
    };
  }, [c.box, c.row, index] as const);

type Measured = Awaited<ReturnType<typeof measure>>;

function expectFits(m: Measured, c: Case, square: boolean): void {
  expect(Math.abs(parseFloat(m.radius) - Math.max(0, m.boxRadius - INSET * m.density))).toBeLessThan(0.05);
  expect(m.boxRadius === 0).toBe(square);
  expect(m.start).toBeCloseTo(INSET * m.density, 0);
  expect(m.end).toBeCloseTo(INSET * m.density, 0);
  expect(m.text).toBeCloseTo(c.text * m.density, 0);
}

for (const [name, c] of Object.entries(CASES)) {
  base.describe(name, () => {
    for (const [look, { square }] of Object.entries(LOOKS)) {
      base(`the highlighted row fits its box, ${look}`, async ({ page }) => {
        await start(page, look as keyof typeof LOOKS, c.html(3));
        await open(page, c);
        await c.first(page);
        const first = await measure(page, c, 0);
        expectFits(first, c, square);
        expect(first.top).toBeCloseTo(INSET, 0);
        expect(first.fill).not.toBe('rgba(0, 0, 0, 0)');
        await c.last(page);
        const last = await measure(page, c, 2);
        expectFits(last, c, square);
        expect(last.bottom).toBeCloseTo(INSET, 0);
        // The highlight is the same box under the pointer.
        await page.locator(`#it ${c.row}`).nth(1).hover();
        expectFits(await measure(page, c, 1), c, square);
      });
    }

    base('a radius set on the box itself is followed', async ({ page }) => {
      await start(page, 'aurora', c.html(1));
      await page.addStyleTag({ content: `${c.box} { --void-float-radius: 10px }` });
      await open(page, c);
      expect((await measure(page, c, 0)).radius).toBe('6px');
    });

    base('right to left', async ({ page }) => {
      await start(page, 'aurora', c.html(2), 'rtl');
      await open(page, c);
      await c.first(page);
      expectFits(await measure(page, c, 0), c, false);
    });

    base('a list with one row', async ({ page }) => {
      await start(page, 'capsule', c.html(1));
      await open(page, c);
      await c.first(page);
      const m = await measure(page, c, 0);
      expectFits(m, c, false);
      expect([m.top, m.bottom].map(Math.round)).toEqual([INSET, INSET]);
    });

    base('a list that scrolls keeps the highlighted row clear of its rounded corners', async ({ page }) => {
      await start(page, 'aurora', c.html(60));
      await open(page, c);
      await c.first(page);
      for (let i = 0; i < 25; i++) await page.keyboard.press('ArrowDown');
      // WebKit scrolls to an element with focus on a later task, so the place is waited for.
      await expect.poll(async () => (await measure(page, c, 25)).bottom).toBeGreaterThanOrEqual(INSET - 0.5);
      expectFits(await measure(page, c, 25), c, false);
      for (let i = 0; i < 22; i++) await page.keyboard.press('ArrowUp');
      await expect.poll(async () => (await measure(page, c, 3)).top).toBeGreaterThanOrEqual(INSET - 0.5);
    });

    base('forced colours: the row is marked, inside the box, with the same corners', async ({ page, browserName }) => {
      base.skip(browserName === 'webkit', 'WebKit does not emulate forced colours');
      await page.emulateMedia({ forcedColors: 'active' });
      await start(page, 'aurora', c.html(3));
      await open(page, c);
      await c.first(page);
      const m = await measure(page, c, 0);
      expectFits(m, c, false);
      expect(m.outline).toBe('solid');
    });

    coarse('touch: a row is 44px high and reaches to 4px from the edge', async ({ page }) => {
      await start(page, 'aurora', c.html(3));
      await open(page, c);
      const m = await measure(page, c, 1);
      expectFits(m, c, false);
      expect(m.height).toBeGreaterThanOrEqual(44);
    });
  });
}

base('forced colours: the chosen option of a combobox has its bar and its text does not move', async ({ page, browserName }) => {
  base.skip(browserName === 'webkit', 'WebKit does not emulate forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  const c = CASES.combobox!;
  await start(page, 'aurora', c.html(3));
  await open(page, c);
  await page.locator('#it void-option').first().click();
  await expect(page.locator(c.box)).toBeHidden();
  await page.locator('#it input').press('ArrowDown');
  await expect(page.locator(c.box)).toBeVisible();
  await expect(page.locator('#it void-option').first()).toHaveCSS('border-inline-start-width', '4px');
  expectFits(await measure(page, c, 0), c, false);
});

base('the suggestions of a compose input', async ({ page }) => {
  const c: Case = { ...CASES.combobox!, box: 'void-compose-input-suggestions' };
  await start(page, 'aurora', `<void-compose-input id="it" aria-label="Message"><void-compose-input-suggestions>${options(3)}</void-compose-input-suggestions></void-compose-input>`);
  await page.locator('#it textarea').fill('@r');
  await page.evaluate(() => { (document.getElementById('it') as any).open = true; });
  await settle(page);
  await expect(page.locator(c.box)).toBeVisible();
  expectFits(await measure(page, c, 0), c, false);
});

// Focus stays in the field of the last three, which draw the ring of a focused menu item on the highlighted option.
for (const [look, dir] of [['aurora', 'ltr'], ['aurora', 'rtl'], ['slab', 'ltr']] as const) {
  base(`the row highlighted from the keyboard looks the same in every list, ${look}, ${dir}`, async ({ page }) => {
    const seen: Record<string, unknown> = {};
    const read = async (name: string, rows: Locator, at: Locator) => {
      await expect(at).toHaveCount(1);
      const look = (row: Locator) => row.evaluate((el) => {
        const probe = el.parentElement!.appendChild(document.createElement('div'));
        probe.style.cssText = 'background: var(--void-color-bg-hover); color: var(--void-color-text); outline: var(--void-focus-ring-width) solid var(--void-focus-ring-color)';
        const [cs, want] = [getComputedStyle(el), getComputedStyle(probe)];
        const ring = (s: CSSStyleDeclaration) => `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`;
        const out = { fill: cs.backgroundColor === want.backgroundColor, ink: cs.color === want.color, ring: cs.outlineStyle === 'none' ? false : ring(cs) === ring(want) && cs.outlineOffset === `-${want.outlineWidth}`, shadow: cs.boxShadow };
        probe.remove();
        return out;
      });
      const keys = await look(at);
      await rows.nth(1).hover();
      seen[name] = { keys, pointer: await look(rows.nth(1)) };
    };
    for (const [name, c] of Object.entries(CASES)) {
      await start(page, look, c.html(3), dir);
      const { rows } = await open(page, c);
      await c.first(page);
      await read(name, rows, c.row === 'void-option' ? page.locator('#it void-option[active]') : page.locator(`#it ${c.row}:focus-visible`));
    }
    await start(page, look, `<void-compose-input id="it" aria-label="Message"><void-compose-input-suggestions>${options(3)}</void-compose-input-suggestions></void-compose-input>`, dir);
    await page.locator('#it textarea').fill('@r');
    await page.evaluate(() => { (document.getElementById('it') as any).open = true; });
    await settle(page);
    await read('compose input', page.locator('#it void-option'), page.locator('#it void-option[active]'));
    const same = { fill: true, ink: true, shadow: 'none' };
    const want = { keys: { ...same, ring: true }, pointer: { ...same, ring: false } };
    expect(seen).toEqual(Object.fromEntries([...Object.keys(CASES), 'compose input'].map((name) => [name, want])));
  });
}

base('the list of a select, where the browser lets CSS draw it', async ({ page }) => {
  for (const [look, { square }] of Object.entries(LOOKS)) {
    await start(page, look as keyof typeof LOOKS, '<void-select id="it" aria-label="Rows"><select><option>One</option><option>Two</option></select></void-select>');
    base.skip(!(await page.evaluate(() => CSS.supports('appearance', 'base-select'))), 'the list is the system\'s');
    const read = await page.evaluate(() => {
      const select = document.querySelector('#it select')!;
      const list = getComputedStyle(select, '::picker(select)');
      const option = getComputedStyle(select.querySelector('option')!);
      return { box: parseFloat(list.borderTopLeftRadius), inset: parseFloat(list.paddingTop), row: parseFloat(option.borderTopLeftRadius), density: parseFloat(option.getPropertyValue('--void-density')) };
    });
    expect(read.inset, look).toBeCloseTo(INSET * read.density, 1);
    expect(read.row, look).toBeCloseTo(Math.max(0, read.box - INSET * read.density), 1);
    expect(read.box === 0, look).toBe(square);
    for (const name of Object.keys(LOOKS[look as keyof typeof LOOKS].attrs)) await page.evaluate((n) => document.documentElement.removeAttribute(n), name);
  }
});

base('a list box is a control: its options keep the corners of a control', async ({ page }) => {
  await start(page, 'aurora', '<void-select id="it" aria-label="Rows"><select multiple><option>One</option></select></void-select>');
  base.skip(!(await page.evaluate(() => CSS.supports('appearance', 'base-select'))), 'the options are the system\'s');
  await expect(page.locator('#it option')).toHaveCSS('border-radius', '8px');
});

base('a plain link in a navigation panel has the corners that fit the panel', async ({ page }) => {
  await start(page, 'aurora', '<void-nav-menu id="it" aria-label="Main"><void-nav-menu-item><void-nav-menu-trigger><button>Open</button></void-nav-menu-trigger><void-nav-menu-content><a href="#a">Alpha</a></void-nav-menu-content></void-nav-menu-item></void-nav-menu>');
  await page.locator('#it button').click();
  const panel = page.locator('void-nav-menu-content');
  await expect(panel).toBeVisible();
  const [box, pad] = await panel.evaluate((el) => [parseFloat(getComputedStyle(el).borderRadius), parseFloat(getComputedStyle(el).paddingTop)]);
  await expect(panel.locator('a')).toHaveCSS('border-radius', `${box! - pad!}px`);
});

for (const tag of ['void-combobox', 'void-multiselect']) {
  base(`${tag}: the line between a group and an option after it goes from edge to edge`, async ({ page }) => {
    await start(page, 'aurora', picker(tag, `<void-option-group><void-option-group-label>G</void-option-group-label><void-option value="a">A</void-option></void-option-group><void-option value="b">B</void-option>`));
    await page.locator('#it [role=combobox]').click();
    const line = await page.evaluate((t) => {
      const box = document.querySelector<HTMLElement>(`${t}-content`)!;
      const group = box.querySelector('void-option-group')!;
      return { width: getComputedStyle(group).borderBottomWidth, short: box.clientWidth - group.getBoundingClientRect().width, own: getComputedStyle(box.querySelector(':scope > void-option')!).borderTopWidth };
    }, tag);
    expect(line).toEqual({ width: '1px', short: 0, own: '0px' });
  });
}
