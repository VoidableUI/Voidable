// SPDX-License-Identifier: MIT
//
// `<void-button variant="inverse">`: solid in the text colour with the page's colour on it, for a button that closes
// something. The colours are read from a screenshot, so they are what a person sees.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Locator, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const SCHEMES = ['dark', 'light'] as const;
const COLORS = ['error', 'warning', 'caution', 'success', 'info', 'notice', 'highlight'];
const SIZES = ['sm', 'md', 'lg'];
const ICON = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 8h12"/></svg>';

type RGB = [number, number, number];

/** A page in a theme with a main colour. */
async function open(page: Page, scheme: string, html: string): Promise<void> {
  await load(page, `/blank?theme=${scheme}`);
  await page.addStyleTag({ content: readFileSync(join(DIST, 'themes/aurora.css'), 'utf8') });
  await page.evaluate((html) => {
    const root = document.documentElement;
    root.setAttribute('data-anim-speed', 'off');
    root.setAttribute('data-void-theme', 'aurora');
    document.getElementById('root')!.innerHTML = html;
  }, html);
  await settle(page);
  await page.mouse.move(0, 0);
}

/** The painted fill, read beside the left edge at half height, where no label is. */
async function fill(page: Page, button: Locator): Promise<RGB> {
  const png = (await button.screenshot()).toString('base64');
  return page.evaluate(async (src) => {
    const image = new Image();
    image.src = `data:image/png;base64,${src}`;
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    return [...ctx.getImageData(5, Math.floor(image.height / 2), 1, 1).data].slice(0, 3) as [number, number, number];
  }, png);
}

/** Computed colours as sRGB, and whether they are opaque. */
const colours = (button: Locator) =>
  button.evaluate((el) => {
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
    const read = (value: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = value;
      ctx.fillRect(0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data];
    };
    const probe = document.createElement('span');
    el.parentElement!.append(probe);
    const token = (name: string) => {
      probe.style.color = `var(${name})`;
      return read(getComputedStyle(probe).color);
    };
    const cs = getComputedStyle(el);
    const inner = el.querySelector('a');
    const out = {
      fill: read(cs.backgroundColor),
      label: read(cs.color),
      link: inner ? read(getComputedStyle(inner).color) : null,
      text: token('--void-color-text'),
      page: token('--void-color-page'),
    };
    probe.remove();
    return out;
  });

const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.slice(0, 3).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};
const near = (a: number[], b: number[], within = 3) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]!) <= within);

const PLACES = `
  <section data-place="page"><void-button variant="inverse">Close</void-button></section>
  <section data-place="media"><void-media><void-media-content><void-button variant="inverse">Close</void-button></void-media-content></void-media></section>
  <section data-place="glass"><void-glass><void-button variant="inverse">Close</void-button></void-glass></section>
  <section data-place="glass on media"><void-media><void-media-content><void-glass><void-button variant="inverse">Close</void-button></void-glass></void-media-content></void-media></section>
  <section data-place="link"><void-button variant="inverse"><a href="#a">Close</a></void-button></section>
  <section data-place="filled"><void-button variant="filled">Save</void-button></section>`;

for (const scheme of SCHEMES) {
  test(`InverseIsTheTextColour: the text colour, opaque, with the page's colour on it (${scheme})`, async ({ page }) => {
    await open(page, scheme, PLACES);
    for (const place of ['page', 'media', 'glass', 'glass on media', 'link']) {
      const button = page.locator(`[data-place="${place}"] void-button`);
      const c = await colours(button);
      expect(c.fill[3], `${place}: the fill is opaque`).toBe(255);
      expect(c.label[3], `${place}: the label is opaque`).toBe(255);
      expect(near(c.fill, c.text), `${place}: fill ${c.fill} is the text colour ${c.text}`).toBe(true);
      expect(near(c.label, c.page), `${place}: label ${c.label} is the page's colour ${c.page}`).toBe(true);
      if (c.link) expect(c.link, `${place}: the link has the colour of the label`).toEqual(c.label);
      expect(ratio(c.fill, c.label), `${place}: contrast`).toBeGreaterThanOrEqual(4.5);
      const painted = await fill(page, button);
      expect(near(painted, c.text), `${place}: painted ${painted}, the text colour is ${c.text}`).toBe(true);
      // Over a picture everything is light in both schemes.
      const light = scheme === 'dark' || place.includes('media');
      expect(luminance(painted), `${place}: ${light ? 'light' : 'dark'}`)[light ? 'toBeGreaterThan' : 'toBeLessThan'](light ? 0.8 : 0.05);
    }
    const main = await fill(page, page.locator('[data-place="filled"] void-button'));
    expect(near(main, await fill(page, page.locator('[data-place="page"] void-button')), 20), 'unlike the filled button in this theme').toBe(false);
  });

  test(`InverseIsTheTextColour: solid under a translucent text colour (${scheme})`, async ({ page }) => {
    await open(page, scheme, `<div style="--void-color-text: rgb(120 130 140 / 0.5)"><void-button variant="inverse">Close</void-button></div>`);
    expect((await colours(page.locator('void-button'))).fill[3]).toBe(255);
  });

  test(`InverseIgnoresColor: every colour draws the same button (${scheme})`, async ({ page }) => {
    const button = (attrs: string) => `<void-button variant="inverse" ${attrs}>Close</void-button>`;
    const states = ['', 'disabled', 'aria-disabled="true"'];
    await open(page, scheme, states.map((s) => `<p>${['default', ...COLORS].map((c) => button(`color="${c}" ${s}`)).join(' ')}</p>`).join(''));
    const look = (b: Locator) =>
      b.evaluate((el) => {
        const cs = getComputedStyle(el);
        return [cs.backgroundColor, cs.color, cs.borderTopColor, cs.boxShadow, cs.opacity];
      });
    for (const [i, state] of states.entries()) {
      const row = page.locator('p').nth(i).locator('void-button');
      const plain = await look(row.first());
      for (const [n, color] of COLORS.entries()) expect(await look(row.nth(n + 1)), `${color} ${state}`).toEqual(plain);
    }
    const row = page.locator('p').first().locator('void-button');
    await row.first().hover();
    const hovered = await look(row.first());
    await row.nth(1).hover();
    expect(await look(row.nth(1)), 'hovered').toEqual(hovered);
    expect(hovered[4], 'the hover of a filled button').toBe('0.9');
  });
}

test('InverseLinesUpWithOtherButtons: one height, top, padding and radius at every size', async ({ page }) => {
  const row = (size: string) =>
    `<void-actions data-size="${size}">${['outline', 'filled', 'inverse'].map((v) => `<void-button size="${size}" variant="${v}">Close</void-button>`).join('')}<void-button size="${size}" variant="inverse"><a href="#a">Close</a></void-button><void-button size="${size}" variant="ghost" aria-label="More">${ICON}</void-button></void-actions>`;
  await open(page, 'dark', SIZES.map(row).join(''));
  for (const size of SIZES) {
    const boxes = await page.locator(`[data-size="${size}"] void-button`).evaluateAll((all) =>
      all.map((b) => {
        const r = b.getBoundingClientRect();
        return { top: r.top, height: r.height, width: Math.round(r.width * 10) / 10, radius: getComputedStyle(b).borderTopLeftRadius };
      }),
    );
    const [outline, filled, inverse, link, icon] = boxes;
    expect(inverse, `${size}: the box of an outline button`).toEqual(outline);
    expect(inverse, `${size}: the box of a filled button`).toEqual(filled);
    expect(link!.height, `${size}: as a link`).toBe(outline!.height);
    expect(link!.width, `${size}: as a link`).toBeCloseTo(outline!.width, 1);
    expect(icon!.top, `${size}: an icon button beside it`).toBe(inverse!.top);
    expect(icon!.height, `${size}: an icon button beside it`).toBe(inverse!.height);
  }
});

test('InverseInForcedColours: it has the edge every button has, like a filled one', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium emulates forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  const pair = (attrs: string) => ['filled', 'inverse'].map((v) => `<void-button variant="${v}" ${attrs}>Close</void-button>`).join('');
  await open(page, 'dark', ['', 'disabled'].map((s) => `<p>${pair(s)}</p>`).join(''));
  for (const i of [0, 1]) {
    const looks = await page.locator('p').nth(i).locator('void-button').evaluateAll((all) =>
      all.map((b) => {
        const cs = getComputedStyle(b);
        return [cs.backgroundColor, cs.color, cs.borderTopColor, cs.borderTopWidth, cs.opacity];
      }),
    );
    expect(looks[1]).toEqual(looks[0]);
  }
});
