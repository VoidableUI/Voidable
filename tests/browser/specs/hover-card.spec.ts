// SPDX-License-Identifier: MIT
//
// <void-hover-card> whose content arrives after it opened: it grows, and must stay on the side it opened on, so that
// it does not jump away from the pointer. And the three ways to open it: the pointer, Tab and a tap.
import { test, expect, load, settle, type Page } from '../helpers/test';
import { coarse } from '../helpers/pointers';

interface Options { top: number; side?: string; align?: string; left?: number }

async function mount(page: Page, { top, side = 'bottom', align = 'start', left = 300 }: Options): Promise<void> {
  await page.evaluate(([t, s, a, l]) => {
    document.querySelector('main')!.innerHTML = `
      <div style="position: absolute; top: ${t}px; left: ${l}px">
        <void-hover-card side="${s}" align="${a}">
          <void-hover-card-trigger><button type="button" id="name">A name</button></void-hover-card-trigger>
          <void-hover-card-content><div id="inner" style="width: 200px; height: 40px">Loading</div></void-hover-card-content>
        </void-hover-card>
      </div>`;
  }, [top, side, align, left] as const);
  await settle(page);
}

const grow = async (page: Page, height: number) => {
  await page.evaluate((h) => { document.getElementById('inner')!.style.height = `${h}px`; }, height);
  await settle(page);
};

const boxes = (page: Page) => page.evaluate(() => {
  const r = (el: Element) => { const { top, bottom, left, right } = el.getBoundingClientRect(); return { top, bottom, left, right }; };
  return { name: r(document.getElementById('name')!), card: r(document.querySelector('void-hover-card-content')!), vh: document.documentElement.clientHeight };
});

const isOpen = (page: Page) => expect(page.locator('void-hover-card')).toHaveAttribute('open', '');

test.beforeEach(async ({ page }) => {
  await load(page, '/blank');
});

test.describe('a hover card that grows while it is open', () => {
  test('stays where it is when there is room', async ({ page }) => {
    await mount(page, { top: 100 });
    await page.locator('#name').hover();
    await isOpen(page);
    await settle(page);
    const before = await boxes(page);
    await grow(page, 300);
    const after = await boxes(page);
    expect(after.card.top).toBeCloseTo(before.card.top, 0);
    expect(after.card.left).toBeCloseTo(before.card.left, 0);
  });

  test('stays on its side when it no longer fits there, and in the window', async ({ page }) => {
    // Room for the small card under the name, but not for the large one; above the name there is room for both.
    await mount(page, { top: 640 });
    await page.locator('#name').hover();
    await isOpen(page);
    await settle(page);
    const before = await boxes(page);
    expect(before.card.top).toBeGreaterThanOrEqual(before.name.bottom);

    // The pointer goes to the card, as it does to read it.
    await page.mouse.move(before.card.left + 60, before.card.top + 20);
    await grow(page, 260);
    await expect.poll(async () => { const b = await boxes(page); return b.card.bottom <= b.vh; }).toBe(true);
    const after = await boxes(page);
    const pointer = { x: before.card.left + 60, y: before.card.top + 20 };
    expect(after.card.top, 'the card is still under the pointer').toBeLessThanOrEqual(pointer.y);
    expect(after.card.bottom, 'the card is still under the pointer').toBeGreaterThanOrEqual(pointer.y);
    expect(after.card.left).toBeCloseTo(before.card.left, 0);

    // It goes on growing and stays.
    await grow(page, 320);
    await expect.poll(async () => { const b = await boxes(page); return b.card.bottom <= b.vh && b.card.bottom > pointer.y && b.card.top < pointer.y; }).toBe(true);
    await isOpen(page);
  });

  test('that opened above its trigger grows upwards', async ({ page }) => {
    await mount(page, { top: 700 });
    await page.locator('#name').hover();
    await isOpen(page);
    await settle(page);
    const before = await boxes(page);
    expect(before.card.bottom).toBeLessThanOrEqual(before.name.top);
    await grow(page, 300);
    const after = await boxes(page);
    expect(after.card.bottom).toBeCloseTo(before.card.bottom, 0);
    expect(after.card.top).toBeLessThan(before.card.top - 200);
  });

  test('takes the better side again the next time it opens', async ({ page }) => {
    await mount(page, { top: 640 });
    await page.locator('#name').hover();
    await isOpen(page);
    await grow(page, 260);
    await page.mouse.move(5, 5);
    await expect(page.locator('void-hover-card')).not.toHaveAttribute('open', '');
    await page.locator('#name').hover();
    await isOpen(page);
    await expect.poll(async () => { const b = await boxes(page); return b.card.bottom <= b.name.top; }).toBe(true);
  });
});

test('a hover card opens with the pointer and with Tab', async ({ page }) => {
  await mount(page, { top: 100 });
  await page.locator('#name').hover();
  await isOpen(page);
  await page.mouse.move(5, 5);
  await expect(page.locator('void-hover-card')).not.toHaveAttribute('open', '');
  await page.keyboard.press('Tab');
  await expect(page.locator('#name')).toBeFocused();
  await isOpen(page);
  await expect(page.locator('void-hover-card-content')).toBeVisible();
});

coarse('a hover card opens with a tap, stays open, and closes with a tap elsewhere', async ({ page }) => {
  await load(page, '/blank');
  await mount(page, { top: 100 });
  await page.locator('#name').tap();
  await isOpen(page);
  await expect(page.locator('void-hover-card-content')).toBeVisible();
  // Longer than the delay after which it closes when the pointer has left.
  await page.waitForFunction((t0) => performance.now() - t0 > 700, await page.evaluate(() => performance.now()));
  await isOpen(page);
  await page.touchscreen.tap(800, 600);
  await expect(page.locator('void-hover-card')).not.toHaveAttribute('open', '');
});
