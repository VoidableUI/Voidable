// SPDX-License-Identifier: MIT
//
// The text of a card is as far from the top and the bottom edge as from the sides: the header with and
// without a second line, and the footer. With a line under the header or above the footer they keep their smaller
// padding, and the minimum height of the header centres its text. Tokens decide whether there is a line.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const RULED = '--void-card-header-rule: 2px solid red; --void-card-footer-rule: 2px solid red';
const UNRULED = '--void-card-header-rule: none; --void-card-footer-rule: none';

interface Options {
  second?: boolean;
  attrs?: string;
  before?: string;
  after?: string;
  title?: string;
}

const card = ({ second = true, attrs = '', before = '', after = '', title = 'Title' }: Options = {}) =>
  `<void-card ${attrs}><void-card-header>${before}<void-card-title>${title}</void-card-title>${after}${second ? '<void-card-description>A second line.</void-card-description>' : ''}</void-card-header>` +
  '<void-card-body><p>Text.</p></void-card-body><void-card-footer><void-tag size="sm">Radio</void-tag></void-card-footer></void-card>';

async function show(page: Page, html: string, { skin = '', minified = false } = {}) {
  await load(page, '/blank');
  if (minified) await page.addStyleTag({ path: join(DIST, 'void.min.css') });
  if (skin) await page.addStyleTag({ path: join(DIST, `skins/${skin}.css`) });
  await page.evaluate(([html, skin]) => {
    if (skin) document.documentElement.setAttribute('data-void-skin', skin);
    document.getElementById('root')!.innerHTML = html!;
  }, [html, skin]);
  await settle(page);
}

/** For each card, the room between its edge (inside the border) and the title, the tag and the title's start. */
const measure = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('void-card')].map((card) => {
      const box = card.getBoundingClientRect();
      const border = parseFloat(getComputedStyle(card).borderTopWidth);
      const title = card.querySelector('void-card-title')!.getBoundingClientRect();
      const tag = card.querySelector('void-tag')!.getBoundingClientRect();
      const header = card.querySelector('void-card-header')!;
      return {
        title: title.height,
        top: title.top - box.top - border,
        side: tag.left - box.left - border,
        bottom: box.bottom - border - tag.bottom,
        header: header.getBoundingClientRect().height,
        below: header.getBoundingClientRect().bottom - title.bottom,
        headerTop: parseFloat(getComputedStyle(header).paddingTop),
      };
    }),
  );

for (const skin of ['', 'loft', 'slab']) {
  const look = skin || 'the default look';
  // Slab draws both lines by itself.
  const ruledByItself = skin === 'slab';

  for (const [name, style, ruled] of [
    ['as it comes', '', ruledByItself],
    ['with lines set', RULED, true],
    ['with the lines set to none', UNRULED, false],
    ['with the lines set to 0', '--void-card-header-rule: 0; --void-card-footer-rule: 0', false],
    ['with the lines set to 0px', '--void-card-header-rule: 0px; --void-card-footer-rule: 0px', false],
  ] as const) {
    test(`${look}, ${name}: the space at the top and the bottom of a card`, async ({ page }) => {
      await show(page, card({ attrs: `style="${style}"` }) + card({ second: false, attrs: `style="${style}"` }), { skin });
      const [two, one] = await measure(page);
      expect(two!.side, 'the side').toBeGreaterThan(12);
      expect(two!.top, 'above a title with a second line').toBeCloseTo(ruled ? 8 : two!.side, 0);
      expect(two!.bottom, 'below the footer').toBeCloseTo(ruled ? 12 : two!.side, 0);
      // Ruled, the middle of a header of 44px (40px in Slab), line included. Below the title it is the same without a line.
      const height = skin === 'slab' ? 40 : 44;
      const line = ruled ? 2 : 0;
      const middle = (height - line - one!.title) / 2;
      expect(one!.top, 'above a title alone').toBeCloseTo(ruled ? middle : one!.side, 0);
      expect(Math.abs(one!.below - line - middle), 'below a title alone').toBeLessThanOrEqual(1);
      if (ruled) expect(one!.header).toBeCloseTo(height, 0);
      expect(one!.bottom, 'below the footer, a title alone').toBeCloseTo(two!.bottom, 0);
    });
  }
}

test('the minified stylesheet does the same', async ({ page }) => {
  await show(page, card() + card({ attrs: `style="${RULED}"` }), { minified: true });
  const [plain, ruled] = await measure(page);
  expect(plain!.top).toBeCloseTo(plain!.side, 0);
  expect(plain!.bottom).toBeCloseTo(plain!.side, 0);
  expect(ruled!.top).toBeCloseTo(8, 0);
  expect(ruled!.bottom).toBeCloseTo(12, 0);
});

test('in a shadow root of a page with an older theme a card keeps the padding it has with a line', async ({ page }) => {
  // A stylesheet in a shadow root registers no property, and here the page does not either.
  await page.goto('about:blank');
  const css = readFileSync(join(DIST, 'void.css'), 'utf8');
  const look = await page.evaluate(([css, html]) => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = host.attachShadow({ mode: 'open' });
    // The tokens are declared on :root, which a shadow root does not match.
    root.innerHTML = `<style>${css}</style><div data-void-theme="void">${html}</div>`;
    const tokens = document.createElement('style');
    tokens.textContent = css!.replace(/@property --_void-card-[^}]*}/g, '');
    document.head.append(tokens);
    const header = getComputedStyle(root.querySelector('void-card-header')!);
    const footer = getComputedStyle(root.querySelector('void-card-footer')!);
    return { top: header.paddingTop, height: header.minHeight, bottom: footer.paddingBottom };
  }, [css, card()]);
  expect(look).toEqual({ top: '8px', height: '44px', bottom: '12px' });
});

test('the padding attribute and the padding token set the top and the bottom too', async ({ page }) => {
  const all = ['padding="sm"', 'padding="none"', 'padding="md"', 'padding="lg"', 'style="--void-card-padding: 28px"'];
  await show(page, all.map((attrs) => card({ attrs })).join(''));
  const cards = await measure(page);
  expect(cards.map((c) => Math.round(c.side))).toEqual([12, 20, 20, 32, 28]);
  for (const [i, c] of cards.entries()) {
    expect(c.top, `top, ${all[i]}`).toBeCloseTo(c.side, 0);
    expect(c.bottom, `bottom, ${all[i]}`).toBeCloseTo(c.side, 0);
  }
});

test('a line set for the whole page or on a wrapper counts as one', async ({ page }) => {
  await show(page, `<div style="${RULED}">${card()}</div>`);
  const [c] = await measure(page);
  expect(c!.top).toBeCloseTo(8, 0);
  expect(c!.bottom).toBeCloseTo(12, 0);
});

for (const attrs of ['', 'padding="sm"', 'padding="none"', 'padding="lg"']) {
  test(`the titles of a row start at the same height${attrs && `, ${attrs}`}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const row = [
      card({ attrs, second: false }),
      card({ attrs }),
      card({ attrs, second: false, after: '<void-badge>New</void-badge>' }),
      card({ attrs, after: '<void-badge>New</void-badge>' }),
      card({ attrs, second: false, title: '<a href="#x">Title</a>' }),
      card({ attrs, second: false, after: '<void-button size="sm">Open</void-button>' }),
    ];
    await show(page, `<void-card-grid style="--void-card-grid-min: 10rem">${row.join('')}</void-card-grid>`);
    const cards = await measure(page);
    const button = cards.pop()!;
    for (const c of cards) expect(Math.abs(c.top - c.side)).toBeLessThanOrEqual(1);
    // A small button is taller than the title, which stands on its baseline.
    expect(button.top - button.side).toBeGreaterThanOrEqual(0);
    expect(button.top - button.side).toBeLessThanOrEqual(4);
    expect(Math.abs(cards[0]!.below - (44 - cards[0]!.title) / 2), 'below a title alone').toBeLessThanOrEqual(1);
  });
}

test('a header with an avatar, a badge or a button, and a linked card', async ({ page }) => {
  await show(page, [
    card({ before: '<void-avatar shape="square" initials="PP"></void-avatar>' }),
    card({ before: '<void-avatar shape="square" initials="PP"></void-avatar>', attrs: `style="${RULED}"` }),
    card({ after: '<void-badge>New</void-badge>' }),
    card({ after: '<void-button size="sm">Open</void-button>' }),
    card({ title: '<a href="#x">Title</a>' }),
  ].join(''));
  const [avatar, avatarRuled, badge, button, linked] = await measure(page);
  // A header with an avatar has the card's padding with and without a line, as before.
  for (const c of [avatar!, avatarRuled!, badge!, button!, linked!]) expect(c.headerTop).toBe(20);
  expect(linked!.top).toBeCloseTo(linked!.side, 0);
});

test('nothing moves in a scrollable card when its lines come', async ({ page }) => {
  await show(page, card({ attrs: 'scrollable' }));
  const [before] = await measure(page);
  await page.evaluate(() => document.querySelector('void-card')!.setAttribute('data-overflowing', ''));
  const [after] = await measure(page);
  expect(after!.top).toBe(before!.top);
  expect(after!.bottom).toBe(before!.bottom);
  expect(after!.header).toBe(before!.header);
});

for (const skin of ['', 'loft', 'slab']) {
  test(`${skin || 'the default look'}: a card that is only a header has the same space above and below it, and no line`, async ({ page }) => {
    const header = (second: string) => `<void-card-header><void-card-title>Title</void-card-title>${second}</void-card-header>`;
    const two = header('<void-card-description>A second line.</void-card-description>');
    await show(page, `<void-card>${two}</void-card><void-card style="${RULED}">${two}</void-card><void-card><form>${two}</form></void-card><void-card>${header('')}</void-card>`, { skin });
    const headers = await page.evaluate(() =>
      [...document.querySelectorAll('void-card-header')].map((el) => {
        const { paddingTop, paddingBottom, paddingLeft, borderBottomWidth } = getComputedStyle(el);
        return { paddingTop, paddingBottom, paddingLeft, borderBottomWidth, height: el.getBoundingClientRect().height };
      }),
    );
    for (const h of headers) {
      expect(h.paddingTop).toBe(h.paddingLeft);
      expect(h.paddingBottom).toBe(h.paddingLeft);
      expect(h.borderBottomWidth).toBe('0px');
    }
  });
}
