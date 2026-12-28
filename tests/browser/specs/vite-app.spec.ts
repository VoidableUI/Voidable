// SPDX-License-Identifier: MIT
//
// The theme in an application built with Vite on its default settings (src/vite-app, built by scripts/build.mjs).
// Vite's CSS step rewrites a bare `:dir()` as a list of languages, so a right-to-left page in English was drawn from
// left to right. The language of each part of this page says the opposite of its direction.
import { test, expect, load, settle } from '../helpers/test';

test.beforeEach(async ({ page }) => {
  await load(page, '/build/vite-app/index.html');
});

const PARTS = [['rtl', -1], ['ltr', 1]] as const;

test('the stylesheet went through Vite and tests the direction, not the language', async ({ page }) => {
  const css = await page.evaluate(async () => (await fetch(document.querySelector<HTMLLinkElement>('link[rel="stylesheet"]')!.href)).text());
  // Compared as numbers: a failure would otherwise print the whole stylesheet.
  expect(css.split(':dir(rtl)').length - 1, 'rules that test the direction').toBeGreaterThan(40);
  expect(css.split(':lang(').length - 1, 'rules that test the language').toBe(0);
});

test('a file name in a chip is in the order of its own text and stands at the start of the chip', async ({ page }) => {
  // Where the extension stands beside the name: a Hebrew one has it on the left in a right-to-left chip only.
  for (const [part, name, side] of [['rtl', 'latin', 'right'], ['rtl', 'hebrew', 'left'], ['ltr', 'latin', 'right'], ['ltr', 'hebrew', 'right']] as const) {
    const at = await page.locator(`#${part} .${name}`).evaluate((chip) => {
      const ink = (selector: string) => {
        const range = document.createRange();
        range.selectNodeContents(chip.querySelector(selector)!);
        return range.getBoundingClientRect();
      };
      const [stem, extension] = [ink('.void-file-chip-stem'), ink('.void-file-chip-extension')];
      const text = chip.querySelector('.void-file-chip-text')!.getBoundingClientRect();
      return {
        side: extension.left + extension.right > stem.left + stem.right ? 'right' : 'left',
        left: Math.min(stem.left, extension.left) - text.left,
        right: text.right - Math.max(stem.right, extension.right),
      };
    });
    expect(at.side, `${part} ${name}: the extension`).toBe(side);
    expect(Math.abs(part === 'rtl' ? at.right : at.left), `${part} ${name}: at the start`).toBeLessThan(1);
  }
});

test('a panel of a vertical navigation menu slides from the side it opens on', async ({ page }) => {
  for (const [part, sign] of PARTS) {
    const slide = await page.locator(`#${part} void-nav-menu-content`).evaluate((panel) => parseFloat(getComputedStyle(panel).translate));
    expect(Math.sign(slide), part).toBe(sign);
  }
});

test('the arrows of a carousel mirror, and its next slide comes into view', async ({ page }) => {
  await page.evaluate(() => document.documentElement.setAttribute('data-anim-speed', 'off'));
  for (const [part, sign] of PARTS) {
    for (const arrow of ['previous', 'next']) {
      const scale = await page.locator(`#${part} void-carousel-${arrow}`).evaluate((el) => getComputedStyle(el, '::before').scale);
      expect(scale, `${part} ${arrow}`).toBe(sign < 0 ? '-1 1' : 'none');
    }
    await page.locator(`#${part} void-carousel-next`).click();
    await settle(page);
    const off = await page.locator(`#${part} void-carousel`).evaluate((el) =>
      el.querySelectorAll('void-carousel-item')[1]!.getBoundingClientRect().left - el.querySelector('void-carousel-content')!.getBoundingClientRect().left);
    expect(Math.abs(off), `${part}: the second slide`).toBeLessThan(1);
  }
});

test('dir="auto" and a direction changed at run time are followed', async ({ page }) => {
  const dir = (selector: string) => page.locator(selector).evaluate((el) => getComputedStyle(el).getPropertyValue('--_void-dir').trim());
  expect(await dir('#auto void-switch')).toBe('-1');
  await page.evaluate(() => { document.getElementById('words')!.textContent = 'hello'; });
  expect(await dir('#auto void-switch')).not.toBe('-1');

  expect(await dir('#rtl void-nav-menu')).toBe('-1');
  await page.evaluate(() => { document.documentElement.dir = 'ltr'; });
  expect(await dir('#rtl void-nav-menu')).not.toBe('-1');
});
