// SPDX-License-Identifier: MIT
//
// A warning or an error is known without its colour: void-alert draws a warning sign for `warning`, `caution` and
// `error`, and none for the other colours. The theme draws it from the attributes, so it is read from painted pixels:
// the alert is photographed with the sign and with the sign made invisible, and what differs is the sign.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, styledBeforeScript, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { themes, skins } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { themes: string[]; skins: string[] };
const LOOKS = [
  { name: 'no theme attribute', attr: '', value: '' },
  ...themes.map((value) => ({ name: `theme ${value}`, attr: 'data-void-theme', value })),
  ...skins.map((value) => ({ name: `skin ${value}`, attr: 'data-void-skin', value })),
];
const SIGNED = ['warning', 'caution', 'error'];
const PLAIN = ['', 'default', 'success', 'info', 'notice', 'highlight'];
const VARIANTS = ['subtle', 'filled'];

const TITLE = '<void-alert-title>The pass was not saved</void-alert-title>';
const TEXT = '<void-alert-description>The station did not answer.</void-alert-description>';
const ACTIONS = '<void-alert-actions><void-button>Try again</void-button></void-alert-actions>';
const CLOSE = '<void-alert-close><button type="button" aria-label="Dismiss">&times;</button></void-alert-close>';

const alert = (attrs: string, parts = TEXT) => `<void-alert ${attrs}>${parts}</void-alert>`;

async function show(page: Page, html: string): Promise<void> {
  await page.evaluate((html) => {
    document.getElementById('root')!.innerHTML = html;
    return document.fonts.ready.then(() => undefined);
  }, html);
  await settle(page);
}

/**
 * The painted sign of an alert, or null: where its pixels are in CSS pixels, and the contrast of its colour (the
 * pixel furthest from what is behind it) against the box.
 */
async function sign(page: Page, selector = 'void-alert') {
  const el = page.locator(selector);
  await el.scrollIntoViewIfNeeded();
  // The close button is left out of both pictures: it is translucent, and an engine may smooth its symbol a shade
  // differently when the sign beside it is gone, which would count as a part of the sign.
  const shot = async (css: string) => {
    await page.evaluate((css) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      document.adoptedStyleSheets = [sheet];
    }, `void-alert-close { visibility: hidden !important; } ${css}`);
    return (await el.screenshot({ animations: 'disabled' })).toString('base64');
  };
  const shown = await shot('');
  const hidden = await shot('void-alert::before { visibility: hidden !important; }');
  await page.evaluate(() => { document.adoptedStyleSheets = []; });
  return page.evaluate(async ([a, b, selector]) => {
    const { ratio } = (window as any).__color;
    const picture = async (b64: string) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }));
      const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    };
    const [on, off] = [await picture(a), await picture(b)];
    const area = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
    let contrast = 1;
    let pixels = 0;
    for (let y = 0; y < on.height; y++) for (let x = 0; x < on.width; x++) {
      const i = (y * on.width + x) * 4;
      const [fg, bg] = [[...on.data.slice(i, i + 3)], [...off.data.slice(i, i + 3)]];
      if (Math.max(...fg.map((v, n) => Math.abs(v - bg[n]!))) < 12) continue;
      pixels++;
      contrast = Math.max(contrast, ratio([...fg, 1], [...bg, 1]));
      area.left = Math.min(area.left, x);
      area.right = Math.max(area.right, x + 1);
      area.top = Math.min(area.top, y);
      area.bottom = Math.max(area.bottom, y + 1);
    }
    if (!pixels) return null;
    // A screenshot of an element starts at the whole pixel its box starts in.
    const box = document.querySelector(selector)!.getBoundingClientRect();
    const [x, y] = [Math.floor(box.left), Math.floor(box.top)];
    const px = (v: number) => v / devicePixelRatio;
    return { contrast, left: x + px(area.left), right: x + px(area.right), top: y + px(area.top), bottom: y + px(area.bottom) };
  }, [shown, hidden, selector] as const);
}

/** Where the title, the message and the actions start (the edge the reader starts at), and the first line of text. */
const lines = (page: Page) =>
  page.evaluate(() => {
    const host = document.querySelector('void-alert')!;
    const rtl = getComputedStyle(host).direction === 'rtl';
    const start = (r: DOMRect) => (rtl ? r.right : r.left);
    const text = (el: Element) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      // All of it: right to left, the full stop of an English sentence is a box of its own.
      return range.getBoundingClientRect();
    };
    const written = [...host.querySelectorAll('void-alert-title, void-alert-description')].map(text);
    const actions = host.querySelector('void-alert-actions');
    const first = written[0] ?? text(host);
    return {
      starts: [...written.map(start), ...(actions ? [start(actions.getBoundingClientRect())] : [])],
      middle: (first.top + first.bottom) / 2,
      edge: start(host.getBoundingClientRect()),
    };
  });

test('AlertSignByColour: warning, caution and error have the sign, the other colours and hide-icon have none', async ({ page }) => {
  await load(page, '/blank');
  for (const variant of VARIANTS) {
    for (const color of SIGNED) {
      await show(page, alert(`color="${color}" variant="${variant}"`));
      const drawn = await sign(page);
      expect(drawn, `${color}, ${variant}: a sign is painted`).not.toBeNull();
      expect(drawn!.right - drawn!.left, `${color}, ${variant}: its width`).toBeGreaterThan(14);
      expect(drawn!.right - drawn!.left, `${color}, ${variant}: its width`).toBeLessThanOrEqual(21);
      await show(page, alert(`color="${color}" variant="${variant}" hide-icon`));
      expect(await sign(page), `${color}, ${variant}: none with hide-icon`).toBeNull();
    }
    for (const color of PLAIN) {
      await show(page, alert(`${color && `color="${color}"`} variant="${variant}"`));
      expect(await sign(page), `${color || 'no colour'}, ${variant}: no sign`).toBeNull();
    }
  }
});

test('AlertSignByColour: hide-icon gives the text the place it has in an alert without a sign', async ({ page }) => {
  await load(page, '/blank');
  await show(page, alert('color="info"'));
  const plain = await lines(page);
  await show(page, alert('color="error" hide-icon'));
  expect((await lines(page)).starts).toEqual(plain.starts);
  await page.evaluate(() => { (document.querySelector('void-alert') as any).hideIcon = false; });
  await settle(page);
  expect(await sign(page), 'the property turns it on again').not.toBeNull();
});

for (const dir of ['ltr', 'rtl']) {
  test(`AlertTextLinesUp: title, message and actions start at one place, the sign beside the first line, ${dir}`, async ({ page }) => {
    await load(page, '/blank');
    await page.evaluate((dir) => { document.documentElement.dir = dir; }, dir);
    for (const variant of VARIANTS) {
      for (const [name, parts] of Object.entries({
        'with a title': TITLE + TEXT + ACTIONS + CLOSE,
        'without a title': TEXT + ACTIONS + CLOSE,
        'the message alone': TEXT,
        'text without parts': 'The station did not answer.',
      })) {
        await show(page, alert(`color="error" variant="${variant}"`, parts));
        const at = await lines(page);
        const drawn = (await sign(page))!;
        for (const start of at.starts) expect(Math.abs(start - at.starts[0]!), `${name}: all start at ${at.starts}`).toBeLessThanOrEqual(0.5);
        expect(Math.abs((drawn.top + drawn.bottom) / 2 - at.middle), `${name}: the sign's middle is on the first line`).toBeLessThanOrEqual(1.5);
        if (!at.starts.length) continue;
        // The mark fills its 20px box but for about 1px at each side, and the text starts 12px after the box.
        const gap = dir === 'rtl' ? drawn.left - at.starts[0]! : at.starts[0]! - drawn.right;
        expect(gap, `${name}: the text starts after the sign`).toBeGreaterThanOrEqual(11);
        expect(gap, `${name}: the text starts close to the sign`).toBeLessThanOrEqual(15);
        const inset = dir === 'rtl' ? at.edge - drawn.right : drawn.left - at.edge;
        expect(inset, `${name}: the sign is inside the padding`).toBeGreaterThan(8);
      }
    }
  });
}

test('AlertSignSurvivesUpgrade: the sign is there and the text in its place before the component is defined', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route('**/build/ui.js', async (route) => {
    await held;
    await route.continue();
  });
  await page.route('**/blank', async (route) => {
    const response = await route.fetch();
    const body = `<main style="padding:16px">${alert('color="warning"', TITLE + TEXT)}<p id="after">After</p></main>`;
    await route.fulfill({ response, body: (await response.text()).replace(/<body[^>]*>/, (tag) => tag + body) });
  });
  await page.goto('/blank', { waitUntil: 'commit' });
  await styledBeforeScript(page);
  expect(await page.evaluate(() => !!customElements.get('void-alert'))).toBe(false);
  // WebKit paints no frame while the script is held, so here the sign is read from its style and its room.
  const drawnBy = () => page.evaluate(() => {
    const { content, position, top, width, height, backgroundColor, maskImage } = getComputedStyle(document.querySelector('void-alert')!, '::before');
    return { content, position, top, width, height, backgroundColor, maskImage };
  });
  const before = { lines: await lines(page), sign: await drawnBy() };
  expect(before.sign.maskImage).toContain('svg');
  release();
  await page.waitForFunction(() => typeof (window as any).__settle === 'function' && !!customElements.get('void-alert'), undefined, { polling: 50 });
  await settle(page);
  expect({ lines: await lines(page), sign: await drawnBy() }).toEqual(before);
  expect(await sign(page), 'the sign is painted').not.toBeNull();
});

for (const scheme of ['dark', 'light'] as const) {
  test(`AlertSignContrast: 3:1 against the box in every theme and skin, ${scheme}`, async ({ page }) => {
    test.slow();
    await load(page, '/blank');
    // theme.css holds neither the themes nor the skins.
    for (const { attr, value } of LOOKS) {
      if (attr) await page.addStyleTag({ content: readFileSync(join(DIST, attr === 'data-void-skin' ? 'skins' : 'themes', `${value}.css`), 'utf8') });
    }
    const boxes = new Set<string>();
    for (const look of LOOKS) {
      await page.evaluate(({ attr, value, scheme }) => {
        const root = document.documentElement;
        root.removeAttribute('data-void-theme');
        root.removeAttribute('data-void-skin');
        root.setAttribute('data-theme', scheme);
        if (attr) root.setAttribute(attr, value);
      }, { ...look, scheme });
      for (const variant of VARIANTS) for (const color of SIGNED) {
        // Enlarged, so that a pixel of the thin line is all line.
        await show(page, `<div style="zoom:3;width:200px">${alert(`color="${color}" variant="${variant}"`)}</div>`);
        const drawn = await sign(page);
        expect.soft(drawn?.contrast ?? 0, `${look.name}, ${color}, ${variant}`).toBeGreaterThanOrEqual(3);
      }
      boxes.add(await page.evaluate(() => {
        const { borderRadius, borderColor, fontFamily } = getComputedStyle(document.querySelector('void-alert')!);
        return [borderRadius, borderColor, fontFamily, getComputedStyle(document.body).backgroundColor].join();
      }));
    }
    expect(boxes.size, 'the themes and skins are in force').toBeGreaterThan(3);
  });

  test.describe(`forced colours, ${scheme}`, () => {
    test.use({ forcedColors: 'active', colorScheme: scheme });
    test.skip(({ browserName }) => browserName === 'webkit', 'emulated forced colours repaint nothing in WebKit');

    test('AlertSignContrast: the sign is visible in forced colours', async ({ page }) => {
      await load(page, '/blank');
      for (const variant of VARIANTS) for (const color of SIGNED) {
        await show(page, `<div style="zoom:3;width:200px">${alert(`color="${color}" variant="${variant}"`)}</div>`);
        expect((await sign(page))?.contrast ?? 0, `${color}, ${variant}`).toBeGreaterThanOrEqual(3);
      }
    });
  });
}

test('the sign says nothing: the same name and the same text with it and without it', async ({ page }) => {
  await load(page, '/blank');
  for (const color of SIGNED) {
    const read = async (attrs: string) => {
      await show(page, alert(`color="${color}" aria-label="Pass" ${attrs}`, TITLE + TEXT + ACTIONS + CLOSE));
      await expect(page.getByRole(color === 'caution' ? 'status' : 'alert', { name: 'Pass', exact: true })).toHaveCount(1);
      return page.locator('#root').ariaSnapshot();
    };
    const signed = await read('');
    expect(signed).toBe(await read('hide-icon'));
    expect(signed).toContain('The pass was not saved');
  }
});

test('an alert with the sign closes with its button, and the text keeps clear of both', async ({ page }) => {
  await load(page, '/blank');
  await show(page, `<div style="width:260px">${alert('color="error" close-on-swipe', TITLE + TEXT + ACTIONS + CLOSE)}</div>`);
  const { text, close, fits } = await page.evaluate(() => {
    const host = document.querySelector('void-alert')!;
    return {
      text: host.querySelector('void-alert-title')!.getBoundingClientRect().right,
      close: host.querySelector('void-alert-close')!.getBoundingClientRect().left,
      fits: host.scrollWidth <= host.clientWidth,
    };
  });
  expect(text).toBeLessThanOrEqual(close);
  expect(fits).toBe(true);
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.locator('void-alert')).toHaveCount(0);
});
