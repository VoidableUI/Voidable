// SPDX-License-Identifier: MIT
//
// One focus ring on every control. Each control on the kitchen page (which holds every component, see
// axe.spec.ts), on the touch-target page (their variants) and in the open overlays below is focused as the
// keyboard focuses it, and exactly one box in it may gain an outline: the element, a part of it, its host or a
// pseudo-element. Text fields show focus with their border and a shadow instead; forced colours drop shadows,
// so there they have the outline too.
import { test, expect, load, settle, type Page } from '../helpers/test';

/** Components whose field shows focus with a border and a shadow. The slider's shadow is on its thumb. */
const BORDER_AND_SHADOW = [
  'void-action-input', 'void-color-picker', 'void-combobox', 'void-compose-input', 'void-date-picker', 'void-time-picker', 'void-editable', 'void-file-upload',
  'void-input', 'void-multiselect', 'void-number-input', 'void-pin-input', 'void-select', 'void-slider', 'void-tags-input', 'void-textarea',
];

/** Markup neither page has. */
const EXTRA = `
  <void-card id="linked"><void-card-header><void-card-title><a href="#card">Linked card</a></void-card-title></void-card-header></void-card>
  <void-rows><void-row><void-row-text><a href="#row">Linked row</a></void-row-text></void-row></void-rows>
  <void-checkbox checked>On</void-checkbox><void-checkbox indeterminate>Some</void-checkbox>
  <void-radio-group label="Size" value="m"><void-radio value="s">S</void-radio><void-radio value="m">M</void-radio></void-radio-group>
  <void-switch block checked>Across the row</void-switch>
  <void-list aria-label="Items"><void-list-item interactive tabindex="0">One</void-list-item><void-list-item interactive selected tabindex="0">Two</void-list-item></void-list>
  <void-prose><p><a href="#prose">Link in text</a></p></void-prose>`;

/** Overlays: the markup, what opens it, and the element that holds its controls when it is open. */
const OVERLAYS: { name: string; html: string; open: string; surface: string }[] = [
  { name: 'dialog', open: '#o', surface: '#d', html: '<void-button id="o" onclick="d.open = true">Open</void-button><void-dialog id="d"><void-dialog-title>Title</void-dialog-title><void-dialog-body><void-checkbox>Check</void-checkbox></void-dialog-body><void-dialog-actions><void-button>Done</void-button></void-dialog-actions></void-dialog>' },
  { name: 'drawer', open: '#o', surface: '#d', html: '<void-button id="o" onclick="d.open = true">Open</void-button><void-drawer id="d"><void-drawer-title>Title</void-drawer-title><void-drawer-body><void-switch>Switch</void-switch></void-drawer-body></void-drawer>' },
  { name: 'popover', open: '#o', surface: 'void-popover-content', html: '<void-popover><void-popover-trigger><button id="o">Open</button></void-popover-trigger><void-popover-content><div><void-button>In the popover</void-button></div></void-popover-content></void-popover>' },
  { name: 'dropdown menu', open: '#o', surface: 'void-dropdown-menu-content', html: '<void-dropdown-menu><void-dropdown-menu-trigger><button id="o">Open</button></void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item>One</void-dropdown-menu-item><void-dropdown-menu-item>Two</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>' },
  { name: 'nav menu', open: '#o', surface: 'void-nav-menu-content', html: '<void-nav-menu><void-nav-menu-item><void-nav-menu-trigger><button id="o" type="button">Open</button></void-nav-menu-trigger><void-nav-menu-content><a href="#a">Analytics</a></void-nav-menu-content></void-nav-menu-item></void-nav-menu>' },
  { name: 'time picker', open: '.void-time-picker-icon', surface: 'void-time-picker', html: '<void-time-picker aria-label="Time" value="20:45"></void-time-picker>' },
  { name: 'date picker', open: '.void-date-picker-icon', surface: 'void-date-picker', html: '<void-date-picker aria-label="Date" value="2026-11-10"></void-date-picker>' },
  { name: 'colour picker', open: '.void-color-picker-compact-trigger', surface: 'void-color-picker', html: '<void-color-picker aria-label="Colour" compact value="#3366ff"></void-color-picker>' },
  { name: 'image lightbox', open: 'void-image button', surface: '.void-lightbox-viewer', html: '<void-image lightbox><img src="/files/image.png?w=120&h=80" width="120" height="80" alt="A screenshot"></void-image>' },
];

/** Puts the measuring functions on the page, and notes every outline that is there with nothing focused. */
async function prepare(page: Page) {
  // A transition would make the border and the shadow of a focused field look unchanged at first.
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  await page.evaluate(() => {
    const PSEUDO = [null, '::before', '::after'] as const;
    const up = (e: Element): Element | null => e.parentElement ?? ((e.getRootNode() as ShadowRoot).host || null);
    const inside = (root: ParentNode): Element[] => [...root.querySelectorAll('*')].flatMap((e) => [e, ...(e.shadowRoot ? inside(e.shadowRoot) : [])]);
    const key = (e: Element, pseudo: string | null) => {
      const cs = getComputedStyle(e, pseudo);
      if (pseudo && cs.content === 'none') return '';
      const drawn = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 && !/^(transparent|rgba\(.*, 0\))$/.test(cs.outlineColor);
      return drawn ? `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor} ${cs.outlineOffset}` : '';
    };
    const edge = (e: Element) => { const cs = getComputedStyle(e); return `${cs.borderTopColor} ${cs.boxShadow}`; };
    const name = (e: Element) => e.localName + (e.classList.length ? `.${[...e.classList].join('.')}` : '');
    const atRest = new Map<Element, { outlines: string[]; edge: string }>();
    const seen = new Set<Element>();
    const w = window as any;

    /** Notes how everything not noted yet looks. Run it again when an overlay has added elements. What has the focus by then is left out. */
    w.__rest = () => {
      const focused = new Set<Element>();
      for (let e: Element | null = w.__focused(); e; e = up(e)) focused.add(e);
      for (const e of inside(document)) if (!atRest.has(e) && !focused.has(e)) atRest.set(e, { outlines: PSEUDO.map((p) => key(e, p)), edge: edge(e) });
    };
    w.__focused = (): Element | null => {
      let a = document.activeElement;
      while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
      return a === document.body ? null : a;
    };
    /** What focus draws on the focused control, or null when focus is on nothing or on a control already measured. */
    w.__ring = () => {
      const a = w.__focused() as Element | null;
      if (!a || seen.has(a)) return null;
      seen.add(a);
      // Look at the whole of the outermost component round the control, and at whatever holds that.
      const chain: Element[] = [];
      for (let e: Element | null = a; e; e = up(e)) chain.push(e);
      const outer = chain.filter((e) => e.localName.startsWith('void-')).at(-1) ?? a;
      const scope = [...new Set([...chain, ...inside(outer), ...(outer.shadowRoot ? inside(outer.shadowRoot) : [])])];
      const rings = scope.flatMap((e) =>
        PSEUDO.flatMap((p, i) => {
          const now = key(e, p);
          return now && now !== atRest.get(e)?.outlines[i] ? [`${name(e)}${p ?? ''}`] : [];
        }),
      );
      const edges = scope.some((e) => atRest.has(e) && atRest.get(e)!.edge !== edge(e));
      return { control: name(a), component: chain.find((e) => e.localName.startsWith('void-'))?.localName ?? null, visible: a.matches(':focus-visible'), rings, edges };
    };
    /** Focuses the next control in `selector` that Tab did not reach: the items of a menu, a tree, a tab list. */
    w.__next = (selector: string) => {
      const root = document.querySelector(selector)!;
      const all = [...inside(root), ...(root.shadowRoot ? inside(root.shadowRoot) : [])] as HTMLElement[];
      const next = all.find((e) => !seen.has(e) && (e.tabIndex >= 0 || e.hasAttribute('tabindex')) && !e.matches(':disabled') && e.checkVisibility({ visibilityProperty: true }));
      if (!next) return false;
      next.focus();
      // Not focusable after all (inert, or it hands focus on): do not offer it again.
      if (w.__focused() !== next) seen.add(next);
      return true;
    };
    (w.__focused() as HTMLElement | null)?.blur();
    w.__rest();
  });
}

type Ring = { control: string; component: string | null; visible: boolean; rings: string[]; edges: boolean };

/** What is wrong with the ring of a focused control, or null. */
function fault(r: Ring, forced: boolean): string | null {
  const where = `${r.component} > ${r.control}`;
  if (!r.visible) return `${where}: not :focus-visible`;
  if (r.rings.length === 1) return null;
  if (r.rings.length > 1) return `${where}: ${r.rings.length} rings, on ${r.rings.join(' and ')}`;
  if (forced || !BORDER_AND_SHADOW.includes(r.component ?? '')) return `${where}: no ring`;
  // The slider's shadow is on the thumb, whose style no script can read: it has a test of its own.
  if (!r.edges && r.component !== 'void-slider') return `${where}: neither a ring nor a change of border or shadow`;
  return null;
}

/** Focuses by script every control in `selector` not measured yet. The last input was a key, so the browser shows the same ring. */
const focusRest = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    const w = window as any;
    const out = [w.__ring()];
    while (w.__next(sel)) out.push(w.__ring());
    return out.filter(Boolean) as Ring[];
  }, selector);

/** Focuses every control in `selector` and returns the components seen and what is wrong. */
async function sweep(page: Page, selector: string, { forced, tab }: { forced: boolean; tab: string }) {
  const components = new Set<string>();
  const problems = new Set<string>();
  const check = (r: Ring) => {
    if (r.component) components.add(r.component);
    const f = fault(r, forced);
    if (f) problems.add(f);
  };
  // With the Tab key, until it reaches nothing new.
  for (let misses = 0; misses < 3; ) {
    await page.keyboard.press(tab);
    const r = (await page.evaluate(() => (window as any).__ring())) as Ring | null;
    if (r) check(r);
    misses = r ? 0 : misses + 1;
  }
  (await focusRest(page, selector)).forEach(check);
  return { components, problems: [...problems] };
}

const tabKey = (browserName: string) => (browserName === 'webkit' ? 'Alt+Tab' : 'Tab');

for (const forced of [false, true]) {
  test.describe(forced ? 'forced colours' : 'ordinary colours', () => {
    test.use({ contextOptions: { forcedColors: forced ? 'active' : 'none', reducedMotion: 'reduce' } });

    for (const path of ['/kitchen', '/touch-targets']) {
      test(`every control on ${path} shows one focus ring`, async ({ page, browserName }) => {
        test.slow();
        await load(page, path);
        await prepare(page);
        const { components, problems } = await sweep(page, 'body', { forced, tab: tabKey(browserName) });
        expect(problems).toEqual([]);
        for (const c of ['void-checkbox', 'void-radio', 'void-switch', 'void-button', 'void-toggle', 'void-tree-item', 'void-tabs-trigger', 'void-menu-item', 'void-slider']) expect(components).toContain(c);
      });
    }

    test('linked cards and rows, and controls that are on, show one focus ring', async ({ page, browserName }) => {
      await load(page, '/blank');
      await page.evaluate((html) => { document.getElementById('root')!.innerHTML = html; }, EXTRA);
      await settle(page);
      await prepare(page);
      const { components, problems } = await sweep(page, 'body', { forced, tab: tabKey(browserName) });
      expect(problems).toEqual([]);
      expect([...components].sort()).toEqual(['void-card-title', 'void-checkbox', 'void-list-item', 'void-prose', 'void-radio', 'void-row-text', 'void-switch']);
    });

    for (const { name, html, open, surface } of OVERLAYS) {
      test(`every control in an open ${name} shows one focus ring`, async ({ page }) => {
        await load(page, '/blank');
        await page.evaluate((markup) => { document.getElementById('root')!.innerHTML = markup; }, html);
        await settle(page);
        await prepare(page);
        await page.locator(open).focus();
        await page.keyboard.press('Enter');
        await settle(page);
        await expect(page.locator(surface).first()).toBeVisible();
        await page.evaluate(() => (window as any).__rest());
        // Tab may close the overlay, so its controls are focused by script only.
        const rings = await focusRest(page, surface);
        expect(rings.length, 'controls found').toBeGreaterThan(0);
        expect(rings.map((r) => fault(r, forced)).filter(Boolean)).toEqual([]);
      });
    }
  });
}

test('a focused slider draws its ring round the thumb', async ({ page }) => {
  await load(page, '/blank');
  await page.evaluate(() => { document.getElementById('root')!.innerHTML = '<div id="box" style="padding: 24px"><void-slider value="50" aria-label="Level"></void-slider></div>'; });
  await settle(page);
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
  const atRest = await page.locator('#box').screenshot();
  await page.keyboard.press('Shift');
  await page.locator('void-slider input').focus();
  await expect(page.locator('void-slider input')).toHaveCSS('outline-style', 'none');
  expect((await page.locator('#box').screenshot()).equals(atRest)).toBe(false);
});
