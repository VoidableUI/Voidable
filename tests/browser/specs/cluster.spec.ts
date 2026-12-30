// SPDX-License-Identifier: MIT
//
// void-cluster: a row of badges, tags and states that wraps where it stands (a page, a card, a head, a table
// cell) and never makes its container or the page wider, down to 390 px.
import { test, expect, load, settle, type Page } from '../helpers/test';

const TAGS = ['S band', 'X band', 'Ka band', 'Uplink', 'Downlink', 'Ranging', 'Polar orbit', 'Redundant power'].map((t) => `<void-tag>${t}</void-tag>`).join('');
const BADGES = ['Online', 'Preview', 'Night shift', 'Degraded', 'Maintenance'].map((t) => `<void-badge variant="outline">${t}</void-badge>`).join('');
const LONG = 'Scheduled maintenance of the primary antenna controller until further notice';

const CASES: Record<string, string> = {
  'table cell': `<void-table aria-label="Stations"><table><thead><tr><th>Station</th><th>Bands</th><th>Passes</th></tr></thead>
    <tbody><tr><td>Svalbard 1</td><td data-box><void-cluster>${TAGS}</void-cluster></td><td>212</td></tr></tbody></table></void-table>`,
  'last table cell': `<void-table aria-label="Stations"><table><thead><tr><th>Station</th><th>Bands</th></tr></thead>
    <tbody><tr><td>Svalbard 1</td><td data-box><void-cluster>${TAGS}</void-cluster></td></tr></tbody></table></void-table>`,
  'stacked table cell': `<void-table stack aria-label="Stations"><table><thead><tr><th data-stack="title">Station</th><th>Bands</th></tr></thead>
    <tbody><tr><td>Svalbard 1</td><td data-box><void-cluster>${TAGS}</void-cluster></td></tr></tbody></table></void-table>`,
  'card body': `<void-card><void-card-body data-box><void-cluster>${TAGS}</void-cluster></void-card-body></void-card>`,
  'card header': `<void-card><void-card-header data-box><void-card-title>Svalbard 1</void-card-title><void-cluster>${BADGES}</void-cluster></void-card-header></void-card>`,
  'page head': `<void-page-head data-box><h1>Svalbard 1</h1><void-cluster>${BADGES}</void-cluster></void-page-head>`,
  'section head': `<void-section><void-section-head data-box><h2>Svalbard 1</h2><void-cluster>${BADGES}</void-cluster></void-section-head></void-section>`,
  row: `<void-rows><void-row data-box><void-row-text>Svalbard 1</void-row-text><void-cluster>${BADGES}</void-cluster></void-row></void-rows>`,
};

async function mount(page: Page, html: string, { width = 390, skin = '', dir = 'ltr' } = {}): Promise<void> {
  await page.setViewportSize({ width, height: 844 });
  await load(page, '/blank');
  await page.evaluate(([html, skin, dir]) => {
    if (skin) document.documentElement.setAttribute('data-void-skin', skin);
    document.documentElement.setAttribute('dir', dir);
    document.body.innerHTML = `<main style="padding: 16px">${html}</main>`;
  }, [html, skin, dir]);
  await settle(page);
}

/** The lines the children stand on, and how far any of them leaves its box or the page. */
function measure(page: Page): Promise<{ lines: number; past: number; page: number }> {
  return page.evaluate(() => {
    const cluster = document.querySelector('void-cluster')!;
    const box = (cluster.closest('[data-box]') ?? cluster).getBoundingClientRect();
    const range = document.createRange();
    const middles = new Set<number>();
    let past = -Infinity;
    for (const child of cluster.children) {
      const r = child.getBoundingClientRect();
      middles.add(Math.round((r.top + r.bottom) / 2));
      range.selectNodeContents(child);
      for (const q of [r, ...range.getClientRects()]) past = Math.max(past, q.right - box.right, box.left - q.left, q.bottom - box.bottom);
    }
    return { lines: middles.size, past, page: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
}

for (const skin of ['', 'loft']) {
  for (const dir of ['ltr', 'rtl']) {
    for (const [name, html] of Object.entries(CASES)) {
      test(`wraps without overflow at 390 px: ${name} (${skin || 'void'}, ${dir})`, async ({ page }) => {
        await mount(page, html, { skin, dir });
        const m = await measure(page);
        expect(m.lines).toBeGreaterThan(1);
        expect(m.past).toBeLessThanOrEqual(0.5);
        expect(m.page).toBeLessThanOrEqual(0);
      });
    }
  }
}

for (const tag of ['void-badge', 'void-tag', 'void-state']) {
  for (const place of ['table cell', 'card body']) {
    test(`a ${tag} longer than the line wraps inside itself: ${place}`, async ({ page }) => {
      await mount(page, CASES[place].replace(TAGS, `<${tag}>${LONG}</${tag}><void-badge>3</void-badge>`));
      const m = await measure(page);
      expect(m.past).toBeLessThanOrEqual(0.5);
      expect(m.page).toBeLessThanOrEqual(0);
    });
  }
}

test('a badge and a tag keep the size they have outside a cluster', async ({ page }) => {
  const parts = ['sm', 'md', 'lg'].map((s) => `<void-badge size="${s}">3</void-badge><void-tag size="${s}">Ka band</void-tag>`).join('');
  await mount(page, `<div id="out">${parts}</div><void-cluster id="in">${parts}</void-cluster>`, { width: 1100 });
  const sizes = (id: string) => page.evaluate((id) => [...document.getElementById(id)!.children].map((e) => {
    const r = e.getBoundingClientRect();
    return [Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10];
  }), id);
  expect(await sizes('in')).toEqual(await sizes('out'));
});

test('a section head keeps its heading readable beside a long cluster', async ({ page }) => {
  await mount(page, CASES['section head'], { width: 640 });
  const m = await page.evaluate(() => {
    const head = document.querySelector('void-section-head')!.getBoundingClientRect();
    return { heading: document.querySelector('h2')!.getBoundingClientRect().width / head.width };
  });
  expect(m.heading).toBeGreaterThan(0.45);
});

test('gap, justify and valign', async ({ page }) => {
  await mount(page, '<void-cluster><void-badge size="lg">One</void-badge><void-badge size="sm">Two</void-badge></void-cluster>', { width: 1100 });
  const style = (name: string, value: string | null) => page.evaluate(([name, value]) => {
    const el = document.querySelector('void-cluster')!;
    for (const a of ['gap', 'justify', 'valign']) el.removeAttribute(a);
    if (value) el.setAttribute(name!, value);
    const [a, b] = [...el.children].map((c) => c.getBoundingClientRect());
    const box = el.getBoundingClientRect();
    // + 0: Math.round gives -0 for a hair below zero, which toBe(0) refuses.
    const round = (n: number) => Math.round(n) + 0;
    return { gap: round(b.left - a.right), start: round(a.left - box.left), end: round(box.right - b.right), top: round(b.top - a.top), bottom: round(a.bottom - b.bottom), align: getComputedStyle(el).alignItems };
  }, [name, value]);

  const plain = await style('gap', null);
  expect(plain).toMatchObject({ gap: 8, start: 0, align: 'center' });
  expect(Math.abs(plain.top - plain.bottom)).toBeLessThanOrEqual(1);
  expect((await style('gap', 'tight')).gap).toBe(8);
  expect((await style('gap', 'inside')).gap).toBe(16);
  expect((await style('gap', 'stack')).gap).toBe(24);
  const centre = await style('justify', 'center');
  expect(Math.abs(centre.start - centre.end)).toBeLessThanOrEqual(1);
  expect((await style('justify', 'end')).end).toBe(0);
  expect(await style('justify', 'between')).toMatchObject({ start: 0, end: 0 });
  expect((await style('valign', 'start')).top).toBe(0);
  expect((await style('valign', 'end')).bottom).toBe(0);
  expect((await style('valign', 'baseline')).align).toBe('baseline');
});
