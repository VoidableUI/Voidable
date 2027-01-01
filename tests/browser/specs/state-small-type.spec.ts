// SPDX-License-Identifier: MIT
//
// The dot of a state is level with the letters beside it, also when they are the small typewriter text of the code and
// label roles: the middle of the dot is at most 1px from the middle of an x, or of a capital where the text is in
// capitals. The dot used to be centred on the line of the state, which is taller than the line of such text, and sat up
// to 5px too low. Both middles are read from a picture, once with the fonts of the theme and once with the system's.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, type Page } from '../helpers/test';

const FONTS = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist/fonts');
const face = (family: string, file: string) =>
  `@font-face { font-family: '${family}'; font-weight: 100 900; src: url(data:font/woff2;base64,${readFileSync(join(FONTS, file)).toString('base64')}) format('woff2'); }`;

const code = '<span data-void-type="code">xxxx</span>';
const label = '<span data-void-type="label">hhhh</span>';
const DOT = '<void-status-dot></void-status-dot>';
const CASES: Record<string, string> = {
  // Running text starts with a capital, and its dot is level with that.
  'state, body text': '<void-state>HHHH</void-state>',
  'state, code': `<void-state>${code}</void-state>`,
  'state, label': `<void-state>${label}</void-state>`,
  'state in the code role': '<void-state data-void-type="code">xxxx</void-state>',
  'state in the label role': '<void-state data-void-type="label">hhhh</void-state>',
  'error, code': `<void-state color="error">${code}</void-state>`,
  'error, label': `<void-state color="error">${label}</void-state>`,
  'pulsing error, code': `<void-state color="error" pulse>${code}</void-state>`,
  'pulsing error, label': `<void-state color="error" pulse>${label}</void-state>`,
  'large state, code': `<void-state size="lg">${code}</void-state>`,
  'large error, label': `<void-state size="lg" color="error">${label}</void-state>`,
  'status dot, body text': `<span>${DOT} xxxx</span>`,
  'status dot beside code': `<span>${DOT} ${code}</span>`,
  'status dot in code': `<span data-void-type="code">${DOT} xxxx</span>`,
  'status dot in a label': `<span data-void-type="label">${DOT} hhhh</span>`,
};

async function show(page: Page, html: string, size = '16px'): Promise<void> {
  await page.evaluate(async ([html, size]) => {
    document.getElementById('root')!.innerHTML = `<style>
      html, body { background: #fff !important; }
      #shot { width: 200px; padding: 12px; background: #fff; font-size: ${size}; }
      #shot * { color: #000 !important; }
      #shot void-state { --_void-tone: #f0f !important; }
      #shot void-status-dot { background: #f0f !important; }
    </style><div id="shot">${html}</div>`;
    document.body.getBoundingClientRect();
    await document.fonts.ready;
    // A ring at its start covers the mark it grows out of.
    for (const animation of document.getAnimations()) {
      animation.pause();
      animation.currentTime = 0;
    }
  }, [html, size] as const);
}

/** Where the mark (magenta) and the letters (black) begin and end, in CSS pixels from the top of the picture. */
async function measure(page: Page) {
  const picture = (await page.locator('#shot').screenshot({ animations: 'allow' })).toString('base64');
  return page.evaluate(async (picture) => {
    const image = new Image();
    image.src = `data:image/png;base64,${picture}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    const scale = image.width / document.getElementById('shot')!.getBoundingClientRect().width;
    const mark = new Array<number>(image.height).fill(0);
    const text = new Array<number>(image.height).fill(0);
    for (let i = 0; i < data.length; i += 4) {
      const row = Math.floor(i / 4 / image.width);
      const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
      const magenta = Math.min(r, b) - g;
      if (magenta >= 20) mark[row] = Math.max(mark[row]!, magenta / 255);
      else text[row] = Math.max(text[row]!, 1 - Math.max(r, g, b) / 255);
    }
    // A row at the edge counts for as much of it as is covered.
    const extent = (rows: number[]) => {
      const most = Math.max(...rows);
      const from = rows.findIndex((v) => v > most * 0.15);
      const to = rows.length - 1 - [...rows].reverse().findIndex((v) => v > most * 0.15);
      const top = (from + 1 - rows[from]! / most) / scale;
      const bottom = (to + rows[to]! / most) / scale;
      return { most, height: bottom - top, middle: (top + bottom) / 2 };
    };
    return { mark: extent(mark), text: extent(text) };
  }, picture);
}

for (const fonts of ['the fonts of the theme', 'system fonts']) {
  test(`DotLevelWithLetters: ${fonts}`, async ({ page }) => {
    await load(page, '/blank');
    if (fonts !== 'system fonts') {
      await page.addStyleTag({ content: face('Inter', 'inter-latin-wght-normal.woff2') + face('JetBrains Mono', 'jetbrains-mono-latin-wght-normal.woff2') });
    }
    for (const size of ['16px', '14px']) {
      for (const [name, html] of Object.entries(CASES)) {
        await show(page, html, size);
        const { mark, text } = await measure(page);
        expect(mark.height, `${name}, ${size}: the mark is in the picture`).toBeGreaterThan(6);
        expect(text.most, `${name}, ${size}: the letters are in the picture`).toBeGreaterThan(0.3);
        const low = mark.middle - text.middle;
        expect.soft(Math.abs(low), `${name}, ${size}: the mark is ${low.toFixed(2)}px below the middle of the letters`).toBeLessThanOrEqual(1);
      }
    }
  });
}

for (const dir of ['ltr', 'rtl'] as const) {
  test(`MarkTakesTheSameRoom: ${dir}, whatever its form, and the ring is on the triangle`, async ({ page }) => {
    await load(page, '/blank');
    for (const [role, word] of Object.entries({ code, label })) {
      const place = async (attrs: string) => {
        await show(page, `<div dir="${dir}"><void-state ${attrs}>${word}</void-state></div>`);
        const box = await page.evaluate(() => {
          const state = document.querySelector('void-state')!;
          const { left, top } = state.firstElementChild!.getBoundingClientRect();
          const { width, height } = state.getBoundingClientRect();
          return { left, top, width, height };
        });
        return { box, mark: (await measure(page)).mark };
      };
      const dot = await place('color="success"');
      const still = await place('color="error"');
      const ringed = await place('color="error" pulse');
      for (const [name, { box }] of Object.entries({ still, ringed })) {
        for (const key of ['left', 'top', 'width', 'height'] as const) {
          expect(Math.abs(box[key] - dot.box[key]), `${role}, ${name}: ${key} is ${box[key]}, beside a dot ${dot.box[key]}`).toBeLessThanOrEqual(0.1);
        }
      }
      expect(Math.abs(ringed.mark.middle - still.mark.middle), `${role}: the ring starts on the triangle`).toBeLessThanOrEqual(0.25);
      expect(Math.abs(ringed.mark.height - still.mark.height), `${role}: the ring starts as large as the triangle`).toBeLessThanOrEqual(0.5);
    }
  });
}

test('BarInCellClearOfItsAmount: 4px under the words, and alone in the middle of the row', async ({ page }) => {
  await load(page, '/blank');
  const bar = '<void-progress value="64" aria-label="Downlinked"></void-progress>';
  for (const attrs of ['', 'stack="always"']) {
    await page.evaluate((html) => void (document.getElementById('root')!.innerHTML = html), `<void-table ${attrs} aria-label="Passes"><table>
      <thead><tr><th>Station</th><th>Downlinked</th></tr></thead>
      <tbody><tr><td>Troll</td><td id="both">3.2 of 5 GB${bar}</td></tr><tr><td>Awarua</td><td id="alone">${bar}</td></tr></tbody></table></void-table>`);
    await expect(page.locator('#alone .void-progress-track')).toBeVisible();
    const { space, unit, off } = await page.evaluate(() => {
      const both = document.getElementById('both')!;
      const range = document.createRange();
      range.selectNode(both.firstChild!);
      // The line of the text, which is taller than the box of its letters.
      const words = range.getBoundingClientRect();
      const line = parseFloat(getComputedStyle(both).lineHeight);
      const track = (cell: Element) => cell.querySelector('.void-progress-track')!.getBoundingClientRect();
      const row = document.getElementById('alone')!.getBoundingClientRect();
      const lone = track(document.getElementById('alone')!);
      return {
        space: track(both).top - ((words.top + words.bottom) / 2 + line / 2),
        unit: parseFloat(getComputedStyle(both.querySelector('void-progress')!).marginTop),
        off: (lone.top + lone.bottom - row.top - row.bottom) / 2,
      };
    });
    expect(unit, `${attrs}: the space is a step of the scale`).toBe(4);
    expect(Math.abs(space - 4), `${attrs}: ${space}px between the line and the bar`).toBeLessThanOrEqual(1);
    if (!attrs) expect(Math.abs(off), `the bar is ${off}px off the middle of its row`).toBeLessThanOrEqual(1);
  }
});
