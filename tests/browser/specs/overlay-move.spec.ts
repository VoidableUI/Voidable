// SPDX-License-Identifier: MIT
//
// An open overlay moved with Element.moveBefore, itself or with an element around it. Firefox takes a <dialog> or
// popover in a shadow root out of the top layer then; the controller shows it again. The user must not notice: the
// page behind a modal stays inert, focus, caret and scroll stay, and what was open above it stays above it.
// An engine without moveBefore has nothing to test here (overlay-reshow.spec.ts covers a move by insertion).
import { test, expect, load, settle, type Page } from '../helpers/test';

test.beforeEach(async ({ page }) => {
  await load(page, '/overlays');
  test.skip(!(await page.evaluate(() => 'moveBefore' in Element.prototype)), 'no Element.moveBefore');
});

/** Puts `html` in the page and records the overlay and focus events of everything in it. */
async function add(page: Page, html: string): Promise<void> {
  await page.evaluate((html) => {
    const box = document.createElement('div');
    box.id = 'box';
    box.innerHTML = html;
    document.body.append(box);
    const events: string[] = ((window as any).events = []);
    for (const type of ['void-open', 'void-close', 'void-change']) {
      document.addEventListener(type, (e) => events.push(`${type} ${(e.target as Element).id}`), true);
    }
  }, html);
  await settle(page);
}

const open = async (page: Page, id: string) => {
  await page.evaluate((id) => ((document.getElementById(id) as any).open = true), id);
  await settle(page);
};

/** Moves `#id` to a new parent and returns the overlay events that caused. */
const move = (page: Page, id: string) =>
  page.evaluate(async (id) => {
    const events = (window as any).events as string[];
    events.length = 0;
    const parent = document.body.appendChild(document.createElement('section')) as HTMLElement & { moveBefore(node: Node, child: Node | null): void };
    parent.moveBefore(document.getElementById(id)!, null);
    await (window as any).__settle();
    return [...events];
  }, id);

const modal = (page: Page, id: string) => page.evaluate((id) => document.getElementById(id)!.shadowRoot!.querySelector('dialog')!.matches(':modal'), id);

/** What is drawn on top in the middle of `selector`: is it that element, or in it? */
const onTop = (page: Page, selector: string) =>
  page.locator(selector).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && el.contains(hit);
  });

for (const tag of ['void-dialog', 'void-drawer']) {
  test(`${tag}: focus, caret and scroll stay, and the page behind cannot be used`, async ({ page }) => {
    await add(
      page,
      `<button id="behind">Behind</button><div id="wrap"><${tag} id="m"><${tag}-title>Edit</${tag}-title>
        <${tag}-body><input id="first" aria-label="First"><input id="second" aria-label="Second" value="hello">
        <div id="scroller" tabindex="0" style="height: 80px; overflow: auto"><div style="height: 600px">Long</div></div></${tag}-body></${tag}></div>`,
    );
    await open(page, 'm');
    await page.evaluate(() => {
      const second = document.getElementById('second') as HTMLInputElement;
      second.focus();
      second.setSelectionRange(2, 4);
      document.getElementById('scroller')!.scrollTop = 120;
    });
    expect(await move(page, 'wrap'), 'a move neither opens nor closes it').toEqual([]);
    expect(await modal(page, 'm')).toBe(true);
    await expect(page.locator('#second')).toBeFocused();
    expect(await page.locator('#second').evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([2, 4]);
    expect(await page.locator('#scroller').evaluate((el) => el.scrollTop)).toBe(120);
    await page.evaluate(() => document.getElementById('behind')!.focus());
    await expect(page.locator('#behind')).not.toBeFocused();
    // It closes as ever, and the page scrolls again.
    await page.keyboard.press('Escape');
    await expect(page.locator('#m')).not.toHaveAttribute('open');
    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe('');
  });
}

test('a popover open in a moved dialog stays open above it, with its focus', async ({ page }) => {
  await add(
    page,
    `<void-dialog id="m"><void-dialog-title>Edit</void-dialog-title><void-dialog-body><input aria-label="First">
      <void-popover id="p"><void-popover-trigger><button>More</button></void-popover-trigger><void-popover-content><input id="in" aria-label="Inside"></void-popover-content></void-popover>
    </void-dialog-body></void-dialog>`,
  );
  await open(page, 'm');
  await open(page, 'p');
  await page.locator('#in').focus();
  expect(await move(page, 'm')).toEqual([]);
  expect(await modal(page, 'm')).toBe(true);
  await expect(page.locator('#p')).toHaveAttribute('open');
  await expect(page.locator('#in')).toBeFocused();
  expect(await onTop(page, '#in')).toBe(true);
  // Escape still takes the topmost one first.
  await page.keyboard.press('Escape');
  await expect(page.locator('#p')).not.toHaveAttribute('open');
  await expect(page.locator('#m')).toHaveAttribute('open');
});

test('a combobox in a moved dialog keeps its open list and what was typed', async ({ page }) => {
  await add(
    page,
    `<void-dialog id="m"><void-dialog-title>Edit</void-dialog-title><void-dialog-body><input aria-label="First">
      <void-combobox id="c" aria-label="Framework"><void-combobox-content><void-option value="react">React</void-option><void-option value="vue">Vue</void-option></void-combobox-content></void-combobox>
    </void-dialog-body></void-dialog>`,
  );
  await open(page, 'm');
  const field = page.locator('#c input');
  await field.click();
  await field.pressSequentially('vu');
  await expect(page.locator('#c')).toHaveAttribute('open');
  expect(await move(page, 'm')).toEqual([]);
  await expect(page.locator('#c')).toHaveAttribute('open');
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('vu');
  expect(await onTop(page, '#c void-option[value="vue"]')).toBe(true);
});

test('a dialog opened over a moved one stays on top and keeps focus, nested in it or not', async ({ page }) => {
  const inner = (id: string) => `<void-dialog id="${id}"><void-dialog-title>Sure?</void-dialog-title><void-dialog-body><input id="${id}-a" aria-label="A"><input id="${id}-b" aria-label="B"></void-dialog-body></void-dialog>`;
  await add(page, `<void-dialog id="m"><void-dialog-title>Edit</void-dialog-title><void-dialog-body><input aria-label="First">${inner('nested')}</void-dialog-body></void-dialog>${inner('apart')}`);
  await open(page, 'm');
  for (const id of ['nested', 'apart']) {
    await open(page, id);
    await page.locator(`#${id}-b`).focus();
    expect(await move(page, 'm'), id).toEqual([]);
    expect([await modal(page, 'm'), await modal(page, id)], id).toEqual([true, true]);
    await expect(page.locator(`#${id}-b`)).toBeFocused();
    expect(await onTop(page, `#${id}-b`), id).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator(`#${id}`)).not.toHaveAttribute('open');
    await expect(page.locator('#m')).toHaveAttribute('open');
    await settle(page);
  }
});

test('a popover in the shadow root of a moved application element stays in the top layer', async ({ page }) => {
  await add(page, '<div id="app"></div>');
  const shown = await page.evaluate(async () => {
    const root = document.getElementById('app')!.attachShadow({ mode: 'open' });
    root.innerHTML = '<void-popover><void-popover-trigger><button>More</button></void-popover-trigger><void-popover-content>Text</void-popover-content></void-popover>';
    const popover = root.querySelector('void-popover') as HTMLElement & { open: boolean; updateComplete: Promise<unknown> };
    await popover.updateComplete;
    popover.open = true;
    await popover.updateComplete;
    const parent = document.body.appendChild(document.createElement('section')) as HTMLElement & { moveBefore(node: Node, child: Node | null): void };
    parent.moveBefore(document.getElementById('app')!, null);
    await (window as any).__settle();
    return { open: popover.open, shown: root.querySelector('void-popover-content')!.matches(':popover-open') };
  });
  expect(shown).toEqual({ open: true, shown: true });
});
