// SPDX-License-Identifier: MIT
//
// A dialog or drawer taller than the window: its body scrolls and its actions
// stay in view and can be pressed, also with a form around the parts.
import { test, expect, load, settle, type Page } from '../helpers/test';

async function open(page: Page, id: string) {
  await page.evaluate((id) => ((document.getElementById(id) as HTMLElement & { open: boolean }).open = true), id);
  await settle(page);
  // The entry transition runs on the surface, in the shadow root.
  await page.evaluate(async (id) => {
    const surface = document.getElementById(id)!.shadowRoot!.querySelector('dialog')!;
    await Promise.allSettled(surface.getAnimations().map((a) => a.finished));
  }, id);
}

const body = (page: Page, id: string) => page.locator(`#${id} :is(void-dialog-body, void-drawer-body)`);
const scrollTop = (page: Page, id: string) => body(page, id).evaluate((el) => el.scrollTop);

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });
    test.beforeEach(async ({ page }) => load(page, '/dialog-scroll'));

    for (const id of ['text', 'form', 'drawer', 'drawer-form']) {
      test(`${id}: the actions stay in view and work while the content scrolls`, async ({ page }) => {
        await open(page, id);
        const buttons = page.locator(`#${id} void-button`);
        const inView = async () => {
          for (const button of await buttons.all()) await expect(button).toBeInViewport({ ratio: 1 });
        };
        await inView();
        const before = await buttons.last().boundingBox();

        const box = (await body(page, id).boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        // Turned again when nothing moved: a busy Chromium drops a wheel event sent before its next frame.
        await expect(async () => {
          await page.mouse.wheel(0, 600);
          await expect.poll(() => scrollTop(page, id), { timeout: 1000 }).toBeGreaterThan(300);
        }).toPass();
        await inView();

        await body(page, id).evaluate((el) => el.scrollTo(0, el.scrollHeight));
        await inView();
        expect(await buttons.last().boundingBox()).toEqual(before);

        // A real press where the button is drawn, with no scrolling into view first.
        await page.evaluate((id) => {
          document.querySelector(`#${id} .go`)!.addEventListener('click', () => (document.body.dataset.pressed = id));
        }, id);
        await page.mouse.click(before!.x + before!.width / 2, before!.y + before!.height / 2);
        await expect(page.locator('body')).toHaveAttribute('data-pressed', id);
      });
    }

    test('nothing scrolls in a short dialog, and its body is no tab stop', async ({ page }) => {
      await open(page, 'short');
      const m = await body(page, 'short').evaluate((el) => {
        const surface = el.closest('void-dialog')!.shadowRoot!.querySelector('dialog')!;
        return { body: el.scrollHeight - el.clientHeight, surface: surface.scrollHeight - surface.clientHeight };
      });
      expect(m).toEqual({ body: 0, surface: 0 });
      await expect(body(page, 'short')).not.toHaveAttribute('tabindex');
    });
  });
}

test.describe('keyboard', () => {
  test.beforeEach(async ({ page }) => load(page, '/dialog-scroll'));

  for (const id of ['text', 'drawer']) {
    test(`${id}: focus starts on an action, and the text can be reached and scrolled`, async ({ page }) => {
      await open(page, id);
      await expect(page.locator(`#${id} void-button`).first()).toBeFocused();
      await expect(body(page, id)).toHaveAttribute('tabindex', '0');
      await body(page, id).focus();
      await page.keyboard.press('PageDown');
      await expect.poll(() => scrollTop(page, id)).toBeGreaterThan(0);

      await page.evaluate((id) => ((document.getElementById(id) as HTMLElement & { open: boolean }).open = false), id);
      await expect(body(page, id)).not.toHaveAttribute('tabindex');
      // Gone, exit transition included, before it opens again.
      await expect(body(page, id)).toBeHidden();
      await open(page, id);
      await expect(page.locator(`#${id} void-button`).first()).toBeFocused();
    });
  }

  test('a body becomes a tab stop when its text outgrows it, and stops being one', async ({ page }) => {
    await open(page, 'short');
    const text = body(page, 'short').locator('p');
    for (let i = 0; i < 2; i++) {
      await text.evaluate((el) => (el.style.height = '2400px'));
      await expect(body(page, 'short')).toHaveAttribute('tabindex', '0');
      await text.evaluate((el) => (el.style.height = ''));
      await expect(body(page, 'short')).not.toHaveAttribute('tabindex');
    }
  });

  test('a body with fields is not a tab stop, and a focused field is scrolled clear of the actions', async ({ page }) => {
    await open(page, 'form');
    await expect(body(page, 'form')).not.toHaveAttribute('tabindex');
    await page.locator('#last').focus();
    // WebKit reveals the line of text in a focused input, not its padding and border, on any page and a moment
    // later: the middle of the field is what every engine brings into view.
    await expect
      .poll(async () => {
        const field = (await page.locator('#last').boundingBox())!;
        const actions = (await page.locator('#form void-dialog-actions').boundingBox())!;
        return actions.y - (field.y + field.height / 2);
      })
      .toBeGreaterThan(0);
  });
});

test('in a very short window the whole dialog scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 300 });
  await load(page, '/dialog-scroll');
  await open(page, 'form');
  const go = page.locator('#form .go');
  await go.scrollIntoViewIfNeeded();
  await expect(go).toBeInViewport({ ratio: 1 });
  expect(await scrollTop(page, 'form')).toBe(0);
});
