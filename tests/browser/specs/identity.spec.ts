// SPDX-License-Identifier: MIT
//
// void-identity (avatar, name, caption): one size for all of it, an avatar's
// own size wins, long text is cut off, and it takes part in rows, cells and
// trees as the text alone does.
import { test, expect, load, settle, type Page } from '../helpers/test';

const LONG = 'A caption that is far too long for the place it is in, so it has to be cut off at the end of the line';
const identity = (attrs = '', avatar = '', name = '<span>Ada Okafor</span>', caption = 'Design lead') =>
  `<void-identity ${attrs}><void-avatar initials="AO" ${avatar} aria-hidden="true"></void-avatar><void-row-text>${name}<span data-void-type="caption">${caption}</span></void-row-text></void-identity>`;

async function show(page: Page, html: string) {
  await load(page, 'blank');
  await page.evaluate((h) => {
    document.documentElement.dataset.animSpeed = 'off';
    document.body.innerHTML = h;
  }, html);
  await settle(page);
}

const width = (page: Page, selector: string) => page.locator(selector).evaluate((e) => e.getBoundingClientRect().width);

test('the size of the identity is the size of its avatar, unless the avatar has its own', async ({ page }) => {
  await show(page, `
    <div id="none">${identity()}</div>
    ${(['sm', 'md', 'lg'] as const).map((s) => `<div id="${s}">${identity(`size="${s}"`)}</div>
      ${['sm', 'md', 'lg'].map((a) => `<div id="${s}-${a}">${identity(`size="${s}"`, `size="${a}"`)}</div>`).join('')}`).join('')}
    <void-avatar id="alone" initials="AO"></void-avatar>`);
  const px = { sm: 28, md: 40, lg: 56 };
  expect(await width(page, '#none void-avatar')).toBe(px.md);
  expect(await width(page, '#alone')).toBe(px.md);
  for (const s of ['sm', 'md', 'lg'] as const) {
    expect(await width(page, `#${s} void-avatar`), `identity ${s}`).toBe(px[s]);
    for (const a of ['sm', 'md', 'lg'] as const) {
      expect(await width(page, `#${s}-${a} void-avatar`), `identity ${s}, avatar ${a}`).toBe(px[a]);
    }
  }
  // Set from script, to the default too.
  await page.locator('#sm void-avatar').evaluate((e: HTMLElement & { size?: string }) => { e.size = 'md'; });
  await settle(page);
  expect(await width(page, '#sm void-avatar')).toBe(px.md);

  const weight = (id: string) => page.locator(`#${id} void-row-text > :first-child`).evaluate((e) => getComputedStyle(e).fontWeight);
  expect([await weight('sm'), await weight('md'), await weight('lg')]).toEqual(['400', '500', '500']);
});

for (const size of ['sm', 'md', 'lg']) {
  test(`a long name and caption are cut off and never widen the page (${size})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const long = identity(`size="${size}"`, '', `<span>${LONG}</span>`, LONG);
    await show(page, `<div id="alone">${long}</div>
      <void-rows><void-row id="row">${long}<span data-void-type="caption">10:42</span></void-row></void-rows>
      <void-list><void-list-item id="item">${long}</void-list-item></void-list>`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    for (const id of ['alone', 'row', 'item']) {
      const lines = await page.locator(`#${id} void-row-text > *`).evaluateAll((els) => els.map((e) => ({ cut: e.scrollWidth > e.clientWidth, lines: e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight) })));
      for (const l of lines) {
        expect(l.cut, id).toBe(true);
        expect(l.lines, id).toBeCloseTo(1, 1);
      }
    }
    // The time stays beside the identity, on its line.
    const [a, b] = await Promise.all(['#row void-identity', '#row > span'].map(async (s) => (await page.locator(s).boundingBox())!));
    expect(b.x).toBeGreaterThanOrEqual(a.x + a.width);
  });
}

test('in a table cell the text wraps, and does not widen the column', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await show(page, `<void-table><table><tbody><tr><td id="cell">${identity('', '', `<span>${LONG}</span>`, LONG)}</td><td>Lead</td></tr></tbody></table></void-table>`);
  expect(await width(page, '#cell')).toBeLessThanOrEqual(390);
  expect(await page.locator('#cell void-row-text > *').evaluateAll((els) => els.some((e) => e.scrollWidth > e.clientWidth))).toBe(false);
});

test('a link in the name covers the row, the cell or the identity it is in, and nothing outside it', async ({ page }) => {
  const link = (to: string) => identity('', '', `<a href="#${to}">Ada Okafor</a>`);
  await show(page, `<p id="before">Text before</p>
    <void-rows><void-row id="row">${link('row')}<void-badge>Active</void-badge></void-row></void-rows>
    <void-table><table><tbody><tr><td id="cell">${link('cell')}</td><td id="next">Lead</td></tr></tbody></table></void-table>
    <div id="alone">${link('alone')}</div>`);
  const hit = (selector: string, x: 'start' | 'end') =>
    page.locator(selector).evaluate((e, side) => {
      const r = e.getBoundingClientRect();
      return document.elementFromPoint(side === 'start' ? r.left + 3 : r.right - 3, r.top + r.height / 2)?.closest('a')?.getAttribute('href') ?? null;
    }, x);
  for (const [selector, to] of [['#row', '#row'], ['#cell', '#cell'], ['#alone void-identity', '#alone']]) {
    expect(await hit(selector, 'start'), `${selector}, over the avatar`).toBe(to);
    expect(await hit(selector, 'end'), `${selector}, its end`).toBe(to);
  }
  expect(await hit('#next', 'start')).toBeNull();
  expect(await hit('#before', 'start')).toBeNull();
});

for (const dir of ['ltr', 'rtl'] as const) {
  test(`a tree item takes an avatar beside both lines: a click on it, or around it, is a click on the item (${dir})`, async ({ page }) => {
    const item = (v: string, size: string, more = '') => `<void-tree-item value="${v}" id="${v}"><void-avatar initials="AO" ${size} aria-hidden="true"></void-avatar><void-tree-item-label>${v}</void-tree-item-label>${more}</void-tree-item>`;
    const second = '<void-tree-item-description>Design lead</void-tree-item-description>';
    const group = `<void-tree-group>${item('child', '', second)}</void-tree-group>`;
    await show(page, `<div dir="${dir}"><void-tree aria-label="Team" style="max-inline-size: 20rem">
      ${item('md', '', second + group)}${item('sm', 'size="sm"', second)}${item('lg', 'size="lg"', second)}${item('one', '')}
      <void-tree-item value="plain" id="plain"><void-tree-item-label>plain</void-tree-item-label></void-tree-item></void-tree></div>`);
    const tree = page.locator('void-tree');
    for (const [id, px] of [['md', 40], ['sm', 28], ['lg', 56], ['one', 40]] as const) {
      const row = (await page.locator(`#${id}`).boundingBox())!;
      const avatar = (await page.locator(`#${id} > void-avatar`).boundingBox())!;
      const label = (await page.locator(`#${id} > void-tree-item-label`).boundingBox())!;
      expect(avatar.width, id).toBe(px);
      expect(row.height, `${id}: the row holds the avatar`).toBeGreaterThanOrEqual(px);
      if (dir === 'ltr') expect(label.x, id).toBeGreaterThanOrEqual(avatar.x + avatar.width);
      else expect(label.x + label.width, id).toBeLessThanOrEqual(avatar.x);
      await page.locator(`#${id} > void-avatar`).click();
      await expect(tree, `${id}: a click on the avatar selects`).toHaveJSProperty('value', id);
    }
    await expect(page.locator('#md'), 'a click on the avatar of a branch does not open it').not.toHaveAttribute('open');
    await expect(page.locator('#one')).toHaveAccessibleName('one');

    // Just above the avatar is the row, and the chevron is what comes before it.
    const box = (await page.locator('#md > void-avatar').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y - 2);
    await expect(tree).toHaveJSProperty('value', 'md');
    await expect(page.locator('#md')).not.toHaveAttribute('open');
    const row = (await page.locator('#md').boundingBox())!;
    const chevron = dir === 'ltr' ? row.x + 12 : row.x + row.width - 12;
    // The top of the chevron's column belongs to it as well.
    await page.mouse.click(chevron, row.y + 3);
    await expect(page.locator('#md')).toHaveAttribute('open');
    await expect(tree).toHaveJSProperty('value', 'md');
    // The indent beside the open group is not the chevron.
    const child = (await page.locator('#child').boundingBox())!;
    await page.mouse.click(dir === 'ltr' ? row.x + 2 : row.x + row.width - 2, child.y + child.height / 2);
    await expect(page.locator('#md')).toHaveAttribute('open');
  });
}

// wrap: the head of a page about one thing.
const WORD = 'harbour'.repeat(40);
const pageHead = (attrs: string, name: string, caption: string, actions = '<void-button>Settings</void-button><void-button variant="filled">Install</void-button>') =>
  `<void-page><void-page-head><void-breadcrumbs><a href="#apps">Apps</a></void-breadcrumbs>${identity(attrs, '', `<h1>${name}</h1>`, caption)}<void-actions>${actions}</void-actions></void-page-head></void-page>`;
const box = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!;

for (const size of ['sm', 'md', 'lg']) {
  for (const dir of ['ltr', 'rtl']) {
    test(`with wrap the name and the caption are readable in full, and the picture stays at the top (${size}, ${dir})`, async ({ page }) => {
      for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
        await page.setViewportSize(viewport);
        for (const touch of ['off', 'on']) {
          await show(page, pageHead(`size="${size}" wrap`, `${LONG} ${LONG}`, `${LONG} ${WORD} ${LONG}`));
          await page.evaluate(([d, t]) => { document.documentElement.dir = d; document.documentElement.dataset.voidTouch = t; }, [dir, touch]);
          await settle(page);
          const at = `${viewport.width}px, touch ${touch}`;
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), at).toBeLessThanOrEqual(0);
          for (const l of await page.locator('void-row-text > *').evaluateAll((els) => els.map((e) => ({ cut: e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight + 1, lines: e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight) })))) {
            expect(l.cut, at).toBe(false);
            expect(l.lines, at).toBeGreaterThan(1.5);
          }
          const [avatar, text, actions] = await Promise.all([box(page, 'void-avatar'), box(page, 'void-row-text'), box(page, 'void-actions')]);
          const px = { sm: 28, md: 40, lg: 56 }[size]!;
          expect([avatar.width, avatar.height], at).toEqual([px, px]);
          expect(avatar.y, at).toBeCloseTo(text.y, 0);
          if (dir === 'ltr') expect(avatar.x + avatar.width, at).toBeLessThan(text.x);
          else expect(avatar.x, at).toBeGreaterThan(text.x + text.width);
          if (viewport.width === 390) {
            expect(actions.y, at).toBeGreaterThanOrEqual(text.y + text.height);
          } else {
            expect(actions.y + actions.height / 2, at).toBeCloseTo(text.y + text.height / 2, 0);
            if (dir === 'ltr') expect(actions.x, at).toBeGreaterThan(text.x + text.width);
            else expect(actions.x + actions.width, at).toBeLessThan(text.x);
          }
        }
      }
    });
  }
}

test('with wrap one button goes below on a phone too, and the text has the whole width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await show(page, pageHead('wrap', LONG, LONG, '<void-button>Install</void-button>'));
  const [id, actions, head] = await Promise.all([box(page, 'void-identity'), box(page, 'void-actions'), box(page, 'void-page-head')]);
  expect(actions.y).toBeGreaterThanOrEqual(id.y + id.height);
  expect(id.width).toBeCloseTo(head.width, 0);
});

test('with wrap the buttons are in the middle of the identity with nothing, an eyebrow or breadcrumbs above it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const above of ['', '<span data-void-type="label">Apps</span>', '<void-breadcrumbs><a href="#apps">Apps</a></void-breadcrumbs>']) {
    await show(page, pageHead('wrap', LONG, `${LONG} ${LONG}`).replace(/<void-breadcrumbs>.*<\/void-breadcrumbs>/, above));
    const [id, actions] = await Promise.all([box(page, 'void-identity'), box(page, 'void-actions')]);
    expect(actions.y + actions.height / 2, above).toBeCloseTo(id.y + id.height / 2, 0);
  }
});

test('with wrap a name that is a heading looks like one that is not, in every size', async ({ page }) => {
  await show(page, ['sm', 'md', 'lg'].map((s) => `<div id="${s}">${identity(`size="${s}" wrap`)}${identity(`size="${s}" wrap`, '', '<h1>Ada Okafor</h1>')}</div>`).join(''));
  for (const s of ['sm', 'md', 'lg']) {
    const [text, heading] = await page.locator(`#${s} void-row-text > :first-child`).evaluateAll((els) => els.map((e) => { const c = getComputedStyle(e); return [c.fontFamily, c.fontSize, c.fontWeight, c.lineHeight, c.letterSpacing, c.margin, c.color]; }));
    expect(heading, s).toEqual(text);
  }
});

test('with wrap a short name and caption look as they do without it', async ({ page }) => {
  await show(page, `<div id="plain">${identity('size="lg"')}</div><div id="wrap">${identity('size="lg" wrap')}</div>`);
  const parts = (id: string) => page.locator(`#${id}`).evaluate((root) => {
    const top = root.getBoundingClientRect().top;
    return [...root.querySelectorAll('void-identity, void-avatar, void-row-text, void-row-text > *')].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y - top, r.width, r.height].map((n) => Math.round(n * 10) / 10); });
  });
  expect(await parts('wrap')).toEqual(await parts('plain'));
});

test('without wrap an identity in a page head is still cut off after one line', async ({ page }) => {
  await show(page, pageHead('', `${LONG} ${LONG}`, `${LONG} ${LONG}`));
  for (const l of await page.locator('void-row-text > *').evaluateAll((els) => els.map((e) => ({ cut: e.scrollWidth > e.clientWidth, lines: e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight) })))) {
    expect(l.cut).toBe(true);
    expect(l.lines).toBeCloseTo(1, 1);
  }
});
