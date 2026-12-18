// SPDX-License-Identifier: MIT
//
// void-progress `target`: a tick on the same 0..max scale as `value`, centred on its position in both writing
// directions, drawn outside the clipping track, and absent when unset, not a number or indeterminate.
import { test, expect, load, type Page } from '../helpers/test';

async function mount(page: Page, html: string, dir = 'ltr'): Promise<void> {
  await page.evaluate(async ([h, d]) => {
    const c = document.createElement('div');
    c.id = 'case';
    c.dir = d;
    c.style.width = '400px';
    c.style.padding = '16px';
    c.innerHTML = h;
    document.body.append(c);
    await (window as any).__settle(c);
  }, [html, dir] as const);
}

/** The tick's centre and block extent relative to the track, in px. */
const geometry = (page: Page, id: string) =>
  page.evaluate((i) => {
    const host = document.getElementById(i)!;
    const track = host.querySelector('.void-progress-track')!.getBoundingClientRect();
    const tick = host.querySelector('.void-progress-target') as HTMLElement;
    const r = tick.getBoundingClientRect();
    return {
      centre: r.left + r.width / 2 - track.left,
      trackWidth: track.width,
      width: r.width,
      above: track.top - r.top,
      below: r.bottom - track.bottom,
      visible: getComputedStyle(tick).visibility === 'visible' && r.width > 0 && r.height > 0,
      parentIsHost: tick.parentElement === host,
    };
  }, id);

test.beforeEach(async ({ page }) => {
  await load(page, '/blank');
  await page.evaluate(() => document.documentElement.setAttribute('data-anim-speed', 'off'));
});

test.describe('progress target', () => {
  test('sits on its value in LTR and extends past the track', async ({ page }) => {
    await mount(page, `
      <void-progress id="a" value="30" target="60" aria-label="A"></void-progress>
      <void-progress id="z" value="30" target="0" aria-label="Z"></void-progress>
      <void-progress id="m" value="30" target="100" aria-label="M"></void-progress>
      <void-progress id="c" value="30" target="50" max="200" aria-label="C"></void-progress>`);
    const a = await geometry(page, 'a');
    expect(a.visible).toBe(true);
    expect(a.parentIsHost).toBe(true);
    expect(a.width).toBeCloseTo(2, 0);
    expect(a.centre).toBeCloseTo(a.trackWidth * 0.6, 0);
    expect(a.above).toBeGreaterThan(0);
    expect(a.below).toBeGreaterThan(0);
    expect((await geometry(page, 'z')).centre).toBeCloseTo(0, 0);
    const m = await geometry(page, 'm');
    expect(m.centre).toBeCloseTo(m.trackWidth, 0);
    const c = await geometry(page, 'c');
    expect(c.centre).toBeCloseTo(c.trackWidth * 0.25, 0);
  });

  test('mirrors in RTL', async ({ page }) => {
    await mount(page, '<void-progress id="r" value="30" target="25" aria-label="R"></void-progress>', 'rtl');
    const r = await geometry(page, 'r');
    expect(r.visible).toBe(true);
    expect(r.centre).toBeCloseTo(r.trackWidth * 0.75, 0);
  });

  test('every size keeps the tick taller than its track', async ({ page }) => {
    await mount(page, ['sm', 'md', 'lg'].map((s) => `<void-progress id="s-${s}" size="${s}" value="20" target="70" aria-label="${s}"></void-progress>`).join(''));
    for (const s of ['sm', 'md', 'lg']) {
      const g = await geometry(page, `s-${s}`);
      expect(g.above, s).toBeGreaterThan(0);
      expect(g.below, s).toBeGreaterThan(0);
    }
  });

  test('is absent when unset, empty, not a number or indeterminate', async ({ page }) => {
    await mount(page, `
      <void-progress id="n1" value="30" aria-label="1"></void-progress>
      <void-progress id="n2" value="30" target="" aria-label="2"></void-progress>
      <void-progress id="n3" value="30" target="abc" aria-label="3"></void-progress>
      <void-progress id="n4" value="30" target="40" indeterminate aria-label="4"></void-progress>`);
    for (const id of ['n1', 'n2', 'n3', 'n4']) {
      await expect(page.locator(`#${id} .void-progress-target`), id).toHaveCount(0);
    }
    await page.evaluate(() => { (document.getElementById('n4') as any).indeterminate = false; });
    await expect(page.locator('#n4 .void-progress-target')).toHaveCount(1);
    await page.evaluate(() => document.getElementById('n4')!.removeAttribute('target'));
    await expect(page.locator('#n4 .void-progress-target')).toHaveCount(0);
  });

  test('is hidden from assistive technology and keeps the progressbar values', async ({ page }) => {
    await mount(page, '<void-progress id="h" value="62" target="45" aria-label="Storage" aria-valuetext="62% used, 45% elapsed"></void-progress>');
    await expect(page.locator('#h .void-progress-target')).toHaveAttribute('aria-hidden', 'true');
    await expect(page.getByRole('progressbar', { name: 'Storage' })).toHaveAttribute('aria-valuenow', '62');
  });

  test('stays visible in forced colours', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only in Playwright');
    await page.emulateMedia({ forcedColors: 'active' });
    await mount(page, '<void-progress id="f" value="62" target="45" aria-label="F"></void-progress>');
    const bg = await page.locator('#f .void-progress-target').evaluate((el) => getComputedStyle(el).backgroundColor);
    const canvas = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).not.toBe(canvas);
    expect(bg).not.toBe('rgba(0, 0, 0, 0)');
  });
});
