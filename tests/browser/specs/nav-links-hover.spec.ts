// SPDX-License-Identifier: MIT
//
// A link of a column of links gets a soft fill under the pointer, weaker than the fill of the link to the current
// page. A link in a row gets none, and on a touch screen no link does.
import { test, expect, load, settle, expectAnimationsDone, type Page } from '../helpers/test';
import { coarse } from '../helpers/pointers';

const icon = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="8" cy="8" r="6"/></svg>';
const links = (attrs = '') => `<void-nav-links ${attrs}><a id="current" href="#a" aria-current="page">${icon}<span>Overview</span></a><a id="other" href="#b">${icon}<span>Reports</span></a></void-nav-links>`;
const shell = (attrs = '') => `<void-shell nav="side"><void-sidebar ${attrs}>${links()}</void-sidebar><main>Page</main></void-shell>`;

const COLUMNS: Record<string, string> = {
  'an open sidebar': shell(),
  'a collapsed sidebar': shell('collapsed'),
  'a collapsed sidebar outside a shell': `<div style="display: flex; height: 300px"><void-sidebar collapsed>${links()}</void-sidebar></div>`,
  'a vertical menu on the page': links('orientation="vertical"'),
};

async function mount(page: Page, html: string, scheme = 'dark'): Promise<void> {
  await page.evaluate(([h, s]) => {
    document.documentElement.dataset.theme = s;
    document.body.style.background = 'var(--void-color-bg)';
    document.getElementById('root')!.innerHTML = h!;
  }, [html, scheme]);
  await settle(page);
}

/** The background of a link painted over what is under it, as sRGB channels 0-255. */
const fill = (page: Page, selector: string) => page.locator(selector).evaluate((el) => {
  const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
  const layers: string[] = [];
  for (let e: Element | null = el; e; e = e.parentElement) layers.unshift(getComputedStyle(e).backgroundColor);
  for (const layer of layers) {
    ctx.fillStyle = layer;
    ctx.fillRect(0, 0, 1, 1);
  }
  return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
});

async function hovered(page: Page, selector: string): Promise<number[]> {
  await page.locator(selector).hover();
  await expectAnimationsDone(page.locator(selector));
  return fill(page, selector);
}

/** How far the fill has to be from what it lies on and from the current link. In dark it is 6% of the text colour
 *  against 8% for the current link, so it is nearer to that one; in light it is 4%, in the middle. */
const AT_LEAST: Record<string, { ground: number; current: number }> = {
  dark: { ground: 12, current: 4 },
  light: { ground: 7, current: 7 },
};

const distance = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));

for (const [scheme, atLeast] of Object.entries(AT_LEAST)) {
  for (const [where, html] of Object.entries(COLUMNS)) {
    test(`in ${where} a link under the pointer has a fill, weaker than the current one (${scheme})`, async ({ page }) => {
      await page.setViewportSize({ width: 1200, height: 800 });
      await load(page, '/blank');
      await mount(page, html, scheme);
      const ground = await fill(page, '#other');
      const current = await fill(page, '#current');
      const hover = await hovered(page, '#other');
      expect(distance(hover, ground), 'against what it lies on').toBeGreaterThanOrEqual(atLeast.ground);
      expect(distance(hover, current), 'against the current link').toBeGreaterThanOrEqual(atLeast.current);
      expect(distance(hover, ground), 'weaker than the current link').toBeLessThan(distance(current, ground));
      // The current link keeps its own, and the other one loses it again.
      expect(await hovered(page, '#current')).toEqual(current);
      await expectAnimationsDone(page.locator('#other'));
      expect(await fill(page, '#other')).toEqual(ground);
    });
  }
}

for (const [where, html, width] of [
  ['a bar', `<void-nav-bar>${links()}</void-nav-bar>`, 1200],
  ['a row on the page', links(), 1200],
  ['the row a sidebar becomes on a narrow screen', shell(), 390],
  ['the row a collapsed sidebar becomes there', shell('collapsed'), 390],
] as const) {
  test(`in ${where} a link under the pointer has no fill`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await load(page, '/blank');
    await mount(page, html);
    const ground = await fill(page, '#other');
    expect(await hovered(page, '#other')).toEqual(ground);
  });
}

coarse('on a touch screen a tapped link of a column keeps no fill', async ({ page }) => {
  await load(page, '/blank');
  for (const html of Object.values(COLUMNS)) {
    await mount(page, html);
    const ground = await fill(page, '#other');
    await page.locator('#other').tap();
    await expectAnimationsDone(page.locator('#other'));
    expect(await fill(page, '#other')).toEqual(ground);
  }
});
