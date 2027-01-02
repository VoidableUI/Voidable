// SPDX-License-Identifier: MIT
//
// Real-browser checks for the CSS-only <void-profile-card>, alone and as what a <void-mention> opens: every line is
// optional, it fits a phone, it opens in three ways, and it stays by the pointer when its lines arrive late.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';
import { coarse } from '../helpers/pointers';
import { addAxe } from '../helpers/axe';

const HEAD = `<void-profile-card-head><void-avatar size="sm" initials="ML" aria-hidden="true"></void-avatar><void-profile-card-name>Mara Lind</void-profile-card-name><void-badge variant="outline" size="sm">Person</void-badge></void-profile-card-head>`;
const ROLE = `<void-profile-card-text>Holds @harbour</void-profile-card-text>`;
const STATUS = `<void-profile-card-status><void-status-dot status="online" aria-hidden="true"></void-status-dot> Working <code>survey-12</code></void-profile-card-status>`;
const SEEN = `<void-profile-card-text>Last seen 20 minutes ago</void-profile-card-text>`;
const PAIRS = `<void-description-list justify="start"><dl><div><dt>Version</dt><dd>4.2</dd></div><div><dt>Station</dt><dd>North pier</dd></div></dl></void-description-list>`;
const LOADING = `<void-profile-card-head><void-profile-card-name>@mara</void-profile-card-name></void-profile-card-head><void-skeleton shape="text"></void-skeleton>`;
const FULL = HEAD + ROLE + STATUS + SEEN + PAIRS;

const card = (lines: string) => `<void-profile-card>${lines}</void-profile-card>`;
const opened = (lines: string) => `<void-hover-card align="start"><void-hover-card-trigger><void-mention><button type="button">@mara</button></void-mention></void-hover-card-trigger><void-hover-card-content>${card(lines)}</void-hover-card-content></void-hover-card>`;

const DIST = fileURLToPath(new URL('../../../packages/theme/dist/', import.meta.url));

/** The page has the theme only: the skins and the named themes are files of their own. */
const style = (page: Page, file: string) => page.addStyleTag({ content: readFileSync(join(DIST, `${file}.css`), 'utf8') });

async function mount(page: Page, html: string, root: Record<string, string> = {}): Promise<void> {
  await page.evaluate(([markup, attrs]) => {
    for (const [k, v] of Object.entries(attrs)) document.documentElement.setAttribute(k, v);
    document.querySelector('main')!.innerHTML = markup;
  }, [html, root] as const);
  await settle(page);
}

const surface = (page: Page) => page.locator('void-hover-card-content');
const isOpen = (page: Page) => expect(page.locator('void-hover-card')).toHaveAttribute('open', '');

/** The space between each line of a card and the next one. */
const gaps = (page: Page) => page.locator('void-profile-card').evaluateAll((cards) => cards.map((c) => {
  const r = [...c.children].map((e) => e.getBoundingClientRect()).filter((b) => b.height);
  const own = c.getBoundingClientRect();
  return { between: r.slice(1).map((b, i) => Math.round(b.top - r[i].bottom)), above: Math.round(r[0].top - own.top), below: Math.round(own.bottom - r[r.length - 1].bottom) };
}));

test.beforeEach(async ({ page }) => {
  await load(page, '/blank');
});

test('a line that is missing, or empty, leaves no gap', async ({ page }) => {
  const sets = [[HEAD], [HEAD, ROLE], [HEAD, STATUS], [HEAD, SEEN], [HEAD, ROLE, STATUS, SEEN], [HEAD, '<void-profile-card-text></void-profile-card-text>', STATUS, '<void-profile-card-status></void-profile-card-status>']];
  await mount(page, sets.map((s) => card(s.join(''))).join('<hr>'));
  for (const g of await gaps(page)) {
    expect(g.above).toBe(0);
    expect(g.below).toBe(0);
    for (const b of g.between) expect(b).toBe(8);
  }
});

test('the pairs have one line above them and none between or below', async ({ page }) => {
  await mount(page, card(HEAD + PAIRS));
  const lines = await page.locator('void-profile-card dl').evaluate((dl) => ({ above: parseFloat(getComputedStyle(dl).borderTopWidth), rows: [...dl.children].map((d) => parseFloat(getComputedStyle(d).borderBottomWidth)) }));
  expect(lines.above).toBeGreaterThan(0);
  expect(lines.rows).toEqual([0, 0]);
});

test('the lines take nothing from the text the card opens from', async ({ page }) => {
  await mount(page, `<h2 style="white-space: pre-wrap; text-align: center; font-style: italic; letter-spacing: 3px">${opened(`\n\n   ${HEAD}\n\n   ${SEEN}`)}</h2><div>${opened(HEAD + SEEN)}</div>`);
  await page.evaluate(() => { for (const c of document.querySelectorAll<HTMLElement & { open: boolean }>('void-hover-card')) c.open = true; });
  await settle(page);
  const look = await page.locator('void-profile-card').evaluateAll((cards) => cards.map((c) => { const s = getComputedStyle(c.lastElementChild!); const r = c.getBoundingClientRect(); return [s.fontSize, s.fontWeight, s.fontStyle, s.textAlign, s.letterSpacing, s.whiteSpace, r.width, Math.round(r.height)].join(); }));
  expect(look[0]).toBe(look[1]);
});

for (const width of [390, 320]) {
  test(`the card of a name fits a window of ${width}px, wherever the name is`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const long = card(`<void-profile-card-head><void-avatar size="sm" initials="ML" aria-hidden="true"></void-avatar><void-profile-card-name>${'the-northern-antenna-'.repeat(5)}</void-profile-card-name><void-badge variant="outline" size="sm">Program</void-badge></void-profile-card-head><void-profile-card-status><void-status-dot status="online" aria-hidden="true"></void-status-dot> Working <code>${'x'.repeat(80)}</code></void-profile-card-status>${SEEN}`);
    for (const words of [0, 4, 8]) {
      await mount(page, `<div>${'word '.repeat(words)}${opened('').replace('<void-profile-card></void-profile-card>', long)} and more text</div>`);
      await page.locator('void-mention').hover();
      await isOpen(page);
      await settle(page);
      const r = await surface(page).evaluate((el) => { const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, over: el.scrollWidth - el.clientWidth, page: document.documentElement.scrollWidth }; });
      expect(r.left).toBeGreaterThanOrEqual(0);
      expect(r.right).toBeLessThanOrEqual(width);
      expect(r.over).toBeLessThanOrEqual(0);
      expect(r.page).toBeLessThanOrEqual(width);
    }
  });
}

test('a mention opens its card with the pointer and with Tab, and Escape closes it', async ({ page }) => {
  await mount(page, `<div>Ask ${opened(FULL)} first</div>`);
  await page.locator('void-mention').hover();
  await isOpen(page);
  await expect(surface(page)).toBeVisible();
  await page.mouse.move(900, 700);
  await expect(page.locator('void-hover-card')).not.toHaveAttribute('open', '');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: '@mara' })).toBeFocused();
  await isOpen(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('void-hover-card')).not.toHaveAttribute('open', '');
});

coarse('a mention opens its card with a tap on a phone', async ({ page }) => {
  await load(page, '/blank');
  await page.setViewportSize({ width: 390, height: 800 });
  await mount(page, `<div>Ask ${opened(FULL)} first</div>`);
  await page.locator('void-mention').tap();
  await isOpen(page);
  await expect(surface(page)).toBeVisible();
  await page.touchscreen.tap(200, 700);
  await expect(page.locator('void-hover-card')).not.toHaveAttribute('open', '');
});

test('the card keeps its width and its place when its lines arrive', async ({ page }) => {
  for (const top of [100, 660]) {
    await mount(page, `<div style="position: absolute; left: 200px; top: ${top}px">Ask ${opened(LOADING)} first</div>`);
    await page.mouse.move(5, 5);
    await page.locator('void-mention').hover();
    await isOpen(page);
    await settle(page);
    const box = () => surface(page).evaluate((el) => { const { left, top: y, right, bottom, width } = el.getBoundingClientRect(); return { left, top: y, right, bottom, width, vh: innerHeight }; });
    const before = await box();
    const name = await page.locator('void-mention').evaluate((el) => el.getBoundingClientRect().bottom);
    expect(before.top, 'the small card is under the name').toBeGreaterThanOrEqual(name);
    const pointer = { x: before.left + 40, y: before.top + 20 };
    await page.mouse.move(pointer.x, pointer.y);
    await page.evaluate((html) => { document.querySelector('void-profile-card')!.innerHTML = html; }, FULL);
    await settle(page);
    await expect.poll(async () => { const b = await box(); return b.bottom <= b.vh; }).toBe(true);
    const after = await box();
    expect(after.width).toBeCloseTo(before.width, 0);
    expect(after.left).toBeCloseTo(before.left, 0);
    expect(after.top).toBeLessThanOrEqual(pointer.y);
    expect(after.bottom).toBeGreaterThan(pointer.y);
    if (top === 100) expect(after.top).toBeCloseTo(before.top, 0);
    await isOpen(page);
  }
});

test('square in Slab, and no accessibility violations in any state', async ({ page }) => {
  await style(page, 'skins/slab');
  await addAxe(page);
  for (const scheme of ['dark', 'light']) {
    await mount(page, `<div>${opened(FULL)}</div>${card(HEAD + STATUS)}${card(LOADING)}`, { 'data-void-skin': 'slab', 'data-theme': scheme });
    await page.locator('void-mention').hover();
    await isOpen(page);
    await expect(surface(page)).toHaveCSS('border-top-left-radius', '0px');
    await expect(surface(page)).toHaveCSS('opacity', '1');
    const violations = await page.evaluate(async () => {
      const { axe } = window as unknown as { axe: { run: (c: Element) => Promise<{ violations: { id: string; nodes: { html: string }[] }[] }> } };
      return (await axe.run(document.querySelector('main')!)).violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 120)}`);
    });
    expect(violations, scheme).toEqual([]);
    await page.mouse.move(900, 700);
  }
});
