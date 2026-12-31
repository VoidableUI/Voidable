// SPDX-License-Identifier: MIT
//
// The style guide's examples of "a button looks like a button" (docs/src/data/style-guide): every label under
// "Do" has a border or a fill, and no label under "Don't" has either, whatever the theme gives a button variant.
import { readFileSync } from 'node:fs';
import { test, expect, load, settle, type Page } from '../helpers/test';

const example = (kind: 'do' | 'dont') =>
  readFileSync(new URL(`../../../docs/src/data/style-guide/buttons-look-like-buttons.${kind}.html`, import.meta.url), 'utf8');

/** Each labelled button of the example, and whether anything draws a border or a fill for it. */
async function labels(page: Page, html: string): Promise<{ label: string; drawn: boolean }[]> {
  await load(page, '/blank');
  await page.evaluate((markup) => {
    document.documentElement.setAttribute('data-anim-speed', 'off');
    document.getElementById('root')!.innerHTML = markup;
  }, html);
  await settle(page);
  return page.evaluate(() => {
    const clear = (colour: string) => colour === 'transparent' || /[,/]\s*0\)$/.test(colour);
    const draws = (el: Element) =>
      [null, '::before', '::after'].some((pseudo) => {
        const s = getComputedStyle(el, pseudo);
        if (pseudo && s.content === 'none') return false;
        const border = (['Top', 'Right', 'Bottom', 'Left'] as const).some(
          (side) => parseFloat(s[`border${side}Width`]) > 0 && !clear(s[`border${side}Color`]),
        );
        return border || !clear(s.backgroundColor) || s.backgroundImage !== 'none' || s.boxShadow !== 'none';
      });
    const row = document.querySelector('#root > void-actions')!;
    return [...row.querySelectorAll('button, [role="button"]')]
      .filter((button) => button.textContent!.trim() && button.checkVisibility())
      .map((button) => {
        const parts = [button, ...button.querySelectorAll('*')];
        for (let el = button.parentElement!; el !== row; el = el.parentElement!) parts.push(el);
        return { label: button.textContent!.trim(), drawn: parts.some(draws) };
      });
  });
}

test('each label of the "do" example has a border or a fill', async ({ page }) => {
  expect(await labels(page, example('do'))).toEqual(['Edit', 'Share'].map((label) => ({ label, drawn: true })));
});

test('no label of the "don\'t" example has a border or a fill', async ({ page }) => {
  expect(await labels(page, example('dont'))).toEqual(['Edit', 'Share', 'Archive'].map((label) => ({ label, drawn: false })));
});
