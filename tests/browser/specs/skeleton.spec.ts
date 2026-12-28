// SPDX-License-Identifier: MIT
//
// A skeleton holds the place of content that is still loading, so it is often on screen before the script
// is: every shape has the same box before and after the component is defined.
import { test, expect, settle, styledBeforeScript, type Page } from '../helpers/test';

const IDS = ['default', 'text', 'circular', 'rectangular', 'sized', 'after'];

/** Box and corner radius of every placeholder, and of the paragraph below them. */
const measure = (page: Page) =>
  page.evaluate(
    (ids) =>
      Object.fromEntries(
        ids.map((id) => {
          const el = document.getElementById(id)!;
          const { left, top, width, height } = el.getBoundingClientRect();
          return [id, { left, top, width, height, radius: getComputedStyle(el).borderTopLeftRadius }];
        }),
      ),
    IDS,
  );

test('every shape has the same box before and after the component is defined', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route('**/build/ui.js', async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto('/skeleton', { waitUntil: 'commit' });
  await styledBeforeScript(page);
  expect(await page.evaluate(() => !!customElements.get('void-skeleton'))).toBe(false);
  const before = await measure(page);

  release();
  await page.waitForFunction(() => !!customElements.get('void-skeleton') && !!customElements.get('void-button'), undefined, { polling: 50 });
  await settle(page);
  const after = await measure(page);

  // The shapes are really drawn as such: equal boxes alone would also pass if every one were a line of text.
  expect(after.default).toMatchObject({ width: 480, height: after.text.height });
  expect(after.circular).toMatchObject({ width: 40, height: 40 });
  expect(after.rectangular).toMatchObject({ width: 480, height: 96 });
  expect(after.sized).toMatchObject({ width: 120, height: 80 });

  expect(before).toEqual(after);
});
