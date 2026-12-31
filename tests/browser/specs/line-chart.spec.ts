// SPDX-License-Identifier: MIT
//
// The look of <void-line-chart> and reading its points, measured on what is drawn.
import { readFileSync } from 'node:fs';
import { test, expect, load, settle, type Page } from '../helpers/test';

interface Data { labels?: string[]; series: Array<{ name: string; values: number[] }> }

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TWO: Data = {
  labels: DAYS,
  series: [{ name: 'Downlink', values: [3.1, 3.8, 3.4, 4.6, 5.2, 4.9, 4.4] }, { name: 'Uplink', values: [1.2, 1.5, 1.1, 1.9, 2.2, 1.8, 1.6] }],
};
const LONG = ['Requests answered from the cache', 'Requests sent to the origin server', 'Requests refused by the rate limit', 'Requests that timed out at the edge', 'Requests retried after a failure', 'Requests dropped during maintenance'];

test.beforeEach(async ({ page }) => load(page, '/charts'));

/** Adds a chart `width` wide, without its entrance, and waits until it is drawn for that width. */
async function add(page: Page, id: string, data: Data, width = 600, attrs: Record<string, string> = {}): Promise<void> {
  await page.evaluate(([id, data, width, attrs]) => {
    const el = document.createElement('void-line-chart') as HTMLElement & { data: unknown };
    el.id = id;
    for (const [name, value] of Object.entries({ 'aria-label': 'Throughput', ...attrs })) el.setAttribute(name, value);
    el.style.cssText = `width: ${width}px; --void-anim-scale: 0`;
    el.data = data;
    document.body.append(el);
  }, [id, data, width, attrs] as const);
  await expect.poll(() => page.evaluate((id) => (document.querySelector(`#${id} svg`) as SVGSVGElement).viewBox.baseVal.width, id)).toBeCloseTo(width, 0);
  await settle(page);
}

const boxes = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((els) => els.map((el) => {
    // Firefox's rectangle of an SVG text is a pixel larger on every side; its box is not. The drawing is not scaled.
    const text = el instanceof SVGTextElement ? el : null;
    const b = text?.getBBox();
    const m = text?.getScreenCTM();
    const { left, right, top, bottom, width, height } = b && m ? new DOMRect(b.x + m.e, b.y + m.f, b.width, b.height) : el.getBoundingClientRect();
    return { text: el.textContent!.trim(), left, right, top, bottom, width, height };
  }));

/**
 * The boxes of SVG texts, from the top to the bottom of what is drawn. A text's own box has the font's empty space above
 * and below its characters, as much as the font asks for, so the boxes of two labels can overlap where nothing touches.
 */
const inked = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((els) => {
    const context = document.createElement('canvas').getContext('2d')!;
    return els.map((el) => {
      const text = el as SVGTextElement;
      const s = getComputedStyle(text);
      context.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      const ink = context.measureText(text.textContent!);
      const b = text.getBBox();
      const m = text.getScreenCTM()!;
      const baseline = text.getStartPositionOfChar(0).y + m.f;
      return {
        text: text.textContent!.trim(), left: b.x + m.e, right: b.x + b.width + m.e,
        top: baseline - ink.actualBoundingBoxAscent, bottom: baseline + ink.actualBoundingBoxDescent,
      };
    });
  });

/** Pairs of boxes that overlap by more than a rounding error. */
const overlaps = (list: Array<{ text: string; left: number; right: number; top: number; bottom: number }>, slack = 0.5) =>
  list.flatMap((a, i) => list.slice(i + 1)
    .filter((b) => a.left < b.right - slack && b.left < a.right - slack && a.top < b.bottom - slack && b.top < a.bottom - slack)
    .map((b) => `${a.text} / ${b.text}`));

test('ChartScaleFitsData', async ({ page }) => {
  const cases: Record<string, number[]> = {
    whole: [1, 3, 2, 5], fraction: [5.2, 1.1, 3.4], small: [0.0042, 0.0013], large: [41000, 12000, 33000], equal: [7, 7, 7], negative: [-3, -8, -5], mixed: [-40, 100, 20],
  };
  for (const [name, values] of Object.entries(cases)) {
    for (const height of ['220', '120']) {
      const id = `scale-${name}-${height}`;
      await add(page, id, { series: [{ name: 'A', values }] }, 400, { height });
      const share = await page.evaluate(([id, values]) => {
        const lines = [...document.querySelectorAll(`#${id} .void-line-chart-grid line`)].map((l) => Number(l.getAttribute('y1')));
        const zero = Number(document.querySelector(`#${id} .void-line-chart-zero`)!.getAttribute('y1'));
        const line = document.querySelector<SVGPathElement>(`#${id} .void-line-chart-line`)!.getBBox();
        const svg = document.querySelector(`#${id} svg`) as SVGSVGElement;
        const plot = svg.viewBox.baseVal.height - 48;
        const top = Math.min(line.y, zero);
        const bottom = Math.max(line.y + line.height, zero);
        return { data: (bottom - top) / plot, inside: top >= 16 - 0.1 && bottom <= 16 + plot + 0.1, lines: lines.length, n: values.length };
      }, [id, values] as const);
      expect(share.data, id).toBeGreaterThanOrEqual(0.6);
      expect(share.inside, id).toBe(true);
      expect(share.lines, id).toBeGreaterThan(1);
    }
  }
  await expect(page.locator('#scale-fraction-220 .void-line-chart-y-axis text')).toHaveText(['0', '2', '4', '6']);
});

test('EverySeriesIsNamed', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await add(page, 'six', { labels: DAYS, series: LONG.map((name, i) => ({ name, values: DAYS.map((_, k) => i + k) })) }, 342);
  await expect(page.locator('#six .void-line-chart-legend-item')).toHaveText(LONG);
  const items = await boxes(page, '#six .void-line-chart-legend-item');
  const svg = (await boxes(page, '#six svg'))[0]!;
  expect(overlaps(items)).toEqual([]);
  for (const item of items) {
    expect(item.left).toBeGreaterThanOrEqual(svg.left - 0.5);
    expect(item.right).toBeLessThanOrEqual(svg.right + 0.5);
    expect(item.bottom).toBeLessThanOrEqual(svg.top + 0.5);
  }
  // Each has the colour of its line.
  const colours = await page.evaluate(() => {
    const read = (selector: string, prop: 'stroke' | 'borderTopColor') => [...document.querySelectorAll(`#six ${selector}`)].map((el) => getComputedStyle(el)[prop]);
    return { lines: read('.void-line-chart-line', 'stroke'), keys: read('.void-line-chart-legend-item i', 'borderTopColor') };
  });
  expect(colours.keys).toEqual(colours.lines);
  expect(new Set(colours.keys).size).toBe(6);

  await add(page, 'two', TWO, 342);
  await expect(page.locator('#two .void-line-chart-legend-item')).toHaveText(['Downlink', 'Uplink']);
  // With its legend on one line the chart is as high as it says.
  expect((await boxes(page, '#two'))[0]!.height).toBeCloseTo(220, 0);
  await add(page, 'one', { series: [TWO.series[0]!] }, 342);
  await expect(page.locator('#one .void-line-chart-legend')).toHaveCount(0);
  await add(page, 'hidden', TWO, 342, { 'hide-legend': '' });
  await expect(page.locator('#hidden .void-line-chart-legend')).toHaveCount(0);
});

test('the legend and the drawing share a container that is lower than the chart', async ({ page }) => {
  await add(page, 'low', TWO, 342);
  await page.evaluate(() => (document.getElementById('low')!.style.height = '150px'));
  await expect.poll(async () => (await boxes(page, '#low svg'))[0]!.height).toBeCloseTo(122, 0);
  await settle(page);
  const host = (await boxes(page, '#low'))[0]!;
  for (const t of await boxes(page, '#low svg text')) expect(t.bottom).toBeLessThanOrEqual(host.bottom + 0.5);
});

test('LatestValuesDoNotOverlap', async ({ page }) => {
  const ends: Record<string, number[]> = { two: [41, 42], three: [40, 41, 42], same: [30, 30, 30], floor: [0, 0.4, 0.8], top: [100, 99, 98] };
  for (const [name, last] of Object.entries(ends)) {
    for (const width of [342, 700]) {
      const id = `ends-${name}-${width}`;
      await add(page, id, { labels: ['a', 'b', 'c'], series: last.map((v, i) => ({ name: `S${i}`, values: [100, 20 * i, v] })) }, width);
      const labels = await boxes(page, `#${id} .void-line-chart-latest text`);
      expect(labels.map((l) => l.text)).toEqual(last.map(String));
      expect(overlaps(labels), id).toEqual([]);
      const svg = (await boxes(page, `#${id} svg`))[0]!;
      const dots = await boxes(page, `#${id} .void-line-chart-latest circle`);
      const axis = await boxes(page, `#${id} .void-line-chart-x-axis text`);
      expect(dots).toHaveLength(last.length);
      for (const l of labels) {
        expect(l.right, id).toBeLessThanOrEqual(svg.right + 0.5);
        for (const d of dots) expect(l.left, id).toBeGreaterThanOrEqual(d.right);
      }
      expect(overlaps([...labels, ...axis]), id).toEqual([]);
    }
  }
  await add(page, 'off', TWO, 342, { 'hide-latest': '' });
  await expect(page.locator('#off .void-line-chart-latest > *')).toHaveCount(0);
});

test('CurveStaysWithinItsPoints', async ({ page }) => {
  const values = [0, 0, 100, 3, 96, 96, 0, 50, 49, 51, 0];
  for (const interpolation of ['linear', 'step']) {
    const id = `curve-${interpolation}`;
    await add(page, id, { series: [{ name: 'A', values }] }, 600, { interpolation, 'show-value': '' });
    const out = await page.evaluate((id) => {
      const path = document.querySelector<SVGPathElement>(`#${id} .void-line-chart-line`)!;
      // A printed value is 8px above its point.
      const points = [...document.querySelectorAll(`#${id} .void-line-chart-values text`)].map((t) => ({ x: Number(t.getAttribute('x')), y: Number(t.getAttribute('y')) + 8 }));
      const length = path.getTotalLength();
      let past = 0;
      for (let i = 0; i <= 1500; i++) {
        const p = path.getPointAtLength((length * i) / 1500);
        // The points this place lies between; at a point itself, that one and both beside it.
        const ys = points.filter((q, k) => (points[k + 1]?.x ?? q.x) >= p.x - 0.5 && (points[k - 1]?.x ?? q.x) <= p.x + 0.5).map((q) => q.y);
        past = Math.max(past, Math.min(...ys) - p.y, p.y - Math.max(...ys));
      }
      return { past, curved: path.getAttribute('d')!.includes('C') };
    }, id);
    expect(out.curved).toBe(interpolation === 'linear');
    expect(out.past, interpolation).toBeLessThan(0.1);
  }
});

const title = (page: Page) => page.locator('#c .void-line-chart-tooltip-label');

/** The middle of the drawing's height, at the point `index` of `count`. */
async function pointAt(page: Page, index: number): Promise<{ x: number; y: number }> {
  return page.evaluate((index) => {
    const line = document.querySelector<SVGPathElement>('#c .void-line-chart-line')!;
    const box = line.getBBox();
    const m = line.getScreenCTM()!;
    const svg = document.querySelector('#c svg')!.getBoundingClientRect();
    return { x: (box.x + (box.width * index) / 6) * m.a + m.e, y: svg.top + svg.height / 2 };
  }, index);
}

test.describe('ReadAPointWithMouseTouchAndKeyboard', () => {
  test('mouse', async ({ page }) => {
    await add(page, 'c', TWO);
    await page.locator('#c').scrollIntoViewIfNeeded();
    for (const i of [0, 3, 6]) {
      const at = await pointAt(page, i);
      await page.mouse.move(at.x + (i === 6 ? -4 : 4), at.y);
      await expect(title(page)).toHaveText(DAYS[i]!);
      await expect(page.locator('#c .void-line-chart-tooltip-value')).toHaveText(TWO.series.map((s) => String(s.values[i])));
    }
    await page.mouse.move(2, 2);
    await expect(title(page)).toHaveCount(0);
  });

  test('keyboard: one tab stop, arrow keys, Home, End and Escape', async ({ page }) => {
    await add(page, 'c', TWO);
    await page.evaluate(() => {
      document.getElementById('c')!.insertAdjacentHTML('beforebegin', '<button id="before">Before</button>');
      document.getElementById('c')!.insertAdjacentHTML('afterend', '<button id="after">After</button>');
      document.getElementById('before')!.focus();
    });
    // Safari's Tab skips elements that are not fields unless a setting is on; Alt+Tab visits all of them.
    const tab = test.info().project.name.includes('webkit') ? 'Alt+Tab' : 'Tab';
    await page.keyboard.press(tab);
    await expect(page.locator('#c svg')).toBeFocused();
    await expect(title(page)).toHaveText('Sun');
    expect(await page.locator('#c svg').evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
    for (const [key, day] of [['ArrowLeft', 'Sat'], ['ArrowLeft', 'Fri'], ['ArrowRight', 'Sat'], ['Home', 'Mon'], ['ArrowLeft', 'Mon'], ['ArrowUp', 'Tue'], ['ArrowDown', 'Mon'], ['End', 'Sun'], ['ArrowRight', 'Sun']] as const) {
      await page.keyboard.press(key);
      await expect(title(page), key).toHaveText(day);
    }
    await page.keyboard.press('Escape');
    await expect(title(page)).toHaveCount(0);
    await page.keyboard.press(tab);
    await expect(page.locator('#after')).toBeFocused();
    await expect(title(page)).toHaveCount(0);
  });

  test('screen readers: a slider that says the point, and the table', async ({ page }) => {
    await add(page, 'c', TWO);
    const slider = page.getByRole('slider', { name: 'Throughput' });
    await expect(slider).toHaveCount(1);
    await expect(slider).toHaveAttribute('aria-valuetext', 'Sun, Downlink 4.4, Uplink 1.6');
    await slider.focus();
    await page.keyboard.press('Home');
    await expect(slider).toHaveAttribute('aria-valuenow', '1');
    await expect(slider).toHaveAttribute('aria-valuetext', 'Mon, Downlink 3.1, Uplink 1.2');
    const tree = await page.locator('#c').ariaSnapshot();
    expect(tree).toContain('slider "Throughput"');
    expect(tree).toContain('table "Throughput"');
    // The words of the legend, the axes and the box are not read as loose text.
    const text = await page.locator('#c').evaluate((el) => {
      const loose: string[] = [];
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) if (walk.currentNode.textContent!.trim() && !walk.currentNode.parentElement!.closest('[aria-hidden="true"], table')) loose.push(walk.currentNode.textContent!);
      return loose;
    });
    expect(text).toEqual([]);
  });

  test('Escape closes a dialog only when no values are shown', async ({ page }) => {
    await page.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend', '<void-dialog id="d"><void-dialog-title>Chart</void-dialog-title><void-dialog-body><div id="slot"></div></void-dialog-body></void-dialog>');
      (document.getElementById('d') as any).open = true;
    });
    await settle(page);
    await add(page, 'c', TWO, 300);
    await page.evaluate(() => document.getElementById('slot')!.append(document.getElementById('c')!));
    await settle(page);
    await page.locator('#c svg').focus();
    await page.keyboard.press('Home');
    await expect(title(page)).toHaveText('Mon');
    await page.keyboard.press('Escape');
    await expect(title(page)).toHaveCount(0);
    await expect(page.locator('#d')).toHaveAttribute('open', '');
    await page.keyboard.press('Escape');
    await expect(page.locator('#d')).not.toHaveAttribute('open', '');
  });

  test.describe('touch', () => {
    test.use({ hasTouch: true });
    test('a tap shows the point until something else is touched', async ({ page }) => {
      await add(page, 'c', TWO, 342);
      await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<p id="elsewhere">Elsewhere</p>'));
      await page.locator('#c').scrollIntoViewIfNeeded();
      const at = await pointAt(page, 2);
      await page.touchscreen.tap(at.x + 3, at.y);
      await expect(title(page)).toHaveText('Wed');
      const next = await pointAt(page, 5);
      await page.touchscreen.tap(next.x, next.y);
      await expect(title(page)).toHaveText('Sat');
      await page.locator('#elsewhere').tap();
      await expect(title(page)).toHaveCount(0);
    });
  });

  test('the box holds long names, inside the chart', async ({ page }) => {
    for (const width of [342, 900]) {
      await add(page, `long-${width}`, { labels: DAYS, series: LONG.map((name, i) => ({ name, values: DAYS.map((_, k) => 1234.5 * i + k) })) }, width);
      await page.locator(`#long-${width} svg`).focus();
      for (const key of ['Home', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'End']) {
        await page.keyboard.press(key);
        await settle(page);
        const box = (await boxes(page, `#long-${width} .void-line-chart-tooltip-bg`))[0]!;
        const svg = (await boxes(page, `#long-${width} svg`))[0]!;
        const texts = await boxes(page, `#long-${width} .void-line-chart-hover text`);
        expect(overlaps(texts), `${width} ${key}`).toEqual([]);
        for (const t of [box, ...texts]) {
          expect(t.left).toBeGreaterThanOrEqual(svg.left - 0.5);
          expect(t.right).toBeLessThanOrEqual(svg.right + 0.5);
        }
        for (const t of texts) expect(t.right).toBeLessThanOrEqual(box.right);
      }
      if (width === 900) await expect(page.locator('#long-900 .void-line-chart-tooltip-name')).toHaveText(LONG);
    }
  });
});

const SHIPPED = JSON.parse(readFileSync(new URL('../../../packages/theme/dist/exports.json', import.meta.url), 'utf8')) as { themes: string[]; skins: string[] };

/** Contrast of every text and line of the chart against what is behind it, and the smallest text, from computed colours. */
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
    const chart = document.getElementById('c')!;
    const page = rgb(getComputedStyle(document.body).backgroundColor);
    const tip = rgb(getComputedStyle(chart.querySelector('.void-line-chart-tooltip-bg')!).fill, page);
    const problems: string[] = [];
    let size = Infinity;
    for (const t of chart.querySelectorAll<Element>('svg text, .void-line-chart-legend-item')) {
      const s = getComputedStyle(t);
      const behind = t.closest('.void-line-chart-hover') ? tip : page;
      const r = ratio(rgb(t instanceof SVGElement ? s.fill : s.color, behind), behind);
      if (r < 4.5) problems.push(`text "${t.textContent!.trim()}" ${t.getAttribute('class') ?? t.parentElement!.getAttribute('class')} ${r.toFixed(2)}`);
      size = Math.min(size, parseFloat(s.fontSize));
    }
    for (const l of chart.querySelectorAll('.void-line-chart-line')) {
      const r = ratio(rgb(getComputedStyle(l).stroke, page), page);
      if (r < 3) problems.push(`line ${getComputedStyle(l).stroke} ${r.toFixed(2)}`);
    }
    return { problems, size };
  });

test('ThemeExtremes: every shipped look, dark and light, keeps contrast and text size', async ({ page }) => {
  test.slow();
  const looks = [{}, ...SHIPPED.themes.map((t) => ({ 'data-void-theme': t })), ...SHIPPED.skins.map((s) => ({ 'data-void-skin': s }))] as Array<Record<string, string>>;
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important }' });
  for (const [kind, names] of [['themes', SHIPPED.themes], ['skins', SHIPPED.skins]] as const) {
    for (const name of names) await page.addStyleTag({ content: readFileSync(new URL(`../../../packages/theme/dist/${kind}/${name}.css`, import.meta.url), 'utf8') });
  }
  await add(page, 'c', { labels: DAYS, series: LONG.map((name, i) => ({ name, values: DAYS.map((_, k) => i * 3 + k) })) }, 600, { 'show-value': '' });
  await page.locator('#c svg').focus();
  await page.keyboard.press('Home');
  await expect(title(page)).toHaveText('Mon');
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

test('ThemeExtremes: sharp corners, high density and right to left', async ({ page }) => {
  await page.evaluate(() => {
    const root = document.documentElement;
    root.setAttribute('dir', 'rtl');
    root.style.setProperty('--void-radius-base', '0px');
    root.style.setProperty('--void-density', '0.75');
  });
  await add(page, 'c', TWO, 342);
  await expect(page.locator('#c .void-line-chart-line').first()).not.toHaveAttribute('d', /C/);
  // The legend starts on the right; the drawing runs from the left as in every page, and so do its arrow keys.
  const host = (await boxes(page, '#c'))[0]!;
  const items = await boxes(page, '#c .void-line-chart-legend-item');
  expect(items[0]!.right).toBeCloseTo(host.right, 0);
  expect(items[1]!.right).toBeLessThan(items[0]!.left);
  const labels = await boxes(page, '#c .void-line-chart-x-axis text');
  expect(labels[0]!.left).toBeLessThan(labels.at(-1)!.left);
  await page.locator('#c svg').focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await expect(title(page)).toHaveText('Tue');
  const drawn = await inked(page, '#c :is(.void-line-chart-latest, .void-line-chart-x-axis, .void-line-chart-y-axis) text');
  expect(drawn.length).toBeGreaterThan(labels.length + 2);
  expect(overlaps(drawn)).toEqual([]);
  for (const t of drawn) {
    expect(t.left).toBeGreaterThanOrEqual(host.left - 0.5);
    expect(t.right).toBeLessThanOrEqual(host.right + 0.5);
  }
});
