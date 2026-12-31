// SPDX-License-Identifier: MIT
//
// How much of its height <void-bar-chart> uses, and that its numbers have room, measured on what is drawn.
import { test, expect, load, settle, type Page } from '../helpers/test';

test.beforeEach(async ({ page }) => load(page, '/charts'));

async function add(page: Page, id: string, values: number[], attrs: Record<string, string>, style = ''): Promise<void> {
  await page.evaluate(([id, values, attrs, style]) => {
    const el = document.createElement('void-bar-chart') as HTMLElement & { data: unknown };
    el.id = id;
    for (const [name, value] of Object.entries({ 'aria-label': id, ...attrs })) el.setAttribute(name, value);
    el.style.cssText = `width: 400px; --void-anim-scale: 0; ${style}`;
    el.data = { labels: values.map((_, i) => `Day ${i + 1}`), series: [{ name: 'A', values }] };
    document.body.append(el);
  }, [id, values, attrs, style] as const);
  await expect.poll(() => page.evaluate((id) => (document.querySelector(`#${id} svg`) as SVGSVGElement).viewBox.baseVal.width, id)).toBeCloseTo(400, 0);
  await settle(page);
}

/** What is drawn, in the drawing's own pixels: the plot between the outer ticks, the bars, and the inked part of each text. */
const measure = (page: Page, id: string) =>
  page.evaluate((id) => {
    const svg = document.querySelector(`#${id} svg`) as SVGSVGElement;
    const context = document.createElement('canvas').getContext('2d')!;
    const ink = (group: string) => [...svg.querySelectorAll<SVGTextElement>(`.void-bar-chart-${group} text`)].map((text) => {
      const s = getComputedStyle(text);
      context.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      const m = context.measureText(text.textContent!);
      const box = text.getBBox();
      const y = text.getStartPositionOfChar(0).y;
      return { text: text.textContent!, left: box.x, right: box.x + box.width, top: y - m.actualBoundingBoxAscent, bottom: y + m.actualBoundingBoxDescent };
    });
    const lines = [...svg.querySelectorAll('.void-bar-chart-grid line')].map((l) => Number(l.getAttribute('y1')));
    const bars = [...svg.querySelectorAll('.void-bar-chart-bar')].map((b) => {
      const y = Number(b.getAttribute('y'));
      return { top: y, bottom: y + Number(b.getAttribute('height')) };
    });
    return { width: svg.viewBox.baseVal.width, height: svg.viewBox.baseVal.height, lines, bars, values: ink('values'), x: ink('x-axis'), y: ink('y-axis') };
  }, id);

const CASES: Record<string, number[]> = {
  thousands: [2940, 1200, 1810], step: [3000, 1500], past: [5100, 800], tens: [41, 12], units: [1.2, 0.7], fraction: [0.4, 0.1],
  negative: [-2940, -1200], mixed: [-1200, 2940, 300], zero: [0, 0],
};

for (const showValue of [false, true]) {
  test(`BarChartUsesItsHeight${showValue ? ' with show-value' : ''}`, async ({ page }) => {
    for (const [name, values] of Object.entries(CASES)) {
      for (const [size, height, style] of [['normal', 220, ''], ['low', 130, ''], ['large-text', 260, '--void-text-2xs: 24px']] as const) {
        const id = `${name}-${size}`;
        await add(page, id, values, { height: String(height), ...(showValue ? { 'show-value': '' } : {}) }, style);
        const m = await measure(page, id);

        expect(m.lines.length, id).toBeGreaterThan(1);
        // The bars and the ticks stay inside the drawing, and so does every text.
        const texts = [...m.values, ...m.x, ...m.y];
        for (const t of texts) {
          expect(t.top, `${id}: top of ${t.text}`).toBeGreaterThanOrEqual(0);
          expect(t.bottom, `${id}: bottom of ${t.text}`).toBeLessThanOrEqual(m.height);
          expect(t.left, `${id}: left of ${t.text}`).toBeGreaterThanOrEqual(-0.5);
          expect(t.right, `${id}: right of ${t.text}`).toBeLessThanOrEqual(m.width + 0.5);
        }
        expect(m.values).toHaveLength(showValue ? values.length : 0);
        m.values.forEach((t, i) => {
          const bar = m.bars[i]!;
          if (values[i]! < 0) expect(t.top, `${id}: ${t.text} is below its bar`).toBeGreaterThanOrEqual(bar.bottom);
          else expect(t.bottom, `${id}: ${t.text} is above its bar`).toBeLessThanOrEqual(bar.top);
          for (const label of m.x) expect(t.bottom <= label.top || t.right <= label.left || t.left >= label.right, `${id}: ${t.text} and ${label.text}`).toBe(true);
        });

        if (name === 'zero') continue;
        // From the end of the highest bar to that of the lowest, against the space between the margins.
        const top = Math.min(...m.bars.map((b) => b.top));
        const bottom = Math.max(...m.bars.map((b) => b.bottom));
        if (size !== 'normal') continue;
        const plot = Math.max(...m.lines) - Math.min(...m.lines);
        expect((bottom - top) / plot, id).toBeGreaterThanOrEqual(0.6);
        // The numbers take a little of the drawing, not a step of the axis.
        expect((bottom - top) / (height - 48), id).toBeGreaterThanOrEqual(showValue ? 0.5 : 0.6);
      }
    }
    await expect(page.locator('#thousands-normal .void-bar-chart-y-axis text')).toHaveText(['0', '1k', '2k', '3k']);
    const m = await measure(page, 'thousands-normal');
    expect((m.bars[0]!.bottom - m.bars[0]!.top) / (Math.max(...m.lines) - Math.min(...m.lines))).toBeCloseTo(0.98, 2);
  });
}
