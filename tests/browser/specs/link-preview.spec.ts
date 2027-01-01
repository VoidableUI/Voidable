// SPDX-License-Identifier: MIT
//
// Real-browser checks for the CSS-only <void-link-preview>: one link that covers the card, sizes that follow the room
// and not the window, texts that are cut and never widen it, a tint made from any colour a site sends, and a height
// that is known before the picture is there.
import { test, expect, load, settle, type Locator, type Page } from '../helpers/test';
import { addAxe } from '../helpers/axe';

const svg = (w: number, h: number, fill = 'teal') =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${fill}"/></svg>`)}`;

interface Card { attrs?: string; tint?: string; img?: string | null; site?: string | null; title?: string; text?: string | null }

const PICTURE = `<img src="${svg(1200, 630)}" alt="" width="1200" height="630">`;
const SQUARE = `<img src="${svg(300, 300)}" alt="" width="300" height="300">`;

const card = ({ attrs = '', tint, img = PICTURE, site = 'Field Notes', title = 'Reading ice from the air', text = 'What a survey flight sees in an hour, and what it misses.' }: Card = {}) => `
  <void-link-preview ${attrs} ${tint === undefined ? '' : `style="--void-link-preview-tint: ${tint}"`}>
    ${img ?? ''}
    ${site === null ? '' : `<void-link-preview-site><img src="${svg(16, 16, 'orange')}" alt=""> ${site}</void-link-preview-site>`}
    <void-link-preview-title><a href="#page">${title}</a></void-link-preview-title>
    ${text === null ? '' : `<void-link-preview-description>${text}</void-link-preview-description>`}
  </void-link-preview>`;

async function mount(page: Page, html: string, root: Record<string, string> = {}): Promise<void> {
  await page.evaluate(([markup, attrs]) => {
    for (const [k, v] of Object.entries(attrs)) document.documentElement.setAttribute(k, v);
    document.querySelector('main')!.innerHTML = markup;
  }, [html, root] as const);
  await settle(page);
}

const box = (l: Locator) => l.evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
});

/** Cards one under the other, each from a whole pixel, so that an edge is drawn on one row of pixels. */
const rows = (html: string, height = 120) => `<div style="display: grid; grid-auto-rows: ${height}px; align-items: start">${html}</div>`;

/** The colour drawn at a point of each card, x and y from its top left corner (negative: from the right or bottom). */
async function pixels(page: Page, cards: Locator, x: number, y: number): Promise<number[][]> {
  const shot = (await page.screenshot({ fullPage: true, animations: 'disabled', scale: 'css' })).toString('base64');
  const points = await cards.evaluateAll((els, [dx, dy]) => els.map((el) => {
    const r = el.getBoundingClientRect();
    return [Math.floor((dx < 0 ? r.right : r.left) + window.scrollX + dx), Math.floor((dy < 0 ? r.bottom : r.top) + window.scrollY + dy)];
  }), [x, y]);
  return page.evaluate(async ([data, at]) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0);
    return at.map(([px, py]) => [...g.getImageData(px, py, 1, 1).data].slice(0, 3));
  }, [shot, points] as const);
}

/** The same colour, give or take the rounding of an edge that is not on a whole pixel. */
const like = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) <= 3);

/** The lowest contrast of the title, the name and the description of each card on the fill that is drawn. */
async function contrast(page: Page, cards: Locator): Promise<number[]> {
  // Between the edge and the text, in the padding: nothing but the fill.
  const fills = await pixels(page, cards, 8, -8);
  return cards.evaluateAll((els, under) => {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    const lum = (rgb: number[]) => {
      const [r, gr, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * gr + 0.0722 * b;
    };
    return els.map((el, i) => Math.min(...['void-link-preview-site', 'void-link-preview-title a', 'void-link-preview-description'].map((s) => {
      g.fillStyle = `rgb(${under[i].join(' ')})`;
      g.fillRect(0, 0, 1, 1);
      g.fillStyle = getComputedStyle(el.querySelector(s)!).color;
      g.fillRect(0, 0, 1, 1);
      const [hi, lo] = [lum([...g.getImageData(0, 0, 1, 1).data].slice(0, 3)), lum(under[i])].sort((a, b) => b - a);
      return (hi + 0.05) / (lo + 0.05);
    })));
  }, fills);
}

test.beforeEach(async ({ page }) => {
  await load(page, '/blank');
});

test('a link preview is one link: it covers the card, has the name of the title and a ring around the card', async ({ page }) => {
  for (const size of ['sm', 'md', 'lg']) {
    await mount(page, `<button>Before</button>${card({ attrs: `size="${size}"`, tint: '#2f6f4f' })}<button>After</button>`);
    const preview = page.locator('void-link-preview');
    await expect(preview.getByRole('link')).toHaveCount(1);
    await expect(preview.getByRole('link', { name: 'Reading ice from the air', exact: true })).toBeVisible();

    const covered = await preview.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const link = el.querySelector('a');
      const points = [[r.left + 8, r.top + r.height / 2], [r.right - 8, r.top + r.height / 2], [r.left + r.width / 2, r.top + 1], [r.left + r.width / 2, r.bottom - 1], [r.right - 30, r.top + 40]];
      return points.map(([x, y]) => document.elementFromPoint(x, y) === link);
    });
    expect(covered, `size ${size}`).toEqual([true, true, true, true, true]);

    await page.getByRole('button', { name: 'Before' }).focus();
    await page.keyboard.press('Tab');
    await expect(preview.getByRole('link')).toBeFocused();
    const ring = await preview.evaluate((el) => {
      const s = getComputedStyle(el.querySelector('a')!, '::after');
      return { style: s.outlineStyle, outline: parseFloat(s.outlineWidth), w: parseFloat(s.width), h: parseFloat(s.height), own: getComputedStyle(el.querySelector('a')!).outlineStyle };
    });
    const r = await box(preview);
    expect(ring).toMatchObject({ style: 'solid', outline: 2, own: 'none' });
    expect(Math.abs(ring.w - r.w)).toBeLessThan(0.5);
    expect(Math.abs(ring.h - r.h)).toBeLessThan(0.5);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'After' })).toBeFocused();
  }
});

const MAX = { sm: 480, md: 440, lg: 640 } as const;

for (const width of [1440, 390, 320]) {
  test(`the three sizes keep to the room they have at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const cards = (['sm', 'md', 'lg'] as const).map((s) => card({ attrs: `size="${s}"` })).join('');
    // The page, a column of a fixed width, a parent as wide as its content, and a row with something beside it.
    await mount(page, `
      <div data-room>${cards}</div>
      <div data-room style="width: 180px">${cards}</div>
      <div data-room style="width: fit-content; max-width: 100%">${cards}</div>
      <div data-room style="display: grid">${cards}</div>
      <div style="display: flex; gap: 8px"><span style="flex: 0 0 40px">x</span><div data-room style="display: flex; flex-direction: column; align-items: flex-start; flex: 1; min-width: 0">${cards}</div></div>`);
    const seen = await page.locator('[data-room]').evaluateAll((rooms) => rooms.map((room) => ({
      room: room.parentElement!.closest('div') ? room.getBoundingClientRect().width : Math.min(room.getBoundingClientRect().width, room.parentElement!.clientWidth),
      cards: [...room.querySelectorAll('void-link-preview')].map((c) => {
        const img = c.querySelector(':scope > img')!.getBoundingClientRect();
        return { size: c.getAttribute('size') as 'sm' | 'md' | 'lg', w: c.getBoundingClientRect().width, inner: c.clientWidth, scroll: c.scrollWidth, img: [img.width, img.height] };
      }),
    })));
    for (const { room, cards: list } of seen) for (const c of list) {
      expect(Math.abs(c.w - Math.min(MAX[c.size], room)), `${c.size} in ${room}px is ${c.w}px`).toBeLessThan(1);
      // The stretched link lies over the edge too.
      expect(c.scroll).toBeLessThanOrEqual(c.inner + 1);
      if (c.size === 'sm') {
        expect(Math.round(c.img[1])).toBe(84);
        expect(c.img[0]).toBeLessThanOrEqual(160.5);
        expect(c.img[0]).toBeLessThanOrEqual(c.inner * 0.4);
        if (c.w === MAX.sm) expect(Math.round(c.img[0])).toBe(160);
      } else {
        expect(Math.abs(c.img[0] - c.inner)).toBeLessThan(0.5);
        expect(Math.abs(c.img[0] / c.img[1] - 1200 / 630)).toBeLessThan(0.02);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test('a square picture is square in sm, and the card is as high as its text or its picture', async ({ page }) => {
  await mount(page, card({ attrs: 'size="sm"', img: SQUARE, text: null }) + card({ attrs: 'size="sm"', img: SQUARE, title: 'A longer title that takes the two lines it may have beside the small picture of the site' }));
  const m = await page.locator('void-link-preview').evaluateAll((els) => els.map((el) => {
    const r = el.getBoundingClientRect();
    const i = el.querySelector(':scope > img')!.getBoundingClientRect();
    const first = el.querySelector('void-link-preview-site')!.getBoundingClientRect();
    const last = el.lastElementChild!.getBoundingClientRect();
    return { img: [Math.round(i.width), Math.round(i.height)], end: Math.round(r.right - i.right), h: r.height, text: last.bottom - first.top, above: first.top - r.top, below: r.bottom - last.bottom };
  }));
  for (const c of m) {
    expect(c.img).toEqual([84, 84]);
    expect(c.end).toBe(17);
    expect(Math.abs(c.h - (Math.max(84, c.text) + 34))).toBeLessThan(1);
    expect(Math.abs(c.above - c.below), 'the text is in the middle').toBeLessThan(1);
  }
});

test('long titles, names and addresses are cut and never widen the card', async ({ page }) => {
  const url = `https://example.org/${'a-very-long-path/'.repeat(20)}`;
  const word = 'x'.repeat(400);
  const words = 'A sentence that goes on and on. '.repeat(30);
  for (const size of ['sm', 'md', 'lg']) {
    await mount(page, [url, word, words].map((t) => `<div style="width: 300px">${card({ attrs: `size="${size}"`, site: t, title: t, text: t })}</div>`).join(''));
    const m = await page.locator('void-link-preview').evaluateAll((els) => els.map((el) => {
      const lines = (s: string) => {
        const p = el.querySelector(s)!;
        return Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight));
      };
      return { w: el.getBoundingClientRect().width, over: Math.max(0, el.scrollWidth - el.clientWidth - 1), lines: ['void-link-preview-site', 'void-link-preview-title', 'void-link-preview-description'].map(lines) };
    }));
    for (const c of m) expect(c, size).toEqual({ w: 300, over: 0, lines: [1, 2, size === 'sm' ? 2 : 3] });
    // Focus must not scroll the cut title to lines that are hidden.
    await page.getByRole('link').last().focus();
    expect(await page.locator('void-link-preview-title').last().evaluate((el) => el.scrollTop)).toBe(0);
  }
});

test('every part but the title may be missing, and leaves no gap', async ({ page }) => {
  const none = { img: null, site: null, text: null };
  for (const size of ['sm', 'md', 'lg']) {
    await mount(page, [none, { ...none, site: 'Field Notes' }, { ...none, text: 'Short text' }, { ...none, img: PICTURE }, { img: null }].map((c) => card({ ...c, attrs: `size="${size}"` })).join(''));
    const m = await page.locator('void-link-preview').evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect();
      const kids = [...el.children].filter((c) => c.tagName !== 'IMG').map((c) => c.getBoundingClientRect());
      const img = el.querySelector(':scope > img')?.getBoundingClientRect();
      const beside = el.getAttribute('size') === 'sm';
      return { top: kids[0].top - (img && !beside ? img.bottom : r.top), bottom: r.bottom - kids.at(-1)!.bottom, gaps: kids.slice(1).map((k, i) => Math.round(k.top - kids[i].bottom)), h: r.height, img: !!img };
    }));
    m.forEach((c, i) => {
      if (c.img && size === 'sm') expect(Math.round(c.h)).toBe(84 + 34);
      else {
        expect(Math.round(c.top), `${size} ${i}`).toBe(c.img ? 16 : 17);
        expect(Math.round(c.bottom), `${size} ${i}`).toBe(17);
      }
      for (const g of c.gaps) expect(g).toBe(4);
    });
  }
});

for (const scheme of ['dark', 'light'] as const) {
  test(`no colour leaves the card without a fill or hard to read (${scheme})`, async ({ page }) => {
    const NORMAL = [undefined, 'transparent', 'not-a-colour', '#12', 'rgb(1 2', 'red blue', 'url(x.png)', '12px', '#ff000000', 'rgb(255 0 0 / 0)', 'inherit', 'var(--nothing)', ''];
    const TINT = ['currentcolor', '#ff00004d', 'rgb(0 0 255 / 0.05)', 'white', 'black', '#ff5c00', 'oklch(1 0.4 140)', 'color(display-p3 0 1 0)', 'hsl(none 100% 50%)', 'RebeccaPurple'];
    const html = rows([...NORMAL, ...TINT].map((tint) => card({ img: null, tint })).join(''));
    for (const [wrapper, end] of [['<div>', '</div>'], [`<void-media><img src="${svg(40, 40, 'white')}" alt=""><void-media-content>`, '</void-media-content></void-media>']]) {
      await mount(page, wrapper + html + end, { 'data-theme': scheme });
      const cards = page.locator('void-link-preview');
      const fill = await pixels(page, cards, 8, -8);
      const edge = await pixels(page, cards, 60, 0);
      NORMAL.forEach((tint, i) => {
        expect(fill[i], `fill of ${tint}`).toEqual(fill[0]);
        expect(like(edge[i], edge[0]), `edge of ${tint}: ${edge[i]}, not ${edge[0]}`).toBe(true);
      });
      const light = (rgb: number[]) => (Math.max(...rgb) + Math.min(...rgb)) / 2;
      TINT.forEach((tint, i) => {
        const v = light(fill[NORMAL.length + i]);
        // On a picture everything is dark, in both schemes.
        if (scheme === 'dark' || wrapper !== '<div>') expect(v, `fill of ${tint}`).toBeLessThan(40);
        else expect(v, `fill of ${tint}`).toBeGreaterThan(232);
        expect(fill[NORMAL.length + i], `${tint} is a tint`).not.toEqual(fill[0]);
      });
      for (const [i, r] of (await contrast(page, cards)).entries()) expect(r, `text on ${[...NORMAL, ...TINT][i]}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  for (const [surface, wrapper, end] of [
    ['the page', '<div>', '</div>'],
    ['a picture', `<void-media><img src="${svg(40, 40, 'white')}" alt=""><void-media-content>`, '</void-media-content></void-media>'],
    ['glass', '<void-glass>', '</void-glass>'],
  ]) {
    test(`text keeps 4.5:1 on tints of every hue, at rest, hovered and pressed (${scheme}, on ${surface})`, async ({ page }) => {
      const hues = Array.from({ length: 24 }, (_, i) => `oklch(0.65 0.3 ${i * 15})`);
      await mount(page, wrapper + hues.map((tint) => card({ img: null, tint })).join('') + end, { 'data-theme': scheme });
      const cards = page.locator('void-link-preview');
      for (const r of await contrast(page, cards)) expect(r).toBeGreaterThanOrEqual(4.5);
      const rest = (await pixels(page, cards, 8, -8))[3];
      await cards.nth(3).hover();
      const hovered = (await pixels(page, cards, 8, -8))[3];
      expect(hovered).not.toEqual(rest);
      expect((await contrast(page, cards))[3]).toBeGreaterThanOrEqual(4.5);
      await page.mouse.down();
      expect((await pixels(page, cards, 8, -8))[3]).not.toEqual(hovered);
      expect((await contrast(page, cards))[3]).toBeGreaterThanOrEqual(4.5);
      await page.mouse.up();
    });
  }
}

test('without a tint it looks like a linked card, at rest, hovered and pressed, in every skin', async ({ page }) => {
  for (const skin of ['none', 'loft', 'slab']) {
    if (skin !== 'none') await page.addStyleTag({ url: `/build/${skin}.css` });
    await mount(page, rows(`${card()}<void-card><void-card-header><void-card-title><a href="#c">Card</a></void-card-title></void-card-header></void-card>${card({ tint: 'teal' })}`, 400), { 'data-void-skin': skin });
    const look = (l: Locator) => l.evaluate((el) => {
      const s = getComputedStyle(el);
      return [s.backgroundColor, s.borderTopColor, s.borderTopWidth, s.borderTopLeftRadius, s.boxShadow];
    });
    const preview = page.locator('void-link-preview').first();
    const linked = page.locator('void-card');
    expect(await look(preview), skin).toEqual(await look(linked));
    const states: string[][][] = [];
    for (const l of [preview, linked]) {
      await l.hover();
      const hovered = await look(l);
      await page.mouse.down();
      states.push([hovered, await look(l)]);
      await page.mouse.up();
    }
    await page.mouse.move(0, 0);
    expect(states[0], skin).toEqual(states[1]);
    // With a tint, a skin keeps the edge of its cards: none in Loft, ink in Slab.
    if (skin === 'slab') {
      const [[plain], [tinted]] = [await pixels(page, preview, 200, 0), await pixels(page, page.locator('void-link-preview').last(), 200, 0)];
      expect(like(tinted, plain), `${tinted}, not ${plain}`).toBe(true);
    }
    if (skin === 'loft') {
      const tinted = page.locator('void-link-preview').last();
      const [[edge], [fill]] = [await pixels(page, tinted, 200, -2), await pixels(page, tinted, 200, -8)];
      expect(like(edge, fill), `${edge}, not ${fill}`).toBe(true);
    }
  }
});

test('right to left: the picture is at the left in sm, and the bars start at the right', async ({ page }) => {
  await mount(page, `${card({ attrs: 'size="sm"' })}<void-link-preview loading></void-link-preview>`, { dir: 'rtl' });
  const m = await page.locator('void-link-preview').first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    const i = el.querySelector(':scope > img')!.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(el.querySelector('a')!);
    return { img: i.left - r.left, text: r.right - range.getBoundingClientRect().right };
  });
  expect(Math.round(m.img)).toBe(17);
  expect(Math.abs(m.text - 17)).toBeLessThan(1);
  const loading = page.locator('void-link-preview[loading]');
  const [[start], [end], [fill]] = [await pixels(page, loading, -30, 24), await pixels(page, loading, 30, 24), await pixels(page, loading, 8, 8)];
  expect(start).not.toEqual(fill);
  expect(end).toEqual(fill);
});

test('nothing moves when the picture arrives', async ({ page }) => {
  let arrive = () => {};
  const held = new Promise<void>((r) => { arrive = r; });
  await page.route('**/late-*.svg', async (route) => {
    await held;
    const square = route.request().url().includes('square');
    await route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="${square ? 300 : 1200}" height="${square ? 300 : 630}"><rect width="100%" height="100%" fill="teal"/></svg>` });
  });
  const late = (name: string, size: string) => `<img src="/late-${name}.svg" alt="A picture" ${size}>`;
  const wide = late('wide', 'width="1200" height="630"');
  await page.evaluate((html) => { document.querySelector('main')!.innerHTML = html; }, `
    ${['sm', 'md', 'lg'].map((s) => card({ attrs: `size="${s}"`, img: wide })).join('')}
    ${card({ attrs: 'size="sm"', img: late('square', 'width="300" height="300"') })}
    ${card({ img: late('bare', '') })}
    <div style="width: fit-content">${card({ img: wide, site: null, text: null, title: 'Short' })}</div>`);
  const boxes = () => page.locator('void-link-preview, void-link-preview > *').evaluateAll((els) => els.map((el) => {
    const r = el.getBoundingClientRect();
    return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10);
  }));
  const before = await boxes();
  arrive();
  await expect.poll(() => page.locator('void-link-preview > img').evaluateAll((els) => els.every((el) => (el as HTMLImageElement).naturalWidth > 0))).toBe(true);
  await settle(page);
  expect(await boxes()).toEqual(before);
});

test('a picture that fails leaves a quiet box of one colour', async ({ page, browserName }) => {
  await page.route('**/gone.png', (route) => route.fulfill({ status: 404, body: '' }));
  const gone = (alt: string) => `<img src="/gone.png" alt="${alt}" width="1200" height="630">`;
  await mount(page, ['sm', 'md'].flatMap((s) => ['', 'The ice from above'].map((alt) => card({ attrs: `size="${s}"`, img: gone(alt) }))).join(''));
  await expect.poll(() => page.locator('void-link-preview > img').evaluateAll((els) => els.every((el) => (el as HTMLImageElement).complete))).toBe(true);
  const pictures = page.locator('void-link-preview > img');
  // Firefox and WebKit may draw a hairline at the edge: look inside it, where a sign or the text would be.
  const middle = await pixels(page, pictures, -6, -6);
  // WebKit draws its sign in the middle, which no style reaches, and makes a small picture with a text narrow.
  const points = [[6, 6], [9, 9], [12, 12], ...(browserName === 'webkit' ? [] : [[16, 8], [30, 10], [40, 42]])];
  for (const [x, y] of points) expect(await pixels(page, pictures, x, y), `${x}, ${y}`).toEqual(middle);
  await expect(page.getByRole('img', { name: 'The ice from above' })).toHaveCount(2);
});

test('loading shows three bars and nothing else, and is as wide as the card will be', async ({ page }) => {
  await mount(page, `<void-link-preview loading></void-link-preview><void-link-preview loading size="sm"></void-link-preview>${card({ attrs: 'loading', tint: 'red' })}`);
  const loading = page.locator('void-link-preview');
  const sizes = await loading.evaluateAll((els) => els.map((el) => [el.getBoundingClientRect().width, el.getBoundingClientRect().height]));
  expect(sizes).toEqual([[440, 98], [480, 98], [440, 98]]);
  await expect(page.getByRole('link')).toHaveCount(0);
  const [fill] = await pixels(page, loading.first(), 8, 8);
  // The middle of each bar, and the gaps between them.
  for (const [y, bar] of [[24, true], [36, false], [49, true], [61, false], [74, true]] as const) {
    const [at] = await pixels(page, loading.first(), 60, y);
    if (bar) expect(at, `bar at ${y}`).not.toEqual(fill);
    else expect(at, `gap at ${y}`).toEqual(fill);
  }
});

test('forced colours keep an edge and the ring, and drop the tint', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit has no forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  await mount(page, `<button>Before</button>${card({ tint: '#ff5c00' })}`);
  await page.getByRole('button').focus();
  await page.keyboard.press('Tab');
  const m = await page.locator('void-link-preview').evaluate((el) => {
    const system = document.createElement('i');
    system.style.cssText = 'color: CanvasText; background: Highlight; forced-color-adjust: none';
    document.body.append(system);
    const want = getComputedStyle(system);
    return { edge: getComputedStyle(el).borderTopColor === want.color, tint: getComputedStyle(el, '::before').display, ring: getComputedStyle(el.querySelector('a')!, '::after').outlineColor === want.backgroundColor };
  });
  expect(m).toEqual({ edge: true, tint: 'none', ring: true });
});

for (const scheme of ['dark', 'light']) {
  test(`axe finds nothing in any size, with a tint, without one and while loading (${scheme})`, async ({ page }) => {
    await mount(page, ['sm', 'md', 'lg'].map((s) => card({ attrs: `size="${s}"` }) + card({ attrs: `size="${s}"`, tint: '#ff5c00', title: `Another ${s}` })).join('') + '<void-link-preview loading></void-link-preview>', { 'data-theme': scheme });
    await addAxe(page);
    const violations = await page.evaluate(async () => {
      const { axe } = window as unknown as { axe: { run: (c: Element) => Promise<{ violations: { id: string; nodes: { html: string }[] }[] }> } };
      return (await axe.run(document.querySelector('main')!)).violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 120)}`);
    });
    expect(violations, scheme).toEqual([]);
  });
}
