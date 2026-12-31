// SPDX-License-Identifier: MIT
//
// The looks of <void-bar-chart> and <void-donut-chart>, and reading their bars and segments, measured on what is drawn.
import { readFileSync } from 'node:fs';
import { test, expect, load, settle, type Page } from '../helpers/test';

const STATIONS = ['Svalbard', 'Kiruna', 'Troll', 'Punta Arenas', 'Hartebeesthoek'];
const GROUPED = { labels: STATIONS, series: [{ name: 'Net', values: [40, -25, 10, -0.4, 0] }, { name: 'Forecast', values: [-12, 18, -30, 5, 22] }] };
const SEGMENTS = { segments: [{ name: 'Search', value: 4820 }, { name: 'Referral', value: 2310 }, { name: 'Direct', value: 1950 }, { name: 'Paid', value: 7 }, { name: 'None', value: 0 }] };
const VARIANTS = ['filled', 'ticks', 'outline', 'wireframe'];

test.beforeEach(async ({ page }) => load(page, '/charts'));

/** Adds a chart `width` wide, without its entrance, and waits until it is drawn. */
async function add(page: Page, tag: string, id: string, data: unknown, width = 600, attrs: Record<string, string> = {}): Promise<void> {
  await page.evaluate(([tag, id, data, width, attrs]) => {
    const el = document.createElement(tag) as HTMLElement & { data: unknown };
    el.id = id;
    for (const [name, value] of Object.entries({ 'aria-label': 'Chart', ...attrs })) el.setAttribute(name, value);
    el.style.cssText = `width: ${width}px; --void-anim-scale: 0`;
    el.data = data;
    document.body.append(el);
  }, [tag, id, data, width, attrs] as const);
  if (tag === 'void-bar-chart') await expect.poll(() => page.evaluate((id) => (document.querySelector(`#${id} svg`) as SVGSVGElement).viewBox.baseVal.width, id)).toBeCloseTo(width, 0);
  await expect(page.locator(`#${id} svg`)).toHaveAttribute('data-phase', 'idle');
  await settle(page);
}

const boxes = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((els) => els.map((el) => {
    // Firefox's rectangle of an SVG text is a pixel larger on every side; its box is not. The drawing is not scaled.
    const text = el instanceof SVGTextElement ? el : null;
    const b = text?.getBBox();
    const m = text?.getScreenCTM();
    const { left, right, top, bottom } = b && m ? new DOMRect(b.x + m.e, b.y + m.f, b.width, b.height) : el.getBoundingClientRect();
    return { text: el.textContent!.trim(), left, right, top, bottom };
  }));

type Box = { text: string; left: number; right: number; top: number; bottom: number };
const overlaps = (list: Box[], slack = 1) =>
  list.flatMap((a, i) => list.slice(i + 1)
    .filter((b) => a.left < b.right - slack && b.left < a.right - slack && a.top < b.bottom - slack && b.top < a.bottom - slack)
    .map((b) => `${a.text} / ${b.text}`));

test('DonutSharesMatchTheirStrokes', async ({ page }) => {
  const cases: Record<string, number[]> = {
    plain: [48, 23, 29], tiny: [100000, 1, 2, 3], zero: [5, 0, 5], equal: [1, 1, 1, 1, 1, 1, 1], one: [7], fractions: [0.004, 0.001, 0.0032],
  };
  for (const [name, values] of Object.entries(cases)) {
    await add(page, 'void-donut-chart', name, { segments: values.map((value, i) => ({ name: `S${i}`, value })) });
    const strokes = await page.locator(`#${name} .void-donut-chart-segment`).evaluateAll((els) =>
      els.map((el) => [Number(el.getAttribute('data-segment-index')), el.getAttribute('d')!.match(/M/g)!.length] as const));
    const total = values.reduce((a, b) => a + b, 0);
    expect(strokes.map(([i]) => i), name).toEqual(values.flatMap((v, i) => (v > 0 ? [i] : [])));
    expect(strokes.reduce((sum, [, n]) => sum + n, 0), name).toBe(90);
    const lifted = values.filter((v) => v > 0 && (v / total) * 90 < 1).length;
    for (const [i, n] of strokes) expect(Math.abs(n - (values[i]! / total) * 90), `${name} ${i}`).toBeLessThanOrEqual(1 + lifted);
  }
  // The list has every segment, zero included, with the share of the data and not that of the strokes.
  await expect(page.locator('#zero .void-donut-chart-row em')).toHaveText(['50%', '0%', '50%']);
  await expect(page.locator('#tiny .void-donut-chart-row b')).toHaveText(['100,000', '1', '2', '3']);
});

test('the donut has its list beside the ring where it has room, else below, and each part can be left out', async ({ page }) => {
  for (const [id, width] of [['wide', 600], ['narrow', 300]] as const) {
    await add(page, 'void-donut-chart', id, SEGMENTS, width, { 'show-total': '' });
    const [ring] = await boxes(page, `#${id} .void-donut-chart-ring`);
    const [list] = await boxes(page, `#${id} .void-donut-chart-list`);
    if (id === 'wide') expect(list!.left).toBeGreaterThan(ring!.right);
    else expect(list!.top).toBeGreaterThanOrEqual(ring!.bottom);
    expect(overlaps(await boxes(page, `#${id} .void-donut-chart-row > :not(i)`))).toEqual([]);
    await expect(page.locator(`#${id} .void-donut-chart-word`)).toHaveText('Total');
  }
  await add(page, 'void-donut-chart', 'bare', SEGMENTS, 600, { 'show-total': '', 'hide-list': '', 'hide-total-label': '' });
  await expect(page.locator('#bare .void-donut-chart-list, #bare .void-donut-chart-word')).toHaveCount(0);
  const [host] = await boxes(page, '#bare');
  expect(host!.right - host!.left).toBeCloseTo(220, 0);
  expect(host!.bottom - host!.top).toBeCloseTo(220, 0);
});

test('BarStylesShowTheSameData', async ({ page }) => {
  for (const orientation of ['vertical', 'horizontal']) {
    for (const variant of VARIANTS) {
      const id = `${variant}-${orientation}`;
      await add(page, 'void-bar-chart', id, GROUPED, 600, { variant, orientation, 'show-value': '' });
      const horizontal = orientation === 'horizontal';
      const out = await page.evaluate(([id, horizontal]) => {
        const el = document.getElementById(id)!;
        const zero = Number(el.querySelector('.void-bar-chart-baseline')!.getAttribute(horizontal ? 'x1' : 'y1'));
        // The part of each bar between zero and its value, along the scale: from the geometry, without strokes.
        const bars = [...el.querySelectorAll('.void-bar-chart-series')].map((g) =>
          [...g.querySelectorAll<SVGGraphicsElement>('.void-bar-chart-bar')].map((bar) => {
            const all = [bar, bar.parentElement!.querySelector<SVGGraphicsElement>(':scope > .void-bar-chart-cap')].filter((e) => e !== null).map((e) => e!.getBBox());
            const from = Math.min(...all.map((b) => (horizontal ? b.x : b.y)));
            const to = Math.max(...all.map((b) => (horizontal ? b.x + b.width : b.y + b.height)));
            return { from: from - zero, to: to - zero };
          }));
        return { bars, legend: [...el.querySelectorAll('.void-bar-chart-legend-item')].map((e) => e.textContent!.trim()), values: [...el.querySelectorAll('.void-bar-chart-values text')].map((e) => e.textContent) };
      }, [id, horizontal] as const);
      expect(out.legend, id).toEqual(['Net', 'Forecast']);
      expect(out.values, id).toEqual(GROUPED.series.flatMap((s) => s.values.map(String)));
      // One scale for all, from the longest bar.
      const longest = out.bars[0]![0]!;
      const unit = (longest.to - longest.from) / 40;
      GROUPED.series.forEach((s, si) => s.values.forEach((v, bi) => {
        const { from, to } = out.bars[si]![bi]!;
        const name = `${id}: ${s.name} ${v}`;
        const [near, far] = (v > 0) === horizontal ? [from, to] : [to, from];
        expect(Math.abs(near), `${name} stands on zero`).toBeLessThan(0.1);
        expect(Math.abs(far), `${name} is as long as its value`).toBeCloseTo(v === 0 ? 0 : Math.max(1, Math.abs(v) * unit), 0);
        if (v !== 0) expect(Math.sign(far), `${name} is on its side of zero`).toBe((v > 0) === horizontal ? 1 : -1);
      }));
    }
  }
});

test('a bar is flat on the zero line and rounded at its far end only, however short', async ({ page }) => {
  for (const orientation of ['vertical', 'horizontal']) {
    const id = `flat-${orientation}`;
    await add(page, 'void-bar-chart', id, { labels: ['a', 'b', 'c', 'd'], series: [{ name: 'A', values: [100, 1, -1, -60] }] }, 400, { orientation });
    const inside = await page.locator(`#${id} .void-bar-chart-bar`).evaluateAll((bars, horizontal) => {
      const zero = Number(bars[0]!.closest('svg')!.querySelector('.void-bar-chart-baseline')!.getAttribute(horizontal ? 'x1' : 'y1'));
      return bars.map((bar) => {
        const path = bar as SVGGeometryElement;
        const b = path.getBBox();
        const svg = path.ownerSVGElement!;
        const at = (along: number, across: number) => {
          const p = svg.createSVGPoint();
          [p.x, p.y] = horizontal ? [along, across] : [across, along];
          return path.isPointInFill(p);
        };
        const [near, far] = horizontal ? (b.x + b.width / 2 > zero ? [b.x, b.x + b.width] : [b.x + b.width, b.x]) : b.y + b.height / 2 < zero ? [b.y + b.height, b.y] : [b.y, b.y + b.height];
        const step = Math.sign(far - near) * 0.05;
        const [a, z] = horizontal ? [b.y, b.y + b.height] : [b.x, b.x + b.width];
        return { base: [at(near + step, a + 0.05), at(near + step, z - 0.05)], end: [at(far - step, a + 0.05), at(far - step, z - 0.05)] };
      });
    }, orientation === 'horizontal');
    for (const bar of inside) expect(bar, orientation).toEqual({ base: [true, true], end: [false, false] });
  }
});

test('HorizontalBarLabelsFit', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const labels = ['Requests answered from the cache', 'Requests refused by the rate limit', 'Requests retried', 'طلبات من ذاكرة التخزين المؤقت', 'DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD', 'x'];
  for (const dir of ['ltr', 'rtl']) {
    await page.evaluate((dir) => document.documentElement.setAttribute('dir', dir), dir);
    for (const variant of VARIANTS) {
      for (const [kind, series] of Object.entries({
        one: [{ name: 'A', values: [123456789, 98765432, -45678901, 1234.5, 0, 12] }],
        grouped: ['A', 'B', 'C', 'D'].map((name, i) => ({ name, values: labels.map((_, k) => 123456789 / (i + k + 1)) })),
      })) {
        const id = `fit-${dir}-${variant}-${kind}`;
        await add(page, 'void-bar-chart', id, { labels, series }, 342, { variant, orientation: 'horizontal' });
        const [svg] = await boxes(page, `#${id} svg`);
        const names = await boxes(page, `#${id} .void-bar-chart-x-axis text`);
        const values = await boxes(page, `#${id} .void-bar-chart-values text`);
        expect(names).toHaveLength(6);
        expect(values).toHaveLength(6 * series.length);
        // A line of text is higher than its characters: neighbours may share a little of that.
        expect(overlaps([...names, ...values], 3), id).toEqual([]);
        for (const t of [...names, ...values]) {
          expect(t.left, `${id} ${t.text}`).toBeGreaterThanOrEqual(svg!.left - 0.5);
          // A text that ends at the edge has a box that is rounded up, by more than half a pixel in some fonts.
          expect(t.right, `${id} ${t.text}`).toBeLessThanOrEqual(svg!.right + 1);
        }
        const bars = await boxes(page, `#${id} :is(.void-bar-chart-bar, .void-bar-chart-track, .void-bar-chart-rest)`);
        const left = Math.min(...bars.filter((b) => b.right > b.left).map((b) => b.left));
        const right = Math.max(...bars.map((b) => b.right));
        for (const t of names) expect(t.right, `${id} ${t.text}`).toBeLessThanOrEqual(left);
        for (const t of values) expect(t.left, `${id} ${t.text}`).toBeGreaterThanOrEqual(right);
        // And enough is left to compare the bars.
        expect(right - left, id).toBeGreaterThan(100);
      }
    }
  }
  await expect(page.locator('#fit-ltr-filled-one .void-bar-chart-x-axis text').last()).toHaveText('x');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

const CHARTS = [
  { name: 'upright bars', tag: 'void-bar-chart', attrs: {}, data: GROUPED, count: 5 },
  { name: 'bars on their side', tag: 'void-bar-chart', attrs: { orientation: 'horizontal' }, data: GROUPED, count: 5 },
  { name: 'donut', tag: 'void-donut-chart', attrs: {}, data: SEGMENTS, count: 5 },
] as const;

const names = (tag: string) => (tag === 'void-bar-chart' ? STATIONS : SEGMENTS.segments.map((s) => s.name));
/** Where the name of what is read is shown. */
const shown = (page: Page, tag: string) => page.locator(tag === 'void-bar-chart' ? '#c .void-bar-chart-tooltip-label' : '#c [data-reading] .void-donut-chart-word');
const startsWith = (name: string) => new RegExp(`^${name}`);

/** A place on the group or segment `index`, away from its middle. */
const place = (page: Page, index: number) =>
  page.evaluate((index) => {
    const el = document.getElementById('c')!;
    const svg = el.querySelector('svg')!.getBoundingClientRect();
    if (el.localName === 'void-donut-chart') {
      const values = (el as any).data.segments.map((s: { value: number }) => s.value) as number[];
      const total = values.reduce((a, b) => a + b, 0);
      const angle = ((values.slice(0, index).reduce((a, b) => a + b, 0) + values[index]! * 0.4) / total) * 2 * Math.PI;
      return { x: svg.left + svg.width * (0.5 + 0.43 * Math.sin(angle)), y: svg.top + svg.height * (0.5 - 0.43 * Math.cos(angle)) };
    }
    const bar = el.querySelectorAll('.void-bar-chart-series')[0]!.querySelectorAll('.void-bar-chart-bar')[index]!.getBoundingClientRect();
    return el.getAttribute('orientation') === 'horizontal'
      ? { x: svg.left + svg.width / 2, y: bar.top + bar.height / 2 }
      : { x: bar.left + bar.width / 2, y: svg.top + svg.height / 2 };
  }, index);

test.describe('ReadASegmentOrBarWithMouseTouchAndKeyboard', () => {
  for (const { name, tag, attrs, data } of CHARTS) {
    test(`${name}: mouse`, async ({ page }) => {
      await add(page, tag, 'c', data, 600, attrs);
      await page.locator('#c').scrollIntoViewIfNeeded();
      for (const i of [0, 2, 1]) {
        const at = await place(page, i);
        await page.mouse.move(at.x, at.y);
        await expect(shown(page, tag)).toHaveText(startsWith(names(tag)[i]!));
      }
      if (tag === 'void-bar-chart') await expect(page.locator('#c .void-bar-chart-tooltip-value')).toHaveText(['-25', '18']);
      else await expect(page.locator('#c .void-donut-chart-total')).toHaveText('2.3k');
      await expect(page.locator('#c [data-dim]').first()).toBeAttached();
      await page.mouse.move(2, 2);
      await expect(shown(page, tag)).toHaveCount(0);
      await expect(page.locator('#c [data-dim]')).toHaveCount(0);
      if (tag === 'void-donut-chart') {
        await page.locator('#c .void-donut-chart-row').nth(4).hover();
        await expect(shown(page, tag)).toHaveText('None 0%');
      }
    });

    test(`${name}: keyboard`, async ({ page }) => {
      await add(page, tag, 'c', data, 600, attrs);
      await page.evaluate(() => {
        document.getElementById('c')!.insertAdjacentHTML('beforebegin', '<button id="before">Before</button>');
        document.getElementById('c')!.insertAdjacentHTML('afterend', '<button id="after">After</button>');
        document.getElementById('before')!.focus();
      });
      // Safari's Tab skips elements that are not fields unless a setting is on; Alt+Tab visits all of them.
      const tab = test.info().project.name.includes('webkit') ? 'Alt+Tab' : 'Tab';
      await page.keyboard.press(tab);
      await expect(page.locator('#c svg')).toBeFocused();
      expect(await page.locator('#c svg').evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
      await expect(shown(page, tag)).toHaveText(startsWith(names(tag)[4]!));
      // Down the page is on to the next one where they are below each other.
      const down = name === 'upright bars' ? -1 : 1;
      let at = 4;
      for (const [key, to] of [['Home', 0], ['ArrowRight', 1], ['ArrowRight', 2], ['ArrowLeft', 1], ['ArrowDown', 1 + down], ['ArrowUp', 1], ['End', 4], ['ArrowRight', 4]] as const) {
        await page.keyboard.press(key);
        at = to;
        await expect(shown(page, tag), key).toHaveText(startsWith(names(tag)[at]!));
        await expect(page.locator('#c svg')).toHaveAttribute('aria-valuenow', String(at + 1));
      }
      await page.keyboard.press('Escape');
      await expect(shown(page, tag)).toHaveCount(0);
      await page.keyboard.press(tab);
      await expect(page.locator('#after')).toBeFocused();
    });

    test(`${name}: screen readers`, async ({ page }) => {
      await add(page, tag, 'c', data, 600, { ...attrs, 'aria-label': 'Throughput' });
      const slider = page.getByRole('slider', { name: 'Throughput' });
      await expect(slider).toHaveCount(1);
      await slider.focus();
      await page.keyboard.press('Home');
      await expect(slider).toHaveAttribute('aria-valuetext', tag === 'void-bar-chart' ? 'Svalbard, Net 40, Forecast -12' : 'Search, 4,820, 53%');
      const tree = await page.locator('#c').ariaSnapshot();
      expect(tree).toContain('slider "Throughput"');
      expect(tree).toContain('table "Throughput"');
      // The words of the legend, the list, the middle and the box are not read as loose text.
      const text = await page.locator('#c').evaluate((el) => {
        const loose: string[] = [];
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) if (walk.currentNode.textContent!.trim() && !walk.currentNode.parentElement!.closest('[aria-hidden="true"], table')) loose.push(walk.currentNode.textContent!);
        return loose;
      });
      expect(text).toEqual([]);
    });

    test.describe('touch', () => {
      test.use({ hasTouch: true });
      test(`${name}: a tap shows it until something else is touched`, async ({ page }) => {
        await add(page, tag, 'c', data, 342, attrs);
        await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<p id="elsewhere">Elsewhere</p>'));
        await page.locator('#c').scrollIntoViewIfNeeded();
        for (const i of [1, 2]) {
          const at = await place(page, i);
          await page.touchscreen.tap(at.x, at.y);
          await expect(shown(page, tag)).toHaveText(startsWith(names(tag)[i]!));
        }
        await page.locator('#elsewhere').tap();
        await expect(shown(page, tag)).toHaveCount(0);
      });
    });
  }

  test('the box with the values stays inside the chart', async ({ page }) => {
    for (const orientation of ['vertical', 'horizontal']) {
      await add(page, 'void-bar-chart', orientation, { labels: ['Requests answered from the cache', 'b', 'c', 'd'], series: ['Requests answered from the cache', 'Requests refused by the rate limit'].map((name) => ({ name, values: [1234.5, 20, -400, 7] })) }, 342, { orientation });
      await page.locator(`#${orientation} svg`).focus();
      for (const key of ['Home', 'ArrowRight', 'ArrowRight', 'End']) {
        await page.keyboard.press(key);
        await settle(page);
        const [svg] = await boxes(page, `#${orientation} svg`);
        const [box] = await boxes(page, `#${orientation} .void-bar-chart-tooltip-bg`);
        const texts = await boxes(page, `#${orientation} .void-bar-chart-hover text`);
        expect(overlaps(texts), `${orientation} ${key}`).toEqual([]);
        for (const t of [box!, ...texts]) {
          expect(t.left).toBeGreaterThanOrEqual(svg!.left - 0.5);
          expect(t.right).toBeLessThanOrEqual(svg!.right + 0.5);
        }
      }
    }
  });
});

const SHIPPED = JSON.parse(readFileSync(new URL('../../../packages/theme/dist/exports.json', import.meta.url), 'utf8')) as { themes: string[]; skins: string[] };

/** What carries a value below 3:1, text below 4.5:1, and the smallest text, from computed colours. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const rgb = (colour: string, under: number[] = [0, 0, 0]): number[] => {
      ctx.fillStyle = `rgb(${under.join(' ')})`;
      ctx.fillRect(0, 0, 1, 1);
      ctx.fillStyle = colour;
      ctx.fillRect(0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const luminance = (c: number[]) => {
      const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const ratio = (a: number[], b: number[]) => {
      const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
      return (x! + 0.05) / (y! + 0.05);
    };
    const behind = rgb(getComputedStyle(document.body).backgroundColor);
    const problems = new Set<string>();
    let size = Infinity;
    for (const chart of document.querySelectorAll('.look')) {
      for (const el of chart.querySelectorAll<Element>('svg text, .void-bar-chart-legend-item, .void-donut-chart-row > :not(i), .void-donut-chart-center > *, .void-donut-chart-labels span')) {
        const s = getComputedStyle(el);
        const r = ratio(rgb(el instanceof SVGElement ? s.fill : s.color, behind), behind);
        if (r < 4.5) problems.add(`${chart.id}: text ${el.getAttribute('class') ?? el.parentElement!.getAttribute('class')} ${r.toFixed(2)}`);
        size = Math.min(size, parseFloat(s.fontSize));
      }
      for (const el of chart.querySelectorAll('.void-bar-chart-bar, .void-bar-chart-cap, .void-donut-chart-segment')) {
        const s = getComputedStyle(el);
        const paint = s.stroke === 'none' ? s.fill : s.stroke;
        const r = ratio(rgb(paint, behind), behind);
        if (r < 3) problems.add(`${chart.id}: ${el.getAttribute('class')} ${paint} ${r.toFixed(2)}`);
      }
    }
    return { problems: [...problems], size };
  });

test('ThemeExtremes: every shipped look, dark and light, keeps contrast and text size', async ({ page }) => {
  test.slow();
  const looks = [{}, ...SHIPPED.themes.map((t) => ({ 'data-void-theme': t })), ...SHIPPED.skins.map((s) => ({ 'data-void-skin': s }))] as Array<Record<string, string>>;
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important }' });
  for (const [kind, list] of [['themes', SHIPPED.themes], ['skins', SHIPPED.skins]] as const) {
    for (const name of list) await page.addStyleTag({ content: readFileSync(new URL(`../../../packages/theme/dist/${kind}/${name}.css`, import.meta.url), 'utf8') });
  }
  const six = Array.from({ length: 6 }, (_, i) => ({ name: `Series ${i + 1}`, value: i + 3, values: [i + 1, 9 - i] }));
  for (const variant of VARIANTS) {
    for (const orientation of ['vertical', 'horizontal']) await add(page, 'void-bar-chart', `${variant}-${orientation}`, { labels: ['One', 'Two'], series: six }, 600, { variant, orientation, 'show-value': '', class: 'look' });
    await add(page, 'void-donut-chart', `donut-${variant}`, { segments: six }, 150, { variant, 'show-total': '', 'show-value': '', class: 'look' });
  }
  for (const look of looks) {
    for (const scheme of ['dark', 'light']) {
      await page.evaluate(([look, scheme]) => {
        const root = document.documentElement;
        for (const name of ['data-void-theme', 'data-void-skin']) root.removeAttribute(name);
        for (const [name, value] of Object.entries(look)) root.setAttribute(name, value);
        root.setAttribute('data-theme', scheme);
      }, [look, scheme] as const);
      await settle(page);
      const { problems, size } = await measure(page);
      expect.soft(problems, `${JSON.stringify(look)} ${scheme}`).toEqual([]);
      expect.soft(size, `${JSON.stringify(look)} ${scheme}: smallest text`).toBeGreaterThanOrEqual(11);
    }
  }
});

test('ThemeExtremes: sharp corners give square bars', async ({ page }) => {
  await page.evaluate(() => document.documentElement.style.setProperty('--void-radius-base', '0px'));
  for (const orientation of ['vertical', 'horizontal']) {
    await add(page, 'void-bar-chart', orientation, GROUPED, 342, { orientation });
    await expect(page.locator(`#${orientation} .void-bar-chart-bar`).first()).not.toHaveAttribute('d', /Q/);
  }
});
