// SPDX-License-Identifier: MIT
//
// Links in the cells of a void-table: a link directly in a cell is the name of its row (no underline at rest, tapped
// over its whole cell on a touch screen), a link in a sentence is a link in a sentence, and a control beside a
// stretched link takes its own clicks.
import { test, expect, load, settle, type Page } from '../helpers/test';

const TABLE = `
  <void-table id="t" selectable aria-label="Stations">
    <table>
      <thead><tr><th data-stack="title">Station</th><th><a id="head" href="#head">Note</a></th><th>Links</th></tr></thead>
      <tbody>
        <tr id="r1" data-value="1">
          <td id="c1"><a id="name" href="#name">Svalbard 1</a></td>
          <td><p>Near <a id="in-p" href="#in-p">Svalbard 2</a>.</p><ul><li><a id="in-li" href="#in-li">Map</a></li></ul><void-prose><p><a id="in-prose" href="#in-prose">Log</a></p></void-prose></td>
          <td id="two"><a id="one" href="#one">One</a> <a id="other" href="#other">Two</a></td>
        </tr>
        <tr id="r2" data-value="2"><th scope="row" id="c2"><a id="row-head" href="#row-head">Troll</a> <void-button id="beside" size="sm">More</void-button></th><td>Closed</td><td></td></tr>
      </tbody>
    </table>
  </void-table>`;

async function mount(page: Page, html: string): Promise<void> {
  await load(page, '/blank');
  await page.evaluate((h) => {
    document.getElementById('root')!.innerHTML = h;
    (window as any).__clicks = [];
    document.addEventListener('click', (e) => (window as any).__clicks.push((e.target as Element).closest('[id]')?.id));
  }, html);
  await settle(page);
}

const line = (page: Page, id: string) => page.locator(`#${id}`).evaluate((a) => getComputedStyle(a).textDecorationLine);
const fill = (page: Page, id: string) => page.locator(`#${id}`).evaluate((r) => getComputedStyle(r).backgroundColor);
const CLEAR = 'rgba(0, 0, 0, 0)';

test.describe('NameLinkHasNoUnderlineAtRest', () => {
  test('at rest: medium weight, the text colour, no underline', async ({ page }) => {
    await mount(page, TABLE);
    for (const id of ['name', 'row-head']) {
      expect(await line(page, id)).toBe('none');
      const look = await page.locator(`#${id}`).evaluate((a) => {
        const text = document.createElement('span');
        text.style.color = 'var(--void-color-text)';
        document.body.append(text);
        const out = { weight: getComputedStyle(a).fontWeight, same: getComputedStyle(a).color === getComputedStyle(text).color };
        text.remove();
        return out;
      });
      expect(look).toEqual({ weight: '500', same: true });
    }
    expect(await fill(page, 'r1')).toBe(CLEAR);
  });

  test('hover and keyboard focus underline it and fill its row', async ({ page }) => {
    await mount(page, TABLE);
    await page.locator('#name').hover();
    expect(await line(page, 'name')).toBe('underline');
    expect(await fill(page, 'r1')).not.toBe(CLEAR);
    expect(await fill(page, 'r2')).toBe(CLEAR);
    await page.mouse.move(0, 0);
    expect(await fill(page, 'r1')).toBe(CLEAR);

    await page.keyboard.press('Shift');
    await page.locator('#name').focus();
    expect(await line(page, 'name')).toBe('underline');
    expect(await fill(page, 'r1')).not.toBe(CLEAR);
    expect(await page.locator('#name').evaluate((a) => [a.matches(':focus-visible'), getComputedStyle(a).outlineStyle !== 'none'])).toEqual([true, true]);
  });

  test('a selected row keeps its own fill while its name is hovered', async ({ page }) => {
    await mount(page, TABLE);
    await page.locator('#t').evaluate((t) => t.setAttribute('value', '["1"]'));
    await expect(page.locator('#r1')).toHaveAttribute('aria-selected', 'true');
    const before = await fill(page, 'r1');
    await page.locator('#name').hover();
    expect(await fill(page, 'r1')).toBe(before);
  });

  test('a link in a sentence and one in the header row keep the underline', async ({ page }) => {
    await mount(page, TABLE);
    for (const id of ['in-p', 'in-li', 'in-prose', 'head']) expect(await line(page, id), id).toBe('underline');
  });

  test('in forced colours it is always underlined', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'forced colours are emulated in Chromium');
    await page.emulateMedia({ forcedColors: 'active' });
    await mount(page, TABLE);
    for (const id of ['name', 'row-head']) expect(await line(page, id)).toBe('underline');
  });
});

/** The id of what lies under a point given as parts of the box of `id`. */
const under = (page: Page, id: string, x: number, y: number) =>
  page.locator(`#${id}`).evaluate((el, [x, y]) => {
    const r = el.getBoundingClientRect();
    return document.elementFromPoint(r.x + r.width * x, r.y + r.height * y)?.closest('[id]')?.id;
  }, [x, y]);

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });
  test.beforeEach(async ({ page }) => {
    await mount(page, TABLE);
    test.skip(!(await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches)), 'this engine does not emulate a coarse pointer');
  });

  test('a name is tapped over the full height of its row', async ({ page }) => {
    for (const y of [0.05, 0.5, 0.95]) expect(await under(page, 'c1', 0.3, y)).toBe('name');
    const box = (await page.locator('#c1').boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height - 3);
    expect(await page.evaluate(() => location.hash)).toBe('#name');
  });

  test('a control beside it takes its own taps, and two links in a cell do not cover each other', async ({ page }) => {
    expect(await under(page, 'c2', 0.02, 0.05)).toBe('row-head');
    await page.locator('#beside').tap();
    expect(await page.evaluate(() => [(window as any).__clicks, location.hash])).toEqual([['beside'], '']);
    for (const id of ['one', 'other', 'in-p']) expect(await under(page, id, 0.5, 0.5)).toBe(id);
  });
});

test('ButtonBesideALinkInACellCanBeClicked', async ({ page }) => {
  const text = (id: string) => `<void-row-text><a id="${id}" href="#${id}">Svalbard 1</a><span data-void-type="caption">78° N</span></void-row-text>`;
  await mount(page, `
    <void-table aria-label="Stations"><table>
      <thead><tr><th>Station</th></tr></thead>
      <tbody>
        <tr><td id="c-direct"><void-button id="b-direct" size="sm" aria-label="Expand">+</void-button>${text('l-direct')}</td></tr>
        <tr><td id="c-native"><button id="b-native" type="button">+</button>${text('l-native')}</td></tr>
        <tr><td><void-cluster><void-button id="b-cluster" size="sm" aria-label="Expand">+</void-button>${text('l-cluster')}</void-cluster></td></tr>
        <tr><td><void-tooltip><void-tooltip-trigger><void-button id="b-trigger" size="sm" aria-label="Expand">+</void-button></void-tooltip-trigger><void-tooltip-content>Expand</void-tooltip-content></void-tooltip>${text('l-trigger')}</td></tr>
      </tbody>
    </table></void-table>`);
  for (const id of ['b-direct', 'b-native', 'b-cluster', 'b-trigger']) {
    await page.locator(`#${id}`).click();
    expect(await page.evaluate(() => [(window as any).__clicks.pop(), location.hash]), id).toEqual([id, '']);
  }
  // The rest of the cell is still the link.
  for (const id of ['direct', 'native']) expect(await under(page, `c-${id}`, 0.9, 0.9)).toBe(`l-${id}`);
  await page.locator('#l-cluster').click();
  expect(await page.evaluate(() => location.hash)).toBe('#l-cluster');
});
