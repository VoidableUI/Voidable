// SPDX-License-Identifier: MIT
//
// An attribute a component writes on its parts, changed by someone else every time it is written: a second
// component wired to the same element, or a script with its own MutationObserver. Both write in microtasks, so
// without a bound the page never gets another task: the test then fails on its timeout.
import { test, expect, load, type Page } from '../helpers/test';

/** Components whose trigger part wraps the control that opens them. */
const OUTER: Record<string, (control: string) => string> = {
  popover: (c) =>
    `<void-popover id="outer"><void-popover-trigger>${c}</void-popover-trigger><void-popover-content>p</void-popover-content></void-popover>`,
  'dropdown-menu': (c) =>
    `<void-dropdown-menu id="outer"><void-dropdown-menu-trigger>${c}</void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item value="a">A</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>`,
  'nav-menu': (c) =>
    `<void-nav-menu><void-nav-menu-item id="outer"><void-nav-menu-trigger>${c}</void-nav-menu-trigger><void-nav-menu-content><a href="#a">A</a></void-nav-menu-content></void-nav-menu-item></void-nav-menu>`,
};
/** Components with a part that is itself the control. */
const INNER: Record<string, (wrap: (control: string) => string) => string> = {
  collapsible: (w) =>
    `<void-collapsible id="inner">${w('<void-collapsible-trigger id="t">x</void-collapsible-trigger>')}<void-collapsible-content>c</void-collapsible-content></void-collapsible>`,
  accordion: (w) =>
    `<void-accordion><void-accordion-item id="inner">${w('<void-accordion-trigger id="t">x</void-accordion-trigger>')}<void-accordion-content>c</void-accordion-content></void-accordion-item></void-accordion>`,
  tabs: (w) =>
    `<void-tabs id="inner" value="a"><void-tabs-list>${w('<void-tabs-trigger id="t" value="a">x</void-tabs-trigger>')}</void-tabs-list><void-tabs-content value="a">c</void-tabs-content></void-tabs>`,
  diff: (w) =>
    `<void-diff id="inner" collapsible>${w('<void-diff-title id="t">x</void-diff-title>')}<void-diff-hunk><void-diff-line kind="add" new="1">a</void-diff-line></void-diff-hunk></void-diff>`,
};

/**
 * Runs `change` in the page, waits until the transitions it started are over, and returns how many attribute
 * writes were still made in the frames after that. A disclosure puts `hidden` on its content once its closing
 * transition has finished: one write that belongs to the change, whenever a busy machine gets to it.
 */
const writesAfter = (page: Page, change: { html?: string; id?: string; open?: boolean }) =>
  page.evaluate(async ({ html, id, open }) => {
    const root = document.getElementById('root')!;
    if (html) root.innerHTML = html;
    if (id) (document.getElementById(id) as any).open = open;
    const frames = async () => {
      for (let i = 0; i < 3; i++) await (window as any).__frame();
    };
    const running = () => root.getAnimations({ subtree: true }).filter((a) => a instanceof CSSTransition && a.playState === 'running');
    // The frames before let a transition start; the frames after let what follows its end be written.
    await frames();
    while (running().length) {
      await Promise.allSettled(running().map((a) => a.finished));
      await frames();
    }
    let writes = 0;
    const observer = new MutationObserver((records) => (writes += records.length));
    observer.observe(root, { attributes: true, subtree: true });
    await frames();
    observer.disconnect();
    return writes;
  }, change);

test.describe('one element as the trigger of two components', () => {
  for (const [outer, wrap] of Object.entries(OUTER)) {
    for (const [inner, markup] of Object.entries(INNER)) {
      test(`${outer} around the trigger of ${inner}: the page stays responsive`, async ({ page }) => {
        await load(page, '/blank');
        expect(await writesAfter(page, { html: markup(wrap) }), 'on load').toBe(0);
        for (const id of ['inner', 'outer']) {
          for (const open of [true, false]) expect(await writesAfter(page, { id, open }), `${id} open=${open}`).toBe(0);
        }
        await page.locator('#t').click();
        expect(await writesAfter(page, {}), 'after a click').toBe(0);
      });
    }
  }
});

test.describe('a script that keeps changing what a component writes', () => {
  const MARKUP = OUTER.popover!('<button type="button" id="t">Open</button>') + INNER.collapsible!((c) => c.replace('id="t"', 'id="h"'));

  for (const how of ['removes', 'overwrites'] as const) {
    test(`it ${how} every attribute of the parts: the page stays responsive and the script wins`, async ({ page }) => {
      await load(page, '/blank');
      expect(await writesAfter(page, { html: MARKUP })).toBe(0);
      await page.evaluate((how) => {
        const names = ['aria-expanded', 'aria-controls', 'aria-haspopup', 'aria-labelledby', 'role', 'tabindex', 'id'];
        const undo = (el: Element) => {
          if (el.localName === 'void-popover' || el.localName === 'void-collapsible') return;
          for (const name of names) {
            if (how === 'removes') el.removeAttribute(name);
            else if (el.hasAttribute(name) && name !== 'id' && el.getAttribute(name) !== 'mine') el.setAttribute(name, 'mine');
          }
        };
        const root = document.getElementById('root')!;
        new MutationObserver((records) => records.forEach((r) => undo(r.target as Element))).observe(root, { attributes: true, attributeFilter: names, subtree: true });
        root.querySelectorAll('#outer *, #inner *').forEach(undo);
      }, how);
      expect(await writesAfter(page, {})).toBe(0);
      const heading = page.locator('void-collapsible-trigger');
      const expected = how === 'removes' ? null : 'mine';
      expect(await heading.getAttribute('aria-expanded')).toBe(expected);
      expect(await heading.getAttribute('role')).toBe(expected);
      // Both components still work with the pointer.
      await heading.click();
      await expect(page.locator('#inner')).toHaveAttribute('open', '');
      await page.getByText('Open', { exact: true }).click();
      await expect(page.locator('void-popover-content')).toBeVisible();
      expect(await writesAfter(page, {})).toBe(0);
    });
  }

  test('an attribute removed once is put back', async ({ page }) => {
    await load(page, '/blank');
    await writesAfter(page, { html: MARKUP });
    const trigger = page.locator('#t');
    const controls = await trigger.getAttribute('aria-controls');
    await trigger.evaluate((el) => ['aria-expanded', 'aria-controls'].forEach((n) => el.removeAttribute(n)));
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toHaveAttribute('aria-controls', controls!);
  });
});
