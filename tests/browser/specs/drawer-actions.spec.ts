// SPDX-License-Identifier: MIT
//
// The buttons of a drawer, which follow the rules of a dialog's (dialog-actions.spec.ts): full width and below each
// other in a window as narrow as a phone, on every side, a row in a wide one, and orientation="vertical" at any width.
import { test, expect, load, settle, type Page } from '../helpers/test';
import { openModal, measure, expectStack, expectSmallFirst, tabOrder, testScrollingBar } from '../helpers/actions-bar';

const LONG = ['Keep the station and go back to the schedule without saving it', 'Bodenstationskonfigurationsverwaltungsdialog'];
const THREE = ['Cancel', 'Save draft', 'Save'];

async function start(page: Page, dir = 'ltr', text = 100) {
  await load(page, '/drawer-actions');
  await page.evaluate(([dir, text]) => {
    document.documentElement.dir = dir as string;
    document.documentElement.style.fontSize = `${text}%`;
  }, [dir, text] as const);
}

/** The height of what shows of the drawer's body, and how far the surface itself can scroll. */
const room = (page: Page, id: string) =>
  page.locator(`#${id}`).evaluate((drawer) => {
    const surface = drawer.shadowRoot!.querySelector('dialog')!;
    return { body: drawer.querySelector('void-drawer-body')!.getBoundingClientRect().height, spill: surface.scrollHeight - surface.clientHeight };
  });

for (const width of [390, 320]) {
  for (const dir of ['ltr', 'rtl']) {
    test.describe(`NarrowDrawerStacksItsButtons at ${width}px, ${dir}`, () => {
      test.use({ viewport: { width, height: 844 } });
      test.beforeEach(async ({ page }) => start(page, dir));

      for (const [id, order] of Object.entries({
        left: THREE, right: THREE, start: THREE, end: THREE, top: THREE, bottom: THREE,
        small: ['Cancel', 'Save'],
        'sheet-small': THREE,
        one: ['OK'],
        long: LONG,
        form: THREE,
        'sheet-form': THREE,
      })) {
        test(`${id}: full width, in the order written, and Tab follows`, async ({ page }) => {
          await openModal(page, id);
          const m = await measure(page, id);
          expectStack(m, order);
          expect(m.overflowY, 'every button is in sight').toBe(false);
          expect((await room(page, id)).spill).toBeLessThanOrEqual(0);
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

      for (const [id, small] of [['more', '⋯'], ['more-icon', '']]) {
        test(`${id}: a small button is beside the button after it, and Tab follows`, async ({ page }) => {
          await openModal(page, id);
          expectSmallFirst(await measure(page, id), [small], ['Cancel', 'Install'], dir === 'rtl');
          expect(await tabOrder(page, id, 3)).toEqual([small, 'Cancel', 'Install']);
        });
      }
    });
  }

  test.describe(`NarrowDrawerStacksItsButtons at ${width}px, text at 200%`, () => {
    test.use({ viewport: { width, height: 844 } });
    for (const [id, order] of Object.entries({ right: THREE, bottom: THREE, form: THREE, long: LONG, vertical: ['Back', 'Continue'] })) {
      test(`${id}: full width, no label cut, and Tab reaches every button`, async ({ page }) => {
        await start(page, 'ltr', 200);
        await openModal(page, id);
        const m = await measure(page, id);
        expectStack(m, order);
        expect(m.height).toBeLessThanOrEqual(844 * 0.4 + 1);
        expect(await tabOrder(page, id, order.length)).toEqual(order);
        await expect(page.locator(`#${id} void-drawer-actions void-button`).last()).toBeInViewport({ ratio: 0.99 });
      });
    }
  });
}

for (const width of [390, 320]) {
  test.describe(`SmallSheetShowsItsMainButton at ${width}px, with the sizes of the touch interface`, () => {
    test.use({ viewport: { width, height: 844 } });
    for (const id of ['sheet-small', 'sheet-small-form']) {
      test(`${id}: the sheet grows until its three buttons are in sight, and a long body scrolls`, async ({ page }) => {
        await start(page);
        await page.evaluate(() => { document.documentElement.dataset.voidTouch = 'on'; });
        await openModal(page, id);
        const height = () => page.locator(`#${id}`).evaluate((d) => d.shadowRoot!.querySelector('dialog')!.getBoundingClientRect().height);
        const m = await measure(page, id);
        expectStack(m, THREE);
        expect(m.overflowY, 'every button is in sight').toBe(false);
        await expect(page.locator(`#${id} void-drawer-actions void-button`).last()).toBeInViewport({ ratio: 0.99 });
        const short = await height();
        expect(short).toBeGreaterThan(256);
        expect((await room(page, id)).body, 'room for a label and its field').toBeGreaterThanOrEqual(90);
        await page.locator(`#${id} void-drawer-body`).evaluate((body) => { body.append(Object.assign(document.createElement('p'), { textContent: 'A long text. '.repeat(200) })); });
        await settle(page);
        expect(Math.abs((await height()) - short), 'a long body does not make the sheet higher').toBeLessThanOrEqual(1);
        expect((await room(page, id)).spill).toBeLessThanOrEqual(0);
      });
    }
  });
}

test.describe('a small sheet in a wide window', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test('keeps its height', async ({ page }) => {
    await start(page);
    await openModal(page, 'sheet-small');
    expect(await page.locator('#sheet-small').evaluate((d) => d.shadowRoot!.querySelector('dialog')!.getBoundingClientRect().height)).toBe(256);
  });
});

for (const height of [844, 400]) {
  test.describe(`many buttons in a drawer, a window ${height}px high`, () => {
    test.use({ viewport: { width: 390, height } });
    for (const id of ['many', 'sheet-many', 'sheet-form-many']) {
      test(`${id}: the stack leaves room for the body and scrolls to its last button`, async ({ page }) => {
        await start(page);
        await openModal(page, id);
        const m = await measure(page, id);
        expect(m.height).toBeLessThanOrEqual(height * 0.4 + 1);
        expect(m.overflowY).toBe(true);
        const r = await room(page, id);
        expect(r.body).toBeGreaterThanOrEqual(39);
        expect(r.spill, 'the drawer itself does not scroll').toBeLessThanOrEqual(0);
        const last = page.locator(`#${id} void-button`, { hasText: 'Ten' });
        await last.focus();
        await expect(last).toBeInViewport({ ratio: 0.99 });
      });
    }
  });
}

test.describe('a stack that scrolls in a drawer', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  testScrollingBar('/drawer-actions', 'long');
});

test.describe('WideDrawerKeepsItsRow', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  for (const dir of ['ltr', 'rtl']) {
    for (const [id, order] of Object.entries({ left: THREE, right: THREE, start: THREE, end: THREE, top: THREE, bottom: THREE, small: ['Cancel', 'Save'], form: THREE })) {
      test(`${id}, ${dir}: one row at the end, in the order written`, async ({ page }) => {
        await start(page, dir);
        await openModal(page, id);
        const m = await measure(page, id);
        const row = dir === 'rtl' ? m.buttons.reverse() : m.buttons;
        expect(row.map((b) => b.text)).toEqual(order);
        expect(new Set(row.map((b) => b.top)).size).toBe(1);
        if (dir === 'rtl') expect(row.at(-1)!.left).toBeCloseTo(m.left, 0);
        else expect(row.at(-1)!.right).toBeCloseTo(m.right, 0);
        expect(m.overflowY).toBe(false);
        expect(await tabOrder(page, id, order.length)).toEqual(order);
      });
    }
  }
});

for (const width of [390, 1440]) {
  for (const dir of ['ltr', 'rtl']) {
    test.describe(`VerticalDrawerActions at ${width}px, ${dir}`, () => {
      test.use({ viewport: { width, height: 844 } });
      test.beforeEach(async ({ page }) => start(page, dir));
      for (const id of ['vertical', 'vertical-sheet']) {
        test(`${id}: full width, in the order written, and Tab follows`, async ({ page }) => {
          await openModal(page, id);
          expectStack(await measure(page, id), ['Back', 'Continue']);
          expect(await tabOrder(page, id, 2)).toEqual(['Back', 'Continue']);
        });
      }
      test('a small button shares a line with the button after it', async ({ page }) => {
        await openModal(page, 'vertical-more');
        expectSmallFirst(await measure(page, 'vertical-more'), [''], ['Cancel', 'Install'], dir === 'rtl');
      });
    });
  }
}
