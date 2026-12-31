// SPDX-License-Identifier: MIT
//
// The four charts drawn by the gem's chart helpers (packages/hotwire/demo, /charts_lab): the server's data is
// the JSON `data` attribute of each element, present in the first response, a Turbo page-refresh morph with
// unchanged data leaves the charts alone, and changed data redraws them.
import { test, expect, type Page } from '../shared';

async function settle(page: Page) {
  await page.evaluate(async () => {
    const els = [...document.querySelectorAll('*')].filter((e) => e.tagName.startsWith('VOID-')) as any[];
    await Promise.all(els.map((e) => e.updateComplete));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

test.beforeEach(async ({ page }) => {
  await page.goto('/charts_lab');
  await page.waitForFunction(() => !!customElements.get('void-bar-chart') && !!(window as any).Turbo);
  await settle(page);
  await expect.poll(() => page.locator('#bars svg').getAttribute('data-phase')).toBe('idle');
});

const data = (page: Page, id: string) => page.evaluate((id) => JSON.parse(JSON.stringify((document.getElementById(id) as any).data)), id);

test('the first response already carries the data, as one JSON attribute and not data-* attributes', async ({ page }) => {
  const html = await (await page.request.get('/charts_lab')).text();
  expect(html).toMatch(/<void-bar-chart[^>]* data="\{&quot;labels&quot;:\[&quot;Q1&quot;/);
  expect(html).toMatch(/<void-gauge[^>]* zones="\[\{&quot;from&quot;:0/);
  expect(html).not.toContain('data-series');
  expect(html).not.toContain('data-labels');
});

test('every chart draws the server data', async ({ page }) => {
  await expect(page.locator('#bars .void-bar-chart-bar')).toHaveCount(3);
  await expect(page.locator('#line .void-line-chart-line')).toHaveCount(1);
  await expect(page.locator('#donut .void-donut-chart-segment')).toHaveCount(3);
  await expect(page.locator('#gauge-segments .void-gauge-segment')).toHaveCount(2);
  await expect(page.locator('#gauge .void-gauge-center-value')).toContainText('20');
  expect(await data(page, 'bars')).toEqual({ labels: ['Q1', 'Q2', 'Q3'], series: [{ name: 'Revenue', values: [4, 8, 6] }] });
});

test('each chart has a data table in the accessibility tree, and the texts of the drawing are hidden from it', async ({ page }) => {
  // The drawing is one control that reads the bars; its texts are not read as well.
  await expect(page.locator('#bars').getByRole('slider', { name: 'Revenue by quarter' })).toHaveCount(1);
  await expect(page.locator('#bars svg text:not([aria-hidden="true"] *, [aria-hidden="true"])')).toHaveCount(0);
  const table = page.getByRole('table', { name: 'Revenue by quarter' });
  await expect(table.getByRole('row')).toHaveCount(4);
  await expect(table.getByRole('cell', { name: '8' })).toBeAttached();
  // Out of sight unless show-table asks for it.
  expect(await page.locator('#bars .void-bar-chart-table-box').evaluate((t) => getComputedStyle(t).clipPath)).toBe('inset(50%)');
  await expect(page.locator('#gauge-segments table')).toBeVisible();
});

test('a refresh morph with unchanged data leaves the charts alone: same data, no new animation', async ({ page }) => {
  await page.evaluate(() => {
    for (const id of ['bars', 'line', 'donut', 'gauge-segments']) {
      const el = document.getElementById(id) as any;
      el.__data = el.data;
      el.__phases = [];
      new MutationObserver(() => el.__phases.push(el.querySelector('svg')?.getAttribute('data-phase'))).observe(el, { attributes: true, subtree: true, attributeFilter: ['data-phase'] });
    }
  });
  await page.click('#lab-bump');
  await expect(page.locator('#lab-version')).toHaveText('Server version 2');
  await settle(page);
  const result = await page.evaluate(() =>
    ['bars', 'line', 'donut', 'gauge-segments'].map((id) => {
      const el = document.getElementById(id) as any;
      return { id, same: el.data === el.__data, phases: el.__phases };
    }),
  );
  for (const r of result) {
    expect(r.same, `${r.id} kept its data object`).toBe(true);
    expect(r.phases, `${r.id} did not animate again`).toEqual([]);
  }
});

test('changed server data redraws the charts', async ({ page }) => {
  await page.click('#lab-grow');
  await expect.poll(() => data(page, 'bars')).toEqual({ labels: ['Q1', 'Q2', 'Q3'], series: [{ name: 'Revenue', values: [8, 16, 12] }] });
  await expect.poll(() => data(page, 'donut')).toMatchObject({ segments: [{ value: 80 }, { value: 50 }, { value: 30 }] });
  await settle(page);
  await expect(page.locator('#gauge .void-gauge-center-value')).toContainText('40');
  await expect(page.getByRole('table', { name: 'Revenue by quarter' }).getByRole('cell', { name: '16' })).toBeAttached();
});
