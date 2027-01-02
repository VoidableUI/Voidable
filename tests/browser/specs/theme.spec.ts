// SPDX-License-Identifier: MIT
//
// The theme as rendered: contrast computed from computed styles (not from the
// token files, which lint:contrast already checks), visible control
// boundaries (WCAG 1.4.11), focus indicators, nested themes, the colour-scheme
// media query, reduced motion and forced colours.
import { test, expect, load, settle, type Page } from '../helpers/test';

type Mode = { name: string; query: string; colorScheme?: 'light' | 'dark' };
const MODES: Mode[] = [
  { name: 'data-theme=dark', query: 'theme=dark' },
  { name: 'data-theme=light', query: 'theme=light' },
  { name: 'prefers-color-scheme: dark', query: 'theme=none', colorScheme: 'dark' },
  { name: 'prefers-color-scheme: light', query: 'theme=none', colorScheme: 'light' },
];

// The element that draws each control's edge.
const BOUNDARIES: [string, string][] = [
  ['input', 'void-input input'],
  ['textarea', 'void-textarea textarea'],
  ['select', 'void-select select'],
  ['number-input', 'void-number-input'],
  ['checkbox', 'void-checkbox:not([checked]) .void-checkbox-box'],
  ['radio', 'void-radio:not([checked]) .void-radio-circle'],
  ['switch', 'void-switch:not([checked]) .void-switch-track'],
  ['pin-input', 'void-pin-input input'],
  ['tags-input', 'void-tags-input .void-tags-input'],
  ['date-picker', 'void-date-picker .void-date-picker-input'],
  ['time-picker', 'void-time-picker .void-time-picker-input'],
  ['combobox', 'void-combobox .void-combobox-input'],
  ['multiselect', 'void-multiselect .void-multiselect-trigger'],
  ['outline button', 'void-button[color=default]:not([variant=filled]):not([disabled])'],
  ['toggle', 'void-toggle:not([pressed])'],
  ['segmented-control', 'void-segmented-control'],
  ['action-input', 'void-action-input'],
];

/** Contrast of a control's edge (border, else its fill) against what surrounds it. */
async function boundaries(page: Page): Promise<Record<string, number | string>> {
  return page.evaluate((list) => {
    const { rgba, over, bgOf, ratio } = (window as any).__color;
    const out: Record<string, number | string> = {};
    for (const [name, sel] of list) {
      const el = document.querySelector(sel);
      if (!el) { out[name] = `no element for ${sel}`; continue; }
      const cs = getComputedStyle(el);
      const outside = bgOf(el.parentElement);
      const width = parseFloat(cs.borderTopWidth);
      const border = width > 0 && cs.borderTopStyle !== 'none' ? ratio(over(rgba(cs.borderTopColor), outside), outside) : 0;
      const fill = ratio(bgOf(el), outside);
      out[name] = Math.max(border, fill);
    }
    return out;
  }, BOUNDARIES);
}

// Text that must reach 4.5:1 against what is behind it.
const TEXT: [string, string][] = [
  ['body text', 'main h1'],
  ['field label', 'void-field label, void-field .void-field-label'],
  ['field helper', 'void-field > void-field-helper'],
  ['field error', 'void-field .void-field-error, void-field [class*=error]'],
  ['input value', 'void-field[label="With error"] input'],
  ['outline button', 'void-button[color=default]:not([variant=filled]):not([disabled])'],
  ['filled button', 'void-button[variant=filled][color=info]'],
  ['badge', 'void-badge[color=error]'],
  ['outline badge', 'void-badge[variant=outline]'],
  ['tag', 'void-tag[color=success]'],
  ['alert', 'void-alert[color=info]'],
  ['inactive tab', 'void-tabs [role=tab][aria-selected=false]'],
  ['selected tab', 'void-tabs [role=tab][aria-selected=true]'],
  ['card body', 'void-card p'],
  ['table cell', 'void-table td'],
  ['stat label', 'void-stat [class*=label]'],
  ['breadcrumb link', 'void-breadcrumbs a'],
  ['calendar day', 'void-calendar .void-calendar-day:not(.selected)'],
  ['selected calendar day', 'void-calendar .void-calendar-day.selected'],
  ['toast', 'void-toast'],
];

async function textContrast(page: Page): Promise<Record<string, number | string>> {
  return page.evaluate((list) => {
    const { rgba, over, bgOf, ratio } = (window as any).__color;
    const out: Record<string, number | string> = {};
    for (const [name, sel] of list) {
      const el = document.querySelector(sel);
      if (!el) { out[name] = `no element for ${sel}`; continue; }
      const bg = bgOf(el);
      out[name] = ratio(over(rgba(getComputedStyle(el).color), bg), bg);
    }
    return out;
  }, TEXT);
}

for (const mode of MODES) {
  test.describe(mode.name, () => {
    if (mode.colorScheme) test.use({ colorScheme: mode.colorScheme });

    test('the page resolves to the expected scheme', async ({ page }) => {
      await load(page, `/kitchen?${mode.query}`);
      const lum = await page.evaluate(() => (window as any).__color.lum((window as any).__color.bgOf(document.body)));
      const light = mode.name.endsWith('light');
      expect(light ? lum > 0.5 : lum < 0.1, `page background luminance ${lum}`).toBe(true);
    });

    test('every control has a visible boundary (3:1)', async ({ page }) => {
      await load(page, `/kitchen?${mode.query}`);
      const found = await boundaries(page);
      const low = Object.entries(found).filter(([, v]) => typeof v === 'string' || v < 3);
      expect(low, JSON.stringify(found)).toEqual([]);
    });

    test('text reaches 4.5:1 against its rendered background', async ({ page }) => {
      await load(page, `/kitchen?${mode.query}`);
      const found = await textContrast(page);
      const low = Object.entries(found).filter(([, v]) => typeof v === 'string' || v < 4.5);
      expect(low, JSON.stringify(found)).toEqual([]);
    });
  });
}

test('every keyboard stop on the kitchen page shows a focus indicator of 3:1', async ({ page }) => {
  test.setTimeout(90_000);
  await load(page, '/kitchen');
  // Compare settled styles: a running transition would make focused and blurred look alike.
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  await page.locator('h1').click();
  const problems: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < 160; i++) {
    await page.keyboard.press('Tab');
    // 1. Record the focused element and the styles of it and three ancestors (a wrapper may draw the ring).
    const key = await page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      if (!a || a === document.body) return null;
      const els = [a, a.parentElement, a.parentElement?.parentElement, a.parentElement?.parentElement?.parentElement].filter(Boolean) as HTMLElement[];
      const snap = () => els.map((e) => { const c = getComputedStyle(e); return { outline: c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0 ? c.outlineColor : '', shadow: c.boxShadow, border: c.borderTopColor }; });
      (window as any).__focusProbe = { a, els, snap, focused: snap() };
      return a.outerHTML.slice(0, 80) + [...document.querySelectorAll('*')].indexOf(a);
    });
    if (!key) break;
    if (seen.has(key)) continue;
    seen.add(key);
    // 2. Blur, let a popup that opened on focus close again, and find what changed, and its contrast.
    // Only a popup closes on blur: an open disclosure or tree item stays expanded.
    // One call for the whole step: a round trip per part is slow in WebKit.
    const r = await page.evaluate(async () => {
      const { rgba, over, bgOf, ratio } = (window as any).__color;
      const p = (window as any).__focusProbe;
      p.a.blur();
      const owner = p.a.closest('[aria-expanded]');
      const popup = owner?.matches('[aria-haspopup], [role="combobox"]');
      while (popup && owner.getAttribute('aria-expanded') === 'true') await new Promise(requestAnimationFrame);
      await (window as any).__settle(document);
      const blurred = p.snap();
      for (let k = 0; k < p.els.length; k++) {
        const f = p.focused[k], u = blurred[k];
        const behind = bgOf(p.els[k].parentElement ?? p.els[k]);
        if (f.outline && f.outline !== u.outline) return { ok: ratio(over(rgba(f.outline), behind), behind) >= 3, how: `outline ${f.outline}` };
        if (f.shadow !== u.shadow && f.shadow !== 'none') {
          // The most opaque colour in the shadow list draws the ring.
          const colors: string[] = f.shadow.match(/(?:rgba?|color|oklab|oklch|lab|lch|hsla?)\([^)]*\)|#[0-9a-f]{3,8}\b/gi) ?? [];
          const color = colors.map((c) => [c, rgba(c)[3]] as const).sort((x, y) => y[1] - x[1])[0]?.[0] ?? 'transparent';
          return { ok: ratio(over(rgba(color), behind), behind) >= 3, how: `box-shadow ${color}` };
        }
        if (f.border !== u.border) return { ok: ratio(over(rgba(f.border), behind), over(rgba(u.border), behind)) >= 3, how: `border ${u.border} -> ${f.border} (3:1 change needed)` };
      }
      return { ok: false, how: 'no visible change on focus' };
    });
    // 3. Drawn where computed styles cannot see it (a range thumb, a pseudo-element): accept a pixel change.
    // Only these stops are photographed: two screenshots of every stop took most of this test's time.
    // The nearest ancestor with a box: a trigger part around the control is display: contents.
    const shotTarget = r.how === 'no visible change on focus' && (await page.evaluateHandle(() => {
      let el = (window as any).__focusProbe.a.parentElement as HTMLElement;
      while (el.parentElement && !el.getClientRects().length) el = el.parentElement;
      return el;
    }));
    const blurredShot = shotTarget && (await shotTarget.screenshot());
    await page.evaluate(() => (window as any).__focusProbe.a.focus());
    if (shotTarget && blurredShot) {
      await settle(page);
      if (!(await shotTarget.screenshot()).equals(blurredShot)) continue;
    }
    // The compose-input is checked by its own test below.
    if (!r.ok && !key.includes('void-compose-input')) problems.push(`${key.slice(0, 80)}: ${r.how}`);
  }
  expect(seen.size, 'keyboard stops visited').toBeGreaterThan(40);
  expect(problems).toEqual([]);
});

test('the compose-input focus indicator changes by 3:1', async ({ page }) => {
  await load(page, '/kitchen');
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
  // Every compose-input on the page (the plain one and the one with a toolbar).
  const all = page.locator('void-compose-input textarea');
  const count = await all.count();
  expect(count).toBeGreaterThanOrEqual(1);
  for (let i = 0; i < count; i++) {
    const ta = all.nth(i);
    const name = (await ta.getAttribute('aria-label')) ?? `#${i}`;
    await ta.focus();
    const r = await ta.evaluate((el) => {
      const { rgba, over, bgOf, ratio } = (window as any).__color;
      const els = [el, el.parentElement!, el.parentElement!.parentElement!];
      const snap = () => els.map((e) => { const c = getComputedStyle(e); return [c.outlineStyle !== 'none' ? c.outlineColor : '', c.boxShadow, c.borderTopColor]; });
      const f = snap();
      (el as HTMLElement).blur();
      const u = snap();
      let best = 1;
      els.forEach((e, k) => {
        const behind = bgOf(e.parentElement!);
        for (let j = 0; j < 3; j++) if (f[k][j] && f[k][j] !== u[k][j] && f[k][j] !== 'none') best = Math.max(best, ratio(over(rgba(f[k][j].match(/(?:rgba?|color|oklab)\([^)]*\)/)?.[0] ?? f[k][j]), behind), over(rgba(u[k][j].match(/(?:rgba?|color|oklab)\([^)]*\)/)?.[0] ?? 'transparent'), behind)));
      });
      return best;
    });
    expect(r, `compose-input ${name}`).toBeGreaterThanOrEqual(3);
  }
});

// A selected or highlighted item (WCAG 1.4.11): what marks it keeps 3:1 against
// the surface it sits on (the page for a list, a table or nav links, the
// floating surface for an option), and it is more than the hover fill. Every
// theme, every skin, dark and light. An option is marked by the focus ring, drawn
// inside it, so the ring keeps 3:1 against the option's fill as well. Menus and the
// select's picker have the same ring, which the focus-ring tests cover.
const THEMES = ['void', 'dune', 'console', 'orbit', 'capsule', 'aurora', 'iris', 'paper'];
const SELECTED_MARKUP = `
  <void-list aria-label="People">
    <void-list-item interactive>Grace Hopper</void-list-item>
    <void-list-item interactive selected>Ada Lovelace</void-list-item>
  </void-list>
  <void-nav-links aria-label="Sections"><a href="#a" aria-current="page">Overview</a><a href="#b">Settings</a></void-nav-links>
  <void-nav-links orientation="vertical" aria-label="Pages"><a href="#c" aria-current="page">Overview</a><a href="#d">Settings</a></void-nav-links>
  <void-table selectable aria-label="Orders"><table><thead><tr><th><input type="checkbox" aria-label="Select all"></th><th>Order</th></tr></thead><tbody>
    <tr data-value="1"><td><input type="checkbox" aria-label="Select 1"></td><td>1</td></tr>
    <tr data-value="2"><td><input type="checkbox" aria-label="Select 2" checked></td><td>2</td></tr>
  </tbody></table></void-table>
  <void-compose-input aria-label="Message" value="@" open>
    <void-compose-input-suggestions>
      <void-option value="ada">Ada Lovelace</void-option>
      <void-option value="grace">Grace Hopper</void-option>
    </void-compose-input-suggestions>
  </void-compose-input>
  <void-combobox aria-label="Country">
    <void-combobox-content><void-option value="ca">Canada</void-option><void-option value="fr">France</void-option></void-combobox-content>
  </void-combobox>
  <void-multiselect aria-label="Labels">
    <void-multiselect-content><void-option value="bug">Bug</void-option><void-option value="docs">Docs</void-option></void-multiselect-content>
  </void-multiselect>`;
// [name, selector of the marked element, levels up to the surface it sits on]
type Case = [string, string, number];
const STATIC: Case[] = [
  ['list item[selected]', 'void-list-item[selected]', 1],
  ['nav link[aria-current]', 'void-nav-links:not([orientation]) > a[aria-current="page"]', 1],
  ['vertical nav link[aria-current]', 'void-nav-links[orientation="vertical"] > a[aria-current="page"]', 1],
  ['table row[aria-selected]', 'void-table tbody tr[aria-selected="true"] > td:first-child', 2],
  ['suggestion[active]', 'void-compose-input-suggestions > void-option[active]', 1],
];
// Popups opened from the keyboard one at a time: [control to focus, cases].
const POPUPS: [string, Case[]][] = [
  ['.void-combobox-input', [['combobox option[active]', 'void-combobox-content > void-option[active]', 1]]],
  ['.void-multiselect-trigger', [['multiselect option[active]', 'void-multiselect-content > void-option[active]', 1]]],
];

/** Loads the stylesheet of every theme, and of the skin, and checks that each one applies: theme.css holds none of them. */
async function loadLooks(page: Page, skin: string) {
  for (const name of [...THEMES, ...(skin === 'none' ? [] : [skin])]) await page.addStyleTag({ url: `/build/${name}.css` });
  const unstyled = await page.evaluate(([themes, skin]) => {
    const root = document.documentElement;
    // What themes and skins set: knobs, and the role tokens a skin restyles.
    const look = () => {
      const cs = getComputedStyle(root);
      return ['accent-hue', 'accent-chroma', 'neutral-hue', 'neutral-chroma', 'radius', 'density', 'font-sans', 'font-mono', 'container-border', 'container-shadow', 'control-radius', 'item-surface-selected', 'item-ink-selected'].map((p) => cs.getPropertyValue(`--void-${p}`)).join('|');
    };
    const plain = look();
    const same: string[] = [];
    // The void theme is the default look, so it alone may equal the page without a theme.
    for (const theme of themes.filter((t) => t !== 'void')) {
      root.setAttribute('data-void-theme', theme);
      if (look() === plain) same.push(theme);
    }
    root.removeAttribute('data-void-theme');
    if (skin !== 'none') {
      root.setAttribute('data-void-skin', skin);
      if (look() === plain) same.push(skin);
    }
    return same;
  }, [THEMES, skin] as const);
  expect(unstyled, 'themes and skins that change nothing').toEqual([]);
}

async function measureSelected(page: Page, cases: Case[]) {
  const problems: string[] = [];
  for (const theme of THEMES) {
    const found = await page.evaluate(([theme, cases]) => {
      document.documentElement.setAttribute('data-void-theme', theme);
      const { rgba, over, bgOf, ratio } = (window as any).__color;
      const out: Record<string, number | string> = {};
      for (const [name, sel, up] of cases) {
        const el = document.querySelector(sel) as HTMLElement;
        if (!el) { out[`${name}: present`] = 'missing'; continue; }
        let surface = el;
        for (let i = 0; i < up; i++) surface = surface.parentElement!;
        const outside = bgOf(surface);
        const fill = bgOf(el);
        // The hover fill, painted on the same surface.
        const probe = document.createElement('div');
        probe.style.background = 'var(--void-color-bg-hover)';
        surface.append(probe);
        const hover = bgOf(probe);
        probe.remove();
        const cs = getComputedStyle(el);
        const bar = cs.boxShadow.match(/(?:rgba?|color|oklab|oklch)\([^)]*\)/)?.[0];
        const barWidth = Math.max(...(cs.boxShadow.replace(/(?:rgba?|color|oklab|oklch)\([^)]*\)/g, '').match(/-?[\d.]+px/g) ?? ['0px']).map((v) => Math.abs(parseFloat(v))));
        // The ring of an option lies on its fill, beside the surface: the lower of the two ratios counts.
        const ring = cs.outlineStyle === 'solid' && parseFloat(cs.outlineWidth) >= 2 ? Math.min(...[outside, fill].map((on) => ratio(over(rgba(cs.outlineColor), on), on))) : 0;
        if (sel.includes('void-option')) {
          out[`${name}: ring on its surface and its fill`] = ring;
          out[`${name}: text on its fill`] = ratio(over(rgba(cs.color), fill), fill);
          continue;
        }
        // The indicator: the bar where there is one, else the fill itself (a solid accent fill, or a skin's).
        const barRatio = bar && barWidth >= 2 ? ratio(over(rgba(bar), outside), outside) : 0;
        out[`${name}: indicator on its surface`] = Math.max(barRatio, ratio(fill, outside));
        out[`${name}: text on its fill`] = ratio(over(rgba(cs.color), fill), fill);
        out[`${name}: differs from hover`] = barRatio >= 3 || ratio(fill, hover) >= 3 ? 'yes' : `bar ${barRatio}, fill vs hover ${ratio(fill, hover)}`;
      }
      return out;
    }, [theme, cases] as const);
    for (const [k, v] of Object.entries(found)) {
      const min = k.endsWith('text on its fill') ? 4.5 : 3;
      if (typeof v === 'string' ? v !== 'yes' : v < min) problems.push(`${theme}: ${k} = ${v}`);
    }
  }
  return problems;
}

/** Opens each popup from the keyboard and measures its active option. */
async function measurePopups(page: Page) {
  const problems: string[] = [];
  for (const [control, cases] of POPUPS) {
    await page.locator(control).focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator(cases[0][1])).toHaveCount(1);
    await settle(page);
    problems.push(...await measureSelected(page, cases));
    await page.keyboard.press('Escape');
  }
  return problems;
}

test.describe('selected and active items', () => {
  for (const skin of ['none', 'loft', 'slab']) for (const scheme of ['dark', 'light']) {
    test(`are marked by 3:1 against their surface and differ from hover (${scheme}, skin: ${skin})`, async ({ page }) => {
      await load(page, `/blank?theme=${scheme}`);
      await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
      await loadLooks(page, skin);
      await page.evaluate((html) => { document.getElementById('root')!.innerHTML = html; }, SELECTED_MARKUP);
      await settle(page);
      await expect(page.locator('void-compose-input-suggestions')).toHaveCSS('opacity', '1');
      await expect(page.locator('void-compose-input-suggestions > void-option[active]')).toHaveCount(1);
      await expect(page.locator('void-table tbody tr[aria-selected="true"]')).toHaveCount(1);

      const problems = [...await measureSelected(page, STATIC), ...await measurePopups(page)];
      expect(problems).toEqual([]);
    });
  }

  // What a selected row holds is drawn for the page, so it has to stay readable on the row's fill.
  const CELLS = '<td><input type="checkbox" aria-label="Select" checked></td><td><span class="t">Alpha</span></td><td><span class="t" data-void-type="caption">Quiet</span></td><td><void-button class="t" variant="ghost">Edit</void-button></td><td><void-checkbox checked>On</void-checkbox><void-checkbox>Off</void-checkbox></td>';
  const rows = (attrs: string) => `<void-table selectable ${attrs} aria-label="Orders"><table><thead><tr><th><input type="checkbox" aria-label="Select all"></th><th>Name</th><th>Note</th><th>Action</th><th>Box</th></tr></thead><tbody>
    <tr data-value="1">${CELLS}</tr><tr data-value="2">${CELLS}</tr></tbody></table></void-table>`;
  const VARIANTS = ['', 'striped', 'hoverable', 'scrollable sticky-column', 'striped hoverable scrollable sticky-column', 'stack="always"', 'stack="always" sticky-column'];
  for (const skin of ['none', 'loft', 'slab']) for (const scheme of ['dark', 'light']) {
    test(`everything in a selected table row is readable (${scheme}, skin: ${skin})`, async ({ page }) => {
      await load(page, `/blank?theme=${scheme}`);
      await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
      await loadLooks(page, skin);
      await page.evaluate((html) => { document.getElementById('root')!.innerHTML = html; }, VARIANTS.map(rows).join(''));
      await settle(page);
      await expect(page.locator('void-table tbody tr[aria-selected="true"]')).toHaveCount(2 * VARIANTS.length);
      const problems = await page.evaluate((themes) => {
        const { rgba, over, bgOf, ratio } = (window as any).__color;
        const out: string[] = [];
        for (const theme of themes) {
          document.documentElement.setAttribute('data-void-theme', theme);
          for (const table of document.querySelectorAll('void-table')) {
            const need = (what: string, color: string, fill: number[], min: number) => {
              const r = ratio(over(rgba(color), fill), fill);
              if (r < min) out.push(`${theme}, [${table.getAttributeNames().join(' ')}]: ${what} = ${r}`);
            };
            for (const el of table.querySelectorAll('tbody .t')) need(el.textContent!, getComputedStyle(el).color, bgOf(el), 4.5);
            for (const box of table.querySelectorAll('tbody .void-checkbox-box')) need('checkbox', getComputedStyle(box).borderTopColor, bgOf(box.parentElement), 3);
          }
        }
        return out;
      }, THEMES);
      expect(problems).toEqual([]);
    });
  }

  test('the fill of a selected row wins over the stripe, the hover fill and a sticky cell, and its ink follows', async ({ page }) => {
    await load(page, '/blank?theme=light');
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; } :root { --void-item-surface-selected: rgb(0, 0, 0); --void-item-ink-selected: rgb(255, 255, 255); }' });
    await page.evaluate((html) => { document.getElementById('root')!.innerHTML = html; }, VARIANTS.map(rows).join(''));
    await settle(page);
    const tables = page.locator('void-table');
    for (const [i, attrs] of VARIANTS.entries()) {
      const row = tables.nth(i).locator('tbody tr').nth(1);
      await row.hover();
      await expect(row, attrs).toHaveCSS('background-color', 'rgb(0, 0, 0)');
      const cell = row.locator('td').first();
      await expect(cell, attrs).toHaveCSS('color', 'rgb(255, 255, 255)');
      const sticky = attrs.includes('sticky-column') && !attrs.includes('stack');
      // Stacked, no cell paints a block of the table's own surface over the fill.
      const stacked = attrs.includes('stack');
      if (stacked) await expect(cell, attrs).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      // The bar is on the first cell of a table row, and on the whole block of a stacked one.
      await expect(stacked ? row : cell, attrs).toHaveCSS('box-shadow', /2px 0px 0px 0px inset/);
      await expect(stacked ? cell : row, attrs).toHaveCSS('box-shadow', 'none');
      await expect(cell, attrs).toHaveCSS('background-image', sticky ? 'linear-gradient(rgb(0, 0, 0), rgb(0, 0, 0))' : 'none');
    }
  });

  for (const skin of ['none', 'loft', 'slab']) for (const scheme of ['dark', 'light']) {
    test(`the checkbox of the active multiselect option keeps 3:1 (${scheme}, skin: ${skin})`, async ({ page }) => {
      await load(page, `/blank?theme=${scheme}`);
      await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
      await loadLooks(page, skin);
      await page.evaluate((html) => { document.getElementById('root')!.innerHTML = html; }, SELECTED_MARKUP);
      await settle(page);
      await page.locator('.void-multiselect-trigger').focus();
      await page.keyboard.press('ArrowDown');
      const active = page.locator('void-multiselect-content > void-option[active]');
      await expect(active).toHaveCount(1);
      for (const checked of [false, true]) {
        if (checked) await page.keyboard.press('Enter');
        await expect(page.locator('void-multiselect-content > void-option[active][aria-selected="true"]')).toHaveCount(checked ? 1 : 0);
        await settle(page);
        const problems = await active.evaluate((el, themes) => {
          const { rgba, over, bgOf, ratio } = (window as any).__color;
          const out: string[] = [];
          for (const theme of themes) {
            document.documentElement.setAttribute('data-void-theme', theme);
            const fill = bgOf(el);
            const box = getComputedStyle(el, '::before');
            const edge = ratio(over(rgba(box.borderTopColor), fill), fill);
            if (edge < 3) out.push(`${theme}: edge = ${edge}`);
            if (el.getAttribute('aria-selected') !== 'true') continue;
            const inside = over(rgba(box.backgroundColor), fill);
            const mark = ratio(over(rgba(getComputedStyle(el, '::after').backgroundColor), inside), inside);
            if (mark < 3) out.push(`${theme}: check mark = ${mark}`);
          }
          return out;
        }, THEMES);
        expect(problems, checked ? 'chosen' : 'not chosen').toEqual([]);
      }
    });
  }

  test('the measurement reports a theme whose colours are broken, and only that one', async ({ page }) => {
    await load(page, '/blank?theme=dark');
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
    await loadLooks(page, 'none');
    await page.addStyleTag({ content: '[data-void-theme="dune"] { --void-color-accent: var(--void-color-bg); --void-color-text: var(--void-color-bg); }' });
    await page.evaluate((html) => { document.getElementById('root')!.innerHTML = html; }, SELECTED_MARKUP);
    await settle(page);
    const problems = await measureSelected(page, STATIC);
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.filter((p) => !p.startsWith('dune: '))).toEqual([]);
  });
});

test.describe('nested data-theme', () => {
  const REGION = `<void-card><void-card-header><void-card-title>Card</void-card-title></void-card-header><void-card-body><p>Text in the region</p><void-input value="input"></void-input><void-button>Outline</void-button><void-button variant="filled">Filled</void-button><void-select aria-label="Pick"><select><option>Opt</option></select></void-select><void-checkbox checked>Check</void-checkbox><void-alert color="info"><void-alert-description>Info</void-alert-description></void-alert><void-badge color="error">Err</void-badge></void-card-body></void-card>`;
  for (const [outer, inner] of [['dark', 'light'], ['light', 'dark']]) {
    test(`a ${inner} region inside a ${outer} page uses the ${inner} tokens and keeps text readable`, async ({ page }) => {
      await load(page, `/blank?theme=${outer}`);
      await page.evaluate(([html, inner]) => {
        const d = document.createElement('div');
        d.id = 'nest';
        d.dataset.theme = inner;
        d.style.padding = '1rem';
        d.innerHTML = html;
        document.getElementById('root')!.append(d);
      }, [REGION, inner]);
      await settle(page);
      const r = await page.evaluate(() => {
        const { rgba, over, bgOf, ratio, lum } = (window as any).__color;
        const n = document.getElementById('nest')!;
        const pairs: Record<string, number> = {};
        for (const sel of ['void-card p', 'void-input input', 'void-button:not([variant=filled])', 'void-button[variant=filled]', 'void-select select', 'void-checkbox', 'void-alert', 'void-badge']) {
          const e = n.querySelector(sel)!;
          const bg = bgOf(e);
          pairs[sel] = ratio(over(rgba(getComputedStyle(e).color), bg), bg);
        }
        return { cardLum: lum(bgOf(n.querySelector('void-card'))), colorScheme: getComputedStyle(n).colorScheme, pairs };
      });
      expect(inner === 'light' ? r.cardLum > 0.5 : r.cardLum < 0.1, `card background luminance ${r.cardLum}`).toBe(true);
      expect(r.colorScheme).toContain(inner);
      expect(Object.entries(r.pairs).filter(([, v]) => v < 4.5), JSON.stringify(r.pairs)).toEqual([]);
    });
  }
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('nothing animates forever, and transitions are effectively instant', async ({ page }) => {
    await load(page, '/kitchen');
    await page.evaluate(async () => {
      (document.querySelector('void-progress') as any).indeterminate = true;
      (document.querySelector('void-indicator') as any).ping = true;
      await (window as any).__settle();
    });
    const looping = await page.evaluate(() =>
      document.getAnimations()
        .filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations === Infinity)
        .map((a) => `${(a.effect as KeyframeEffect).target?.tagName.toLowerCase()} ${(a as CSSAnimation).animationName ?? ''}`),
    );
    // A spinner is the one sanctioned exception: it is the only signal that work is in progress.
    expect(looping.filter((l) => !l.startsWith('void-spinner') && !l.includes('spin'))).toEqual([]);
    await page.locator('#s-nav void-accordion-item').first().getByRole('button').click();
    const slow = await page.evaluate(() =>
      document.getAnimations()
        // An animation on a scroll timeline (the edge fade of a scrolling row) has no duration in
        // time: it moves only as the user scrolls. Firefox reports a nominal one for it.
        .filter((a) => a.timeline === document.timeline)
        .filter((a) => (Number(a.effect?.getComputedTiming().duration) || 0) > 50 && !(a.effect as KeyframeEffect).target?.closest('void-spinner'))
        .map((a) => `${(a.effect as KeyframeEffect).target?.tagName.toLowerCase()}.${(a.effect as KeyframeEffect).target?.className} ${(a as CSSTransition).transitionProperty ?? (a as CSSAnimation).animationName} ${a.effect?.getComputedTiming().duration}ms`),
    );
    expect(slow).toEqual([]);
  });
});

test.describe('forced colours', () => {
  test.use({ forcedColors: 'active' });

  test('checked, pressed and selected states stay distinguishable', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only in Playwright');
    await load(page, '/blank');
    expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
    await page.evaluate(() => {
      document.getElementById('root')!.innerHTML = `
        <void-checkbox id="c0">Off</void-checkbox><void-checkbox id="c1" checked>On</void-checkbox>
        <void-switch id="s0">Off</void-switch><void-switch id="s1" checked>On</void-switch>
        <void-radio-group label="R" value="b"><void-radio id="r0" value="a">A</void-radio><void-radio id="r1" value="b">B</void-radio></void-radio-group>
        <void-toggle id="t0">Off</void-toggle><void-toggle id="t1" pressed>On</void-toggle>
        <void-segmented-control value="b" aria-label="S"><void-segmented-control-item id="g0" value="a">A</void-segmented-control-item><void-segmented-control-item id="g1" value="b">B</void-segmented-control-item></void-segmented-control>
        <void-list aria-label="L"><void-list-item id="l0" interactive>Item</void-list-item><void-list-item id="l1" interactive selected>Item</void-list-item></void-list>`;
    });
    await settle(page);
    // Off and on must not render identically: compare every painted pixel of the pair.
    for (const [off, on] of [['c0', 'c1'], ['s0', 's1'], ['r0', 'r1'], ['t0', 't1'], ['g0', 'g1'], ['l0', 'l1']]) {
      const a = await page.locator(`#${off}`).screenshot();
      const b = await page.locator(`#${on}`).screenshot();
      // Labels differ ("Off"/"On"), so compare only the indicator area where one exists.
      const box = async (id: string) => page.locator(`#${id} [class*=box], #${id} [class*=track], #${id} [class*=circle]`).first();
      const ind0 = await box(off), ind1 = await box(on);
      if ((await ind0.count()) && (await ind1.count())) {
        expect((await ind0.screenshot()).equals(await ind1.screenshot()), `${off} and ${on} indicators look the same`).toBe(false);
      } else {
        expect(a.equals(b), `${off} and ${on} look the same`).toBe(false);
        const styles = await page.evaluate(([x, y]) => [x, y].map((id) => { const c = getComputedStyle(document.getElementById(id)!); return `${c.backgroundColor}|${c.borderTopColor}|${c.outlineStyle}|${c.color}`; }), [off, on]);
        expect(styles[0], `${off} and ${on} have identical colours in forced-colours mode`).not.toBe(styles[1]);
      }
    }
  });

  // The browser paints a Canvas backing behind the text it forces. Computed styles do not show
  // it (a Highlight fill with HighlightText on it looks correct there), so this reads pixels.
  const ROWS = `
    <void-list aria-label="People">
      <void-list-item interactive><span>Ada Lovelace</span></void-list-item>
      <void-list-item interactive selected id="row"><span>Ada Lovelace</span> <small style="color: gray">Secondary</small> <void-badge>Badge</void-badge> <a href="#l">Link</a></void-list-item>
    </void-list>
    <void-list dividers aria-label="Orders"><void-list-item>One</void-list-item><void-list-item selected>Two</void-list-item></void-list>
    <void-emoji-picker></void-emoji-picker>
    <void-sticker-picker stickers='[{"value":"s","label":"S","src":"data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7","category":"C"}]'></void-sticker-picker>
    <void-calendar value="2026-11-10"></void-calendar>
    <void-pagination id="pages" total="20" value="6"></void-pagination>
    <void-pagination id="page-links" total="20" value="6" href-template="#p{page}"></void-pagination>
    <void-segmented-control value="b" aria-label="View"><void-segmented-control-item value="a">List</void-segmented-control-item><void-segmented-control-item value="b">Board</void-segmented-control-item></void-segmented-control>
    <void-reaction value="+1" count="3" pressed>+1</void-reaction>`;
  const SELECTED: [string, string][] = [
    ['list item', 'void-list:not([dividers]) void-list-item[selected]'],
    ['divided list item', 'void-list[dividers] void-list-item[selected]'],
    ['nav link', 'void-nav-links:not([orientation]) > a[aria-current="page"]'],
    ['vertical nav link', 'void-nav-links[orientation="vertical"] > a[aria-current="page"]'],
    ['table row', 'void-table tbody tr[aria-selected="true"]'],
    ['suggestion', 'void-compose-input-suggestions > void-option[active]'],
    ['segment', 'void-segmented-control-item[aria-checked="true"]'],
    ['calendar day', '.void-calendar-day.selected'],
    ['emoji tab', '.void-emoji-picker-tab[aria-selected="true"]'],
    ['sticker tab', '.void-sticker-picker-tab[aria-selected="true"]'],
    // Not the checked skin tone: its label is a colour emoji, not text. Its state and focus ring are checked below.
    ['current page', '#pages [aria-current="page"]'],
    ['current page link', '#page-links [aria-current="page"]'],
    ['reaction', 'void-reaction[pressed]'],
  ];

  /** For one selected element: the contrast of each run of text as painted, and how much of it is painted in Highlight. */
  async function painted(page: Page, selector: string) {
    await page.locator(selector).first().scrollIntoViewIfNeeded();
    const shot = (await page.screenshot({ animations: 'disabled' })).toString('base64');
    return page.evaluate(async ([b64, sel]) => {
      const { rgba, ratio } = (window as any).__color;
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      const el = document.querySelector(sel)!;
      // Every colour in a box with its number of pixels, the most common (the backing) first.
      const colours = (r: DOMRect, inset: number) => {
        const x = Math.ceil(r.left) + inset, y = Math.ceil(r.top) + inset;
        const { data } = ctx.getImageData(x, y, Math.max(1, Math.floor(r.right) - inset - x), Math.max(1, Math.floor(r.bottom) - inset - y));
        const count = new Map<string, number>();
        for (let i = 0; i < data.length; i += 4) {
          const key = `${data[i]},${data[i + 1]},${data[i + 2]}`;
          count.set(key, (count.get(key) ?? 0) + 1);
        }
        return [...count].sort((a, b) => b[1] - a[1]).map(([k, n]) => [k.split(',').map(Number), n] as [number[], number]);
      };
      const text: Record<string, number> = {};
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent!.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const found = colours(range.getBoundingClientRect(), 1);
        text[n.textContent!.trim()] = Math.max(...found.map(([c]) => ratio([...c, 1], [...found[0][0], 1])));
      }
      const probe = document.createElement('div');
      probe.style.cssText = 'forced-color-adjust: none; background: Highlight';
      document.body.append(probe);
      // Highlight may be translucent: what is painted is Highlight over Canvas.
      const highlight = rgba(getComputedStyle(probe).backgroundColor);
      probe.style.background = 'Canvas';
      const canvasColour = rgba(getComputedStyle(probe).backgroundColor);
      probe.remove();
      const all = colours(el.getBoundingClientRect(), 0);
      const solid = [0, 1, 2].map((i) => highlight[i] * highlight[3] + canvasColour[i] * (1 - highlight[3]));
      const marked = all.filter(([c]) => c.every((v, i) => Math.abs(v - solid[i]) <= 3)).reduce((t, [, n]) => t + n, 0);
      return { text, marked };
    }, [shot, selector] as const);
  }

  /** Pixels of a box that differ between two pictures of it, by 3:1 (WCAG 1.4.11, 2.4.13) unless another contrast is given. */
  const changed = (page: Page, a: Buffer, b: Buffer, contrast = 3) => page.evaluate(async ([shots, least]) => {
    const { ratio } = (window as any).__color;
    const [x, y] = await Promise.all(shots.map(async (b64) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }));
      const ctx = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height }).getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      return ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
    }));
    let n = 0;
    for (let i = 0; i < x.length; i += 4) if (ratio([x[i], x[i + 1], x[i + 2], 1], [y[i], y[i + 1], y[i + 2], 1]) >= least) n++;
    return n;
  }, [[a.toString('base64'), b.toString('base64')], contrast] as const);

  // Every part that can be selected and focused at once: [name, what is focused, what the ring is drawn on].
  const SEGMENTS = '<void-segmented-control-item value="a">List</void-segmented-control-item><void-segmented-control-item value="b">Board</void-segmented-control-item>';
  const FOCUSABLE_MARKUP = `
    <void-segmented-control id="seg" value="b" aria-label="View">${SEGMENTS}</void-segmented-control>
    <void-segmented-control id="seg-color" color="success" value="b" aria-label="Colour">${SEGMENTS}</void-segmented-control>
    <void-segmented-control id="seg-off" aria-disabled="true" value="b" aria-label="Unavailable">${SEGMENTS}</void-segmented-control>
    <void-segmented-control id="seg-item-off" value="b" aria-label="One unavailable"><void-segmented-control-item value="a">List</void-segmented-control-item><void-segmented-control-item value="b" aria-disabled="true">Board</void-segmented-control-item></void-segmented-control>
    <void-calendar value="2026-11-10"></void-calendar>
    <void-emoji-picker></void-emoji-picker>
    <void-sticker-picker stickers='[{"value":"s","label":"S","src":"data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7","category":"C"}]'></void-sticker-picker>
    <void-list aria-label="People"><void-list-item interactive>Grace</void-list-item><void-list-item interactive selected>Ada</void-list-item></void-list>
    <void-tabs value="a"><void-tabs-list aria-label="T"><void-tabs-trigger value="a">One</void-tabs-trigger><void-tabs-trigger value="b">Two</void-tabs-trigger></void-tabs-list><void-tabs-content value="a">1</void-tabs-content><void-tabs-content value="b">2</void-tabs-content></void-tabs>
    <void-nav-links aria-label="Sections"><a href="#a" aria-current="page">Overview</a><a href="#b">Settings</a></void-nav-links>
    <void-nav-links orientation="vertical" aria-label="Pages"><a href="#c" aria-current="page">Overview</a><a href="#d">Settings</a></void-nav-links>
    <void-pagination id="page-links" total="20" value="6" href-template="#p{page}"></void-pagination>
    <void-checkbox checked>Checkbox</void-checkbox>
    <void-radio-group label="R" value="b"><void-radio value="a">A</void-radio><void-radio value="b">B</void-radio></void-radio-group>
    <void-switch checked>Switch</void-switch>
    <void-toggle id="toggle" pressed>Toggle</void-toggle>
    <void-toggle id="toggle-filled" variant="filled" pressed>Toggle</void-toggle>
    <void-reaction value="+1" count="3" pressed>+1</void-reaction>
    <void-nav-menu aria-label="Main"><void-nav-menu-item current><void-nav-menu-trigger><a href="#e">Home</a></void-nav-menu-trigger></void-nav-menu-item></void-nav-menu>
    <void-carousel aria-label="Slides"><void-carousel-content><void-carousel-item>1</void-carousel-item><void-carousel-item>2</void-carousel-item></void-carousel-content><void-carousel-indicators></void-carousel-indicators></void-carousel>
    <void-slider label="Volume" value="100"></void-slider>`;
  const FOCUSABLE: [string, string, string?][] = [
    ['segment', '#seg [aria-checked="true"]'],
    ['coloured segment', '#seg-color [aria-checked="true"]'],
    ['segment of an unavailable control', '#seg-off [aria-checked="true"]'],
    ['unavailable segment', '#seg-item-off [aria-checked="true"]'],
    ['calendar day', '.void-calendar-day.selected'],
    ['emoji tab', '.void-emoji-picker-tab[aria-selected="true"]'],
    ['sticker tab', '.void-sticker-picker-tab[aria-selected="true"]'],
    ['emoji skin tone', '.void-emoji-picker-tone[aria-checked="true"]'],
    ['list item', 'void-list-item[selected]'],
    ['tab', 'void-tabs-trigger[aria-selected="true"]'],
    ['nav link', 'void-nav-links:not([orientation]) > a[aria-current="page"]'],
    ['vertical nav link', 'void-nav-links[orientation="vertical"] > a[aria-current="page"]'],
    ['current page link', '#page-links [aria-current="page"]'],
    ['checkbox', 'void-checkbox', 'void-checkbox .void-checkbox-box'],
    ['radio', 'void-radio[checked]', 'void-radio[checked] .void-radio-circle'],
    ['switch', 'void-switch', 'void-switch .void-switch-track'],
    ['toggle', '#toggle'],
    ['filled toggle', '#toggle-filled'],
    ['reaction', 'void-reaction[pressed]'],
    ['nav menu item', 'void-nav-menu-item[current] a'],
    ['carousel dot', 'void-carousel-indicators > [aria-selected="true"]'],
    ['slider', 'void-slider input'],
  ];

  // Every state a user has to see, as [name, the element that shows it, off, on]: the same element is
  // photographed in both, so a difference between two labels cannot pass for a mark of the state.
  type Act = (page: Page) => Promise<unknown>;
  type StateCase = [string, string, Act, Act, number?];
  const put = (host: string, name: string, value: string | null): Act => (page) =>
    page.locator(host).evaluate((e, [n, v]) => (v === null ? e.removeAttribute(n!) : e.setAttribute(n!, v)), [name, value] as const);
  const flag = (name: string, host: string, attr: string, shown = host, contrast?: number): StateCase => [name, shown, put(host, attr, null), put(host, attr, attr.startsWith('aria-') ? 'true' : ''), contrast];
  const pick = (name: string, host: string, attr: string, off: string, on: string, shown: string): StateCase => [name, shown, put(host, attr, off), put(host, attr, on)];
  const current = (name: string, host: string): StateCase => [name, host, put(host, 'aria-current', null), put(host, 'aria-current', 'page')];
  // The date the calendars take for today.
  const today = (date: string): Act => async (page) => {
    await page.clock.setFixedTime(new Date(`${date}T12:00:00`));
    await page.locator('void-calendar').evaluateAll((all: any[]) => all.forEach((e) => e.requestUpdate()));
  };
  const click = (selector: string): Act => (page) => page.locator(selector).evaluate((e: HTMLElement) => e.click());
  const press = (control: string, ...keys: string[]): Act => async (page) => {
    await page.locator(control).focus();
    for (const key of keys) await page.keyboard.press(key);
  };
  const STATES_MARKUP = `
    <p><void-checkbox id="st-check">Checkbox</void-checkbox> <void-checkbox id="st-mixed">Mixed</void-checkbox> <void-switch id="st-switch">Switch</void-switch></p>
    <void-radio-group id="st-radio" label="R" value="a"><void-radio value="a">A</void-radio><void-radio value="b">B</void-radio></void-radio-group>
    <p><void-toggle id="st-toggle">Toggle</void-toggle> <void-toggle id="st-toggle-filled" variant="filled">Toggle</void-toggle> <void-toggle id="st-toggle-off" disabled>Toggle</void-toggle></p>
    <void-toggle-group id="st-group" value="a" aria-label="Style"><void-toggle value="a">Bold</void-toggle><void-toggle value="b">Italic</void-toggle></void-toggle-group>
    <p><void-reaction id="st-reaction" value="+1" count="3">+1</void-reaction> <void-reaction id="st-reaction-filled" variant="filled" value="+1" count="3">+1</void-reaction> <void-reaction id="st-reaction-off" disabled value="+1" count="3">+1</void-reaction></p>
    <void-segmented-control id="st-seg" value="a" aria-label="View">${SEGMENTS}</void-segmented-control>
    <void-segmented-control id="st-seg-off" aria-disabled="true" value="a" aria-label="Unavailable">${SEGMENTS}</void-segmented-control>
    <void-tabs id="st-tabs" value="a"><void-tabs-list aria-label="T"><void-tabs-trigger value="a">One</void-tabs-trigger><void-tabs-trigger value="b">Two</void-tabs-trigger></void-tabs-list><void-tabs-content value="a">1</void-tabs-content><void-tabs-content value="b">2</void-tabs-content></void-tabs>
    <void-list aria-label="People"><void-list-item id="st-item" interactive>Ada</void-list-item></void-list>
    <void-table aria-label="Orders"><table><thead><tr><th>Order</th><th>Total</th></tr></thead><tbody><tr id="st-row"><td>1</td><td>20</td></tr></tbody></table></void-table>
    <void-table sticky-column aria-label="Wide"><table><thead><tr><th>Order</th><th>Total</th></tr></thead><tbody><tr id="st-row-sticky"><td>1</td><td>20</td></tr></tbody></table></void-table>
    <void-nav-links aria-label="Sections"><a id="st-link" href="#a">Overview</a><a href="#b">Settings</a></void-nav-links>
    <void-nav-links orientation="vertical" aria-label="Pages"><a id="st-link-vertical" href="#c">Overview</a><a href="#d">Settings</a></void-nav-links>
    <void-nav-menu aria-label="Main"><void-nav-menu-item id="st-menu"><void-nav-menu-trigger><a href="#e">Home</a></void-nav-menu-trigger></void-nav-menu-item></void-nav-menu>
    <void-nav-menu orientation="vertical" aria-label="Side"><void-nav-menu-item id="st-menu-vertical"><void-nav-menu-trigger><a href="#f">Home</a></void-nav-menu-trigger></void-nav-menu-item></void-nav-menu>
    <void-pagination id="st-pages" total="3" value="1"></void-pagination>
    <void-pagination id="st-page-links" total="3" value="1" href-template="#p{page}"></void-pagination>
    <void-stepper id="st-steps" steps="Cart,Pay,Done" value="0"></void-stepper>
    <void-carousel id="st-slides" aria-label="Slides"><void-carousel-content><void-carousel-item>1</void-carousel-item><void-carousel-item>2</void-carousel-item></void-carousel-content><void-carousel-indicators></void-carousel-indicators></void-carousel>
    <void-calendar id="st-cal" value="2026-11-10"></void-calendar>
    <void-calendar id="st-cal-months" value="2026-11-10"></void-calendar>
    <void-calendar id="st-cal-years" value="2026-11-10"></void-calendar>
    <void-emoji-picker id="st-emoji"></void-emoji-picker>
    <void-combobox id="st-combo" aria-label="Fruit"><void-combobox-content><void-option value="a">Apple</void-option><void-option value="b">Banana</void-option></void-combobox-content></void-combobox>
    <void-multiselect id="st-multi" aria-label="Labels"><void-multiselect-content><void-option value="a">Bug</void-option><void-option value="b">Docs</void-option></void-multiselect-content></void-multiselect>`;
  // The current breadcrumb is not here: it is the last one and not a link, and has no mark of its own in any mode.
  const STATES: StateCase[] = [
    // Drawn at half opacity: WCAG asks no contrast of an unavailable control, but its state still shows.
    flag('disabled toggle', '#st-toggle-off', 'pressed', '#st-toggle-off', 1.5),
    flag('disabled reaction', '#st-reaction-off', 'pressed', '#st-reaction-off', 1.5),
    flag('checked checkbox', '#st-check', 'checked', '#st-check .void-checkbox-box'),
    flag('mixed checkbox', '#st-mixed', 'indeterminate', '#st-mixed .void-checkbox-box'),
    flag('switch', '#st-switch', 'checked', '#st-switch .void-switch-track'),
    pick('radio', '#st-radio', 'value', 'a', 'b', '#st-radio void-radio[value="b"] .void-radio-circle'),
    flag('toggle', '#st-toggle', 'pressed'),
    flag('filled toggle', '#st-toggle-filled', 'pressed'),
    pick('toggle in a group', '#st-group', 'value', 'a', 'b', '#st-group void-toggle[value="b"]'),
    flag('reaction', '#st-reaction', 'pressed'),
    flag('filled reaction', '#st-reaction-filled', 'pressed'),
    pick('segment', '#st-seg', 'value', 'a', 'b', '#st-seg [value="b"]'),
    pick('segment of an unavailable control', '#st-seg-off', 'value', 'a', 'b', '#st-seg-off [value="b"]'),
    pick('tab', '#st-tabs', 'value', 'a', 'b', '#st-tabs void-tabs-trigger[value="b"]'),
    flag('list item', '#st-item', 'selected'),
    flag('table row', '#st-row', 'aria-selected'),
    flag('table row with a sticky column', '#st-row-sticky', 'aria-selected'),
    current('nav link', '#st-link'),
    current('vertical nav link', '#st-link-vertical'),
    flag('nav menu item', '#st-menu', 'current', '#st-menu a'),
    flag('vertical nav menu item', '#st-menu-vertical', 'current', '#st-menu-vertical a'),
    pick('current page', '#st-pages', 'value', '1', '3', '#st-pages .void-pagination-btn:text-is("3")'),
    pick('current page link', '#st-page-links', 'value', '1', '3', '#st-page-links .void-pagination-btn:text-is("3")'),
    pick('current step', '#st-steps', 'value', '0', '1', '#st-steps .void-stepper-step:nth-of-type(3) .void-stepper-circle'),
    pick('completed step', '#st-steps', 'value', '1', '2', '#st-steps .void-stepper-step:nth-of-type(3) .void-stepper-circle'),
    pick('carousel dot', '#st-slides', 'index', '0', '1', '#st-slides void-carousel-indicators > button:nth-child(2)'),
    pick('calendar day', '#st-cal', 'value', '2026-11-10', '2026-11-12', '#st-cal .void-calendar-day:not(.outside):text-is("12")'),
    ['today', '#st-cal .void-calendar-day:not(.outside):text-is("18")', today('2026-11-17'), today('2026-11-18')],
    ['current month', '#st-cal-months .void-calendar-month:nth-child(11)', today('2025-11-18'), today('2026-11-18')],
    ['current year', '#st-cal-years .void-calendar-year:text-is("2026")', today('2025-11-18'), today('2026-11-18')],
    ['emoji tab', '#st-emoji .void-emoji-picker-tab:nth-child(3)',
      click('#st-emoji .void-emoji-picker-tab:nth-child(2)'), click('#st-emoji .void-emoji-picker-tab:nth-child(3)')],
    ['emoji skin tone', '#st-emoji .void-emoji-picker-tone[data-tone="light"]',
      click('#st-emoji .void-emoji-picker-tone[data-tone="default"]'), click('#st-emoji .void-emoji-picker-tone[data-tone="light"]')],
    ['highlighted multiselect option', '#st-multi void-option[value="a"]', press('#st-multi .void-multiselect-trigger', 'ArrowDown', 'End'), press('#st-multi .void-multiselect-trigger', 'Home')],
    flag('chosen multiselect option', '#st-multi void-option[value="a"]', 'selected'),
    ['highlighted combobox option', '#st-combo void-option[value="b"]', press('#st-combo input', 'Escape', 'ArrowDown'), press('#st-combo input', 'ArrowDown')],
    pick('chosen combobox option', '#st-combo', 'value', 'a', 'b', '#st-combo void-option[value="b"]'),
  ];

  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(colorScheme, () => {
      test.use({ colorScheme });

      test('the text of a selected item is readable, and Highlight marks the item', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only in Playwright');
        await load(page, '/blank?theme=none');
        await page.evaluate((html) => { document.getElementById('root')!.innerHTML = html; }, ROWS + SELECTED_MARKUP.replace(/<void-list [\s\S]*?<\/void-list>/, ''));
        await settle(page);
        const problems: string[] = [];
        const check = async (name: string, selector: string) => {
          await expect(page.locator(selector).first(), name).toBeVisible();
          const { text, marked } = await painted(page, selector);
          for (const [words, contrast] of Object.entries(text)) if (contrast < 4.5) problems.push(`${name}: "${words}" ${contrast.toFixed(2)}:1`);
          if (Object.keys(text).length === 0) problems.push(`${name}: no text`);
          if (marked < 30) problems.push(`${name}: ${marked} pixels of Highlight`);
        };
        for (const [name, selector] of SELECTED.filter(([n]) => n === 'suggestion')) await check(name, selector);
        await page.evaluate(() => document.querySelector('void-compose-input')!.remove());
        for (const [name, selector] of SELECTED.filter(([n]) => n !== 'suggestion')) await check(name, selector);
        for (const [control, cases] of POPUPS) {
          await page.locator(control).focus();
          await page.keyboard.press('ArrowDown');
          await expect(page.locator(cases[0][1])).toHaveCount(1);
          await settle(page);
          await check(cases[0][0], cases[0][1]);
          await page.keyboard.press('Escape');
        }
        expect(problems).toEqual([]);

        // Marking an item does not move its text, and focus still shows on a selected one.
        const x = await page.locator('void-list:not([dividers]) void-list-item > span').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
        expect(x[0]).toBe(x[1]);
        const row = page.locator('#row');
        await row.evaluate((e) => { e.tabIndex = 0; (document.activeElement as HTMLElement)?.blur(); });
        const rest = await row.screenshot();
        await page.keyboard.press('Tab');
        await row.focus();
        expect((await row.screenshot()).equals(rest), 'a focused selected item looks like an unfocused one').toBe(false);
      });

      test('the focus ring shows on every selected part that can be focused', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only in Playwright');
        await load(page, '/blank?theme=none');
        await page.evaluate((html) => { document.getElementById('root')!.innerHTML = html; }, FOCUSABLE_MARKUP);
        await settle(page);
        // Keyboard modality, so that focus() gives :focus-visible.
        await page.keyboard.press('Tab');
        const problems: string[] = [];
        for (const [name, selector, drawn = selector] of FOCUSABLE) {
          const part = page.locator(selector);
          await expect(part, name).toHaveCount(1);
          await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
          await part.scrollIntoViewIfNeeded();
          const box = (await page.locator(drawn).boundingBox())!;
          // The ring may be drawn outside the part: offset plus width is 4px.
          const clip = { x: Math.max(0, box.x - 6), y: Math.max(0, box.y - 6), width: box.width + 12, height: box.height + 12 };
          const rest = await page.screenshot({ clip, animations: 'disabled' });
          await part.evaluate((e: HTMLElement) => e.focus({ preventScroll: true }));
          await expect(part, name).toBeFocused();
          const ring = await changed(page, rest, await page.screenshot({ clip, animations: 'disabled' }));
          // At least the perimeter of the part, one pixel thick.
          const perimeter = Math.floor(2 * (box.width + box.height));
          if (ring < perimeter) problems.push(`${name}: ${ring} pixels of focus ring, the perimeter is ${perimeter}`);
        }
        expect(problems).toEqual([]);
      });

      test('a pressed reaction or toggle is marked, and shows the focus ring beside the mark', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only in Playwright');
        await load(page, '/blank?theme=none');
        const looks = ['', 'variant="filled"', 'size="sm"', 'size="lg"', 'color="success"', 'variant="filled" color="error"'];
        const group = (attrs: string, variant = '') => `<void-toggle-group aria-label="Style" ${attrs}><void-toggle value="a" ${variant} data-part>Bold</void-toggle><void-toggle value="b" ${variant}>Italic</void-toggle></void-toggle-group>`;
        // [name, markup]: the part under test carries data-part.
        const cases: [string, string][] = [
          ...looks.map((a): [string, string] => [`reaction ${a}`, `<void-reaction ${a} value="+1" count="3" data-part>+1</void-reaction>`]),
          ...looks.map((a): [string, string] => [`toggle ${a}`, `<void-toggle ${a} data-part>Bold</void-toggle>`]),
          ['toggle in a group', group('')],
          ['filled toggle in a group', group('', 'variant="filled"')],
          ['toggle in a small group', group('multiple size="sm" color="info"')],
          ['toggle in a vertical group', group('orientation="vertical"')],
        ];
        await page.evaluate((all) => {
          document.getElementById('root')!.innerHTML = all.map((html) => `<p>${html}</p>`).join('');
        }, cases.map(([, html]) => html));
        await settle(page);
        // Keyboard modality, so that focus() gives :focus-visible.
        await page.keyboard.press('Tab');
        const problems: string[] = [];
        for (const [i, [name]] of cases.entries()) {
          const part = page.locator('[data-part]').nth(i);
          await part.scrollIntoViewIfNeeded();
          const box = (await part.boundingBox())!;
          // The focus ring is drawn outside the part: offset plus width is 4px.
          const clip = { x: box.x - 6, y: box.y - 6, width: box.width + 12, height: box.height + 12 };
          // The same element in each state, so nothing but the state can differ.
          const show = async (pressed: boolean, focused: boolean) => {
            await part.evaluate((e, [on, focus]) => {
              e.toggleAttribute('pressed', on);
              if (focus) (e as HTMLElement).focus({ preventScroll: true });
              else (e as HTMLElement).blur();
            }, [pressed, focused]);
            await settle(page);
            await expect(part).toHaveAttribute('aria-pressed', String(pressed));
            const layout = await part.evaluate((e) => {
              const range = document.createRange();
              range.selectNodeContents(e);
              const [text, host] = [range.getBoundingClientRect(), e.getBoundingClientRect()];
              return [text.left, text.top, host.width, host.height].map((v) => Math.round(v * 10) / 10).join();
            });
            return { shot: await page.screenshot({ clip, animations: 'disabled' }), layout };
          };
          const off = await show(false, false);
          const on = await show(true, false);
          const offFocused = await show(false, true);
          const onFocused = await show(true, true);
          // The mark is at least as long as the part is wide, and the ring as its perimeter, one pixel thick.
          const width = Math.floor(box.width);
          const perimeter = Math.floor(2 * (box.width + box.height));
          const atLeast = (what: string, n: number, min: number) => { if (n < min) problems.push(`${name}: ${n} pixels of ${what}, expected ${min}`); };
          atLeast('mark', await changed(page, off.shot, on.shot), width);
          atLeast('mark while focused', await changed(page, offFocused.shot, onFocused.shot), width);
          atLeast('focus ring while pressed', await changed(page, on.shot, onFocused.shot), perimeter);
          atLeast('difference between pressed and focused', await changed(page, on.shot, offFocused.shot), perimeter);
          if (on.layout !== off.layout) problems.push(`${name}: pressing moves the label (${off.layout} to ${on.layout})`);
        }
        expect(problems).toEqual([]);
      });

      test('the same element looks different with its state on', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only in Playwright');
        await load(page, '/blank?theme=none');
        await page.evaluate((html) => { document.getElementById('root')!.innerHTML = html; }, STATES_MARKUP);
        await settle(page);
        // The title of the days opens the months, and theirs the years.
        for (const id of ['#st-cal-months', '#st-cal-years', '#st-cal-years']) {
          await click(`${id} .void-calendar-title`)(page);
          await settle(page);
        }
        const problems: string[] = [];
        for (const [name, selector, off, on, contrast] of STATES) {
          const part = page.locator(selector);
          await off(page);
          await settle(page);
          await expect(part, name).toHaveCount(1);
          await part.scrollIntoViewIfNeeded();
          const clip = (await part.boundingBox())!;
          const before = await page.screenshot({ clip, animations: 'disabled' });
          await on(page);
          await settle(page);
          const mark = await changed(page, before, await page.screenshot({ clip, animations: 'disabled' }), contrast);
          // At least a line, one pixel thick, along the shorter side of the part.
          const side = Math.floor(Math.min(clip.width, clip.height));
          if (mark < side) problems.push(`${name}: ${mark} pixels differ, expected ${side}`);
        }
        expect(problems).toEqual([]);
      });

      test('a placeholder is seen and a spinner is seen to turn', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only in Playwright');
        await load(page, '/blank?theme=none');
        await page.evaluate(() => {
          document.getElementById('root')!.innerHTML = `
            <void-skeleton id="text"></void-skeleton>
            <void-skeleton id="circular" shape="circular"></void-skeleton>
            <void-skeleton id="rectangular" shape="rectangular"></void-skeleton>
            <void-spinner id="sm" size="sm"></void-spinner><void-spinner id="md"></void-spinner><void-spinner id="lg" size="lg"></void-spinner>`;
        });
        await settle(page);
        /** A picture of a box with its endless animation held at a share of one turn. */
        const at = async (id: string, share: number) => {
          const clip = (await page.locator(`#${id}`).boundingBox())!;
          await page.locator(`#${id}`).evaluate((el, part) => {
            for (const a of el.getAnimations({ subtree: true })) {
              a.pause();
              a.currentTime = Number(a.effect!.getComputedTiming().duration) * part;
            }
          }, share);
          // Not animations: 'disabled', which would put an endless animation back to its start.
          return { clip, shot: await page.screenshot({ clip }) };
        };

        for (const id of ['text', 'circular', 'rectangular']) {
          const { clip, shot } = await at(id, 0);
          await page.locator(`#${id}`).evaluate((el) => (el.style.visibility = 'hidden'));
          const seen = await changed(page, shot, await page.screenshot({ clip }));
          expect(seen, `${id}: pixels of the placeholder that stand out from the page`).toBeGreaterThan(clip.width * clip.height * 0.7);
        }
        for (const id of ['sm', 'md', 'lg']) {
          const start = await at(id, 0);
          const half = await at(id, 0.5);
          // The arc is a quarter of the ring: half a turn later it has left one side and is on the other.
          expect(await changed(page, start.shot, half.shot), `${id}: pixels that differ after half a turn`).toBeGreaterThan(start.clip.width);
        }
      });

      test('the current page, a chosen option and a focused selected day are marked', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only in Playwright');
        await load(page, '/blank?theme=none');
        await page.evaluate(() => {
          document.getElementById('root')!.innerHTML = `
            <void-pagination id="pages" total="20" value="6"></void-pagination>
            <void-pagination id="page-links" total="20" value="6" href-template="#p{page}"></void-pagination>
            <void-calendar value="2026-11-10"></void-calendar>
            <void-multiselect aria-label="Labels"><void-multiselect-content>
              <void-option value="bug" selected>Bug</void-option><void-option value="docs">Docs</void-option><void-option value="ui">UI</void-option>
              <void-option-group><void-option-group-label>Area</void-option-group-label><void-option value="theme" selected>Theme</void-option></void-option-group>
            </void-multiselect-content></void-multiselect>`;
        });
        await settle(page);

        // The bar under the current page does not move its number.
        for (const id of ['pages', 'page-links']) {
          const tops = await page.locator(`#${id} .void-pagination-btn`).evaluateAll((els) => els.map((e) => {
            const range = document.createRange();
            range.selectNodeContents(e);
            return Math.round(range.getBoundingClientRect().top * 10) / 10;
          }));
          expect(new Set(tops).size, `${id}: ${tops}`).toBe(1);
        }

        const day = page.locator('.void-calendar-day.selected');
        const rest = await day.screenshot({ animations: 'disabled' });
        await page.keyboard.press('Tab');
        await day.focus();
        await expect(day).toBeFocused();
        // At least the perimeter of the day, one pixel thick.
        expect(await changed(page, rest, await day.screenshot({ animations: 'disabled' })), 'pixels of the focus ring').toBeGreaterThan(80);

        await page.locator('.void-multiselect-trigger').focus();
        await page.keyboard.press('ArrowDown');
        await settle(page);
        const options = page.locator('void-multiselect-content void-option');
        await expect(page.locator('void-multiselect-content')).toHaveCSS('opacity', '1');
        // The checkbox is a pseudo-element, 16px square, at the start of the option.
        const box = (i: number) => options.nth(i).evaluate((e) => {
          const r = e.getBoundingClientRect();
          const size = parseFloat(getComputedStyle(e, '::before').width);
          return { x: r.left + parseFloat(getComputedStyle(e).paddingInlineStart), y: r.top + (r.height - size) / 2, width: size, height: size };
        });
        const clip = async (i: number) => page.screenshot({ clip: await box(i), animations: 'disabled' });
        const other = await clip(2);
        // An option of the list itself, and one inside a group.
        for (const [where, i] of [['ungrouped', 0], ['grouped', 3]] as const) {
          await expect(options.nth(i)).toHaveAttribute('aria-selected', 'true');
          const chosen = await clip(i);
          const check = await page.evaluate(async (b64) => {
            const { ratio } = (window as any).__color;
            const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }));
            const ctx = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height }).getContext('2d')!;
            ctx.drawImage(bitmap, 0, 0);
            // Inside the border: the fill at the corner, and the pixels that stand out from it.
            const { data } = ctx.getImageData(3, 3, bitmap.width - 6, bitmap.height - 6);
            let n = 0;
            for (let i = 0; i < data.length; i += 4) if (ratio([data[i], data[i + 1], data[i + 2], 1], [data[0], data[1], data[2], 1]) >= 3) n++;
            return n;
          }, chosen.toString('base64'));
          expect(check, `${where}: pixels of the check mark`).toBeGreaterThan(5);
          expect(await changed(page, chosen, other), `${where}: pixels that tell a chosen option from another`).toBeGreaterThan(80);
        }
      });
    });
  }
});
