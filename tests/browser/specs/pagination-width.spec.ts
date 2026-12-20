// SPDX-License-Identifier: MIT
//
// A page button grows with its number: page 99999 fits inside its button and
// never runs into the ellipsis or the next button, while one- and two-digit
// pages stay square (the control height) at every size step.
import { test, expect, load, settle } from '../helpers/test';

for (const width of [1440, 390]) {
  test.describe(`pagination at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('long page numbers fit their buttons and do not overlap', async ({ page }) => {
      await load(page, '/blank');
      await page.evaluate(() => {
        document.getElementById('root')!.innerHTML = ['sm', 'md', 'lg']
          .flatMap((size) => [
            `<void-pagination data-case="${size}-end" size="${size}" total="99999" value="99999"></void-pagination>`,
            `<void-pagination data-case="${size}-mid" size="${size}" total="99999" value="49383"></void-pagination>`,
            `<void-pagination data-case="${size}-links" size="${size}" total="99999" value="12345" href-template="#p{page}"></void-pagination>`,
            `<void-pagination data-case="${size}-range" size="${size}" total-items="2499951" page-size="25" value="49383"></void-pagination>`,
          ])
          .join('');
      });
      await settle(page);

      const problems = await page.evaluate(() => {
        const out: string[] = [];
        for (const pg of document.querySelectorAll<HTMLElement>('void-pagination')) {
          const name = pg.dataset.case;
          const items = [...pg.querySelectorAll<HTMLElement>('.void-pagination-btn, .void-pagination-ellipsis')];
          for (const el of items) {
            if (el.scrollWidth > el.clientWidth) out.push(`${name}: "${el.textContent!.trim()}" scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}`);
            const range = document.createRange();
            range.selectNodeContents(el);
            const text = range.getBoundingClientRect();
            const box = el.getBoundingClientRect();
            if (text.width && (text.left < box.left - 0.5 || text.right > box.right + 0.5)) out.push(`${name}: "${el.textContent!.trim()}" text spills out of its box`);
          }
          for (let i = 1; i < items.length; i++) {
            const a = items[i - 1].getBoundingClientRect();
            const b = items[i].getBoundingClientRect();
            if (Math.abs(a.top - b.top) < 1 && b.left < a.right - 0.5) out.push(`${name}: item ${i} overlaps item ${i - 1}`);
          }
          if (pg.scrollWidth > pg.clientWidth + 0.5) out.push(`${name}: row ${pg.scrollWidth}px is wider than its ${pg.clientWidth}px container`);
        }
        return out;
      });
      expect(problems).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });

    test('a pager of a few hundred pages stays on one line', async ({ page }) => {
      await load(page, '/blank');
      await page.evaluate(() => {
        // The second has larger numbers: digits are wider in some typefaces, and the page's face depends on the machine.
        document.getElementById('root')!.innerHTML =
          '<void-pagination total="250" value="125"></void-pagination>' +
          '<void-pagination total="250" value="125" style="--void-pagination-font-size: 16px"></void-pagination>';
      });
      await settle(page);
      for (const pager of await page.locator('void-pagination').all()) {
        const tops = await pager.locator('.void-pagination-btn').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
        expect(tops.length).toBeGreaterThan(5);
        expect(new Set(tops).size, (await pager.getAttribute('style')) ?? 'default size').toBe(1);
      }
    });

    // Console is the tightest case: a monospace face at density 0.8.
    test('one- and two-digit page buttons stay square', async ({ page }) => {
      await load(page, '/blank');
      await page.addStyleTag({ url: '/build/console.css' });
      await page.evaluate(() => {
        document.getElementById('root')!.innerHTML = ['void', 'console']
          .map((theme) => `<div data-void-theme="${theme}">${['sm', 'md', 'lg']
            .map((size) => `<void-pagination data-case="${theme} ${size}" size="${size}" total="99" value="50"></void-pagination>`)
            .join('')}</div>`)
          .join('');
      });
      await settle(page);
      const sizes = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('void-pagination .void-pagination-btn')]
          .filter((el) => /^\d{1,2}$/.test(el.textContent!.trim()))
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { text: `${el.closest<HTMLElement>('void-pagination')!.dataset.case} ${el.textContent!.trim()}`, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 };
          }),
      );
      expect(sizes.length).toBeGreaterThan(0);
      for (const s of sizes) expect(s.w, `${s.text}: ${s.w}x${s.h}`).toBe(s.h);
    });
  });
}
