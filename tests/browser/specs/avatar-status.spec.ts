// SPDX-License-Identifier: MIT
//
// <void-avatar status>: a disc, a moon or a ring at the bottom corner. Compared
// as painted pixels: the shapes differ without colour, the gap around the dot is
// whatever lies behind the avatar, and nothing cuts the dot off.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addAxe } from '../helpers/axe';
import { test, expect, load, settle, type Locator, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { skins } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { skins: string[] };
const STATES = ['online', 'away', 'offline'] as const;
const SIZES = { sm: { dot: 10, out: 2 }, md: { dot: 12, out: 0 }, lg: { dot: 16, out: 0 } } as const;
type Size = keyof typeof SIZES;
const PHOTO = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2240%22 height=%2240%22%3E%3Crect width=%2240%22 height=%2240%22 fill=%22%23c0f%22/%3E%3C/svg%3E';
const avatar = (status: string, size: Size = 'md', attrs = 'initials="SR"') => `<void-avatar alt="Sam Rivera" size="${size}" ${status && `status="${status}"`} ${attrs}></void-avatar>`;

async function show(page: Page, html: string, { skin = '', scheme = 'dark', dir = 'ltr' } = {}) {
  await load(page, 'blank');
  if (skin) await page.addStyleTag({ content: readFileSync(join(DIST, `skins/${skin}.css`), 'utf8') });
  await page.evaluate(([h, k, s, d]) => {
    const root = document.documentElement;
    root.dir = d;
    Object.assign(root.dataset, { theme: s, animSpeed: 'off', ...(k && { voidSkin: k }) });
    document.body.innerHTML = `<main style="padding: 24px">${h}</main>`;
  }, [html, skin, scheme, dir]);
  await settle(page);
}

type Pixel = [number, number, number];
const off = (a: Pixel, b: Pixel) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
const grey = ([r, g, b]: Pixel) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const contrast = (a: Pixel, b: Pixel) => {
  const lum = (p: Pixel) => grey(p.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as Pixel);
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

/** The painted colours of the dot at points given in dot radii from its centre, x toward the corner's side. */
async function dot(page: Page, a: Locator, size: Size, points: Array<[number, number]>, rtl = false): Promise<Pixel[]> {
  await a.scrollIntoViewIfNeeded();
  const box = (await a.boundingBox())!;
  const { dot: d, out } = SIZES[size];
  const [cx, cy] = [rtl ? box.x - out + d / 2 : box.x + box.width + out - d / 2, box.y + box.height + out - d / 2];
  const clip = { x: Math.round(cx) - 20, y: Math.round(cy) - 20, width: 40, height: 40 };
  const png = (await page.screenshot({ clip, scale: 'css' })).toString('base64');
  return page.evaluate(async ([b64, at]) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: 40, height: 40 }).getContext('2d')!;
    c.drawImage(img, 0, 0);
    return (at as Array<[number, number]>).map(([x, y]) => [...c.getImageData(Math.floor(x), Math.floor(y), 1, 1).data].slice(0, 3) as [number, number, number]);
  }, [png, points.map(([x, y]) => [cx - clip.x + (rtl ? -x : x) * (d / 2), cy - clip.y + y * (d / 2)])] as const);
}

/** The middle of the dot, and its rim at the thick part of the moon (bottom left) and at the moon's cut (top right). */
const CENTRE: [number, number] = [0, 0];
const LOWER: [number, number] = [-0.58, 0.58];
const CUT: [number, number] = [0.58, -0.58];

for (const scheme of ['dark', 'light']) {
  test(`the three states differ without their colours, in every size, on initials and on a picture (${scheme})`, async ({ page }) => {
    const all = (Object.keys(SIZES) as Size[]).flatMap((size) => ['initials="SR"', 'initials="SR" color="auto"', `src="${PHOTO}"`].flatMap((attrs) => STATES.map((status) => ({ size, attrs, status }))));
    await show(page, `<void-cluster>${all.map((a) => avatar(a.status, a.size, a.attrs)).join('')}</void-cluster>`, { scheme });
    const back: Pixel = scheme === 'dark' ? [0, 0, 0] : [255, 255, 255];
    for (const [i, { size, attrs, status }] of all.entries()) {
      const [centre, lower, cut] = await dot(page, page.locator('void-avatar').nth(i), size, [CENTRE, LOWER, CUT]);
      const which = `${size}, ${status}, ${attrs}`;
      const filled = (p: Pixel) => Math.abs(grey(p) - grey(back)) > 60;
      expect(filled(lower), `${which}: the dot is there`).toBe(true);
      expect(filled(cut), `${which}: the moon is cut at the top`).toBe(status !== 'away');
      if (status !== 'away') expect(filled(centre), `${which}: the disc is full, the ring is empty`).toBe(status === 'online');
    }
  });
}

for (const skin of ['', ...skins]) {
  for (const scheme of ['dark', 'light']) {
    test(`the dot has 3:1 on a selected and a hovered row, and the gap is the row (${skin || 'default'}, ${scheme})`, async ({ page }) => {
      const a = (status: string) => avatar(status, 'lg', 'initials="SR" color="auto"');
      const row = STATES.map(a).join('');
      await show(page, `<void-list><void-list-item class="row" interactive selected>${row}</void-list-item><void-list-item class="row" interactive>${row}</void-list-item></void-list>
        <void-tree aria-label="People" value="a">${STATES.map((s) => `<void-tree-item class="row" value="${s === 'online' ? 'a' : s}">${a(s)}<void-tree-item-label>Sam</void-tree-item-label></void-tree-item>`).join('')}</void-tree>
        <void-sidebar><void-nav-links>${STATES.map((s) => `<a class="row" href="#${s}" aria-current="page">${a(s)} Sam</a>`).join('')}</void-nav-links></void-sidebar>
        <void-table><table><tbody><tr class="row" aria-selected="true"><td>${row}</td></tr></tbody></table></void-table>`, { skin, scheme });
      for (const item of await page.locator('.row').all()) {
        await item.hover({ position: { x: 3, y: 3 } });
        await settle(page);
        for (const el of await item.locator('void-avatar').all()) {
          const status = await el.getAttribute('status');
          const which = `${await item.evaluate((e) => e.outerHTML.slice(0, 50))}, ${status}`;
          // In the gap at the top left, over the avatar; and past the circle at the bottom right, on the row itself.
          const [gap, behind, ink] = await dot(page, el, 'lg', [[-0.79, -0.79], [0.95, 0.95], status === 'online' ? CENTRE : LOWER]);
          expect(off(gap, behind), `${which}: the gap is the row`).toBeLessThan(24);
          expect(contrast(ink, behind), which).toBeGreaterThanOrEqual(3);
        }
      }
    });
  }
}

test('the dot is not cut off, and does not move the text beside it', async ({ page }) => {
  const identity = (status: string, size: Size) => `<void-identity size="${size}">${avatar(status, size)}<void-row-text><span class="name">Sam Rivera</span></void-row-text></void-identity>`;
  for (const size of Object.keys(SIZES) as Size[]) {
    await show(page, `${identity('', size)}${identity('online', size)}`);
    const [plain, dotted] = await page.locator('void-identity').evaluateAll((all) => all.map((e) => {
      const [i, a, n] = [e, e.querySelector('void-avatar')!, e.querySelector('.name')!].map((x) => x.getBoundingClientRect());
      return { height: i.height, avatar: [a.width, a.height], x: n.left - i.left, y: n.top - i.top };
    }));
    expect(dotted, size).toEqual(plain);
    // Past the circle, on the diagonal to the corner, and at the dot's outer edges.
    const [bg] = await dot(page, page.locator('void-avatar').first(), size, [[1.4, 1.4]]);
    for (const p of await dot(page, page.locator('void-avatar').last(), size, [[0.5, 0.5], [0.75, 0], [0, 0.75]])) expect(off(p, bg), size).toBeGreaterThan(80);
  }
});

test('the picture and the circle keep their shape', async ({ page }) => {
  await show(page, `${avatar('online', 'lg', `src="${PHOTO}"`)}${avatar('online', 'lg', 'color="auto"')}`);
  for (const a of await page.locator('void-avatar').all()) {
    const [corner, inside, bg] = await dot(page, a, 'lg', [[-5.8, -5.8], [-1.6, -1.6], [2, 2]]);
    expect(off(inside, bg)).toBeGreaterThan(40);
    expect(off(corner, bg), 'round at the other corners').toBeLessThan(12);
  }
  const radius = await page.locator('void-avatar img').evaluate((e) => [getComputedStyle(e).borderRadius, getComputedStyle(e.parentElement!).borderRadius]);
  expect(radius[0]).toBe(radius[1]);
});

const flat = (fill: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><path fill="${fill}" d="M0 0h40v40H0z"/></svg>`)}`;

/** A part of the page as painted: a reader of the pixel at a point of it. */
async function painted(page: Page, clip: { x: number; y: number; width: number; height: number }) {
  const png = (await page.screenshot({ clip, scale: 'css' })).toString('base64');
  const { data, width } = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')!;
    c.drawImage(img, 0, 0);
    return { data: [...c.getImageData(0, 0, img.width, img.height).data], width: img.width };
  }, png);
  return (x: number, y: number) => data.slice((y * width + x) * 4, (y * width + x) * 4 + 3) as Pixel;
}

for (const scheme of ['dark', 'light']) {
  for (const shape of ['round', 'square']) {
    test(`the edge of a picture stops at the gap around the dot (${shape}, ${scheme})`, async ({ page }) => {
      const all = (Object.keys(SIZES) as Size[]).flatMap((size) => STATES.map((status) => ({ size, status })));
      // A picture in the colour of the page: all that can show in the gap, or beside it, is the edge. Made strong, to be told from smoothing.
      const picture = flat(scheme === 'dark' ? '#000' : '#fff');
      await show(page, `<div style="display: flex; flex-wrap: wrap; gap: 24px; --void-color-border: #f0f">${all.map((a) => avatar(a.status, a.size, `shape="${shape}" src="${picture}"`)).join('')}</div>`, { scheme });
      for (const [i, { size, status }] of all.entries()) {
        const box = (await page.locator('void-avatar').nth(i).boundingBox())!;
        const at = await painted(page, { x: box.x, y: box.y, width: box.width + 4, height: box.height + 4 });
        const { dot: d, out } = SIZES[size];
        const centre = box.width + out - d / 2;
        const which = `${size}, ${status}`;
        // Magenta has far less green than red and blue; the page, the picture and the dots have not.
        const edge = ([r, g, b]: Pixel) => Math.min(r, b) - g > 24;
        let near = 0;
        let elsewhere = 0;
        for (let y = 0; y < box.height + 4; y++) {
          for (let x = 0; x < box.width + 4; x++) {
            if (!edge(at(x, y))) continue;
            // The gap is 2px wide. Half a pixel less: the rim of the hole is smoothed.
            if (Math.hypot(x + 0.5 - centre, y + 0.5 - centre) < d / 2 + 1.5) near++;
            else elsewhere++;
          }
        }
        expect(near, `${which}: no edge in the dot or in the gap`).toBe(0);
        expect(elsewhere, `${which}: the edge is all around the rest`).toBeGreaterThan(box.width * 2);
      }
    });
  }
}

test('the edge of a picture stays out of the gap between overlapping avatars', async ({ page }) => {
  const picture = flat('#000');
  for (const size of Object.keys(SIZES) as Size[]) {
    // The gap as applications draw it: a ring in the colour of the page around each avatar.
    await show(page, `<style>void-avatar { box-shadow: 0 0 0 2px var(--void-color-bg); } void-avatar + void-avatar { margin-inline-start: -8px; }</style>
      <div style="display: flex; --void-color-border: #f0f">${avatar('', size, `src="${picture}"`).repeat(2)}</div>`);
    const [first, second] = await page.locator('void-avatar').evaluateAll((all) => all.map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
    const at = await painted(page, { x: first.x, y: first.y, width: first.width * 2, height: first.height });
    const y = Math.floor(first.height / 2);
    const left = Math.round(second.x - first.x);
    for (const x of [left - 2, left - 1]) expect(at(x, y), `${size}: the gap is the page`).toEqual([0, 0, 0]);
    expect(at(left, y)[0], `${size}: then the edge of the one on top`).toBeGreaterThan(150);
    expect(at(0, y)[0], `${size}: and the first has its own`).toBeGreaterThan(150);
  }
});

test('the initials stay where they are without a status, and long ones are cut at the circle', async ({ page }) => {
  for (const size of Object.keys(SIZES) as Size[]) {
    await show(page, `<div style="display: flex; gap: 20px">${avatar('', size)}${avatar('away', size)}</div>`);
    // Where the system asks for it Chromium smooths text with coloured edges, but not masked text. A group of its own, which opacity makes, gives both the same.
    await page.addStyleTag({ content: 'void-avatar .void-avatar-initials { opacity: 0.999; }' });
    await settle(page);
    // The upper part, which the dot leaves alone. A circle that is masked is anti-aliased a shade differently.
    const shots: string[] = [];
    for (const a of await page.locator('void-avatar').all()) {
      const b = (await a.boundingBox())!;
      shots.push((await page.screenshot({ clip: { x: b.x, y: b.y, width: b.width, height: Math.floor(b.height * 0.6) } })).toString('base64'));
    }
    const most = await page.evaluate(async (all) => {
      const [x, y] = await Promise.all(all.map(async (b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')!;
        c.drawImage(img, 0, 0);
        return c.getImageData(0, 0, img.width, img.height).data;
      }));
      return x.reduce((m, v, k) => Math.max(m, Math.abs(v - y[k])), 0);
    }, shots);
    expect(most, size).toBeLessThan(10);
  }
  await show(page, avatar('online', 'sm', 'initials="WMWMW"'));
  const [beside, bg] = await dot(page, page.locator('void-avatar'), 'sm', [[1, -2.2], [2.5, 2.5]]);
  expect(off(beside, bg)).toBeLessThan(12);
});

test('right to left, the dot is on the other side', async ({ page }) => {
  await show(page, avatar('online', 'lg'), { dir: 'rtl' });
  const a = page.locator('void-avatar');
  const [left, bg] = await dot(page, a, 'lg', [CENTRE, [2, 2]], true);
  expect(off(left, bg)).toBeGreaterThan(80);
  const [right] = await dot(page, a, 'lg', [[0.8, 0.8]]);
  expect(off(right, bg)).toBeLessThan(12);
});

test('no dot without a status, or with one that is not a state', async ({ page }) => {
  await show(page, `${avatar('', 'lg')}${avatar('busy', 'lg')}`);
  for (const a of await page.locator('void-avatar').all()) {
    const s = await a.evaluate((e) => [getComputedStyle(e).maskImage, getComputedStyle(e, '::after').content]);
    expect(s).toEqual(['none', 'none']);
  }
});

test('forced colours: the three shapes still differ', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit does not emulate forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  await show(page, STATES.map((s) => avatar(s, 'lg')).join(''));
  const seen = [];
  for (const [i] of STATES.entries()) {
    const [centre, lower, cut, bg] = await dot(page, page.locator('void-avatar').nth(i), 'lg', [CENTRE, LOWER, CUT, [2, 2]]);
    seen.push([centre, lower, cut].map((p) => off(p, bg) > 100));
  }
  expect(seen.map((s) => s.slice(1))).toEqual([[true, true], [true, false], [true, true]]);
  expect(seen[0][0]).toBe(true);
  expect(seen[2][0]).toBe(false);
});

test('the name says the state, also after a change, and nothing announces it', async ({ page }) => {
  await show(page, `${avatar('online')}<ul aria-label="People"><li>${avatar('offline')}</li></ul>`);
  const a = page.locator('void-avatar').first();
  await expect(page.getByRole('img', { name: 'Sam Rivera, online', exact: true })).toBeVisible();
  await a.evaluate((e) => e.setAttribute('status', 'away'));
  await expect(page.getByRole('img', { name: 'Sam Rivera, away', exact: true })).toBeVisible();
  expect(await a.evaluate((e) => e.closest('[aria-live], [role="status"], [role="alert"], [role="log"]'))).toBeNull();
  await addAxe(page);
  const violations = await page.evaluate(async () => (await (window as unknown as { axe: { run(root: Element): Promise<{ violations: Array<{ id: string }> }> } }).axe.run(document.querySelector('main')!)).violations.map((v) => v.id));
  expect(violations).toEqual([]);
});
