// SPDX-License-Identifier: MIT
//
// Fields in a void-split that has become one column stand as far apart as the other fields of the form, whatever
// the form is written in. Side by side they keep the column gap, and a split of anything else keeps its gap.
import { test, expect, load, settle, type Page } from '../helpers/test';

const field = (label: string, more = '', attr = '') =>
  `<void-field label="${label}" ${attr}><void-input name="${label}"></void-input>${more}</void-field>`;
const split = (a: string, b: string) => `<void-split>${a}${b}</void-split>`;

/** A split at the start, in the middle and at the end, with a helper text and an error beside and around them. */
const FIELDS = [
  split(field('a', '<void-field-helper>Helper text.</void-field-helper>'), field('b')),
  field('c', '', 'error="Not valid."'),
  split(field('d'), field('e', '', 'error="Already used."')),
  field('f', '<void-field-helper>Helper text.</void-field-helper>'),
  split(field('g'), field('h')),
].join('');
const SPLITS = split(field('a'), field('b')) + split(field('c'), field('d')) + field('e');

const page_ = (inner: string) => `<main><void-page>${inner}</void-page></main>`;

/** Each way to write a form, and the token of the gap it has between its fields. */
const FORMS: Record<string, [wrap: (fields: string) => string, gap: string]> = {
  'a page': [page_, '--void-gap-group'],
  'a form on a page': [(f) => page_(`<form>${f}</form>`), '--void-gap-group'],
  'a section': [(f) => page_(`<form><void-section><h2>Head</h2>${f}</void-section></form>`), '--void-gap-inside'],
  'a section, gap="stack"': [(f) => page_(`<form><void-section gap="stack">${f}</void-section></form>`), '--void-gap-stack'],
  'a section, head="side"': [(f) => page_(`<form><void-section head="side" gap="stack"><h2>Head</h2>${f}</void-section></form>`), '--void-gap-stack'],
  'a stack': [(f) => page_(`<void-stack>${f}</void-stack>`), '--void-gap-inside'],
  'a stack, gap="tight"': [(f) => page_(`<void-stack gap="tight">${f}</void-stack>`), '--void-gap-tight'],
  'a fieldset': [(f) => page_(`<void-fieldset><fieldset><legend>Legend</legend>${f}</fieldset></void-fieldset>`), '--void-gap-stack'],
  'a card': [(f) => page_(`<void-card><void-card-body>${f}</void-card-body></void-card>`), '--void-gap-inside'],
};

async function mount(page: Page, width: number, html: string): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await load(page, '/blank');
  await page.evaluate((html) => { document.body.innerHTML = html; }, html);
  await settle(page);
}

const px = (page: Page, token: string) =>
  page.evaluate((token) => {
    const probe = document.createElement('div');
    probe.style.cssText = `position:absolute;width:var(${token})`;
    document.body.append(probe);
    const { width } = probe.getBoundingClientRect();
    probe.remove();
    return width;
  }, token);

/** The distances between elements that follow each other down the page. */
const distances = (page: Page, selector: string) =>
  page.evaluate((selector) => {
    const r = [...document.querySelectorAll(selector)].map((el) => el.getBoundingClientRect());
    return r.slice(1).map((next, i) => next.top - r[i].bottom);
  }, selector);

const columnGap = (page: Page) =>
  page.evaluate(() => {
    const [a, b] = [...document.querySelectorAll('void-split > *')].map((el) => el.getBoundingClientRect());
    return b.left - a.right;
  });

function expectAll(actual: number[], count: number, gap: number) {
  expect(actual).toHaveLength(count);
  for (const d of actual) expect(Math.abs(d - gap), `${actual} should all be ${gap}`).toBeLessThan(0.6);
}

for (const [name, [wrap, token]] of Object.entries(FORMS)) {
  test(`stacked, in ${name}: one gap between all fields`, async ({ page }) => {
    await mount(page, 390, wrap(FIELDS));
    const gap = await px(page, token);
    expect(gap).toBeGreaterThan(0);
    expectAll(await distances(page, 'void-field'), 7, gap);

    await mount(page, 390, wrap(SPLITS));
    expectAll(await distances(page, 'void-field'), 4, gap);
  });

  test(`side by side, in ${name}: the column gap stays`, async ({ page }) => {
    await mount(page, 1440, wrap(FIELDS));
    expectAll([await columnGap(page)], 1, await px(page, '--void-gap-group'));
    expectAll(await distances(page, 'void-split, :not(void-split) > void-field'), 4, await px(page, token));
  });
}

test('a stacked split of cards, sections or stacks keeps the group gap', async ({ page }) => {
  const pairs = ['void-card', 'void-section', 'void-stack'].map((tag) => split(...[1, 2].map(() => `<${tag}>${field('x')}</${tag}>`) as [string, string]));
  for (const pair of pairs) {
    await mount(page, 390, page_(`<void-section>${pair}</void-section>`));
    expectAll(await distances(page, 'void-split > *'), 1, await px(page, '--void-gap-group'));
  }
});

test('splits of cards that follow each other on a page stay a section apart', async ({ page }) => {
  const cards = split('<void-card>1</void-card>', '<void-card>2</void-card>');
  await mount(page, 390, page_(cards + cards));
  expectAll(await distances(page, 'void-split'), 1, await px(page, '--void-gap-section'));
});
