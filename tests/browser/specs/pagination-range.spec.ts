// SPDX-License-Identifier: MIT
//
// The range caption of <void-pagination> (total-items, page-size): the text, the number of pages it derives,
// the element's number format, where it sits in the row, and that it follows page changes.
import { test, expect, load, type Page } from '../helpers/test';

async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate(async (h) => {
    document.getElementById('case')?.remove();
    const d = document.createElement('div');
    d.id = 'case';
    d.innerHTML = h;
    document.body.append(d);
    await (window as any).__settle(d);
  }, html);
}

const caption = (page: Page) => page.locator('#pg .void-pagination-range');

test.beforeEach(async ({ page }) => {
  await load(page, '/blank');
});

test.describe('pagination range caption', () => {
  test('writes the range, derives the pages and follows a click', async ({ page }) => {
    await mount(page, '<void-pagination id="pg" total-items="340" page-size="25" value="2"></void-pagination>');
    await expect(caption(page)).toHaveText('26–50 of 340');
    const nav = page.getByRole('navigation', { name: 'Pagination' });
    await expect(nav).toContainText('26–50 of 340');
    await expect(nav.getByRole('button', { name: '14', exact: true })).toBeVisible();
    await nav.getByRole('button', { name: 'Next page' }).click();
    await expect(caption(page)).toHaveText('51–75 of 340');
    await nav.getByRole('button', { name: '14', exact: true }).click();
    await expect(caption(page)).toHaveText('326–340 of 340');
    await expect(nav.getByRole('button', { name: 'Next page' })).toBeDisabled();
  });

  test('no items, a page of one item, and no caption without both attributes', async ({ page }) => {
    await mount(page, '<void-pagination id="pg" total-items="0" page-size="25"></void-pagination>');
    await expect(caption(page)).toHaveText('0 of 0');
    await mount(page, '<void-pagination id="pg" total-items="26" page-size="25" value="2"></void-pagination>');
    await expect(caption(page)).toHaveText('26 of 26');
    await mount(page, '<void-pagination id="pg" total="5" value="2"></void-pagination>');
    await expect(caption(page)).toHaveCount(0);
  });

  test('link mode keeps the caption', async ({ page }) => {
    await mount(page, '<void-pagination id="pg" total-items="100" page-size="10" value="3" href-template="/p?page={page}"></void-pagination>');
    await expect(caption(page)).toHaveText('21–30 of 100');
    await expect(page.locator('#pg a.void-pagination-btn').last()).toHaveAttribute('href', '/p?page=4');
  });

  for (const lang of ['de', 'fr']) {
    test(`formats the numbers for lang="${lang}"`, async ({ page }) => {
      await mount(page, `<div lang="${lang}"><void-pagination id="pg" total-items="12000" page-size="1000" value="2"></void-pagination></div>`);
      const n = (v: number) => page.evaluate(([l, x]) => new Intl.NumberFormat(l as string).format(x as number), [lang, v] as const);
      const text = (await caption(page).textContent())!.trim();
      expect(text.startsWith(`${await n(1001)}–${await n(2000)} `)).toBe(true);
      expect(text.endsWith(` ${await n(12000)}`)).toBe(true);
    });
  }

  test('sits at the start of a wide row with the buttons at the end, and uses the caption type', async ({ page }) => {
    await mount(page, '<div style="inline-size: 900px"><void-pagination id="pg" total-items="340" page-size="25" value="2"></void-pagination></div>');
    const box = await page.locator('#pg').boundingBox();
    const cap = await caption(page).boundingBox();
    const next = await page.locator('#pg [aria-label="Next page"]').boundingBox();
    expect(Math.abs(cap!.x - box!.x)).toBeLessThan(2);
    expect(Math.abs(next!.x + next!.width - (box!.x + box!.width))).toBeLessThan(2);
    const styles = await caption(page).evaluate((el) => {
      const cs = getComputedStyle(el);
      const probe = document.createElement('span');
      probe.style.fontSize = 'var(--void-type-caption-size)';
      probe.style.color = 'var(--void-type-caption-color)';
      el.closest('void-pagination')!.append(probe);
      const want = getComputedStyle(probe);
      const out = { size: cs.fontSize, wantSize: want.fontSize, color: cs.color, wantColor: want.color };
      probe.remove();
      return out;
    });
    expect(styles.size).toBe(styles.wantSize);
    expect(styles.color).toBe(styles.wantColor);
  });

  test('the buttons stay one line, below the caption, on a phone-width row', async ({ page }) => {
    for (const width of [358, 320]) {
      await mount(page, `<div style="inline-size: ${width}px"><void-pagination id="pg" total-items="340" page-size="25" value="2"></void-pagination></div>`);
      const tops = await page.locator('#pg .void-pagination-pages > *').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2); }));
      expect(new Set(tops).size, `${width}px: ${tops}`).toBe(1);
      const cap = await caption(page).boundingBox();
      const group = await page.locator('#pg .void-pagination-pages').boundingBox();
      expect(group!.y >= cap!.y + cap!.height - 1 || Math.abs(group!.y + group!.height / 2 - (cap!.y + cap!.height / 2)) < 2).toBe(true);
    }
  });

  test('wraps above the buttons on a narrow row without overflowing', async ({ page }) => {
    await mount(page, '<div style="inline-size: 300px"><void-pagination id="pg" total-items="34000" page-size="25" value="700"></void-pagination></div>');
    const box = await page.locator('#pg').boundingBox();
    const cap = await caption(page).boundingBox();
    const first = await page.locator('#pg [aria-label="Previous page"]').boundingBox();
    expect(first!.y).toBeGreaterThanOrEqual(cap!.y + cap!.height - 1);
    const overflow = await page.locator('#pg').evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(box!.width).toBeLessThanOrEqual(300);
  });
});
