// SPDX-License-Identifier: MIT
//
// The buttons of a dialog. In a window as narrow as a phone they are full width and below each other in the
// order written, and a button that shows only an icon or a symbol stays small beside the next one; in a wide one they
// are a row, in a small dialog too; orientation="vertical" stacks them at any width. Tab follows the order everywhere.
import { test, expect, load, settle } from '../helpers/test';
import { openModal, measure, expectStack, expectSmallFirst, tabOrder, testScrollingBar } from '../helpers/actions-bar';
import { coarse } from '../helpers/pointers';

for (const width of [390, 320]) {
  test.describe(`NarrowDialogStacksItsButtons at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });
    test.beforeEach(async ({ page }) => load(page, '/dialog-actions'));

    for (const [id, order] of Object.entries({
      confirm: ['Cancel', 'Discard'],
      small: ['Cancel', 'Discard'],
      three: ['Cancel', 'Save draft', 'Publish'],
      first: ['Publish', 'Save draft', 'Cancel'],
      middle: ['Cancel', 'Publish', 'Preview'],
      one: ['OK'],
      form: ['Cancel', 'Save draft', 'Save'],
      wrapped: ['More', 'Preview', 'Archive', 'Publish'],
      long: ['Keep the station and go back to the schedule without saving it', 'Bodenstationskonfigurationsverwaltungsdialog'],
    })) {
      test(`${id}: full width, in the order written, and Tab follows`, async ({ page }) => {
        await openModal(page, id);
        expectStack(await measure(page, id), order);
        expect(await tabOrder(page, id, order.length)).toEqual(order);
      });
    }

    test('a checkbox written first stays above the buttons', async ({ page }) => {
      await openModal(page, 'checkbox');
      const m = await measure(page, 'checkbox');
      expectStack(m, ['Cancel', 'Remove']);
      const box = (await page.locator('#checkbox void-checkbox').boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(m.buttons[0].top);
    });

    test('a button of a form in a popover panel keeps its own width', async ({ page }) => {
      await openModal(page, 'panel');
      await page.locator('#panel void-popover-trigger void-button').click();
      const ok = page.locator('#panel-ok');
      await expect(ok).toBeVisible();
      const [button, form] = await ok.evaluate((el) => [el, el.parentElement!].map((e) => e.getBoundingClientRect().width));
      expect(button).toBeLessThan(form - 20);
    });

    test('the nodes stay where they were written', async ({ page }) => {
      await openModal(page, 'three');
      expect(await page.locator('#three void-dialog-actions > void-button').allTextContents()).toEqual(['Cancel', 'Save draft', 'Publish']);
    });
  });
}

test.describe('many buttons on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('the bar takes at most 40% of the window and scrolls to its last button', async ({ page }) => {
    await load(page, '/dialog-actions');
    await openModal(page, 'many');
    const m = await measure(page, 'many');
    expect(m.height).toBeLessThanOrEqual(844 * 0.4 + 1);
    expect(m.overflowY).toBe(true);
    expect(m.buttons[0].text).toBe('One');
    const last = page.locator('#many void-button', { hasText: 'Ten' });
    await last.focus();
    await expect(last).toBeInViewport({ ratio: 1 });
  });
});

test.describe('a stack that scrolls in a dialog', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  testScrollingBar('/dialog-actions', 'long');
});

test.describe('WideDialogKeepsItsRow', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.beforeEach(async ({ page }) => load(page, '/dialog-actions'));

  for (const [id, order] of Object.entries({ confirm: ['Cancel', 'Discard'], small: ['Cancel', 'Discard'], three: ['Cancel', 'Save draft', 'Publish'], form: ['Cancel', 'Save draft', 'Save'] })) {
    test(`${id}: one row at the end, in the order written`, async ({ page }) => {
      await openModal(page, id);
      const m = await measure(page, id);
      expect(m.buttons.map((b) => b.text)).toEqual(order);
      expect(new Set(m.buttons.map((b) => b.top)).size).toBe(1);
      expect(m.buttons.at(-1)!.right).toBeCloseTo(m.right, 0);
      expect(m.buttons[0].left).toBeGreaterThan(m.left + 50);
      expect(m.overflowY).toBe(false);
    });
  }
});

for (const width of [390, 1440]) {
  for (const dir of ['ltr', 'rtl']) {
    test.describe(`VerticalDialogActions at ${width}px, ${dir}`, () => {
      test.use({ viewport: { width, height: 844 } });
      test('full width, in the order written, and Tab follows', async ({ page }) => {
        await load(page, '/dialog-actions');
        await page.evaluate((dir) => (document.documentElement.dir = dir), dir);
        await openModal(page, 'vertical');
        expectStack(await measure(page, 'vertical'), ['Back', 'Continue']);
        expect(await tabOrder(page, 'vertical', 2)).toEqual(['Back', 'Continue']);
      });
    });
  }
}

for (const [width, dir] of [[390, 'ltr'], [320, 'ltr'], [390, 'rtl'], [320, 'rtl']] as const) {
  test.describe(`SmallButtonInTheStack at ${width}px, ${dir}`, () => {
    test.use({ viewport: { width, height: 844 } });
    test.beforeEach(async ({ page }) => {
      await load(page, '/dialog-actions');
      await page.evaluate((dir) => (document.documentElement.dir = dir), dir);
    });

    for (const [id, small, rest] of [
      ['more', ['⋯'], ['Cancel', 'Install']],
      ['more-vertical', ['⋯'], ['Cancel', 'Install']],
      ['more-plain', ['⋯'], ['Cancel', 'Install']],
      ['more-icon', [''], ['Cancel', 'Install']],
      ['more-spacer', ['⋯'], ['Cancel', 'Install']],
      ['more-two', ['?', '⋯'], ['Cancel', 'Install']],
      ['more-form', ['⋯'], ['Cancel', 'Install']],
      ['more-long', ['⋯'], ['Bodenstationskonfigurationsverwaltungsdialog schließen', 'Install']],
    ] as [string, string[], string[]][]) {
      test(`${id}: beside the button after it, and Tab follows`, async ({ page }) => {
        await openModal(page, id);
        expectSmallFirst(await measure(page, id), small, rest, dir === 'rtl');
        expect(await tabOrder(page, id, small.length + rest.length)).toEqual([...small, ...rest]);
      });
    }

    for (const id of ['more', 'more-form']) {
      test(`${id}: a button whose content changes while the dialog is open`, async ({ page }) => {
        await openModal(page, id);
        const write = async (text: string) => {
          await page.locator(`#${id} void-button`).first().evaluate((b, text) => (b.textContent = text), text);
          await settle(page);
        };
        await write('More');
        expectStack(await measure(page, id), ['More', 'Cancel', 'Install']);
        await write('⋯');
        expectSmallFirst(await measure(page, id), ['⋯'], ['Cancel', 'Install'], dir === 'rtl');
      });
    }

    test('written last: small, at the start of a line of its own', async ({ page }) => {
      await openModal(page, 'more-last');
      const m = await measure(page, 'more-last');
      expect(m.buttons.map((b) => b.text)).toEqual(['Cancel', 'Install', '⋯']);
      const [, install, more] = m.buttons;
      expect(more.top).toBeGreaterThan(install.bottom);
      expect(more.right - more.left).toBeLessThan(60);
      if (dir === 'rtl') expect(more.right).toBeCloseTo(m.right, 0);
      else expect(more.left).toBeCloseTo(m.left, 0);
    });
  });
}

test.describe('the small button in a vertical stack on a wide window', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test('shares a line with the button after it', async ({ page }) => {
    await load(page, '/dialog-actions');
    await openModal(page, 'more-vertical');
    expectSmallFirst(await measure(page, 'more-vertical'), ['⋯'], ['Cancel', 'Install']);
  });
});

coarse.describe('the small button in the stack under a finger', () => {
  for (const width of [390, 320]) {
    coarse(`at ${width}px its touch area is 44px and overlaps no other`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await load(page, '/dialog-actions');
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
      for (const id of ['more', 'more-two', 'more-last']) {
        await openModal(page, id);
        // The area is the box or the centred ::after, whichever is larger.
        const areas = await page.locator(`#${id} void-dialog-actions void-button`).evaluateAll((els) =>
          els.map((el) => {
            const r = el.getBoundingClientRect();
            const after = getComputedStyle(el, '::after');
            const w = Math.max(r.width, parseFloat(after.width) || 0);
            const h = Math.max(r.height, parseFloat(after.height) || 0);
            const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
            return { left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2 };
          }),
        );
        for (const [i, a] of areas.entries()) {
          expect(a.right - a.left).toBeGreaterThanOrEqual(43.9);
          expect(a.bottom - a.top).toBeGreaterThanOrEqual(43.9);
          for (const b of areas.slice(i + 1)) {
            const apart = a.right <= b.left + 0.1 || b.right <= a.left + 0.1 || a.bottom <= b.top + 0.1 || b.bottom <= a.top + 0.1;
            expect(apart, `${id}: areas do not overlap`).toBe(true);
          }
        }
        await page.evaluate((id) => ((document.getElementById(id) as HTMLElement & { open: boolean }).open = false), id);
        await settle(page);
      }
    });
  }
});
