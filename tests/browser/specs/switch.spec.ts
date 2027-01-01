// SPDX-License-Identifier: MIT
//
// Real-browser checks for <void-switch> inline labels and [block] full-width row layout:
// full-width host + end-pinned track, grouped start-edge icon+text, RTL, unshrunk wrapping track,
// coarse-pointer host min-block-size without overflowing ::after hit targets, and the checked and
// unchecked colours in every theme and skin.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test as base, expect, load, settle, type Page } from '../helpers/test';

async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate((markup) => {
    const main = document.querySelector('main') ?? document.body;
    main.innerHTML = markup;
  }, html);
  await settle(page);
}

const coarse = base.extend({
  context: async ({ browser, browserName, playwright, baseURL }, use) => {
    const options = {
      baseURL,
      hasTouch: true,
      viewport: { width: 1000, height: 800 },
      ...(browserName === 'firefox' ? {} : { isMobile: true }),
    };
    if (browserName === 'firefox') {
      const own = await playwright.firefox.launch({
        firefoxUserPrefs: { 'ui.primaryPointerCapabilities': 1, 'ui.allPointerCapabilities': 1 },
      });
      const context = await own.newContext(options);
      await use(context);
      await context.close();
      await own.close();
      return;
    }
    const context = await browser.newContext(options);
    await use(context);
    await context.close();
  },
});

base.beforeEach(async ({ page }) => load(page, '/blank'));

base('void-switch[block] fills container width, pins track to end, and toggles on label click', async ({ page }) => {
  await mount(page, `
    <div id="wrap" style="width: 320px;">
      <void-switch id="sw" block name="alerts">Email alerts</void-switch>
    </div>
  `);

  const wrapBox = await page.locator('#wrap').boundingBox();
  const sw = page.locator('#sw');
  const swBox = await sw.boundingBox();
  const trackBox = await page.locator('#sw .void-switch-track').boundingBox();
  expect(wrapBox && swBox && trackBox).toBeTruthy();
  expect(Math.abs(swBox!.width - wrapBox!.width)).toBeLessThanOrEqual(1);
  expect(Math.abs((swBox!.x + swBox!.width) - (trackBox!.x + trackBox!.width))).toBeLessThanOrEqual(2);

  await page.evaluate(() => {
    const w = window as unknown as { __changes: Array<{ value: string; checked: boolean }> };
    w.__changes = [];
    document.getElementById('sw')?.addEventListener('void-change', (e) => {
      w.__changes.push((e as CustomEvent).detail);
    });
  });

  // Click near the start edge (the label text), not only the track.
  await page.mouse.click(swBox!.x + 12, swBox!.y + swBox!.height / 2);
  await settle(page);

  await expect(sw).toHaveAttribute('checked', '');
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  const changes = await page.evaluate(() => (window as unknown as { __changes: Array<{ value: string; checked: boolean }> }).__changes);
  expect(changes).toEqual([{ value: 'on', checked: true }]);
});

base('void-switch[block] keeps icon and text grouped on the start edge', async ({ page }) => {
  await mount(page, `
    <div style="width: 320px;">
      <void-switch id="sw" block>
        <svg id="icon" aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"></svg>
        <span id="label">Dark mode</span>
      </void-switch>
    </div>
  `);

  const swBox = await page.locator('#sw').boundingBox();
  const iconBox = await page.locator('#icon').boundingBox();
  const labelBox = await page.locator('#label').boundingBox();
  const trackBox = await page.locator('#sw .void-switch-track').boundingBox();
  expect(swBox && iconBox && labelBox && trackBox).toBeTruthy();

  const iconToLabelGap = labelBox!.x - (iconBox!.x + iconBox!.width);
  const labelToTrackGap = trackBox!.x - (labelBox!.x + labelBox!.width);
  expect(iconToLabelGap).toBeGreaterThanOrEqual(0);
  expect(iconToLabelGap).toBeLessThanOrEqual(16);
  expect(labelToTrackGap).toBeGreaterThan(80);
});

base('void-switch[block] pins track to the left (inline-end) in RTL', async ({ page }) => {
  await mount(page, `
    <div dir="rtl" style="width: 320px;">
      <void-switch id="sw" block><span id="label">التنبيهات</span></void-switch>
    </div>
  `);

  const swBox = await page.locator('#sw').boundingBox();
  const labelBox = await page.locator('#label').boundingBox();
  const trackBox = await page.locator('#sw .void-switch-track').boundingBox();
  expect(swBox && labelBox && trackBox).toBeTruthy();

  expect(Math.abs(trackBox!.x - swBox!.x)).toBeLessThanOrEqual(2);
  expect(labelBox!.x).toBeGreaterThan(trackBox!.x + trackBox!.width);
});

base('void-switch[block] wraps long label text without shrinking the track', async ({ page }) => {
  await mount(page, `
    <div style="width: 200px;">
      <void-switch id="sw" block>Notify me whenever a scheduled deployment fails twice in a row</void-switch>
    </div>
  `);

  const swBox = await page.locator('#sw').boundingBox();
  const trackBox = await page.locator('#sw .void-switch-track').boundingBox();
  expect(swBox && trackBox).toBeTruthy();
  expect(trackBox!.width).toBeGreaterThanOrEqual(34);
  expect(swBox!.height).toBeGreaterThan(trackBox!.height);
});

base('void-switch[block] honours --void-hit-target on host height', async ({ page }) => {
  await mount(page, `
    <div style="width: 280px; --void-hit-target: 44px;">
      <void-switch id="sw" block>Alerts</void-switch>
    </div>
  `);

  const swBox = await page.locator('#sw').boundingBox();
  expect(swBox).toBeTruthy();
  expect(swBox!.height).toBeGreaterThanOrEqual(44);
});

coarse('coarse pointer uses host min-block-size without ::after overflow on stacked [block] rows', async ({ page }) => {
  await load(page, '/blank');
  const isCoarse = await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches);
  expect(isCoarse).toBe(true);

  await mount(page, `
    <div style="display: flex; flex-direction: column; width: 280px;">
      <void-switch id="first" block>First row</void-switch>
      <void-switch id="second" block>Second row</void-switch>
    </div>
  `);

  const firstBox = await page.locator('#first').boundingBox();
  const secondBox = await page.locator('#second').boundingBox();
  expect(firstBox && secondBox).toBeTruthy();
  expect(firstBox!.height).toBeGreaterThanOrEqual(44);
  expect(secondBox!.height).toBeGreaterThanOrEqual(44);

  const afterContent = await page.locator('#first').evaluate((el) => getComputedStyle(el, '::after').content);
  expect(afterContent).toBe('none');

  // Tapping at the top edge of the second row hits the second switch, never the first's ::after.
  await page.mouse.click(secondBox!.x + secondBox!.width / 2, secondBox!.y + 2);
  await settle(page);
  await expect(page.locator('#first')).not.toHaveAttribute('checked', '');
  await expect(page.locator('#second')).toHaveAttribute('checked', '');
});

// Every look the theme ships (read from its build output), in both schemes: an unchecked switch is
// drawn in neutrals only, so it cannot be mistaken for a checked one under a coloured accent.
const THEME_DIST = new URL('../../../packages/theme/dist/', import.meta.url);
const SHIPPED = JSON.parse(readFileSync(new URL('exports.json', THEME_DIST), 'utf8')) as { themes: string[]; skins: string[] };
const LOOKS = [
  ...SHIPPED.themes.map((name) => ['data-void-theme', name, `themes/${name}.css`] as const),
  ...SHIPPED.skins.map((name) => ['data-void-skin', name, `skins/${name}.css`] as const),
];
const COLORS = ['default', 'error', 'warning', 'caution', 'success', 'info', 'notice', 'highlight'];
const SIZES = ['sm', 'md', 'lg'];

for (const scheme of ['dark', 'light']) {
  base(`unchecked is neutral and clearly different from checked in every theme and skin (${scheme})`, async ({ page }) => {
    await load(page, `/blank?theme=${scheme}`);
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
    await mount(page, SIZES.flatMap((size) => COLORS.map((color) => `
      <div data-case="${size} ${color}">
        <void-switch size="${size}" color="${color}" aria-label="Off"></void-switch>
        <void-switch size="${size}" color="${color}" checked aria-label="On"></void-switch>
      </div>`)).join(''));

    const tokens = () => page.evaluate(() => {
      const cs = getComputedStyle(document.documentElement);
      return ['--void-accent-hue', '--void-accent-chroma', '--void-neutral-chroma', '--void-radius', '--void-control-border-width', '--void-color-control-fill']
        .map((t) => cs.getPropertyValue(t).trim()).join('|');
    });
    const plain = await tokens();
    const problems: string[] = [];
    for (const [attribute, name, file] of LOOKS) {
      // The test pages carry the core theme only; an attribute without its stylesheet changes nothing.
      await page.addStyleTag({ path: fileURLToPath(new URL(file, THEME_DIST)) });
      problems.push(...await page.evaluate(([attribute, name, scheme]) => {
        const root = document.documentElement;
        root.removeAttribute('data-void-theme');
        root.removeAttribute('data-void-skin');
        root.setAttribute(attribute, name);
        const { rgba, over, bgOf, ratio } = (window as any).__color;
        const out: string[] = [];
        // The neutral reference: the same strength of the text colour, whatever the accent is.
        const probe = document.createElement('div');
        probe.style.background = 'color-mix(in srgb, var(--void-color-text) 20%, transparent)';
        document.getElementById('root')!.append(probe);
        const neutral = bgOf(probe) as number[];
        probe.remove();
        for (const row of document.querySelectorAll<HTMLElement>('[data-case]')) {
          const [off, on] = [...row.querySelectorAll('void-switch')].map((el) => {
            const track = el.querySelector('.void-switch-track')!;
            const fill = bgOf(track) as number[];
            return {
              fill,
              // How far the knob is from the start of its track.
              place: el.querySelector('.void-switch-thumb')!.getBoundingClientRect().left - track.getBoundingClientRect().left,
              size: [track.getBoundingClientRect().width, track.getBoundingClientRect().height].join(' by '),
              border: over(rgba(getComputedStyle(track).borderTopColor), fill) as number[],
              thumb: over(rgba(getComputedStyle(el.querySelector('.void-switch-thumb')!).backgroundColor), fill) as number[],
            };
          });
          const page = bgOf(row);
          const fail = (what: string) => out.push(`${name}, ${row.dataset.case}: ${what}`);
          if (off.fill.slice(0, 3).some((v, i) => Math.abs(v - neutral[i]) > 2)) fail(`unchecked track ${off.fill} is not the neutral ${neutral}`);
          const min = (what: string, value: number) => { if (value < 3) fail(`${what} ${value.toFixed(2)}`); };
          if (off.size !== on.size) fail(`checked track is ${on.size}, unchecked ${off.size}`);
          if (on.place - off.place < 10) fail(`the knob moves ${on.place - off.place}px`);
          // Yellow does not show on a light page or against a track that is off. There the edge of the track has the
          // contrast with the page, and the knob says on or off: its place, and black where it was grey.
          const yellow = scheme === 'light' && row.dataset.case!.endsWith(' caution');
          if (yellow) {
            if (on.thumb.slice(0, 3).some((v) => v > 2)) fail(`checked thumb ${on.thumb} is not black`);
            if (off.thumb.slice(0, 3).every((v) => v <= 2)) fail('unchecked thumb is black too');
            min('checked edge against the page', ratio(on.border, page));
          } else {
            min('checked against unchecked track', ratio(on.fill, off.fill));
            min('checked track against the page', ratio(on.fill, page));
          }
          min('unchecked border against the page', ratio(off.border, page));
          min('unchecked thumb against its track', ratio(off.thumb, off.fill));
          min('checked thumb against its track', ratio(on.thumb, on.fill));
        }
        return out;
      }, [attribute, name, scheme] as const));
      if (name !== 'void') expect(await tokens(), `${name} is applied`).not.toBe(plain);
    }
    expect(problems).toEqual([]);
  });
}
