// SPDX-License-Identifier: MIT
//
// Tags without an outline: <void-tag color="auto"> (one of five colours, picked from the text), color="neutral" (grey)
// and --void-tag-color (a colour a person picked). The rule and the order of the five colours never change, or every
// tag's colour would: the numbers below are pinned (the unit tests pin more of them). lint:contrast proves the same
// pairs over every setting of the knobs; here they are measured as drawn.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, styledBeforeScript, type Locator, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { skins, themes } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { skins: string[]; themes: string[] };

/** One text for each colour, in the order of the colours. */
const NUMBER: Record<string, string> = { payload: '1', weather: '2', 'tag-42': '3', orbit: '4', antenna: '5' };
const ONE_OF_EACH = Object.keys(NUMBER);
const LONG = 'ground-station-maintenance-window';
const tag = (text: string, attrs = 'color="auto"') => `<void-tag ${attrs}>${text}</void-tag>`;

/** Every hue in steps of 30 degrees, light and dark, weak and strong, and the ones with no hue. */
const PICKED = ['#ffffff', '#000000', '#808080', '#ffff00'];
for (let hue = 0; hue < 360; hue += 30) for (const l of [0.3, 0.85]) for (const c of [0.05, 0.25]) PICKED.push(`oklch(${l} ${c} ${hue})`);

async function show(page: Page, html: string, { skin = '', theme = '', scheme = 'dark', dir = 'ltr' } = {}) {
  await load(page, 'blank');
  if (skin) await page.addStyleTag({ content: readFileSync(join(DIST, `skins/${skin}.css`), 'utf8') });
  if (theme) await page.addStyleTag({ content: readFileSync(join(DIST, `themes/${theme}.css`), 'utf8') });
  await page.evaluate(([h, k, t, s, d]) => {
    const root = document.documentElement;
    root.dir = d;
    Object.assign(root.dataset, { theme: s, animSpeed: 'off', ...(k && { voidSkin: k }), ...(t && { voidTheme: t }) });
    document.body.innerHTML = h;
  }, [html, skin, theme, scheme, dir]);
  await settle(page);
}

/** The lowest contrast of the words in each tag against what is painted behind them, as "ratio where: text". */
const contrast = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const cx = canvas.getContext('2d', { willReadFrequently: true })!;
    const lum = () => {
      const [r, g, b] = [...cx.getImageData(0, 0, 1, 1).data].map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    // Painted one over the other, so that a thin tint is not rounded by itself.
    const paint = (c: string) => { cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); };
    return [...document.querySelectorAll('void-tag')].map((e) => {
      const layers: string[] = [];
      for (let p: Element | null = e; p; p = p.parentElement) {
        layers.push(getComputedStyle(p).backgroundColor);
        // The row of a tree item is drawn by its ::after, behind its children.
        if (p.localName === 'void-tree-item') layers.push(getComputedStyle(p, '::after').backgroundColor);
      }
      paint('#fff');
      for (const c of layers.reverse()) paint(c);
      const under = lum();
      paint(getComputedStyle(e).color);
      const [hi, lo] = [under, lum()].sort((a, b) => b - a);
      return { ratio: (hi + 0.05) / (lo + 0.05), what: `${e.closest('[data-where]')?.getAttribute('data-where')}: ${e.getAttribute('style') ?? e.textContent}` };
    });
  });

const places = (tags: string) => `
  <div data-where="page">${tags}</div>
  <void-card data-where="card"><void-card-body>${tags}</void-card-body></void-card>
  <void-card variant="elevated" data-where="raised card"><void-card-body>${tags}</void-card-body></void-card>
  <void-list><void-list-item selected data-where="selected row">${tags}</void-list-item></void-list>
  <void-tree aria-label="T" value="a"><void-tree-item value="a" data-where="selected tree item"><void-tree-item-label>${tags}</void-tree-item-label></void-tree-item></void-tree>
  <void-nav-links orientation="vertical" data-where="current link"><a href="#a" aria-current="page">${tags}</a></void-nav-links>
  <void-table><table><tbody><tr aria-selected="true"><td data-where="selected table row">${tags}</td></tr></tbody></table></void-table>
  <div data-where="highlighted row" style="background: var(--void-color-bg-hover)">${tags}</div>
  <div data-where="pressed row" style="background: var(--void-color-bg-active)">${tags}</div>
  <void-sidebar data-where="sidebar">${tags}</void-sidebar>
  <void-alert variant="filled" color="error"><void-alert-description data-where="filled alert">${tags}</void-alert-description></void-alert>`;

const looks = [{}, ...skins.map((skin) => ({ skin })), ...themes.map((theme) => ({ theme }))] as Array<{ skin?: string; theme?: string }>;
for (const look of looks) {
  for (const scheme of ['dark', 'light']) {
    test(`WordsAreReadable: 4.5:1 wherever a tag is, whatever colour was picked (${look.skin ?? look.theme ?? 'default'}, ${scheme})`, async ({ page }) => {
      const tags = [...ONE_OF_EACH.map((n) => tag(n)), tag('+2', 'color="neutral"'), ...PICKED.map((c) => tag('x', `style="--void-tag-color: ${c}"`))].join(' ');
      await show(page, places(tags), { ...look, scheme });
      const all = await contrast(page);
      expect(all.length).toBe(11 * (6 + PICKED.length));
      expect(all.filter((t) => t.ratio < 4.5).map((t) => `${t.ratio.toFixed(2)} ${t.what}`)).toEqual([]);
    });
  }
}

const color = (l: Locator) => l.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]);

test('SameTextSameColour: the number comes from the text, and each number has its own colour', async ({ page }) => {
  await show(page, [...ONE_OF_EACH, ' Payload '].map((n) => tag(n)).join(''));
  const tags = page.locator('void-tag');
  const drawn: string[] = [];
  for (const [i, name] of ONE_OF_EACH.entries()) {
    await expect(tags.nth(i)).toHaveAttribute('data-void-color', NUMBER[name]);
    drawn.push((await color(tags.nth(i))).join());
  }
  expect(new Set(drawn).size).toBe(5);
  expect((await color(tags.nth(5))).join()).toBe(drawn[0]);
});

test('ColourIsThereBeforeAnythingIsPainted, and follows the text and color-key', async ({ page }) => {
  await show(page, '');
  const picked = await page.evaluate(() => {
    document.body.innerHTML = '<void-tag color="auto">payload</void-tag>';
    return document.querySelector('void-tag')!.getAttribute('data-void-color');
  });
  expect(picked).toBe('1');
  const t = page.locator('void-tag');
  await t.evaluate((e) => { e.firstChild!.nodeValue = 'orbit'; });
  await expect(t).toHaveAttribute('data-void-color', '4');
  await t.evaluate((e) => e.setAttribute('color-key', 'weather'));
  await expect(t).toHaveAttribute('data-void-color', '2');
  await t.evaluate((e) => e.removeAttribute('color-key'));
  await expect(t).toHaveAttribute('data-void-color', '4');
  await t.evaluate((e) => e.setAttribute('color', 'default'));
  await expect(t).not.toHaveAttribute('data-void-color');
});

test('ShapeWithoutAnOutline: 24px high, soft corners, no border; square under Slab; the plain tag stays a pill', async ({ page }) => {
  const html = [tag('payload'), tag('+2', 'color="neutral"'), tag('x', 'style="--void-tag-color: teal"'), tag('payload', 'color="auto" size="sm"'), tag('payload', 'color="auto" size="lg"'), tag('plain', '')].join('');
  for (const [look, radius] of [[{}, '3px'], [{ theme: 'aurora' }, '6px'], [{ skin: 'slab' }, '0px']] as const) {
    await show(page, html, look);
    const s = await page.locator('void-tag').evaluateAll((all) => all.map((e) => {
      const c = getComputedStyle(e);
      return [e.getBoundingClientRect().height, c.borderTopWidth, c.borderTopLeftRadius, Math.round(parseFloat(c.fontSize) * 10) / 10];
    }));
    expect(s.slice(0, 5)).toEqual([[24, '0px', radius, 14], [24, '0px', radius, 14], [24, '0px', radius, 14], [20, '0px', radius, 12], [28, '0px', radius, 14.9]]);
    expect(s[5][1]).toBe('skin' in look ? '2px' : '1px');
  }
});

test('ServerDrawsTheSame: no change of size when the script arrives, and none of colour where the server wrote the number', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route('**/build/ui.js', async (route) => {
    await held;
    await route.continue();
  });
  const tags = `${tag('payload', 'color="auto" data-void-color="1"')}${tag('orbit')}${tag(LONG, 'color="auto" data-void-color="5" removable')}${tag('x', 'style="--void-tag-color: #3b82f6"')}`;
  await page.route('**/blank', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace(/<body[^>]*>/, (body) => `${body}<main>${tags}<p id="after">After</p></main>`) });
  });
  await page.goto('/blank', { waitUntil: 'commit' });
  await styledBeforeScript(page);
  const read = () => page.locator('main void-tag').evaluateAll((all) => all.map((e) => [e.getBoundingClientRect().width, e.getBoundingClientRect().height, getComputedStyle(e).color, e.getAttribute('data-void-color')]));
  expect(await page.evaluate(() => !!customElements.get('void-tag'))).toBe(false);
  const before = await read();
  release();
  await page.waitForFunction(() => typeof (window as any).__settle === 'function' && !!customElements.get('void-tag'), undefined, { polling: 50 });
  await settle(page);
  const after = await read();
  expect(after.map((r) => r.slice(0, 2))).toEqual(before.map((r) => r.slice(0, 2)));
  for (const i of [0, 2, 3]) expect(after[i].slice(2)).toEqual(before[i].slice(2));
  expect(after[1][3]).toBe('4');
});

test('PickedColourWins over every other colour, also when it is set from script, and stands on its own', async ({ page }) => {
  await show(page, ['color="auto"', 'color="error"', 'color="neutral"', ''].map((a) => tag('payload', `${a} style="--void-tag-color: #3b82f6"`)).join('') + tag('payload'));
  const tags = page.locator('void-tag');
  const first = await color(tags.nth(0));
  for (const i of [1, 2, 3]) expect(await color(tags.nth(i))).toEqual(first);
  expect(await color(tags.nth(4))).not.toEqual(first);
  await tags.nth(4).evaluate((e: HTMLElement) => e.style.setProperty('--void-tag-color', '#3b82f6'));
  expect(await color(tags.nth(4))).toEqual(first);
  await tags.nth(4).evaluate((e: HTMLElement) => e.style.removeProperty('--void-tag-color'));
  expect(await color(tags.nth(4))).not.toEqual(first);
});

test('PickedColourKeepsItsHue: a light yellow, a dark blue and an orange', async ({ page }) => {
  for (const scheme of ['dark', 'light']) {
    await show(page, ['#fde68a', '#1e3a8a', '#f97316'].map((c) => tag('x', `style="--void-tag-color: ${c}"`)).join(''), { scheme });
    const off = await page.locator('void-tag').evaluateAll((all) => all.map((e) => {
      const canvas = document.createElement('canvas').getContext('2d')!;
      const hue = (c: string) => {
        canvas.fillStyle = c;
        canvas.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
        const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
        const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
        return (Math.atan2(0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s) * 180) / Math.PI;
      };
      const d = Math.abs(hue(getComputedStyle(e).color) - hue((e as HTMLElement).style.getPropertyValue('--void-tag-color'))) % 360;
      return Math.min(d, 360 - d);
    }));
    for (const d of off) expect(d, scheme).toBeLessThan(12);
  }
});

const isCut = (l: Locator) => l.evaluate((e) => {
  const range = document.createRange();
  range.selectNodeContents(e);
  const s = getComputedStyle(e);
  return range.getBoundingClientRect().width > e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) + 0.5;
});

test('LongTextEndsInAnEllipsis at about 20 characters, in a cluster too, and a setting changes it', async ({ page }) => {
  await show(page, `<void-cluster>${tag('twenty-characters-ab')}${tag(LONG)}${tag(LONG, 'color="auto" size="sm"')}${tag(LONG, 'color="auto" size="lg"')}${tag(LONG, 'color="auto" removable')}${tag(LONG, 'color="auto" style="--void-tag-width: 40rem"')}${tag(LONG, '')}</void-cluster>
    <div style="width: 80px">${tag(LONG)}</div>`);
  const tags = page.locator('void-tag');
  expect(await Promise.all([0, 1, 2, 3, 4, 5, 7].map((i) => isCut(tags.nth(i))))).toEqual([false, true, true, true, true, false, true]);
  expect(await tags.evaluateAll((all) => all.map((e) => getComputedStyle(e).textOverflow))).toEqual([...Array(6).fill('ellipsis'), 'clip', 'ellipsis']);
  // The whole text stays in the page for a screen reader.
  await expect(tags.nth(1)).toHaveText(LONG);
  const widths = await tags.evaluateAll((all) => all.map((e) => e.getBoundingClientRect().width));
  expect(widths[1]).toBeGreaterThan(150);
  expect(widths[1]).toBeLessThan(180);
  expect(widths[7]).toBe(80);
});

test('WholeTextOnHover: a title while the pointer is there, and only on a shortened tag', async ({ page }) => {
  await show(page, `${tag(LONG)} ${tag('payload')} ${tag(LONG, 'color="auto" title="Mine"')}`);
  const tags = page.locator('void-tag');
  await expect(tags.nth(0)).not.toHaveAttribute('title');
  await tags.nth(0).hover();
  await expect(tags.nth(0)).toHaveAttribute('title', LONG);
  await tags.nth(1).hover();
  await expect(tags.nth(0)).not.toHaveAttribute('title');
  await expect(tags.nth(1)).not.toHaveAttribute('title');
  await tags.nth(2).hover();
  await tags.nth(1).hover();
  await expect(tags.nth(2)).toHaveAttribute('title', 'Mine');
});

for (const [what, html, inner] of [['the remove button', tag(LONG, 'color="auto" removable'), 'button'], ['a link', tag(`<a href="#x">${LONG}</a>`), 'a']] as const) {
  test(`WholeTextWithTheKeyboard: while ${what} has focus, until Escape`, async ({ page }) => {
    await show(page, `<div style="padding: 6rem 2rem"><a href="#before" id="before">Before</a> ${html} ${tag('payload', 'color="auto" removable')}</div>`);
    const whole = page.locator('.void-tag-whole-name');
    await page.locator('#before').focus();
    await page.keyboard.press('Tab');
    await expect(page.locator(`void-tag ${inner}`).first()).toBeFocused();
    await expect(whole).toBeVisible();
    await expect(whole).toHaveText(LONG);
    const ring = await page.locator('void-tag').first().evaluate((e, sel) => [e, e.querySelector(sel)!].map((n) => getComputedStyle(n).outlineStyle), inner);
    expect(ring).toContain('solid');
    await page.keyboard.press('Escape');
    await expect(whole).toHaveCount(0);
    await expect(page.locator(`void-tag ${inner}`).first()).toBeFocused();
    await page.locator('#before').focus();
    await page.keyboard.press('Tab');
    await expect(whole).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(whole).toHaveCount(0);
    // The tag that fits shows nothing.
    await expect(page.locator('void-tag').nth(1).locator('button')).toBeFocused();
  });
}

for (const dir of ['ltr', 'rtl']) {
  test(`RemoveButtonHasItsRoom: inside the tag, after the text, and it removes the tag (${dir})`, async ({ page }) => {
    await show(page, tag(LONG, 'color="auto" removable') + tag('ab', 'color="neutral" removable size="sm"'), { dir });
    for (const t of await page.locator('void-tag').all()) {
      const r = await t.evaluate((e) => {
        const [o, b] = [e.getBoundingClientRect(), e.querySelector('button')!.getBoundingClientRect()];
        const rtl = getComputedStyle(e).direction === 'rtl';
        const end = rtl ? b.left - o.left : o.right - b.right;
        const text = parseFloat(getComputedStyle(e).paddingInlineEnd);
        return { end, clear: text - end - b.width, middle: Math.abs(b.top + b.height / 2 - o.top - o.height / 2), pad: parseFloat(getComputedStyle(e).paddingInlineStart) };
      });
      expect(r.end).toBeCloseTo(r.pad, 1);
      expect(r.clear).toBeGreaterThanOrEqual(3.5);
      expect(r.middle).toBeLessThan(0.6);
    }
    await page.getByRole('button', { name: `Remove ${LONG}` }).click();
    await expect(page.locator('void-tag')).toHaveCount(1);
  });
}

test('SelectedRowThatInverts: under Slab the tag looks as it does on the page', async ({ page }) => {
  for (const scheme of ['light', 'dark']) {
    await show(page, `${tag('payload')}<void-list><void-list-item selected>${tag('payload')}</void-list-item></void-list>`, { skin: 'slab', scheme });
    const shots = await Promise.all([0, 1].map((i) => page.locator('void-tag').nth(i).evaluate((e) => {
      const cx = document.createElement('canvas').getContext('2d')!;
      for (const c of [getComputedStyle(document.body).backgroundColor, getComputedStyle(e).backgroundColor]) { cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); }
      return [...cx.getImageData(0, 0, 1, 1).data, getComputedStyle(e).color];
    })));
    expect(shots[1], scheme).toEqual(shots[0]);
  }
});

test('forced colours: the tag has an edge and the words the text colour', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit does not emulate forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  await show(page, [tag('payload'), tag('+2', 'color="neutral"'), tag('x', 'style="--void-tag-color: #ffff00"')].join(''));
  for (const t of await page.locator('void-tag').all()) {
    const s = await t.evaluate((e) => {
      const probe = document.body.appendChild(document.createElement('i'));
      probe.style.cssText = 'color: CanvasText; background: Canvas';
      const [c, p] = [getComputedStyle(e), getComputedStyle(probe)];
      return [[c.outlineStyle, c.outlineWidth, c.outlineColor, c.color], ['solid', '1px', p.color, p.color]];
    });
    expect(s[0]).toEqual(s[1]);
  }
});

test('print keeps the fill, which is the shape of the tag', async ({ page }) => {
  await show(page, tag('payload'));
  await page.emulateMedia({ media: 'print' });
  expect(await page.locator('void-tag').evaluate((e) => getComputedStyle(e).getPropertyValue('print-color-adjust') || getComputedStyle(e).getPropertyValue('-webkit-print-color-adjust'))).toBe('exact');
});

test('HiddenTags: three in sight, the rest read by a screen reader, and the count hidden from it', async ({ page }) => {
  await show(page, `<void-cluster role="list" aria-label="Tags">${['payload', 'weather', 'orbit'].map((n) => tag(n)).join('')}
    <span role="listitem" class="more">antenna</span><span role="listitem" class="more">archive</span>
    ${tag('+2', 'color="neutral" aria-hidden="true"')}</void-cluster>
    <style>.more { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); }</style>`);
  await expect(page.getByRole('list', { name: 'Tags' }).getByRole('listitem')).toHaveText(['payload', 'weather', 'orbit', 'antenna', 'archive']);
});
