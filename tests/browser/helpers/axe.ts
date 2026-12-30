// SPDX-License-Identifier: MIT
//
// Puts axe-core on the page as `window.axe`, for the specs that run it.
import type { Page } from '@playwright/test';

/**
 * Loads axe-core into the page.
 *
 * Firefox 159 needs help first. Its content process crashes when the page reads `ariaLabelledByElements` (or another
 * ARIA property that holds elements) after a script in another world has: `getByRole` with a `name` does that from
 * Playwright's world, and axe 4.14 from the page's. So in Firefox these properties give nothing while their attribute
 * has a value, and axe reads the attribute, which says the same. Every rule still runs. Names set through the
 * property alone (void-dialog, void-drawer) leave the attribute empty, and are read as before.
 *
 * https://github.com/dequelabs/axe-core/issues/5549; the fix proposed there reads the attribute first too. Delete this
 * part once axe or Firefox has a fix and specs/axe-helper.spec.ts passes without it.
 */
export async function addAxe(page: Page): Promise<void> {
  if (page.context().browser()?.browserType().name() === 'firefox') {
    await page.evaluate(() => {
      for (const [prop, { get, set }] of Object.entries(Object.getOwnPropertyDescriptors(Element.prototype))) {
        if (!get || !/^aria\w+Elements?$/.test(prop)) continue;
        const attr = `aria-${prop.slice(4).replace(/Elements?$/, '').toLowerCase()}`;
        Object.defineProperty(Element.prototype, prop, {
          configurable: true,
          enumerable: true,
          get(this: Element) { return this.getAttribute(attr) ? null : get.call(this); },
          set,
        });
      }
    });
  }
  await page.addScriptTag({ url: '/build/axe.js' });
}
