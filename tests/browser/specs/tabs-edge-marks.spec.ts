// SPDX-License-Identifier: MIT
//
// The marks from which the theme fades a row of tabs in a browser without scroll-driven animations:
// data-overflow-start and data-overflow-end on void-tabs-list. They follow scrolling, the width of the
// row, its tabs and their labels, in both directions, and are never written where the browser can do it
// by itself. That the fade is painted: conformance/specs/atoms-and-visual-design.spec.ts (88c6cb0c).
import { test, expect, load, settle, type Page } from '../helpers/test';

const tab = (i: number) => `<void-tabs-trigger value="t${i}">Section ${i}</void-tabs-trigger>`;
const markup = (count: number, dir = 'ltr') =>
  `<div id="box" dir="${dir}" style="width: 480px"><void-tabs value="t0"><void-tabs-list id="row">${Array.from({ length: count }, (_, i) => tab(i)).join('')}</void-tabs-list></void-tabs></div>`;

const withoutTimelines = (page: Page) =>
  page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS) as (...args: string[]) => boolean;
    CSS.supports = (...args: string[]) => !args[0].includes('animation-timeline') && supports(...args);
  });

const show = async (page: Page, html: string) => {
  await load(page, '/blank');
  await page.evaluate((html) => document.body.insertAdjacentHTML('beforeend', html), html);
  await settle(page);
};

const expectMarks = (page: Page, start: boolean, end: boolean, when: string) =>
  expect
    .poll(() => page.locator('#row').evaluate((el) => [el.hasAttribute('data-overflow-start'), el.hasAttribute('data-overflow-end')]), when)
    .toEqual([start, end]);

for (const dir of ['ltr', 'rtl']) {
  test(`${dir}: the marks follow the scroll position`, async ({ page }) => {
    await withoutTimelines(page);
    await show(page, markup(16, dir));
    const to = (f: number) =>
      page.locator('#row').evaluate((el, x) => el.scrollTo({ left: (el.scrollWidth - el.clientWidth) * x, behavior: 'instant' }), dir === 'rtl' ? -f : f);
    await expectMarks(page, false, true, 'at the start');
    await to(0.5);
    await expectMarks(page, true, true, 'in the middle');
    await to(1);
    await expectMarks(page, true, false, 'at the end');
    await to(0);
    await expectMarks(page, false, true, 'back at the start');
  });
}

test('the marks follow the width of the row, its tabs and their labels', async ({ page }) => {
  await withoutTimelines(page);
  await show(page, markup(3));
  await expectMarks(page, false, false, 'three tabs fit');
  const width = (px: number) => page.locator('#box').evaluate((el, px) => (el.style.width = `${px}px`), px);
  await width(150);
  await expectMarks(page, false, true, 'a narrower row');
  await width(480);
  await expectMarks(page, false, false, 'the first width again');
  await page.locator('#row').evaluate((el, html) => el.insertAdjacentHTML('beforeend', html), Array.from({ length: 9 }, (_, i) => tab(i + 3)).join(''));
  await expectMarks(page, false, true, 'nine more tabs');
  await page.locator('#row').evaluate((el) => [...el.children].slice(3).forEach((t) => t.remove()));
  await expectMarks(page, false, false, 'three tabs again');
  await page.locator('#row > :first-child').evaluate((el) => (el.textContent = 'A label that is a great deal longer than the one before it, and wider than the row'));
  await expectMarks(page, false, true, 'a longer label');
});

test('the marks come back after the tabs are taken out and put in again', async ({ page }) => {
  await withoutTimelines(page);
  await show(page, markup(16));
  await expectMarks(page, false, true, 'at first');
  // Wait for the first layout report of the row put back: in it the component scrolls to the selected tab, which
  // undoes a scroll made earlier. settle() is not enough, as it goes on after 250 ms when no frame has come.
  // Observers are served in the order they were made, so this one comes after the component's.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const [box, tabs, row] = [document.getElementById('box')!, document.querySelector('void-tabs')!, document.getElementById('row')!];
        tabs.remove();
        box.append(tabs);
        new ResizeObserver((_, observer) => {
          observer.disconnect();
          resolve();
        }).observe(row);
      }),
  );
  await page.locator('#row').evaluate((el) => el.scrollTo({ left: el.scrollWidth, behavior: 'instant' }));
  await expectMarks(page, true, false, 'scrolled after the move');
});

test('with scroll-driven animations nothing is written', async ({ page }) => {
  await load(page, '/blank');
  test.skip(!(await page.evaluate(() => CSS.supports('animation-timeline: scroll()'))), 'this browser has none');
  await show(page, markup(16));
  await page.locator('#row').evaluate((el) => el.scrollTo({ left: 200, behavior: 'instant' }));
  await settle(page);
  await expectMarks(page, false, false, 'scrolled');
});
