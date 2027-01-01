// SPDX-License-Identifier: MIT
//
// What lies in a filled banner or alert is drawn in the text colour of the notice: buttons, their edges, links, fields
// and the close control, in all eight colours, every theme and skin and both schemes. A filled or inverse button is black
// with white text on a dark page and white with black text on a light one. The colours are the computed ones,
// laid over each other as the browser does. An overlay opened from inside is in overlay-over-image.spec.ts.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { themes, skins } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { themes: string[]; skins: string[] };
const COLOURS = ['default', 'error', 'warning', 'caution', 'success', 'info', 'notice', 'highlight'];
const ICON = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 8h12" stroke="currentColor"/></svg>';

const notice = (tag: string, color: string) => `
  <${tag} variant="filled" color="${color}">
    <${tag}-title>Title</${tag}-title>
    <${tag}-description>Text with a <a data-is="text" href="#x">link</a></${tag}-description>
    <${tag}-actions>
      <void-button data-is="outline">Outline</void-button>
      <void-button data-is="outline" variant="ghost">Ghost</void-button>
      <void-button data-is="outline" class="link"><a href="#y">Link</a></void-button>
      <void-button data-is="coloured" color="error">Coloured</void-button>
      <void-button data-is="text" variant="ghost" aria-label="More">${ICON}</void-button>
      <void-button data-is="filled" variant="filled">Filled</void-button>
      <void-button data-is="filled" variant="filled" color="success">Filled</void-button>
      <void-button data-is="filled" variant="filled" color="caution">Yellow</void-button>
      <void-button data-is="filled" variant="inverse">Inverse</void-button>
      <void-input data-is="field"><input aria-label="Name" value="Name"></void-input>
    </${tag}-actions>
    <${tag}-close><button data-is="text" class="close" type="button" aria-label="Dismiss">&times;</button></${tag}-close>
  </${tag}>`;

async function open(page: Page, html: string, scheme = 'dark'): Promise<void> {
  await load(page, `/blank?theme=${scheme}`);
  for (const [kind, names] of [['themes', themes], ['skins', skins]] as const) for (const name of names) await page.addStyleTag({ path: join(DIST, `${kind}/${name}.css`) });
  await page.evaluate((html) => {
    document.documentElement.setAttribute('data-anim-speed', 'off');
    document.getElementById('root')!.innerHTML = html;
  }, html);
  await settle(page);
  await page.mouse.move(0, 0);
}

/** Every control in every notice, at rest or as it is now: what falls short, and how many were measured. */
const measure = (page: Page, only = '[data-is]') =>
  page.evaluate((only) => {
    type C = number[];
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
    const seen = new Map<string, C>();
    const read = (value: string): C => {
      if (!seen.has(value)) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = value;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        seen.set(value, [r!, g!, b!, a! / 255]);
      }
      return seen.get(value)!;
    };
    const over = (top: C, under: C, opacity = 1): C => [0, 1, 2].map((i) => top[i]! * top[3]! * opacity + under[i]! * (1 - top[3]! * opacity)).concat(1);
    const lum = (c: C) => [0.2126, 0.7152, 0.0722].reduce((sum, k, i) => { const v = c[i]! / 255; return sum + k * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
    const ratio = (a: C, b: C) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const short: string[] = [];
    let lowest = Infinity;
    let count = 0;
    for (const host of document.querySelectorAll('void-banner, void-alert')) {
      const cs = getComputedStyle(host);
      const fill = read(cs.backgroundColor);
      const ink = read(cs.color);
      for (const el of host.querySelectorAll<HTMLElement>(only)) {
        const kind = el.dataset.is!;
        const own = getComputedStyle(el);
        const text = getComputedStyle(el.querySelector('a, input') ?? el);
        const opacity = Number(own.opacity);
        const box = over(read(own.backgroundColor), fill, opacity);
        const inside = el.querySelector('input') ? over(read(text.backgroundColor), box) : box;
        const label = over(read(text.color), over(read(own.backgroundColor), fill), 1).map((v, i) => (i < 3 ? v * opacity + fill[i]! * (1 - opacity) : 1));
        const edge = over(read((el.querySelector('input') ? text : own).borderTopColor), box, opacity);
        const say = (what: string, value: number, least: number) => {
          count++;
          if (what === 'label') lowest = Math.min(lowest, value);
          if (value < least) short.push(`${host.localName} ${host.getAttribute('color')}, ${kind} ${el.className || el.textContent!.trim()}: ${what} ${value.toFixed(2)} (least ${least})`);
        };
        say('label', ratio(label, inside), 4.5);
        if (['outline', 'coloured', 'field'].includes(kind)) say('edge', ratio(edge, fill), 3);
        // A solid button is black with white text on a dark page, white with black text on a light one.
        if (kind === 'filled') {
          say('edge', ratio(over(read(own.borderTopColor), fill, opacity), fill), 3);
          const dark = document.documentElement.dataset.theme !== 'light';
          const [wantFill, wantInk] = dark ? ['0,0,0,1', '255,255,255,1'] : ['255,255,255,1', '0,0,0,1'];
          if (read(own.backgroundColor).join() !== wantFill || read(text.color).join() !== wantInk) short.push(`${host.localName} ${host.getAttribute('color')}, ${el.textContent!.trim()}: ${own.backgroundColor} with ${text.color}`);
        }
        // The very colour of the notice, and not another that happens to be legible.
        if (kind !== 'filled' && read(text.color).join() !== ink.join()) short.push(`${host.localName} ${host.getAttribute('color')}, ${kind}: label ${text.color}, the notice has ${cs.color}`);
        if (kind === 'outline' && read(own.borderTopColor).join() !== ink.join()) short.push(`${host.localName} ${host.getAttribute('color')}, ${kind}: edge ${own.borderTopColor}, the notice has ${cs.color}`);
      }
    }
    return { short: short.slice(0, 8), count, lowest };
  }, only);

const ALL = ['void-banner', 'void-alert'].flatMap((tag) => COLOURS.map((c) => notice(tag, c))).join('');

for (const scheme of ['dark', 'light']) for (const skin of ['', ...skins]) {
  test(`FilledNoticeContrast: labels 4.5:1 and edges 3:1 in every colour and theme (${skin || 'no skin'}, ${scheme})`, async ({ page }) => {
    test.slow();
    await open(page, ALL, scheme);
    for (const theme of ['', ...themes]) {
      await page.evaluate(([theme, skin]) => {
        const root = document.documentElement;
        root.toggleAttribute('data-void-theme', !!theme);
        if (theme) root.setAttribute('data-void-theme', theme);
        if (skin) root.setAttribute('data-void-skin', skin);
      }, [theme, skin] as const);
      const { short, count } = await measure(page);
      expect(count, 'measured').toBeGreaterThan(16 * 14);
      expect(short, theme || 'default theme').toEqual([]);
    }
  });
}

for (const scheme of ['dark', 'light']) for (const [theme, skin] of [['aurora', ''], ['', ''], ['', 'slab'], ['', 'loft']] as const) {
  test(`FilledNoticeStates: hovered, pressed and focused (${theme || skin || 'default'}, ${scheme})`, async ({ page, browserName }) => {
    test.slow();
    await open(page, ['error', 'notice', 'default'].map((c) => notice('void-banner', c)).join('') + notice('void-alert', 'info'), scheme);
    await page.evaluate(([theme, skin]) => {
      if (theme) document.documentElement.setAttribute('data-void-theme', theme);
      if (skin) document.documentElement.setAttribute('data-void-skin', skin);
    }, [theme, skin] as const);
    const controls = page.locator('void-button, .close');
    for (let i = 0; i < (await controls.count()); i++) {
      const control = controls.nth(i);
      const look = () => control.evaluate((e) => { const s = getComputedStyle(e); return [s.backgroundColor, s.opacity].join(); });
      const rest = await look();
      await control.evaluate((e) => e.setAttribute('data-now', ''));
      await control.hover();
      expect(await look(), 'the hover shows').not.toBe(rest);
      expect((await measure(page, '[data-now]')).short, 'hovered').toEqual([]);
      await page.mouse.down();
      expect((await measure(page, '[data-now]')).short, 'pressed').toEqual([]);
      await page.mouse.move(0, 0);
      await page.mouse.up();
      await control.evaluate((e) => e.removeAttribute('data-now'));
    }
    // The focus ring, reached with the keyboard. WebKit stops at links only with Alt.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    const reached = new Set<string>();
    for (let i = 0; i < 4 * 12; i++) {
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
      const ring = await page.evaluate(() => {
        const active = document.activeElement!;
        const host = active.closest('void-banner, void-alert');
        const e = active.closest('void-button, .close');
        if (!host || !e) return null;
        const s = getComputedStyle(e);
        return { name: `${host.getAttribute('color')} ${e.textContent!.trim()}`, style: s.outlineStyle, width: parseFloat(s.outlineWidth), color: s.outlineColor, ink: getComputedStyle(host).color };
      });
      if (!ring) continue;
      reached.add(ring.name);
      expect(ring.style, `${ring.name}: a focus ring`).toBe('solid');
      expect(ring.width, ring.name).toBeGreaterThanOrEqual(2);
      expect(ring.color, `${ring.name}: the text colour of the notice`).toBe(ring.ink);
    }
    expect(reached.size, 'controls reached').toBeGreaterThanOrEqual(4 * 7);
  });
}

test('FilledNoticeOwnRegions: a region with its own scheme or surface keeps its colours, a quiet notice the colours of the page', async ({ page }) => {
  const button = '<void-button>Go</void-button>';
  const regions = `<div data-theme="light">${button}</div><void-media>${button}</void-media><void-glass>${button}</void-glass><div data-void-surface="media">${button}</div>`;
  await open(page, `<section id="page">${regions}</section><void-banner id="notice" variant="filled" color="error">${regions}</void-banner>
    <p id="plain">${button}</p><void-banner id="quiet" color="error">${button}</void-banner>`);
  for (const skin of ['', ...skins]) {
    const looks = (id: string) => page.locator(`#${id} void-button`).evaluateAll((all) => all.map((b) => { const s = getComputedStyle(b); return [s.color, s.borderTopColor, s.backgroundColor, s.boxShadow]; }));
    await page.evaluate((skin) => document.documentElement.setAttribute('data-void-skin', skin), skin);
    expect(await looks('notice'), skin).toEqual(await looks('page'));
    expect(await looks('quiet'), skin).toEqual(await looks('plain'));
  }
});

test('FilledNoticeDialog: a dialog written straight into the notice is drawn as on the page', async ({ page }) => {
  const dialog = '<void-dialog><void-dialog-title>Title</void-dialog-title><void-dialog-body>Text <void-button>Go</void-button><void-button variant="filled">Go</void-button></void-dialog-body></void-dialog>';
  await open(page, `<section id="page">${dialog}</section><void-banner id="notice" variant="filled" color="error">${dialog}</void-banner>`);
  for (const scheme of ['dark', 'light']) for (const skin of ['', ...skins]) {
    await page.evaluate(([scheme, skin]) => {
      document.documentElement.setAttribute('data-theme', scheme!);
      document.documentElement.setAttribute('data-void-skin', skin!);
    }, [scheme, skin]);
    const looks = (id: string) => page.locator(`#${id} void-dialog`).evaluate((d) => [d, d.shadowRoot!.querySelector('[part~="surface"]')!, ...d.querySelectorAll('*')].map((e) => { const s = getComputedStyle(e); return [s.color, s.borderTopColor, s.backgroundColor, s.boxShadow]; }));
    expect(await looks('notice'), `${skin} ${scheme}`).toEqual(await looks('page'));
  }
});

test('FilledNoticeKeepsOverrides: only colours are set, so what an application sets on the root still holds', async ({ page }) => {
  await open(page, notice('void-banner', 'error'));
  await page.addStyleTag({ content: ':root { --void-color-error: rgb(90 0 60); --void-color-text-on-accent: rgb(255 240 200); --void-control-height: 50px; }' });
  const got = await page.locator('void-banner').evaluate((e) => {
    const b = getComputedStyle(e.querySelector('void-button')!);
    const f = getComputedStyle(e.querySelector('[variant="filled"]')!);
    // As drawn: a browser may compute black as `oklch(0 0 0)`.
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!;
    const drawn = (colour: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = colour;
      ctx.fillRect(0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data];
    };
    return { fill: getComputedStyle(e).backgroundColor, label: b.color, edge: b.borderTopColor, height: b.minHeight, filled: drawn(f.backgroundColor), filledLabel: drawn(f.color) };
  });
  const [fill, ink] = ['rgb(90, 0, 60)', 'rgb(255, 240, 200)'];
  expect(got).toEqual({ fill, label: ink, edge: ink, height: '50px', filled: [0, 0, 0, 255], filledLabel: [255, 255, 255, 255] });
});

test('FilledNoticeInForcedColours: every button keeps an edge and a system colour', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium emulates forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  await open(page, notice('void-banner', 'error') + notice('void-alert', 'info') + '<p id="page"><void-button>Outline</void-button><void-button variant="filled">Filled</void-button><void-button variant="inverse">Inverse</void-button></p>');
  const look = (selector: string) => page.locator(selector).first().evaluate((e) => { const s = getComputedStyle(e); return [s.color, s.borderTopColor, s.borderTopWidth, s.backgroundColor]; });
  for (const tag of ['void-banner', 'void-alert']) {
    expect(await look(`${tag} void-button:not([variant="filled"], [variant="inverse"])`)).toEqual(await look('#page void-button'));
    for (const v of ['filled', 'inverse']) expect(await look(`${tag} void-button[variant="${v}"]`), v).toEqual(await look(`#page void-button[variant="${v}"]`));
    const [ink, , , behind] = await look(`${tag} .close`);
    expect(ink).not.toBe(behind);
  }
});
