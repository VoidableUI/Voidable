// SPDX-License-Identifier: MIT
//
// The bar of buttons of a dialog or a drawer: opening one by id, and measuring its buttons.
import { test, expect, load, settle, expectAnimationsDone, type Page } from './test';

const BAR = ':is(void-dialog-actions, void-drawer-actions)';

export async function openModal(page: Page, id: string) {
  await page.evaluate((id) => ((document.getElementById(id) as HTMLElement & { open: boolean }).open = true), id);
  await settle(page);
  await page.evaluate(async (id) => {
    const surface = document.getElementById(id)!.shadowRoot!.querySelector('dialog')!;
    await Promise.allSettled(surface.getAnimations().map((a) => a.finished));
  }, id);
  await expectAnimationsDone(page.locator(`#${id}`));
}

/** The buttons from top to bottom (then from the start of the line), with their boxes, and the box inside the bar's padding. */
export const measure = (page: Page, id: string) =>
  page.locator(`#${id} > ${BAR}, #${id} > form > ${BAR}`).evaluate((bar) => {
    const cs = getComputedStyle(bar);
    const box = bar.getBoundingClientRect();
    const buttons = [...bar.querySelectorAll('void-button')].map((b) => {
      const r = b.getBoundingClientRect();
      return { text: b.textContent!.trim(), left: r.left, right: r.right, top: r.top, bottom: r.bottom, cut: b.scrollWidth > b.clientWidth };
    });
    return {
      buttons: buttons.sort((a, b) => a.top - b.top || a.left - b.left),
      left: box.left + parseFloat(cs.paddingLeft),
      right: box.right - parseFloat(cs.paddingRight),
      height: box.height,
      overflowX: bar.scrollWidth > bar.clientWidth,
      overflowY: bar.scrollHeight > bar.clientHeight,
    };
  });

export function expectStack(m: Awaited<ReturnType<typeof measure>>, order: string[]) {
  expect(m.buttons.map((b) => b.text)).toEqual(order);
  for (const [i, b] of m.buttons.entries()) {
    expect(b.left, `${b.text} starts at the edge`).toBeCloseTo(m.left, 0);
    expect(b.right, `${b.text} ends at the edge`).toBeCloseTo(m.right, 0);
    expect(b.cut, `${b.text} is not cut`).toBe(false);
    if (i) expect(b.top).toBeGreaterThan(m.buttons[i - 1].bottom);
  }
  expect(m.overflowX).toBe(false);
}

/** Labels of the bar's buttons in the order Tab reaches them, starting from the last thing before the bar. */
export async function tabOrder(page: Page, id: string, count: number) {
  // The dialog may have opened with the focus on one of the buttons: start before the first.
  await page.locator(`#${id}`).evaluate((dialog) => {
    const start = document.createElement('span');
    start.tabIndex = -1;
    dialog.querySelector('void-dialog-title, void-drawer-title')!.append(start);
    start.focus();
  });
  const seen: string[] = [];
  for (let i = 0; i < 20 && seen.length < count; i++) {
    await page.keyboard.press('Tab');
    const text = await page.evaluate((bar) => {
      const a = document.activeElement?.closest('void-button');
      return a?.closest(bar) ? a.textContent!.trim() : null;
    }, `#${id} ${BAR}`);
    if (text !== null) seen.push(text);
  }
  return seen;
}

/** `small` buttons and the one after them on the first line, filling it; every other button on a line of its own. */
export function expectSmallFirst(m: Awaited<ReturnType<typeof measure>>, small: string[], rest: string[], rtl = false) {
  const by = (text: string) => m.buttons.find((b) => b.text === text)!;
  const line = [...small, rest[0]].map(by);
  if (rtl) line.reverse();
  expect(line[0].left, 'the line starts at the edge').toBeCloseTo(m.left, 0);
  expect(line.at(-1)!.right, 'the line ends at the edge').toBeCloseTo(m.right, 0);
  for (const [i, b] of line.entries()) {
    expect(b.cut, `${b.text} is not cut`).toBe(false);
    if (!i) continue;
    expect(b.left, 'side by side').toBeGreaterThan(line[i - 1].right);
    expect((b.top + b.bottom) / 2, 'on one line').toBeCloseTo((line[0].top + line[0].bottom) / 2, 0);
  }
  for (const text of small) expect(by(text).right - by(text).left, `${text} is small`).toBeLessThan(60);
  for (const [i, text] of rest.slice(1).entries()) {
    const b = by(text);
    expect(b.left).toBeCloseTo(m.left, 0);
    expect(b.right).toBeCloseTo(m.right, 0);
    expect(b.top).toBeGreaterThan(by(rest[i]).bottom);
  }
  expect(m.overflowX).toBe(false);
}

/**
 * Sizes the two buttons of a stack so that each fits the bar but not both: with one in sight, a strip (about a quarter)
 * of the other shows, whatever the fonts. Firefox does not scroll to a control that shows at all when Tab reaches it.
 */
export async function leaveStrip(page: Page, id: string) {
  await page.locator(`#${id} > ${BAR}`).evaluate((bar) => {
    const [first, last] = [...bar.querySelectorAll<HTMLElement>('void-button')];
    first.style.blockSize = last.style.blockSize = '100vh';
    const before = first.getBoundingClientRect().top - bar.getBoundingClientRect().top + bar.scrollTop;
    const gap = last.getBoundingClientRect().top - first.getBoundingClientRect().bottom;
    first.style.blockSize = last.style.blockSize = `${(bar.clientHeight - before - gap) / 1.25}px`;
    bar.scrollTop = 0;
  });
}

/** How much of each button shows in the bar, from 0 to 1, and how far the bar is scrolled. */
export const shown = (page: Page, id: string) =>
  page.locator(`#${id} > ${BAR}`).evaluate((bar) => {
    const box = bar.getBoundingClientRect();
    const parts = [...bar.querySelectorAll('void-button')].map((b) => {
      const r = b.getBoundingClientRect();
      return Math.max(0, Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top)) / r.height;
    });
    return { parts, scrolled: bar.scrollTop };
  });

/** Registers the tests of a bar that scrolls: the key that reaches a button brings all of it into sight, a press does not move it. */
export function testScrollingBar(path: string, id: string) {
  const open = async (page: Page) => {
    await load(page, path);
    await openModal(page, id);
    await leaveStrip(page, id);
    const { parts } = await shown(page, id);
    expect(parts[0], 'the first button shows').toBeGreaterThan(0.99);
    expect(parts[1], 'a strip of the last one shows').toBeGreaterThan(0.1);
    expect(parts[1], 'a strip of the last one shows').toBeLessThan(0.5);
    return page.locator(`#${id} > ${BAR} > void-button`);
  };

  test('Tab and Shift+Tab bring a button into sight of which a strip shows', async ({ page }) => {
    const buttons = await open(page);
    await buttons.first().focus();
    await page.keyboard.press('Tab');
    await expect(buttons.last()).toBeFocused();
    await expect(buttons.last()).toBeInViewport({ ratio: 0.99 });
    const { parts } = await shown(page, id);
    expect(parts[0], 'a strip of the first one shows').toBeGreaterThan(0.1);
    expect(parts[0], 'a strip of the first one shows').toBeLessThan(0.5);
    await page.keyboard.press('Shift+Tab');
    await expect(buttons.first()).toBeFocused();
    await expect(buttons.first()).toBeInViewport({ ratio: 0.99 });
  });

  test('a press on a strip of a button does not scroll the bar', async ({ page }) => {
    const buttons = await open(page);
    // A key first: the press after it counts, not the key.
    await page.keyboard.press('Shift');
    const box = (await buttons.last().boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 10);
    await page.mouse.down();
    await settle(page);
    expect((await shown(page, id)).scrolled).toBe(0);
    await page.mouse.up();
    await settle(page);
    expect((await shown(page, id)).scrolled).toBe(0);
  });

  test('opened with a key and the focus on the last button, all of it is in sight and nothing else has scrolled', async ({ page }) => {
    await open(page);
    await page.evaluate((id) => {
      const modal = document.getElementById(id) as HTMLElement & { open: boolean };
      modal.open = false;
      modal.querySelector('void-button:last-of-type')!.setAttribute('autofocus', '');
      const opener = document.createElement('button');
      opener.textContent = 'Open';
      opener.addEventListener('click', () => (modal.open = true));
      // Reached with Tab: Firefox takes a focus that code moved for one from a press.
      const before = document.createElement('span');
      before.tabIndex = -1;
      document.body.prepend(before, opener);
    }, id);
    await settle(page);
    await page.evaluate(() => (document.body.firstElementChild as HTMLElement).focus());
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Open', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await settle(page);
    await expectAnimationsDone(page.locator(`#${id}`));
    const last = page.locator(`#${id} > ${BAR} > void-button`).last();
    await expect(last).toBeFocused();
    await expect(last).toBeInViewport({ ratio: 0.99 });
    expect(
      await page.locator(`#${id}`).evaluate((modal) => {
        const surface = modal.shadowRoot!.querySelector('dialog')!;
        return [scrollX, scrollY, surface.scrollLeft, surface.scrollTop];
      }),
    ).toEqual([0, 0, 0, 0]);
  });
}
