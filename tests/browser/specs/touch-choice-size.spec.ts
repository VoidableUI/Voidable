// SPDX-License-Identifier: MIT
//
// How big checkboxes, radios and switches are drawn: with the touch interface 24px, and 52 by 28px for a switch, at every
// size step; otherwise the size of their step. Which devices have the touch interface is touch-control-size.spec.ts, and
// the area that takes a tap is touch-targets.spec.ts.
import { test as base, expect, load, settle, type Page } from '../helpers/test';
import { coarse, hybrid } from '../helpers/pointers';

const SIZES = ['sm', 'md', 'lg'] as const;
type Touch = 'on' | 'off' | null;

/** What is measured: the box and the mark in it. */
const KINDS = {
  checkbox: { html: (a: string) => `<void-checkbox checked ${a}>One</void-checkbox>`, box: '.void-checkbox-box', mark: 'svg' },
  'mixed checkbox': { html: (a: string) => `<void-checkbox indeterminate ${a}>One</void-checkbox>`, box: '.void-checkbox-box', mark: 'svg' },
  'empty checkbox': { html: (a: string) => `<void-checkbox ${a}>One</void-checkbox>`, box: '.void-checkbox-box', mark: '' },
  radio: { html: (a: string) => `<void-radio-group value="a" aria-label="G"><void-radio value="a" ${a}>One</void-radio></void-radio-group>`, box: '.void-radio-circle', mark: '.void-radio-dot' },
  switch: { html: (a: string) => `<void-switch checked ${a}>One</void-switch>`, box: '.void-switch-track', mark: '.void-switch-thumb' },
  'switch in a full row': { html: (a: string) => `<void-switch block ${a}>One</void-switch>`, box: '.void-switch-track', mark: '.void-switch-thumb' },
} as const;
type Sizes = Record<string, number[]>;

const CHECK_TOUCH = [24, 24, 16];
const SWITCH_TOUCH = [52, 28, 20];
const TOUCH: Sizes = {};
const MOUSE: Sizes = {};
for (const [i, s] of SIZES.entries()) {
  for (const kind of ['checkbox', 'mixed checkbox']) {
    TOUCH[`${kind} ${s}`] = CHECK_TOUCH;
    MOUSE[`${kind} ${s}`] = [[14, 14, 10], [18, 18, 12], [22, 22, 16]][i];
  }
  TOUCH[`empty checkbox ${s}`] = [24, 24];
  MOUSE[`empty checkbox ${s}`] = [[14, 14], [18, 18], [22, 22]][i];
  TOUCH[`radio ${s}`] = [24, 24, 10];
  MOUSE[`radio ${s}`] = [[14, 14, 6], [18, 18, 8], [22, 22, 10]][i];
  for (const kind of ['switch', 'switch in a full row']) {
    TOUCH[`${kind} ${s}`] = SWITCH_TOUCH;
    MOUSE[`${kind} ${s}`] = [[28, 16, 10], [36, 20, 14], [44, 24, 18]][i];
  }
}

async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate(async (h) => {
    document.body.innerHTML = h;
    await (window as any).__settle(document.body);
  }, html);
  await settle(page);
}

async function start(page: Page, touch: Touch): Promise<void> {
  await load(page, '/blank');
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important }' });
  await page.evaluate((v) => { if (v) document.documentElement.setAttribute('data-void-touch', v); }, touch);
}

async function measure(page: Page): Promise<Sizes> {
  await mount(page, Object.entries(KINDS).flatMap(([kind, k]) => SIZES.map((s) => `<div data-name="${kind} ${s}" data-box="${k.box}" data-mark="${k.mark}" style="padding: 8px">${k.html(`size="${s}"`)}</div>`)).join(''));
  return page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>('[data-name]')].map((cell) => {
    const round = (n: number) => Math.round(n * 10) / 10;
    const box = cell.querySelector(cell.dataset.box!)!;
    const b = box.getBoundingClientRect();
    const mark = cell.dataset.mark ? [round(box.querySelector(cell.dataset.mark)!.getBoundingClientRect().height)] : [];
    return [cell.dataset.name!, [round(b.width), round(b.height), ...mark]];
  })));
}

for (const { name, run, set } of [
  { name: 'phone', run: coarse, set: null },
  { name: 'phone, on', run: coarse, set: 'on' },
  { name: 'touch laptop, on', run: hybrid, set: 'on' },
  { name: 'mouse only, on', run: base, set: 'on' },
] as const) {
  run(`CheckboxRadioSwitchHaveTheTouchSizes, ${name}`, async ({ page }) => {
    await start(page, set);
    expect(await measure(page)).toEqual(TOUCH);
  });
}

for (const { name, run, set } of [
  { name: 'mouse only', run: base, set: null },
  { name: 'touch laptop', run: hybrid, set: null },
  { name: 'phone, off', run: coarse, set: 'off' },
] as const) {
  run(`CheckboxRadioSwitchKeepTheirMouseSizes, ${name}`, async ({ page }) => {
    await start(page, set);
    expect(await measure(page)).toEqual(MOUSE);
  });
}

base('data-hit-target="off" wins over data-void-touch="on", and the sizes follow the font-size knob', async ({ page }) => {
  await start(page, 'on');
  await page.evaluate(() => document.documentElement.setAttribute('data-hit-target', 'off'));
  expect(await measure(page)).toEqual(MOUSE);
  await page.evaluate(() => {
    document.documentElement.removeAttribute('data-hit-target');
    document.documentElement.style.setProperty('--void-font-size', '1.25rem');
  });
  const big = await measure(page);
  expect(big['checkbox md']).toEqual([30, 30, 20]);
  expect(big['switch md']).toEqual([65, 35, 25]);
});

for (const [name, set, font] of [['as for a mouse', null, ''], ['touch interface', 'on', ''], ['touch interface, bigger text', 'on', '1.25rem']] as const) {
  base(`the thumb of a switch ends as far from the edge on as off, ${name}`, async ({ page }) => {
    await start(page, set);
    await page.evaluate((f) => document.documentElement.style.setProperty('--void-font-size', f), font);
    for (const dir of ['ltr', 'rtl']) {
      await mount(page, `<div dir="${dir}" style="padding: 20px">${SIZES.map((s) => `<p><void-switch size="${s}" aria-label="off"></void-switch> <void-switch size="${s}" checked aria-label="on"></void-switch></p>`).join('')}</div>`);
      const found = await page.evaluate(() => [...document.querySelectorAll('void-switch')].map((el) => {
        const t = el.querySelector('.void-switch-track')!.getBoundingClientRect();
        const k = el.querySelector('.void-switch-thumb')!.getBoundingClientRect();
        return { on: el.hasAttribute('checked'), left: k.left - t.left, right: t.right - k.right, top: k.top - t.top, bottom: t.bottom - k.bottom };
      }));
      expect(found).toHaveLength(6);
      for (const f of found) {
        const [rest, other] = f.on === (dir === 'rtl') ? [f.left, f.right] : [f.right, f.left];
        const at = `${dir} ${JSON.stringify(f)}`;
        expect(rest, at).toBeLessThan(other);
        // The space at the end it rests at is that above and below it, on and off.
        for (const side of [rest, f.bottom]) expect(Math.abs(side - f.top), at).toBeLessThanOrEqual(0.2);
      }
    }
  });
}

base('the checkboxes of a table and of a multiselect grow too, and lie clear of the text', async ({ page }) => {
  await start(page, 'on');
  const table = (attrs: string) => `<void-table ${attrs} aria-label="Stations"><table><thead><tr><th data-stack="select"><void-checkbox aria-label="All"></void-checkbox></th><th data-stack="title">Station</th></tr></thead><tbody><tr><td><void-checkbox checked aria-label="Svalbard"></void-checkbox></td><td><span class="title">Svalbard</span></td></tr></tbody></table></void-table>`;
  // The default density, and one denser than any theme: the room beside a stacked row's checkbox follows the density.
  for (const density of ['1', '0.6']) {
    await page.evaluate((d) => document.documentElement.style.setProperty('--void-density', d), density);
    await mount(page, `<div style="width: 340px">${table('')}${table('stack="always"')}</div>`);
    const tables = await page.evaluate(() => [...document.querySelectorAll('void-table')].map((t) => {
      const boxes = [...t.querySelectorAll('.void-checkbox-box')].map((b) => b.getBoundingClientRect());
      const title = t.querySelector('.title')!.getBoundingClientRect();
      return { widths: boxes.map((r) => Math.round(r.width * 10) / 10), gap: title.left - boxes.at(-1)!.right, off: title.top + title.height / 2 - boxes.at(-1)!.top - boxes.at(-1)!.height / 2 };
    }));
    // The header row of a stacked table is hidden from sight only.
    for (const t of tables) expect(t.widths).toEqual([24, 24]);
    for (const t of tables) {
      expect(t.gap, JSON.stringify(tables)).toBeGreaterThanOrEqual(4);
      expect(Math.abs(t.off), JSON.stringify(tables)).toBeLessThanOrEqual(2);
    }
  }

  await page.evaluate(() => document.documentElement.style.removeProperty('--void-density'));
  for (const [set, box, mark] of [['on', 24, 16], ['off', 16, 10]] as const) {
    await page.evaluate((v) => document.documentElement.setAttribute('data-void-touch', v), set);
    await mount(page, '<void-multiselect aria-label="Bands"><void-multiselect-content><void-option value="a" selected>S band</void-option><void-option value="b">X band</void-option></void-multiselect-content></void-multiselect>');
    await page.locator('.void-multiselect-trigger').click();
    await expect(page.locator('void-option').first()).toBeVisible();
    const drawn = await page.locator('void-option').first().evaluate((el) => {
      const [b, a, own] = [getComputedStyle(el, '::before'), getComputedStyle(el, '::after'), getComputedStyle(el)];
      const px = parseFloat;
      return {
        box: px(b.width),
        mark: px(a.width),
        // The mark is placed by itself: how far its middle is from that of the box.
        x: px(a.insetInlineStart) + px(a.width) / 2 - (px(own.paddingInlineStart) + px(b.width) / 2),
        y: px(a.top) + px(a.height) / 2 - el.clientHeight / 2,
      };
    });
    expect([drawn.box, drawn.mark].map((n) => Math.round(n * 10) / 10)).toEqual([box, mark]);
    expect(Math.abs(drawn.x), JSON.stringify(drawn)).toBeLessThanOrEqual(0.2);
    expect(Math.abs(drawn.y), JSON.stringify(drawn)).toBeLessThanOrEqual(0.6);
  }
});

for (const { name, run, set, pitch, area } of [
  { name: 'phone', run: coarse, set: null, pitch: 44, area: 44 },
  { name: 'mouse only, on', run: base, set: 'on', pitch: 44, area: 44 },
  // Drawn as for a mouse: rows as close as ever, and on a touch screen an area up to halfway to the next.
  { name: 'phone, off', run: coarse, set: 'off', pitch: 0, area: 0 },
] as const) {
  run(`the areas in a group do not overlap, and a control by itself has 44px, ${name}`, async ({ page }) => {
    await start(page, set);
    const group = (tag: string, more = '') => `<void-${tag}-group label="G" ${more}>${['a', 'b', 'c'].map((v) => `<void-${tag} class="grouped" value="${v}">Option ${v}</void-${tag}>`).join('')}</void-${tag}-group>`;
    // The horizontal groups are too narrow for two options, so that they wrap.
    await mount(page, `<div style="padding: 60px; width: 130px; box-sizing: content-box">${['checkbox', 'radio'].map((t) => group(t) + group(t, 'orientation="horizontal"')).join('<br>')}</div>${['checkbox', 'radio', 'switch'].map((t) => `<div style="padding: 40px"><void-${t} class="alone" aria-label="${t}"></void-${t}></div>`).join('')}`);
    const found = await page.evaluate(() => [...document.querySelectorAll('.grouped, .alone')].map((el) => {
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      const y = r.top + r.height / 2;
      // Over the box as well as in the middle of the row: the smaller of the two counts.
      const reach = [r.left + Math.min(r.width / 2, 12), r.left + r.width / 2].map((x) => {
        const mine = (at: number) => { const hit = document.elementFromPoint(x, at); return hit === el || el.contains(hit); };
        let [up, down] = [0, 0];
        while (up < 60 && mine(y - up - 0.5)) up += 0.5;
        while (down < 60 && mine(y + down + 0.5)) down += 0.5;
        return { area: up + down, down };
      });
      const area = Math.min(...reach.map((one) => one.area));
      const down = Math.max(...reach.map((one) => one.down));
      const next = el.nextElementSibling?.getBoundingClientRect();
      return {
        alone: el.classList.contains('alone'), stacked: !el.closest('[orientation="horizontal"]'), height: r.height, area,
        pitch: next ? next.top - r.top : null, past: next ? y + down - (r.bottom + next.top) / 2 : 0,
      };
    }));
    expect(found).toHaveLength(15);
    for (const f of found) {
      const at = JSON.stringify(f);
      if (f.alone) expect(f.area, at).toBeGreaterThanOrEqual(43);
      else {
        expect(f.area, at).toBeGreaterThanOrEqual(area ? area - 1 : f.height + 6);
        expect(f.past, at).toBeLessThanOrEqual(1);
        if (f.pitch !== null) {
          if (!pitch) expect(f.pitch, at).toBeLessThanOrEqual(40.5);
          else if (f.stacked) expect(Math.abs(f.pitch - pitch), at).toBeLessThanOrEqual(0.5);
          else expect(f.pitch, at).toBeGreaterThanOrEqual(pitch - 0.5);
        }
      }
    }
  });
}
