// SPDX-License-Identifier: MIT
//
// `@voidable/a2ui`: a Button's label is arbitrary text (a sentence, a URL), so inside a surface
// void-button wraps and stays inside its card, while a short label keeps the control height.
// Both stylesheet orders (the A2UI rules sit in the theme's components layer either way), both
// schemes, both directions, at three widths.
import { test, expect, settle, type Page } from '../helpers/test';

const ORDERS = ['theme-first', 'a2ui-first'] as const;
const SCHEMES = ['dark', 'light'] as const;
const DIRS = ['ltr', 'rtl'] as const;
const WIDTHS = [1280, 700, 375] as const;

async function open(page: Page, order: string, scheme: string, dir: string, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/a2ui?order=${order}&theme=${scheme}&dir=${dir}`);
  // Three surfaces: 2 buttons, 3 buttons and 1 button.
  await expect(page.locator('void-a2ui-surface void-button')).toHaveCount(6);
  await page.waitForFunction(() => typeof (window as any).__settle === 'function', undefined, { polling: 50 });
  await settle(page);
  await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode().catch(() => undefined))));
  await settle(page);
}

interface Box { text: string; overflowStart: number; overflowEnd: number; scrollOverflow: number; height: number; controlHeight: number; lines: number; whiteSpace: string }

function measure(page: Page): Promise<{ buttons: Box[]; cards: number[] }> {
  return page.evaluate(() => {
    const buttons = [...document.querySelectorAll('void-a2ui-surface void-button')].map((el) => {
      const card = el.closest('void-card')!.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const label = el.querySelector('.void-a2ui-text')!;
      return {
        text: (el.textContent ?? '').trim().slice(0, 40),
        overflowStart: card.left - r.left,
        overflowEnd: r.right - card.right,
        scrollOverflow: el.scrollWidth - el.clientWidth,
        height: r.height,
        controlHeight: parseFloat(style.minHeight),
        lines: Math.round(label.getBoundingClientRect().height / parseFloat(getComputedStyle(label).lineHeight)),
        whiteSpace: style.whiteSpace,
      };
    });
    const cards = [...document.querySelectorAll('void-a2ui-surface void-card')].map((el) => el.scrollWidth - el.clientWidth);
    return { buttons, cards };
  });
}

for (const order of ORDERS) {
  for (const scheme of SCHEMES) {
    for (const dir of DIRS) {
      for (const width of WIDTHS) {
        test(`buttons wrap inside their card (${order}, ${scheme}, ${dir}, ${width}px)`, async ({ page }) => {
          await open(page, order, scheme, dir, width);
          const { buttons, cards } = await measure(page);
          for (const b of buttons) {
            expect(b.whiteSpace, b.text).toBe('normal');
            expect(b.overflowStart, `${b.text} starts outside its card`).toBeLessThanOrEqual(1);
            expect(b.overflowEnd, `${b.text} ends outside its card`).toBeLessThanOrEqual(1);
            expect(b.scrollOverflow, `${b.text} overflows itself`).toBeLessThanOrEqual(0);
          }
          for (const overflow of cards) expect(overflow, 'a card scrolls sideways').toBeLessThanOrEqual(0);

          const [short, long] = buttons;
          // A short label keeps the control height; a long one wraps onto several lines.
          expect(Math.abs(short.height - short.controlHeight), 'short button height').toBeLessThanOrEqual(1);
          expect(short.lines).toBe(1);
          expect(long.lines).toBeGreaterThan(1);
          expect(long.height).toBeGreaterThan(short.height);
          // The options in the wrapping row, and the unbroken token, wrap too.
          for (const b of buttons.slice(2)) {
            expect(b.lines, b.text).toBeGreaterThan(1);
            expect(b.height, b.text).toBeGreaterThan(short.height);
          }
          // No horizontal scrolling on the page.
          expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        });
      }
    }
  }
}

test('ordinary void-button outside a surface keeps nowrap', async ({ page }) => {
  await open(page, 'theme-first', 'dark', 'ltr', 1280);
  const whiteSpace = await page.evaluate(() => {
    const b = document.createElement('void-button');
    b.textContent = 'Save';
    document.querySelector('main')!.append(b);
    return getComputedStyle(b).whiteSpace;
  });
  expect(whiteSpace).toBe('nowrap');
});

test('the A2UI rules sit in the theme components layer', async ({ page }) => {
  await open(page, 'a2ui-first', 'dark', 'ltr', 1280);
  const layers = await page.evaluate(() => {
    const sheet = [...document.styleSheets].find((s) => s.href?.endsWith('/build/a2ui.css'))!;
    return [...sheet.cssRules].filter((r) => r instanceof CSSLayerBlockRule).map((r) => (r as CSSLayerBlockRule).name);
  });
  expect(layers).toEqual(['components.void.components']);
});
