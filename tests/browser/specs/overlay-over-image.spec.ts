// SPDX-License-Identifier: MIT
//
// An overlay with a solid background of its own belongs to the page, wherever it is opened from: in a lightbox, on a
// media surface or on glass it has the tokens and the colours it has on the page, in every theme and skin and both
// schemes. The same holds in a filled banner, whose content takes the colours of the banner (filled-notice.spec.ts).
// What lies on the image itself (the lightbox's header, caption and buttons, the closed controls) keeps the
// colours of the media surface, and so does a picture inside such an overlay.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokenNames } from '@voidable/theme/names';
import { test, expect, load, settle, expectAnimationsDone, expectPerceivable, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { themes, skins } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { themes: string[]; skins: string[] };
const COLOURS = ['error', 'warning', 'caution', 'success', 'info', 'notice', 'highlight'];

/** The page's white, as each engine writes a color-mix() of it. */
const WHITE = /^(rgb\(255, 255, 255\)|color\(srgb( (1|1\.000\d*|0\.999\d*)){3}\))$/;

const buttons = ['default', ...COLOURS].map((c) => `<void-button variant="filled" color="${c}"><button type="button">${c}</button></void-button><void-button variant="outline" color="${c}"><button type="button">${c}</button></void-button>`).join('');
const inside = `${buttons}<void-badge variant="outline" color="caution">Badge</void-badge><void-input><input aria-label="Name" placeholder="Name"></void-input><void-card><void-card-body>Card <a href="#x">link</a></void-card-body></void-card>`;
const options = '<void-option value="a">Aa</void-option><void-option value="b">Bb</void-option>';

/** Each overlay: its markup, and the element that is drawn as the overlay. */
const OVERLAYS: Record<string, { html: string; panel: string }> = {
  dialog: { html: `<void-dialog><void-dialog-title>Title</void-dialog-title><void-dialog-description>Text</void-dialog-description><void-dialog-body>${inside}</void-dialog-body></void-dialog>`, panel: 'void-dialog' },
  drawer: { html: `<void-drawer><void-drawer-title>Title</void-drawer-title><void-drawer-body>${inside}</void-drawer-body></void-drawer>`, panel: 'void-drawer' },
  popover: { html: `<void-popover><void-popover-trigger><button type="button">Open</button></void-popover-trigger><void-popover-content>${inside}</void-popover-content></void-popover>`, panel: 'void-popover-content' },
  'dropdown menu': { html: '<void-dropdown-menu><void-dropdown-menu-trigger><button type="button">Open</button></void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item><button type="button">One</button></void-dropdown-menu-item><void-dropdown-menu-separator></void-dropdown-menu-separator></void-dropdown-menu-content></void-dropdown-menu>', panel: 'void-dropdown-menu-content' },
  menu: { html: '<void-menu open><void-menu-content><void-menu-item><button type="button">One</button></void-menu-item></void-menu-content></void-menu>', panel: 'void-menu' },
  'navigation menu': { html: '<void-nav-menu><void-nav-menu-item><void-nav-menu-trigger><button type="button">Open</button></void-nav-menu-trigger><void-nav-menu-content><a href="#one">One</a></void-nav-menu-content></void-nav-menu-item></void-nav-menu>', panel: 'void-nav-menu-content' },
  'hover card': { html: `<void-hover-card><void-hover-card-trigger><a href="#card">Open</a></void-hover-card-trigger><void-hover-card-content>${inside}</void-hover-card-content></void-hover-card>`, panel: 'void-hover-card-content' },
  tooltip: { html: '<void-tooltip><void-tooltip-trigger><button type="button">Open</button></void-tooltip-trigger><void-tooltip-content>Tip</void-tooltip-content></void-tooltip>', panel: 'void-tooltip-content' },
  select: { html: '<void-select><select aria-label="Choose"><option>One</option><optgroup label="Group"><option>Two</option></optgroup></select></void-select>', panel: 'void-select option' },
  combobox: { html: `<void-combobox><input aria-label="Find"><void-combobox-content>${options}</void-combobox-content></void-combobox>`, panel: 'void-combobox-content' },
  multiselect: { html: `<void-multiselect aria-label="Pick"><void-multiselect-content>${options}</void-multiselect-content></void-multiselect>`, panel: 'void-multiselect-content' },
  'time picker': { html: '<void-time-picker label="Time" value="20:45"></void-time-picker>', panel: '.void-time-picker-list' },
  'date picker': { html: '<void-date-picker label="Day" value="2026-01-15"></void-date-picker>', panel: '.void-date-picker-dropdown' },
  'colour picker': { html: '<void-color-picker compact label="Colour" value="#336699" open></void-color-picker>', panel: '.void-color-picker-compact-dropdown' },
  toast: { html: `<void-toast-container placement="inline"><void-toast duration="0" color="caution"><void-toast-title>Saved</void-toast-title><void-toast-description>Text</void-toast-description><void-toast-actions>${buttons}</void-toast-actions></void-toast></void-toast-container>`, panel: 'void-toast' },
};

async function open(page: Page, only: string[] = Object.keys(OVERLAYS), scheme = 'dark'): Promise<void> {
  await load(page, `/overlay-over-image?theme=${scheme}`);
  for (const kind of ['themes', 'skins']) for (const name of kind === 'themes' ? themes : skins) await page.addStyleTag({ path: join(DIST, `${kind}/${name}.css`) });
  await page.evaluate(
    (list) => {
      document.documentElement.setAttribute('data-anim-speed', 'off');
      const hosts = { page: '#page', media: '#media void-media-content', glass: '#glass', attribute: '#attribute', banner: '#banner', image: '#caption' };
      for (const [where, host] of Object.entries(hosts)) {
        for (const [name, { html }] of list) {
          const box = document.createElement('div');
          box.dataset.where = where;
          box.dataset.overlay = name;
          box.innerHTML = html;
          document.querySelector(host)!.append(box);
        }
      }
    },
    Object.entries(OVERLAYS).filter(([name]) => only.includes(name)),
  );
  await settle(page);
}

/** Opens the picture: its caption, with the overlays written into it, moves into the lightbox. */
async function openLightbox(page: Page): Promise<void> {
  await page.evaluate(() => ((document.getElementById('image') as any).open = true));
  await expectPerceivable(page.locator('#image > .void-lightbox-viewer'));
  await settle(page);
  expect(await page.locator('#caption').evaluate((e) => !!e.closest('.void-lightbox-viewer'))).toBe(true);
}

interface Setting { theme?: string; skin?: string; scheme?: string; on?: string }

/**
 * Applies each setting and compares every overlay over an image, and in a filled banner, with the one on the page: each token of the theme on
 * its panel, and the colours of the panel and of everything in it. Returns what differs.
 */
const differences = (page: Page, settings: Setting[], names: string[], panels: Record<string, string>, reopen = '') =>
  page.evaluate(
    async ({ settings, names, panels, reopen }) => {
      const PAINT = ['color', 'background-color', 'background-image', 'border-top-color', 'border-top-width', 'border-top-left-radius', 'box-shadow', 'outline-color', 'fill', 'color-scheme'];
      const out: string[] = [];
      const look = (panel: Element) => {
        const all: Record<string, string> = {};
        const own = getComputedStyle(panel);
        for (const n of names) all[n] = own.getPropertyValue(n);
        const paint = (key: string, cs: CSSStyleDeclaration) => { for (const p of PAINT) all[`${key} ${p}`] = cs.getPropertyValue(p); };
        paint('panel', own);
        const surface = panel.shadowRoot?.querySelector('[part~="surface"]');
        if (surface) paint('surface', getComputedStyle(surface));
        (document.activeElement as HTMLElement | null)?.blur(); // an open calendar takes the focus
        panel.querySelectorAll('*').forEach((e, i) => paint(`${i} ${e.localName} ${e.textContent!.trim().slice(0, 12)}`, getComputedStyle(e)));
        return all;
      };
      for (const { theme, skin, scheme, on = 'html' } of settings) {
        const root = document.querySelector(on)!;
        const set = (name: string, value?: string) => (value ? root.setAttribute(name, value) : root.removeAttribute(name));
        // On an element that is not the root a skin goes beside data-void-theme (the skins guide).
        if (on === 'html') set('data-void-theme', theme);
        else root.setAttribute('data-void-theme', theme ?? '');
        set('data-void-skin', skin);
        set('data-theme', scheme);
        const again = reopen ? [...document.querySelectorAll<any>(reopen)] : [];
        for (const open of again.length ? [false, true] : []) {
          for (const e of again) e.open = open;
          await Promise.all(again.map((e) => e.updateComplete));
        }
        for (const [overlay, selector] of Object.entries(panels)) {
          const of = (where: string) => document.querySelector(`[data-where="${where}"][data-overlay="${overlay}"]`)?.querySelector(selector);
          const reference = of('page');
          if (!reference) { out.push(`${overlay}: not on the page`); continue; }
          const expected = look(reference);
          for (const where of ['media', 'glass', 'attribute', 'banner', 'image']) {
            const panel = of(where);
            if (!panel) { out.push(`${overlay} in ${where}: missing`); continue; }
            const found = look(panel);
            const wrong = Object.keys(expected).filter((k) => found[k] !== expected[k]);
            if (wrong.length) out.push(`${[theme, skin, scheme].filter(Boolean).join(' ')}: ${overlay} in ${where}: ${wrong.length} differ, ${wrong.slice(0, 3).map((k) => `${k} ${found[k]!.slice(0, 80)} (page: ${expected[k]!.slice(0, 80)})`).join('; ')}`);
          }
        }
        for (const name of ['data-void-theme', 'data-void-skin', 'data-theme']) root.removeAttribute(name);
      }
      return out.slice(0, 8);
    },
    { settings, names: [...names], panels, reopen },
  );

const EVERY: Setting[] = ['', ...themes].flatMap((theme) => ['', ...skins].flatMap((skin) => ['dark', 'light'].map((scheme) => ({ theme, skin, scheme }))));
const panelsOf = (names: string[]) => Object.fromEntries(names.map((n) => [n, OVERLAYS[n]!.panel]));

test('DialogInALightboxLooksLikeOneOnThePage: every status colour and the accent, in every theme and skin, dark and light', async ({ page }) => {
  await open(page, ['dialog']);
  await openLightbox(page);
  expect(await differences(page, EVERY, tokenNames as unknown as string[], panelsOf(['dialog']))).toEqual([]);
});

test('an open dialog over a lightbox is drawn as the page draws it', async ({ page }) => {
  await open(page, ['dialog'], 'light');
  const drawn = async (where: string) => {
    const dialog = page.locator(`[data-where="${where}"] void-dialog`);
    await dialog.evaluate((e: any) => (e.open = true));
    const caution = dialog.getByRole('button', { name: 'caution' }).first();
    await expectPerceivable(caution);
    await expectAnimationsDone(dialog);
    const colours = await caution.evaluate((e) => {
      const surface = e.closest('void-dialog')!.shadowRoot!.querySelector('[part~="surface"]')!;
      return [getComputedStyle(e.closest('void-button')!).backgroundColor, getComputedStyle(e).backgroundColor, getComputedStyle(e).color, getComputedStyle(surface).backgroundColor, getComputedStyle(surface, '::backdrop').backgroundColor];
    });
    await dialog.evaluate((e: any) => (e.open = false));
    await settle(page);
    return colours;
  };
  const onPage = await drawn('page');
  await openLightbox(page);
  expect(await drawn('image')).toEqual(onPage);
});

/** Their panel exists only while it is open. */
const ON_DEMAND = ['date picker', 'time picker'];

for (const name of Object.keys(OVERLAYS).filter((n) => n !== 'dialog' && !ON_DEMAND.includes(n))) {
  test(`${name} opened over an image looks like one on the page, in every theme and skin, dark and light`, async ({ page }) => {
    await open(page, [name]);
    await openLightbox(page);
    expect(await differences(page, EVERY, tokenNames as unknown as string[], panelsOf([name]))).toEqual([]);
  });
}

// Opened again for each setting: Firefox draws an open one in the new colours, but getComputedStyle can go on
// returning the old values for it.
for (const name of ON_DEMAND) {
  test(`${name} opened over an image looks like one on the page, in every theme and skin, dark and light`, async ({ page }) => {
    await open(page, [name]);
    await openLightbox(page);
    expect(await differences(page, EVERY, tokenNames as unknown as string[], panelsOf([name]), `void-${name.replace(' ', '-')}`)).toEqual([]);
  });
}

test('the theme, skin and scheme may be set on an ancestor, and the system may choose the scheme and change it', async ({ page }) => {
  const names = ['dialog', 'dropdown menu', 'tooltip', 'select'];
  await open(page, names);
  await openLightbox(page);
  await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
  const some: Setting[] = [{ theme: 'aurora' }, { skin: 'loft' }, { theme: 'dune', skin: 'slab' }, { scheme: 'system' }, {}];
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    expect(await differences(page, [...some, { theme: 'iris', scheme: 'light' }, { skin: 'slab', scheme: 'dark' }].map((s) => ({ ...s, on: '#around' })), tokenNames as unknown as string[], panelsOf(names)), colorScheme).toEqual([]);
    expect(await differences(page, some, tokenNames as unknown as string[], panelsOf(names)), colorScheme).toEqual([]);
  }
});

test('an open dialog follows the page when its scheme changes', async ({ page }) => {
  await open(page, ['dialog']);
  await openLightbox(page);
  const dialog = page.locator('[data-where="image"] void-dialog');
  await dialog.evaluate((e: any) => (e.open = true));
  await expectPerceivable(dialog.getByRole('button', { name: 'caution' }).first());
  const surface = () => dialog.evaluate((e) => getComputedStyle(e.shadowRoot!.querySelector('[part~="surface"]')!).backgroundColor);
  const dark = await surface();
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  await expect.poll(surface).not.toBe(dark);
  expect(await surface()).toMatch(WHITE);
});

/** Colours of elements, by selector. */
const colours = (page: Page, selectors: string[]) =>
  page.evaluate((list) => list.map((s) => {
    const cs = getComputedStyle(document.querySelector(s)!);
    return [s, cs.color, cs.backgroundColor, cs.borderTopColor, cs.getPropertyValue('--void-color-caution'), cs.getPropertyValue('--void-scheme-dark').trim()];
  }), selectors);

test('LightboxChromeKeepsItsColours: light on solid black in both schemes, as are the closed controls on an image', async ({ page }) => {
  await open(page, ['popover', 'select']);
  await openLightbox(page);
  const chrome = ['.void-lightbox-viewer', '.void-lightbox-viewer-close', '.void-lightbox-viewer-zoom-in', '#header', '#caption', '[data-where="image"] void-popover-trigger', '[data-where="image"] select', '[data-where="media"] select', '[data-where="media"] void-select'];
  const dark = await colours(page, chrome);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  const light = await colours(page, chrome);
  // The select holds the page's tokens for its list; what it is drawn with is the image's.
  const drawn = (rows: string[][]) => rows.map((r) => (r[0]!.endsWith(' select') ? r.slice(0, 4) : r));
  expect(drawn(light)).toEqual(drawn(dark));
  for (const [selector, ink, , , , scheme] of drawn(light)) {
    expect(ink, selector).toMatch(/^oklch\(0\.97/);
    if (!selector!.endsWith(' select')) expect(scheme, selector).toMatch(/^(1|calc.*)$/);
  }
  // The background of the lightbox is solid.
  expect(light[0]![2]).toMatch(/^oklch\(0 0 0\)$/);
  await expect(page.locator('#image > .void-lightbox-viewer')).toHaveCSS('color-scheme', 'dark');
});

test('the solid sheet of a lightbox is the page, a video alone in it stays on the image', async ({ page }) => {
  await open(page, []);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  await page.locator('#document-open').click();
  await expectPerceivable(page.locator('#sheet-text'));
  const [sheet, body] = await colours(page, ['#sheet', 'body']);
  expect(sheet![1]).toBe(body![1]);
  await expect(page.locator('#sheet')).toHaveCSS('background-color', WHITE);
  expect(sheet![4]).toBe(body![4]);
  await page.keyboard.press('Escape');
  await page.locator('#film-open').click();
  await expectPerceivable(page.locator('#film > .void-lightbox-viewer'));
  await expect(page.locator('#film-content')).toHaveCSS('color', /^oklch\(0\.97/);
});

test('PictureInADialogKeepsTheMediaSurface: also in a dialog opened from a lightbox, and glass follows what it lies on', async ({ page }) => {
  await open(page, [], 'light');
  await page.evaluate(() => {
    const picture = '<void-media height="sm"><img src="/files/image.png?w=600&h=400" alt=""><void-media-content><h2>Over</h2><void-button color="caution" variant="outline"><button type="button">Go</button></void-button><void-glass class="on-image">On the image</void-glass></void-media-content></void-media><void-glass class="on-sheet">On the sheet</void-glass>';
    for (const [id, host] of [['p', '#page'], ['l', '#caption']]) document.querySelector(host!)!.insertAdjacentHTML('beforeend', `<div id="${id}"><void-dialog><void-dialog-title>Picture</void-dialog-title><void-dialog-body>${picture}</void-dialog-body></void-dialog></div>`);
    document.querySelector('#page')!.insertAdjacentHTML('beforeend', `<div id="bare">${picture}</div>`);
  });
  await openLightbox(page);
  const read = (id: string) =>
    page.evaluate((id) => ['void-media', 'void-media-content', 'void-media h2', 'void-media void-button', 'void-media button', '.on-image', '.on-sheet'].map((s) => {
      const e = document.querySelector(`#${id} ${s}`)!;
      const cs = getComputedStyle(e);
      return [s, cs.color, cs.backgroundColor, cs.borderTopColor, cs.colorScheme, cs.getPropertyValue('--void-color-scrim'), cs.getPropertyValue('--void-color-caution')];
    }), id);
  const bare = await read('bare');
  expect(bare[2]![1]).toMatch(/^oklch\(0\.97/);
  expect(bare[5]!.slice(4, 5), 'glass on the image is dark').toEqual(['dark']);
  expect(bare[6]!.slice(4, 5), 'glass on the page is light').toEqual(['light']);
  expect(await read('p')).toEqual(bare);
  expect(await read('l')).toEqual(bare);
});

test('an overlay that names a surface, a scheme or a theme of its own keeps it', async ({ page }) => {
  await open(page, ['popover'], 'light');
  await openLightbox(page);
  for (const [attribute, value] of [['data-void-surface', 'media'], ['data-void-surface', 'glass'], ['data-theme', 'dark'], ['data-void-theme', 'aurora']] as const) {
    for (const skin of ['', 'slab']) {
      await page.evaluate(([a, v, s]) => {
        document.documentElement.toggleAttribute('data-void-skin', false);
        if (s) document.documentElement.setAttribute('data-void-skin', s);
        for (const e of document.querySelectorAll('void-popover-content')) {
          for (const n of ['data-void-surface', 'data-theme', 'data-void-theme']) e.removeAttribute(n);
          e.setAttribute(a!, v!);
        }
      }, [attribute, value, skin]);
      const read = (where: string) => page.locator(`[data-where="${where}"] void-popover-content`).evaluate((e) => {
        const cs = getComputedStyle(e);
        return ['--void-color-caution', '--void-color-accent', '--void-color-bg', '--void-color-text', '--void-float-surface'].map((n) => cs.getPropertyValue(n)).concat(cs.color, cs.backgroundColor);
      });
      const onPage = await read('page');
      if (value === 'glass') {
        // Glass on an image is dark glass.
        expect((await read('image'))[5], `${attribute}=${value} ${skin}`).toMatch(/^oklch\(0\.97/);
      } else for (const where of ['media', 'image']) expect(await read(where), `${attribute}=${value} ${skin} in ${where}`).toEqual(onPage);
    }
  }
});
