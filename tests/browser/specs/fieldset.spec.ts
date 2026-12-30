// SPDX-License-Identifier: MIT
//
// void-fieldset (a native fieldset and its legend): the legend names the group,
// a disabled fieldset disables every control inside and gives them back, groups
// are the same distance apart wherever they stand, and the bordered frame and
// the legend are drawn under every skin and in forced colours.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';

async function show(page: Page, html: string) {
  await load(page, 'blank');
  await page.evaluate((h) => {
    document.documentElement.dataset.animSpeed = 'off';
    document.body.innerHTML = h;
  }, html);
  await settle(page);
}

const CONTROLS = `
  <void-field label="Name"><void-input id="input" name="input" value="Kiruna"></void-input></void-field>
  <void-field label="Band"><void-select id="select"><select name="select"><option value="s">S</option><option value="x">X</option></select></void-select></void-field>
  <void-checkbox id="checkbox" name="checkbox" value="yes" checked>Calibrated</void-checkbox>
  <void-switch id="switch" name="switch" value="yes" checked>Track automatically</void-switch>
  <void-field label="Operator"><void-combobox id="combobox" name="combobox" value="ada"><void-combobox-content><void-option value="ada">Ada</void-option><void-option value="lin">Lin</void-option></void-combobox-content></void-combobox></void-field>
  <void-button id="button">Test</void-button>`;
const IDS = ['input', 'select', 'checkbox', 'switch', 'combobox', 'button'];

const group = (body: string, attrs = '', legend = 'Antenna') =>
  `<void-fieldset ${attrs}><fieldset><legend>${legend}</legend>${body}</fieldset></void-fieldset>`;

const setDisabled = async (page: Page, on: boolean) => {
  await page.evaluate((d) => { document.querySelector('fieldset')!.disabled = d; }, on);
  await settle(page);
};

const submitted = (page: Page) => page.evaluate(() => [...new FormData(document.querySelector('form')!)].map(([k, v]) => `${k}=${v}`));

/** The controls Tab reaches between the two plain buttons around the form. */
async function tabStops(page: Page): Promise<string[]> {
  await page.locator('#before').focus();
  const seen: string[] = [];
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Tab');
    const id = await page.evaluate((ids) => document.activeElement?.closest(ids)?.id ?? '', [...IDS, 'after'].map((i) => `#${i}`).join());
    if (id === 'after') return seen;
    if (seen.at(-1) !== id) seen.push(id);
  }
  throw new Error(`Tab never left the form: ${seen}`);
}

test('a disabled fieldset disables every control inside, and they come back', async ({ page }) => {
  await show(page, `<button id="before">Before</button><form onsubmit="return false">${group(CONTROLS)}</form><button id="after">After</button>`);
  await page.evaluate(() => {
    (window as any).clicks = 0;
    document.getElementById('button')!.addEventListener('void-click', () => (window as any).clicks++);
  });
  const all = ['input=Kiruna', 'select=s', 'checkbox=yes', 'switch=yes', 'combobox=ada'];
  // The element that is the control for the user: the host, or the native one in it.
  const control = (id: string) => page.locator({ input: '#input input', select: '#select select', combobox: '#combobox input' }[id] ?? `#${id}`);

  const expectEnabled = async () => {
    for (const id of IDS) await expect(control(id), id).toBeEnabled();
    expect(await submitted(page)).toEqual(all);
    expect(await tabStops(page)).toEqual(IDS);
  };
  await expectEnabled();

  await setDisabled(page, true);
  for (const id of IDS) await expect(control(id), id).toBeDisabled();
  expect(await submitted(page), 'nothing is submitted').toEqual([]);
  expect(await tabStops(page), 'nothing is in the tab order').toEqual([]);
  for (const id of ['checkbox', 'switch', 'combobox', 'button']) await page.locator(`#${id}`).click({ force: true });
  await settle(page);
  expect(await page.evaluate(() => (window as any).clicks), 'the button does nothing').toBe(0);
  await expect(page.getByRole('option', { name: 'Lin' }), 'the combobox stays closed').toBeHidden();

  await setDisabled(page, false);
  // Still checked: the presses while disabled changed nothing.
  await expectEnabled();
  await page.locator('#button').click();
  await page.locator('#switch').click();
  await page.locator('#checkbox').click();
  await page.locator('#input input').fill('Troll');
  await page.locator('#select select').selectOption('x');
  await page.locator('#combobox input').click();
  await page.locator('#combobox').getByRole('option', { name: 'Lin' }).click();
  await settle(page);
  expect(await page.evaluate(() => (window as any).clicks)).toBe(1);
  expect(await submitted(page)).toEqual(['input=Troll', 'select=x', 'combobox=lin']);
});

test('the legend names the group', async ({ page }) => {
  await show(page, group(CONTROLS) + group('<void-switch>On</void-switch>', 'variant="bordered"', 'Receiver'));
  await expect(page.getByRole('group', { name: 'Antenna', exact: true })).toHaveCount(1);
  await expect(page.getByRole('group', { name: 'Receiver', exact: true })).toHaveCount(1);
});

test('the legend is closer to its fields than they are to each other, and inside a frame', async ({ page }) => {
  const fields = '<void-field label="One"><void-input></void-input></void-field><void-field label="Two"><void-input></void-input></void-field>';
  await show(page, group(fields) + group(fields, 'variant="bordered"'));
  const got = await page.evaluate(() => [...document.querySelectorAll('void-fieldset')].map((f) => {
    const box = (e: Element) => e.getBoundingClientRect();
    const [legend, one, two] = [...f.querySelector('fieldset')!.children].map(box);
    return { above: legend.top - box(f).top, legend: one.top - legend.bottom, fields: two.top - one.bottom, border: getComputedStyle(f).borderTopWidth };
  }));
  const near = (a: number, b: number) => expect(Math.abs(a - b), `${a} is about ${b}`).toBeLessThan(0.6);
  for (const g of got) { near(g.legend, 16); near(g.fields, 24); }
  near(got[0].above, 0);
  expect(got[0].border).toBe('0px');
  near(got[1].above, 21);
  expect(got[1].border).toBe('1px');
});

test('groups are a group apart in every container of the theme', async ({ page }) => {
  const two = group('<void-switch>On</void-switch>').repeat(2);
  const places: Record<string, string> = {
    form: `<form>${two}</form>`,
    page: `<void-page>${two}</void-page>`,
    'form in a page': `<void-page><form>${two}</form></void-page>`,
    section: `<void-section>${two}</void-section>`,
    'section stack': `<void-section gap="stack">${two}</void-section>`,
    'section group': `<void-section gap="group">${two}</void-section>`,
    stack: `<void-stack>${two}</void-stack>`,
    'stack tight': `<void-stack gap="tight">${two}</void-stack>`,
    'stack stack': `<void-stack gap="stack">${two}</void-stack>`,
    'stack group': `<void-stack gap="group">${two}</void-stack>`,
    fieldset: group(two),
    card: `<void-card><void-card-body>${two}</void-card-body></void-card>`,
  };
  await show(page, Object.entries(places).map(([name, html]) => `<div data-place="${name}">${html}</div>`).join(''));
  const gaps = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>('[data-place]')].map((p) => {
    const second = p.querySelector('void-fieldset + void-fieldset')!;
    return [p.dataset.place, Math.round(second.getBoundingClientRect().top - second.previousElementSibling!.getBoundingClientRect().bottom)];
  })));
  expect(gaps).toEqual(Object.fromEntries(Object.keys(places).map((k) => [k, 40])));
});

test('a long legend and a wide control do not make a phone scroll sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await show(page, group('<void-field label="Name"><void-input></void-input></void-field><div style="overflow:auto"><div style="width:900px">wide</div></div>', 'variant="bordered"', `Antenna ${'x'.repeat(90)}`));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

// A skin may hide a container's edge (Loft does): the frame must not go with it.
const SKINS = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist/skins');
for (const skin of ['', 'loft', 'slab']) {
  test(`the bordered frame is a visible line under ${skin || 'no skin'}`, async ({ page }) => {
    await show(page, group('<void-switch>On</void-switch>', 'variant="bordered"'));
    if (skin) {
      const before = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--void-container-shadow'));
      await page.addStyleTag({ content: readFileSync(join(SKINS, `${skin}.css`), 'utf8') });
      await page.evaluate((s) => { document.documentElement.dataset.voidSkin = s; }, skin);
      const after = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--void-container-shadow'));
      expect(after, 'the skin applies').not.toBe(before);
    }
    const line = await page.locator('void-fieldset').evaluate((f) => {
      const s = getComputedStyle(f);
      // Painted, so that every colour syntax reads as the same four bytes.
      const c = document.createElement('canvas').getContext('2d')!;
      c.fillStyle = s.borderTopColor;
      c.fillRect(0, 0, 1, 1);
      return { width: parseFloat(s.borderTopWidth), style: s.borderTopStyle, alpha: c.getImageData(0, 0, 1, 1).data[3] };
    });
    expect(line.width).toBeGreaterThanOrEqual(1);
    expect(line.style).toBe('solid');
    expect(line.alpha, 'the line has a colour').toBeGreaterThan(10);
  });
}

test('forced colours keep the legend and the frame', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit has no forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  await show(page, `${group('<void-switch>On</void-switch>', 'variant="bordered"')}<p id="ref" style="color: CanvasText">x</p>`);
  const got = await page.evaluate(() => ({
    text: getComputedStyle(document.getElementById('ref')!).color,
    legend: getComputedStyle(document.querySelector('legend')!).color,
    frame: getComputedStyle(document.querySelector('void-fieldset')!).borderTopColor,
    width: getComputedStyle(document.querySelector('void-fieldset')!).borderTopWidth,
  }));
  expect(got.legend).toBe(got.text);
  expect(got.frame).toBe(got.text);
  expect(got.width).toBe('1px');
});
