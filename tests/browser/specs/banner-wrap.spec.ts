// SPDX-License-Identifier: MIT
//
// BannerWrapsWhenNarrow: a banner goes by its own width. With little room its title and description take the whole
// width, the actions go below them at the trailing edge and wrap, and the close control stays in the top corner; with
// room it is one line, as wide as it ever was. The banner is not a size container, so what it holds measures itself
// against the page's own container as before.
import { test, expect, load, settle, type Page } from '../helpers/test';

type Box = { l: number; r: number; t: number; b: number; w: number; h: number };
type Banner = { box: Box; title?: Box; description?: Box; actions?: Box; buttons: Box[]; close?: Box; inner: { l: number; r: number }; ch: number; textRight: number };

const measure = (page: Page): Promise<Record<string, Banner>> =>
  page.evaluate(() => {
    const box = (el: Element | Range) => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width, h: b.height }; };
    return Object.fromEntries([...document.querySelectorAll('void-banner')].map((el) => {
      const part = (name: string) => { const p = el.querySelector(`:scope > void-banner-${name}`); return p ? box(p) : undefined; };
      const cs = getComputedStyle(el);
      const b = box(el);
      const edge = parseFloat(cs.borderLeftWidth);
      // The padding of the start side: the end side also holds the room of the close control.
      const pad = parseFloat(cs.paddingInlineStart) + edge;
      const probe = document.createElement('span');
      probe.style.cssText = 'position: absolute; inline-size: 1ch';
      el.append(probe);
      const ch = probe.getBoundingClientRect().width;
      probe.remove();
      const text = document.createRange();
      text.selectNodeContents(el);
      const control = el.querySelector(':scope > void-banner-close > *');
      return [el.id, {
        box: b, title: part('title'), description: part('description'), actions: part('actions'),
        buttons: [...el.querySelectorAll('void-banner-actions > *')].map(box),
        close: control ? box(control) : undefined, inner: { l: b.l + pad, r: b.r - pad }, ch, textRight: box(text).r,
      }];
    }));
  });

const middle = (b: Box) => (b.t + b.b) / 2;

/** Every banner stands stacked, with nothing outside it and nothing over anything else. */
function expectStacked(banners: Record<string, Banner>, rtl: boolean, minChars: number): void {
  for (const [id, b] of Object.entries(banners)) {
    const parts = [b.title, b.description, ...b.buttons, b.close].filter((p) => p !== undefined);
    for (const p of parts) {
      expect(p.l, `${id}: inside at the left`).toBeGreaterThanOrEqual(b.inner.l - 1);
      expect(p.r, `${id}: inside at the right`).toBeLessThanOrEqual(b.inner.r + 1);
      expect(p.t, `${id}: inside at the top`).toBeGreaterThanOrEqual(b.box.t - 0.5);
      expect(p.b, `${id}: inside at the bottom`).toBeLessThanOrEqual(b.box.b + 0.5);
    }
    parts.forEach((x, i) => parts.slice(i + 1).forEach((y) => {
      const over = x.l < y.r - 1 && y.l < x.r - 1 && x.t < y.b - 1 && y.t < x.b - 1;
      expect(over, `${id}: two parts overlap`).toBe(false);
    }));
    for (const text of [b.title, b.description]) if (text) expect(text.w, `${id}: width of a text`).toBeGreaterThan(minChars * b.ch);
    if (b.title) expect(b.description!.t, `${id}: description under the title`).toBeGreaterThanOrEqual(b.title.b - 0.5);
    const end = (p: Box) => Math.abs(rtl ? p.l - b.inner.l : b.inner.r - p.r);
    if (b.actions) {
      expect(b.actions.t, `${id}: actions under the text`).toBeGreaterThanOrEqual(b.description!.b);
      expect(Math.min(...b.buttons.map(end)), `${id}: actions end at the padding`).toBeLessThan(1);
    }
    if (b.close) {
      expect(end(b.close), `${id}: close at the end`).toBeLessThan(1);
      const first = b.title ?? b.description!;
      expect(b.close.t, `${id}: close beside the first line`).toBeLessThan(first.t + 12);
    }
  }
}

for (const width of [390, 320]) {
  for (const dir of ['ltr', 'rtl']) {
    test(`BannerWrapsWhenNarrow: ${width}px, ${dir}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await load(page, '/banner-wrap');
      await page.evaluate((d) => { document.documentElement.dir = d; }, dir);
      await settle(page);
      expectStacked(await measure(page), dir === 'rtl', 12);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }

  test(`BannerWrapsWhenNarrow: ${width}px, text at 200%`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await load(page, '/banner-wrap');
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await settle(page);
    // Few characters fit beside the close control on a line of large text; nothing is outside or covered. The room is
    // the same everywhere, but not the width of a character: 78px is a little less than four in a wide fallback font.
    expectStacked(await measure(page), false, 3.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

for (const dir of ['ltr', 'rtl']) {
  test(`BannerWrapsWhenNarrow: one line at 1440px, ${dir}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await load(page, '/banner-wrap');
    await page.evaluate((d) => { document.documentElement.dir = d; }, dir);
    await settle(page);
    const banners = await measure(page);
    const rtl = dir === 'rtl';
    for (const id of ['full', 'no-title', 'no-close', 'description', 'description-close', 'long-title', 'button-close']) {
      const b = banners[id]!;
      const row = [b.title, b.description, ...b.buttons, b.close].filter((p) => p !== undefined);
      for (const p of row) expect(middle(p), `${id}: one line`).toBeCloseTo(middle(b.box), 0);
      const order = rtl ? row.map((p) => -p.r) : row.map((p) => p.l);
      expect(order, `${id}: in the order of the markup`).toEqual([...order].sort((x, y) => x - y));
      const [first, last] = [row[0]!, row.at(-1)!];
      expect(rtl ? b.inner.r - first.r : first.l - b.inner.l, `${id}: starts at the padding`).toBeCloseTo(0, 0);
      expect(rtl ? last.l - b.inner.l : b.inner.r - last.r, `${id}: ends at the padding`).toBeCloseTo(0, 0);
    }
    // The gap between the parts is one step, before the close control too.
    const { full } = banners as { full: Banner };
    const gap = rtl ? full.title!.l - full.description!.r : full.description!.l - full.title!.r;
    expect(rtl ? full.actions!.l - full.close!.r : full.close!.l - full.actions!.r).toBeCloseTo(gap, 0);
  });
}

test('BannerWrapsWhenNarrow: goes by the banner, not by the screen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await load(page, '/banner-wrap');
  await page.locator('main').evaluate((el) => { el.style.inlineSize = '390px'; el.style.boxSizing = 'border-box'; });
  await settle(page);
  expectStacked(await measure(page), false, 12);
});

test('BannerWrapsWhenNarrow: a long title takes a line of its own before it squeezes the description', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 900 });
  await load(page, '/banner-wrap');
  const { 'long-title': b } = await measure(page);
  expect(b!.description!.t).toBeGreaterThanOrEqual(b!.title!.b);
  expect(b!.description!.w).toBeGreaterThan(12 * b!.ch);
  expect(b!.close!.r).toBeLessThanOrEqual(b!.inner.r + 1);
});

for (const width of [1440, 390]) {
  test(`BannerWrapsWhenNarrow: what a banner holds measures itself against the page's container at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await load(page, '/banner-wrap');
    const size = (id: string) => page.locator(`#${id}`).evaluate((el) => { const b = el.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; });
    expect(await size('tag-inside')).toEqual(await size('tag-outside'));
    expect(await size('unit-inside')).toEqual(await size('unit-outside'));
    // Where the parent asks for the width of the content, the banner still has one.
    expect((await size('shrink'))[0]).toBeGreaterThan(200);
  });
}

test('the close control is pressed, and the text under its part can be', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await load(page, '/banner-wrap');
  await page.locator('#full').getByRole('button', { name: 'Remind me' }).click();
  expect(await page.locator('#full void-banner-description').evaluate((el) => {
    const b = el.getBoundingClientRect();
    return document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) === el;
  })).toBe(true);
  await page.locator('#full > void-banner-close > button').click();
  await expect(page.locator('#full')).toHaveCount(0);
});
