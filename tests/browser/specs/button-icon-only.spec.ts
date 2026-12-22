// SPDX-License-Identifier: MIT
//
// A labelled button with one icon and no text is square. The same button with bare text beside the icon is an
// ordinary button: CSS cannot see the text node (:only-child counts elements), so the button says which it is.
import { test, expect, load, type Page } from '../helpers/test';

const ICON = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 8h12" stroke="currentColor"/></svg>';

test.beforeEach(async ({ page }) => {
  await load(page, '/blank');
});

async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate(async (h) => {
    const d = document.createElement('div');
    d.innerHTML = h;
    document.body.append(d);
    await (window as any).__settle(d);
  }, html);
}

const box = (page: Page, id: string) =>
  page.locator(`#${id}`).evaluate((el) => {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return { start: s.paddingInlineStart, end: s.paddingInlineEnd, width: r.width, height: r.height };
  });

async function expectSquare(page: Page, id: string): Promise<void> {
  await expect.poll(async () => (await box(page, id)).start).toBe('0px');
  const b = await box(page, id);
  expect(b.end).toBe('0px');
  expect(b.width).toBeCloseTo(b.height, 0);
}

async function expectPadded(page: Page, id: string, like: string): Promise<void> {
  const normal = await box(page, like);
  expect(parseFloat(normal.start)).toBeGreaterThan(0);
  await expect.poll(async () => (await box(page, id)).start).toBe(normal.start);
  expect((await box(page, id)).end).toBe(normal.end);
}

for (const size of ['sm', 'md', 'lg']) {
  test(`${size}: an icon with bare text keeps the padding of a text button, an icon alone is square`, async ({ page }) => {
    await mount(
      page,
      `<void-button id="text" size="${size}">Reply</void-button>
       <void-button id="after" size="${size}" variant="ghost" aria-label="Reply">${ICON}Reply</void-button>
       <void-button id="before" size="${size}" aria-label="Reply">Reply ${ICON}</void-button>
       <void-button id="font" size="${size}" aria-label="Reply"><i></i>Reply</void-button>
       <void-button id="icon" size="${size}" aria-label="Reply">
         ${ICON}
       </void-button>
       <void-button id="font-icon" size="${size}" variant="ghost" aria-label="Reply"><i></i></void-button>`,
    );
    for (const id of ['after', 'before', 'font']) await expectPadded(page, id, 'text');
    for (const id of ['icon', 'font-icon']) await expectSquare(page, id);
  });
}

test('follows text that arrives, is emptied in place, or leaves', async ({ page }) => {
  await mount(page, `<void-button id="text">Reply</void-button><void-button id="b" aria-label="Reply">${ICON}</void-button>`);
  await expectSquare(page, 'b');
  const b = page.locator('#b');
  await b.evaluate((el) => el.append('Reply'));
  await expectPadded(page, 'b', 'text');
  await b.evaluate((el) => ((el.lastChild as Text).data = ''));
  await expectSquare(page, 'b');
  await b.evaluate((el) => ((el.lastChild as Text).data = 'Reply'));
  await expectPadded(page, 'b', 'text');
  await b.evaluate((el) => el.lastChild!.remove());
  await expectSquare(page, 'b');
});
