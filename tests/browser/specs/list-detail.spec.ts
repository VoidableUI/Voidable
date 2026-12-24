// SPDX-License-Identifier: MIT
//
// <void-list-detail>: two columns that become one, in real engines. Which column is drawn at which width and before
// the script has run, where focus and the scroll position go when one column replaces the other, and Back.
import { test, expect, load, settle, type Page } from '../helpers/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };

const list = (page: Page) => page.locator('#ld > void-list-detail-list');
const content = (page: Page) => page.locator('#ld > void-list-detail-content');
const back = (page: Page) => page.getByRole('button', { name: 'Back to orders' });
const focused = (page: Page) => page.evaluate(() => {
  const el = document.activeElement!;
  return el.closest('[id]')?.id ?? el.localName;
});
const setOpen = async (page: Page, open: boolean) => {
  await page.evaluate((o) => { (document.getElementById('ld') as HTMLElement & { open: boolean }).open = o; }, open);
  await settle(page);
};

test.describe('on a phone', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize(PHONE);
    await load(page, '/list-detail');
  });

  test('shows the list, then the detail with Back in its place, then the list again', async ({ page }) => {
    await expect(list(page)).toBeVisible();
    await expect(content(page)).toBeHidden();
    await page.locator('#o1').click();
    await expect(page.getByRole('heading', { name: 'Order 1' })).toBeVisible();
    await expect(list(page)).toBeHidden();
    await expect(back(page)).toBeVisible();
    const box = (await content(page).boundingBox())!;
    const host = (await page.locator('#ld').boundingBox())!;
    expect(box.width).toBeCloseTo(host.width, 0);
    await back(page).click();
    await expect(list(page)).toBeVisible();
    await expect(content(page)).toBeHidden();
    await expect(page.locator('#ld')).not.toHaveAttribute('open');
  });

  test('the label of a ghost Back button is on the edge of the detail', async ({ page }) => {
    await page.locator('#o1').click();
    const [label, heading] = await page.evaluate(() => ['#back', '#detail h2'].map((sel) => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector(sel)!);
      return range.getBoundingClientRect().left;
    }));
    expect(Math.abs(label! - heading!)).toBeLessThan(1);
  });

  test('the keyboard goes to Back and returns to the item, with a visible ring', async ({ page }) => {
    await page.locator('#o3').focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => focused(page)).toBe('back');
    expect(await page.evaluate(() => document.activeElement!.matches(':focus-visible'))).toBe(true);
    await page.keyboard.press('Enter');
    await expect.poll(() => focused(page)).toBe('o3');
    expect(await page.evaluate(() => document.activeElement!.matches(':focus-visible'))).toBe(true);
  });

  test('a press moves focus the same way, without a ring', async ({ page }) => {
    await page.locator('#o3').click();
    await expect.poll(() => focused(page)).toBe('back');
    expect(await page.evaluate(() => document.activeElement!.matches(':focus-visible'))).toBe(false);
    await back(page).click();
    await expect.poll(() => focused(page)).toBe('o3');
    expect(await page.evaluate(() => document.activeElement!.matches(':focus-visible'))).toBe(false);
  });

  test('[autofocus] in the detail comes before Back', async ({ page }) => {
    await page.evaluate(() => document.querySelector('#detail')!.insertAdjacentHTML('afterend', '<input id="reply" aria-label="Reply" autofocus>'));
    await page.locator('#o3').focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => focused(page)).toBe('reply');
  });

  test('returns to the current item when the one that was used is gone', async ({ page }) => {
    await page.locator('#o3').click();
    await page.evaluate(() => {
      document.getElementById('o3')!.remove();
      document.getElementById('o5')!.setAttribute('aria-current', 'page');
    });
    await back(page).click();
    await expect.poll(() => focused(page)).toBe('o5');
  });

  test('leaves focus alone when it is elsewhere, and before the user has done anything', async ({ page }) => {
    await setOpen(page, true);
    expect(await focused(page)).toBe('body');
    await setOpen(page, false);
    await page.locator('#outside').focus();
    await setOpen(page, true);
    expect(await focused(page)).toBe('outside');
    await setOpen(page, false);
    expect(await focused(page)).toBe('outside');
  });

  for (const by of ['property', 'attribute']) {
    test(`a long list comes back where it was, and the detail opens at its top (open set as ${by})`, async ({ page }) => {
      await page.evaluate((b) => { (window as any).openBy = b; }, by);
      await page.locator('#o45').scrollIntoViewIfNeeded();
      const before = await page.evaluate(() => window.scrollY);
      expect(before).toBeGreaterThan(300);
      await page.locator('#o45').click();
      await expect(back(page)).toBeInViewport();
      await back(page).click();
      await expect(list(page)).toBeVisible();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(before, 0);
      await expect(page.locator('#o45')).toBeInViewport();
    });
  }

  test('a list that scrolls by itself comes back where it was', async ({ page }) => {
    await page.evaluate(() => {
      (document.querySelector('#ld > void-list-detail-list') as HTMLElement).style.cssText = 'height: 300px; overflow: auto';
    });
    await page.locator('#o30').scrollIntoViewIfNeeded();
    const top = await list(page).evaluate((el) => el.scrollTop);
    expect(top).toBeGreaterThan(300);
    await page.locator('#o30').click();
    await expect(list(page)).toBeHidden();
    await back(page).click();
    await expect.poll(() => list(page).evaluate((el) => el.scrollTop)).toBeCloseTo(top, 0);
  });

  test('a server morph that repeats the first markup does not undo what the user did', async ({ page }) => {
    await page.locator('#o2').click();
    await expect(back(page)).toBeVisible();
    await page.evaluate(() => {
      const el = document.getElementById('ld') as HTMLElement & { voidBeforeMorph(incoming: Element): void };
      const incoming = document.createElement('void-list-detail');
      incoming.id = 'ld';
      el.voidBeforeMorph(incoming);
      if (!incoming.hasAttribute('open')) el.removeAttribute('open');
    });
    await settle(page);
    await expect(page.locator('#ld')).toHaveAttribute('open', '');
    await expect(back(page)).toBeVisible();
  });
});

test('on a wide screen both columns stay, Back is not drawn and focus stays on the item', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await load(page, '/list-detail');
  for (const open of [false, true]) {
    await setOpen(page, open);
    await expect(list(page)).toBeVisible();
    await expect(content(page)).toBeVisible();
    await expect(back(page)).toBeHidden();
  }
  const [l, c] = [(await list(page).boundingBox())!, (await content(page).boundingBox())!];
  expect(l.width).toBeCloseTo(320, 0);
  expect(c.x).toBeGreaterThan(l.x + l.width);
  expect(c.y).toBeCloseTo(l.y, 0);
  await page.locator('#o3').focus();
  await page.keyboard.press('Enter');
  await settle(page);
  expect(await focused(page)).toBe('o3');
});

test('the item chosen on a wide screen is what a narrowed window shows', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await load(page, '/list-detail');
  await page.locator('#o3').click();
  await page.setViewportSize(PHONE);
  await expect(page.getByRole('heading', { name: 'Order 3' })).toBeVisible();
  await expect(list(page)).toBeHidden();
  await back(page).click();
  await expect.poll(() => focused(page)).toBe('o3');
});

test('data-void-narrow="off" keeps two columns on a phone', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await load(page, '/list-detail');
  await page.evaluate(() => document.documentElement.setAttribute('data-void-narrow', 'off'));
  await expect(list(page)).toBeVisible();
  await expect(content(page)).toBeVisible();
  await expect(back(page)).toBeHidden();
});

test('the component stylesheet alone has the one-column layout, with no script', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto('about:blank');
  await page.setContent(`<void-list-detail open><void-list-detail-list>List</void-list-detail-list>
    <void-list-detail-content><void-list-detail-back><button>Back</button></void-list-detail-back>Detail</void-list-detail-content></void-list-detail>`);
  await page.addStyleTag({ path: require.resolve('@voidable/theme/components/list-detail.css') });
  await expect(page.locator('void-list-detail-list')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
  await page.evaluate(() => document.querySelector('void-list-detail')!.removeAttribute('open'));
  await expect(page.locator('void-list-detail-list')).toBeVisible();
  await expect(page.locator('void-list-detail-content')).toBeHidden();
});
