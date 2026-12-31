// SPDX-License-Identifier: MIT
//
// A card that is a link and holds other controls: a menu beside the title, a button and a link in the footer. They lie
// above the stretched link, take their own click, tap and keys and never follow it; everything around them still does.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, focusedId, type Page } from '../helpers/test';
import { coarse } from '../helpers/pointers';
import { addAxe } from '../helpers/axe';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');

const CARD = `
  <button id="before" type="button">before</button>
  <void-card id="card">
    <void-card-header>
      <void-avatar shape="square" initials="GN" aria-hidden="true"></void-avatar>
      <void-card-title><a id="link" href="#went">Ground network</a></void-card-title>
      <void-dropdown-menu id="menu" align="end">
        <void-dropdown-menu-trigger><void-button id="more" variant="ghost" size="sm" aria-label="More actions for Ground network"><svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="8" cy="8" r="2"></circle></svg></void-button></void-dropdown-menu-trigger>
        <void-dropdown-menu-content>
          <void-dropdown-menu-item id="rename" value="rename">Rename</void-dropdown-menu-item>
          <void-dropdown-menu-item value="archive">Archive</void-dropdown-menu-item>
        </void-dropdown-menu-content>
      </void-dropdown-menu>
      <void-card-description>41 stations, 2 in maintenance.</void-card-description>
    </void-card-header>
    <void-card-body>Downlink at 79.6 TB today.</void-card-body>
    <void-card-footer id="footer">
      <void-button id="edit" size="sm">Edit</void-button>
      <a id="docs" href="#docs">Docs</a>
      <span id="note">Updated a minute ago</span>
    </void-card-footer>
  </void-card>
  <button id="after" type="button">after</button>`;

async function mount(page: Page, html = CARD, dir = 'ltr') {
  await load(page, '/blank');
  await page.evaluate(([html, dir]) => {
    document.documentElement.dir = dir;
    document.documentElement.setAttribute('data-anim-speed', 'off');
    const div = document.createElement('div');
    div.style.cssText = 'width: 22rem; margin: 2rem';
    div.innerHTML = html;
    document.body.append(div);
    const w = window as any;
    w.__edits = 0;
    w.__chosen = [];
    document.getElementById('edit')?.addEventListener('void-click', () => w.__edits++);
    document.getElementById('menu')?.addEventListener('void-select', (e) => w.__chosen.push((e as CustomEvent).detail.value));
  }, [html, dir]);
  await settle(page);
}

const hash = (page: Page) => page.evaluate(() => location.hash);
const edits = (page: Page) => page.evaluate(() => (window as any).__edits as number);
const isOpen = (page: Page) => page.locator('#menu').evaluate((el) => (el as HTMLElement & { open: boolean }).open);
const fill = (page: Page) => page.locator('#card').evaluate((el) => getComputedStyle(el).backgroundColor);
const box = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!;
/** What a press at a point lands on: the id of the nearest element that has one. */
const at = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('[id]')?.id, [x, y]);

for (const dir of ['ltr', 'rtl']) {
  test.describe(`a linked card with other controls${dir === 'rtl' ? ', right to left' : ''}`, () => {
    test.beforeEach(({ page }) => mount(page, CARD, dir));

    test('a click, a tap and Enter on a control do not follow the link, and one beside it does', async ({ page }) => {
      await page.locator('#edit').click();
      expect(await edits(page)).toBe(1);
      await page.locator('#edit').focus();
      await page.keyboard.press('Enter');
      expect(await edits(page)).toBe(2);
      await page.locator('#more').click();
      expect(await isOpen(page)).toBe(true);
      expect(await hash(page)).toBe('');
      await page.keyboard.press('Escape');

      await page.locator('#docs').click();
      expect(await hash(page)).toBe('#docs');

      const edit = await box(page, '#edit');
      const more = await box(page, '#more');
      const note = await box(page, '#note');
      const card = await box(page, '#card');
      for (const [x, y] of [
        [edit.x + edit.width / 2, edit.y - 4],
        [more.x + more.width / 2, more.y + more.height + 4],
        [dir === 'ltr' ? more.x - 4 : more.x + more.width + 4, more.y + more.height / 2],
        [note.x + note.width / 2, note.y + note.height / 2],
        [card.x + card.width / 2, card.y + card.height / 2],
      ] as const) {
        await page.evaluate(() => (location.hash = ''));
        await page.mouse.click(x, y);
        expect(await hash(page), `${x}, ${y}`).toBe('#went');
      }
    });

    test('the icon starts the row, the title follows it and the menu ends it', async ({ page }) => {
      const card = await box(page, '#card');
      const icon = await box(page, 'void-avatar');
      const title = await box(page, 'void-card-title');
      const more = await box(page, '#more');
      const start = (b: typeof card) => (dir === 'ltr' ? b.x - card.x : card.x + card.width - b.x - b.width);
      expect(start(icon)).toBeLessThan(30);
      expect(start(title)).toBeGreaterThanOrEqual(start(icon) + icon.width);
      expect(start(more)).toBeGreaterThan(start(title));
      expect(card.width - start(more) - more.width).toBeLessThan(30);
      expect(Math.abs(icon.y + icon.height / 2 - more.y - more.height / 2)).toBeLessThan(2);
    });
  });
}

test.describe('a linked card with other controls: menu, keys and states', () => {
  test.beforeEach(({ page }) => mount(page));

  test('a menu opened from the card does its own thing', async ({ page }) => {
    await page.locator('#more').click();
    const rest = await fill(page);
    await page.locator('#rename').hover();
    expect(await fill(page), 'the pointer over the open menu').toBe(rest);
    await page.locator('#rename').click();
    expect(await page.evaluate(() => (window as any).__chosen)).toEqual(['rename']);
    expect(await hash(page)).toBe('');
    expect(await focusedId(page)).toBe('more');
    await page.keyboard.press('Enter');
    expect(await isOpen(page)).toBe(true);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => (window as any).__chosen.length)).toBe(2);
    expect(await hash(page)).toBe('');
  });

  test('Tab stops on the card, then on its controls, in the order of the markup', async ({ page }) => {
    await page.locator('#before').focus();
    const order: (string | null)[] = [];
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Tab');
      order.push(await focusedId(page));
    }
    expect(order).toEqual(['link', 'more', 'edit', 'docs', 'after']);
  });

  test('hover and press of a control leave the card as it is; those of the card fill it', async ({ page }) => {
    const rest = await fill(page);
    for (const id of ['#more', '#edit', '#docs']) {
      await page.locator(id).hover();
      expect(await fill(page), `hover ${id}`).toBe(rest);
    }
    await page.locator('#edit').hover();
    await page.mouse.down();
    expect(await fill(page), 'press').toBe(rest);
    await page.mouse.up();
    await page.locator('#note').hover({ force: true });
    const hover = await fill(page);
    expect(hover).not.toBe(rest);
    await page.mouse.down();
    expect(await fill(page)).not.toBe(hover);
    await page.mouse.up();
  });

  test('a screen reader finds one link with the name of the card, then each control', async ({ page }) => {
    const tree = await page.locator('#card').ariaSnapshot();
    const found = [...tree.matchAll(/(link|button) "([^"]+)"/g)].map((m) => `${m[1]} ${m[2]}`);
    expect(found).toEqual(['link Ground network', 'button More actions for Ground network', 'button Edit', 'link Docs']);
  });

  test('axe finds nothing, with the menu closed and open', async ({ page }) => {
    await addAxe(page);
    const run = () => page.evaluate(async () => (await (window as any).axe.run('#card')).violations.map((v: { id: string }) => v.id));
    expect(await run()).toEqual([]);
    await page.locator('#more').click();
    expect(await run()).toEqual([]);
  });

  test('on an unavailable card the link does nothing and the other controls work', async ({ page }) => {
    const ink = () => page.locator('#more svg').evaluate((el) => getComputedStyle(el).color);
    const before = await ink();
    await page.locator('#card').evaluate((el) => el.setAttribute('aria-disabled', 'true'));
    await settle(page);
    const card = await box(page, '#card');
    await page.mouse.click(card.x + card.width / 2, card.y + card.height / 2);
    expect(await hash(page)).toBe('');
    await page.locator('#edit').click();
    expect(await edits(page)).toBe(1);
    expect(await ink()).toBe(before);
    // Not announced as unavailable with the rest of the card.
    await expect(page.locator('#edit')).toBeEnabled();
    await expect(page.locator('#more')).toBeEnabled();
    await page.locator('#card').evaluate((el) => el.removeAttribute('aria-disabled'));
    await expect(page.locator('#footer')).not.toHaveAttribute('aria-disabled');
  });

  test('a long name wraps beside the icon and the menu', async ({ page }) => {
    await page.locator('#link').evaluate((el) => (el.textContent = 'Maintenance log for the antennas of the southern stations'));
    const icon = await box(page, 'void-avatar');
    const title = await box(page, 'void-card-title');
    const more = await box(page, '#more');
    expect(title.x).toBeGreaterThanOrEqual(icon.x + icon.width);
    expect(title.x + title.width).toBeLessThanOrEqual(more.x);
    expect(title.y).toBeLessThan(icon.y + icon.height);
  });
});

coarse('a tap on a control stays with it, its area is 44px and no larger, and a tap beside it follows the link', async ({ page }) => {
  await mount(page);
  // As small as an application can draw it, so that the area is larger than the button.
  await page.evaluate(() => document.documentElement.style.setProperty('--void-touch-height', '0px'));
  await settle(page);
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
  for (const id of ['more', 'edit']) {
    const b = await box(page, `#${id}`);
    const [cx, cy] = [b.x + b.width / 2, b.y + b.height / 2];
    expect(b.height).toBeLessThan(40);
    const half = Math.max(22, b.width / 2);
    expect(await at(page, cx, cy - 20), id).toBe(id);
    expect(await at(page, cx, cy + 20), id).toBe(id);
    expect(await at(page, cx, cy + 24), id).toBe('link');
    expect(await at(page, cx - half - 2, cy), id).toBe('link');
  }
  const edit = await box(page, '#edit');
  await page.touchscreen.tap(edit.x + edit.width / 2, edit.y + edit.height / 2 + 18);
  await expect.poll(() => edits(page)).toBe(1);
  expect(await hash(page)).toBe('');
  const note = await box(page, '#note');
  await page.touchscreen.tap(note.x + note.width / 2, note.y + note.height / 2);
  await expect.poll(() => hash(page)).toBe('#went');
});

test('the theme raises every tag the checkers accept as a control', () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'packages/ui/dist/custom-elements.json'), 'utf8'));
  const card = manifest.modules.flatMap((m: any) => m.declarations ?? []).find((d: any) => d.tagName === 'void-card');
  const css = readFileSync(join(ROOT, 'packages/theme/src/components/card.css'), 'utf8');
  const raised = css.match(/:is\(void-card-header, void-card-footer\) :is\(([^)]*)\):not\(/)![1]!.split(', ');
  expect(raised.filter((tag) => tag.startsWith('void-'))).toEqual(card.voidLinked.controls);
});
