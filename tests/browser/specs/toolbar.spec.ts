// SPDX-License-Identifier: MIT
//
// <void-toolbar>: the WAI-ARIA toolbar in real engines. One tab stop for its buttons, toggles and links (roving
// tabindex), arrow keys, Home and End, mirrored in right-to-left, vertical orientation, the keys attribute, fields
// and open popovers keeping their own keys, and the filter row (search, select, buttons) it also is.
import { test, expect, load, settle, type Page } from '../helpers/test';

async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate((markup) => {
    (document.querySelector('main') ?? document.body).innerHTML = markup;
  }, html);
  await settle(page);
}

const FORMAT = `
<button id="before">Before</button>
<void-toolbar id="tb" label="Formatting">
  <void-toggle id="bold" aria-label="Bold">B</void-toggle>
  <void-toggle id="italic" aria-label="Italic">I</void-toggle>
  <void-divider orientation="vertical"></void-divider>
  <void-button id="cut" variant="ghost" disabled>Cut</void-button>
  <void-button id="link" variant="ghost"><a id="link-a" href="#somewhere">Link</a></void-button>
  <void-popover>
    <void-popover-trigger><void-button id="more" variant="ghost">More</void-button></void-popover-trigger>
    <void-popover-content>
      <void-button id="inside-a">Inside A</void-button>
      <void-button id="inside-b">Inside B</void-button>
    </void-popover-content>
  </void-popover>
</void-toolbar>
<button id="after">After</button>`;

const focusedId = (page: Page) => page.evaluate(() => document.activeElement?.id ?? '');

test.beforeEach(async ({ page }) => load(page, '/blank'));

test('is one tab stop with the toolbar role and name', async ({ page }) => {
  await mount(page, FORMAT);
  await expect(page.getByRole('toolbar', { name: 'Formatting' })).toHaveAttribute('aria-orientation', 'horizontal');
  await page.locator('#before').focus();
  await page.keyboard.press('Tab');
  expect(await focusedId(page)).toBe('bold');
  await page.keyboard.press('Tab');
  expect(await focusedId(page)).toBe('after');
  await page.keyboard.press('Shift+Tab');
  expect(await focusedId(page)).toBe('bold');
});

test('arrow keys, Home and End move between the enabled controls and wrap; Tab returns to the last one', async ({ page }) => {
  await mount(page, FORMAT);
  await page.locator('#bold').focus();
  const seen: string[] = [];
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('ArrowRight');
    seen.push(await focusedId(page));
  }
  // The disabled Cut is skipped; the link button's own link is the stop; the popover's content is not part of it.
  expect(seen).toEqual(['italic', 'link-a', 'more', 'bold']);
  await page.keyboard.press('ArrowLeft');
  expect(await focusedId(page)).toBe('more');
  await page.keyboard.press('Home');
  expect(await focusedId(page)).toBe('bold');
  await page.keyboard.press('End');
  expect(await focusedId(page)).toBe('more');
  await page.keyboard.press('ArrowLeft');
  expect(await focusedId(page)).toBe('link-a');
  expect(await page.evaluate(() => [...document.querySelectorAll('#tb [tabindex="0"]')].filter((e) => !e.closest('void-popover-content')).map((e) => e.id))).toEqual(['link-a']);
  await page.locator('#after').focus();
  await page.keyboard.press('Shift+Tab');
  expect(await focusedId(page)).toBe('link-a');
});

test('a toggle group inside is part of the one tab stop; arrows cross it into the buttons beside it', async ({ page }) => {
  await mount(page, `
<button id="before">Before</button>
<void-toolbar id="tb" label="Text">
  <void-toggle-group id="align" value="left" aria-label="Alignment">
    <void-toggle id="left" value="left" aria-label="Left">L</void-toggle>
    <void-toggle id="center" value="center" aria-label="Center">C</void-toggle>
    <void-toggle id="right" value="right" aria-label="Right">R</void-toggle>
  </void-toggle-group>
  <void-divider orientation="vertical"></void-divider>
  <void-button id="clear" variant="ghost">Clear</void-button>
  <void-button id="undo" variant="ghost">Undo</void-button>
</void-toolbar>
<button id="after">After</button>`);
  await page.locator('#before').focus();
  await page.keyboard.press('Tab');
  expect(await focusedId(page)).toBe('left');
  await page.keyboard.press('Tab');
  expect(await focusedId(page)).toBe('after');
  await page.locator('#left').focus();
  const seen: string[] = [];
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('ArrowRight');
    seen.push(await focusedId(page));
  }
  expect(seen).toEqual(['center', 'right', 'clear', 'undo', 'left']);
  const back: string[] = [];
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('ArrowLeft');
    back.push(await focusedId(page));
  }
  expect(back).toEqual(['undo', 'clear', 'right']);
  // Tab leaves from the active control and Shift+Tab comes back to it.
  await page.keyboard.press('Tab');
  expect(await focusedId(page)).toBe('after');
  await page.keyboard.press('Shift+Tab');
  expect(await focusedId(page)).toBe('right');
  // Selection still works: Space presses the focused toggle and the group's value follows.
  await page.keyboard.press('Space');
  await settle(page);
  await expect(page.locator('#align')).toHaveAttribute('value', 'right');
  await page.locator('#center').click();
  await settle(page);
  await expect(page.locator('#align')).toHaveAttribute('value', 'center');
});

test('mirrors the arrow keys in right-to-left', async ({ page }) => {
  await mount(page, `<div dir="rtl">${FORMAT}</div>`);
  await page.locator('#bold').focus();
  await page.keyboard.press('ArrowLeft');
  expect(await focusedId(page)).toBe('italic');
  await page.keyboard.press('ArrowRight');
  expect(await focusedId(page)).toBe('bold');
});

test('a vertical toolbar is a column moved through with ArrowDown and ArrowUp', async ({ page }) => {
  await mount(page, `
    <void-toolbar id="tb" orientation="vertical" label="Tools">
      <void-button id="a" variant="ghost">A</void-button>
      <void-divider></void-divider>
      <void-button id="b" variant="ghost">B</void-button>
    </void-toolbar>`);
  await expect(page.locator('#tb')).toHaveAttribute('aria-orientation', 'vertical');
  const [a, b] = [await page.locator('#a').boundingBox(), await page.locator('#b').boundingBox()];
  expect(b!.y).toBeGreaterThan(a!.y + a!.height);
  await page.locator('#a').focus();
  await page.keyboard.press('ArrowRight');
  expect(await focusedId(page)).toBe('a');
  await page.keyboard.press('ArrowDown');
  expect(await focusedId(page)).toBe('b');
  await page.keyboard.press('ArrowUp');
  expect(await focusedId(page)).toBe('a');
});

test('keys rebinds and unbinds actions', async ({ page }) => {
  await mount(page, `
    <void-toolbar id="tb" label="Tools" keys='{"next":["l"],"previous":["h"],"last":[]}'>
      <void-button id="a">A</void-button><void-button id="b">B</void-button><void-button id="c">C</void-button>
    </void-toolbar>`);
  await page.locator('#a').focus();
  await page.keyboard.press('ArrowRight');
  expect(await focusedId(page)).toBe('a');
  await page.keyboard.press('l');
  expect(await focusedId(page)).toBe('b');
  await page.keyboard.press('End');
  expect(await focusedId(page)).toBe('b');
  await page.keyboard.press('h');
  expect(await focusedId(page)).toBe('a');
});

test('fields keep their tab stop and their arrow keys; an open popover keeps its own', async ({ page }) => {
  await mount(page, `
    <void-toolbar id="tb" label="Stations">
      <void-input id="search" type="search" placeholder="Search" aria-label="Search stations" value="abc"></void-input>
      <void-select aria-label="Region"><select id="region"><option>All</option><option>Arctic</option></select></void-select>
      <void-spacer></void-spacer>
      <void-button id="refresh" variant="ghost">Refresh</void-button>
      <void-button id="export" variant="ghost">Export</void-button>
      <void-popover>
        <void-popover-trigger><void-button id="more" variant="ghost">More</void-button></void-popover-trigger>
        <void-popover-content><input id="pop-input" aria-label="Note" value="xyz"></void-popover-content>
      </void-popover>
    </void-toolbar>
    <button id="after">After</button>`);
  const input = page.locator('#search input');
  await input.focus();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  expect(await input.evaluate((i: HTMLInputElement) => i.selectionStart)).toBe(2);
  await expect(input).toBeFocused();
  await page.keyboard.press('Home');
  await expect(input).toBeFocused();
  await page.keyboard.press('Tab');
  expect(await focusedId(page)).toBe('region');
  await page.keyboard.press('Tab');
  expect(await focusedId(page)).toBe('refresh');
  await page.keyboard.press('Tab');
  expect(await focusedId(page)).toBe('after');

  await page.locator('#more').click();
  await expect(page.locator('void-popover-content')).toBeVisible();
  const note = page.locator('#pop-input');
  await note.focus();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  await expect(note).toBeFocused();
  expect(await note.evaluate((i: HTMLInputElement) => i.selectionStart)).toBe(2);
});

test('the filter row above a table still wraps and sizes its fields', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await mount(page, `
    <void-toolbar id="tb">
      <void-input type="search" placeholder="Search" aria-label="Search stations"></void-input>
      <void-select aria-label="Region"><select><option>All regions</option></select></void-select>
      <void-spacer></void-spacer>
      <span>44 stations</span>
      <void-button variant="ghost">Export</void-button>
    </void-toolbar>`);
  const tb = (await page.locator('#tb').boundingBox())!;
  const search = (await page.locator('#tb void-input').boundingBox())!;
  expect(search.width).toBeCloseTo(tb.width, 0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
