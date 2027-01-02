// SPDX-License-Identifier: MIT
//
// A long list with an icon button in each row, in WebKit: it checks the whole document again when an element writes an
// attribute that a `:has()` of the theme names, so a page that does this for each row stands still for seconds. The time
// with the theme is held against the time of the same page without it, measured in turn, and not to a number of
// milliseconds, so that a slow machine is slow in both.
import { test, expect, load } from '../helpers/test';

const ROWS = 600;
/** With the theme it takes this many times as long at most. Measured: 1.4 to 1.6, and 9 to 17 with `icon-only` in a `:has()`. */
const TIMES = 4;

test.skip(({ browserName }) => browserName !== 'webkit', 'only WebKit checks the whole document');

for (const place of ['in the row', 'in a menu in the row']) {
  test(`filtering ${ROWS} rows with an icon button ${place}`, async ({ page }) => {
    await load(page, '/perf');
    const { themed, plain } = await page.evaluate(
      async ([rows, menu]) => {
        const icon = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 8h12"/></svg>';
        const button = `<void-button variant="ghost" aria-label="More">${icon}</void-button>`;
        const end = menu
          ? `<void-dropdown-menu><void-dropdown-menu-trigger>${button}</void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item>Copy</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>`
          : button;
        const root = document.getElementById('root')!;
        const drawn = async () => {
          await (window as any).__settle(root);
          document.body.getBoundingClientRect();
        };
        /** Takes the rows without the text out, and writes the buttons of those that stay again, as a list that reuses its rows does. */
        const filter = async (theme: boolean) => {
          for (const sheet of document.styleSheets) sheet.disabled = !theme;
          root.innerHTML = `<void-list>${Array.from({ length: rows as number }, (_, i) => `<void-list-item><span>Station ${i}</span>${end}</void-list-item>`).join('')}</void-list>`;
          await drawn();
          const start = performance.now();
          for (const row of root.querySelectorAll('void-list-item')) if (row.querySelector('span')!.textContent!.endsWith('7')) row.remove();
          for (const b of root.querySelectorAll('void-button')) b.replaceChildren();
          await drawn();
          for (const b of root.querySelectorAll('void-button')) b.innerHTML = icon;
          await drawn();
          return performance.now() - start;
        };
        const themed: number[] = [];
        const plain: number[] = [];
        for (let round = 0; round < 3; round++) {
          plain.push(await filter(false));
          themed.push(await filter(true));
        }
        return { themed: Math.min(...themed), plain: Math.min(...plain) };
      },
      [ROWS, place !== 'in the row'] as const,
    );
    const line = `${themed.toFixed(0)} ms with the theme, ${plain.toFixed(0)} ms without`;
    test.info().annotations.push({ type: 'speed', description: line });
    console.log(`[speed] icon button ${place}: ${line}`);
    expect(themed / plain, line).toBeLessThan(TIMES);
  });
}
