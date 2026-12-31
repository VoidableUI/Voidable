// SPDX-License-Identifier: MIT
//
// Row actions of a stacked void-table start with their box on the edge of the row's text, at any size, in
// both directions. A ghost button with a word has the box of an outline one there, as everywhere else
// (word-button-border.spec.ts), stacked or not; an icon-only one draws nothing at rest (ghost-button.spec.ts).
import { test, expect, load, settle, type Page } from '../helpers/test';

const ACTIONS: Record<string, string> = {
  'ghost, small': '<void-button data-first variant="ghost" size="sm">View</void-button><void-button variant="ghost" size="sm">Move</void-button>',
  'ghost, the only one': '<void-button data-first variant="ghost" size="sm">View</void-button>',
  'ghost, default size': '<void-button data-first variant="ghost">View</void-button>',
  'ghost, large': '<void-button data-first variant="ghost" size="lg">View</void-button>',
  'ghost in void-actions': '<void-actions><void-button data-first variant="ghost" size="sm">View</void-button><void-button size="sm">Move</void-button></void-actions>',
  'ghost menu trigger': '<void-dropdown-menu><void-dropdown-menu-trigger><void-button data-first variant="ghost" size="sm">More</void-button></void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item>Move</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>',
  'ghost, icon only': '<void-button data-first variant="ghost" size="sm" aria-label="View"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 8h12"/></svg></void-button>',
  outline: '<void-button data-first size="sm">View</void-button><void-button variant="ghost" size="sm">Move</void-button>',
  filled: '<void-button data-first variant="filled" size="sm">View</void-button>',
};

async function open(page: Page, width: number, dir: string, skin: string | null, attrs: string): Promise<void> {
  await page.setViewportSize({ width, height: 844 });
  await load(page, '/alignment');
  await page.evaluate(
    ({ dir, skin, attrs, actions }) => {
      document.documentElement.dir = dir;
      if (skin) document.documentElement.setAttribute('data-void-skin', skin);
      const rows = Object.entries(actions).map(([name, html]) => `<tr data-case="${name}"><td><span data-text>Svalbard 1</span></td><td>Arctic</td><td>${html}</td></tr>`);
      document.body.innerHTML = `<main style="padding: 24px"><void-table stack ${attrs} aria-label="Stations"><table>
        <thead><tr><th data-stack="title">Station</th><th>Region</th><th data-stack="actions">Actions</th></tr></thead>
        <tbody>${rows.join('')}</tbody></table></void-table></main>`;
    },
    { dir, skin, attrs, actions: ACTIONS },
  );
  await settle(page);
}

/** Per row: how far the first action starts from the start of the row's text. Negative: it hangs into the gutter. */
const offsets = (page: Page) =>
  page.evaluate(() => {
    const rtl = document.documentElement.dir === 'rtl';
    const out: Record<string, number> = {};
    for (const row of document.querySelectorAll<HTMLElement>('tr[data-case]')) {
      const text = row.querySelector('[data-text]')!.getBoundingClientRect();
      const button = row.querySelector<HTMLElement>('[data-first]')!;
      const rect = button.getBoundingClientRect();
      out[row.dataset.case!] = rtl ? text.right - rect.right : rect.left - text.left;
    }
    return out;
  });

for (const dir of ['ltr', 'rtl']) {
  for (const skin of [null, 'loft', 'slab']) {
    for (const attrs of ['', 'hoverable']) {
      test(`the first action of a stacked row is on the edge of its text (${dir}, skin: ${skin ?? 'none'}${attrs && `, ${attrs}`})`, async ({ page }) => {
        await open(page, 390, dir, skin, attrs);
        const found = await offsets(page);
        expect(Object.keys(found)).toEqual(Object.keys(ACTIONS));
        for (const [name, offset] of Object.entries(found)) expect.soft(Math.abs(offset), `${name}: ${offset}px from the text`).toBeLessThanOrEqual(0.5);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'nothing scrolls sideways').toBeLessThanOrEqual(0);
      });
    }
  }
}

test('the first action of a table that is not stacked does not move', async ({ page }) => {
  await open(page, 1100, 'ltr', null, '');
  const margins = await page.evaluate(() => [...document.querySelectorAll('[data-first]')].map((b) => getComputedStyle(b).marginInlineStart));
  expect(margins).toEqual(Object.keys(ACTIONS).map(() => '0px'));
});

/** What a button draws at rest. */
const box = (page: Page, selector: string) =>
  page.locator(selector).evaluate((b) => {
    const s = getComputedStyle(b);
    return { fill: s.backgroundColor, edge: s.borderTopColor, shadow: s.boxShadow };
  });
/** The same, once its transitions are over. */
const rest = async (page: Page, selector: string) => {
  await page.locator(selector).evaluate((b) => Promise.all(b.getAnimations().map((a) => a.finished.catch(() => {}))));
  return box(page, selector);
};
const NOTHING = { fill: 'rgba(0, 0, 0, 0)', edge: 'rgba(0, 0, 0, 0)', shadow: 'none' };

for (const scheme of ['dark', 'light']) {
  for (const skin of [null, 'loft']) {
    test(`a ghost button with a word is drawn as an outline one in every part of a row, stacked or not (${scheme}, skin: ${skin ?? 'none'})`, async ({ page }) => {
      const cells = `<td>Deploy key</td><td><void-button id="value" variant="ghost" size="sm">Copy</void-button></td>
        <td><void-button id="outline" size="sm">Open</void-button><void-popover><void-popover-trigger><void-button id="trigger" variant="ghost" size="sm">More</void-button></void-popover-trigger>
        <void-popover-content><void-button id="overlay" variant="ghost" size="sm">Cancel</void-button></void-popover-content></void-popover><void-button id="ghost" variant="ghost" size="sm">Rotate</void-button><void-button id="icon" variant="ghost" size="sm" aria-label="Copy"><i></i></void-button></td>`;
      await page.setViewportSize({ width: 390, height: 844 });
      await load(page, '/blank');
      await page.evaluate(
        ({ scheme, skin, cells }) => {
          document.documentElement.setAttribute('data-theme', scheme);
          if (skin) document.documentElement.setAttribute('data-void-skin', skin);
          document.body.innerHTML = `<main style="padding: 24px"><void-table stack aria-label="Keys"><table>
            <thead><tr><th data-stack="title">Name</th><th>Value</th><th data-stack="actions">Actions</th></tr></thead><tbody><tr>${cells}</tr></tbody></table></void-table></main>`;
        },
        { scheme, skin, cells },
      );
      await settle(page);
      // The colours fade in from the look the page had before: what counts is where they come to rest.
      for (const id of ['#ghost', '#trigger', '#value']) {
        await expect.poll(async () => ({ [id]: await box(page, id) })).toEqual({ [id]: await rest(page, '#outline') });
      }
      expect((await rest(page, '#outline')).edge).not.toBe(NOTHING.edge);
      await expect.poll(() => box(page, '#icon'), 'an icon alone').toEqual(NOTHING);
      await page.locator('#trigger').click();
      await expect(page.locator('#overlay')).toBeVisible();
      await expect.poll(() => box(page, '#overlay'), 'in an overlay opened from the row').toEqual(await rest(page, '#outline'));

      await page.keyboard.press('Escape');
      await page.setViewportSize({ width: 1100, height: 844 });
      await page.mouse.move(0, 0);
      await settle(page);
      for (const id of ['#ghost', '#trigger', '#value']) await expect.poll(() => box(page, id), `${id} in a table that is not stacked`).toEqual(await rest(page, '#outline'));
      await expect.poll(() => box(page, '#icon'), 'an icon alone in a table that is not stacked').toEqual(NOTHING);
    });
  }
}
