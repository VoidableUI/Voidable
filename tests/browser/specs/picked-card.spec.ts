// SPDX-License-Identifier: MIT
//
// A card that is picked: the link in its title has aria-current, or the button aria-pressed="true". The theme draws
// the fill of a selected item and an edge of 3:1, and nothing moves when another card is picked. The contrast of the
// edge in every theme, skin and scheme is checked by `mise run lint:contrast`; here it is the drawn element.
import { addAxe } from '../helpers/axe';
import { test, expect, load, settle, type Page } from '../helpers/test';

const identity = (id: string, control: string, attrs = '') => `
  <void-card id="${id}" ${attrs}>
    <void-card-header>
      <void-card-title>
        <void-identity>
          <void-avatar initials="PN" aria-hidden="true"></void-avatar>
          <void-row-text>${control}<span data-void-type="caption">Starts Monday</span></void-row-text>
        </void-identity>
      </void-card-title>
    </void-card-header>
  </void-card>`;
const plain = (id: string, control: string, attrs = '') => `
  <void-card id="${id}" ${attrs}>
    <void-card-header>
      <void-card-title>${control}</void-card-title>
      <void-card-description>41 stations, 2 in maintenance.</void-card-description>
    </void-card-header>
    <void-card-body>Downlink at 79.6 TB today.</void-card-body>
  </void-card>`;

async function mount(page: Page, html: string): Promise<void> {
  await load(page, '/blank');
  await page.evaluate((h) => {
    document.documentElement.setAttribute('data-anim-speed', 'off');
    const d = document.createElement('div');
    d.id = 'case';
    d.innerHTML = h;
    document.body.append(d);
  }, html);
  await settle(page);
}

// The blank page holds no skin: with the attribute alone nothing changes, and a test of a skin would pass without it.
// Every skin here has a card shadow of its own, which shows that it is on.
async function wear(page: Page, skin: string): Promise<void> {
  const shadow = () => page.locator('#case void-card').first().evaluate((c) => getComputedStyle(c).boxShadow);
  const plainShadow = await shadow();
  await page.addStyleTag({ url: `/build/${skin}.css` });
  await page.evaluate((s) => document.documentElement.setAttribute('data-void-skin', s), skin);
  expect(await shadow(), `${skin} is on`).not.toBe(plainShadow);
}

const look = (page: Page, id: string) =>
  page.locator(`#${id}`).evaluate((el) => {
    const s = getComputedStyle(el);
    return { fill: s.backgroundColor, edge: s.outlineStyle === 'none' ? 'none' : `${s.outlineWidth} ${s.outlineColor}` };
  });

test('the control says which card is picked: aria-current on a link, aria-pressed="true" on a button', async ({ page }) => {
  const link = (a = '') => `<a href="#x" ${a}>Ground network</a>`;
  const button = (a = '') => `<button type="button" ${a}>Ground network</button>`;
  const picked = { true: link('aria-current="true"'), page: link('aria-current="page"'), pressed: button('aria-pressed="true"'), heading: `<h3>${link('aria-current="page"')}</h3>` };
  const rest = { link: link(), false: link('aria-current="false"'), empty: link('aria-current=""'), button: button(), released: button('aria-pressed="false"'), static: 'Ground network' };
  await mount(page, Object.entries({ ...picked, ...rest }).map(([id, control]) => plain(`c-${id}`, control)).join(''));
  const unpicked = await look(page, 'c-static');
  expect(unpicked.edge).toBe('none');
  for (const id of Object.keys(rest)) expect(await look(page, `c-${id}`), id).toEqual(unpicked);
  const first = await look(page, 'c-true');
  expect(first.fill).not.toBe(unpicked.fill);
  expect(first.edge).not.toBe('none');
  for (const id of Object.keys(picked)) expect(await look(page, `c-${id}`), id).toEqual(first);
});

for (const skin of ['', 'loft', 'slab']) {
  test(`nothing moves when another card is picked, in every variant${skin && `, ${skin}`}`, async ({ page }) => {
    const control = '<button type="button" aria-pressed="false">Ground network</button>';
    await mount(page, `<void-card-grid>${['default', 'elevated', 'bordered'].map((v) => plain(v, control, `variant="${v}"`) + identity(`${v}-person`, control, `variant="${v}"`)).join('')}</void-card-grid>`);
    if (skin) await wear(page, skin);
    const result = await page.evaluate(() => {
      const boxes = () => [...document.querySelectorAll('#case *')].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
      const looks = () => [...document.querySelectorAll('#case void-card')].map((e) => { const s = getComputedStyle(e); return `${s.backgroundColor} ${s.outlineStyle}`; });
      const before = boxes(), rest = looks();
      for (const b of document.querySelectorAll('#case button')) b.setAttribute('aria-pressed', 'true');
      return { before, after: boxes(), same: looks().filter((l, i) => l === rest[i]).length };
    });
    expect(result.after).toEqual(result.before);
    expect(result.same, 'every variant is drawn as picked').toBe(0);
    // The cards of Slab all have an edge of ink, so its picked card has a heavier one.
    for (const v of ['default', 'elevated', 'bordered']) expect((await look(page, v)).edge.split(' ')[0], v).toBe(skin === 'slab' ? '5px' : '1px');
  });
}

test('a header with nothing after it has no line under it, in Slab either', async ({ page }) => {
  const header = '<void-card-header><void-card-title>Relay satellites</void-card-title></void-card-header>';
  const body = '<void-card-body>Six in orbit.</void-card-body>';
  await mount(page, `<void-card id="alone">${header}</void-card><void-card id="form"><form>${header}</form></void-card><void-card id="followed">${header}${body}</void-card><void-card id="followed-form"><form>${header}${body}</form></void-card>`);
  await wear(page, 'slab');
  const line = (id: string) => page.locator(`#${id} void-card-header`).evaluate((h) => getComputedStyle(h).borderBottomStyle);
  expect(await line('alone')).toBe('none');
  expect(await line('form')).toBe('none');
  expect(await line('followed')).toBe('solid');
  expect(await line('followed-form')).toBe('solid');
});

test('hover keeps the picked look, press and focus are drawn over it', async ({ page }) => {
  await mount(page, '<button id="before" type="button">Before</button>' + plain('card', '<button type="button" aria-pressed="true">Ground network</button>'));
  const picked = await look(page, 'card');
  await page.locator('#card').hover();
  expect(await look(page, 'card')).toEqual(picked);
  await page.mouse.down();
  const down = await look(page, 'card');
  expect(down.fill).not.toBe(picked.fill);
  expect(down.edge).toBe(picked.edge);
  await page.mouse.up();
  await page.locator('#before').focus();
  await page.keyboard.press('Tab');
  const ring = await page.locator('#card button').evaluate((b) => getComputedStyle(b, '::after').outlineStyle);
  expect(ring).toBe('solid');
  expect((await look(page, 'card')).edge).toBe(picked.edge);
});

test('an identity in the title: the whole card is the hit area, with one ring around it, and a grey avatar shows', async ({ page }) => {
  await mount(page, identity('card', '<a href="#went" aria-current="true">Priya Nair</a>') + identity('other', '<a href="#other">Leo Martin</a>'));
  const box = (await page.locator('#card').boundingBox())!;
  for (const [x, y] of [[3, 3], [box.width - 3, box.height - 3], [box.width - 3, 3]] as const) {
    await page.evaluate(() => (location.hash = ''));
    await page.mouse.click(box.x + x, box.y + y);
    expect(await page.evaluate(() => location.hash), `click at ${x},${y}`).toBe('#went');
  }
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.locator('#card a').focus();
  await page.keyboard.press('Shift');
  const ring = await page.locator('#card a').evaluate((a) => {
    const s = getComputedStyle(a, '::after');
    return { style: s.outlineStyle, offset: parseFloat(s.outlineOffset), width: parseFloat(s.width) };
  });
  expect(ring.width).toBeCloseTo(box.width, 0);
  expect(ring.offset).toBeGreaterThanOrEqual(0);
  const fill = (sel: string) => page.locator(sel).evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(await fill('#card void-avatar')).not.toBe(await fill('#card'));
  await page.locator('#other').hover();
  expect(await fill('#other void-avatar')).not.toBe(await fill('#other'));
});

test('forced colours: a picked card has a thicker edge in the colour of a selection', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium emulates forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  await mount(page, plain('picked', '<a href="#a" aria-current="true">One</a>') + plain('rest', '<a href="#b">Two</a>'));
  const highlight = await page.evaluate(() => {
    const d = document.createElement('div');
    d.style.cssText = 'forced-color-adjust: none; color: Highlight';
    document.body.append(d);
    return getComputedStyle(d).color;
  });
  expect((await look(page, 'picked')).edge).toBe(`3px ${highlight}`);
  expect((await look(page, 'rest')).edge).toBe('none');
});

test('on glass and over an image the fill and the edge are drawn, and axe finds nothing', async ({ page }) => {
  const pair = (where: string) => plain(`${where}-picked`, `<a href="#a" aria-current="true">${where} one</a>`) + plain(`${where}-rest`, `<a href="#b">${where} two</a>`);
  await mount(page, `<section>${pair('page')}</section><void-glass>${pair('glass')}</void-glass><void-media><void-media-content>${pair('media')}</void-media-content></void-media>${plain('own-picked', '<a href="#a" aria-current="true">own one</a>', 'data-void-surface="glass"')}${plain('own-rest', '<a href="#b">own two</a>', 'data-void-surface="glass"')}${identity('person', '<a href="#p" aria-current="page">Priya Nair</a>')}`);
  for (const where of ['page', 'glass', 'media', 'own']) {
    const [picked, rest] = [await look(page, `${where}-picked`), await look(page, `${where}-rest`)];
    expect(picked.fill, where).not.toBe(rest.fill);
    expect(picked.edge, where).not.toBe('none');
  }
  await addAxe(page);
  for (const theme of ['dark', 'light']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    const violations = await page.evaluate(async () => (await (window as any).axe.run('#case', { rules: { region: { enabled: false } } })).violations.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.target).join(' ')}`));
    expect(violations, theme).toEqual([]);
  }
});

test('--void-card-grid-max keeps the cards at one width; they wrap, and one alone in its row on a phone fills it', async ({ page }) => {
  const cards = (n: number) => Array.from({ length: n }, (_, i) => `<void-card><void-card-body>${i}</void-card-body></void-card>`).join('');
  await mount(page, `<void-card-grid id="grid" style="--void-card-grid-max: 16rem; --void-card-grid-gap: 16px">${cards(5)}</void-card-grid><void-card-grid id="free">${cards(2)}</void-card-grid>`);
  const at = (width: number) =>
    page.evaluate((w) => {
      const grid = document.getElementById('grid')!;
      grid.style.width = `${w}px`;
      const rects = [...grid.children].map((c) => c.getBoundingClientRect());
      return { widths: [...new Set(rects.map((r) => Math.round(r.width)))], columns: new Set(rects.map((r) => Math.round(r.x))).size, overflow: grid.scrollWidth > grid.clientWidth };
    }, width);
  expect(await at(1100)).toEqual({ widths: [256], columns: 4, overflow: false });
  expect(await at(528)).toEqual({ widths: [256], columns: 2, overflow: false });
  expect(await at(527)).toEqual({ widths: [527], columns: 1, overflow: false });
  expect(await at(358)).toEqual({ widths: [358], columns: 1, overflow: false });
  expect(await at(200)).toEqual({ widths: [200], columns: 1, overflow: false });
  // Without it the columns share the row, as before.
  const free = await page.locator('#free').evaluate((g) => g.getBoundingClientRect().width - (g.lastElementChild!.getBoundingClientRect().right - g.getBoundingClientRect().left));
  expect(Math.abs(free)).toBeLessThan(1);
});
