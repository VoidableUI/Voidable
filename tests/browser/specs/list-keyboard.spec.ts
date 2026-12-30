// SPDX-License-Identifier: MIT
//
// void-list-item interactive: every row can be reached and pressed from the
// keyboard, is a button in the accessibility tree and says when it is selected.
// A row with a control of its own stays a list item with that one tab stop.
import { createRequire } from 'node:module';
import { test, expect, load, settle, type Page } from '../helpers/test';

const require = createRequire(import.meta.url);

async function show(page: Page, html: string) {
  await load(page, 'blank');
  await page.evaluate((h) => {
    document.body.innerHTML = `<main><h1>List</h1><button id="before">Before</button>${h}<button id="after">After</button></main>`;
    const w = window as unknown as { pressed: string[] };
    w.pressed = [];
    document.addEventListener('void-click', (e) => { if ((e.target as Element).localName === 'void-list-item') w.pressed.push((e.target as Element).id); });
  }, html);
  await settle(page);
}

const pressed = (page: Page) => page.evaluate(() => (window as unknown as { pressed: string[] }).pressed.splice(0));

/** The ids Tab stops at between the two plain buttons. */
async function stops(page: Page): Promise<string[]> {
  await page.locator('#before').focus();
  const out: string[] = [];
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    const id = await page.evaluate(() => document.activeElement!.id);
    if (id === 'after') return out;
    out.push(id);
  }
  throw new Error(`Tab never reached the button after the list: ${out}`);
}

const ROWS = `
  <void-list aria-label="Sections">
    <void-list-item id="one" interactive selected>Profile</void-list-item>
    <void-list-item id="two" interactive>Notifications</void-list-item>
    <void-list-item id="off" interactive disabled>Billing</void-list-item>
    <void-list-item id="text">Signed in as Ada</void-list-item>
  </void-list>`;

const MIXED = `
  <void-list id="own" aria-label="Orders">
    <void-list-item id="a" interactive selected>Order 1 <button id="open-a">Open 1</button></void-list-item>
    <void-list-item id="b" interactive>Order 2 <void-button id="open-b">Open 2</void-button></void-list-item>
  </void-list>`;

test('Tab reaches every row that can be pressed, with a focus ring', async ({ page }) => {
  await show(page, ROWS);
  expect(await stops(page)).toEqual(['one', 'two']);
  await page.locator('#before').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#one')).toBeFocused();
  await expect(page.locator('#one')).toHaveCSS('outline-style', 'solid');
});

test('Enter and Space press the focused row once each, and Space does not scroll', async ({ page }) => {
  await show(page, `${ROWS}<div style="height: 3000px"></div>`);
  await page.locator('#two').focus();
  await page.keyboard.press('Enter');
  expect(await pressed(page)).toEqual(['two']);
  await page.keyboard.press('Space');
  expect(await pressed(page)).toEqual(['two']);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.locator('#two').click();
  expect(await pressed(page)).toEqual(['two']);
});

test('a disabled row and a static one do nothing', async ({ page }) => {
  await show(page, ROWS);
  for (const id of ['off', 'text']) {
    await page.locator(`#${id}`).evaluate((el: HTMLElement) => el.focus());
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
  }
  expect(await pressed(page)).toEqual([]);
  // Disabled while it has focus.
  await page.locator('#two').focus();
  await page.locator('#two').evaluate((el: HTMLElement & { disabled: boolean }) => { el.disabled = true; });
  await settle(page);
  await page.keyboard.press('Enter');
  expect(await pressed(page)).toEqual([]);
});

test('the accessibility tree: buttons in a named group, the selected one current', async ({ page }) => {
  await show(page, ROWS);
  const group = page.getByRole('group', { name: 'Sections' });
  await expect(group.getByRole('button')).toHaveCount(3);
  await expect(group.getByRole('listitem')).toHaveCount(0);
  await expect(group.getByRole('button', { name: 'Billing', disabled: true })).toHaveCount(1);
  await expect(page.locator('[aria-current="true"]')).toHaveText('Profile');
  await page.evaluate(() => {
    const [one, two] = document.querySelectorAll<HTMLElement & { selected: boolean }>('void-list-item');
    one!.selected = false;
    two!.selected = true;
  });
  await settle(page);
  await expect(page.locator('[aria-current="true"]')).toHaveText('Notifications');
});

test('a row with a control of its own is a list item, and the control is its one tab stop', async ({ page }) => {
  await show(page, MIXED);
  expect(await stops(page)).toEqual(['open-a', 'open-b']);
  const list = page.getByRole('list', { name: 'Orders' });
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(list.getByRole('button')).toHaveCount(2);
  await expect(list.locator('#a')).toHaveAttribute('aria-current', 'true');
  for (const [control, row] of [['open-a', 'a'], ['open-b', 'b']]) {
    await page.locator(`#${control}`).focus();
    await page.keyboard.press('Enter');
    expect(await pressed(page)).toEqual([row]);
    await page.keyboard.press('Space');
    expect(await pressed(page)).toEqual([row]);
  }
});

test('axe finds nothing in lists of buttons, of links and of both', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'axe runs on Chromium, as in axe.spec.ts');
  await show(page, `${ROWS}${MIXED}
    <void-list aria-label="Both"><void-list-item interactive>Press</void-list-item><void-list-item interactive><a href="#x">Link</a></void-list-item><void-list-item>Text</void-list-item></void-list>
    <void-list aria-label="Static"><void-list-item>One</void-list-item><void-list-item selected>Two</void-list-item></void-list>`);
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  const violations = await page.evaluate(async () => {
    const result = await (window as any).axe.run('main', { resultTypes: ['violations'] });
    return result.violations.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.html).join(' ')}`);
  });
  expect(violations).toEqual([]);
});
