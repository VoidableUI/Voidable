// SPDX-License-Identifier: MIT
//
// Parts and states that are only a background, a colour or a fade, in forced colours, where the browser repaints
// them: they have to be drawn, and a state has to look different from rest. All of it is read from what is painted.
// (Icons drawn as a mask are in forced-colors-icons.spec.ts; checkbox, radio, switch and slider with an error are in
// invalid-choice.spec.ts.)
import { test, expect, load, settle, type Page } from '../helpers/test';

const mount = async (page: Page, markup: string) => {
  await load(page, '/blank');
  expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; } main { inline-size: 400px; }' });
  await put(page, markup);
};

/** Other markup on the page that is there. */
const put = async (page: Page, markup: string) => {
  await page.evaluate((html) => { document.getElementById('root')!.innerHTML = html; }, markup);
  await settle(page);
};

type Colour = [number, number, number];

/** Share of the element's pixels that have the colour: a system colour's name, or any CSS colour. */
async function share(page: Page, selector: string, colour: string, pad = 0): Promise<number> {
  const box = (await page.locator(selector).first().boundingBox())!;
  // Whole pixels: a line between two of them is still inside.
  const [x, y] = [Math.floor(box.x) - pad, Math.floor(box.y) - pad];
  const clip = { x, y, width: Math.ceil(box.x + box.width) + pad - x, height: Math.ceil(box.y + box.height) + pad - y };
  const shot = (await page.screenshot({ clip, animations: 'disabled' })).toString('base64');
  return page.evaluate(async ([b64, colour]) => {
    const probe = document.createElement('div');
    probe.style.cssText = `forced-color-adjust: none; background: ${colour}`;
    document.body.append(probe);
    const { rgba, over } = (window as any).__color;
    const asked = rgba(getComputedStyle(probe).backgroundColor);
    // Chromium's own Highlight is translucent.
    probe.style.background = 'Canvas';
    const want = over(asked, rgba(getComputedStyle(probe).backgroundColor)).slice(0, 3) as Colour;
    probe.remove();
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }));
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) if (want.every((v, n) => Math.abs(v - data[i + n]) <= 8)) count++;
    return count / (data.length / 4);
  }, [shot, colour] as const);
}

const ERROR = 'error="Wrong"';
const inField = (control: string) => [`<void-field label="F">${control}</void-field>`, `<void-field label="F" ${ERROR}>${control}</void-field>`];
const own = (tag: string, inner = '') => [`<void-${tag}>${inner}</void-${tag}>`, `<void-${tag} ${ERROR}>${inner}</void-${tag}>`];
const toned = (tag: string) => [`<void-${tag}></void-${tag}>`, `<void-${tag} color="error"></void-${tag}>`];
const SELECT = '<select><option>One</option></select>';

/** Each field without and with an error, and the box that draws its edge. */
const FIELDS: [name: string, markup: string[], selector: string][] = [
  ['input', own('input'), 'void-input input'],
  ['textarea', own('textarea'), 'void-textarea textarea'],
  ['select', own('select', SELECT), 'void-select select'],
  ['combobox', own('combobox'), '.void-combobox-input'],
  ['combobox with an arrow', ['<void-combobox show-arrow></void-combobox>', `<void-combobox show-arrow ${ERROR}></void-combobox>`], '.void-combobox-frame'],
  ['multiselect', own('multiselect'), '.void-multiselect-trigger'],
  ['time picker', own('time-picker'), '.void-time-picker-input'],
  ['time picker, by colour', toned('time-picker'), '.void-time-picker-input'],
  ['date picker', own('date-picker'), '.void-date-picker-input'],
  ['date picker, by colour', toned('date-picker'), '.void-date-picker-input'],
  ['number input, by colour', toned('number-input'), 'void-number-input'],
  ['action input, by colour', toned('action-input'), 'void-action-input'],
  ['tags input, by colour', toned('tags-input'), '.void-tags-input'],
  ['pin input, by colour', toned('pin-input'), '.void-pin-cell'],
  ['input in a field', inField('<void-input></void-input>'), 'void-input input'],
  ['textarea in a field', inField('<void-textarea></void-textarea>'), 'void-textarea textarea'],
  ['select in a field', inField(`<void-select>${SELECT}</void-select>`), 'void-select select'],
  ['combobox in a field', inField('<void-combobox></void-combobox>'), '.void-combobox-input'],
  ['select-only combobox in a field', inField('<void-combobox select-only></void-combobox>'), '.void-combobox-frame'],
  ['multiselect in a field', inField('<void-multiselect></void-multiselect>'), '.void-multiselect-trigger'],
  ['date picker in a field', inField('<void-date-picker></void-date-picker>'), '.void-date-picker-input'],
  ['number input in a field', inField('<void-number-input></void-number-input>'), 'void-number-input'],
  ['action input in a field', inField('<void-action-input></void-action-input>'), 'void-action-input'],
  ['tags input in a field', inField('<void-tags-input></void-tags-input>'), '.void-tags-input'],
  ['pin input in a field', inField('<void-pin-input></void-pin-input>'), '.void-pin-cell'],
  ['colour picker in a field', inField('<void-color-picker></void-color-picker>'), '.void-color-picker-field'],
  ['compose input in a field', inField('<void-compose-input></void-compose-input>'), 'void-compose-input'],
  ['native input in a field', inField('<input class="mine">'), 'input.mine'],
  ['native select in a field', inField(SELECT), 'select'],
];

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`forced colours, ${colorScheme}`, () => {
    test.use({ forcedColors: 'active', colorScheme });
    test.skip(({ browserName }) => browserName === 'webkit', 'emulated forced colours repaint nothing in WebKit');

    test('parts that are only a background are drawn', async ({ page }) => {
      await mount(page, `
        <void-hamburger></void-hamburger>
        <void-stepper value="1" steps="Cart,Pay,Ship"></void-stepper>
        <void-splitter style="block-size: 60px"><void-splitter-item>a</void-splitter-item><void-splitter-separator></void-splitter-separator><void-splitter-item>b</void-splitter-item></void-splitter>
        <void-indicator><void-button>A</void-button></void-indicator>
        <void-state id="empty-state" color="success"></void-state>
        <void-slider size="sm" value="50"></void-slider><br><void-slider id="medium" value="50"></void-slider>`);
      expect.soft(await share(page, '.void-hamburger-lines', 'ButtonText'), 'hamburger').toBeGreaterThan(0.3);
      expect.soft(await share(page, '.void-stepper-connector[data-state="completed"]', 'Highlight'), 'line to a completed step').toBeGreaterThan(0.4);
      expect.soft(await share(page, '.void-stepper-connector:not([data-state="completed"])', 'CanvasText'), 'line to a next step').toBeGreaterThan(0.4);
      expect.soft(await share(page, 'void-splitter-separator', 'ButtonText'), 'splitter line').toBeGreaterThan(0.4);
      expect.soft(await share(page, '.void-indicator-dot', 'Highlight'), 'indicator').toBeGreaterThan(0.3);
      // Without its text, all that is in the box is the dot.
      expect.soft(await share(page, '#empty-state', 'CanvasText'), 'dot of a state').toBeGreaterThan(0.1);
      expect.soft(await share(page, 'void-slider input', 'Highlight'), 'fill of the small slider').toBeGreaterThan(0.15);
      expect.soft(await share(page, '#medium input', 'Highlight'), 'fill of the slider').toBeGreaterThan(0.15);
    });

    test('the statuses of a dot differ by form', async ({ page }) => {
      // Enlarged: at 8px the 1px ring is mostly a blend.
      await mount(page, '<div style="zoom: 5"><void-status-dot status="online"></void-status-dot> <void-status-dot status="away"></void-status-dot> <void-status-dot status="offline"></void-status-dot></div>');
      const inked = async (status: string) => 1 - (await share(page, `[status="${status}"]`, 'Canvas'));
      const [online, away, offline] = [await inked('online'), await inked('away'), await inked('offline')];
      expect(offline).toBeGreaterThan(0.2);
      expect(away).toBeGreaterThan(offline + 0.1);
      expect(online).toBeGreaterThan(away + 0.1);
    });

    test('the colour picker keeps its colours', async ({ page }) => {
      await mount(page, `<void-color-picker value="#336699" swatches='["#ff0000"]'></void-color-picker><void-color-picker compact value="#336699"></void-color-picker>`);
      expect.soft(await share(page, '.void-color-picker-swatch', '#ff0000'), 'swatch').toBeGreaterThan(0.5);
      expect.soft(await share(page, '.void-color-picker-field-swatch', '#336699'), 'current colour').toBeGreaterThan(0.5);
      expect.soft(await share(page, '.void-color-picker-compact-swatch', '#336699'), 'current colour, compact').toBeGreaterThan(0.5);
      expect.soft(await share(page, '.void-color-picker-area', 'Canvas'), 'area').toBeLessThan(0.2);
      expect.soft(await share(page, '.void-color-picker-hue', 'Canvas'), 'hue').toBeLessThan(0.2);
    });

    test('a disabled tab and tree item are grey, and the current page is not', async ({ page, browserName }) => {
      test.skip(browserName === 'firefox', 'the grey of Firefox is also the grey of its smoothed text');
      await mount(page, `
        <void-tabs value="a"><void-tabs-list><void-tabs-trigger value="a">One</void-tabs-trigger><void-tabs-trigger value="b">Two</void-tabs-trigger><void-tabs-trigger value="c" disabled>Off</void-tabs-trigger></void-tabs-list></void-tabs>
        <void-tree aria-label="Files"><void-tree-item value="a"><void-tree-item-label>src</void-tree-item-label></void-tree-item><void-tree-item value="b" disabled><void-tree-item-label>dist</void-tree-item-label></void-tree-item></void-tree>
        <void-pagination total="9" value="4"></void-pagination>`);
      const grey = (selector: string) => share(page, selector, 'GrayText');
      expect.soft(await grey('void-tabs-trigger[value="b"]'), 'tab').toBe(0);
      expect.soft(await grey('void-tabs-trigger[disabled]'), 'disabled tab').toBeGreaterThan(0);
      expect.soft(await grey('void-tree-item[value="a"]'), 'tree item').toBe(0);
      expect.soft(await grey('void-tree-item[disabled]'), 'disabled tree item').toBeGreaterThan(0);
      expect.soft(await grey('.void-pagination-btn[aria-current="page"]'), 'current page').toBe(0);
      expect.soft(await share(page, '.void-pagination-btn[aria-current="page"]', 'Highlight'), 'bar of the current page').toBeGreaterThan(0.05);
    });

    test('a day of another month is lighter than one of this month, and not grey', async ({ page, browserName }) => {
      test.skip(browserName === 'firefox', 'the grey of Firefox is also the grey of its smoothed text');
      await mount(page, '<void-calendar value="2026-03-10"></void-calendar>');
      // The 1st of April is in the last rows, the 1st of March in the first.
      const day = (outside: boolean) => page.locator(`.void-calendar-day${outside ? '.outside' : ':not(.outside)'}`).filter({ hasText: /^1$/ }).first();
      await day(false).evaluate((el) => { el.id = 'inside'; });
      await day(true).evaluate((el) => { el.id = 'outside'; });
      expect(await share(page, '#inside', 'ButtonText')).toBeGreaterThan(0);
      expect(await share(page, '#outside', 'ButtonText')).toBe(0);
      expect(await share(page, '#outside', 'GrayText')).toBe(0);
      expect(await share(page, '#outside', 'color-mix(in srgb, ButtonText 60%, Canvas)')).toBeGreaterThan(0);
    });

    test('the focus ring has full strength on a remove button and on a carousel button at the end', async ({ page }) => {
      await mount(page, `
        <void-tag removable>Tag</void-tag>
        <void-tags-input aria-label="Tags" value='["one"]'></void-tags-input>
        <void-carousel aria-label="Slides" style="margin: 20px 0"><void-carousel-content><void-carousel-item>One</void-carousel-item><void-carousel-item>Two</void-carousel-item></void-carousel-content><void-carousel-previous></void-carousel-previous><void-carousel-next></void-carousel-next></void-carousel>`);
      await page.keyboard.press('Tab');
      for (const selector of ['.void-tag-close', '.void-tags-input-tag-remove', 'void-carousel-previous[aria-disabled="true"]']) {
        const target = page.locator(selector);
        await target.focus();
        await expect(target).toBeFocused();
        expect.soft(await share(page, selector, 'Highlight', 6), selector).toBeGreaterThan(0.05);
      }
    });

    test('the chosen time has a check, and the time the arrow keys are on an outline', async ({ page }) => {
      await mount(page, '<void-time-picker aria-label="Time" hour-cycle="h23" value="09:00" min="08:00" max="11:00"></void-time-picker>');
      await page.getByRole('combobox').press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      const row = (time: string) => `.void-time-picker-option[data-time="${time}"]`;
      await expect(page.locator(row('09:30'))).toHaveAttribute('data-active', '');
      // The end of each row, past its text.
      const atEnd = async (time: string) => page.locator(row(time)).evaluate((o) => {
        const check = getComputedStyle(o, '::after');
        const probe = Object.assign(document.createElement('div'), { style: 'background: CanvasText' });
        document.body.append(probe);
        const same = check.backgroundColor === getComputedStyle(probe).backgroundColor;
        probe.remove();
        return check.visibility === 'visible' && same;
      });
      expect(await atEnd('09:00')).toBe(true);
      expect(await atEnd('10:00')).toBe(false);
      expect(await share(page, row('09:30'), 'Highlight')).toBeGreaterThan(0.05);
      expect(await share(page, row('10:00'), 'Highlight')).toBe(0);
    });

    test('a text field with an error has a dashed edge', async ({ page }) => {
      await mount(page, '');
      for (const [name, [valid, invalid], selector] of FIELDS) {
        const edge = () => page.locator(selector).first().evaluate((el) => {
          const { borderTopStyle, borderTopWidth } = getComputedStyle(el);
          return `${borderTopWidth} ${borderTopStyle}`;
        });
        await put(page, valid);
        expect.soft(await edge(), `${name}, valid`).not.toContain('dashed');
        await put(page, invalid);
        expect.soft(await edge(), `${name}, with an error`).toBe('2px dashed');
      }
      // Inside a field with an error only the box has the edge, not the bare input in it.
      await put(page, inField('<void-number-input></void-number-input><input type="checkbox"><input type="file">')[1]);
      expect(await page.locator('input').evaluateAll((els) => els.map((el) => getComputedStyle(el).borderTopStyle))).not.toContain('dashed');
    });

    test('a drop zone, dashed at rest, has a thicker edge with an error, and its text stays', async ({ page }) => {
      const zone = page.locator('.void-file-upload-dropzone');
      const measure = () => zone.evaluate((el) => ({ edge: getComputedStyle(el).borderTopWidth, height: el.getBoundingClientRect().height }));
      await mount(page, own('file-upload')[0]);
      const rest = await measure();
      expect(rest.edge).toBe('2px');
      for (const markup of [own('file-upload')[1], inField('<void-file-upload></void-file-upload>')[1]]) {
        await mount(page, markup);
        expect(await measure()).toEqual({ edge: '4px', height: rest.height });
      }
    });
  });
}
