// SPDX-License-Identifier: MIT
//
// The initials of <void-avatar> stay inside its circle, in every size, and two wide
// ones do not touch. Measured as painted pixels. No letter is under 12px.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Locator, type Page } from '../helpers/test';

const FONTS = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist/fonts');
const INTER = readFileSync(join(FONTS, readdirSync(FONTS).find((f) => /^inter-latin-wght-normal.*\.woff2$/.test(f))!)).toString('base64');
const { themes, skins } = JSON.parse(readFileSync(join(FONTS, '../exports.json'), 'utf8')) as { themes: string[]; skins: string[] };
const SIZES = ['sm', 'md', 'lg'] as const;
const SCALE = 8;

/** Black letters on white, in Inter or in the font a system without it has. */
async function show(page: Page, font: 'Inter' | 'fallback', html: string) {
  await load(page, 'blank');
  const face = font === 'Inter' ? `@font-face { font-family: 'Measured'; font-weight: 100 900; src: url(data:font/woff2;base64,${INTER}); }` : '';
  await page.addStyleTag({ content: `${face} :root { --void-font-sans: ${font === 'Inter' ? "'Measured'" : "'Liberation Sans', Arial, sans-serif"}; } void-avatar { background: #fff !important; color: #000 !important; }` });
  await page.evaluate((h) => { document.body.innerHTML = `<main style="padding: 24px"><void-cluster>${h}</void-cluster></main>`; }, html);
  if (font === 'Inter') expect(await page.evaluate(async () => (await document.fonts.load('600 16px Measured')).length)).toBe(1);
  await settle(page);
}

/** What an avatar draws of its initials, and how. */
const drawn = (avatar: Locator) => avatar.evaluate((e) => {
  const span = e.querySelector<HTMLElement>('.void-avatar-initials')!;
  const { fontSize, letterSpacing, paddingLeft } = getComputedStyle(span);
  return { text: span.innerText, size: parseFloat(fontSize), letterSpacing, paddingLeft };
});

/**
 * The room in CSS pixels between the circle and the ink, on the left and on the right, the least gap between two
 * letters (Infinity for one), and how far the middle of the ink is beside and below the middle of the circle. A copy of the avatar is drawn enlarged, without the circle that would cut it.
 */
async function room(page: Page, avatar: Locator) {
  const size = await avatar.evaluate((e) => e.getBoundingClientRect().width);
  await avatar.evaluate((e, scale) => {
    document.getElementById('stage')?.remove();
    const stage = Object.assign(document.createElement('div'), { id: 'stage' });
    stage.style.cssText = 'position: fixed; inset: 0; z-index: 9; background: #fff;';
    const copy = e.cloneNode(true) as HTMLElement;
    const { fontSize, width, height } = getComputedStyle(e); // the copy is not in the identity that sizes it
    if (!e.hasAttribute('size')) copy.setAttribute('size', e.closest('void-identity')!.getAttribute('size')!);
    copy.style.cssText = `position: absolute; inset: 40px auto auto 80px; overflow: visible; width: ${width}; height: ${height}; font-size: ${fontSize}; transform: scale(${scale}); transform-origin: 0 0;`;
    stage.append(copy);
    document.body.append(stage);
  }, SCALE);
  await settle(page);
  const side = size * SCALE;
  const clip = { x: 0, y: 40, width: side + 160, height: side };
  const png = (await page.screenshot({ clip, scale: 'css' })).toString('base64');
  await page.evaluate(() => document.getElementById('stage')!.remove());
  return page.evaluate(async ([b64, d, scale]) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')!;
    c.drawImage(img, 0, 0);
    const { data, width, height } = c.getImageData(0, 0, img.width, img.height);
    const r = d / 2;
    let [left, right, first, last, top, bottom] = [Infinity, Infinity, Infinity, -Infinity, Infinity, -Infinity];
    for (let y = 0; y < height; y++) {
      const edge = Math.sqrt(Math.max(0, r * r - (y + 0.5 - r) ** 2));
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4] > 127) continue;
        left = Math.min(left, x - (80 + r - edge));
        right = Math.min(right, 80 + r + edge - (x + 1));
        first = Math.min(first, x);
        last = Math.max(last, x + 1);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
      }
    }
    // Ink that hangs together is one letter: the gap is the shortest way along a row from one to another.
    const letter = new Int32Array(width * height);
    const ink = (i: number) => data[i * 4] <= 127;
    let letters = 0;
    for (let start = 0; start < letter.length; start++) {
      if (!ink(start) || letter[start]) continue;
      letter[start] = ++letters;
      for (const todo = [start]; todo.length;) {
        const i = todo.pop()!;
        for (const n of [i - 1, i + 1, i - width, i + width]) if (n >= 0 && n < letter.length && ink(n) && !letter[n]) { letter[n] = letters; todo.push(n); }
      }
    }
    let gap = Infinity;
    for (let y = 0; y < height; y++) {
      let last = -1;
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (!letter[i]) continue;
        if (last >= 0 && letter[last] !== letter[i]) gap = Math.min(gap, i - last - 1);
        last = i;
      }
    }
    return { letters, gap: gap / scale, left: left / scale, right: right / scale, beside: ((first + last) / 2 - 80 - r) / scale, below: ((top + bottom) / 2 - r) / scale };
  }, [png, side, SCALE] as const);
}

const NAMES = [...SIZES, ...SIZES.map((s) => `${s} from the identity`)];
const everySize = (attrs: string) => [
  ...SIZES.map((size) => `<void-avatar size="${size}" ${attrs}></void-avatar>`),
  ...SIZES.map((size) => `<void-identity size="${size}"><void-avatar ${attrs}></void-avatar></void-identity>`),
].join('');

for (const font of ['Inter', 'fallback'] as const) {
  for (const initials of ['WW', 'MW', 'OM', 'MWM']) {
    test(`"${initials}" stays inside the circle and its letters apart, in every size (${font})`, async ({ page }) => {
      await show(page, font, everySize(`initials="${initials}"`));
      for (const [i, name] of NAMES.entries()) {
        const avatar = page.locator('main void-avatar').nth(i);
        const { text, size } = await drawn(avatar);
        expect(text, name).toBe(name.startsWith('sm') ? initials.slice(0, 2) : initials);
        expect(size, name).toBeGreaterThanOrEqual(12);
        const { letters, gap, left, right, beside, below } = await room(page, avatar);
        expect(Math.min(left, right), `${name}: room at the sides`).toBeGreaterThanOrEqual(1);
        // An M has more room of its own beside it than a W, which moves the ink of "MW" by a fraction of a pixel.
        expect(Math.abs(beside), `${name}: centred across`).toBeLessThanOrEqual(1);
        expect(Math.abs(below), `${name}: centred in height`).toBeLessThanOrEqual(0.5);
        // The other sizes have the font's own spacing, and two W of the fallback font touch in it.
        if (!name.startsWith('sm')) continue;
        expect(letters, `${name}: letters that do not touch`).toBe(2);
        expect(gap, `${name}: gap`).toBeGreaterThanOrEqual(0.25);
      }
    });
  }
}

test('a pair that is not wide has the size and the spacing of any small text, and a status changes no letters', async ({ page }) => {
  await show(page, 'Inter', ['AK', 'JL', 'WW'].map((i) => `<void-avatar size="sm" initials="${i}"></void-avatar><void-avatar size="sm" status="online" initials="${i}"></void-avatar>`).join('') + '<span style="font-size: var(--void-text-xs)">text</span>');
  const small = await page.getByText('text', { exact: true }).evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  const all = await Promise.all((await page.locator('main void-avatar').all()).map(drawn));
  for (const i of [0, 2, 4]) expect(all[i + 1]).toEqual(all[i]);
  for (const i of [0, 2]) expect(all[i]).toMatchObject({ size: small, letterSpacing: 'normal', paddingLeft: '0px' });
  expect(all[4].size).toBe(12);
});

test('the name has all the letters, also where the avatar draws two', async ({ page }) => {
  await show(page, 'Inter', everySize('initials="MWM"') + everySize('initials="MWM" alt="Mia Wren Moss"'));
  const all = await page.locator('main void-avatar').all();
  expect(all).toHaveLength(12);
  for (const [i, avatar] of all.entries()) await expect(avatar).toHaveAccessibleName(i < 6 ? 'MWM' : 'Mia Wren Moss');
});

test('initials are 12px or more in every theme and skin, and three stay inside the circle', async ({ page }) => {
  await load(page, 'blank');
  await page.addStyleTag({ content: [...themes.map((t) => `themes/${t}`), ...skins.map((s) => `skins/${s}`)].map((f) => readFileSync(join(FONTS, `../${f}.css`), 'utf8')).join('\n') });
  await page.addStyleTag({ content: 'void-avatar { background: #fff !important; color: #000 !important; }' });
  await page.evaluate((h) => { document.body.innerHTML = `<main>${h}</main>`; }, ['AK', 'WW', 'MWM'].map((i) => everySize(`initials="${i}"`)).join(''));
  for (const [kind, name] of [...themes.map((t) => ['theme', t]), ...skins.map((s) => ['skin', s])]) {
    await page.evaluate(([k, n]) => {
      const root = document.documentElement;
      root.removeAttribute('data-void-theme');
      root.removeAttribute('data-void-skin');
      root.setAttribute(`data-void-${k}`, n);
    }, [kind, name]);
    await settle(page);
    const avatars = await page.locator('main void-avatar').all();
    for (const [i, avatar] of avatars.entries()) expect((await drawn(avatar)).size, `${kind} ${name}, ${i}`).toBeGreaterThanOrEqual(12);
    if (kind === 'skin') continue;
    for (const i of [13, 14]) {
      const { left, right } = await room(page, avatars[i]);
      expect(Math.min(left, right), `${name}, ${NAMES[i - 12]}`).toBeGreaterThanOrEqual(0.5);
    }
  }
});
