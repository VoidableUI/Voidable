// SPDX-License-Identifier: MIT
//
// The lines of a card, a dialog and a drawer: none under the title while everything fits, one under the title and one
// above the buttons while the content scrolls. They follow the content by themselves, and nothing moves when they come
// or go. A bar with controls (a code block, a diff, a log) keeps its line. Every theme and skin, dark and light.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { themes } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { themes: string[] };
const LOOKS = [...themes.map((theme) => ({ theme, skin: '' })), { theme: '', skin: 'loft' }, { theme: '', skin: 'slab' }];
const SCHEMES = ['dark', 'light'] as const;

type Kind = 'dialog' | 'drawer' | 'card';
interface Options {
  tall?: boolean;
  buttons?: boolean;
  description?: boolean;
  form?: boolean;
}

const TALL = '<div class="tall" style="height: 2400px">Text</div>';

/** One of the three, with the id `box`. A card is 300px at most, in a column. */
function markup(kind: Kind, { tall = false, buttons = true, description = false, form = false }: Options = {}): string {
  const text = description ? `<void-${kind}-description>One line about it.</void-${kind}-description>` : '';
  const title = `<void-${kind}-title>Title</void-${kind}-title>${text}`;
  const head = kind === 'card' ? `<void-card-header>${title}</void-card-header>` : title;
  const end = kind === 'card' ? 'footer' : 'actions';
  const rest = `<void-${kind}-body><p>Some content.</p>${tall ? TALL : ''}</void-${kind}-body>${buttons ? `<void-${kind}-${end}><void-button>Save</void-button></void-${kind}-${end}>` : ''}`;
  const all = `<void-${kind} id="box"${kind === 'card' ? ' scrollable' : ''}>${head}${form ? `<form onsubmit="return false">${rest}</form>` : rest}</void-${kind}>`;
  return kind === 'card' ? `<div style="display: flex; flex-direction: column; height: 300px; width: 400px">${all}</div>` : all;
}

async function show(page: Page, html: string, { theme = '', skin = '', scheme = 'dark' }: { theme?: string; skin?: string; scheme?: string } = {}) {
  await load(page, `/blank?theme=${scheme}`);
  if (theme) await page.addStyleTag({ path: join(DIST, `themes/${theme}.css`) });
  if (skin) await page.addStyleTag({ path: join(DIST, `skins/${skin}.css`) });
  await page.evaluate(
    async ({ html, theme, skin }) => {
      const root = document.documentElement;
      root.setAttribute('data-anim-speed', 'off');
      if (theme) root.setAttribute('data-void-theme', theme);
      if (skin) root.setAttribute('data-void-skin', skin);
      document.getElementById('root')!.innerHTML = html;
      const box = document.getElementById('box') as (HTMLElement & { open?: boolean }) | null;
      if (box && box.localName !== 'void-card') box.open = true;
    },
    { html, theme, skin },
  );
  await settle(page);
}

/** Which lines are drawn: a border with a width that no border image stands in for. */
const lines = (page: Page) =>
  page.evaluate(() => {
    const box = document.getElementById('box')!;
    const drawn = (el: Element | null, side: 'Top' | 'Bottom') => {
      if (!el) return false;
      const cs = getComputedStyle(el);
      return cs[`border${side}Style`] !== 'none' && parseFloat(cs[`border${side}Width`]) > 0 && cs.borderImageSource === 'none';
    };
    const tag = box.localName;
    const heads = box.querySelectorAll(tag === 'void-card' ? 'void-card-header' : `${tag}-title, ${tag}-description`);
    return { top: [...heads].some((el) => drawn(el, 'Bottom')), bottom: drawn(box.querySelector(`${tag}-actions, ${tag}-footer`), 'Top') };
  });

const NONE = { top: false, bottom: false };
const BOTH = { top: true, bottom: true };
const TOP = { top: true, bottom: false };

/** Where every part is, and the first paragraph. */
const places = (page: Page) =>
  page.evaluate(() => {
    const box = document.getElementById('box')!;
    return [...box.querySelectorAll('*')]
      .filter((el) => /-(header|title|description|body|footer|actions)$/.test(el.localName) || el.localName === 'p')
      .map((el) => {
        const { x, y, width } = el.getBoundingClientRect();
        return [el.localName, x, y, width];
      });
  });

const body = (page: Page) => page.locator('#box :is(void-dialog-body, void-drawer-body, void-card-body)');

/** Whether a picture of the edge under the title (or above the buttons) shows a line: a row of another colour. */
async function lineSeen(page: Page, edge: 'top' | 'bottom' = 'top'): Promise<boolean> {
  const clip = await page.evaluate((edge) => {
    const box = document.getElementById('box')!;
    const tag = box.localName;
    if (edge === 'bottom') {
      const r = box.querySelector(`${tag}-actions, ${tag}-footer`)!.getBoundingClientRect();
      return { x: Math.ceil(r.left) + 60, y: Math.round(r.top) - 4, width: 100, height: 10 };
    }
    const heads = [...box.querySelectorAll(tag === 'void-card' ? 'void-card-header' : `${tag}-title, ${tag}-description`)];
    const r = heads.at(-1)!.getBoundingClientRect();
    return { x: Math.ceil(r.left) + 30, y: Math.round(r.bottom) - 6, width: 100, height: 10 };
  }, edge);
  const shot = await page.screenshot({ clip, scale: 'css' });
  return page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const ctx = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height }).getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    const at = (y: number) => [...ctx.getImageData(50, y, 1, 1).data];
    const first = at(0);
    return Array.from({ length: bitmap.height }, (_, y) => at(y)).some((c) => c.some((v, i) => Math.abs(v - first[i]!) > 4));
  }, shot.toString('base64'));
}

for (const { theme, skin } of LOOKS) {
  for (const scheme of SCHEMES) {
    test.describe(`${theme || skin} ${scheme}`, () => {
      const look = { theme, skin, scheme };

      test('CardTitleHasNoLine', async ({ page }) => {
        const card = (more = '') =>
          `<void-card id="box" style="width: 400px; ${more}"><void-card-header><void-card-title>Title</void-card-title><void-button size="sm">Edit</void-button></void-card-header><void-card-body>Text</void-card-body><void-card-footer>Total</void-card-footer></void-card>`;
        await show(page, card(), look);
        // Slab is ruled on purpose.
        expect(await lines(page)).toEqual(skin === 'slab' ? BOTH : NONE);
        expect(await lineSeen(page)).toBe(skin === 'slab');
        await show(page, card('--void-card-header-rule: 2px solid red; --void-card-footer-rule: 2px solid red'), look);
        expect(await lines(page)).toEqual(BOTH);
        expect(await lineSeen(page)).toBe(true);
        await show(page, card('--void-card-header-rule: none; --void-card-footer-rule: none'), look);
        expect(await lines(page)).toEqual(NONE);
      });

      for (const kind of ['dialog', 'drawer', 'card'] as const) {
        const ruled = kind === 'card' && skin === 'slab';
        const Name = kind === 'card' ? 'ScrollableCard' : kind === 'dialog' ? 'Dialog' : 'Drawer';

        test(`${Name}ThatFitsHasNoLines, ${Name}ThatOverflowsHasBothLines`, async ({ page }) => {
          await show(page, markup(kind), look);
          await expect(page.locator('#box')).not.toHaveAttribute('data-overflowing');
          expect(await lines(page)).toEqual(ruled ? BOTH : NONE);
          expect(await lineSeen(page)).toBe(ruled);

          await show(page, markup(kind, { tall: true }), look);
          await expect(page.locator('#box')).toHaveAttribute('data-overflowing');
          expect(await lines(page)).toEqual(BOTH);
          expect(await lineSeen(page)).toBe(true);
        });
      }
    });
  }
}

for (const kind of ['dialog', 'drawer', 'card'] as const) {
  test.describe(kind, () => {
    for (const options of [{}, { description: true }, { form: true }, { description: true, form: true }]) {
      const name = Object.keys(options).join(' and ') || 'plain';

      test(`${name}: both lines at the top, in the middle and at the end, and the title and buttons keep their place`, async ({ page }) => {
        await show(page, markup(kind, { ...options, tall: true }));
        await expect(page.locator('#box')).toHaveAttribute('data-overflowing');
        const still = () => places(page).then((all) => all.filter(([tag]) => tag !== 'p'));
        const before = await still();
        const overflow = await body(page).evaluate((el) => el.scrollHeight - el.clientHeight);
        expect(overflow).toBeGreaterThan(1000);
        for (const top of [0, overflow / 2, overflow]) {
          await body(page).evaluate((el, top) => el.scrollTo(0, top), top);
          await settle(page);
          expect(await body(page).evaluate((el) => el.scrollTop)).toBeCloseTo(top, -1);
          expect(await lines(page)).toEqual(BOTH);
          expect(await still()).toEqual(before);
        }
        await expect(page.locator('#box void-button')).toBeInViewport({ ratio: 1 });
      });

      test(`${name}: OverflowWithoutButtonsHasOnlyTheTopLine`, async ({ page }) => {
        await show(page, markup(kind, { ...options, tall: true, buttons: false }));
        await expect(page.locator('#box')).toHaveAttribute('data-overflowing');
        expect(await lines(page)).toEqual(TOP);
      });

      test(`${name}: LinesMoveNothing`, async ({ page }) => {
        // A box of a fixed height, so that only the lines could move anything; the scrollbar takes no room.
        await page.setViewportSize({ width: 1000, height: 500 });
        await show(page, markup(kind, options));
        await page.addStyleTag({
          content: '#box { height: 300px } #box::part(surface) { height: 300px } #box > *, #box form > * { scrollbar-width: none } #box > form { flex: 1 } #box void-dialog-body, #box void-card-body { flex: 1 }',
        });
        await settle(page);
        const before = await places(page);
        expect(await lines(page)).toEqual(NONE);
        await body(page).evaluate((el, html) => el.insertAdjacentHTML('beforeend', html), TALL);
        await expect(page.locator('#box')).toHaveAttribute('data-overflowing');
        expect(await lines(page)).toEqual(BOTH);
        expect(await places(page)).toEqual(before);
      });
    }

    test('LinesFollowTheContent: elements, text and the window', async ({ page }) => {
      await page.setViewportSize({ width: 1000, height: 700 });
      await show(page, markup(kind));
      const box = page.locator('#box');
      const follows = async (change: () => Promise<unknown>, over: boolean) => {
        await change();
        if (over) await expect(box).toHaveAttribute('data-overflowing');
        else await expect(box).not.toHaveAttribute('data-overflowing');
        expect(await lines(page)).toEqual(over ? BOTH : NONE);
      };
      // An element after the first, which has no size of its own to observe before it is there.
      await follows(() => body(page).evaluate((el, html) => el.insertAdjacentHTML('beforeend', html), TALL), true);
      await follows(() => page.evaluate(() => document.querySelector('.tall')!.remove()), false);
      // A section that opens, inside an element without a box.
      await body(page).evaluate((el) => el.insertAdjacentHTML('beforeend', '<div style="display: contents"><details><summary>More</summary><div style="height: 2000px"></div></details></div>'));
      await follows(() => page.evaluate(() => document.querySelector('details')!.setAttribute('open', '')), true);
      await follows(() => page.evaluate(() => document.querySelector('details')!.removeAttribute('open')), false);
      // Text written straight into the body.
      await body(page).evaluate((el) => (el.textContent = 'Short.'));
      await follows(() => body(page).evaluate((el) => ((el.firstChild as Text).data = 'Long. '.repeat(3000))), true);
      await follows(() => body(page).evaluate((el) => ((el.firstChild as Text).data = 'Short.')), false);
      // The size of the text.
      await body(page).evaluate((el) => (el.innerHTML = `<p>${'Some words. '.repeat(20)}</p>`));
      await follows(() => page.evaluate(() => (document.documentElement.style.fontSize = '64px')), true);
      await follows(() => page.evaluate(() => (document.documentElement.style.fontSize = '')), false);
      // The window; a card has the height its column gives it.
      await body(page).evaluate((el) => (el.innerHTML = '<div style="height: 150px"></div>'));
      const shrink = (small: boolean) =>
        kind === 'card' ? page.evaluate((h) => (document.getElementById('box')!.parentElement!.style.height = h), small ? '180px' : '300px') : page.setViewportSize({ width: 1000, height: small ? 330 : 700 });
      if (kind === 'dialog') await body(page).evaluate((el) => (el.innerHTML = '<div style="height: 200px"></div>'));
      if (kind === 'drawer') await body(page).evaluate((el) => (el.innerHTML = '<div style="height: 260px"></div>'));
      await follows(() => shrink(true), true);
      await follows(() => shrink(false), false);
    });

    test('at the limit the lines settle: one state, whatever way the height came', async ({ page }) => {
      await page.setViewportSize({ width: 1000, height: 600 });
      await show(page, markup(kind));
      await body(page).evaluate((el) => (el.innerHTML = '<div id="grow" style="height: 10px"></div>'));
      await settle(page);
      const room = await body(page).evaluate((el) => {
        const grow = document.getElementById('grow')!;
        grow.style.height = '2000px';
        const room = 2000 - (el.scrollHeight - el.clientHeight);
        grow.style.height = '10px';
        return room;
      });
      await page.evaluate(() => {
        const seen: string[] = ((window as unknown as { seen: string[] }).seen = []);
        new MutationObserver((records) => records.forEach((r) => seen.push(String((r.target as Element).hasAttribute('data-overflowing'))))).observe(document.getElementById('box')!, { attributeFilter: ['data-overflowing'] });
      });
      for (const [height, over] of [[room, false], [room + 2, true], [room, false], [room + 2, true]] as const) {
        await page.evaluate((h) => (document.getElementById('grow')!.style.height = `${h}px`), height);
        await (over ? expect(page.locator('#box')).toHaveAttribute('data-overflowing') : expect(page.locator('#box')).not.toHaveAttribute('data-overflowing'));
        await settle(page);
      }
      expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual(['true', 'false', 'true']);
    });

    test('a card in the content has lines of its own', async ({ page }) => {
      await show(page, markup(kind, { tall: true }));
      await expect(page.locator('#box')).toHaveAttribute('data-overflowing');
      await body(page).evaluate((el) => el.insertAdjacentHTML('afterbegin', '<void-card id="inner"><void-card-header><void-card-title>Inner</void-card-title></void-card-header><void-card-body>Text</void-card-body></void-card>'));
      await settle(page);
      const inner = await page.evaluate(() => getComputedStyle(document.querySelector('#inner void-card-header')!).borderBottomStyle);
      expect(inner).toBe('none');
      expect(await lines(page)).toEqual(BOTH);
    });

    test.describe('forced colours', () => {
      test.skip(({ browserName }) => browserName === 'webkit', 'WebKit has no forced colours');
      test('no line is painted while it fits, and both are while it overflows', async ({ page }) => {
        await page.emulateMedia({ forcedColors: 'active' });
        await show(page, markup(kind));
        for (const edge of ['top', 'bottom'] as const) expect(await lineSeen(page, edge), edge).toBe(false);
        await show(page, markup(kind, { tall: true }));
        await expect(page.locator('#box')).toHaveAttribute('data-overflowing');
        for (const edge of ['top', 'bottom'] as const) expect(await lineSeen(page, edge), edge).toBe(true);
      });
    });
  });
}

test.describe('forced colours', () => {
  test.skip(({ browserName }) => browserName === 'webkit', 'WebKit has no forced colours');
  test('a card line set with the token is painted', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await show(page, markup('card').replace('id="box"', 'id="box" style="--void-card-header-rule: 2px solid red"'));
    expect(await lineSeen(page)).toBe(true);
    expect(await lineSeen(page, 'bottom')).toBe(false);
  });
});

test('in a very short window the whole dialog scrolls, without lines', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 300 });
  await show(page, markup('dialog', { tall: true }));
  expect(await lines(page)).toEqual(NONE);
});

test.describe('scrollable card', () => {
  for (const form of [false, true]) {
    test(`ScrollableCardKeepsItsHeaderAndFooter${form ? ', with a form' : ''}, and scrolls with the keyboard`, async ({ page }) => {
      await show(page, `<button id="before">Before</button>${markup('card', { tall: true, buttons: false, form }).replace('</void-card-body>', '</void-card-body><void-card-footer>Total</void-card-footer>')}`);
      const card = await page.evaluate(() => {
        const box = document.getElementById('box')!;
        const r = (el: Element) => el.getBoundingClientRect();
        return { height: r(box).height, own: box.scrollHeight - box.clientHeight, end: r(box).bottom - r(box.querySelector('void-card-footer')!).bottom };
      });
      expect(card).toEqual({ height: 300, own: 0, end: 1 });
      await expect(body(page)).toHaveAttribute('tabindex', '0');
      await page.locator('#before').focus();
      // WebKit does not Tab to buttons, but a tab stop with a tabindex is one in every engine.
      await page.keyboard.press('Tab');
      await expect(body(page)).toBeFocused();
      await page.keyboard.press('PageDown');
      await expect.poll(() => body(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      await expect(page.locator('#box void-card-header')).toBeInViewport({ ratio: 1 });
      await expect(page.locator('#box void-card-footer')).toBeInViewport({ ratio: 1 });
    });
  }

  test('a body with a control is no tab stop, and neither is one that fits', async ({ page }) => {
    await show(page, markup('card', { tall: true }).replace('<p>', '<button>In the body</button><p>'));
    await expect(page.locator('#box')).toHaveAttribute('data-overflowing');
    await expect(body(page)).not.toHaveAttribute('tabindex');
    await show(page, markup('card'));
    await expect(body(page)).not.toHaveAttribute('tabindex');
  });

  test('without a body it scrolls as a whole', async ({ page }) => {
    await show(page, `<div style="display: flex; flex-direction: column; height: 300px"><void-card id="box" scrollable><div>${TALL}</div></void-card></div>`);
    expect(await page.evaluate(() => { const box = document.getElementById('box')!; return [box.clientHeight < 300, box.scrollHeight > 2000, getComputedStyle(box).overflowY]; })).toEqual([true, true, 'auto']);
    await expect(page.locator('#box')).not.toHaveAttribute('data-overflowing');
  });

  test('it stops being one when the attribute goes', async ({ page }) => {
    await show(page, markup('card', { tall: true }));
    await expect(page.locator('#box')).toHaveAttribute('data-overflowing');
    await page.evaluate(() => document.getElementById('box')!.removeAttribute('scrollable'));
    await expect(page.locator('#box')).not.toHaveAttribute('data-overflowing');
    await expect(body(page)).not.toHaveAttribute('tabindex');
    expect(await lines(page)).toEqual(NONE);
  });
});

test('CodeBarKeepsItsLine, and so do a diff and a log view', async ({ page }) => {
  await show(
    page,
    `<void-code><void-code-title>a.ts</void-code-title><pre><code>const a = 1;</code></pre></void-code>
     <void-diff><void-diff-title>a.ts</void-diff-title><void-diff-body><void-diff-hunk><void-diff-line kind="add" new="1">const a = 1;</void-diff-line></void-diff-hunk></void-diff-body></void-diff>
     <void-log-view><void-log-view-header><void-log-view-title>api</void-log-view-title></void-log-view-header><void-log-view-body>line</void-log-view-body></void-log-view>`,
  );
  const widths = await page.evaluate(() => {
    const code = getComputedStyle(document.querySelector('void-code pre')!);
    const diff = getComputedStyle(document.querySelector('void-diff-title')!);
    const log = getComputedStyle(document.querySelector('void-log-view-header')!);
    return [code.borderTopWidth, diff.borderBottomWidth, log.borderBottomWidth, code.borderImageSource, diff.borderImageSource, log.borderImageSource];
  });
  expect(widths).toEqual(['1px', '1px', '1px', 'none', 'none', 'none']);
});
