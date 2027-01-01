// SPDX-License-Identifier: MIT
//
// A page head has no line under it, and one gap between it and the content: the page's own. --void-page-head-rule
// draws the line, with space above it. The Slab skin sets it.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { themes } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { themes: string[] };
const LOOKS = [{ theme: '', skin: '' }, ...themes.map((theme) => ({ theme, skin: '' })), { theme: '', skin: 'loft' }, { theme: '', skin: 'slab' }];

const ACTIONS = '<void-actions><void-button>Export</void-button><void-button variant="filled">Add</void-button></void-actions>';
const HEADS = {
  title: '<h1>Stations</h1>',
  buttons: `<h1>Stations</h1>${ACTIONS}`,
  description: `<h1>Stations</h1><p>Forty-four stations on six continents.</p>${ACTIONS}`,
};
const NEXT = {
  section: '<void-section data-next><void-section-head><h2>Passes</h2></void-section-head><p>Text</p></void-section>',
  tabs: '<void-tabs data-next value="a"><void-tabs-list><void-tabs-trigger value="a">One</void-tabs-trigger></void-tabs-list><void-tabs-content value="a">Text</void-tabs-content></void-tabs>',
  toolbar: '<void-toolbar data-next><void-button>Filter</void-button></void-toolbar>',
  figures: '<void-figures data-next><void-figure><span data-void-type="label">Online</span><span data-void-type="value">41</span></void-figure></void-figures>',
};

async function show(page: Page, { theme = '', skin = '', scheme = 'dark', head = HEADS.description, next = NEXT.section, style = '', flush = false }) {
  await load(page, `/blank?theme=${scheme}`);
  if (theme) await page.addStyleTag({ path: join(DIST, `themes/${theme}.css`) });
  if (skin) await page.addStyleTag({ path: join(DIST, `skins/${skin}.css`) });
  await page.evaluate(
    ({ html, theme, skin }) => {
      const root = document.documentElement;
      root.setAttribute('data-anim-speed', 'off');
      if (theme) root.setAttribute('data-void-theme', theme);
      if (skin) root.setAttribute('data-void-skin', skin);
      document.getElementById('root')!.innerHTML = html;
    },
    { html: `<void-page><void-page-head ${flush ? 'flush' : ''} style="${style}">${head}</void-page-head>${next}</void-page>`, theme, skin },
  );
  await settle(page);
}

/** The line, the space between the text and the end of the head, and the space from there to what follows. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const head = document.querySelector('void-page-head')!;
    const cs = getComputedStyle(head);
    const line = parseFloat(cs.borderBottomWidth);
    const end = head.getBoundingClientRect().bottom;
    const text = Math.max(...[...head.children].map((el) => el.getBoundingClientRect().bottom));
    const round = (n: number) => Math.round(n * 10) / 10;
    return {
      line,
      seen: line > 0 && cs.borderBottomStyle !== 'none' && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(cs.borderBottomColor),
      above: round(end - line - text),
      below: round(document.querySelector('[data-next]')!.getBoundingClientRect().top - end),
      gap: round(parseFloat(getComputedStyle(document.querySelector('void-page')!).rowGap)),
    };
  });

for (const { theme, skin } of LOOKS) {
  for (const scheme of ['dark', 'light']) {
    test(`PageTitleHasNoLine: ${theme || skin || 'default'} ${scheme}`, async ({ page }) => {
      const look = { theme, skin, scheme };
      await show(page, look);
      const rest = await measure(page);
      expect(rest.below).toBeCloseTo(rest.gap, 0);
      if (skin === 'slab') {
        expect(rest).toMatchObject({ line: 2, seen: true });
        expect(rest.above).toBeGreaterThan(8);
      } else {
        expect(rest).toMatchObject({ seen: false, above: 0 });
      }

      await show(page, { ...look, style: '--void-page-head-rule: 3px solid red' });
      const ruled = await measure(page);
      expect(ruled).toMatchObject({ line: 3, seen: true });
      // Loft sets the space to 0 itself.
      if (skin !== 'loft') expect(ruled.above).toBeGreaterThan(8);

      await show(page, { ...look, style: '--void-page-head-rule: 3px solid red', flush: true });
      expect(await measure(page)).toMatchObject({ line: 0, above: 0 });
    });
  }
}

for (const width of [1440, 390]) {
  for (const [name, head] of Object.entries(HEADS)) {
    for (const [after, next] of Object.entries(NEXT)) {
      test(`one gap under a head with ${name}, then ${after}, at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await show(page, { head, next });
        const { above, below, gap } = await measure(page);
        expect(above).toBe(0);
        expect(below).toBeCloseTo(gap, 0);
      });
    }
  }
}

test('--void-page-head-padding is the space, with a line and without', async ({ page }) => {
  await show(page, { style: '--void-page-head-padding: 30px' });
  expect(await measure(page)).toMatchObject({ line: 0, above: 30 });
  await show(page, { style: '--void-page-head-padding: 30px; --void-page-head-rule: 1px solid red' });
  expect(await measure(page)).toMatchObject({ line: 1, above: 30 });
});

test('a section head has no line, and a divided section keeps its line', async ({ page }) => {
  const widths = () => page.evaluate(() => [...document.querySelectorAll('void-section-head')].map((el) => getComputedStyle(el).borderBottomWidth));
  await show(page, { next: `${NEXT.section}${NEXT.section.replace('<void-section ', '<void-section divided ')}` });
  expect(await widths()).toEqual(['0px', '1px']);
});
