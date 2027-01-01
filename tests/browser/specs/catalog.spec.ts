// SPDX-License-Identifier: MIT
//
// The parts of a catalog page: the square avatar, the search field that fills its toolbar, the one action under the
// page head on a phone, and the reference page that puts them together without a style.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';
import { addAxe } from '../helpers/axe';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const DIST = join(ROOT, 'packages/theme/dist');
const { themes, skins } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { themes: string[]; skins: string[] };

async function mount(page: Page, html: string, width = 1000) {
  await page.setViewportSize({ width, height: 900 });
  await load(page, '/blank');
  await page.evaluate((html) => {
    document.body.style.margin = '0';
    document.body.innerHTML = html;
  }, html);
  await settle(page);
}

const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

test.describe('a square avatar', () => {
  const each = (attrs: string) => ['sm', 'md', 'lg'].map((size) => `<void-avatar size="${size}" ${attrs}></void-avatar>`).join('');
  const HTML = `<div id="square">${each('shape="square" initials="GN" alt="Ground network"')}${each(`shape="square" src="${PIXEL}" alt="Ground network"`)}</div>
    <div id="round">${each('initials="AM" alt="Alice Morgan"')}</div><void-button>Save</void-button>`;

  const corners = (page: Page) =>
    page.evaluate(() => {
      const radius = (el: Element) => {
        const cs = getComputedStyle(el);
        const r = parseFloat(cs.borderTopLeftRadius);
        return cs.borderTopLeftRadius.endsWith('%') ? (r / 100) * el.getBoundingClientRect().width : r;
      };
      const all = (id: string) => [...document.querySelectorAll(`#${id} void-avatar`)].map((el) => ({ w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height, r: el, })).map(({ w, h, r }) => ({ w, h, r: radius(r), css: getComputedStyle(r).borderTopLeftRadius }));
      return { square: all('square'), round: all('round'), button: radius(document.querySelector('void-button')!) };
    });

  test('has the corners of a control in every theme, skin and size, and a person stays round', async ({ page }) => {
    await mount(page, HTML);
    for (const theme of themes) await page.addStyleTag({ path: join(DIST, `themes/${theme}.css`) });
    for (const skin of skins) await page.addStyleTag({ path: join(DIST, `skins/${skin}.css`) });
    for (const theme of themes) {
      for (const skin of ['', ...skins]) {
        await page.evaluate(([theme, skin]) => {
          document.documentElement.setAttribute('data-void-theme', theme!);
          if (skin) document.documentElement.setAttribute('data-void-skin', skin);
          else document.documentElement.removeAttribute('data-void-skin');
        }, [theme, skin]);
        const { square, round, button } = await corners(page);
        const look = `${theme} ${skin}`;
        expect(square.map((a) => a.w), look).toEqual([28, 40, 56, 28, 40, 56]);
        for (const a of square) {
          expect(a.h, look).toBe(a.w);
          // The computed value may still be a min(): the painted corner is checked below.
          if (a.css.endsWith('px')) expect(a.r, look).toBeCloseTo(Math.min(button, a.w / 4), 0);
        }
        if (theme !== 'console' && skin !== 'slab') for (const a of round) expect(a.r, look).toBeGreaterThanOrEqual(a.w / 2);
      }
    }
  });

  test('is never round, also where controls are pills, and sharp where they are sharp', async ({ page }) => {
    await mount(page, HTML);
    await page.addStyleTag({ path: join(DIST, 'themes/capsule.css') });
    /** Whether a point near the corner, inside a quarter radius and outside a circle, belongs to the avatar. */
    const hit = (at: number) =>
      page.locator('#square void-avatar').nth(2).evaluate((el, at) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width * at, r.y + r.height * at));
      }, at);
    await page.evaluate(() => document.documentElement.setAttribute('data-void-theme', 'capsule'));
    expect(await hit(0.1)).toBe(true);
    expect(await hit(0.03)).toBe(false);
    await page.evaluate(() => document.documentElement.setAttribute('data-shape', 'sharp'));
    expect(await hit(0.01)).toBe(true);
  });

  test('has a thin edge in the divider colour over its picture in every theme and skin, as a round one has; initials have none', async ({ page }) => {
    const BLACK = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><path d="M0 0h40v40H0z"/></svg>')}`;
    await mount(page, `<div id="divider" style="border-top: 1px solid var(--void-color-border)"></div>
      <div style="display: flex"><void-avatar id="picture" shape="square" src="${BLACK}" alt="Orbit viewer"></void-avatar>
      <void-avatar id="initials" shape="square" initials="OV" alt="Orbit viewer"></void-avatar>
      <void-avatar id="person" src="${BLACK}" alt="Alice Morgan"></void-avatar></div>`);
    for (const theme of themes) await page.addStyleTag({ path: join(DIST, `themes/${theme}.css`) });
    for (const skin of skins) await page.addStyleTag({ path: join(DIST, `skins/${skin}.css`) });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    for (const theme of themes) {
      for (const skin of ['', ...skins]) {
        for (const shape of ['', 'sharp', 'curvy']) {
          const look = await page.evaluate(([theme, skin, shape]) => {
            for (const [name, value] of [['data-void-theme', theme], ['data-void-skin', skin], ['data-shape', shape]]) {
              if (value) document.documentElement.setAttribute(name!, value);
              else document.documentElement.removeAttribute(name!);
            }
            const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);
            const edge = (id: string) => {
              const s = style(`${id} img`);
              return [s.outlineStyle, s.outlineWidth, s.outlineOffset, s.outlineColor];
            };
            return {
              edges: { square: edge('#picture'), round: edge('#person') },
              divider: style('#divider').borderTopColor,
              corners: ['#picture', '#person'].map((id) => [style(`${id} img`).borderRadius, style(id).borderRadius]),
              widths: ['#picture', '#person'].map((id) => document.querySelector(`${id} img`)!.getBoundingClientRect().width),
              without: [style('#initials').outlineStyle, style('#initials .void-avatar-initials').outlineStyle, style('#person').outlineStyle],
            };
          }, [theme, skin, shape]);
          const name = `${theme} ${skin} ${shape}`;
          const edge = ['solid', '1px', '-1px', look.divider];
          expect(look.edges, name).toEqual({ square: edge, round: edge });
          for (const [picture, avatar] of look.corners) expect(picture, name).toBe(avatar);
          expect(look.widths, name).toEqual([40, 40]);
          expect(look.without, name).toEqual(['none', 'none', 'none']);
        }
      }
    }

    // Painted: the outermost pixel of a black picture is lighter than the picture, the next one is not.
    await page.evaluate(() => {
      for (const name of ['data-void-theme', 'data-void-skin', 'data-shape']) document.documentElement.removeAttribute(name);
    });
    for (const id of ['#picture', '#person']) {
      const png = (await page.locator(id).screenshot()).toString('base64');
      const [outer, next, middle] = await page.evaluate(async (png) => {
        const image = new Image();
        image.src = `data:image/png;base64,${png}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        const y = Math.floor(image.height / 2);
        const scale = image.width / 40;
        return [0.5, 1.5, 20].map((x) => context.getImageData(Math.floor(x * scale), y, 1, 1).data[0]!);
      }, png);
      expect(middle, id).toBe(0);
      expect(next, id).toBeLessThan(3); // 1 on a round one: the curve is smoothed
      expect(outer, id).toBeGreaterThan(8);
    }
  });

  test('falls back to its initials, still square, when the image fails', async ({ page }) => {
    await mount(page, '<void-avatar shape="square" src="data:image/png;base64,AAAA" initials="GN" alt="Ground network"></void-avatar>');
    await expect(page.locator('void-avatar')).toHaveText('GN');
    await expect(page.getByRole('img', { name: 'Ground network' })).toHaveAttribute('shape', 'square');
  });
});

test.describe('a toolbar that stretches its search field', () => {
  const bar = (attrs: string) => `<void-toolbar id="bar" label="Find" ${attrs}><void-input type="search" aria-label="Search"></void-input><void-select aria-label="Tag"><select><option>All tags</option></select></void-select></void-toolbar>`;
  const measure = async (page: Page, attrs: string, width: number) => {
    await mount(page, bar(attrs), width);
    return page.evaluate(() => {
      const [bar, input, select] = ['#bar', 'void-input', 'void-select'].map((s) => document.querySelector(s)!.getBoundingClientRect());
      return { bar: bar!.width, input: input!.width, select: select!.width, end: select!.right, sameRow: Math.abs(input!.top - select!.top) < 2, wide: document.documentElement.scrollWidth };
    });
  };

  for (const width of [1440, 768]) {
    test(`fills the row at ${width}px, and the select keeps its width`, async ({ page }) => {
      const plain = await measure(page, '', width);
      const filled = await measure(page, 'stretch', width);
      expect(plain.input).toBe(320);
      expect(filled.sameRow).toBe(true);
      expect(filled.select).toBeCloseTo(plain.select, 0);
      expect(filled.end).toBeCloseTo(filled.bar, 0);
      expect(filled.input).toBeGreaterThan(width - 250);
    });
  }

  test('changes nothing at 390px', async ({ page }) => {
    const plain = await measure(page, '', 390);
    const filled = await measure(page, 'stretch', 390);
    expect(filled).toEqual(plain);
    expect(filled.sameRow).toBe(false);
    expect(filled.input).toBeCloseTo(390, 0);
  });

  test('a spacer in it takes nothing from the field', async ({ page }) => {
    await mount(page, bar('stretch').replace('<void-select', '<void-spacer></void-spacer><void-select'), 1000);
    expect((await page.locator('void-spacer').boundingBox())?.width ?? 0).toBe(0);
  });
});

test.describe('a page head that stacks its actions on a phone', () => {
  const DOTS = '<void-dropdown-menu><void-dropdown-menu-trigger><void-button id="dots" variant="ghost" aria-label="More"><svg viewBox="0 0 16 16" width="16" height="16"><circle cx="8" cy="8" r="2"></circle></svg></void-button></void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item>One</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>';
  const head = (attrs: string, { icon = false, more = '', add = '<void-button id="add" variant="filled">Add application</void-button>' } = {}) =>
    `<void-page><void-page-head ${attrs}><h1>${icon ? '<void-avatar shape="square" initials="GN" aria-hidden="true"></void-avatar> ' : ''}Applications</h1><p id="text">Tools the ground network runs, from planning a pass to checking what came down.</p><void-actions>${add}${more}</void-actions></void-page-head></void-page>`;
  const measure = async (page: Page, html: string, width: number) => {
    await mount(page, html, width);
    const [box, text, add] = await Promise.all(['void-page-head', '#text', '#add'].map((s) => page.locator(s).boundingBox()));
    return { box: box!, text: text!, add: add! };
  };

  for (const icon of [false, true]) {
    test(`one action takes the full width under the text at 390px, ${icon ? 'with' : 'without'} an icon`, async ({ page }) => {
      const { box, text, add } = await measure(page, head('stack', { icon }), 390);
      expect(add.y).toBeGreaterThanOrEqual(text.y + text.height);
      expect(add.width).toBeCloseTo(box.width, 0);
      expect(text.width).toBeCloseTo(box.width, 0);
    });

    test(`changes nothing without the option, or on a wider screen, ${icon ? 'with' : 'without'} an icon`, async ({ page }) => {
      const phone = await measure(page, head('', { icon }), 390);
      expect(phone.add.x).toBeGreaterThan(phone.text.x + phone.text.width - 1);
      for (const width of [600, 768, 1440]) expect(await measure(page, head('stack', { icon }), width), `${width}`).toEqual(await measure(page, head('', { icon }), width));
    });
  }

  test('a link as the action, and a menu with a word, fill the width too', async ({ page }) => {
    const link = await measure(page, head('stack', { add: '<void-button id="add" variant="filled"><a href="#new">Add application</a></void-button>' }), 390);
    expect(link.add.width).toBeCloseTo(link.box.width, 0);
    expect((await page.locator('#add a').boundingBox())!.width).toBeGreaterThan(link.box.width - 4);
    const menu = await measure(page, head('stack', { add: DOTS.replace('id="dots" variant="ghost" aria-label="More"', 'id="add"').replace(/<svg.*<\/svg>/, 'Add') }), 390);
    expect(menu.add.width).toBeCloseTo(menu.box.width, 0);
  });

  test('two actions share the width, and the three dots of a menu keep their own', async ({ page }) => {
    const two = await measure(page, head('stack', { more: '<void-button id="two">Import</void-button>' }), 390);
    const second = (await page.locator('#two').boundingBox())!;
    expect(second.y).toBeCloseTo(two.add.y, 0);
    expect(second.x + second.width).toBeCloseTo(two.box.x + two.box.width, 0);
    const dots = await measure(page, head('stack', { more: DOTS }), 390);
    const more = (await page.locator('#dots').boundingBox())!;
    expect(more.width).toBeLessThan(50);
    expect(more.y).toBeCloseTo(dots.add.y, 0);
    expect(more.x + more.width).toBeCloseTo(dots.box.x + dots.box.width, 0);
  });
});

test.describe('the catalog page', () => {
  const HTML = readFileSync(join(ROOT, 'packages/storybook/stories/reference/catalog.html'), 'utf8').replace(/src="\/media\/[^"]*"/g, `src="${PIXEL}"`);

  test('has no style of its own', () => expect(HTML).not.toMatch(/style=|<style|class=/));

  for (const width of [1440, 768, 390]) {
    test(`fits at ${width}px and axe finds nothing`, async ({ page }) => {
      await mount(page, HTML, width);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await addAxe(page);
      expect(await page.evaluate(async () => (await (window as any).axe.run('main')).violations.map((v: { id: string }) => v.id))).toEqual([]);
    });
  }
});
