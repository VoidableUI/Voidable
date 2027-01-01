// SPDX-License-Identifier: MIT
//
// The text of a filled tag can be read on every colour, in dark and light, and is that of a filled badge.
// lint:contrast checks the tokens; this checks that the tag uses them, and the colours the browser paints.
//
// The themes and skins come from the theme package's generated export list, so a new one is covered by itself.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { themes, skins } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { themes: string[]; skins: string[] };
const LOOKS = [
  { name: 'no theme attribute', attr: null, value: '', css: null },
  ...themes.map((t) => ({ name: `theme ${t}`, attr: 'data-void-theme', value: t, css: `themes/${t}.css` })),
  ...skins.map((s) => ({ name: `skin ${s}`, attr: 'data-void-skin', value: s, css: `skins/${s}.css` })),
];
const COLOURS = ['accent', 'error', 'warning', 'caution', 'success', 'info', 'notice', 'highlight'];

for (const look of LOOKS) {
  test(`the text of a filled tag has 4.5:1 and the colours of a filled badge (${look.name})`, async ({ page }, testInfo) => {
    await load(page, '/blank?theme=dark');
    if (look.css) await page.addStyleTag({ content: readFileSync(join(DIST, look.css), 'utf8') });
    await page.evaluate(({ look, colours }) => {
      // Off, so that a colour is read at its end and not on the way to it.
      document.documentElement.setAttribute('data-anim-speed', 'off');
      if (look.attr) document.documentElement.setAttribute(look.attr, look.value);
      const tags = document.createElement('void-tags-input');
      tags.setAttribute('variant', 'filled');
      tags.setAttribute('aria-label', 'Labels');
      tags.setAttribute('value', JSON.stringify(colours.map((color) => ({ text: color, color }))));
      document.getElementById('root')!.append(tags, ...colours.map((color) => {
        const badge = document.createElement('void-badge');
        if (color !== 'accent') badge.setAttribute('color', color);
        badge.textContent = color;
        return badge;
      }));
    }, { look, colours: COLOURS });

    for (const scheme of ['dark', 'light'] as const) {
      await page.evaluate((s) => document.documentElement.setAttribute('data-theme', s), scheme);
      await settle(page);
      const read = (selector: string) => page.locator(selector).evaluateAll((all) => {
        const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
        const rgb = (c: string) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data]; };
        const lum = (c: number[]) => { const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
        return all.map((el) => {
          const s = getComputedStyle(el);
          const [fill, ink] = [rgb(s.backgroundColor), rgb(s.color)];
          const [x, y] = [lum(fill), lum(ink)];
          return { name: el.textContent!.replace('×', '').trim(), fill: fill.join(' '), ink: ink.join(' '), ratio: Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100 };
        });
      });
      const tags = await read('.void-tags-input-tag');
      await testInfo.attach(`contrast-${scheme}`, { body: JSON.stringify(tags), contentType: 'application/json' });
      expect(tags.map((t) => t.name)).toEqual(COLOURS);
      // Opaque, so that the ratio is the one on the screen.
      expect(tags.filter((t) => !t.fill.endsWith(' 255') || !t.ink.endsWith(' 255')), scheme).toEqual([]);
      expect(tags.filter((t) => t.ratio < 4.5).map((t) => `${t.name}: ${t.ratio}:1`), scheme).toEqual([]);
      expect(tags, scheme).toEqual(await read('void-badge'));
    }
  });
}
