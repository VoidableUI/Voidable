// SPDX-License-Identifier: MIT
//
// A press on the backdrop of a modal overlay closes it and does nothing else. The overlay closes as the press begins,
// so the rest of the press (a touch sends its `mousedown` and `click` only when the finger lifts) would go to what
// the backdrop covered. And what holds it back is gone by the next press, whatever became of this one.
import { test, expect, load, settle, type Page } from '../helpers/test';

test.use({ hasTouch: true });

const isOpen = (page: Page, id: string) => page.evaluate((id) => (document.getElementById(id) as any).open as boolean, id);
const pressed = (page: Page) => page.evaluate(() => (window as any).pressed as string[]);

async function open(page: Page, id: string) {
  await page.locator(`#open-${id}`).tap();
  await expect.poll(() => isOpen(page, id)).toBe(true);
  await settle(page);
}

/** Everything a press can leave on the page under the overlay. */
const state = (page: Page) =>
  page.evaluate(() => {
    const get = (id: string) => document.getElementById(id) as any;
    return {
      pressed: (window as any).pressed as string[],
      hash: location.hash,
      checked: [get('checkbox').checked, get('void-checkbox').checked],
      combobox: get('combobox').open,
      focus: document.activeElement?.id,
    };
  });
const untouched = (focus: string) => ({ pressed: [], hash: '', checked: [false, false], combobox: false, focus });

async function centre(page: Page, id: string) {
  const box = (await page.locator(`#${id}`).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** A finger, as only Chromium lets a test move it. */
async function finger(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', ...points: { x: number; y: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ ...p, id })) });
}

const UNDER = ['button', 'link', 'checkbox', 'field', 'void-checkbox', 'combobox', 'frame'];

for (const how of ['tap', 'click'] as const) {
  const press = (page: Page, { x, y }: { x: number; y: number }) => (how === 'tap' ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));

  test.describe(`a ${how} on the backdrop`, () => {
    for (const id of ['dialog', 'drawer', 'lightbox']) {
      test(`${id}: closes it and does nothing to what is under it`, async ({ page }) => {
        await load(page, '/backdrop-press');
        for (const under of UNDER) {
          await open(page, id);
          await press(page, await centre(page, under));
          await expect.poll(() => isOpen(page, id)).toBe(false);
          await settle(page);
          expect(await state(page), under).toEqual(untouched(`open-${id}`));
        }
        // The next press works at once.
        await press(page, await centre(page, 'button'));
        expect(await pressed(page)).toEqual(['click button']);
      });
    }

    test('of a dialog on a dialog closes the upper one and presses nothing in the lower one', async ({ page }) => {
      await load(page, '/backdrop-press');
      await open(page, 'dialog');
      await page.locator('#open-inner').tap();
      await expect.poll(() => isOpen(page, 'inner-dialog')).toBe(true);
      await settle(page);
      const at = await centre(page, 'in-dialog');
      await press(page, at);
      await expect.poll(() => isOpen(page, 'inner-dialog')).toBe(false);
      await settle(page);
      expect(await isOpen(page, 'dialog')).toBe(true);
      expect(await state(page)).toEqual(untouched('open-inner'));
      await press(page, at);
      expect(await pressed(page)).toEqual(['in dialog']);
    });

    test('of a dialog inside a clickable card does not press the card', async ({ page }) => {
      await load(page, '/backdrop-press');
      await open(page, 'carded');
      // Over the card, so that a mouse goes down on the dialog and up on the card, whose click it then is.
      const card = (await page.locator('#card').boundingBox())!;
      await press(page, { x: card.x + card.width - 5, y: card.y + card.height / 2 });
      await expect.poll(() => isOpen(page, 'carded')).toBe(false);
      await settle(page);
      expect(await pressed(page)).toEqual([]);
    });

    test('that the application refuses leaves the next press alone', async ({ page }) => {
      await load(page, '/backdrop-press');
      await open(page, 'dialog');
      await page.evaluate(() => document.getElementById('dialog')!.addEventListener('void-close', (e) => e.preventDefault(), { once: true }));
      await press(page, await centre(page, 'button'));
      await settle(page);
      expect(await isOpen(page, 'dialog')).toBe(true);
      await press(page, await centre(page, 'in-dialog'));
      expect(await pressed(page)).toEqual(['in dialog']);
    });

    test('leaves a click by script and by keyboard alone', async ({ page }) => {
      await load(page, '/backdrop-press');
      await open(page, 'dialog');
      await press(page, await centre(page, 'button'));
      await expect.poll(() => isOpen(page, 'dialog')).toBe(false);
      await page.evaluate(() => document.getElementById('button')!.click());
      await page.locator('#button').focus();
      await page.keyboard.press('Enter');
      expect(await pressed(page)).toEqual(['click button', 'click button']);
    });

    // Not modal: the page is in use beside them, so a press there closes them and is an ordinary press.
    for (const id of ['popover', 'menu', 'combobox']) {
      test(`${id}: a ${how} outside closes it and still presses the page`, async ({ page }) => {
        await load(page, '/backdrop-press');
        if (id === 'combobox') await page.locator('#combobox').tap();
        else await page.locator(`#open-${id}`).tap();
        await expect.poll(() => isOpen(page, id)).toBe(true);
        await settle(page);
        await page.evaluate(() => ((window as any).pressed.length = 0));
        await press(page, await centre(page, 'button'));
        await expect.poll(() => isOpen(page, id)).toBe(false);
        expect(await pressed(page)).toEqual(['click button']);
      });
    }
  });
}

test.describe('a finger on the backdrop', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'only Chromium lets a test hold and move a finger');

  for (const id of ['dialog', 'drawer', 'lightbox'])
    test(`${id}: held long, it presses nothing under it, and the next tap works`, async ({ page }) => {
      await load(page, '/backdrop-press');
      const touch = await finger(page);
      const at = await centre(page, 'button');
      await open(page, id);
      await touch('touchStart', at);
      // Longer than any long-press time: what is tested is that no timer ends the wait for the finger.
      await page.evaluate(() => new Promise((done) => setTimeout(done, 1200)));
      await touch('touchEnd');
      await expect.poll(() => isOpen(page, id)).toBe(false);
      await settle(page);
      expect(await state(page)).toEqual(untouched(`open-${id}`));
      await page.touchscreen.tap(at.x, at.y);
      expect(await pressed(page)).toEqual(['click button']);
    });

  for (const [name, gesture] of [
    ['a scroll', async (touch, at, page) => {
      await page.evaluate(() => addEventListener('scrollend', () => ((window as any).scrolled = true), { once: true }));
      await touch('touchStart', at);
      for (let by = 20; by <= 200; by += 20) await touch('touchMove', { x: at.x, y: at.y + 200 - by });
      await touch('touchEnd');
      // While the page still glides, a tap only stops it, with or without an overlay.
      await expect.poll(() => page.evaluate(() => (window as any).scrolled)).toBe(true);
    }],
    ['a cancelled touch', async (touch, at) => {
      await touch('touchStart', at);
      await touch('touchCancel');
    }],
    ['a second finger', async (touch, at) => {
      const other = { x: at.x + 60, y: at.y + 60 };
      await touch('touchStart', at);
      await touch('touchStart', at, other);
      await touch('touchEnd', at);
      await touch('touchEnd');
    }],
  ] as [string, (touch: Awaited<ReturnType<typeof finger>>, at: { x: number; y: number }, page: Page) => Promise<void>][]) {
    test(`${name} presses nothing, and the next tap works`, async ({ page }) => {
      await load(page, '/backdrop-press');
      const touch = await finger(page);
      const at = await centre(page, 'button');
      await open(page, 'dialog');
      await gesture(touch, at, page);
      await expect.poll(() => isOpen(page, 'dialog')).toBe(false);
      await settle(page);
      expect(await pressed(page)).toEqual([]);
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await settle(page);
      await page.touchscreen.tap(at.x, at.y);
      await expect.poll(() => pressed(page)).toEqual(['click button']);
    });
  }

  test('also when the application takes the dialog out of the document as it closes', async ({ page }) => {
    await load(page, '/backdrop-press');
    const touch = await finger(page);
    for (const under of ['button', 'frame']) {
      const at = await centre(page, under);
      await page.evaluate(() => {
        const dialog = document.createElement('void-dialog') as any;
        dialog.id = 'made';
        dialog.innerHTML = '<void-dialog-title>Made</void-dialog-title><void-dialog-body>Body</void-dialog-body>';
        dialog.addEventListener('void-close', () => dialog.remove());
        document.body.append(dialog);
        dialog.open = true;
      });
      await settle(page);
      await touch('touchStart', at);
      await expect(page.locator('#made')).toHaveCount(0);
      await touch('touchEnd');
      await settle(page);
      expect(await pressed(page), under).toEqual([]);
    }
  });
});
