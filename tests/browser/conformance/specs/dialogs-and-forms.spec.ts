// SPDX-License-Identifier: MIT
//
// Modern Web Guidance on modal dialogs, sending with Enter, error announcement
// and text scaling, on the elements of @voidable/ui. A test is named after the
// id of its recommendation in ../manifest.json, which holds the full text; what
// an existing spec already proves is mapped there and not repeated here.
import { test, expect, load, settle, expectedFailure, type Page } from '../../helpers/test';

test.describe('modal dialogs', () => {
  test.beforeEach(({ page }) => load(page, '/overlays'));

  /** The native dialog inside <void-dialog id="dlg">. */
  const surface = (page: Page) => page.locator('#dlg').locator('dialog');
  const open = async (page: Page) => {
    await page.locator('#open-dlg').click();
    await expect(page.locator('#dlg-input')).toBeVisible();
    await settle(page);
  };

  test('dialog/be223522: a dialog is a native <dialog>, open as a modal in the top layer', async ({ page }) => {
    await open(page);
    expect(await surface(page).evaluate((d) => ({ native: d instanceof HTMLDialogElement, modal: d.matches(':modal') }))).toEqual({ native: true, modal: true });
  });

  test('dialog/4f505e45: the native dialog carries no role and no aria-modal', async ({ page }) => {
    await open(page);
    await expect(surface(page)).not.toHaveAttribute('role');
    await expect(surface(page)).not.toHaveAttribute('aria-modal');
  });

  test('platform-controls-dismiss-dialog/5e454215: the native dialog leaves closedby at its default', async ({ page }) => {
    await open(page);
    await expect(surface(page)).not.toHaveAttribute('closedby');
  });

  test('dialog/b554cb7c: a press that starts inside the dialog and ends on the backdrop does not close it', async ({ page }) => {
    await open(page);
    const box = (await page.locator('#dlg .dlg-content').boundingBox())!;
    await page.mouse.move(box.x + 5, box.y + 5);
    await page.mouse.down();
    await page.mouse.move(5, 5, { steps: 4 });
    await page.mouse.up();
    await settle(page);
    await expect(page.locator('#dlg')).toHaveJSProperty('open', true);
    await expect(page.locator('#dlg-input')).toBeVisible();
  });

  test('light-dismiss-a-dialog/c4cd061f: a click inside the dialog does not close it', async ({ page }) => {
    await open(page);
    await page.locator('#dlg .dlg-content').click();
    await page.locator('#dlg void-dialog-title').click();
    await settle(page);
    await expect(page.locator('#dlg')).toHaveJSProperty('open', true);
    await expect(page.locator('#dlg-input')).toBeVisible();
  });

  test('dialog/cc2ad50a: the wheel over the backdrop or inside the dialog does not scroll the page', async ({ page }) => {
    await page.evaluate(() => {
      const tall = document.createElement('div');
      tall.style.height = '4000px';
      document.body.append(tall);
    });
    const scrolled = () => page.evaluate(() => window.scrollY);
    await open(page);
    const box = (await page.locator('#dlg .dlg-content').boundingBox())!;
    for (const [x, y] of [[5, 400], [box.x + 5, box.y + 5]]) {
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, 300);
      await settle(page);
      expect(await scrolled()).toBe(0);
    }
    // The same wheel scrolls the page once the dialog is closed.
    await page.keyboard.press('Escape');
    await expect(surface(page)).toBeHidden();
    await page.mouse.move(5, 400);
    await page.mouse.wheel(0, 300);
    await expect.poll(scrolled).toBeGreaterThan(0);
  });

  test('prevent-page-scroll-under-modal-dialog/c18dc5e2: the open dialog is a scroll container', async ({ page }) => {
    await open(page);
    const overflow = await surface(page).evaluate((d) => [getComputedStyle(d).overflowX, getComputedStyle(d).overflowY]);
    for (const value of overflow) expect(['auto', 'scroll', 'hidden']).toContain(value);
  });
});

test.describe('sending with Enter', () => {
  test.beforeEach(async ({ page }) => {
    await load(page, '/blank');
    await page.evaluate(() => {
      document.getElementById('root')!.innerHTML = `<void-compose-input id="c" aria-label="Message">
        <void-compose-input-actions><void-button type="submit">Send</void-button></void-compose-input-actions></void-compose-input>`;
      (window as any).sent = [];
      document.getElementById('c')!.addEventListener('void-submit', (e) => (window as any).sent.push((e as CustomEvent).detail.value));
    });
    await settle(page);
  });
  const sent = (page: Page) => page.evaluate(() => (window as any).sent);
  /** An Enter as an input method sends it. */
  const imeEnter = (page: Page, init: { isComposing: boolean; keyCode: number }) =>
    page.locator('#c textarea').evaluate((el, init) => {
      const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: init.isComposing });
      Object.defineProperty(e, 'keyCode', { value: init.keyCode });
      el.dispatchEvent(e);
    }, init);

  test('Enter during a composition (isComposing) does not send', async ({ page }) => {
    await page.locator('#c textarea').fill('にほん');
    await imeEnter(page, { isComposing: true, keyCode: 229 });
    await settle(page);
    expect(await sent(page)).toEqual([]);
    // The same key sends once the composition is over.
    await imeEnter(page, { isComposing: false, keyCode: 13 });
    await expect.poll(() => sent(page)).toEqual(['にほん']);
  });

  test('ime-safe-enter-submit/66689969: an Enter the input method consumed (keyCode 229) does not send', async ({ page }) => {
    expectedFailure('untracked:compose-ime-keycode-229', 'the Enter that ends a composition in Safari sends the draft');
    await page.locator('#c textarea').fill('にほん');
    // Safari ends the composition first, so isComposing is already false.
    await imeEnter(page, { isComposing: false, keyCode: 229 });
    await settle(page);
    expect(await sent(page)).toEqual([]);
  });

  test('ime-safe-enter-submit/6c90cf09: Shift+Enter adds a line and does not send', async ({ page }) => {
    const text = page.locator('#c textarea');
    await text.fill('one');
    await text.press('Shift+Enter');
    await text.pressSequentially('two');
    await expect(text).toHaveValue('one\ntwo');
    expect(await sent(page)).toEqual([]);
  });
});

test.describe('error announcement', () => {
  test.beforeEach(async ({ page }) => {
    await load(page, '/blank');
    await page.evaluate(() => {
      document.getElementById('root')!.innerHTML = `<form>
        <void-field id="f-email" label="Email"><void-input type="email" name="email" required></void-input></void-field>
        <void-field id="f-name" label="Name"><void-input name="name" required></void-input></void-field>
        <button id="go">Save</button></form>`;
      document.querySelector('form')!.addEventListener('submit', (e) => e.preventDefault());
    });
    await settle(page);
  });
  const email = (page: Page) => page.getByRole('textbox', { name: 'Email' });
  const name = (page: Page) => page.getByRole('textbox', { name: 'Name' });
  const setError = async (page: Page, error: string) => {
    await page.evaluate((error) => ((document.getElementById('f-email') as any).error = error), error);
    await settle(page);
  };

  test('accessible-error-announcement/f08f13ae: empty required fields are not invalid when the page loads', async ({ page }) => {
    await expect(email(page)).toHaveAttribute('aria-invalid', 'false');
    await expect(name(page)).toHaveAttribute('aria-invalid', 'false');
  });

  test('accessible-error-announcement/298ab335: tabbing through an empty field does not make it invalid', async ({ page }) => {
    await email(page).focus();
    await page.keyboard.press('Tab');
    await expect(name(page)).toBeFocused();
    await settle(page);
    await expect(email(page)).not.toHaveAttribute('aria-invalid', 'true');
  });

  test('accessible-error-announcement/4000e9f3: a bad value is exposed as invalid when the user leaves the field', async ({ page }) => {
    await email(page).fill('bad-email');
    await page.keyboard.press('Tab');
    await expect(email(page)).toHaveAttribute('aria-invalid', 'true', { timeout: 1000 });
  });

  test('accessible-error-announcement/f6b735da: correcting the value clears the invalid state while typing', async ({ page }) => {
    await email(page).fill('bad-email');
    await page.keyboard.press('Tab');
    await expect(email(page)).toHaveAttribute('aria-invalid', 'true', { timeout: 1000 });
    await email(page).fill('ada@example.com');
    await expect(email(page)).not.toHaveAttribute('aria-invalid', 'true');
  });

  test('accessible-error-announcement/9e730932: a corrected field that turns bad again is invalid before it loses focus', async ({ page }) => {
    await email(page).fill('bad-email');
    await page.keyboard.press('Tab');
    await email(page).fill('ada@example.com');
    await email(page).fill('bad-email');
    await expect(email(page)).toBeFocused();
    await expect(email(page)).toHaveAttribute('aria-invalid', 'true', { timeout: 1000 });
  });

  test('accessible-error-announcement/13ec625f: a blocked submit marks the empty required field', async ({ page }) => {
    await email(page).fill('ada@example.com');
    await page.locator('#go').click();
    await expect(name(page)).toBeFocused();
    await expect(name(page)).toHaveAttribute('aria-invalid', 'true', { timeout: 1000 });
  });

  test('accessible-error-announcement/b9d9e73f: a blocked submit marks every invalid field', async ({ page }) => {
    await page.locator('#go').click();
    await expect(email(page)).toHaveAttribute('aria-invalid', 'true', { timeout: 1000 });
    await expect(name(page)).toHaveAttribute('aria-invalid', 'true', { timeout: 1000 });
  });

  test('accessible-error-announcement/b771de23: the message is shown exactly while the control is invalid', async ({ page }) => {
    const message = page.locator('#f-email .void-field-error');
    await expect(message).toHaveCount(0);
    await setError(page, 'Enter an e-mail address');
    await expect(message).toBeVisible();
    await expect(email(page)).toHaveAttribute('aria-invalid', 'true');
    await setError(page, '');
    await expect(message).toHaveCount(0);
    await expect(email(page)).not.toHaveAttribute('aria-invalid', 'true');
  });

  test('accessible-error-announcement/17d8acd0: the description of an invalid control has the message', async ({ page }) => {
    await setError(page, 'Enter an e-mail address');
    await expect(email(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(email(page)).toHaveAccessibleDescription('Enter an e-mail address');
  });

  test('accessible-error-announcement/b9717675: no control is described by an error when the page loads', async ({ page }) => {
    await expect(email(page)).toHaveAccessibleDescription('');
    await expect(name(page)).toHaveAccessibleDescription('');
  });

  test('accessible-error-announcement/f65e5911: the message of a field appears in a live region', async ({ page }) => {
    expectedFailure('untracked:field-error-not-announced', 'the message is a plain span');
    // A live region announces what changes in it, so it has to be there before the message is.
    const region = page.locator('#f-email').locator('[aria-live="polite"], [role="status"], output');
    await expect(region).toHaveCount(1, { timeout: 1000 });
    await setError(page, 'Enter an e-mail address');
    await expect(region).toHaveText('Enter an e-mail address');
  });
});

test.describe('text scaling', () => {
  /** What the operating system's text size does under <meta name="text-scale">: a larger root font size. */
  const scale = async (page: Page, percent: number) => {
    await page.addStyleTag({ content: `html { font-size: ${percent}% }` });
    await settle(page);
  };
  /** Boxes that cut their text off, leaving out those that hide it on purpose (closed, off-screen slide, screen-reader only). */
  const clipped = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll('body *')]
        .filter((el) => {
          if (!el.checkVisibility() || !el.textContent!.trim() || el.closest('svg')) return false;
          if (el.clientHeight === 0 || el.clientWidth <= 1 || el.localName === 'void-carousel-content') return false;
          const cs = getComputedStyle(el);
          const cuts = (v: string) => v === 'hidden' || v === 'clip';
          return (cuts(cs.overflowY) && el.scrollHeight > el.clientHeight + 1) || (cuts(cs.overflowX) && el.scrollWidth > el.clientWidth + 1);
        })
        .map((el) => `${el.localName}.${el.className}`),
    );

  test('respect-os-text-scale/726cd3a9: every font size and line height grows with the root font size', async ({ page }) => {
    await load(page, '/kitchen');
    const measure = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('body *')]
          .filter((el) => el.checkVisibility() && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()))
          .map((el) => ({ el: `${el.localName}.${el.getAttribute('class') ?? ''}`, font: parseFloat(getComputedStyle(el).fontSize), line: parseFloat(getComputedStyle(el).lineHeight) })),
      );
    const before = await measure();
    expect(before.length).toBeGreaterThan(200);
    await scale(page, 200);
    const after = await measure();
    expect(after.length).toBe(before.length);
    // `line-height: normal` has no number and scales by itself.
    const off = (a: number, b: number) => Number.isFinite(a) && Math.abs(b / a - 2) > 0.03;
    expect(before.filter((b, i) => off(b.font, after[i].font) || off(b.line, after[i].line)).map((b) => b.el)).toEqual([]);
  });

  test('respect-os-text-scale/7ad858b2: at 200% no text is lost, and at 320px the page does not scroll sideways', async ({ page }) => {
    /** When the page scrolls sideways: by how much, and every element that crosses its right edge. */
    const overflow = () =>
      page.evaluate(() => {
        const { scrollWidth, clientWidth } = document.documentElement;
        if (scrollWidth <= clientWidth) return [];
        const crossing = [...document.querySelectorAll('body *')].filter((el) => el.checkVisibility() && el.getBoundingClientRect().right > clientWidth);
        return [
          `the page is ${scrollWidth - clientWidth}px too wide`,
          ...crossing.map((el) => `${el.localName}${el.id && `#${el.id}`}.${el.getAttribute('class') ?? ''} ends at ${el.getBoundingClientRect().right.toFixed(1)}px`),
        ];
      });
    // Every form control (the kitchen page has a wrapper of a fixed width, wider than 320px).
    await page.setViewportSize({ width: 320, height: 800 });
    await load(page, '/form');
    expect(await overflow()).toEqual([]);
    // How wide a text field is by itself depends on the font of the machine. Ask for far more than fits:
    // no control may hold the page at the width of its field.
    await page.evaluate(() => document.querySelectorAll<HTMLInputElement>('#f input').forEach((input) => { input.size = 60; }));
    expect(await overflow()).toEqual([]);
    await page.setViewportSize({ width: 1280, height: 800 });
    await load(page, '/kitchen');
    await scale(page, 200);
    expect(await overflow()).toEqual([]);
    expect(await clipped(page)).toEqual([]);
  });

  test('respect-os-text-scale/b2ce0933: controls grow with their text', async ({ page }) => {
    await load(page, '/kitchen');
    const heights = () =>
      page.evaluate(() => ['void-button', 'void-input input', 'void-select select', 'void-textarea textarea', 'void-badge', 'void-tag', 'void-toggle'].map((s) => document.querySelector(s)!.getBoundingClientRect().height));
    const before = await heights();
    await scale(page, 200);
    const after = await heights();
    before.forEach((h, i) => expect(after[i]).toBeGreaterThan(h * 1.8));
  });

  test('respect-os-text-scale/181ca1cd: long text wraps in a narrow container at 200%', async ({ page }) => {
    await load(page, '/blank');
    const text = 'A sentence that is far too long for one line of a narrow column';
    await page.evaluate((text) => {
      document.getElementById('root')!.innerHTML = `<div style="width: 20rem; max-width: 100%">
        <void-alert><void-alert-title>${text}</void-alert-title><void-alert-description>${text}</void-alert-description></void-alert>
        <void-card><void-card-header><void-card-title>${text}</void-card-title></void-card-header><void-card-body>${text}</void-card-body></void-card>
        <void-field label="${text}" helper="${text}"><void-input></void-input></void-field>
        <void-checkbox>${text}</void-checkbox></div>`;
    }, text);
    await page.setViewportSize({ width: 640, height: 800 });
    await scale(page, 200);
    expect(await clipped(page)).toEqual([]);
    const oneLine = await page.evaluate(() =>
      ['void-alert-title', 'void-alert-description', 'void-card-title', 'void-card-body', '.void-field-label', '.void-field-helper', 'void-checkbox'].filter((s) => {
        const el = document.querySelector(s)!;
        return el.getBoundingClientRect().height < parseFloat(getComputedStyle(el).fontSize) * 2;
      }),
    );
    expect(oneLine).toEqual([]);
  });

  test('respect-os-text-scale/a130ed5a: the theme sets no font size on the root element', async ({ page }) => {
    await load(page, '/blank');
    const rules = await page.evaluate(() => {
      const out: string[] = [];
      const walk = (list: CSSRuleList) => {
        for (const rule of list) {
          if (rule instanceof CSSStyleRule && rule.style.fontSize && document.documentElement.matches(rule.selectorText)) out.push(rule.cssText);
          if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules);
          if (rule instanceof CSSImportRule && rule.styleSheet) walk(rule.styleSheet.cssRules);
        }
      };
      for (const sheet of document.styleSheets) walk(sheet.cssRules);
      return out;
    });
    expect(rules).toEqual([]);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('16px');
  });
});
