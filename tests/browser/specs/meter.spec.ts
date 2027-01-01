// SPDX-License-Identifier: MIT
//
// void-meter: where its parts are drawn, in both directions and at every size, in forced colours, after a change, with
// the pointer and the keys, and what axe and the accessibility tree say of it.
import { test, expect, load, settle, type Page } from '../helpers/test';
import { addAxe } from '../helpers/axe';

type Part = [name: string, value: unknown];
const BUDGET: Part[] = [['Spent', 1640], ['This desk', 640]];

async function mount(page: Page, parts: Part[] | string, attrs: Record<string, string> = {}, dir = 'ltr', width = 400) {
  const data = typeof parts === 'string' ? parts : JSON.stringify({ segments: parts.map(([name, value]) => ({ name, value })) });
  await page.evaluate(([data, attrs, dir, width]) => {
    const box = document.getElementById('root')!;
    box.dir = dir;
    box.style.cssText = `width: ${width}px; padding: 24px`;
    const el = document.createElement('void-meter');
    for (const [k, v] of Object.entries({ id: 'm', 'aria-label': 'Budget', ...attrs, data })) el.setAttribute(k, v);
    box.replaceChildren(el);
  }, [data, attrs, dir, width] as const);
  await settle(page);
}

/** The bar's width and height, and the start and width of each part from the start of the bar. */
const drawn = (page: Page) => page.locator('#m').evaluate((el) => {
  const bar = el.querySelector('.void-meter-bar')!.getBoundingClientRect();
  const rtl = getComputedStyle(el).direction === 'rtl';
  return {
    width: bar.width,
    height: bar.height,
    parts: [...el.querySelectorAll('.void-meter-part')].map((p) => {
      const r = p.getBoundingClientRect();
      return { start: rtl ? bar.right - r.right : r.left - bar.left, width: r.width };
    }),
  };
});

test.beforeEach(async ({ page }) => {
  await load(page, '/blank');
  await page.evaluate(() => document.documentElement.setAttribute('data-anim-speed', 'off'));
});

for (const dir of ['ltr', 'rtl']) {
  test(`parts stand in order from the start, 2px apart (${dir})`, async ({ page }) => {
    await mount(page, BUDGET, { max: '3000', unit: '$' }, dir);
    const { width, parts } = await drawn(page);
    expect(parts).toHaveLength(2);
    expect(parts[0]!.start).toBeCloseTo(0, 0);
    expect(Math.abs(parts[0]!.width - width * (1640 / 3000))).toBeLessThan(4);
    expect(Math.abs(parts[1]!.width - width * (640 / 3000))).toBeLessThan(4);
    expect(parts[1]!.start - parts[0]!.width).toBeCloseTo(2, 0);
  });
}

test('one part and six', async ({ page }) => {
  await mount(page, [['Spent', 50]], { max: '100' });
  let d = await drawn(page);
  expect(d.parts).toHaveLength(1);
  expect(Math.abs(d.parts[0]!.width - d.width / 2)).toBeLessThan(3);
  await mount(page, [['A', 1], ['B', 1], ['C', 1], ['D', 1], ['E', 1], ['F', 1]]);
  d = await drawn(page);
  expect(d.parts).toHaveLength(6);
  const last = d.parts[5]!;
  expect(last.start + last.width).toBeCloseTo(d.width, 0);
  const colours = await page.locator('#m .void-meter-part').evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
  expect(new Set(colours).size).toBe(6);
});

test('too much fills the bar, and the last part keeps its share', async ({ page }) => {
  await mount(page, [['Spent', 2600], ['This desk', 640]], { max: '3000', unit: '$' });
  const { width, parts } = await drawn(page);
  expect(Math.abs(parts[1]!.width - width * (640 / 3240))).toBeLessThan(3);
  expect(parts[1]!.start + parts[1]!.width).toBeCloseTo(width, 0);
  await expect(page.locator('#m')).toHaveAttribute('aria-valuetext', 'Spent $2,600, This desk $640, $240 more than $3,000');
});

test('a tiny part is 2px wide and a part of 0 is only in the legend', async ({ page }) => {
  await mount(page, [['Big', 99_000], ['Tiny', 1], ['None', 0]], { max: '100000' });
  const { parts } = await drawn(page);
  expect(parts).toHaveLength(2);
  expect(parts[1]!.width).toBeGreaterThanOrEqual(1.99);
  await expect(page.locator('#m .void-meter-item')).toHaveCount(3);
});

test('broken data is an empty bar', async ({ page }) => {
  await mount(page, '{"segments":[{"name"', { max: '3000' });
  const { width, height, parts } = await drawn(page);
  expect(parts).toHaveLength(0);
  expect(width).toBeGreaterThan(300);
  expect(height).toBe(8);
});

test('is as high as a progress bar of its size', async ({ page }) => {
  for (const size of ['sm', 'md', 'lg']) {
    await mount(page, BUDGET, { size });
    const progress = await page.evaluate(async (s) => {
      const p = document.createElement('void-progress');
      p.setAttribute('size', s);
      p.setAttribute('aria-label', 'P');
      document.getElementById('root')!.append(p);
      await (window as any).__settle(p);
      return p.querySelector('.void-progress-track')!.getBoundingClientRect().height;
    }, size);
    expect((await drawn(page)).height, size).toBe(progress);
  }
});

test('follows a change of the data', async ({ page }) => {
  await mount(page, BUDGET, { max: '3000' });
  await page.locator('#m').evaluate((el) => { (el as any).data = { segments: [{ name: 'Spent', value: 3000 }] }; });
  await settle(page);
  await expect.poll(async () => { const d = await drawn(page); return Math.round(d.parts[0]!.width - d.width); }).toBe(0);
  await expect(page.locator('#m')).toHaveAttribute('aria-valuenow', '3000');
});

test('the legend wraps on a narrow screen and nothing sticks out', async ({ page }) => {
  await mount(page, [['Photos and videos', 310], ['Backups of the laptop', 240], ['Mail', 60], ['Averyveryveryveryveryveryveryverylongnamewithoutaspace', 9]], { max: '1000', unit: 'GB' }, 'ltr', 240);
  const { lines, out } = await page.locator('#m').evaluate((el) => {
    const items = [...el.querySelectorAll('.void-meter-item')].map((i) => i.getBoundingClientRect());
    return { lines: new Set(items.map((r) => Math.round(r.top))).size, out: Math.max(...items.map((r) => r.right)) - el.getBoundingClientRect().right };
  });
  expect(lines).toBeGreaterThan(1);
  expect(out).toBeLessThanOrEqual(0.5);
});

test('the pointer marks a part in the legend', async ({ page }) => {
  await mount(page, BUDGET, { max: '3000' });
  await page.locator('#m .void-meter-part').nth(1).hover();
  await expect(page.locator('#m .void-meter-item[data-active] span')).toHaveText('This desk');
  await expect(page.locator('#m .void-meter-part').nth(0)).toHaveAttribute('data-dim', '');
  await page.mouse.move(0, 0);
  await expect(page.locator('#m [data-active]')).toHaveCount(0);
});

for (const dir of ['ltr', 'rtl']) {
  test(`without a legend the keys name a part, inside the bar's width (${dir})`, async ({ page }) => {
    await mount(page, [['The first part of the whole', 5], ['Middle', 50], ['The last part of the whole', 5]], { 'hide-legend': '', unit: 'GB' }, dir);
    await page.evaluate(() => document.getElementById('m')!.focus());
    const label = page.locator('#m .void-meter-label');
    const inside = () => label.evaluate((l) => {
      const a = l.getBoundingClientRect();
      const b = l.closest('void-meter')!.getBoundingClientRect();
      return a.left >= b.left - 0.5 && a.right <= b.right + 0.5;
    });
    await page.keyboard.press('Home');
    await expect(label).toContainText('The first part');
    expect(await inside()).toBe(true);
    await page.keyboard.press(dir === 'ltr' ? 'ArrowRight' : 'ArrowLeft');
    await expect(label).toContainText('Middle');
    await page.keyboard.press('End');
    await expect(label).toContainText('The last part');
    expect(await inside()).toBe(true);
    await page.keyboard.press('Escape');
    await expect(label).toHaveCount(0);
  });
}

test('the parts can be told apart in forced colours', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only in Playwright');
  await page.emulateMedia({ forcedColors: 'active' });
  await mount(page, [['A', 1], ['B', 1], ['C', 1], ['D', 1], ['E', 1], ['F', 1]], { max: '8' });
  const looks = (selector: string) => page.locator(selector).evaluateAll((els) => els.map((e) => {
    const s = getComputedStyle(e);
    return [s.backgroundColor, s.backgroundImage, s.boxShadow].join(' ');
  }));
  const parts = await looks('#m .void-meter-part');
  expect(new Set(parts).size).toBe(6);
  expect(await looks('#m .void-meter-item i')).toEqual(parts);
});

test('is one meter in the accessibility tree, without an axe violation', async ({ page }) => {
  await mount(page, BUDGET, { max: '3000', unit: '$' });
  await expect(page.getByRole('meter', { name: 'Budget' })).toHaveAttribute('aria-valuetext', 'Spent $1,640, This desk $640, $720 of $3,000 left');
  // The page's landmark, and nothing inside the meter: no legend read a second time.
  expect((await page.locator('#root').ariaSnapshot()).trim()).toBe('- main:\n  - meter "Budget"');
  await addAxe(page);
  const violations = await page.evaluate(async () => (await (window as any).axe.run('#root')).violations.map((v: any) => v.id));
  expect(violations).toEqual([]);
});
