// SPDX-License-Identifier: MIT
//
// The labels of a checkbox, a radio and a switch on one line of text share its
// baseline, at every size and in every state. The controls used to take their
// baseline from the box they draw, so each sat at a height of its own, and a
// radio or a checkbox moved when it was checked.
import { test, expect, load, type Page } from '../helpers/test';

const SIZES = ['sm', 'md', 'lg'] as const;
const STATES = {
  checkbox: ['', 'checked', 'indeterminate', 'disabled', 'aria-invalid="true"', 'checked aria-invalid="true"'],
  radio: ['', 'checked', 'disabled', 'aria-invalid="true"', 'checked aria-invalid="true"'],
  switch: ['', 'checked', 'disabled', 'aria-invalid="true"', 'checked aria-invalid="true"'],
} as const;
/** An empty inline-block of no size: its bottom edge is the baseline it stands on. */
const PROBE = '<i data-probe style="display:inline-block;width:0;height:0"></i>';

const controls = (size: string, label: string) =>
  Object.entries(STATES).flatMap(([tag, states]) => states.map((s) => `<void-${tag} size="${size}" ${s}>${label}</void-${tag}>`)).join(' ');

async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate(async (h) => {
    document.getElementById('root')!.innerHTML = h;
    await document.fonts.ready;
    await (window as any).__settle(document.body);
  }, html);
}

/** How far the baseline of each label is below the baseline of the line. */
const offsets = (page: Page) =>
  page.evaluate(() => {
    const line = document.querySelector('#line > [data-probe]')!.getBoundingClientRect().bottom;
    return [...document.querySelectorAll('#line > :not([data-probe])')].map((el) => ({
      control: (el.cloneNode(false) as Element).outerHTML,
      offset: el.querySelector('[data-probe]')!.getBoundingClientRect().bottom - line,
    }));
  });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 2400, height: 600 });
  await load(page, '/blank');
});

for (const size of SIZES) {
  test(`size ${size}: every label stands on the baseline of the line`, async ({ page }) => {
    await mount(page, `<div id="line" style="white-space:nowrap">${PROBE}${controls(size, `<span>Label${PROBE}</span>`)}</div>`);
    const all = await offsets(page);
    expect(all).toHaveLength(16);
    for (const { control, offset } of all) expect(Math.abs(offset), control).toBeLessThanOrEqual(0.5);
  });

  test(`size ${size}: labels of plain text are level`, async ({ page }) => {
    await mount(page, `<div id="line" style="white-space:nowrap">${controls(size, 'Label')}</div>`);
    const tops = await page.evaluate(() =>
      [...document.querySelectorAll('#line > *')].map((el) => {
        const text = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() === 'Label')!;
        const range = document.createRange();
        range.selectNodeContents(text);
        return range.getBoundingClientRect().top;
      }));
    expect(tops).toHaveLength(16);
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(0.5);
  });
}

test('the three sizes share the baseline of one line', async ({ page }) => {
  await mount(page, `<div id="line" style="white-space:nowrap">${PROBE}${SIZES.map((s) => controls(s, `<span>Label${PROBE}</span>`)).join(' ')}</div>`);
  for (const { control, offset } of await offsets(page)) expect(Math.abs(offset), control).toBeLessThanOrEqual(0.5);
});

test('a line height smaller than the box keeps the labels level', async ({ page }) => {
  await mount(page, `<div id="line" style="white-space:nowrap;line-height:1">${PROBE}${controls('md', `<span>Label${PROBE}</span>`)}</div>`);
  for (const { control, offset } of await offsets(page)) expect(Math.abs(offset), control).toBeLessThanOrEqual(0.5);
});

test('checking a control does not move it', async ({ page }) => {
  await mount(page, `<p>Text ${Object.keys(STATES).map((t) => `<void-${t}>Label</void-${t}>`).join(' ')}</p>`);
  const tops = () => page.evaluate(() => [...document.querySelectorAll('#root p > *')].map((el) => el.getBoundingClientRect().top));
  const before = await tops();
  for (const tag of Object.keys(STATES)) await page.locator(`void-${tag}`).click();
  await expect(page.locator('#root [checked]')).toHaveCount(3);
  await page.evaluate(() => (window as any).__settle(document.body));
  expect(await tops()).toEqual(before);
});

test('the line of text in the box is not part of the name', async ({ page }) => {
  await mount(page, Object.keys(STATES).map((t) => `<void-${t}>Label</void-${t}>`).join(' '));
  for (const tag of Object.keys(STATES)) {
    const content = await page.locator(`void-${tag} > span`).first().evaluate((el) => getComputedStyle(el, '::before').content);
    // Empty alternative text, so that nothing reads it.
    expect(content, tag).toMatch(/\/ ""$/);
  }
});
