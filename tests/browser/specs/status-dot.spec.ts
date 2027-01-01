// SPDX-License-Identifier: MIT
//
// A status dot says online, away or offline by its shape, so that it does not take colour to tell them apart: a
// disc, a moon and a ring, the same as on an avatar. Read from the painted pixels, in greyscale. Forced colours have
// the same shapes, and are also in forced-colors-parts.spec.ts.
//
// The themes and skins come from the theme package's generated export list, so a new one is covered by itself.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { themes, skins } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { themes: string[]; skins: string[] };
const LOOKS = [
  { name: 'no theme attribute', attr: null, value: '', css: null },
  ...themes.map((t) => ({ name: `theme ${t}`, attr: 'data-void-theme', value: t, css: `themes/${t}.css` })),
  ...skins.map((s) => ({ name: `skin ${s}`, attr: 'data-void-skin', value: s, css: `skins/${s}.css` })),
];
const STATUSES = ['online', 'away', 'offline'] as const;
/** Where each shape is painted: its left edge, its middle, and its rim at the top right, where the moon is cut. */
const FORMS = {
  online: { edge: true, middle: true, cut: true },
  away: { edge: true, middle: false, cut: false },
  offline: { edge: true, middle: false, cut: true },
};

const put = async (page: Page, html: string) => {
  await page.evaluate((h) => { document.getElementById('root')!.innerHTML = h; }, html);
  await settle(page);
};

/** Each dot on whole pixels, with the page around it. */
const DOTS = STATUSES.map((s, i) => `<void-status-dot status="${s}" style="position: absolute; top: 40px; left: ${40 + i * 60}px"></void-status-dot>`).join('');

/** The contrast with the page of three painted pixels of each dot, by brightness alone. */
async function painted(page: Page) {
  const read: Record<string, { edge: number; middle: number; cut: number }> = {};
  for (const status of STATUSES) {
    const box = (await page.locator(`void-status-dot[status="${status}"]`).boundingBox())!;
    const shot = (await page.screenshot({ clip: { x: box.x - 8, y: box.y - 8, width: box.width + 16, height: box.height + 16 }, animations: 'disabled' })).toString('base64');
    read[status] = await page.evaluate(async ([b64, size]) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }));
      const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      const scale = bitmap.width / (size + 16);
      const lum = (x: number, y: number) => {
        const [r, g, b] = [...ctx.getImageData(Math.floor(x * scale), Math.floor(y * scale), 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const page = lum(1, 1);
      const at = (x: number, y: number) => { const l = lum(8 + x, 8 + y); return (Math.max(l, page) + 0.05) / (Math.min(l, page) + 0.05); };
      return { edge: at(0.25, size / 2), middle: at(size / 2, size / 2), cut: at(size * 0.79, size * 0.21) };
    }, [shot, box.width] as const);
  }
  return read;
}

const forms = (read: Awaited<ReturnType<typeof painted>>) =>
  Object.fromEntries(Object.entries(read).map(([s, p]) => [s, { edge: p.edge >= 3, middle: p.middle >= 3, cut: p.cut >= 3 }]));

for (const density of [1, 2]) {
  test.describe(`at ${density}x`, () => {
    test.use({ deviceScaleFactor: density });

    for (const scheme of ['dark', 'light'] as const) {
      test(`StatusDotsDifferByForm: at every size (${scheme})`, async ({ page }) => {
        await load(page, `/blank?theme=${scheme}`);
        await put(page, DOTS);
        // The size follows the text size of the page; an application can also set its own.
        for (const root of [16, 20, 24, 32]) {
          await page.evaluate((px) => { document.documentElement.style.fontSize = `${px}px`; }, root);
          expect.soft((await page.locator('void-status-dot').first().boundingBox())!.width).toBe(root * 0.625);
          expect.soft(forms(await painted(page)), `page text of ${root}px`).toEqual(FORMS);
        }
        await page.addStyleTag({ content: 'void-status-dot { width: 12px; height: 12px; }' });
        expect.soft(forms(await painted(page)), 'a size of the application').toEqual(FORMS);
      });
    }
  });
}

for (const look of LOOKS) {
  test(`StatusDotsDifferByForm: 3:1 against the page, dark and light (${look.name})`, async ({ page }) => {
    await load(page, '/blank?theme=dark');
    if (look.css) await page.addStyleTag({ content: readFileSync(join(DIST, look.css), 'utf8') });
    if (look.attr) await page.evaluate(([a, v]) => document.documentElement.setAttribute(a!, v!), [look.attr, look.value]);
    await put(page, DOTS);
    for (const scheme of ['dark', 'light']) {
      await page.evaluate((s) => document.documentElement.setAttribute('data-theme', s), scheme);
      await settle(page);
      const read = await painted(page);
      expect.soft(forms(read), `${scheme}: ${JSON.stringify(read)}`).toEqual(FORMS);
    }
  });
}

test.describe('forced colours', () => {
  test.use({ contextOptions: { forcedColors: 'active' } });
  test('StatusDotsDifferByForm: the same shapes in forced colours', async ({ page }) => {
    await load(page, '/blank');
    expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
    await put(page, DOTS);
    expect(forms(await painted(page))).toEqual(FORMS);
    // A background of the application is forced to the colour of the page.
    await page.addStyleTag({ content: 'void-status-dot { background: rebeccapurple; }' });
    expect(forms(await painted(page)), 'with a background of the application').toEqual(FORMS);
  });
});

/** The pixels of a part of the page, at one per CSS pixel. */
async function pixels(page: Page, clip: { x: number; y: number; width: number; height: number }) {
  const shot = (await page.screenshot({ clip, scale: 'css', animations: 'disabled' })).toString('base64');
  return page.evaluate(async (b64) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }));
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    return Array.from({ length: data.length / 4 }, (_, i) => [...data.slice(i * 4, i * 4 + 3)]);
  }, shot);
}

for (const dir of ['ltr', 'rtl']) {
  test(`StatusDotsDifferByForm: every shape is the one the avatar draws (${dir})`, async ({ page }) => {
    await load(page, '/blank?theme=dark');
    await page.evaluate((d) => { document.documentElement.dir = d; }, dir);
    for (const [size, dot] of [['md', 12], ['lg', 16]] as const) {
      for (const status of STATUSES) {
        await put(page, `<void-avatar style="position: absolute; top: 40px; left: 40px" size="${size}" status="${status}" initials="IM"></void-avatar><void-status-dot style="position: absolute; top: 40px; left: 140px; width: ${dot}px; height: ${dot}px" status="${status}"></void-status-dot>`);
        const avatar = (await page.locator('void-avatar').boundingBox())!;
        const there = await pixels(page, { x: dir === 'rtl' ? avatar.x : avatar.x + avatar.width - dot, y: avatar.y + avatar.height - dot, width: dot, height: dot });
        const here = await pixels(page, { x: 140, y: 40, width: dot, height: dot });
        // Not the corners, where the circle of the avatar begins again.
        const inside = here.map((_, i) => i).filter((i) => Math.hypot((i % dot) + 0.5 - dot / 2, Math.floor(i / dot) + 0.5 - dot / 2) < dot / 2 + 0.5);
        const off = Math.max(...inside.flatMap((i) => here[i]!.map((v, c) => Math.abs(v - there[i]![c]!))));
        expect.soft(off, `${status}, ${size}`).toBeLessThan(12);
      }
    }
  });
}

test('a background of the application colours the shape, and the rest shows what is behind the dot', async ({ page }) => {
  await load(page, '/blank?theme=dark');
  await page.addStyleTag({ content: 'body { background: rgb(0, 0, 160); } void-status-dot { background: rgb(255, 0, 0); }' });
  await put(page, DOTS);
  for (const [i, status] of STATUSES.entries()) {
    const all = await pixels(page, { x: 40 + i * 60, y: 40, width: 10, height: 10 });
    const at = (x: number, y: number) => all[y * 10 + x];
    expect.soft(at(0, 5)![0], `${status}: the edge`).toBeGreaterThan(200);
    expect.soft(at(0, 0)![0], `${status}: the corner`).toBeLessThan(60);
    if (status === 'online') expect.soft(at(5, 5), status).toEqual([255, 0, 0]);
    else expect.soft(at(5, 5), `${status}: the middle`).toEqual([0, 0, 160]);
  }
});

for (const forcedColors of ['none', 'active'] as const) test(`StatusDotsDifferByForm: every status takes the room of a plain 10px box, in a line and on an avatar (forced colours: ${forcedColors})`, async ({ page }) => {
  await page.emulateMedia({ forcedColors });
  await load(page, '/blank');
  const plain = '<span data-dot style="display: inline-block; inline-size: 0.625rem; block-size: 0.625rem"></span>';
  const dots = [plain, ...STATUSES.map((s) => `<void-status-dot data-dot status="${s}"></void-status-dot>`)];
  const places = {
    line: (dot: string) => `<p>${dot} <b>Ilse Maren</b></p>`,
    avatar: (dot: string) => `<div style="position: relative; inline-size: max-content"><void-avatar initials="IM"></void-avatar><span style="position: absolute; inset-block-end: 0; inset-inline-end: 0; display: flex">${dot}</span><b>Ilse Maren</b></div>`,
  };
  for (const [name, place] of Object.entries(places)) {
    await put(page, dots.map((d) => `<section>${place(d)}</section>`).join(''));
    const boxes = await page.locator('section').evaluateAll((all) => all.map((s) => {
      const from = s.getBoundingClientRect();
      const rel = (el: Element) => { const b = el.getBoundingClientRect(); return [b.x - from.x, b.y - from.y, b.width, b.height].map((v) => Math.round(v * 10) / 10); };
      return { height: Math.round(from.height * 10) / 10, dot: rel(s.querySelector('[data-dot]')!), name: rel(s.querySelector('b')!) };
    }));
    expect(boxes[0]!.dot.slice(2), name).toEqual([10, 10]);
    for (const box of boxes.slice(1)) expect(box, name).toEqual(boxes[0]);
  }
});
