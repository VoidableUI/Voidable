// SPDX-License-Identifier: MIT
//
// Selecting several rows of a void-list with the checkbox that holds a row's avatar: with the touch interface the
// avatar turns into a check circle, without it a square box stands before the avatar. One markup for both.
import { test, expect, load, settle, expectAnimationsDone, type Page } from '../helpers/test';
import { addAxe } from '../helpers/axe';
import { coarse, hybrid } from '../helpers/pointers';

type Heard = { from: string; value?: string[]; all?: boolean; selecting?: boolean; pressed?: boolean };
const heard = (page: Page): Promise<Heard[]> => page.evaluate(() => (window as any).heard.splice(0));
const change = (value: string[], all = false): Heard => ({ from: 'mail', value, all, selecting: value.length > 0 });
const box = (page: Page, id: string) => page.locator(`#${id} > void-checkbox`);
/** The text of a row: its link lies over all of it. */
const text = (page: Page, id: string) => page.locator(`#${id} > void-row-text`);
const checked = (page: Page) => page.evaluate(() => [...document.querySelectorAll('#mail void-checkbox[checked]')].map((b) => b.getAttribute('value')));
const touchOn = (page: Page, value: 'on' | 'off' | null = 'on') => page.evaluate((v) => {
  if (v) document.documentElement.setAttribute('data-void-touch', v);
  else document.documentElement.removeAttribute('data-void-touch');
}, value);

/** Where everything in the rows is, except the box, which is what changes. */
const layout = (page: Page) => page.evaluate(() => [...document.querySelectorAll('#mail, #mail void-list-item, #mail void-avatar, #mail void-row-text, #mail void-button, #mail void-checkbox')].map((el) => {
  const r = el.getBoundingClientRect();
  return [el.localName, r.x, r.y, r.width, r.height].join(' ');
}));

/** What is drawn for a row: a circle over the avatar, or a square before it. */
const drawn = async (page: Page, id: string) => {
  await expectAnimationsDone(page.locator('#mail'));
  return box(page, id).evaluate((el) => {
    const mark = el.querySelector('.void-checkbox-box')!;
    const avatar = el.querySelector('void-avatar')!;
    const [m, a] = [mark.getBoundingClientRect(), avatar.getBoundingClientRect()];
    const style = getComputedStyle(mark);
    const none = 'rgba(0, 0, 0, 0)';
    return {
      over: m.x === a.x && m.y === a.y && m.width === a.width && m.height === a.height,
      before: m.right <= a.left,
      avatar: getComputedStyle(avatar).opacity === '1',
      edge: style.borderTopColor !== none,
      filled: style.backgroundColor !== none,
      check: !!mark.querySelector('svg'),
    };
  });
};
const REST = { over: true, before: false, avatar: true, edge: false, filled: false, check: false };
const EMPTY = { over: true, before: false, avatar: false, edge: true, filled: false, check: false };
const FILLED = { over: true, before: false, avatar: false, edge: true, filled: true, check: true };
const SQUARE = { over: false, before: true, avatar: true, edge: true, filled: false, check: false };
const SQUARE_CHECKED = { ...SQUARE, filled: true, check: true };

test.describe('with a mouse', () => {
  test.beforeEach(async ({ page }) => { await load(page, '/list-select'); });

  test('a click on the checkbox starts selecting; elsewhere on the row it opens the row', async ({ page }) => {
    expect(await drawn(page, 'sam')).toEqual(SQUARE);
    // Beside everything in it.
    await page.locator('#sam').click({ position: { x: 3, y: 3 } });
    expect(await heard(page)).toEqual([{ from: 'sam', pressed: true }]);
    await page.locator('#sam a').click();
    expect(await heard(page)).toEqual([{ from: 'sam', pressed: true }]);
    expect(new URL(page.url()).hash).toBe('#open-sam');

    await box(page, 'priya').click({ position: { x: 5, y: 20 } });
    expect(await heard(page)).toEqual([change(['priya'])]);
    await expect(page.locator('#mail')).toHaveAttribute('selecting', '');
    await expect(page.locator('#priya')).not.toHaveAttribute('aria-current');
    expect(await drawn(page, 'priya')).toEqual(SQUARE_CHECKED);
    expect(await drawn(page, 'sam')).toEqual(SQUARE);
  });

  test('while selecting a click anywhere on a row selects it and opens nothing', async ({ page }) => {
    await box(page, 'sam').click();
    await heard(page);
    await text(page, 'priya').click();
    expect(await heard(page)).toEqual([change(['sam', 'priya'])]);
    await page.locator('#ann').click({ position: { x: 3, y: 3 } });
    expect(await heard(page)).toEqual([change(['sam', 'priya', 'ann'])]);
    // Also on a control of the row.
    await page.locator('#ann void-button').click();
    expect(await heard(page)).toEqual([change(['sam', 'priya'])]);
    expect(new URL(page.url()).hash).toBe('');
    // The last one unchecked ends it, and a row opens again.
    await text(page, 'sam').click();
    await text(page, 'priya').click();
    expect((await heard(page)).at(-1)).toEqual(change([]));
    await expect(page.locator('#mail')).not.toHaveAttribute('selecting');
    await page.locator('#ann a').click();
    expect(await heard(page)).toEqual([{ from: 'ann', pressed: true }]);
  });

  test('Shift with a click selects a range, up and down, skips a disabled row, and selects no text', async ({ page }) => {
    await page.locator('#ann').evaluate((el) => el.setAttribute('disabled', ''));
    await settle(page);
    await box(page, 'priya').click();
    await text(page, 'jo').click({ modifiers: ['Shift'] });
    expect((await heard(page)).at(-1)).toEqual(change(['priya', 'alex', 'jo']));
    await box(page, 'sam').click({ modifiers: ['Shift'] });
    expect(await heard(page)).toEqual([change(['sam', 'priya', 'alex', 'jo'])]);
    await box(page, 'alex').click({ modifiers: ['Shift'] });
    expect(await heard(page)).toEqual([change(['jo'])]);
    expect(await page.evaluate(() => getSelection()!.toString())).toBe('');
  });

  test('the bar takes the place of the search, and the rows do not move', async ({ page }) => {
    const before = await layout(page);
    await box(page, 'sam').click();
    await settle(page);
    await expect(page.locator('#bar')).toBeVisible();
    await expect(page.locator('#search')).toBeHidden();
    await expect(page.locator('#count')).toHaveText('1');
    await text(page, 'ann').click();
    await expect(page.locator('#count')).toHaveText('2');
    expect(await layout(page)).toEqual(before);
    await page.locator('#clear').click();
    await expect(page.locator('#bar')).toBeHidden();
    await expect(page.locator('#search')).toBeVisible();
    expect(await layout(page)).toEqual(before);
  });

  test('the X and Escape end it, and focus goes to the row toggled last', async ({ page }) => {
    await box(page, 'sam').click();
    await text(page, 'ann').click();
    await page.locator('#clear').click();
    expect((await heard(page)).filter((h) => h.value).at(-1)).toEqual(change([]));
    expect(await checked(page)).toEqual([]);
    await expect(box(page, 'ann')).toBeFocused();
    // From a row: focus is there after a press on its text.
    await box(page, 'sam').click();
    await text(page, 'priya').click();
    await page.keyboard.press('Escape');
    expect(await checked(page)).toEqual([]);
    await expect(box(page, 'priya')).toBeFocused();
    // From the bar.
    await box(page, 'jo').click();
    await page.locator('#archive').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#bar')).toBeHidden();
    await expect(box(page, 'jo')).toBeFocused();
  });

  test('Escape closes a menu that is open in the bar first', async ({ page }) => {
    await page.evaluate(() => document.getElementById('bar')!.insertAdjacentHTML('beforeend', '<void-dropdown-menu><void-dropdown-menu-trigger><void-button id="more">More</void-button></void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item>Move</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>'));
    await box(page, 'sam').click();
    await page.locator('#more').click();
    await expect(page.getByRole('menuitem', { name: 'Move' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menuitem', { name: 'Move' })).toBeHidden();
    expect(await checked(page)).toEqual(['sam']);
    await page.keyboard.press('Escape');
    expect(await checked(page)).toEqual([]);
  });

  test('Select all: mixed, all, none, and a disabled row is left out', async ({ page }) => {
    const all = page.getByRole('checkbox', { name: 'Select all' });
    await expect(all).toBeHidden();
    await page.locator('#ann').evaluate((el) => el.setAttribute('disabled', ''));
    await box(page, 'sam').click();
    await expect(all).toHaveAttribute('aria-checked', 'mixed');
    await heard(page);
    await all.click();
    expect(await heard(page)).toEqual([change(['sam', 'priya', 'alex', 'jo', 'kim'])]);
    await expect(all).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#count')).toHaveText('5');
    await text(page, 'jo').click();
    await expect(all).toHaveAttribute('aria-checked', 'mixed');
    await all.click();
    await heard(page);
    await all.click();
    expect(await heard(page)).toEqual([change([])]);
    await expect(all).toBeHidden();
    await expect(box(page, 'jo')).toBeFocused();
  });

  test('a row added while all are selected makes it mixed; with total-rows it is selected too', async ({ page }) => {
    const all = page.locator('#all');
    const add = (id: string) => page.evaluate((i) => document.getElementById('mail')!.insertAdjacentHTML('beforeend', `<void-list-item interactive id="${i}"><void-checkbox value="${i}" aria-label="Select ${i}"><void-avatar initials="N"></void-avatar></void-checkbox><a href="#${i}">${i}</a></void-list-item>`), id);
    await box(page, 'sam').click();
    await all.click();
    await add('new1');
    await expect(all).toHaveAttribute('aria-checked', 'mixed');
    expect(await checked(page)).not.toContain('new1');

    await page.locator('#mail').evaluate((el) => el.setAttribute('total-rows', '1204'));
    await settle(page);
    // Every row here is not every row there is.
    await box(page, 'new1').click();
    await expect(all).toHaveAttribute('aria-checked', 'mixed');
    await heard(page);
    await all.click();
    expect((await heard(page))[0]).toMatchObject({ from: 'mail', all: true, selecting: true });
    await expect(all).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#count')).toHaveText('1,204');
    await expect(page.locator('#mail')).toHaveAttribute('all-selected', '');
    await add('new2');
    await expect(box(page, 'new2')).toHaveAttribute('aria-checked', 'true');
    await expect(all).toHaveAttribute('aria-checked', 'true');
    expect(await heard(page)).toEqual([]);
    // One less is no longer all.
    await text(page, 'sam').click();
    expect((await heard(page))[0]).toMatchObject({ all: false });
    await expect(page.locator('#mail')).not.toHaveAttribute('all-selected');
    await expect(page.locator('#count')).toHaveText('7');
  });

  test('rows removed while selecting leave the selection; when none is left it ends', async ({ page }) => {
    await box(page, 'sam').click();
    await text(page, 'ann').click();
    await heard(page);
    await page.evaluate(() => document.getElementById('ann')!.remove());
    await expect(page.locator('#count')).toHaveText('1');
    await page.locator('#archive').focus();
    await page.evaluate(() => document.getElementById('sam')!.remove());
    await expect(page.locator('#bar')).toBeHidden();
    await expect(page.locator('#mail')).not.toHaveAttribute('selecting');
    // Focus was in the bar: it goes to the row that took the place of the one that left.
    await expect(box(page, 'alex')).toBeFocused();
    expect((await heard(page)).filter((h) => h.value)).toEqual([]);
  });

  test('the bar goes with a list that is taken away, and stays when the list is only moved', async ({ page }) => {
    await box(page, 'sam').click();
    await page.evaluate(() => document.querySelector('main')!.append(document.getElementById('mail')!));
    await settle(page);
    await expect(page.locator('#bar')).toBeVisible();
    await page.locator('#clear').click();
    expect(await checked(page)).toEqual([]);
    await box(page, 'sam').click();
    await page.evaluate(() => document.getElementById('mail')!.remove());
    await expect(page.locator('#bar')).toBeHidden();
    await expect(page.locator('#search')).toBeVisible();
  });

  test('the application can start with no row checked, and end it', async ({ page }) => {
    const set = (on: boolean) => page.locator('#mail').evaluate((el, v) => { (el as any).selecting = v; }, on);
    await set(true);
    await expect(page.locator('#bar')).toBeVisible();
    await expect(page.locator('#count')).toHaveText('0');
    await text(page, 'sam').click();
    expect(await heard(page)).toEqual([change(['sam'])]);
    await set(false);
    await expect(page.locator('#bar')).toBeHidden();
    expect(await checked(page)).toEqual([]);
    expect(await heard(page)).toEqual([]);
  });

  test('rows a server wrote checked are the selection from the start', async ({ page }) => {
    await page.evaluate(() => {
      const mail = document.getElementById('mail')!;
      const html = mail.outerHTML.replace('value="ann"', 'value="ann" checked');
      mail.outerHTML = html;
    });
    await settle(page);
    await expect(page.locator('#mail')).toHaveAttribute('selecting', '');
    await expect(page.locator('#count')).toHaveText('1');
  });
});

test.describe('with the keyboard', () => {
  test.beforeEach(async ({ page }) => { await load(page, '/list-select'); });

  test('the checkbox is a tab stop at rest, Space starts selecting, Enter on the link still opens', async ({ page }) => {
    await box(page, 'sam').focus();
    await page.keyboard.press('Space');
    expect(await heard(page)).toEqual([change(['sam'])]);
    await page.locator('#priya a').focus();
    await page.keyboard.press('Enter');
    expect(await heard(page)).toEqual([{ from: 'priya', pressed: true }]);
    expect(new URL(page.url()).hash).toBe('#open-priya');
    expect(await checked(page)).toEqual(['sam']);
  });

  test('Shift with Space selects a range, once', async ({ page }) => {
    await box(page, 'sam').focus();
    await page.keyboard.press('Space');
    await box(page, 'alex').focus();
    await page.keyboard.press('Shift+Space');
    expect(await heard(page)).toEqual([change(['sam']), change(['sam', 'priya', 'ann', 'alex'])]);
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  test('Select all and the X work from the keyboard, and the ring is where focus goes', async ({ page }) => {
    await box(page, 'ann').focus();
    await page.keyboard.press('Space');
    await page.locator('#all').focus();
    await page.keyboard.press('Space');
    expect((await heard(page)).at(-1)!.value).toHaveLength(6);
    await page.locator('#clear').focus();
    await page.keyboard.press('Enter');
    await expect(box(page, 'ann')).toBeFocused();
    expect(await checked(page)).toEqual([]);
    await expect(box(page, 'ann').locator('.void-checkbox-box')).toHaveCSS('outline-style', 'solid');
  });

  test('both keys can be switched off', async ({ page }) => {
    await page.locator('#mail').evaluate((el) => el.setAttribute('keys', '{"cancel":[],"selectRange":[]}'));
    await box(page, 'sam').focus();
    await page.keyboard.press('Space');
    await box(page, 'ann').focus();
    await page.keyboard.press('Shift+Space');
    await page.keyboard.press('Escape');
    expect(await checked(page)).toEqual(['sam', 'ann']);
  });
});

test.describe('drawn by a framework that holds the selection (React)', () => {
  /**
   * Waits until React has drawn the selection the application holds. Before that, React still takes a row the user checked for
   * an unchecked one, and a `set` that leaves it unchecked would write nothing on it.
   */
  const drawn = async (page: Page) => {
    await page.waitForFunction(() => (window as any).mail.isDrawn(), undefined, { polling: 50 });
    await settle(page);
  };
  const set = async (page: Page, next: object) => {
    await drawn(page);
    await page.evaluate((n) => (window as any).mail.set(n), next);
    await settle(page);
  };
  test.beforeEach(async ({ page }) => {
    await load(page, '/framework-lists?app=react');
    await page.evaluate(() => { (window as any).mail = (window as any).mountSelectList(document.getElementById('app')); });
    await settle(page);
  });
  const row = (page: Page, id: string) => page.getByRole('checkbox', { name: `Select ${id}`, exact: true });
  const state = (page: Page) => drawn(page).then(() => page.evaluate(() => ({
    held: (window as any).mail.get().selected.join(''),
    checked: [...document.querySelectorAll('#host void-checkbox[checked]')].map((b) => b.getAttribute('value')).join(''),
    selecting: document.getElementById('host')!.hasAttribute('selecting'),
    count: document.getElementById('bar')!.hidden ? null : document.querySelector('#bar [data-count]')!.textContent,
  })));

  test('what the user selects, the application holds, and the other way round', async ({ page }) => {
    await row(page, 'a').click();
    await row(page, 'c').click({ modifiers: ['Shift'] });
    expect(await state(page)).toEqual({ held: 'abc', checked: 'abc', selecting: true, count: '3' });
    await set(page, { selected: ['b'] });
    expect(await state(page)).toEqual({ held: 'b', checked: 'b', selecting: true, count: '1' });
    await set(page, { selected: [] });
    expect(await state(page)).toEqual({ held: '', checked: '', selecting: false, count: null });
  });

  test('rows added, removed, moved and drawn again while selecting', async ({ page }) => {
    await row(page, 'b').click();
    await row(page, 'c').click();
    await set(page, { ids: ['x', 'd', 'c', 'b', 'a'] });
    expect(await state(page)).toEqual({ held: 'bc', checked: 'cb', selecting: true, count: '2' });
    // Every row is another element: the range still starts at the row toggled last.
    await set(page, { version: 1 });
    expect(await state(page)).toEqual({ held: 'bc', checked: 'cb', selecting: true, count: '2' });
    await row(page, 'x').click({ modifiers: ['Shift'] });
    expect(await state(page)).toEqual({ held: 'xdcb', checked: 'xdcb', selecting: true, count: '4' });
    // Archived from the bar: the rows and the selection go together.
    await page.locator('#bar void-button').last().focus();
    await set(page, { ids: ['a', 'e'], selected: [] });
    expect(await state(page)).toEqual({ held: '', checked: '', selecting: false, count: null });
    await expect(row(page, 'a')).toBeFocused();
  });
});

// The rows of #both also have actions that a slide reaches (specs/list-slide.spec.ts).
test.describe('rows with actions', () => {
  const pressed = (page: Page) => page.evaluate(() => (window as any).pressed as string[]);
  const both = (page: Page) => page.evaluate(() => [...document.querySelectorAll('#both void-checkbox[checked]')].map((b) => b.getAttribute('value')));
  const height = (page: Page) => page.evaluate(() => [...document.querySelectorAll('#both > void-list-item')].map((el) => el.getBoundingClientRect().height));
  /** The buttons that show, and whether the time does. */
  const shown = (page: Page, id: string) => page.locator(`#${id}`).evaluate((row) => ({
    buttons: [...row.querySelectorAll('void-list-item-action')].filter((a) => getComputedStyle(a).clipPath === 'none').map((a) => a.textContent),
    time: getComputedStyle(row.querySelector('void-list-item-meta')!).opacity === '1',
  }));
  const open = async (page: Page) => {
    await load(page, '/list-select');
    await page.evaluate(() => {
      const w = window as any;
      w.pressed = [];
      document.getElementById('both')!.addEventListener('click', (e) => {
        const button = (e.target as Element).closest('void-list-item-action button');
        if (button) w.pressed.push(`${button.closest('void-list-item')!.id} ${button.textContent}`);
      });
    });
  };
  /** A finger that lands on `selector` and goes sideways, through the page's own events, which is what a slide reads. */
  const slide = (page: Page, selector: string, dx: number) => page.locator(selector).evaluate(async (target, by) => {
    const r = target.getBoundingClientRect();
    const send = (type: string, x: number) => {
      const point = { identifier: 1, target, clientX: x, clientY: r.y + r.height / 2 };
      const down = type !== 'touchend';
      let e: Event;
      try {
        const t = new Touch(point);
        e = new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches: down ? [t] : [], changedTouches: [t] });
      } catch {
        e = Object.defineProperties(new Event(type, { bubbles: true, cancelable: true, composed: true }), { touches: { value: down ? [point] : [] }, changedTouches: { value: [point] } });
      }
      target.dispatchEvent(e);
    };
    const row = target.closest('void-list-item')!;
    const x = r.x + r.width / 2;
    send('touchstart', x);
    let slid = false;
    for (let i = 1; i <= 8; i++) {
      await new Promise((done) => requestAnimationFrame(done));
      send('touchmove', x + (by * i) / 8);
      slid ||= row.hasAttribute('data-void-swiping');
    }
    send('touchend', x + by);
    return slid;
  }, dx);

  test('at rest a slide that starts on the avatar does the action and selects nothing', async ({ page }) => {
    await open(page);
    await touchOn(page);
    expect(await slide(page, '#noor void-avatar', 200)).toBe(true);
    await expect.poll(() => pressed(page)).toEqual(['noor Archive']);
    await settle(page);
    expect(await both(page)).toEqual([]);
    await expect(page.locator('#both')).not.toHaveAttribute('selecting');
    expect(await heard(page)).toEqual([]);
  });

  test('while selecting a row does not slide, and slides again when it ends', async ({ page }) => {
    await open(page);
    await touchOn(page);
    await page.locator('#noor void-checkbox').click();
    for (const target of ['#lee void-avatar', '#lee a', '#noor void-list-item-meta']) expect(await slide(page, target, 200)).toBe(false);
    expect(await pressed(page)).toEqual([]);
    expect(await both(page)).toEqual(['noor']);
    await page.keyboard.press('Escape');
    expect(await slide(page, '#lee a', -200)).toBe(true);
    await expect.poll(() => pressed(page)).toEqual(['lee Delete']);
    expect(await both(page)).toEqual([]);
  });

  test('while selecting the buttons do not show on pointing, and a press where they were selects', async ({ page }) => {
    await open(page);
    const before = await height(page);
    await page.locator('#lee').hover();
    expect(await shown(page, 'lee')).toEqual({ buttons: ['Archive', 'Delete'], time: false });
    const at = (await page.locator('#lee void-list-item-action[side="end"] button').boundingBox())!;
    await page.locator('#noor void-checkbox').click();
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await expectAnimationsDone(page.locator('#both'));
    expect(await shown(page, 'lee')).toEqual({ buttons: [], time: true });
    await page.mouse.down();
    await page.mouse.up();
    expect(await both(page)).toEqual(['noor', 'lee']);
    expect(await pressed(page)).toEqual([]);
    expect(await height(page)).toEqual(before);
    // From the keyboard the buttons are there, and do what they say.
    await page.locator('#mia a').focus();
    await page.keyboard.press('Tab');
    await expect(page.locator('#mia void-list-item-action[side="start"] button')).toBeFocused();
    expect((await shown(page, 'mia')).buttons).toEqual(['Archive', 'Delete']);
    await page.keyboard.press('Enter');
    expect(await pressed(page)).toEqual(['mia Archive']);
    expect(await both(page)).toEqual(['noor', 'lee']);
  });

  for (const width of [390, 1280]) {
    test(`with touch the rows are 48px high or more at ${width}, the same at rest and selecting`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await open(page);
      await touchOn(page);
      await settle(page);
      const all = () => page.evaluate(() => [...document.querySelectorAll('void-list-item')].map((el) => el.getBoundingClientRect().height));
      const before = await all();
      for (const h of before) expect(h).toBeGreaterThanOrEqual(48);
      await page.locator('#noor void-checkbox').click();
      await box(page, 'sam').click();
      await expectAnimationsDone(page.locator('main'));
      expect(await all()).toEqual(before);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }
});

test.describe('the bar', () => {
  test.beforeEach(async ({ page }) => { await load(page, '/list-select'); });

  test('says how many in the text colour and bold, without a change for other text in a toolbar', async ({ page }) => {
    await box(page, 'sam').click();
    const style = await page.evaluate(() => {
      const of = (el: Element) => { const c = getComputedStyle(el); return { color: c.color, weight: c.fontWeight, size: c.fontSize }; };
      const quiet = document.getElementById('bar')!.appendChild(document.createElement('span'));
      return { title: of(document.querySelector('#bar > strong')!), row: of(document.querySelector('h1')!), quiet: of(quiet) };
    });
    expect(style.title.color).toBe(style.row.color);
    expect(Number(style.title.weight)).toBeGreaterThanOrEqual(600);
    expect(style.title.size).toBe(style.quiet.size);
    expect(style.quiet.color).not.toBe(style.title.color);
  });

  test('Select all shows its name on pointing, and has it once', async ({ page }) => {
    await box(page, 'sam').click();
    const all = page.getByRole('checkbox', { name: 'Select all', exact: true });
    await expect(page.locator('#tip void-tooltip-content')).toBeHidden();
    await all.hover();
    await expect(page.getByRole('tooltip', { name: 'Select all' }).or(page.locator('#tip void-tooltip-content'))).toBeVisible();
    await expect(all).toHaveAccessibleName('Select all');
    await expect(all).toHaveAccessibleDescription('');
    // It takes the first Escape, the selection the second.
    await page.keyboard.press('Escape');
    await expect(page.locator('#tip void-tooltip-content')).toBeHidden();
    expect(await checked(page)).toEqual(['sam']);
    await page.keyboard.press('Escape');
    expect(await checked(page)).toEqual([]);
  });
});

// A server renders the page again while rows are selected, and its markup knows nothing of what the list did to the bar.
for (const engine of ['turbo', 'morphdom', 'alpine'] as const) {
  test.describe(`${engine} morph while selecting`, () => {
    type Row = [id: string, checked?: boolean];
    const ROWS: Row[] = [['a'], ['b'], ['c']];
    const search = (note = '') => `<div id="search"><input aria-label="Search">${note}</div>`;
    const bar = (id = 'bar', note = '') => `<void-toolbar id="${id}" label="Selected" data-replaces="search" hidden><void-button id="${id}-x" aria-label="Clear selection" data-clear-selection>×</void-button><void-checkbox id="${id}-all" aria-label="Select all" data-select-all></void-checkbox><strong><span data-count>0</span> selected</strong><void-button id="${id}-archive">Archive${note}</void-button></void-toolbar>`;
    const list = (rows = ROWS, note = '', attrs = '') => `<void-list id="host" aria-label="Mail" selection-bar="bar" ${attrs}>${rows.map(([id, on]) => `<void-list-item interactive id="row-${id}"><void-checkbox id="box-${id}" value="${id}" aria-label="Select ${id}"${on ? ' checked' : ''}><void-avatar initials="${id}"></void-avatar></void-checkbox><a href="#${id}">Mail ${id}${note}</a></void-list-item>`).join('')}</void-list>`;
    const morph = async (page: Page, html: string) => {
      await page.evaluate((h) => (window as any).__morph.morph(h), html);
      await settle(page);
    };
    /** Renders `html` in the part the server owns, and `outside` before it in the page. */
    const start = async (page: Page, html: string, outside = '') => {
      await load(page, `/morph-${engine}`);
      await page.evaluate((h) => document.getElementById('root')!.insertAdjacentHTML('beforebegin', h), outside);
      await page.evaluate((h) => (window as any).__morph.render(h), html);
      await page.evaluate(() => {
        const w = window as any;
        w.heard = [];
        document.addEventListener('void-change', (e) => w.heard.push({ from: (e.target as Element).id, ...(e as CustomEvent).detail }));
      });
      await page.locator('#box-a').click();
      await page.locator('#row-b').click({ position: { x: 3, y: 3 } });
      expect(await state(page)).toEqual(TWO);
      await heard(page);
    };
    const state = (page: Page, id = 'bar') => page.evaluate((i) => {
      const el = document.getElementById(i);
      return {
        bar: !!el && !el.hidden,
        search: !document.getElementById('search')!.hidden,
        count: el?.querySelector('[data-count]')!.textContent,
        all: el?.querySelector('[data-select-all]')!.getAttribute('aria-checked'),
        checked: [...document.querySelectorAll('#host void-checkbox[checked]')].map((b) => b.getAttribute('value')).join(''),
        selecting: document.getElementById('host')!.hasAttribute('selecting'),
      };
    }, id);
    const TWO = { bar: true, search: false, count: '2', all: 'mixed', checked: 'ab', selecting: true };

    test('the bar in the part that is drawn again stays, with its count, its Select all and the focus in it', async ({ page }) => {
      await start(page, search() + bar() + list());
      await page.locator('#bar-archive').focus();
      // Twice: the second time the adapters know what the server sent before.
      for (const note of [' 1', ' 2']) {
        await morph(page, search(note) + bar('bar', note) + list(ROWS, note));
        await expect(page.locator('#row-c a')).toHaveText(`Mail c${note}`);
        expect(await state(page)).toEqual(TWO);
        await expect(page.locator('#bar-archive')).toBeFocused();
      }
      expect(await heard(page)).toEqual([]);
      // And it still works.
      await page.locator('#bar-all').click();
      expect(await heard(page)).toEqual([{ from: 'host', value: ['a', 'b', 'c'], all: false, selecting: true }]);
      await page.locator('#bar-x').click();
      expect(await state(page)).toMatchObject({ bar: false, search: true, checked: '', selecting: false });
    });

    test('the bar outside that part stays, and so does one that is drawn again without the list', async ({ page }) => {
      await start(page, list(), search() + bar());
      await morph(page, list([...ROWS, ['d']], ' 1'));
      expect(await state(page)).toEqual(TWO);
      await start(page, search() + bar(), list());
      await morph(page, search(' 1') + bar('bar', ' 1'));
      expect(await state(page)).toEqual(TWO);
      expect(await heard(page)).toEqual([]);
    });

    test('the server changes which rows are checked, and wins', async ({ page }) => {
      await start(page, search() + bar() + list());
      await morph(page, search() + bar() + list([['a'], ['b'], ['c', true]]));
      expect(await state(page)).toEqual({ ...TWO, count: '3', all: 'true', checked: 'abc' });
      // It takes back the one it sent.
      await morph(page, search() + bar() + list());
      expect(await state(page)).toEqual(TWO);
      // The rows are gone, and selecting with them.
      await morph(page, search() + bar() + list([['c']]));
      expect(await state(page)).toMatchObject({ bar: false, search: true, checked: '', selecting: false });
      expect(await heard(page)).toEqual([]);
    });

    test('a bar the server took away brings the search back; one that comes is filled in and works', async ({ page }) => {
      await start(page, search() + bar() + list());
      await morph(page, search() + list());
      expect(await state(page)).toMatchObject({ bar: false, search: true, checked: 'ab', selecting: true });
      await morph(page, search() + bar() + list());
      expect(await state(page)).toEqual(TWO);
      // Another element with the same id, in one go.
      await page.evaluate((h) => { document.getElementById('bar')!.outerHTML = h; }, bar());
      await settle(page);
      expect(await state(page)).toEqual(TWO);
      await page.locator('#bar-x').click();
      expect(await state(page)).toMatchObject({ bar: false, search: true, checked: '', selecting: false });
      expect(await heard(page)).toEqual([{ from: 'host', value: [], all: false, selecting: false }]);
    });
  });
}

test('two lists that name one bar do not keep each other busy', async ({ page }) => {
  await load(page, '/list-select');
  await page.evaluate(() => {
    const other = document.getElementById('mail')!.cloneNode(true) as Element;
    other.id = 'other';
    document.querySelector('main')!.append(other);
  });
  await settle(page);
  await box(page, 'sam').first().click();
  await page.locator('#other void-checkbox[value="ann"]').click();
  await page.locator('#other void-checkbox[value="jo"]').click();
  await settle(page);
  await expect(page.locator('#count')).toHaveText('2');
});

test.describe('assistive technology', () => {
  test.beforeEach(async ({ page }) => { await load(page, '/list-select'); });

  test('a list of named checkboxes and links, at rest and selecting', async ({ page }) => {
    const list = page.getByRole('list', { name: 'Mail' });
    await expect(list.getByRole('listitem')).toHaveCount(6);
    await expect(list.getByRole('checkbox')).toHaveCount(6);
    await expect(list.getByRole('checkbox', { name: 'Select Sam Rivera', checked: false })).toHaveCount(1);
    await expect(page.getByRole('checkbox', { name: 'Select all' })).toHaveCount(0);
    await box(page, 'sam').click();
    await expect(list.getByRole('checkbox', { name: 'Select Sam Rivera', checked: true })).toHaveCount(1);
    await expect(list.getByRole('listitem')).toHaveCount(6);
    await expect(page.locator('#mail [aria-current]')).toHaveCount(0);
    await expect(page.getByRole('toolbar', { name: 'Selected mail' }).getByRole('checkbox', { name: 'Select all' })).toHaveAttribute('aria-checked', 'mixed');
  });

  test('axe finds nothing at rest or selecting, in either look', async ({ page }) => {
    await addAxe(page);
    const run = () => page.evaluate(async () => (await (window as any).axe.run({ include: ['#search', '#bar', '#mail'] }, { resultTypes: ['violations'] })).violations.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.html).join(' ')}`));
    for (const touch of ['on', null] as const) {
      await touchOn(page, touch);
      expect(await run()).toEqual([]);
      await box(page, 'sam').click();
      await expectAnimationsDone(page.locator('#mail'));
      expect(await run()).toEqual([]);
      await page.keyboard.press('Escape');
      await expectAnimationsDone(page.locator('#mail'));
    }
  });
});

test.describe('the touch setting', () => {
  test.beforeEach(async ({ page }) => { await load(page, '/list-select'); });

  test('changed while rows are selected: the look changes, the elements, the state and the names stay', async ({ page }) => {
    await box(page, 'sam').click();
    const same = await page.evaluateHandle(() => [...document.querySelectorAll('#mail void-checkbox, #mail void-avatar')]);
    for (const [touch, on, off] of [['on', FILLED, EMPTY], [null, SQUARE_CHECKED, SQUARE], ['on', FILLED, EMPTY]] as const) {
      await touchOn(page, touch);
      expect(await drawn(page, 'sam')).toEqual(on);
      expect(await drawn(page, 'ann')).toEqual(off);
      await expect(page.getByRole('checkbox', { name: 'Select Sam Rivera', checked: true })).toHaveCount(1);
      expect(await page.evaluate((els) => [...document.querySelectorAll('#mail void-checkbox, #mail void-avatar')].every((el, i) => el === els[i]), same)).toBe(true);
    }
    expect(await heard(page)).toHaveLength(1);
  });

  test('switched on: avatars at rest, circles of their size while selecting, and nothing moves', async ({ page }) => {
    await touchOn(page);
    const before = await layout(page);
    expect(await drawn(page, 'sam')).toEqual(REST);
    await box(page, 'sam').click();
    await settle(page);
    expect(await drawn(page, 'sam')).toEqual(FILLED);
    expect(await drawn(page, 'kim')).toEqual(EMPTY);
    expect(await layout(page)).toEqual(before);
    // The pointer still rests on the row: no edge stays behind on its avatar.
    await box(page, 'sam').click();
    expect(await drawn(page, 'sam')).toEqual(REST);
  });

  test('the size steps of the avatar and of the checkbox do not change that', async ({ page }) => {
    await touchOn(page);
    await page.evaluate(() => {
      document.querySelector('#sam void-avatar')!.setAttribute('size', 'sm');
      document.querySelector('#priya void-avatar')!.setAttribute('size', 'lg');
      document.querySelector('#ann void-checkbox')!.setAttribute('size', 'lg');
    });
    await settle(page);
    const before = await layout(page);
    await box(page, 'sam').click();
    await settle(page);
    expect(await drawn(page, 'sam')).toEqual(FILLED);
    for (const id of ['priya', 'ann']) expect(await drawn(page, id)).toEqual(EMPTY);
    expect(await layout(page)).toEqual(before);
  });

  test('reduced motion: the change has no duration', async ({ page }) => {
    await touchOn(page);
    const duration = () => page.locator('#sam void-avatar').evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration));
    expect(await duration()).toBeGreaterThan(0);
    expect(await duration()).toBeLessThan(0.3);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await duration()).toBeLessThan(0.001);
  });

  test('forced colours: an empty circle has an edge, a filled one the highlight', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'WebKit has no forced colours');
    await page.emulateMedia({ forcedColors: 'active' });
    for (const touch of ['on', null] as const) {
      await touchOn(page, touch);
      await box(page, 'sam').click();
      await expectAnimationsDone(page.locator('#mail'));
      const colours = await page.evaluate(() => {
        const probe = document.body.appendChild(document.createElement('i'));
        const system = (name: string) => { probe.style.color = name; return getComputedStyle(probe).color; };
        const mark = (id: string) => getComputedStyle(document.querySelector(`#${id} .void-checkbox-box`)!);
        const out = [mark('sam').backgroundColor === system('Highlight'), mark('ann').borderTopColor === system('ButtonText')];
        probe.remove();
        return out;
      });
      expect(colours).toEqual([true, true]);
      await page.keyboard.press('Escape');
    }
  });
});

coarse.describe('on a phone', () => {
  coarse.use({ viewport: { width: 390, height: 844 } });

  coarse('a tap on the avatar starts selecting, a tap on a row goes on, and the bar fits in one row', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await load(page, '/list-select');
    const before = await layout(page);
    for (const setting of [null, 'off', null] as const) {
      await touchOn(page, setting);
      expect(await drawn(page, 'sam')).toEqual(REST);
    }
    await box(page, 'sam').tap();
    expect(await heard(page)).toEqual([change(['sam'])]);
    await text(page, 'priya').tap();
    await page.locator('#ann a').tap();
    expect((await heard(page)).at(-1)).toEqual(change(['sam', 'priya', 'ann']));
    expect(await drawn(page, 'priya')).toEqual(FILLED);
    expect(await drawn(page, 'kim')).toEqual(EMPTY);
    expect(await layout(page)).toEqual(before);
    const tops = await page.evaluate(() => [...document.querySelectorAll('#bar > :not(void-spacer)')].map((el) => { const r = el.getBoundingClientRect(); return Math.round(r.y + r.height / 2); }));
    expect(new Set(tops).size, `one row: ${tops}`).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator('#all').tap();
    expect((await heard(page)).at(-1)!.value).toHaveLength(6);
    await page.locator('#clear').tap();
    expect(await drawn(page, 'sam')).toEqual(REST);
  });

  coarse('a touch that scrolls selects nothing', async ({ page, browserName }) => {
    coarse.skip(browserName !== 'chromium', 'real touch input needs the DevTools protocol');
    await load(page, '/list-select');
    const cdp = await page.context().newCDPSession(page);
    const drag = async (id: string) => {
      const b = (await box(page, id).boundingBox())!;
      const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      // Short enough for Chromium to click after it.
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 12 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await settle(page);
    };
    await drag('priya');
    expect(await heard(page)).toEqual([]);
    await box(page, 'sam').tap();
    await heard(page);
    await drag('priya');
    expect(await checked(page)).toEqual(['sam']);
  });

  coarse('the tap area of an avatar is 44px and stays in its row', async ({ page }) => {
    await load(page, '/list-select');
    await page.evaluate(() => document.querySelectorAll('#mail void-avatar').forEach((a) => a.setAttribute('size', 'sm')));
    await settle(page);
    const found = await page.evaluate(() => [...document.querySelectorAll('#mail void-list-item')].map((row) => {
      const mine = row.querySelector('void-checkbox')!;
      const r = mine.getBoundingClientRect();
      const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
      const own = [[0, -21], [0, 21], [-21, 0], [21, 0]].every(([dx, dy]) => mine.contains(document.elementFromPoint(x + dx, y + dy)));
      const edge = row.getBoundingClientRect();
      const inside = [edge.top + 1, edge.bottom - 1].every((py) => row.contains(document.elementFromPoint(x, py)));
      return own && inside;
    }));
    expect(found).toEqual(Array(6).fill(true));
  });
});

hybrid('a laptop with a touch screen has the square boxes until the setting is on', async ({ page }) => {
  await load(page, '/list-select');
  expect(await drawn(page, 'sam')).toEqual(SQUARE);
  await touchOn(page);
  expect(await drawn(page, 'sam')).toEqual(REST);
});
