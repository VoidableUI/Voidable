// SPDX-License-Identifier: MIT
//
// A heading the author writes in a title part, for the page's outline, looks as the title does without one: same size,
// weight and height, no margin. Every theme and skin, dark and light. The application's own CSS still wins.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { themes, skins } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { themes: string[]; skins: string[] };
const LOOKS = [{ theme: '', skin: '' }, ...themes.map((theme) => ({ theme, skin: '' })), ...skins.map((skin) => ({ theme: '', skin }))];
const LEVELS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

/** Each container with its title part; `%` is where the title's content goes. */
const TITLES: Record<string, string> = {
  card: '<void-card><void-card-header><void-card-title>%</void-card-title></void-card-header></void-card>',
  alert: '<void-alert><void-alert-title>%</void-alert-title><void-alert-description>Text</void-alert-description></void-alert>',
  banner: '<void-banner><void-banner-title>%</void-banner-title><void-banner-description>Text</void-banner-description></void-banner>',
  panel: '<void-panel><void-panel-header><void-panel-title>%</void-panel-title></void-panel-header></void-panel>',
};
const CONTENTS: Record<string, string> = { text: 'Ground network', link: '<a href="#x">Ground network</a>' };

const HTML = Object.entries(TITLES)
  .flatMap(([kind, markup]) =>
    Object.entries(CONTENTS).flatMap(([content, inner]) =>
      ['', ...LEVELS].map((level) => `<div data-case="${kind} ${content}" data-level="${level}">${markup.replace('%', level ? `<${level}>${inner}</${level}>` : inner)}</div>`),
    ),
  )
  .join('');

async function show(page: Page, { theme = '', skin = '', scheme = 'dark' }: { theme?: string; skin?: string; scheme?: string } = {}) {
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
    { html: HTML, theme, skin },
  );
  await settle(page);
}

/** The look of the text in every title, and the heights of the title and of its container. */
const looks = (page: Page) =>
  page.evaluate(() => {
    // Firefox reports the same height with another last digit at another place on the page.
    const height = (el: Element) => Math.round(el.getBoundingClientRect().height * 100) / 100;
    return [...document.querySelectorAll<HTMLElement>('[data-case]')].map((box) => {
      const container = box.firstElementChild!;
      const title = container.querySelector(`${container.localName}-title`)!;
      const style = getComputedStyle(title.querySelector('h1, h2, h3, h4, h5, h6') ?? title);
      return {
        name: box.dataset.case!,
        level: box.dataset.level!,
        look: {
          family: style.fontFamily,
          size: style.fontSize,
          weight: style.fontWeight,
          leading: style.lineHeight,
          tracking: style.letterSpacing,
          color: style.color,
          margin: style.margin,
          title: height(title),
          container: height(container),
        },
      };
    });
  });

for (const { theme, skin } of LOOKS) {
  for (const scheme of ['dark', 'light']) {
    test(`a heading in a title looks as the title does: ${theme || skin || 'default'}, ${scheme}`, async ({ page }) => {
      await show(page, { theme, skin, scheme });
      const all = await looks(page);
      expect(all).toHaveLength(Object.keys(TITLES).length * Object.keys(CONTENTS).length * (LEVELS.length + 1));
      const plain = new Map(all.filter((one) => !one.level).map((one) => [one.name, one.look]));
      for (const { name, level, look } of all) expect(look, `${name} ${level}`).toEqual(plain.get(name));
    });
  }
}

test("the application's own CSS for headings wins", async ({ page }) => {
  await show(page);
  await page.addStyleTag({ content: 'h3 { font-size: 40px; font-weight: 300; margin: 7px; }' });
  for (const one of (await looks(page)).filter(({ level }) => level === 'h3')) {
    expect(one.look, one.name).toMatchObject({ size: '40px', weight: '300', margin: '7px' });
  }
});
