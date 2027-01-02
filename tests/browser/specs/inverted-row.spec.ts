// SPDX-License-Identifier: MIT
//
// The time, a caption and every kind of badge in a selected row can be read, also where the row inverts the page
// (Slab), and only the row itself changes them: not the items nested in it, a menu opened from it, or a row that has
// the theme's faint fill. Icon buttons and toggles are list-row-full.spec.ts.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { skins, themes } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { skins: string[]; themes: string[] };

interface Look { skin?: string; theme?: string; scheme?: string }
async function show(page: Page, html: string, { skin = '', theme = '', scheme = 'dark' }: Look = {}): Promise<void> {
  await load(page, '/blank');
  if (skin) await page.addStyleTag({ content: readFileSync(join(DIST, `skins/${skin}.css`), 'utf8') });
  if (theme) await page.addStyleTag({ content: readFileSync(join(DIST, `themes/${theme}.css`), 'utf8') });
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
  await page.evaluate(([h, k, t, s]) => {
    Object.assign(document.documentElement.dataset, { theme: s, animSpeed: 'off', ...(k && { voidSkin: k }), ...(t && { voidTheme: t }) });
    document.body.innerHTML = h!;
  }, [html, skin, theme, scheme]);
  await settle(page);
}

const COLOURS = ['default', 'error', 'warning', 'caution', 'success', 'info', 'notice', 'highlight'];
const badges = ['filled', 'outline'].flatMap((variant) => COLOURS.map((color) => `<void-badge class="${variant}-${color}" variant="${variant}" color="${color}">3</void-badge>`)).join('');
const inside = `<span class="caption" data-void-type="caption">8:31</span><span class="value" data-void-type="value">12</span>${badges}`;
const suggestions = (id: string, attrs: string) => `<void-compose-input-suggestions id="${id}" class="float" style="position: static; display: block; max-inline-size: none"><void-option ${attrs}>${inside}</void-option></void-compose-input-suggestions>`;
const options = (id: string, attrs: string) => `<void-multiselect-content id="${id}" class="float" style="position: static; display: block; max-inline-size: none"><void-option ${attrs}>${inside}</void-option></void-multiselect-content>`;

/** One row of each kind that is drawn with the item tokens, chosen or not. The fill is that of .row, or its ::after. */
const rows = (id: string, on: boolean) => `
  <void-list aria-label="${id} list"><void-list-item class="row" id="${id}-list" interactive ${on ? 'selected' : ''}><span>Name</span>${inside}<void-list-item-meta class="time">8:31 AM</void-list-item-meta></void-list-item></void-list>
  <void-list dividers aria-label="${id} lines"><void-list-item class="row" id="${id}-lines" ${on ? 'selected' : ''}><span>Name</span><void-list-item-meta class="time">8:31 AM ${inside}</void-list-item-meta></void-list-item></void-list>
  <void-tree aria-label="${id} tree"><void-tree-item class="row" id="${id}-tree" value="a" ${on ? 'selected' : ''}><void-tree-item-label>Name</void-tree-item-label><void-tree-item-meta class="time">8:31 ${inside}</void-tree-item-meta></void-tree-item></void-tree>
  <void-sidebar style="inline-size: 60rem"><void-nav-links aria-label="${id} side"><a class="row" id="${id}-side" href="#a" ${on ? 'aria-current="page"' : ''}>Name ${inside}</a></void-nav-links></void-sidebar>
  <void-nav-links orientation="vertical" aria-label="${id} column"><a class="row" id="${id}-column" href="#b" ${on ? 'aria-current="page"' : ''}>Name ${inside}</a></void-nav-links>
  <void-nav-bar><void-nav-links aria-label="${id} bar"><a class="row" id="${id}-bar" href="#c" ${on ? 'aria-current="page"' : ''}>Name ${inside}</a></void-nav-links></void-nav-bar>
  <void-tabs variant="underline" value="${on ? 'a' : 'b'}"><void-tabs-list aria-label="${id} tabs"><void-tabs-trigger class="row" id="${id}-tab" value="a">Name ${inside}</void-tabs-trigger><void-tabs-trigger value="b">Other</void-tabs-trigger></void-tabs-list></void-tabs>
  <void-table><table><tbody><tr class="row" id="${id}-table" ${on ? 'aria-selected="true"' : ''}><td>${inside}</td></tr></tbody></table></void-table>
  ${options(`${id}-option`, on ? 'class="row" active' : 'class="row"')}${suggestions(`${id}-suggestion`, on ? 'class="row" active' : 'class="row"')}`;

type Seen = { row: string; what: string; text: number; edge: number; filled: number; painted: string };
/** Contrast, as it ends up on the screen: text on what is under it, and the edge and the fill of a badge on its row. */
const look = (page: Page, root = 'body') => page.locator(root).evaluate((root) => {
  const c = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
  const probe = document.body.appendChild(document.createElement('i'));
  probe.style.color = 'var(--void-color-page)';
  const base = getComputedStyle(probe).color;
  probe.remove();
  const paint = (...layers: string[]) => {
    c.clearRect(0, 0, 1, 1);
    for (const l of [base, ...layers]) { c.fillStyle = l; c.fillRect(0, 0, 1, 1); }
    return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const lum = (...layers: string[]) => {
    const [r, g, b] = paint(...layers).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (x: number, y: number) => (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  const fills = (el: Element | null): string[] => (el ? [...fills(el.parentElement), getComputedStyle(el).backgroundColor, ...(el.matches('void-tree-item') ? [getComputedStyle(el, '::after').backgroundColor] : [])] : []);
  return [...root.querySelectorAll<HTMLElement>('.time, .caption, .value, void-badge')].map((el): Seen => {
    const s = getComputedStyle(el);
    const row = fills(el.parentElement);
    const under = [...row, s.backgroundColor];
    return {
      row: el.closest('.row')?.id || el.closest('.float')?.id || '', what: el.className,
      text: ratio(lum(...under, s.color), lum(...under)), edge: ratio(lum(...under, s.borderTopColor), lum(...row)), filled: ratio(lum(...under), lum(...row)),
      painted: [s.color, s.backgroundColor, s.borderTopColor].map((l) => paint(l).join()).join(' '),
    };
  });
});

const looks: Look[] = [{}, ...skins.map((skin) => ({ skin })), ...themes.map((theme) => ({ theme }))];
for (const l of looks) {
  for (const scheme of ['dark', 'light']) {
    test(`TimeAndBadgeAreReadInASelectedRow: ${l.skin ?? l.theme ?? 'default'}, ${scheme}`, async ({ page }) => {
      await show(page, rows('on', true), { ...l, scheme });
      await expect(page.locator('.row:is([selected], [active], [aria-current="page"], [aria-selected="true"])'), 'each row is the selected one').toHaveCount(10);
      const seen = await look(page);
      expect(new Set(seen.map((s) => s.row)).size, 'every kind of row is measured').toBe(10);
      const low = seen.filter((s) => s.text < 4.5).map((s) => `${s.row} ${s.what}: text ${s.text.toFixed(2)}:1`);
      expect(low).toEqual([]);
      // A badge with a fill says something by its box, so the box is seen on the row too.
      const gone = seen.filter((s) => s.what.startsWith('filled') && Math.max(s.edge, s.filled) < 3).map((s) => `${s.row} ${s.what}: edge ${s.edge.toFixed(2)}:1, fill ${s.filled.toFixed(2)}:1`);
      expect(l.skin === 'slab' ? gone : [], 'the box of a badge').toEqual([]);
    });
  }
}

test('OnlyTheRowThatInvertsChangesThem: nested items, a menu and the action a row slides to keep the colours of the page', async ({ page }) => {
  const badge = (id: string) => `<void-badge id="${id}" variant="outline">3</void-badge><span id="${id}-time" data-void-type="caption">8:31</span>`;
  await show(page, `<p>${badge('page')}</p>
    <void-tree aria-label="Files"><void-tree-item value="src" selected open><void-tree-item-label>src</void-tree-item-label><void-tree-item-meta>${badge('branch')}</void-tree-item-meta><void-tree-group><void-tree-item><void-tree-item-label>a</void-tree-item-label><void-tree-item-meta>${badge('nested')}</void-tree-item-meta></void-tree-item></void-tree-group></void-tree-item></void-tree>
    <void-list aria-label="Rows"><void-list-item selected><span>One</span>${badge('chosen')}
      <void-dropdown-menu><void-dropdown-menu-trigger><void-button size="sm">More</void-button></void-dropdown-menu-trigger><void-dropdown-menu-content>${badge('menu')}</void-dropdown-menu-content></void-dropdown-menu>
      <void-tooltip><void-tooltip-trigger><void-button size="sm">Tip</void-button></void-tooltip-trigger><void-tooltip-content>${badge('tip')}</void-tooltip-content></void-tooltip>
      </void-list-item>
      <void-list-item selected data-void-swiping="end"><span>Two</span><void-list-item-action side="end">${badge('action')}</void-list-item-action></void-list-item></void-list>
    <void-table><table><tbody><tr aria-selected="true"><td>${badge('cell')}</td></tr></tbody></table></void-table>
    <void-nav-bar><void-nav-links aria-label="Pages"><a href="#a" aria-current="page">${badge('bar')}</a></void-nav-links></void-nav-bar>`, { skin: 'slab' });
  /** The colour as it is painted: a browser writes the same one in more than one way. */
  const css = (id: string) => page.locator(`#${id}`).evaluate((el) => {
    const c = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!;
    for (const l of ['black', getComputedStyle(el).color]) { c.fillStyle = l; c.fillRect(0, 0, 1, 1); }
    return [...c.getImageData(0, 0, 1, 1).data].join();
  });
  for (const part of ['', '-time']) {
    const own = await css(`page${part}`);
    for (const id of ['nested', 'menu', 'tip', 'action', 'cell', 'bar']) expect(await css(id + part), id + part).toBe(own);
    for (const id of ['branch', 'chosen']) expect(await css(id + part), id + part).not.toBe(own);
  }
});

test('TheActionsShownOnHoverLieOnTheRow: a badge and the word of a red button there can be read', async ({ page }) => {
  for (const scheme of ['dark', 'light']) {
    await show(page, `<void-list aria-label="Rows"><void-list-item class="row" id="row" selected interactive><span>One</span>
      <void-list-item-action side="end"><void-badge class="badge" variant="outline">3</void-badge><void-button class="value" color="error">Remove</void-button></void-list-item-action></void-list-item></void-list>`, { skin: 'slab', scheme });
    await page.locator('#row').hover({ position: { x: 20, y: 10 } });
    await expect(page.locator('void-list-item-action')).toHaveCSS('clip-path', 'none');
    const seen = await look(page);
    expect(seen).toHaveLength(2);
    expect(seen.filter((s) => s.text < 4.5), scheme).toEqual([]);
  }
});

test('ASidebarThatIsABarHasNoInvertedLink: on a narrow screen the badge keeps its colours', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await show(page, `<void-shell nav="side"><void-sidebar><void-nav-links aria-label="Pages"><a class="row" id="link" href="#a" aria-current="page">Name ${inside}</a><a class="row" id="other" href="#b">Name ${inside}</a></void-nav-links></void-sidebar><main></main></void-shell>`, { skin: 'slab' });
  const seen = await look(page);
  const [link, other] = ['link', 'other'].map((id) => seen.filter((s) => s.row === id));
  expect(link!.length).toBeGreaterThan(0);
  expect(link!.map((s) => s.painted)).toEqual(other!.map((s) => s.painted));
  expect(seen.filter((s) => s.text < 4.5)).toEqual([]);
});

test('ARowWithColoursOfItsOwnIsFollowed: the tokens of a list win over those of every item', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await show(page, `<div style="--void-list-item-surface-selected: rgb(0, 0, 90); --void-list-item-ink-selected: rgb(255, 255, 0)">${rows('on', true)}</div>`, { skin: 'slab' });
  const list = (await look(page)).filter((s) => s.row === 'on-list' && (s.what === 'time' || s.what.startsWith('outline')));
  for (const s of list) {
    expect(s.text, s.what).toBeGreaterThanOrEqual(4.5);
    expect(s.painted, s.what).toMatch(/^255,255,0 /);
  }
});
