// SPDX-License-Identifier: MIT
//
// The footers of the cards in one row of a card grid share their bottom edge, however long the text above them is
// and also with a form around the parts. A scrollable card and a card outside a grid keep their own layout.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');

const LONG = 'Wind, rain and snow at each station, with a warning before an antenna has to be stowed, and a list of the stations that are closed today.';
const header = (text = 'Short.') => `<void-card-header><void-card-title>Title</void-card-title><void-card-description>${text}</void-card-description></void-card-header>`;
const body = (text = 'Short.') => `<void-card-body><p>${text}</p></void-card-body>`;
const FOOTER = '<void-card-footer><void-tag size="sm">Radio</void-tag></void-card-footer>';
const card = (id: string, html: string, attrs = '') => `<void-card id="${id}" ${attrs}>${html}</void-card>`;

async function mount(page: Page, html: string, { skin = '', width = 1440 } = {}) {
  await page.setViewportSize({ width, height: 900 });
  await load(page, '/blank');
  if (skin) await page.addStyleTag({ path: join(ROOT, `packages/theme/dist/skins/${skin}.css`) });
  await page.evaluate(([html, skin]) => {
    if (skin) document.documentElement.setAttribute('data-void-skin', skin);
    document.body.innerHTML = html!;
  }, [html, skin]);
  await settle(page);
}

/** Each card's top, its footer's edges, the room below the footer and the room above it. */
const measure = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('void-card')].map((card) => {
      const footer = card.querySelector('void-card-footer')!;
      const [c, f] = [card.getBoundingClientRect(), footer.getBoundingClientRect()];
      const inner = c.bottom - parseFloat(getComputedStyle(card).borderBottomWidth);
      return {
        id: card.id,
        top: Math.round(c.top),
        footerTop: f.top,
        footerBottom: f.bottom,
        below: inner - f.bottom,
        gap: f.top - (footer.previousElementSibling?.getBoundingClientRect().bottom ?? c.top),
      };
    }),
  );

const ROW = [
  card('body', header() + body() + FOOTER),
  card('long-body', header() + body(LONG) + FOOTER),
  card('no-body', header() + FOOTER),
  card('long-header', header(LONG + LONG) + body() + FOOTER),
  card('form', `<form>${header()}${body()}${FOOTER}</form>`),
  card('form-footer-outside', `${header()}<form>${body()}</form>${FOOTER}`),
].join('');

for (const skin of ['', 'slab']) {
  test(`the footers of a row share their bottom edge${skin && `, in ${skin}`}`, async ({ page }) => {
    await mount(page, `<void-card-grid style="--void-card-grid-min: 10rem">${ROW}</void-card-grid>`, { skin });
    const cards = await measure(page);
    expect(new Set(cards.map((c) => c.top)).size, 'one row').toBe(1);
    for (const c of cards) {
      expect(c.below, c.id).toBeCloseTo(0, 0);
      expect(c.footerBottom, c.id).toBeCloseTo(cards[0]!.footerBottom, 0);
      expect(c.footerTop, c.id).toBeCloseTo(cards[0]!.footerTop, 0);
    }
  });
}

test('a scrollable card and a card outside a grid stay as they are', async ({ page }) => {
  const tall = 'style="min-height: 30rem"';
  await mount(page, `<void-card-grid>${card('scrollable', header() + FOOTER, 'scrollable')}${card('neighbor', header(LONG + LONG) + FOOTER)}</void-card-grid>
    ${card('single', header() + FOOTER, tall)}${card('single-body', header() + body() + FOOTER, tall)}`, { skin: 'slab', width: 700 });
  const cards = Object.fromEntries((await measure(page)).map((c) => [c.id, c]));
  for (const id of ['scrollable', 'single', 'single-body']) {
    expect(cards[id]!.gap, id).toBeCloseTo(0, 0);
    expect(cards[id]!.below, id).toBeGreaterThan(20);
  }
  expect(cards.neighbor!.below).toBeCloseTo(0, 0);
});

test('a card of edge-to-edge media without a footer keeps its box in a row with footers', async ({ page }) => {
  const media = card('media', '<void-card-body><div id="picture" style="height: 6rem"></div></void-card-body>', 'padding="none"');
  await mount(page, `<void-card-grid>${media}${card('tall', header(LONG + LONG) + FOOTER)}</void-card-grid>`);
  const [box, picture, tall] = await Promise.all(['#media', '#picture', '#tall'].map((s) => page.locator(s).boundingBox()));
  expect(picture!.y).toBeCloseTo(box!.y + 1, 0);
  expect(picture!.height).toBeCloseTo(96, 0);
  expect(box!.height).toBeCloseTo(tall!.height, 0);
});

test('the tags of the catalog page line up in each row', async ({ page }) => {
  await mount(page, readFileSync(join(ROOT, 'packages/storybook/stories/reference/catalog.html'), 'utf8').replace(/ src="\/media\/[^"]*"/g, ''));
  const cards = await measure(page);
  const tops = [...new Set(cards.map((c) => c.top))];
  expect(cards).toHaveLength(6);
  expect(tops).toHaveLength(2);
  for (const top of tops) {
    const row = cards.filter((c) => c.top === top);
    for (const c of row) expect(c.footerBottom).toBeCloseTo(row[0]!.footerBottom, 0);
  }
});
