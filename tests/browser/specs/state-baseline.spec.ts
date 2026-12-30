// SPDX-License-Identifier: MIT
//
// The word in a void-state stands on the line of the text beside it and makes the line no taller, and the dot
// stays centred on the first line. The dot has no baseline of its own that means anything: when the state took
// it, the word sat lower than the text by up to 1.5px.
import { test, expect, load, type Page } from '../helpers/test';

const HEADING =
  'font:var(--void-type-heading-weight) var(--void-type-heading-size)/var(--void-type-heading-leading) var(--void-type-heading-family);letter-spacing:var(--void-type-heading-tracking)';
const SIZES: Record<string, { style: string; attrs: string }> = {
  '12px': { style: 'font-size:12px', attrs: '' },
  '14px': { style: 'font-size:14px', attrs: '' },
  '16px': { style: 'font-size:16px', attrs: '' },
  lg: { style: HEADING, attrs: 'size="lg"' },
};
const PLACES: Record<string, (style: string, line: string) => string> = {
  paragraph: (style, line) => `<p data-line style="margin:0;${style}">${line}</p>`,
  'table cell': (style, line) => `<void-table aria-label="Stations"><table><tbody><tr><td data-line style="${style}">${line}</td></tr></tbody></table></void-table>`,
  'void-figure': (style, line) => `<void-figure><span data-void-type="label">Station</span><span data-line style="${style}">${line}</span></void-figure>`,
};

async function show(page: Page, html: string): Promise<void> {
  await page.evaluate((html) => {
    document.getElementById('root')!.innerHTML = html;
    return document.fonts.ready.then(() => undefined);
  }, html);
}

for (const [place, wrap] of Object.entries(PLACES)) {
  test(`StateTextSharesBaseline: in a ${place}`, async ({ page }) => {
    await load(page, '/blank');
    for (const [size, { style, attrs }] of Object.entries(SIZES)) {
      await show(page, wrap(style, `Ref <void-state ${attrs}>Word</void-state>`));
      const low = await page.evaluate(() => {
        // The foot of an empty inline-block is on the baseline of the text it follows.
        const baseline = (text: Node) => {
          const run = document.createElement('span');
          const mark = document.createElement('span');
          mark.style.cssText = 'display:inline-block;width:0;height:0';
          text.parentNode!.replaceChild(run, text);
          run.append(text, mark);
          const y = mark.getBoundingClientRect().bottom;
          run.replaceWith(text);
          return y;
        };
        const line = document.querySelector('[data-line]')!;
        return baseline(line.querySelector('void-state')!.firstChild!) - baseline(line.firstChild!);
      });
      expect(Math.abs(low), `${size}: the word is ${low}px lower than the text`).toBeLessThanOrEqual(0.25);
    }
  });

  test(`StateDoesNotGrowItsRow: in a ${place}`, async ({ page }) => {
    await load(page, '/blank');
    for (const [size, { style, attrs }] of Object.entries(SIZES)) {
      const heights: number[] = [];
      for (const word of [`<void-state ${attrs}>Word</void-state>`, 'Word']) {
        await show(page, wrap(style, `Ref ${word}`));
        heights.push(await page.evaluate(() => document.querySelector('[data-line]')!.getBoundingClientRect().height));
      }
      expect(Math.abs(heights[0]! - heights[1]!), `${size}: ${heights[0]}px with a state, ${heights[1]}px without`).toBeLessThanOrEqual(0.1);
    }
  });
}

for (const dir of ['ltr', 'rtl'] as const) {
  test(`StateDotCentredOnFirstLine: ${dir}, on one line and wrapped`, async ({ page }) => {
    await load(page, '/blank');
    const word = dir === 'rtl' ? 'متصل' : 'Tracking';
    for (const [size, { style, attrs }] of Object.entries(SIZES)) {
      for (const wraps of [false, true]) {
        const name = `${size}, ${wraps ? 'wrapped' : 'one line'}`;
        const text = wraps ? Array(6).fill(word).join(' ') : word;
        // The dot is a pseudo-element, which has no box to ask for: it is found in a picture, by its colour.
        await show(
          page,
          `<div id="shot" dir="${dir}" style="width:140px;padding:8px;background:#fff;${style}"><void-state ${attrs} style="--_void-tone:#f0f;color:#000">${text}</void-state></div>`,
        );
        const picture = (await page.locator('#shot').screenshot()).toString('base64');
        const { dot, line, lines } = await page.evaluate(async (picture) => {
          const image = new Image();
          image.src = `data:image/png;base64,${picture}`;
          await image.decode();
          const box = document.getElementById('shot')!.getBoundingClientRect();
          const scale = image.width / box.width;
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext('2d')!;
          context.drawImage(image, 0, 0);
          const { data } = context.getImageData(0, 0, image.width, image.height);
          let weight = 0;
          let x = 0;
          let y = 0;
          for (let i = 0; i < data.length; i += 4) {
            // Magenta on white: how far green is below red and blue is how much of the pixel the dot covers.
            const cover = Math.min(data[i]!, data[i + 2]!) - data[i + 1]!;
            if (cover < 40) continue;
            const pixel = i / 4;
            weight += cover;
            x += cover * ((pixel % image.width) + 0.5);
            y += cover * (Math.floor(pixel / image.width) + 0.5);
          }
          const range = document.createRange();
          range.selectNodeContents(document.querySelector('void-state')!.firstChild!);
          const rects = [...range.getClientRects()];
          const first = rects[0]!;
          return {
            dot: { x: x / weight / scale, y: y / weight / scale, area: weight / 255 / scale ** 2 },
            line: { left: first.left - box.left, right: first.right - box.left, middle: (first.top + first.bottom) / 2 - box.top },
            lines: new Set(rects.map((r) => Math.round(r.top))).size,
          };
        }, picture);
        expect(dot.area, `${name}: the dot is in the picture`).toBeGreaterThan(30);
        expect(lines > 1, `${name}: ${lines} lines`).toBe(wraps);
        // The middle of the text is rounded to whole pixels by the font, the dot to whole pixels by the picture.
        expect(Math.abs(dot.y - line.middle), `${name}: the dot is at ${dot.y}, the middle of the line at ${line.middle}`).toBeLessThanOrEqual(1);
        if (dir === 'rtl') expect(dot.x, `${name}: the dot is right of the text`).toBeGreaterThan(line.right);
        else expect(dot.x, `${name}: the dot is left of the text`).toBeLessThan(line.left);
      }
    }
  });
}
