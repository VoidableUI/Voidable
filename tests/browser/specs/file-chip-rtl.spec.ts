// SPDX-License-Identifier: MIT
//
// The name and the size of void-file-chip in a right-to-left page: each is written in the direction of its own
// text, so a Latin name does not show its extension first, and stands at the start of the chip. What is drawn is
// read from the place of every character, which needs no font with the script in it.
import { test, expect, load, type Page } from '../helpers/test';

test.beforeEach(async ({ page }) => {
  await load(page, '/file-chip-rtl');
});

/** What a chip draws, each text from left to right as it is on the screen. */
const drawn = (page: Page, side: 'rtl' | 'ltr', name: string) =>
  page.locator(`#${side} [data-case="${name}"]`).evaluate((chip) => {
    const chars = (root: Element) => {
      const out: { c: string; x: number; y: number }[] = [];
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walk.nextNode(); node; node = walk.nextNode()) {
        for (let i = 0; i < node.nodeValue!.length; i++) {
          const range = document.createRange();
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const r = range.getBoundingClientRect();
          out.push({ c: node.nodeValue![i]!, x: r.left + r.width / 2, y: Math.round(r.top) });
        }
      }
      return out.sort((a, b) => a.y - b.y || a.x - b.x).map((o) => o.c).join('');
    };
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right };
    };
    /** The box of the text itself, not of the element around it. */
    const ink = (el: Element) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return box(range as unknown as Element);
    };
    const pieces = [...chip.querySelectorAll('.void-file-chip-stem')];
    const extension = chip.querySelector('.void-file-chip-extension')!;
    const detail = chip.querySelector('.void-file-chip-detail')!;
    return {
      name: chars(chip.querySelector('.void-file-chip-name')!),
      extension: { text: chars(extension), ...box(extension) },
      detail: chars(detail),
      detailInk: ink(detail),
      stems: pieces.map((el) => ({ ...box(el), cut: el.scrollWidth > el.clientWidth })),
      text: box(chip.querySelector('.void-file-chip-text')!),
      chip: box(chip),
    };
  });

/** Right-to-left text as the screen has it, from left to right. */
const mirrored = (text: string) => [...text].reverse().join('');

test('a Latin name in a right-to-left page reads from left to right and stands at the start', async ({ page }) => {
  for (const name of ['latin', 'english', 'error', 'progress']) {
    const d = await drawn(page, 'rtl', name);
    expect(d.name, name).toBe('report.pdf');
    expect(Math.abs(d.extension.right - d.text.right), `${name} at the start`).toBeLessThan(1);
  }
});

test('a long Latin name in a right-to-left page is shortened before its extension', async ({ page }) => {
  const d = await drawn(page, 'rtl', 'latin-long');
  expect(d.extension.text).toBe('.pdf');
  expect(d.stems).toHaveLength(1);
  expect(d.stems[0]!.cut).toBe(true);
  expect(d.extension.left).toBeGreaterThanOrEqual(d.stems[0]!.right - 0.5);
  expect(d.extension.right).toBeLessThanOrEqual(d.text.right + 0.5);
  expect(d.stems[0]!.left).toBeGreaterThanOrEqual(d.text.left - 0.5);
});

test('an Arabic or Hebrew name in a right-to-left page reads from right to left, its extension last', async ({ page }) => {
  for (const [name, stem] of [['arabic', 'تقرير'], ['hebrew', 'דוח שנתי']] as const) {
    const d = await drawn(page, 'rtl', name);
    expect(d.name, name).toBe(`pdf.${mirrored(stem)}`);
    expect(Math.abs(d.stems[0]!.right - d.text.right), `${name} at the start`).toBeLessThan(1);
  }
});

test('a long Arabic or Hebrew name in a right-to-left page is shortened before its extension', async ({ page }) => {
  for (const name of ['arabic-long', 'hebrew-long']) {
    const d = await drawn(page, 'rtl', name);
    expect(d.extension.text, name).toBe('pdf.');
    expect(d.stems[0]!.cut, name).toBe(true);
    expect(d.extension.right, name).toBeLessThanOrEqual(d.stems[0]!.left + 0.5);
    expect(d.extension.left, name).toBeGreaterThanOrEqual(d.text.left - 0.5);
  }
});

test('Latin words at the end of a Hebrew name keep their extension after them', async ({ page }) => {
  expect((await drawn(page, 'rtl', 'mixed')).name).toBe(`Q3.pdf${mirrored('תקציב ')}`);
  // Brackets belong to the Hebrew around them, and so does the dot: the extension is on its own.
  expect((await drawn(page, 'rtl', 'bracket')).name).toBe(`pdf.(Q3)${mirrored('תקציב ')}`.replace('(Q3)', ')Q3('));

  for (const name of ['mixed-long', 'mixed-start-long']) {
    const d = await drawn(page, 'rtl', name);
    const [start, tail] = d.stems;
    expect(d.extension.text, name).toBe('.pdf');
    expect(tail!.cut, name).toBe(true);
    expect(tail!.right, name).toBeLessThanOrEqual(d.extension.left + 0.5);
    expect(d.extension.right, name).toBeLessThanOrEqual(start!.left + 0.5);
    expect(tail!.left, name).toBeGreaterThanOrEqual(d.text.left - 0.5);
  }
});

test('the line under the name is in the order of its own language, at the start of the chip', async ({ page }) => {
  // Hebrew writes the unit in Latin letters, Arabic in its own.
  for (const name of ['english', 'hebrew', 'mixed-long']) {
    expect((await drawn(page, 'rtl', name)).detail.replace(/\s/g, ' '), name).toBe('18 kB');
  }
  expect((await drawn(page, 'rtl', 'progress')).detail).toBe('40%');
  expect((await drawn(page, 'rtl', 'error')).detail.replace(/\s/g, '')).toBe('Toolarge(5MBatmost).');

  const arabic = await drawn(page, 'rtl', 'latin');
  const text = await page.locator('#rtl [data-case="latin"] .void-file-chip-detail').textContent();
  const [amount, unit] = text!.split(/\s/);
  expect(arabic.detail.replace(/\s/g, ' ')).toBe(`${mirrored(unit!)} ${amount}`);

  for (const name of ['latin', 'arabic', 'hebrew-long', 'mixed-long', 'english', 'error', 'progress']) {
    const d = await drawn(page, 'rtl', name);
    expect(Math.abs(d.detailInk.right - d.text.right), `${name} at the start`).toBeLessThan(1.5);
  }
});

test('a left-to-right chip keeps its own order whatever the name is written in', async ({ page }) => {
  expect((await drawn(page, 'ltr', 'latin')).name).toBe('report.pdf');
  expect((await drawn(page, 'ltr', 'arabic')).name).toBe(`${mirrored('تقرير')}.pdf`);
  expect((await drawn(page, 'ltr', 'mixed')).name).toBe(`${mirrored('תקציב')} Q3.pdf`);
  for (const name of ['latin-long', 'arabic-long', 'mixed-long']) {
    const d = await drawn(page, 'ltr', name);
    expect(d.extension.text, name).toBe('.pdf');
    expect(d.stems.at(-1)!.cut, name).toBe(true);
    expect(d.extension.left, name).toBeGreaterThanOrEqual(d.stems.at(-1)!.right - 0.5);
    expect(Math.abs(d.stems[0]!.left - d.text.left), `${name} at the start`).toBeLessThan(1);
  }
  for (const name of ['latin', 'arabic', 'arabic-error']) {
    const d = await drawn(page, 'ltr', name);
    expect(Math.abs(d.detailInk.left - d.text.left), `${name} at the start`).toBeLessThan(1.5);
  }
});
