// SPDX-License-Identifier: MIT
//
// Chart and gauge rendering in a real layout engine: what is drawn, measured
// with getBBox and the rendered box, not the markup.
import { test, expect, load, settle, type Page } from '../helpers/test';

test.beforeEach(async ({ page }) => load(page, '/charts'));

const addChart = (page: Page, tag: string, id: string, data: unknown) =>
  page.evaluate(([tag, id, data]) => (window as any).addChart(tag, id, data), [tag, id, data] as const);

/** Painted area of each matching shape inside an element (bounding-box width x height). */
const drawn = (page: Page, id: string, selector: string) =>
  page.evaluate(
    ([id, selector]) =>
      [...document.getElementById(id)!.querySelectorAll<SVGGraphicsElement>(selector)].map((el) => {
        const b = el.getBBox();
        return Math.round(b.width * b.height);
      }),
    [id, selector] as const,
  );

test('the gauge draws its value on first render', async ({ page }) => {
  await expect(page.locator('#gauge .void-gauge-center-value')).toContainText('20');
});

test('the gauge follows a value set after mount', async ({ page }) => {
  await page.evaluate(() => ((document.getElementById('gauge') as any).value = 80));
  await settle(page);
  await expect(page.locator('#gauge .void-gauge-center-value')).toContainText('80');
});

test('a donut draws one ring segment per value', async ({ page }) => {
  await addChart(page, 'void-donut-chart', 'donut', { segments: [{ name: 'A', value: 48 }, { name: 'B', value: 23 }, { name: 'C', value: 29 }] });
  const areas = await drawn(page, 'donut', '.void-donut-chart-segment');
  expect(areas.filter((a) => a > 0)).toHaveLength(3);
});

test('a donut with a single 100% segment draws a full ring', async ({ page }) => {
  await addChart(page, 'void-donut-chart', 'donut-full', { segments: [{ name: 'Organic', value: 100 }] });
  const areas = await drawn(page, 'donut-full', '.void-donut-chart-segment');
  expect(areas).toHaveLength(1);
  expect(areas[0]).toBeGreaterThan(100 * 100);
});

test('a NaN value does not make the other donut segments vanish', async ({ page }) => {
  await addChart(page, 'void-donut-chart', 'donut-nan', { segments: [{ name: 'A', value: 48 }, { name: 'B', value: NaN }, { name: 'C', value: 29 }] });
  const areas = await drawn(page, 'donut-nan', '.void-donut-chart-segment');
  expect(areas.filter((a) => a > 0).length).toBeGreaterThanOrEqual(2);
});

test('a NaN value keeps the other bars inside the plot, with no NaN attributes', async ({ page, pageErrors }) => {
  await addChart(page, 'void-bar-chart', 'bar-nan', { labels: ['Mon', 'Tue', 'Wed'], series: [{ name: 'Requests', values: [12, NaN, 18] }] });
  const fit = await page.evaluate(() => {
    const svg = document.querySelector('#bar-nan svg') as SVGSVGElement;
    const box = svg.getBoundingClientRect();
    const rects = [...svg.querySelectorAll('.void-bar-chart-bar')].map((r) => r.getBoundingClientRect()).filter((r) => r.height > 0);
    return { bars: rects.length, inside: rects.every((r) => r.top >= box.top - 1 && r.bottom <= box.bottom + 1), nan: svg.outerHTML.includes('NaN') };
  });
  expect(fit.nan).toBe(false);
  expect(fit.inside).toBe(true);
  expect(fit.bars).toBeGreaterThanOrEqual(2);
  expect(pageErrors).toEqual([]);
});

// The bar and line charts are drawn at their real width: one unit of the SVG is one CSS pixel.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const YEAR = { labels: MONTHS, series: [{ name: 'Requests', values: [12000, 18000, 15500, 21000, 26000, 24500, 30100, 28000, 33000, 36500, 34000, 41000] }] };

/** Adds a chart in a container of the given width and waits until it is drawn for it. */
async function addSized(page: Page, tag: string, id: string, width: number, data: unknown = YEAR, style = ''): Promise<void> {
  await page.evaluate(
    async ([tag, id, width, data, style]) => {
      const box = document.createElement('div');
      box.id = `${id}-box`;
      box.style.cssText = `width: ${width}px; ${style}`;
      const el = document.createElement(tag) as any;
      el.id = id;
      el.setAttribute('aria-label', id);
      el.style.setProperty('--void-anim-scale', '0');
      box.append(el);
      document.body.append(box);
      el.data = data;
    },
    [tag, id, width, data, style] as const,
  );
  await drawnAt(page, id, width);
}

const drawnAt = async (page: Page, id: string, width: number) => {
  await expect.poll(() => page.evaluate((id) => (document.querySelector(`#${id} svg`) as SVGSVGElement).viewBox.baseVal.width, id)).toBeCloseTo(width, 0);
  await settle(page);
};

/** The scale text is drawn at, and the boxes of the axis labels against the SVG's. */
const axis = (page: Page, id: string) =>
  page.evaluate((id) => {
    const svg = document.querySelector(`#${id} svg`) as SVGSVGElement;
    const box = svg.getBoundingClientRect();
    const measure = (axis: string) =>
      [...svg.querySelectorAll<SVGTextElement>(`[class$="-${axis}-axis"] text`)].map((t) => {
        const r = t.getBoundingClientRect();
        const m = t.getScreenCTM()!;
        return { text: t.textContent!, left: r.left - box.left, right: r.right - box.left, top: r.top - box.top, bottom: r.bottom - box.top, sx: Math.hypot(m.a, m.b), sy: Math.hypot(m.c, m.d), slanted: m.b !== 0, font: parseFloat(getComputedStyle(t).fontSize) };
      });
    const probe = document.createElement('span');
    probe.style.fontSize = 'var(--void-text-2xs)';
    svg.parentElement!.parentElement!.append(probe);
    const expected = parseFloat(getComputedStyle(probe).fontSize);
    probe.remove();
    return { width: box.width, height: box.height, expected, x: measure('x'), y: measure('y') };
  }, id);

function expectReadable(a: Awaited<ReturnType<typeof axis>>): void {
  expect(a.x.length).toBeGreaterThan(1);
  expect(a.y.length).toBeGreaterThan(1);
  for (const t of [...a.x, ...a.y]) {
    expect(t.sx, `${t.text}: horizontal scale`).toBeCloseTo(1, 2);
    expect(t.sy, `${t.text}: vertical scale`).toBeCloseTo(1, 2);
    expect(t.font).toBe(a.expected);
    expect(t.left, `${t.text}: left edge`).toBeGreaterThanOrEqual(-0.5);
    expect(t.right, `${t.text}: right edge`).toBeLessThanOrEqual(a.width + 0.5);
    expect(t.top, `${t.text}: top edge`).toBeGreaterThanOrEqual(-0.5);
    expect(t.bottom, `${t.text}: bottom edge`).toBeLessThanOrEqual(a.height + 0.5);
  }
  // The boxes of slanted labels overlap where the labels do not (chart-slanted-labels.spec.ts): the ends of two are apart.
  a.x.slice(1).forEach((t, i) => {
    const before = a.x[i]!;
    if (t.slanted) expect(t.right - before.right, `${before.text} and ${t.text}`).toBeGreaterThanOrEqual(23.5);
    else expect(t.left, `${before.text} and ${t.text}`).toBeGreaterThan(before.right);
  });
}

for (const tag of ['void-bar-chart', 'void-line-chart']) {
  for (const width of [320, 416, 900]) {
    test(`${tag} at ${width}px draws its axis labels at their font size, inside the chart and apart`, async ({ page }) => {
      await addSized(page, tag, 'c', width);
      const a = await axis(page, 'c');
      expectReadable(a);
      expect(a.height).toBeCloseTo(220, 0);
      if (width === 900) expect(a.x).toHaveLength(12);
      else expect(a.x.length).toBeLessThan(12);
    });
  }

  test(`${tag} follows its container and new labels`, async ({ page }) => {
    await addSized(page, tag, 'c', 900);
    await page.evaluate(() => (document.getElementById('c-box')!.style.width = '320px'));
    await drawnAt(page, 'c', 320);
    expectReadable(await axis(page, 'c'));

    await page.evaluate(() => {
      (document.getElementById('c') as any).data = { labels: ['First long label', 'Second long label', 'Third long label'], series: [{ name: 'A', values: [1, 2, 123] }] };
    });
    await settle(page);
    await expect(page.locator('#c [class$="-x-axis"] text').first()).toHaveText('First long label');
    expectReadable(await axis(page, 'c'));
  });

  test(`${tag} is drawn once it is shown, and again after it moved in the document`, async ({ page }) => {
    await page.evaluate(
      ([tag, data]) => {
        document.body.insertAdjacentHTML('beforeend', `<div id="c-box" style="width: 416px; display: none"><${tag} id="c" aria-label="c" style="--void-anim-scale: 0"></${tag}></div>`);
        (document.getElementById('c') as any).data = data;
      },
      [tag, YEAR] as const,
    );
    await settle(page);
    await page.evaluate(() => (document.getElementById('c-box')!.style.display = ''));
    await drawnAt(page, 'c', 416);
    expectReadable(await axis(page, 'c'));

    await page.evaluate(() => {
      const box = document.createElement('div');
      box.style.width = '360px';
      document.body.append(box);
      box.append(document.getElementById('c')!);
    });
    await drawnAt(page, 'c', 360);
    expectReadable(await axis(page, 'c'));
  });

  test(`${tag} measures labels it was given while hidden`, async ({ page, pageErrors }) => {
    await addSized(page, tag, 'c', 416);
    await page.evaluate(() => {
      document.getElementById('c-box')!.style.display = 'none';
      (document.getElementById('c') as any).data = { labels: ['First long label', 'Second long label', 'Third long label'], series: [{ name: 'A', values: [1, 2, 123456] }] };
    });
    await settle(page);
    await page.evaluate(() => (document.getElementById('c-box')!.style.display = ''));
    await expect(async () => expectReadable(await axis(page, 'c'))).toPass({ timeout: 5000 });
    expect(pageErrors).toEqual([]);
  });

  test(`${tag} keeps its text undistorted in a container lower than its height`, async ({ page }) => {
    await addSized(page, tag, 'c', 416);
    await page.evaluate(() => (document.getElementById('c')!.style.height = '150px'));
    await expect.poll(async () => (await axis(page, 'c')).y[0]!.sy).toBeCloseTo(1, 2);
    const a = await axis(page, 'c');
    expect(a.height).toBeCloseTo(150, 0);
    expectReadable(a);
  });
}

test('many bars in a narrow chart keep a positive width', async ({ page }) => {
  const values = Array.from({ length: 60 }, (_, i) => i + 1);
  await addSized(page, 'void-bar-chart', 'c', 320, { labels: values.map((v) => `Day ${v}`), series: ['A', 'B', 'C'].map((name) => ({ name, values })) });
  const widths = await page.locator('#c .void-bar-chart-bar').evaluateAll((bars) => bars.map((b) => (b as SVGGraphicsElement).getBBox().width));
  expect(widths).toHaveLength(180);
  expect(Math.min(...widths)).toBeGreaterThan(0);
  expectReadable(await axis(page, 'c'));
});

test('hovering a 416px line chart picks the point under the mouse', async ({ page }) => {
  await addSized(page, 'void-line-chart', 'c', 416);
  await page.evaluate(() => ((document.getElementById('c') as any).showValue = true));
  await settle(page);
  await page.locator('#c').scrollIntoViewIfNeeded();
  // The points are where the pieces of the line end.
  const centres = await page.locator('#c .void-line-chart-line').evaluate((el) => {
    const m = (el as unknown as SVGPathElement).getScreenCTM()!;
    return [...el.getAttribute('d')!.matchAll(/(\S+) \S+(?= [MLC]|$)/g)].map(([, x]) => ({ x: Number(x) * m.a + m.e, y: 100 * m.d + m.f }));
  });
  expect(centres).toHaveLength(12);
  for (const i of [0, 1, 5, 10, 11]) {
    // A little off the point: still nearer to it than to its neighbours.
    await page.mouse.move(centres[i]!.x + (i === 11 ? -8 : 8), centres[i]!.y);
    await expect(page.locator('#c .void-line-chart-tooltip-label')).toHaveText(MONTHS[i]!);
    const inside = await page.evaluate(() => {
      const svg = document.querySelector('#c svg')!.getBoundingClientRect();
      const tip = document.querySelector('#c .void-line-chart-tooltip-bg')!.getBoundingClientRect();
      return tip.left >= svg.left - 1 && tip.right <= svg.right + 1;
    });
    expect(inside).toBe(true);
  }
});

test('values and axis labels keep their decimals, and the axis labels stay inside the drawing', async ({ page }) => {
  const data = { labels: ['a', 'b', 'c'], series: [{ name: 'S', values: [0.012, 0.04, 0.0042] }] };
  for (const kind of ['bar', 'line']) {
    const id = `${kind}-decimals`;
    await addChart(page, `void-${kind}-chart`, id, data);
    await page.evaluate((id) => document.getElementById(id)!.setAttribute('show-value', ''), id);
    await settle(page);
    await expect(page.locator(`#${id} .void-${kind}-chart-values text`)).toHaveText(['0.01', '0.04', '0.0042']);
    await expect(page.locator(`#${id} .void-${kind}-chart-y-axis text`)).toHaveText(['0', '0.01', '0.02', '0.03', '0.04']);
    const lefts = await page.evaluate(([id, axis]) => {
      const el = document.getElementById(id)!;
      const box = el.querySelector('svg')!.getBoundingClientRect();
      return [...el.querySelectorAll(`${axis} text`)].map((t) => t.getBoundingClientRect().left - box.left);
    }, [id, `.void-${kind}-chart-y-axis`] as const);
    expect(Math.min(...lefts)).toBeGreaterThanOrEqual(0);
  }
});

test('the line chart tooltip shows the value with its decimals', async ({ page }) => {
  await addChart(page, 'void-line-chart', 'line-tip', { labels: ['a', 'b', 'c'], series: [{ name: 'S', values: [1, 5.2, 3] }] });
  await page.locator('#line-tip svg').hover();
  await expect(page.locator('#line-tip .void-line-chart-tooltip-value')).toHaveText('5.2');
});
