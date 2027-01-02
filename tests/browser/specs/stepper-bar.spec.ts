// SPDX-License-Identifier: MIT
//
// The flat bars of a stepper (variant="bar"): equal bars, names that wrap and are never cut, and the current name with
// its place where a name does not fit in two lines. The stepper's own width decides, so the cases are boxes on one page.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';
import { addAxe } from '../helpers/axe';

const NAMES = ['Received', 'Checked', 'Approved', 'Scheduled', 'Printing', 'Cooling', 'Inspected', 'Packed', 'Delivered'];
const SLAB = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist/skins/slab.css');
const WIDTHS = [240, 390, 1200];

const stepper = (names: string[], value: number, attrs = '') =>
  `<void-stepper variant="bar" aria-label="Order" value="${value}" steps='${JSON.stringify(names)}' ${attrs}></void-stepper>`;

async function mount(page: Page, html: string) {
  await page.evaluate((html) => { document.getElementById('root')!.innerHTML = html; }, html);
  await settle(page);
}

/** What is drawn: the bars' boxes and fills, and the names a person sees. */
const drawn = (page: Page, selector = 'void-stepper') =>
  page.locator(selector).evaluate((el) => {
    const box = (e: Element) => e.getBoundingClientRect();
    const shown = (e: Element) => getComputedStyle(e).clipPath === 'none';
    const labels = [...el.querySelectorAll<HTMLElement>('.void-stepper-label')];
    const bars = [...el.querySelectorAll('.void-stepper-bar')];
    return {
      host: { left: box(el).left, right: box(el).right, width: box(el).width },
      bars: bars.map((b) => ({ left: box(b).left, right: box(b).right, top: box(b).top, width: box(b).width, height: box(b).height, fill: getComputedStyle(b).backgroundColor })),
      names: labels.filter(shown).map((l) => l.textContent),
      cut: labels.filter(shown).filter((l) => l.scrollWidth > l.clientWidth || l.scrollHeight > l.clientHeight + 1).map((l) => l.textContent),
      weights: labels.map((l) => getComputedStyle(l).fontWeight),
      colors: labels.map((l) => getComputedStyle(l).color),
      summary: [...el.querySelectorAll('.void-stepper-summary > span')].map((s) => s.textContent),
      overflow: el.scrollWidth - el.clientWidth,
    };
  });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await load(page, '/blank');
});

for (const count of [1, 4, 9]) {
  for (const width of WIDTHS) {
    test(`${count} steps in ${width}px: first, last and all finished`, async ({ page }) => {
      const names = NAMES.slice(0, count);
      for (const value of [0, count - 1, count]) {
        await mount(page, `<div style="width: ${width}px">${stepper(names, value)}</div>`);
        const d = await drawn(page);
        expect(d.bars).toHaveLength(count);
        expect(d.host.width).toBe(width);
        for (const bar of d.bars) {
          expect(bar.width).toBeCloseTo(d.bars[0]!.width, 0);
          expect(bar.top).toBe(d.bars[0]!.top);
          expect(bar.height).toBeGreaterThan(2);
        }
        expect(d.bars[0]!.left).toBeCloseTo(d.host.left, 0);
        expect(d.bars.at(-1)!.right).toBeCloseTo(d.host.right, 0);
        // Finished and current are one fill, those to come another.
        const fills = d.bars.map((b) => b.fill);
        expect(new Set(fills.slice(0, value + 1)).size).toBe(1);
        if (value < count - 1) expect(fills[value + 1]).not.toBe(fills[value]);
        // Either every name is there in full, or the current one with its place.
        expect(d.cut).toEqual([]);
        expect(d.overflow).toBe(0);
        if (d.names.length) {
          expect(d.names).toEqual(names);
          expect(d.summary).toEqual([]);
        } else {
          const at = Math.min(value, count - 1);
          expect(d.summary).toEqual([names[at], `${at + 1} of ${count}`]);
        }
        if (width === 1200 || count === 1) expect(d.names).toEqual(names);
        if (count === 9 && width < 1200) expect(d.names).toEqual([]);
      }
    });
  }
}

test('the current name is stronger by weight and colour', async ({ page }) => {
  await mount(page, stepper(NAMES.slice(0, 4), 1));
  const { weights, colors } = await drawn(page);
  expect(Number(weights[1])).toBeGreaterThan(Number(weights[0]));
  expect(weights[0]).toBe(weights[2]);
  expect(colors[1]).not.toBe(colors[0]);
  expect(colors[0]).toBe(colors[2]);
});

for (const scheme of ['dark', 'light']) {
  test(`the bars to come can be seen, and the others stand out from them: ${scheme}`, async ({ page }) => {
    await page.evaluate((s) => document.documentElement.setAttribute('data-theme', s), scheme);
    await mount(page, stepper(NAMES.slice(0, 4), 0));
    const [page_, filled, open] = await page.evaluate(() => {
      const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
      const base = getComputedStyle(document.body).backgroundColor;
      const luminance = (color: string) => {
        for (const fill of [base, color]) { context.fillStyle = fill; context.fillRect(0, 0, 1, 1); }
        const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const bars = [...document.querySelectorAll('.void-stepper-bar')].map((b) => getComputedStyle(b).backgroundColor);
      return [luminance(base), luminance(bars[0]!), luminance(bars[1]!)] as const;
    });
    const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    expect(contrast(open, page_)).toBeGreaterThan(1.5);
    expect(contrast(filled, open)).toBeGreaterThan(3);
  });
}

test('its own width decides, and it follows a change both ways', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await mount(page, `<div id="box" style="width: 900px">${stepper(NAMES, 4)}</div>`);
  // An observer around it must not be left with an undelivered report.
  await page.evaluate(() => new ResizeObserver(() => {}).observe(document.getElementById('box')!));
  for (const [width, names] of [[900, 9], [300, 0], [900, 9], [300, 0]] as const) {
    await page.evaluate((w) => { document.getElementById('box')!.style.width = `${w}px`; }, width);
    await expect.poll(async () => (await drawn(page)).names.length).toBe(names);
  }
  // A step further, and fewer steps, while it is narrow.
  await page.evaluate(() => { document.querySelector('void-stepper')!.value = 5; });
  await settle(page);
  expect((await drawn(page)).summary).toEqual(['Cooling', '6 of 9']);
  await page.evaluate(() => { document.querySelector('void-stepper')!.steps = ['On', 'Off']; });
  await expect.poll(async () => (await drawn(page)).names).toEqual(['On', 'Off']);
  expect(errors).toEqual([]);
});

test('the bars end round, and square under the Slab skin', async ({ page }) => {
  await mount(page, stepper(NAMES.slice(0, 4), 1));
  const radius = () => page.locator('.void-stepper-bar').first().evaluate((b) => parseFloat(getComputedStyle(b).borderTopLeftRadius));
  expect(await radius()).toBeGreaterThan(1);
  await page.addStyleTag({ content: readFileSync(SLAB, 'utf8') });
  await page.evaluate(() => document.documentElement.setAttribute('data-void-skin', 'slab'));
  expect(await radius()).toBe(0);
});

test('a stepper that was hidden measures itself when it is shown', async ({ page }) => {
  await mount(page, `<div id="box" style="width: 300px; display: none">${stepper(NAMES, 4)}</div>`);
  await page.evaluate(() => { document.getElementById('box')!.style.display = ''; });
  await expect.poll(async () => (await drawn(page)).summary).toEqual(['Printing', '5 of 9']);
});

test('long names and names with commas wrap below their bar', async ({ page }) => {
  const names = ['Packed, labelled and weighed', 'Sent, with tracking', 'Delivered'];
  await mount(page, `<div style="width: 390px">${stepper(names, 1)}</div>`);
  const d = await drawn(page);
  expect(d.names).toEqual(names);
  expect(d.cut).toEqual([]);
  const lines = await page.locator('.void-stepper-label').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  expect(lines[0]).toBeGreaterThan(lines[2]! * 1.5);
});

test('a name takes two lines at most: where one needs a third, the current name shows with its place', async ({ page }) => {
  const names = ['Packed and weighed', 'Sent', 'Delivered'];
  await mount(page, `<div id="box" style="width: 600px">${stepper(names, 1)}</div>`);
  // Narrower and wider again: the same width always gives the same view.
  const lines = () => page.locator('.void-stepper-label').first().evaluate((l) => Math.round(l.getBoundingClientRect().height / parseFloat(getComputedStyle(l).lineHeight)));
  const seen = new Map<number, number>();
  const most = new Set<number>();
  for (const width of [600, 400, 300, 280, 260, 240, 220, 240, 260, 280, 300, 400, 600]) {
    await page.evaluate((w) => { document.getElementById('box')!.style.width = `${w}px`; }, width);
    await settle(page);
    const d = await drawn(page);
    expect(d.cut).toEqual([]);
    if (d.names.length) {
      expect(d.names).toEqual(names);
      most.add(await lines());
    } else {
      expect(d.summary).toEqual(['Sent', '2 of 3']);
    }
    expect(seen.get(width) ?? d.names.length, `${width}px, narrower and wider`).toBe(d.names.length);
    seen.set(width, d.names.length);
  }
  expect([...most].sort()).toEqual([1, 2]);
  // Three lines, although every word is narrower than its bar.
  await mount(page, `<div style="width: 390px">${stepper(['Packed, labelled and weighed by hand', 'Sent', 'Delivered'], 1)}</div>`);
  expect((await drawn(page)).summary).toEqual(['Sent', '2 of 3']);
});

for (const inFrame of [false, true]) {
  test(`the first paint has the right view, and no observer is left with an undelivered report${inFrame ? ', mounted in a frame' : ''}`, async ({ page }) => {
    const seen = await page.evaluate(async ({ html, inFrame }) => {
      const errors: string[] = [];
      // Every engine fires this event; not every one logs it.
      const note = (e: ErrorEvent) => errors.push(e.message);
      window.addEventListener('error', note);
      const box = document.getElementById('root')!;
      box.style.width = '390px';
      // An application's own observer around it is served in the same frame.
      const around = new ResizeObserver(() => {});
      around.observe(box);
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      const painted: (string | null)[][] = [];
      for (let i = 0; i < 10; i++) {
        box.innerHTML = '';
        await frame();
        await frame();
        if (!inFrame) await new Promise((resolve) => setTimeout(resolve));
        box.innerHTML = html;
        await frame();
        // Asked for before the component can ask for a frame of its own, so this sees what the first paint showed.
        if (!inFrame) await frame();
        painted.push([...box.querySelectorAll('.void-stepper-summary-position')].map((p) => p.textContent));
      }
      await frame();
      await frame();
      around.disconnect();
      window.removeEventListener('error', note);
      return { errors, painted };
    }, { html: stepper(['Packed, labelled and weighed by hand', 'Sent', 'Delivered'], 1).repeat(3), inFrame });
    expect(seen.errors).toEqual([]);
    expect(seen.painted).toEqual(Array(10).fill(Array(3).fill('2 of 3')));
  });
}

test('right to left, the first bar is at the right', async ({ page }) => {
  await mount(page, `<div dir="rtl" style="width: 600px">${stepper(NAMES.slice(0, 4), 1)}</div>`);
  const d = await drawn(page);
  expect(d.bars[0]!.right).toBeCloseTo(d.host.right, 0);
  expect(d.bars[0]!.left).toBeGreaterThan(d.bars[3]!.left);
  expect(d.names).toHaveLength(4);
});

test('a screen reader hears every name and what is finished, wide and narrow, and axe finds nothing', async ({ page }) => {
  await mount(page, ['800px', '240px'].map((w) => `<div style="width: ${w}">${stepper(NAMES.slice(0, 6), 2)}</div>`).join('')
    + '<void-stepper id="circles" aria-label="Order" value="2" steps="Received,Checked,Approved"></void-stepper>');
  for (const list of await page.getByRole('list', { name: 'Order' }).all()) {
    const items = list.getByRole('listitem');
    await expect(items.nth(0)).toContainText('Completed');
    await expect(items.nth(1)).toContainText('Completed');
    await expect(items.nth(2)).not.toContainText('Completed');
    await expect(items.nth(2)).toHaveAttribute('aria-current', 'step');
    const tree = await list.ariaSnapshot();
    for (const name of NAMES.slice(0, 3)) expect(tree).toContain(name);
    expect(tree).toMatch(/Received Completed/);
    expect(tree).not.toContain(' of ');
  }
  await addAxe(page);
  const violations = await page.evaluate(async () => {
    const { violations } = await (window as any).axe.run('#root');
    return violations.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.target).join(', ')}`);
  });
  expect(violations).toEqual([]);
});

test.describe('forced colours', () => {
  test.use({ forcedColors: 'active' });
  test.skip(({ browserName }) => browserName === 'webkit', 'emulated forced colours repaint nothing in WebKit');

  test('bars to come are frames, the others are full', async ({ page }) => {
    await mount(page, stepper(NAMES.slice(0, 4), 1));
    const [done, now, next] = (await drawn(page)).bars.map((b) => b.fill);
    expect(done).toBe(now);
    expect(next).not.toBe(now);
    const border = await page.locator('.void-stepper-bar').nth(2).evaluate((b) => getComputedStyle(b).borderTopWidth);
    expect(border).toBe('1px');
  });
});
