// SPDX-License-Identifier: MIT
//
// Dates, times and numbers under upright bars and lines that do not fit flat: slanted, each with a point under what it
// belongs to. Measured on what is drawn.
import { test, expect, load, settle, type Page } from '../helpers/test';

type Tag = 'void-bar-chart' | 'void-line-chart';
const TAGS: Tag[] = ['void-bar-chart', 'void-line-chart'];

const days = (count: number, options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }, locale = 'en') =>
  Array.from({ length: count }, (_, i) => new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(new Date(Date.UTC(2027, 0, 1 - (count - 1 - i)))));
const iso = (count: number) => Array.from({ length: count }, (_, i) => new Date(Date.UTC(2026, 11, 30 - (count - 1 - i))).toISOString().slice(0, 10));
const HOURS = Array.from({ length: 24 }, (_, i) => `${i % 12 || 12}:00 ${i < 12 ? 'AM' : 'PM'}`);

test.beforeEach(async ({ page }) => load(page, '/charts'));

interface Options { width: number; height?: number; attrs?: Record<string, string>; style?: string; lang?: string; dir?: string; values?: number[][] }

async function add(page: Page, tag: Tag, id: string, labels: string[], { width, height = 220, attrs = {}, style = '', lang = 'en', dir = 'ltr', values }: Options): Promise<void> {
  await page.evaluate(([tag, id, labels, width, height, attrs, style, lang, dir, values]) => {
    const box = document.createElement('div');
    box.style.cssText = `width: ${width}px; ${style}`;
    box.lang = lang;
    box.dir = dir;
    const el = document.createElement(tag) as HTMLElement & { data: unknown };
    el.id = id;
    for (const [name, value] of Object.entries({ 'aria-label': id, height: String(height), ...attrs })) el.setAttribute(name, value);
    el.style.setProperty('--void-anim-scale', '0');
    el.data = { labels, series: (values ?? [labels.map((_, i) => 2940 + ((i * 731) % 5200))]).map((v, i) => ({ name: `S${i + 1}`, values: v })) };
    box.append(el);
    document.body.append(box);
  }, [tag, id, labels, width, height, attrs, style, lang, dir, values] as const);
  await expect.poll(() => page.evaluate((id) => (document.querySelector(`#${id} svg`) as SVGSVGElement).viewBox.baseVal.width, id)).toBeCloseTo(width, 0);
  await settle(page);
}

/** What is drawn, in the drawing's own pixels. Each label as the four corners of its turned box. */
const drawn = (page: Page, id: string) =>
  page.evaluate((id) => {
    const svg = document.querySelector(`#${id} svg`) as SVGSVGElement;
    const part = (name: string) => `[class$="-chart-${name}"]`;
    const texts = [...svg.querySelectorAll<SVGTextElement>(`${part('x-axis')} text`)];
    const lines = [...svg.querySelectorAll(`${part('grid')} line`)].map((l) => Number(l.getAttribute('y1')));
    return {
      width: svg.viewBox.baseVal.width,
      height: svg.viewBox.baseVal.height,
      host: document.getElementById(id)!.getBoundingClientRect().height,
      slanted: !!svg.querySelector('[data-slanted]'),
      bottom: Math.max(...lines),
      plot: Math.max(...lines) - 16,
      texts: texts.map((t) => t.textContent!),
      points: [...svg.querySelectorAll<SVGCircleElement>(part('x-point'))].map((c) => ({ x: c.cx.baseVal.value, y: c.cy.baseVal.value, r: c.r.baseVal.value })),
      boxes: texts.map((t) => {
        const b = t.getBBox();
        const turn = t.transform.baseVal.consolidate()?.matrix ?? svg.createSVGMatrix();
        return [[b.x, b.y], [b.x + b.width, b.y], [b.x + b.width, b.y + b.height], [b.x, b.y + b.height]].map(([x, y]) => {
          const p = new DOMPoint(x, y).matrixTransform(turn);
          return [p.x, p.y] as const;
        });
      }),
      bars: [...svg.querySelectorAll<SVGGraphicsElement>('.void-bar-chart-bar')].map((b) => b.getBBox()).map((b) => b.x + b.width / 2),
      line: svg.querySelector('.void-line-chart-line')?.getAttribute('d') ?? '',
      numbers: [...svg.querySelectorAll<SVGTextElement>(`${part('y-axis')} text`)].map((t) => t.getBBox()).map((b) => ({ top: b.y, bottom: b.y + b.height })),
    };
  }, id);
type Drawn = Awaited<ReturnType<typeof drawn>>;
type Corners = Drawn['boxes'][number];

/** Whether two turned boxes touch: there is no line between them along a side of either. */
function touch(a: Corners, b: Corners): boolean {
  return ![a, b].some((box) => [0, 1].some((side) => {
    const [dx, dy] = [box[side + 1]![0] - box[side]![0], box[side + 1]![1] - box[side]![1]];
    const along = (c: Corners) => c.map(([x, y]) => x * dx + y * dy);
    const tolerance = 0.5 * Math.hypot(dx, dy);
    return Math.max(...along(a)) <= Math.min(...along(b)) + tolerance || Math.max(...along(b)) <= Math.min(...along(a)) + tolerance;
  }));
}

function expectApart(d: Drawn, id: string): void {
  d.boxes.forEach((box, i) => {
    for (const [x, y] of box) {
      expect(x, `${id}: left of ${d.texts[i]}`).toBeGreaterThanOrEqual(-0.5);
      expect(x, `${id}: right of ${d.texts[i]}`).toBeLessThanOrEqual(d.width + 0.5);
      expect(y, `${id}: bottom of ${d.texts[i]}`).toBeLessThanOrEqual(d.height + 0.5);
    }
    d.boxes.slice(i + 1).forEach((other, k) => expect(touch(box, other), `${id}: ${d.texts[i]} and ${d.texts[i + 1 + k]}`).toBe(false));
  });
  d.numbers.forEach((a, i) => d.numbers.slice(i + 1).forEach((b) => expect(a.top >= b.bottom - 0.5 || b.top >= a.bottom - 0.5, `${id}: numbers apart`).toBe(true)));
}

/** Where each bar or point of the line is. */
const centres = (d: Drawn): number[] => (d.bars.length ? d.bars : [...d.line.matchAll(/(?:[ML]\s*|C[^MLC]*?[ ,])(-?[\d.]+)[ ,]+-?[\d.]+\s*(?=[MLC]|$)/g)].map((m) => Number(m[1])));

for (const tag of TAGS) {
  for (const [count, width, step] of [[30, 760, 2], [30, 390, 3], [90, 760, 4], [90, 390, 0]] as const) {
    test(`SlantedLabelsPointAtTheirBar: ${tag}, ${count} days at ${width}px`, async ({ page }) => {
      const labels = days(count);
      await add(page, tag, 'c', labels, { width });
      const d = await drawn(page, 'c');
      expect(d.slanted).toBe(true);
      expect(d.host).toBeCloseTo(220, 0);
      expect(d.points).toHaveLength(d.texts.length);
      const at = centres(d);
      expect(at).toHaveLength(count);
      // Counted from the last one, in one step.
      const every = count - 1 - labels.indexOf(d.texts.at(-2)!);
      if (step) expect(every).toBe(step);
      expect(d.texts).toEqual(labels.filter((_, i) => (count - 1 - i) % every === 0));
      d.points.forEach((point, i) => {
        expect(Math.abs(point.x - at[labels.indexOf(d.texts[i]!)]!), d.texts[i]).toBeLessThanOrEqual(0.5);
        expect(point.y - d.bottom).toBeCloseTo(9, 1);
        expect(point.r).toBe(2.5);
        // The middle of the text's end is 8px from the point, down to the left at 38 degrees.
        const [, topRight, bottomRight] = d.boxes[i]!;
        const end = [(topRight![0] + bottomRight![0]) / 2, (topRight![1] + bottomRight![1]) / 2];
        expect(Math.hypot(end[0]! - point.x, end[1]! - point.y), d.texts[i]).toBeGreaterThan(7.5);
        expect(Math.hypot(end[0]! - point.x, end[1]! - point.y), d.texts[i]).toBeLessThan(9);
        const [topLeft] = d.boxes[i]!;
        expect((Math.atan2(topLeft![1] - topRight![1], topRight![0] - topLeft![0]) * 180) / Math.PI).toBeCloseTo(38, 1);
        if (i > 0) expect(point.x - d.points[i - 1]!.x).toBeGreaterThanOrEqual(24);
      });
      expectApart(d, 'c');
    });
  }

  test(`SlantedLabelsDoNotTouch: ${tag}`, async ({ page }) => {
    const sets = { german: days(30, { day: 'numeric', month: 'short' }, 'de'), iso: iso(30), hours: HOURS };
    expect(sets.german).toContain('30. Dez.');
    for (const [name, labels] of Object.entries(sets)) {
      for (const width of [760, 390]) {
        for (const [size, style, height] of [['normal', '', 220], ['large', '--void-text-2xs: 24px', 220], ['large-high', '--void-text-2xs: 24px', 360]] as const) {
          const id = `${name}-${width}-${size}`;
          await add(page, tag, id, labels, { width, height, style, lang: name === 'german' ? 'de' : 'en' });
          const d = await drawn(page, id);
          // With large text a chart of the default height can be too low; where it is high enough they are slanted.
          if (size !== 'large') expect(d.slanted, id).toBe(true);
          if (d.slanted) expect(d.plot, id).toBeGreaterThanOrEqual(height / 2 - 1);
          expect(d.texts.length, id).toBeGreaterThan(1);
          expectApart(d, id);
        }
      }
    }
  });

  test(`LastDateIsAlwaysLabelled, and the first hour: ${tag}`, async ({ page }) => {
    for (const count of [14, 29, 30, 31, 90]) {
      await add(page, tag, `d${count}`, days(count), { width: 390 });
      const d = await drawn(page, `d${count}`);
      expect(d.slanted).toBe(true);
      expect(d.texts.at(-1)).toBe('Jan 1');
    }
    const counted = { hours: HOURS, weeks: Array.from({ length: 40 }, (_, i) => `Week ${i + 1}`), plain: Array.from({ length: 40 }, (_, i) => String((i + 1) * 1000)) };
    for (const [id, labels] of Object.entries(counted)) {
      await add(page, tag, id, labels, { width: 390 });
      const d = await drawn(page, id);
      expect(d.slanted, id).toBe(true);
      expect(d.texts[0], id).toBe(labels[0]);
    }
  });

  test(`labels stay flat where they fit, in a very low chart, and where they are names: ${tag}`, async ({ page }) => {
    await add(page, tag, 'week', days(7), { width: 760 });
    await add(page, tag, 'low', days(30), { width: 760, height: 90 });
    await add(page, tag, 'names', ['Svalbard', 'Kiruna', 'Punta Arenas', 'Hartebeesthoek', 'Troll'], { width: 320 });
    const week = await drawn(page, 'week');
    expect(week.texts).toEqual(days(7));
    for (const id of ['week', 'low', 'names']) {
      const d = await drawn(page, id);
      expect(d.slanted, id).toBe(false);
      expect(d.points, id).toEqual([]);
      expect(d.texts.length, id).toBeGreaterThan(1);
      expectApart(d, id);
    }
  });

  test(`labels the author thinned out are counted without the empty ones: ${tag}`, async ({ page }) => {
    const labels = days(60).map((day, i) => (i % 5 === 4 ? day : ''));
    await add(page, tag, 'c', labels, { width: 390 });
    const d = await drawn(page, 'c');
    expect(d.slanted).toBe(true);
    expect(d.texts).toEqual(labels.filter((day) => day).filter((_, i) => i % 2 === 1));
  });

  test(`reading marks the label and its point, and nothing moves: ${tag}`, async ({ page }) => {
    const labels = days(30);
    await add(page, tag, 'c', labels, { width: 760, values: [labels.map((_, i) => 100 + i), labels.map((_, i) => 200 - i)] });
    const before = await drawn(page, 'c');
    const marked = () => page.evaluate(() => {
      const text = document.querySelector('#c text[data-active]');
      const point = document.querySelector('#c circle[data-active]');
      const rest = document.querySelector('#c [data-slanted] text:not([data-active])')!;
      const swatch = document.querySelector('#c [class$="-tooltip-swatch"]');
      return {
        text: text?.textContent ?? null,
        bolder: !!text && Number(getComputedStyle(text).fontWeight) > Number(getComputedStyle(rest).fontWeight) && getComputedStyle(text).fill !== getComputedStyle(rest).fill,
        sameColor: !!point && !!swatch && getComputedStyle(point).fill === getComputedStyle(swatch).fill,
        box: document.querySelector('#c [class$="-tooltip-label"]')?.textContent ?? null,
      };
    });
    const still = async () => {
      const d = await drawn(page, 'c');
      expect(d.points).toEqual(before.points);
      expect(d.bottom).toBe(before.bottom);
      d.boxes.forEach((box, i) => box.forEach(([x, y], k) => {
        expect(Math.abs(x - before.boxes[i]![k]![0]), d.texts[i]).toBeLessThanOrEqual(0.5);
        expect(Math.abs(y - before.boxes[i]![k]![1]), d.texts[i]).toBeLessThanOrEqual(0.5);
      }));
    };
    const svg = page.locator('#c svg');
    await svg.scrollIntoViewIfNeeded();
    const place = (await svg.boundingBox())!;
    const at = before.points[6]!;
    const pitch = (before.points[7]!.x - at.x) / 2;

    await page.mouse.move(place.x + at.x, place.y + 60);
    await settle(page);
    expect(await marked()).toEqual({ text: before.texts[6], bolder: true, sameColor: true, box: before.texts[6] });
    await still();
    // One without a label only has the box.
    await page.mouse.move(place.x + at.x + pitch, place.y + 60);
    await settle(page);
    expect(await marked()).toEqual({ text: null, bolder: false, sameColor: false, box: labels[labels.indexOf(before.texts[6]!) + 1] });
    await still();
    await page.mouse.move(0, 0);

    await svg.focus();
    await page.keyboard.press('End');
    await settle(page);
    expect(await marked()).toEqual({ text: 'Jan 1', bolder: true, sameColor: true, box: 'Jan 1' });
    await expect(svg).toHaveAttribute('aria-valuetext', /^Jan 1/);
    await page.keyboard.press('ArrowLeft');
    await settle(page);
    expect((await marked()).text).toBeNull();
    await page.keyboard.press('Escape');

    await svg.dispatchEvent('pointerdown', { pointerType: 'touch', clientX: place.x + at.x, clientY: place.y + 60, bubbles: true });
    await settle(page);
    expect((await marked()).text).toBe(before.texts[6]);
    await still();
  });

  test(`live data does not make the labels flicker between flat and slanted: ${tag}`, async ({ page }) => {
    const changes = await page.evaluate(async (tag) => {
      const day = (n: number) => new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 11, n)));
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      const box = document.createElement('div');
      document.body.append(box);
      const out: Record<string, number> = {};
      // Widths at which some of the windows fit flat and others do not; a window that moves on, and one that is cut after a day was added.
      for (const cut of [false, true]) {
        for (let width = 380; width <= 520; width += 20) {
          box.innerHTML = '';
          box.style.width = `${width}px`;
          const el = document.createElement(tag) as HTMLElement & { data: unknown; updateComplete: Promise<unknown> };
          el.style.setProperty('--void-anim-scale', '0');
          box.append(el);
          const show = (from: number, count: number) => {
            const labels = Array.from({ length: count }, (_, i) => day(from + i));
            el.data = { labels, series: [{ name: 'A', values: labels.map((_, i) => 100 + i) }] };
          };
          show(1, 8);
          for (let i = 0; i < 4; i++) await frame();
          let last: boolean | null = null;
          let changed = 0;
          const look = () => {
            const slanted = !!el.querySelector('[data-slanted]');
            if (last !== null && slanted !== last) changed++;
            last = slanted;
          };
          look();
          for (let from = 2; from < 50; from++) {
            if (cut) {
              show(from - 1, 9);
              await frame();
              look();
            }
            show(from, 8);
            await frame();
            look();
          }
          out[`${cut ? 'cut' : 'moved'} at ${width}px`] = changed;
        }
      }
      return out;
    }, tag);
    for (const [name, changed] of Object.entries(changes)) expect(changed, name).toBeLessThanOrEqual(1);
  });

  test(`point and label can be seen in forced colours: ${tag}`, async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'WebKit has no forced colours');
    await page.emulateMedia({ forcedColors: 'active' });
    await add(page, tag, 'c', days(30), { width: 760 });
    const fills = await page.evaluate(() => {
      const probe = document.body.appendChild(document.createElement('i'));
      probe.style.color = 'CanvasText';
      const fill = (s: string) => getComputedStyle(document.querySelector(`#c [data-slanted] ${s}`)!).fill;
      return { wanted: getComputedStyle(probe).color, point: fill('circle'), text: fill('text') };
    });
    expect(fills.point).toBe(fills.wanted);
    expect(fills.text).toBe(fills.wanted);
  });
}

test('a day under the zero line: the point is below the plot, and grouped bars share one', async ({ page }) => {
  const labels = days(30);
  await add(page, 'void-bar-chart', 'c', labels, { width: 760, values: [labels.map((_, i) => 50 - i * 4), labels.map((_, i) => i * 3)] });
  await add(page, 'void-bar-chart', 'values', labels, { width: 760, height: 300, attrs: { 'show-value': '' }, values: [labels.map((_, i) => 50 - i * 4)] });
  const d = await drawn(page, 'c');
  expect(d.points[0]!.y - d.bottom).toBeCloseTo(9, 1);
  d.points.forEach((point, i) => {
    const at = labels.indexOf(d.texts[i]!);
    expect(Math.abs(point.x - (d.bars[at]! + d.bars[at + 30]!) / 2)).toBeLessThanOrEqual(0.5);
  });
  expectApart(d, 'c');
  const values = await drawn(page, 'values');
  expect(values.slanted).toBe(true);
  const lowest = await page.evaluate(() => Math.max(...[...document.querySelectorAll<SVGTextElement>('#values .void-bar-chart-values text')].map((t) => t.getStartPositionOfChar(0).y)));
  expect(values.points[0]!.y - 2.5).toBeGreaterThan(lowest);
});

test('bars on their side keep their labels as they are', async ({ page }) => {
  await add(page, 'void-bar-chart', 'c', days(30), { width: 390, attrs: { orientation: 'horizontal' } });
  const d = await drawn(page, 'c');
  expect(d.slanted).toBe(false);
  expect(d.texts).toEqual(days(30));
});

/**
 * For each text, how far the middle of its number is to the right of the middle of its longest word, along its line.
 * By the rectangles of a range: WebKit gives the characters of an SVG text places in the order they are written in.
 */
const numberRightOfWord = (page: Page, selector: string) =>
  page.evaluate((selector) => [...document.querySelectorAll<SVGTextElement>(selector)].map((text) => {
    const turn = text.getAttribute('transform');
    text.removeAttribute('transform');
    const node = [...text.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim())!;
    const middle = (pattern: RegExp) => {
      const found = [...node.textContent!.matchAll(pattern)].sort((a, b) => b[0].length - a[0].length)[0]!;
      const range = document.createRange();
      range.setStart(node, found.index);
      range.setEnd(node, found.index + found[0].length);
      const box = range.getBoundingClientRect();
      return box.x + box.width / 2;
    };
    const right = middle(/\p{Nd}+/gu) - middle(/\p{L}+/gu);
    if (turn) text.setAttribute('transform', turn);
    return { text: text.textContent!, right };
  }), selector);

const RTL = { he: 'he', ar: 'ar', 'ar with Arabic digits': 'ar-EG' };
for (const [name, lang] of Object.entries(RTL)) {
  test(`the time axis runs the same way in a right-to-left page, and the day is on the right of the month: ${name}`, async ({ page }) => {
    const labels = days(30, { day: 'numeric', month: 'short' }, lang);
    for (const tag of TAGS) {
      for (const [id, shown, slanted] of [[`${tag}-slanted`, labels, true], [`${tag}-flat`, labels.slice(-4), false]] as const) {
        await add(page, tag, id, shown, { width: 760, lang, dir: 'rtl' });
        const d = await drawn(page, id);
        expect(d.slanted).toBe(slanted);
        expect(d.texts.at(-1)).toBe(labels.at(-1));
        expectApart(d, id);
        const order = await numberRightOfWord(page, `#${id} [class$="-x-axis"] text`);
        expect(order).toHaveLength(d.texts.length);
        for (const { text, right } of order) expect(right, `${id}: ${text}`).toBeGreaterThan(8);
        const at = centres(d);
        d.boxes.forEach(([topLeft, topRight, bottomRight], i) => {
          const bar = at[shown.indexOf(d.texts[i]!)]!;
          if (!slanted) return expect((topLeft![0] + topRight![0]) / 2, `${id}: ${d.texts[i]}`).toBeCloseTo(bar, 0);
          const point = d.points[i]!;
          expect(Math.abs(point.x - bar), d.texts[i]).toBeLessThanOrEqual(0.5);
          const end = Math.hypot((topRight![0] + bottomRight![0]) / 2 - point.x, (topRight![1] + bottomRight![1]) / 2 - point.y);
          expect(end, `${id}: ${d.texts[i]} ends at its point`).toBeGreaterThan(7);
          expect(end, `${id}: ${d.texts[i]} ends at its point`).toBeLessThan(9.5);
        });
        if (slanted) expect(d.points.at(-1)!.x).toBeGreaterThan(d.points[0]!.x);

        // The box with the values that are read: its title is the same date.
        await page.locator(`#${id} svg`).focus();
        await page.keyboard.press('End');
        const [title] = await numberRightOfWord(page, `#${id} [class$="-tooltip-label"]`);
        expect(title!.text).toBe(labels.at(-1));
        expect(title!.right, `${id}: box`).toBeGreaterThan(8);
      }
    }
  });
}

test('a label in English keeps its order in a right-to-left page, and so do numbers', async ({ page }) => {
  for (const tag of TAGS) {
    await add(page, tag, `${tag}-en`, days(4, { day: 'numeric', month: 'short' }, 'en-GB'), { width: 760, lang: 'he', dir: 'rtl' });
    const order = await numberRightOfWord(page, `#${tag}-en [class$="-x-axis"] text`);
    expect(order.map(({ text }) => text)).toContain('31 Dec');
    for (const { text, right } of order) expect(right, text).toBeLessThan(-8);
  }
});

test('names beside rows, in two lines under bars, and of series: a number before a Hebrew word is on its right', async ({ page }) => {
  const names = ['12 מכירות צפוניות', '34 הזמנות דרומיות', '56 משלוחים מזרחיים', '78 החזרות מערביות'];
  const show = async (id: string, width: number, attrs: Record<string, string>) => {
    await add(page, 'void-bar-chart', id, names, { width, lang: 'he', dir: 'rtl', attrs, values: [[4, 3, 2, 1], [1, 2, 3, 4]] });
    await page.evaluate((id) => {
      const el = document.getElementById(id) as HTMLElement & { data: { series: Array<{ name: string }> } };
      el.data = { ...el.data, series: el.data.series.map((s, i) => ({ ...s, name: `${i + 1}0 סניפים` })) };
    }, id);
    await page.locator(`#${id} svg`).focus();
    await settle(page);
  };
  await show('rows', 760, { orientation: 'horizontal' });
  for (const part of ['x-axis text', 'tooltip-label', 'tooltip-name']) {
    const order = await numberRightOfWord(page, `#rows .void-bar-chart-${part}`);
    expect(order.length, part).toBeGreaterThan(0);
    for (const { text, right } of order) expect(right, `${part}: ${text}`).toBeGreaterThan(8);
  }
  await show('lines', 390, {});
  await expect(page.locator('#lines text[data-lines]')).toHaveCount(4);
  const order = await numberRightOfWord(page, '#lines .void-bar-chart-x-axis tspan:first-child');
  for (const { text, right } of order) expect(right, text).toBeGreaterThan(8);
  // Both lines in the middle under the bars, one below the other.
  const lines = await page.evaluate(() => [...document.querySelectorAll('#lines text[data-lines]')].map((text) => {
    const [first, , second] = [...text.children].map((line) => line.getBoundingClientRect());
    return { across: first!.x + first!.width / 2 - second!.x - second!.width / 2, down: second!.y - first!.y };
  }));
  for (const { across, down } of lines) {
    expect(Math.abs(across)).toBeLessThan(1.5);
    expect(down).toBeGreaterThan(8);
  }
});
