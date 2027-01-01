// SPDX-License-Identifier: MIT
//
// void-checklist: a row the user ticks anywhere, a row that only shows its state, and the look both share.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';
import { addAxe } from '../helpers/axe';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const LONG = 'Ask three customers to read the announcement and send their notes before the end of the week';
const avatar = '<void-avatar size="sm" initials="AO" alt="Ada Okafor"></void-avatar>';
const menu = `<void-dropdown-menu><void-dropdown-menu-trigger><void-button variant="ghost" size="sm" aria-label="More"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="2"/></svg></void-button></void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item value="edit">Edit</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>`;
const LIST = `<void-checklist><void-rows>
  <void-row id="tick"><void-checkbox id="c">Write the brief</void-checkbox>${avatar}</void-row>
  <void-row id="ticked"><void-checkbox checked>Agree on the date</void-checkbox>${avatar}</void-row>
  <void-row id="open"><void-checklist-task>Run the tests</void-checklist-task>${avatar}</void-row>
  <void-row id="done"><void-checklist-task done>Build it</void-checklist-task>${avatar}</void-row>
  <void-row id="long"><void-checkbox>${LONG}</void-checkbox><span data-void-type="caption">12 March</span>${avatar}${menu}</void-row>
  <void-row id="menu"><void-checkbox>Book the room</void-checkbox>${avatar}${menu.replace('More', 'More for the room')}</void-row>
</void-rows></void-checklist>`;
const CARD = `<void-card style="max-inline-size: 30rem"><void-card-header><void-card-title>Launch</void-card-title></void-card-header><void-card-body>${LIST}</void-card-body></void-card>`;

async function show(page: Page, html = CARD, root: Record<string, string> = {}) {
  await load(page, '/blank');
  await page.evaluate(([h, attrs]) => {
    for (const [k, v] of Object.entries(attrs as Record<string, string>)) document.documentElement.setAttribute(k, v);
    document.documentElement.dataset.animSpeed = 'off';
    document.body.innerHTML = `<main>${h}</main>`;
    (window as any).changes = [];
    document.addEventListener('void-change', (e) => (window as any).changes.push((e as CustomEvent).detail.checked));
  }, [html, root] as const);
  await settle(page);
}
/** Loads a theme or a skin, such as `skin:slab`; without a name the default look stays. */
async function dress(page: Page, look: string) {
  const [kind, name] = look.split(':');
  if (!name) return;
  const card = () => page.locator('void-card').evaluate((e) => getComputedStyle(e).backgroundColor + getComputedStyle(e).borderTopColor);
  const plain = await card();
  await page.evaluate(([k, n]) => document.documentElement.setAttribute(`data-void-${k}`, n), [kind, name] as const);
  await page.addStyleTag({ content: readFileSync(join(DIST, `${kind}s/${name}.css`), 'utf8') });
  await settle(page);
  expect(await card(), 'the look is loaded').not.toBe(plain);
}
const changes = (page: Page) => page.evaluate(() => (window as any).changes as boolean[]);

/** A click or tap at a share of the row's box. */
async function at(page: Page, id: string, x: number, y: number, how: 'click' | 'tap' = 'click') {
  const b = (await page.locator(id).boundingBox())!;
  const px = b.x + b.width * x;
  const py = b.y + b.height * y;
  await (how === 'tap' ? page.touchscreen.tap(px, py) : page.mouse.click(px, py));
}

test('a click anywhere in the row ticks the task, with one void-change and nothing moving', async ({ page }) => {
  await show(page);
  const box = page.getByRole('checkbox', { name: 'Write the brief', exact: true });
  const boxes = () => page.locator('void-row, void-row > *, .void-checkbox-box').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }));
  const before = await boxes();
  let n = 0;
  // The middle, the top and bottom edge, and the person at the end.
  for (const [x, y] of [[0.5, 0.5], [0.3, 0.06], [0.3, 0.94], [0.98, 0.5]]) {
    await at(page, '#tick', x, y);
    n++;
    await expect(box).toHaveAttribute('aria-checked', String(n % 2 === 1));
    expect((await changes(page)).length).toBe(n);
    expect(await boxes()).toEqual(before);
  }
});

test.describe('touch', () => {
  test.use({ hasTouch: true });
  test('a tap anywhere in the row ticks it once, and rows are at least 44px high', async ({ page }) => {
    await show(page, CARD, { 'data-void-touch': 'on' });
    await at(page, '#tick', 0.6, 0.1, 'tap');
    await expect(page.locator('#c')).toHaveAttribute('aria-checked', 'true');
    expect(await changes(page)).toEqual([true]);
    for (const h of await page.locator('void-row').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44);
    const height = (id: string) => page.locator(id).evaluate((e) => e.getBoundingClientRect().height);
    expect(await height('#menu'), 'a menu makes the row no higher').toBeLessThanOrEqual(await height('#tick') + 1);
  });
});

test('Space ticks the task, and a task that only shows its state is no tab stop', async ({ page, browserName }) => {
  await show(page);
  await page.locator('#c').focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#c')).toHaveAttribute('aria-checked', 'true');
  expect(await changes(page)).toEqual([true]);
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  await page.keyboard.press(tab);
  await expect(page.locator('#ticked void-checkbox')).toBeFocused();
  await page.keyboard.press(tab);
  await expect(page.locator('#long void-checkbox')).toBeFocused();
});

test('a menu at the end of the row opens without ticking the task', async ({ page }) => {
  await show(page);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Edit' })).toBeVisible();
  expect(await changes(page)).toEqual([]);
});

test('a task nobody can tick has a word for its state and does not react to the pointer', async ({ page }) => {
  await show(page);
  await expect(page.locator('#open')).toMatchAriaSnapshot(`
    - img "To do"
    - text: Run the tests
    - img "Ada Okafor"`);
  await expect(page.locator('#done').getByRole('img', { name: 'Done', exact: true })).toBeVisible();
  const look = () => page.locator('#open').evaluate((row) => {
    const mark = row.querySelector('.void-checklist-task-mark')!;
    return [getComputedStyle(row).backgroundColor, getComputedStyle(row).cursor, getComputedStyle(mark).borderTopColor, getComputedStyle(mark.parentElement!).cursor];
  });
  const rest = await look();
  await page.locator('#open').hover();
  expect(await look()).toEqual(rest);
  expect(rest[1]).toBe('auto');
  expect(rest[3]).toBe('auto');
  await page.locator('#open').click();
  expect(await changes(page)).toEqual([]);
});

// Colours are read by painting them on a canvas, over what lies behind, in the order it is drawn.
const contrast = (page: Page) =>
  page.evaluate(() => {
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
    const paint = (...colors: string[]) => {
      ctx.clearRect(0, 0, 1, 1);
      for (const c of colors) { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); }
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const lum = (rgb: number[]) => { const [r, g, b] = rgb.map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (ink: string, behind: string[]) => { const [a, b] = [lum(paint(...behind, ink)), lum(paint(...behind))]; return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
    const behind = (el: Element | null): string[] => (el ? [...behind(el.parentElement), getComputedStyle(el).backgroundColor] : []);
    const of = (sel: string) => document.querySelector(sel)!;
    const text = (sel: string) => ratio(getComputedStyle(of(sel)).color, behind(of(sel)));
    const edge = (sel: string) => ratio(getComputedStyle(of(sel)).borderTopColor, behind(of(sel).parentElement));
    return {
      ticked: text('#ticked void-checkbox'), done: text('#done void-checklist-task'),
      checkbox: edge('#tick .void-checkbox-box'), mark: edge('#open .void-checklist-task-mark'),
    };
  });

for (const scheme of ['dark', 'light']) {
  for (const look of ['', 'theme:aurora', 'skin:loft', 'skin:slab']) {
    test(`finished text keeps 4.5:1, an open mark 3:1 and fainter than a checkbox (${scheme} ${look})`, async ({ page }) => {
      await show(page, CARD, { 'data-theme': scheme });
      await dress(page, look);
      const rest = await contrast(page);
      expect(rest.ticked).toBeGreaterThanOrEqual(4.5);
      expect(rest.done).toBeCloseTo(rest.ticked, 2);
      expect(rest.mark).toBeGreaterThanOrEqual(3);
      expect(rest.mark).toBeLessThan(rest.checkbox);
      await page.locator('#ticked void-checkbox').hover();
      expect((await contrast(page)).ticked, 'under the pointer').toBeGreaterThanOrEqual(4.5);

      const drawn = (sel: string) => page.locator(sel).evaluate((e) => { const c = getComputedStyle(e); const r = e.getBoundingClientRect(); return [c.backgroundColor, c.borderTopColor, c.borderTopLeftRadius, r.x, r.width, r.height]; });
      await page.mouse.move(0, 0);
      expect(await drawn('#done .void-checklist-task-mark')).toEqual(await drawn('#ticked .void-checkbox-box'));
    });
  }
}

test('a checkbox is round in a checklist only', async ({ page }) => {
  await show(page, `${LIST}<void-rows><void-row id="plain"><void-checkbox>Other</void-checkbox></void-row></void-rows>`);
  const radius = (sel: string) => page.locator(sel).evaluate((e) => parseFloat(getComputedStyle(e).borderTopLeftRadius));
  expect(await radius('#tick .void-checkbox-box')).toBeGreaterThan(9);
  expect(await radius('#plain .void-checkbox-box')).toBeLessThan(9);
});

for (const dir of ['ltr', 'rtl']) {
  test(`a long task wraps beside what is at the end, on a phone too (${dir})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await show(page, CARD, { dir });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    const g = await page.locator('#long').evaluate((row) => {
      const r = (s: string) => row.querySelector(s)!.getBoundingClientRect();
      const [task, mark, person] = [r('void-checkbox'), r('.void-checkbox-box'), r('void-avatar')];
      return { lines: task.height / 24, markTop: mark.top - task.top, start: mark.x - task.x, before: task.right <= person.left, after: person.right <= task.left, level: person.top < task.bottom && person.bottom > task.top };
    });
    expect(g.lines).toBeGreaterThan(1.5);
    expect(g.markTop, 'the mark is on the first line').toBeLessThan(8);
    expect(g.level).toBe(true);
    expect(dir === 'rtl' ? g.after : g.before).toBe(true);
    if (dir === 'ltr') expect(g.start).toBeCloseTo(0, 0);
    else expect(g.start).toBeGreaterThan(20);
  });
}

for (const look of ['', 'skin:loft', 'skin:slab']) {
  test(`in a card there are lines only between the rows, unless the application asks for more (${look})`, async ({ page }) => {
    await show(page, `${CARD}<section>${LIST.replaceAll(/ id="[^"]*"/g, '')}</section><div id="plain"><void-rows><void-row>One</void-row><void-row>Two</void-row></void-rows></div>`);
    await dress(page, look);
    const lines = (root: string) => page.locator(root).evaluate((e) => {
      const list = e.querySelector('void-rows')!;
      return { first: getComputedStyle(list).borderTopWidth, between: [...list.children].slice(0, -1).map((row) => getComputedStyle(row).borderBottomWidth), last: getComputedStyle(list.lastElementChild!).borderBottomWidth };
    });
    const card = await lines('void-card');
    expect(card.first).toBe('0px');
    expect(card.last).toBe('0px');
    for (const w of card.between) expect(parseFloat(w)).toBeGreaterThan(0);
    // Outside a card it has the lines of any void-rows (Loft draws none at the edge).
    const plain = await lines('#plain');
    expect(await lines('section')).toEqual({ ...plain, between: card.between });
    if (look !== 'skin:loft') expect(parseFloat(plain.first)).toBeGreaterThan(0);

    await page.addStyleTag({ content: ':root { --void-rows-rule-edge: 3px solid red }' });
    expect(await lines('void-card')).toEqual({ ...card, first: '3px', last: '3px' });
  });
}

for (const root of ['', '--void-font-size: 1.25rem']) {
  test(`both circles are 24px with and without the touch interface, a checkbox elsewhere is not (${root})`, async ({ page }) => {
    await show(page, `${CARD}<void-checkbox id="plain">Other</void-checkbox>`);
    if (root) await page.addStyleTag({ content: `:root { ${root} }` });
    const size = (sel: string) => page.locator(sel).evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.width, r.height]; }));
    const plain = await size('#plain .void-checkbox-box');
    expect(plain[0][0]).toBeLessThan(24);
    for (const touch of ['off', 'on']) {
      await page.evaluate((t) => document.documentElement.setAttribute('data-void-touch', t), touch);
      await settle(page);
      for (const sel of ['void-checklist .void-checkbox-box', '.void-checklist-task-mark']) {
        const all = await size(sel);
        expect(all.length).toBeGreaterThan(1);
        for (const [w, h] of all) { expect(w, `${sel}, touch ${touch}`).toBeCloseTo(24, 1); expect(h, `${sel}, touch ${touch}`).toBeCloseTo(24, 1); }
      }
      const checks = [...await size('#ticked svg'), ...await size('#done .void-checklist-task-mark svg')];
      for (const [w] of checks) expect(w).toBeCloseTo(16, 1);
      if (!root) for (const id of ['#tick', '#ticked', '#open', '#done', '#menu']) expect((await size(id))[0][1], `${id}, touch ${touch}`).toBeLessThanOrEqual(45.5);
    }
  });
}

const parts = (page: Page) => page.locator('#long').evaluate((row) => {
  const r = (sel: string) => { const b = row.querySelector(sel)!.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, middle: (b.top + b.bottom) / 2 }; };
  const text = document.createRange();
  text.selectNodeContents([...row.querySelector('void-checkbox')!.childNodes].find((n) => n.nodeType === 3 && n.textContent!.trim())!);
  const lines = [...text.getClientRects()].filter((b) => b.width > 1);
  const date = document.createRange();
  date.selectNodeContents(row.querySelector('[data-void-type="caption"]')!);
  const d = date.getBoundingClientRect();
  return { first: { left: lines[0].left, right: lines[0].right, middle: (lines[0].top + lines[0].bottom) / 2 }, lines: lines.length, textBottom: lines.at(-1)!.bottom, date: { left: d.left, right: d.right, top: d.top, bottom: d.bottom, middle: (d.top + d.bottom) / 2 }, mark: r('.void-checkbox-box'), avatar: r('void-avatar'), menu: r('void-button'), row: { bottom: row.getBoundingClientRect().bottom } };
});

for (const dir of ['ltr', 'rtl']) {
  for (const touch of ['off', 'on']) {
    test(`the width of the list puts a date under the task or beside it, and the rest on the first line (${dir}, touch ${touch})`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      const narrow = CARD.replace('30rem', '22rem');
      await show(page, narrow, { dir, 'data-void-touch': touch });
      const level = (g: Awaited<ReturnType<typeof parts>>, ...names: ('avatar' | 'menu' | 'date' | 'first')[]) => {
        for (const n of names) expect(Math.abs(g[n].middle - g.mark.middle), `${n} on the first line`).toBeLessThanOrEqual(2);
      };
      let g = await parts(page);
      expect(g.lines).toBeGreaterThan(1);
      expect(g.date.top, 'below the text').toBeGreaterThanOrEqual(g.textBottom - 4);
      expect(g.date.bottom).toBeLessThanOrEqual(g.row.bottom);
      expect(dir === 'rtl' ? g.date.right - g.first.right : g.date.left - g.first.left, 'in line with the text').toBeCloseTo(0, 0);
      level(g, 'first', 'avatar', 'menu');

      // The date belongs to the tap area of its task.
      await page.mouse.click((g.date.left + g.date.right) / 2, g.date.middle);
      expect(await changes(page)).toEqual([true]);

      await page.evaluate(() => { document.querySelector<HTMLElement>('void-card')!.style.maxInlineSize = '40rem'; document.querySelector('#long void-checkbox')!.lastChild!.textContent += ' and once more, so that the task is long enough for two lines here as well'; });
      await settle(page);
      g = await parts(page);
      expect(g.lines).toBeGreaterThan(1);
      if (dir === 'rtl') expect(g.date.right).toBeLessThan(g.first.left);
      else expect(g.date.left).toBeGreaterThan(g.first.right);
      level(g, 'first', 'date', 'avatar', 'menu');
    });
  }
}

test('a list in a box as wide as its content has room for its tasks', async ({ page }) => {
  await show(page, `<div id="box" style="display: inline-block">${LIST}</div>`);
  expect((await page.locator('#box').boundingBox())!.width).toBeGreaterThanOrEqual(256);
});

test('the check stays visible in forced colours', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit has no forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  await show(page);
  for (const sel of ['#ticked .void-checkbox-box', '#done .void-checklist-task-mark']) {
    const [ink, fill, open] = await page.locator(sel).evaluate((e) => [getComputedStyle(e.querySelector('svg')!).color, getComputedStyle(e).backgroundColor, getComputedStyle(document.querySelector('#open .void-checklist-task-mark')!).backgroundColor]);
    expect(ink, sel).not.toBe(fill);
    expect(fill, sel).not.toBe(open);
  }
});

test('axe finds nothing', async ({ page }) => {
  await show(page);
  await addAxe(page);
  const found = await page.evaluate(async () => (await (window as any).axe.run('void-checklist', { resultTypes: ['violations'] })).violations.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.html).join(' ')}`));
  expect(found).toEqual([]);
});

for (const engine of ['turbo', 'morphdom', 'alpine']) {
  test(`a server morph keeps what the user ticked and updates the other tasks (${engine})`, async ({ page }) => {
    await load(page, `/morph-${engine}`);
    const html = (done: boolean) => `<void-checklist><void-rows><void-row><void-checkbox id="mine">Write the brief</void-checkbox></void-row>
      <void-row><void-checklist-task id="theirs"${done ? ' done' : ''}>Run the tests</void-checklist-task></void-row></void-rows></void-checklist>`;
    const call = (fn: 'render' | 'morph', h: string) => page.evaluate(([f, x]) => (window as any).__morph[f](x), [fn, h] as const);
    await call('render', html(false));
    await settle(page);
    await page.locator('#mine').click();
    for (const done of [false, true, true, false]) {
      await call('morph', html(done));
      await settle(page);
      await expect(page.locator('#mine')).toHaveAttribute('aria-checked', 'true');
      await expect(page.locator('#theirs').getByRole('img')).toHaveAccessibleName(done ? 'Done' : 'To do');
      await expect(page.locator('#theirs svg')).toHaveCount(done ? 1 : 0);
      expect(await page.locator('#theirs').evaluate((e) => e.textContent!.trim())).toBe('Run the tests');
    }
  });
}
