// SPDX-License-Identifier: MIT
//
// The width of a toast: inside the padding of its container at every placement, no wider than a short message needs on
// a phone, and 20rem to 28rem on a wide screen.
import { test, expect, load, settle, type Page } from '../helpers/test';

const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const;
const CENTRES = ['top-center', 'bottom-center'] as const;
const FLOATING = [...CORNERS, ...CENTRES];
const KINDS = ['short', 'short-close', 'long', 'long-close', 'word', 'actions'] as const;
type Placement = (typeof FLOATING)[number] | 'inline';
type Kind = (typeof KINDS)[number];
type Measured = { left: number; right: number; width: number; roomLeft: number; roomRight: number; spill: number };

async function measure(page: Page, placement: Placement, kind: Kind): Promise<Measured> {
  await page.evaluate(([p, k]) => (window as any).showToast(p, k), [placement, kind] as const);
  await settle(page);
  return page.evaluate((inline) => {
    const box = document.getElementById('box')!;
    const toast = box.querySelector('void-toast')!;
    const t = toast.getBoundingClientRect();
    const padding = parseFloat(getComputedStyle(box).paddingLeft);
    // The room is the screen's for a floating container, and its own for the strip in the page.
    const outer = inline ? box.getBoundingClientRect() : { left: 0, right: document.documentElement.clientWidth };
    return {
      left: t.left, right: t.right, width: t.width,
      roomLeft: outer.left + padding, roomRight: outer.right - padding,
      spill: toast.scrollWidth - toast.clientWidth,
    };
  }, placement === 'inline');
}

/** At the side its placement names, or in the middle. */
function expectPlaced(m: Measured, placement: Placement, name: string) {
  if (placement.endsWith('left')) expect(m.left, name).toBeCloseTo(m.roomLeft, 0);
  if (placement.endsWith('right')) expect(m.right, name).toBeCloseTo(m.roomRight, 0);
  if (placement.endsWith('center')) expect(Math.abs(m.left - m.roomLeft - (m.roomRight - m.right)), name).toBeLessThanOrEqual(1.5);
}

for (const dir of ['ltr', 'rtl'] as const) {
  for (const [width, text] of [[320, 100], [320, 200], [390, 100], [390, 200], [1440, 100]] as const) {
    test(`a toast stays between the paddings at ${width}px, ${text}% text, ${dir}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await load(page, '/toast-width');
      await page.evaluate(([d, t]) => {
        document.documentElement.dir = d;
        document.documentElement.style.fontSize = `${t}%`;
      }, [dir, text] as const);
      for (const placement of [...FLOATING, 'inline'] as const) {
        for (const kind of KINDS) {
          const name = `${placement}, ${kind}`;
          const m = await measure(page, placement, kind);
          expect(m.left, name).toBeGreaterThanOrEqual(m.roomLeft - 0.5);
          expect(m.right, name).toBeLessThanOrEqual(m.roomRight + 0.5);
          expect(m.spill, `${name}: nothing runs out of the toast`).toBeLessThanOrEqual(0);
          expectPlaced(m, placement, name);
        }
      }
    });
  }
}

for (const width of [320, 390]) {
  test(`on a phone of ${width}px a short message takes 12rem and a long one all the room`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await load(page, '/toast-width');
    for (const placement of FLOATING) {
      expect((await measure(page, placement, 'short')).width, `${placement}, short`).toBeCloseTo(192, 0);
      expect((await measure(page, placement, 'short-close')).width, `${placement}, short-close`).toBeCloseTo(192, 0);
      expect((await measure(page, placement, 'long')).width, `${placement}, long`).toBeCloseTo(width - 32, 0);
    }
  });
}

test('on a wide screen a toast is 20rem to 28rem wide', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await load(page, '/toast-width');
  for (const placement of FLOATING) {
    expect((await measure(page, placement, 'short')).width, `${placement}, short`).toBeCloseTo(320, 0);
    expect((await measure(page, placement, 'long')).width, `${placement}, long`).toBeCloseTo(448, 0);
  }
});

test('the inline strip keeps the minimum of 20rem where it has the room, and a toast gives way where it has not', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await load(page, '/toast-width');
  const strip = (width: string) => page.evaluate((w) => { document.getElementById('box')!.style.width = w; }, width);
  await strip('358px');
  expect((await measure(page, 'inline', 'short')).width).toBeCloseTo(326, 0);
  await strip('200px');
  expect((await measure(page, 'inline', 'short')).width).toBeCloseTo(168, 0);
});
