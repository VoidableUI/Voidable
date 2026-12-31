// SPDX-License-Identifier: MIT
//
// void-alert-actions (#117): a CSS-only part for the buttons of an alert (Retry, Sign in again,
// Undo), laid out like the banner's and the card's actions. It works in every colour and variant,
// with and without a close part, wraps at narrow widths, never overlaps the close control, and
// reads in the order title, description, actions, close (Tab follows the markup, so the close
// control comes last).
import { test, expect, load, type Page } from '../helpers/test';

const rect = (page: Page, sel: string) =>
  page.evaluate((s) => {
    const r = document.querySelector(s)!.getBoundingClientRect();
    return { top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  }, sel);

const overlaps = (a: { top: number; left: number; right: number; bottom: number }, b: { top: number; left: number; right: number; bottom: number }) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

// The padding of the box and its border, in px. The alert's own start padding also holds the
// warning sign and its end padding the close control, so neither is the distance to the edge.
const boxPadding = (sel: string) => {
  const alert = document.querySelector(sel)!;
  const probe = document.createElement('div');
  probe.style.cssText = 'position: absolute; width: var(--void-container-padding)';
  alert.append(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  return width + parseFloat(getComputedStyle(alert).borderInlineEndWidth);
};

test.describe('alert actions', () => {
  test.beforeEach(async ({ page }) => {
    await load(page, '/alert-actions');
  });

  test('the part is CSS-only: never defined, nodes unmoved, in the author\'s order', async ({ page }) => {
    expect(await page.evaluate(() => customElements.get('void-alert-actions'))).toBeUndefined();
    expect(await page.evaluate(() => [...document.querySelector('#a-plain')!.children].map((c) => c.localName))).toEqual([
      'void-alert-title', 'void-alert-description', 'void-alert-actions', 'void-alert-close',
    ]);
  });

  test('actions sit below the text inside the alert and never overlap the close control', async ({ page }) => {
    for (const id of ['a-plain', 'a-filled', 'a-warning', 'a-narrow']) {
      const alert = await rect(page, `#${id}`);
      const actions = await rect(page, `#${id} void-alert-actions`);
      const close = await rect(page, `#${id} void-alert-close`);
      const description = await rect(page, `#${id} void-alert-description`);
      expect(overlaps(actions, close), `${id}: actions overlap the close control`).toBe(false);
      expect(actions.top, `${id}: actions below the text`).toBeGreaterThanOrEqual(description.bottom - 0.5);
      expect(actions.left).toBeGreaterThanOrEqual(alert.left);
      expect(actions.right).toBeLessThanOrEqual(alert.right);
      expect(actions.bottom).toBeLessThanOrEqual(alert.bottom);
    }
  });

  test('actions sit at the trailing edge, with and without a close part', async ({ page }) => {
    for (const id of ['a-plain', 'a-nodismiss', 'a-default', 'a-caution', 'a-notice', 'a-highlight', 'a-filled']) {
      const alert = await rect(page, `#${id}`);
      const last = await rect(page, `#${id} void-alert-actions void-button:last-child`);
      // The last button ends at the alert's padding, a close control or not.
      const padding = await page.evaluate(boxPadding, `#${id}`);
      expect(alert.right - last.right, id).toBeCloseTo(padding, 0);
    }
  });

  for (const dir of ['ltr', 'rtl']) {
    for (const width of [1440, 390]) {
      test(`AlertActionsEndAtThePadding: ${dir}, ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate((d) => {
          document.documentElement.dir = d;
          // No description at all, which `voidable check` reports in a page.
          const bare = document.querySelector('#a-empty')!.cloneNode(true) as Element;
          bare.id = 'a-bare';
          bare.querySelector('void-alert-description')!.remove();
          document.querySelector('#a-empty')!.after(bare);
        }, dir);
        const paddings: Record<string, number> = {};
        for (const id of await page.evaluate(() => [...document.querySelectorAll('void-alert:has(> void-alert-actions)')].map((alert) => alert.id))) {
          paddings[id] = await page.evaluate(boxPadding, `#${id}`);
        }
        const alerts = await page.evaluate(({ rtl, paddings }) => [...document.querySelectorAll('void-alert:has(> void-alert-actions)')].map((alert) => {
          const box = (el: Element) => { const r = el.getBoundingClientRect(); return { top: r.top, left: r.left, right: r.right, bottom: r.bottom }; };
          const a = box(alert);
          const end = (r: { left: number; right: number }) => (rtl ? r.left - a.left : a.right - r.right) - paddings[alert.id];
          const buttons = [...alert.querySelectorAll('void-alert-actions > *')].map(box);
          const control = alert.querySelector('void-alert-close > *');
          return {
            id: alert.id,
            end: Math.min(...buttons.map(end)),
            closeEnd: control ? end(box(control)) : 0,
            buttons,
            close: control ? box(control) : null,
            text: [...alert.querySelectorAll('void-alert-title, void-alert-description')].filter((t) => t.textContent).map(box),
          };
        }), { rtl: dir === 'rtl', paddings });
        expect(alerts.length).toBeGreaterThan(9);
        for (const a of alerts) {
          expect(a.closeEnd, `${a.id}: close at the padding`).toBeCloseTo(0, 0);
          if (a.text.length || !a.close) expect(a.end, `${a.id}: actions at the padding`).toBeCloseTo(0, 0);
          if (a.close) for (const other of [...a.buttons, ...a.text]) expect(overlaps(other, a.close), `${a.id}: under the close control`).toBe(false);
        }
      });
    }
  }

  test('text outside the title and the description keeps clear of the close control', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.locator('#a-empty > void-alert-description').evaluate((el) => {
      const p = document.createElement('p');
      p.textContent = 'The export of all measurements from the northern stations has finished, and it is kept for seven days.';
      el.replaceWith(p);
    });
    const text = await rect(page, '#a-empty > p');
    expect(text.height).toBeGreaterThan(40); // More than one line, so it is as wide as it may be.
    expect(text.right).toBeLessThanOrEqual((await rect(page, '#a-empty void-alert-close > button')).left);
  });

  test('buttons are small unless one asks for large', async ({ page }) => {
    const sm = (await rect(page, '#ref-sm')).height;
    const md = (await rect(page, '#ref-md')).height;
    expect(sm).toBeLessThan(md);
    expect((await rect(page, '#a-plain-retry')).height).toBeCloseTo(sm, 0);
    expect((await rect(page, '#a-nodismiss-btn')).height).toBeCloseTo(sm, 0);
    expect((await rect(page, '#a-lg void-button')).height).toBeGreaterThan(md);
  });

  test('wraps at a narrow width without overflowing the alert', async ({ page }) => {
    const alert = await rect(page, '#a-narrow');
    const buttons = await page.evaluate(() => [...document.querySelectorAll('#a-narrow void-alert-actions void-button')].map((b) => {
      const r = b.getBoundingClientRect();
      return { top: r.top, left: r.left, right: r.right, bottom: r.bottom };
    }));
    expect(new Set(buttons.map((b) => Math.round(b.top))).size, 'buttons wrapped onto more than one row').toBeGreaterThan(1);
    for (const b of buttons) {
      expect(b.left).toBeGreaterThanOrEqual(alert.left);
      expect(b.right).toBeLessThanOrEqual(alert.right + 0.5);
    }
    expect(await page.evaluate(() => { const a = document.querySelector('#a-narrow')!; return a.scrollWidth <= a.clientWidth; })).toBe(true);
  });

  test('Tab reads title, description, actions, then the close control', async ({ page }) => {
    await page.locator('#before').focus();
    for (const id of ['a-plain-retry', 'a-plain-more', 'a-plain-close']) {
      await page.keyboard.press('Tab');
      await expect(page.locator(`#${id}`)).toBeFocused();
    }
  });

  test('an action button works and the close control still dismisses', async ({ page }) => {
    await page.evaluate(() => {
      (window as any).__n = 0;
      document.querySelector('#a-plain-retry')!.addEventListener('click', () => (window as any).__n++);
    });
    await page.locator('#a-plain-retry').click();
    expect(await page.evaluate(() => (window as any).__n)).toBe(1);
    await expect(page.locator('#a-plain')).toBeVisible();
    await page.locator('#a-plain-close').click();
    await expect(page.locator('#a-plain')).toHaveCount(0);
  });
});
