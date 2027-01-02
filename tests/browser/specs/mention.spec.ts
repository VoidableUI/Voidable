// SPDX-License-Identifier: MIT
//
// Real-browser checks for the CSS-only <void-mention>: one look for plain text, a button and a link, no change to the
// line it stands in, long names, and text that can be read everywhere, also in a selected row that inverts the page.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Locator, type Page } from '../helpers/test';
import { addAxe } from '../helpers/axe';

const FORMS = {
  text: (name: string, attrs = '') => `<void-mention ${attrs}>${name}</void-mention>`,
  button: (name: string, attrs = '') => `<void-mention ${attrs}><button type="button">${name}</button></void-mention>`,
  link: (name: string, attrs = '') => `<void-mention ${attrs}><a href="#mara">${name}</a></void-mention>`,
  card: (name: string, attrs = '') => `<void-hover-card><void-hover-card-trigger><void-mention ${attrs}><button type="button">${name}</button></void-mention></void-hover-card-trigger><void-hover-card-content>Mara</void-hover-card-content></void-hover-card>`,
} as const;
type Form = keyof typeof FORMS;

const DIST = fileURLToPath(new URL('../../../packages/theme/dist/', import.meta.url));

/** The page has the theme only: the skins and the named themes are files of their own. */
const style = (page: Page, file: string) => page.addStyleTag({ content: readFileSync(join(DIST, `${file}.css`), 'utf8') });

async function mount(page: Page, html: string, root: Record<string, string> = {}): Promise<void> {
  await page.evaluate(([markup, attrs]) => {
    for (const [k, v] of Object.entries(attrs)) document.documentElement.setAttribute(k, v);
    document.querySelector('main')!.innerHTML = markup;
  }, [html, root] as const);
  await settle(page);
}

/** The contrast of the text of each element with what is drawn behind it, every translucent layer included. */
const contrasts = (l: Locator) => l.evaluateAll((els) => {
  const g = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
  const lum = (rgb: number[]) => {
    const [r, gr, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * gr + 0.0722 * b;
  };
  return els.map((el) => {
    const layers: string[] = [];
    for (let e: Element | null = el; e; e = e.parentElement) layers.unshift(getComputedStyle(e).backgroundColor);
    g.fillStyle = 'white';
    g.fillRect(0, 0, 1, 1);
    for (const c of layers) { g.fillStyle = c; g.fillRect(0, 0, 1, 1); }
    const under = lum([...g.getImageData(0, 0, 1, 1).data].slice(0, 3));
    g.fillStyle = getComputedStyle(el).color;
    g.fillRect(0, 0, 1, 1);
    const ink = lum([...g.getImageData(0, 0, 1, 1).data].slice(0, 3));
    const [hi, lo] = [ink, under].sort((a, b) => b - a);
    return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
  });
});

test.beforeEach(async ({ page }) => {
  await load(page, '/blank');
});

test('plain text, a button and a link look the same', async ({ page }) => {
  for (const attrs of ['', 'self']) {
    const looks = [];
    for (const form of ['text', 'button', 'link'] as Form[]) {
      await mount(page, `<p>Ask ${FORMS[form]('@mara', attrs)} first</p>`);
      looks.push({
        box: await page.locator('void-mention').evaluate((el) => {
          const r = el.getBoundingClientRect();
          return { x: Math.round(r.x), y: Math.round(r.y * 2) / 2, w: Math.round(r.width * 2) / 2, h: Math.round(r.height * 2) / 2 };
        }),
        picture: (await page.locator('p').screenshot({ animations: 'disabled' })).toString('base64'),
      });
    }
    expect(looks[1].box).toEqual(looks[0].box);
    expect(looks[2].box).toEqual(looks[0].box);
    expect(looks[1].picture === looks[0].picture, `a button is drawn as the text is (${attrs || 'someone else'})`).toBe(true);
    expect(looks[2].picture === looks[0].picture, `a link is drawn as the text is (${attrs || 'someone else'})`).toBe(true);
  }
});

test('the reader stands out from someone else', async ({ page }) => {
  await mount(page, `<p>${FORMS.text('@mara')} ${FORMS.text('@robin', 'self')}</p>`);
  const [other, self] = await page.locator('void-mention').evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
  expect(other).not.toBe(self);
  const weights = await page.locator('void-mention').evaluateAll((els) => els.map((el) => getComputedStyle(el).fontWeight));
  expect(weights).toEqual(['600', '600']);
});

const LINES = [['the default', ''], ['small text', 'font-size: 12px; line-height: 1.35'], ['tight lines', 'font-size: 20px; line-height: 1.1'], ['wide lines', 'line-height: 2'], ['normal lines', 'line-height: normal']] as const;
for (const skin of ['', 'slab', 'loft']) {
  test(`a mention does not change the height of its line${skin && ` (${skin})`}`, async ({ page }) => {
    if (skin) await style(page, `skins/${skin}`);
    const text = (name: string) => `One line with ${name} in it`;
    await mount(page, LINES.map(([, style]) => `<div data-case style="${style}"><p>${text('mara')}</p>${(Object.keys(FORMS) as Form[]).flatMap((f) => [`<p>${text(FORMS[f]('@mara'))}</p>`, `<p>${text(FORMS[f]('@mara', 'self'))}</p>`]).join('')}</div>`).join(''), skin ? { 'data-void-skin': skin } : {});
    const heights = await page.locator('[data-case]').evaluateAll((cases) => cases.map((c) => [...c.querySelectorAll('p')].map((p) => p.getBoundingClientRect().height)));
    heights.forEach(([plain, ...rest], i) => {
      for (const h of rest) expect(Math.abs(h - plain), `${LINES[i][0]}: ${rest.join(', ')} instead of ${plain}`).toBeLessThan(0.6);
    });
  });
}

for (const width of [1280, 390]) {
  test(`a long name stays in its line at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const name = `@${'the-northern-antenna-'.repeat(12)}x`;
    await mount(page, (Object.keys(FORMS) as Form[]).map((f) => `<p>Ask ${FORMS[f](name)} first</p><div style="display: flex"><span style="min-width: 0">${FORMS[f](`@${'x'.repeat(300)}`)}</span></div>`).join(''));
    const seen = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      boxes: [...document.querySelectorAll('void-mention')].map((m) => {
        const r = m.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(m);
        const t = range.getBoundingClientRect();
        return { right: r.right, inside: t.right <= r.right + 0.5 && t.bottom <= r.bottom + 2 && t.top >= r.top - 2 };
      }),
    }));
    expect(seen.overflow).toBeLessThanOrEqual(0);
    for (const b of seen.boxes) expect(b).toMatchObject({ inside: true });
    for (const b of seen.boxes) expect(b.right).toBeLessThanOrEqual(width);
  });
}

test('the whole box takes the click, and the focus ring is around it', async ({ page }) => {
  for (const form of ['button', 'link'] as Form[]) {
    await mount(page, `<button>Before</button> <p>Ask ${FORMS[form]('@mara')} first</p>`);
    const hits = await page.locator('void-mention').evaluate((el) => {
      const r = el.getBoundingClientRect();
      const control = el.firstElementChild;
      return [[r.left + 1, r.top + 1], [r.right - 1, r.bottom - 1], [r.left + 2, r.top + r.height / 2], [r.left + r.width / 2, r.top + r.height / 2]].map(([x, y]) => document.elementFromPoint(x, y) === control);
    });
    expect(hits).toEqual([true, true, true, true]);
    await page.getByRole('button', { name: 'Before' }).focus();
    await page.keyboard.press('Tab');
    const ring = await page.locator('void-mention').evaluate((el) => ({ focused: el.contains(document.activeElement), box: getComputedStyle(el).outlineStyle, width: getComputedStyle(el).outlineWidth, inner: getComputedStyle(el.firstElementChild!).outlineStyle }));
    expect(ring).toEqual({ focused: true, box: 'solid', width: '2px', inner: 'none' });
  }
});

/** What a mention looks like, and where it and its text are. */
const look = (l: Locator) => l.evaluate((el) => {
  const s = getComputedStyle(el);
  const control = el.firstElementChild ?? el;
  const range = document.createRange();
  range.selectNodeContents(control);
  const rect = (r: DOMRect) => [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10);
  return { fill: s.backgroundColor, edge: s.borderTopColor, lines: [el, control].map((e) => getComputedStyle(e).textDecorationLine), box: rect(el.getBoundingClientRect()), text: rect(range.getBoundingClientRect()) };
});

const ROWS = (mention: string) => `<p>Ask ${mention} first</p>
  <void-list><void-list-item selected><span>Ask ${mention} first</span></void-list-item></void-list>
  <void-alert variant="filled" color="error"><void-alert-description>Ask ${mention} first</void-alert-description></void-alert>`;

for (const skin of ['', 'slab']) {
  test(`the pointer makes the fill and the edge stronger, without an underline${skin && ` (${skin})`}`, async ({ page }) => {
    test.slow();
    if (skin) await style(page, `skins/${skin}`);
    for (const scheme of ['dark', 'light']) for (const form of ['button', 'link'] as Form[]) for (const attrs of ['', 'self']) {
      await page.mouse.move(0, 0);
      await mount(page, ROWS(FORMS[form]('@mara', attrs)), { 'data-theme': scheme, 'data-anim-speed': 'off', ...(skin && { 'data-void-skin': skin }) });
      for (const [i, place] of ['on the page', 'in a selected row', 'in a filled alert'].entries()) {
        const where = `${form} ${attrs} ${place}, ${scheme}`;
        const mention = page.locator('void-mention').nth(i);
        const rest = await look(mention);
        expect(rest.lines, where).toEqual(['none', 'none']);
        await mention.hover();
        const over = await look(mention);
        await page.mouse.down();
        const pressed = await look(mention);
        const ratios = await contrasts(mention.locator('> *'));
        await page.mouse.move(0, 0);
        await page.mouse.up();
        for (const [state, seen] of [['pointer', over], ['pressed', pressed]] as const) {
          expect(seen.lines, `${where}, ${state}`).toEqual(['none', 'none']);
          expect(seen.fill, `fill, ${where}, ${state}`).not.toBe(rest.fill);
          expect(seen.edge, `edge, ${where}, ${state}`).not.toBe(rest.edge);
          expect({ box: seen.box, text: seen.text }, `${where}, ${state}`).toEqual({ box: rest.box, text: rest.text });
        }
        expect(ratios[0], `contrast, ${where}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
}

test('a name that opens nothing does not react to the pointer', async ({ page }) => {
  await mount(page, `<p>${FORMS.text('@mara')} ${FORMS.text('@robin', 'self')}</p>`);
  for (const i of [0, 1]) {
    const mention = page.locator('void-mention').nth(i);
    const rest = await look(mention);
    await mention.hover();
    expect(await look(mention)).toEqual(rest);
  }
});

test('names can be read in every theme and skin, also in a selected row', async ({ page }) => {
  const both = `${FORMS.text('@mara')} ${FORMS.button('@robin', 'self')}`;
  await mount(page, `
    <p>${both}</p>
    <void-card><void-card-body>${both}</void-card-body></void-card>
    <void-list><void-list-item selected><span>${both}</span></void-list-item><void-list-item><span>${both}</span></void-list-item></void-list>
    <void-tree><void-tree-item selected open><void-tree-item-label>${both}</void-tree-item-label><void-tree-group><void-tree-item><void-tree-item-label>${both}</void-tree-item-label></void-tree-item></void-tree-group></void-tree-item></void-tree>
    <void-nav-links orientation="vertical"><a href="#x" aria-current="page">${FORMS.text('@mara')}</a></void-nav-links>
    <void-alert variant="filled" color="error"><void-alert-description>${both}</void-alert-description></void-alert>`);
  for (const file of ['themes/void', 'themes/aurora', 'themes/paper', 'themes/console', 'skins/loft', 'skins/slab']) await style(page, file);
  for (const [attr, name] of [['theme', 'void'], ['theme', 'aurora'], ['theme', 'paper'], ['theme', 'console'], ['skin', 'loft'], ['skin', 'slab']]) {
    for (const scheme of ['dark', 'light']) {
      await page.evaluate(([a, n, s]) => {
        const root = document.documentElement;
        root.removeAttribute('data-void-theme');
        root.removeAttribute('data-void-skin');
        root.setAttribute(`data-void-${a}`, n);
        root.setAttribute('data-theme', s);
        root.setAttribute('data-anim-speed', 'off');
      }, [attr, name, scheme]);
      await settle(page);
      for (const [i, ratio] of (await contrasts(page.locator('void-mention'))).entries()) expect(ratio, `mention ${i}, ${name}, ${scheme}`).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test('square in Slab, and never a pill that cuts a long name', async ({ page }) => {
  await style(page, 'skins/slab');
  await style(page, 'themes/capsule');
  await mount(page, `<p>${FORMS.text('@mara')}</p>`, { 'data-void-skin': 'slab' });
  await expect(page.locator('void-mention')).toHaveCSS('border-top-left-radius', '0px');
  await mount(page, `<p>${FORMS.text('@mara')}</p>`, { 'data-void-skin': '', 'data-void-theme': 'capsule' });
  const radius = await page.locator('void-mention').evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius));
  expect(radius).toBeLessThanOrEqual(8);
});

test('forced colours keep the edge and set the reader apart', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit does not emulate forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  await mount(page, `<p>${FORMS.button('@mara')} ${FORMS.button('@robin', 'self')}</p>`);
  const [other, self] = await page.locator('void-mention').evaluateAll((els) => els.map((el) => { const s = getComputedStyle(el); return { edge: s.borderTopColor, fill: s.backgroundColor, ink: getComputedStyle(el.firstElementChild!).color, style: s.borderTopStyle }; }));
  expect(other.style).toBe('solid');
  expect(self.fill).not.toBe(other.fill);
  expect(self.ink).not.toBe(self.fill);
  for (const i of [0, 1]) {
    const mention = page.locator('void-mention').nth(i);
    const rest = await look(mention);
    await mention.hover();
    const over = await look(mention);
    expect(over.edge, `the edge shows the pointer, mention ${i}`).not.toBe(rest.edge);
    expect(over.lines).toEqual(['none', 'none']);
  }
});

test('no accessibility violations', async ({ page }) => {
  await mount(page, `<p>${FORMS.text('@mara')} ${FORMS.button('@night-crew')} ${FORMS.link('@harbour')} ${FORMS.button('@robin', 'self')}</p>`);
  await addAxe(page);
  const violations = await page.evaluate(async () => {
    const { axe } = window as unknown as { axe: { run: (c: Element) => Promise<{ violations: { id: string; nodes: { html: string }[] }[] }> } };
    return (await axe.run(document.querySelector('main')!)).violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 120)}`);
  });
  expect(violations).toEqual([]);
});
