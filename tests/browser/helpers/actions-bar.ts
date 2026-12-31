// SPDX-License-Identifier: MIT
//
// The bar of buttons of a dialog or a drawer: opening one by id, and measuring its buttons.
import { expect, settle, expectAnimationsDone, type Page } from './test';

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
