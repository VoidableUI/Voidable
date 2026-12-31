// SPDX-License-Identifier: MIT
//
// <void-avatar color="auto">: the initials are on one of eight fixed colours,
// picked from the name. The rule and the order of the colours never change, or
// everybody's colour would: the numbers below are pinned (the unit tests pin
// more of them).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Locator, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { skins, themes } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { skins: string[]; themes: string[] };

/** One name for each colour, in the order of the colours. */
const NAMES = ['Eva Silva', 'Noah Ito', 'Mei Chen', 'Bo Lind', 'Leo Hart', 'Ada Okafor', 'Runa Kvist', 'Olga Mori'];
const COLORS = ['rgb(170, 28, 28)', 'rgb(194, 65, 12)', 'rgb(161, 98, 7)', 'rgb(21, 128, 61)', 'rgb(15, 118, 110)', 'rgb(29, 78, 216)', 'rgb(126, 34, 206)', 'rgb(219, 39, 119)'];
const WHITE = 'rgb(255, 255, 255)';
const avatar = (attrs = '') => `<void-avatar initials="SR" alt="Sam Rivera" ${attrs}></void-avatar>`;

async function show(page: Page, html: string, { skin = '', theme = '', scheme = 'dark' } = {}) {
  await load(page, 'blank');
  if (skin) await page.addStyleTag({ content: readFileSync(join(DIST, `skins/${skin}.css`), 'utf8') });
  if (theme) await page.addStyleTag({ content: readFileSync(join(DIST, `themes/${theme}.css`), 'utf8') });
  await page.evaluate(([h, k, t, s]) => {
    const root = document.documentElement;
    Object.assign(root.dataset, { theme: s, animSpeed: 'off', ...(k && { voidSkin: k }), ...(t && { voidTheme: t }) });
    document.body.innerHTML = h;
  }, [html, skin, theme, scheme]);
  await settle(page);
}

/** The computed fill (an rgb() string; a mix is written as color(srgb …)) and ink. */
const drawn = (l: Locator) => l.evaluate((e) => {
  const rgb = (c: string) => {
    const m = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)\)$/.exec(c);
    return m ? `rgb(${m.slice(1).map((v) => Math.round(Number(v) * 255)).join(', ')})` : c;
  };
  const s = getComputedStyle(e);
  return { fill: rgb(s.backgroundColor), ink: rgb(s.color) };
});

const looks = [{}, ...skins.map((skin) => ({ skin })), ...themes.map((theme) => ({ theme }))] as Array<{ skin?: string; theme?: string }>;
for (const look of looks) {
  for (const scheme of ['dark', 'light']) {
    test(`InitialsAreReadable: white on the same eight colours (${look.skin ?? look.theme ?? 'default'}, ${scheme})`, async ({ page }) => {
      await show(page, NAMES.map((n) => `<void-avatar color="auto" alt="${n}" initials="${n[0]}"></void-avatar>`).join(''), { ...look, scheme });
      const lum = (c: string) => {
        const [r, g, b] = c.match(/\d+/g)!.map((v) => Number(v) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      for (const [i, color] of COLORS.entries()) {
        const { fill, ink } = await drawn(page.locator('void-avatar').nth(i));
        expect({ fill, ink }, NAMES[i]).toEqual({ fill: color, ink: WHITE });
        expect((lum(ink) + 0.05) / (lum(fill) + 0.05), NAMES[i]).toBeGreaterThanOrEqual(4.5);
        expect((await drawn(page.locator('.void-avatar-initials').nth(i))).ink).toBe(WHITE);
      }
    });
  }
}

for (const skin of ['', ...skins]) {
  for (const scheme of ['dark', 'light']) {
    test(`ColouredAvatarKeepsItsColourOnASelectedRow, and on a highlighted and a hovered one (${skin || 'default'}, ${scheme})`, async ({ page }) => {
      const a = avatar('color="auto"');
      const identity = `<void-identity>${a}<void-row-text><a href="#sam">Sam</a><span data-void-type="caption">Lead</span></void-row-text></void-identity>`;
      await show(page, `${a}
        <void-list><void-list-item class="row" interactive selected>${a} Sam</void-list-item><void-list-item class="row" interactive>${a} Sam</void-list-item></void-list>
        <void-tree aria-label="People" value="a"><void-tree-item class="row" value="a">${a}<void-tree-item-label>Sam</void-tree-item-label></void-tree-item>
          <void-tree-item class="row" value="b">${a}<void-tree-item-label>Sam</void-tree-item-label></void-tree-item>
          <void-tree-item class="row" value="c"><void-tree-item-label>${a} Sam</void-tree-item-label></void-tree-item></void-tree>
        <void-table><table><tbody><tr class="row" aria-selected="true"><td>${a}</td></tr><tr class="row"><td>${a}</td></tr></tbody></table></void-table>
        <void-rows><void-row class="row">${identity}</void-row></void-rows>
        <void-combobox aria-label="Person"><void-combobox-content><void-option value="s" label="Sam">${a} Sam</void-option></void-combobox-content></void-combobox>`, { skin, scheme });
      const own = await drawn(page.locator('body > void-avatar'));
      expect(own.ink).toBe(WHITE);
      expect(COLORS).toContain(own.fill);
      for (const row of await page.locator('.row').all()) {
        const which = await row.evaluate((e) => e.outerHTML.slice(0, 60));
        expect(await drawn(row.locator('void-avatar')), which).toEqual(own);
        await row.hover();
        expect(await drawn(row.locator('void-avatar')), `${which}, hovered`).toEqual(own);
      }
      await page.locator('void-combobox input').click();
      await page.keyboard.press('ArrowDown');
      await expect(page.locator('void-option[active]')).toBeVisible();
      expect(await drawn(page.locator('void-option void-avatar'))).toEqual(own);
    });
  }
}

test('NoColourWithoutTheAttribute: the avatar is grey, also with a key, a status colour or no name', async ({ page }) => {
  await show(page, `${avatar()}${avatar('color-key="7"')}${avatar('color="error"')}<void-avatar color="auto"></void-avatar>`);
  const grey = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.cssText = 'background: var(--void-color-bg-hover); color: var(--void-color-text-secondary)';
    const s = getComputedStyle(probe);
    return [s.backgroundColor, s.color];
  });
  for (const a of await page.locator('void-avatar').all()) {
    expect(await a.evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).color])).toEqual(grey);
  }
});

test('ImageHidesTheColour, and the initials are on it when the image fails', async ({ page }) => {
  // A transparent picture: whatever lies under it would show.
  const clear = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2240%22 height=%2240%22/%3E';
  await show(page, avatar(`src="${clear}" color="auto"`));
  const a = page.locator('void-avatar');
  await expect(a.locator('img')).toBeVisible();
  const auto = await a.screenshot();
  await a.evaluate((e) => e.removeAttribute('color'));
  await settle(page);
  expect((await a.screenshot()).equals(auto), 'drawn as one without a colour').toBe(true);
  await a.evaluate((e) => e.setAttribute('color', 'auto'));
  await a.evaluate((e: HTMLElement & { src: string }) => { e.src = 'data:image/png;base64,broken'; });
  await expect(a.locator('.void-avatar-initials')).toHaveText('SR');
  const { fill, ink } = await drawn(a);
  expect(COLORS).toContain(fill);
  expect(ink).toBe(WHITE);
});

test('the colour is there in the task that adds the avatar, before anything is painted', async ({ page }) => {
  await show(page, '');
  const picked = await page.evaluate(() => {
    document.body.innerHTML = '<void-avatar color="auto" alt="Sam Rivera" initials="SR"></void-avatar>';
    return document.querySelector('void-avatar')!.getAttribute('data-void-color');
  });
  expect(picked).toMatch(/^[1-8]$/);
});

test('an application replaces a colour on the root, and the sidebar and a themed region follow', async ({ page }) => {
  const a = `<void-avatar color="auto" alt="${NAMES[0]}" initials="A"></void-avatar>`;
  await show(page, `${a}<void-sidebar>${a}</void-sidebar><div data-theme="light">${a}</div>`);
  await page.addStyleTag({ content: ':root { --void-color-avatar-1: rgb(1, 2, 3); --void-color-text-on-avatar: rgb(250, 251, 252); }' });
  for (const l of await page.locator('void-avatar').all()) expect(await drawn(l)).toEqual({ fill: 'rgb(1, 2, 3)', ink: 'rgb(250, 251, 252)' });
});

test('InitialsAreCentred: their capitals, in every size and in a list row', async ({ page }) => {
  await show(page, `${['sm', 'md', 'lg'].map((s) => avatar(`size="${s}"`)).join('')}<void-list><void-list-item interactive><void-identity>${avatar('')}<void-row-text><span>Sam Rivera</span><span data-void-type="caption">Member</span></void-row-text></void-identity></void-list-item></void-list>`);
  test.skip(!(await page.evaluate(() => CSS.supports('text-box', 'trim-both cap alphabetic'))), 'this browser centres the line box');
  for (const a of await page.locator('void-avatar').all()) {
    const s = await a.evaluate((e) => {
      const span = e.querySelector('.void-avatar-initials')!;
      const [o, i] = [e.getBoundingClientRect(), span.getBoundingClientRect()];
      return { off: Math.abs(i.top + i.height / 2 - o.top - o.height / 2), height: i.height / parseFloat(getComputedStyle(span).fontSize) };
    });
    expect(s.off).toBeLessThan(0.1);
    expect(s.height, 'the box is as high as a capital').toBeLessThan(0.85);
  }
});

test('forced colours: the circle has an edge and the initials the text colour', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit does not emulate forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  await show(page, `${avatar('color="auto"')}${avatar('')}<void-list><void-list-item interactive selected>${avatar('color="auto"')}</void-list-item></void-list>`);
  for (const a of await page.locator('void-avatar').all()) {
    const s = await a.evaluate((e) => {
      const c = getComputedStyle(e);
      const probe = document.body.appendChild(document.createElement('i'));
      probe.style.cssText = 'color: CanvasText; background: Canvas';
      const p = getComputedStyle(probe);
      return { width: c.borderTopWidth, line: c.borderTopColor, ink: c.color, fill: c.backgroundColor, text: p.color, canvas: p.backgroundColor, size: e.getBoundingClientRect().width };
    });
    expect(s.width).toBe('1px');
    expect(s.size).toBe(40);
    expect([s.line, s.ink, s.fill]).toEqual([s.text, s.text, s.canvas]);
  }
});
