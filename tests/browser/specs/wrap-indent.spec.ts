// SPDX-License-Identifier: MIT
//
// Wrapped lines of code in void-diff and void-code (pages/wrap-indent.html). A browser breaks a line between its
// indent and its first word when the word does not fit beside it, which leaves a row with a number and nothing else.
// What is asserted is where the characters are drawn: the first word on the first row, the later rows under the
// indent; and that the text is what the file has, in the page and on the clipboard.
import { test, expect, load, type Page } from '../helpers/test';

const BLOCKS = ['numbers', 'plain', 'comments', 'split', 'rtl', 'code', 'code-numbers'];

interface Row {
  /** The characters drawn on the row. */
  text: string;
  /** Where the first of them that is not white space starts, in columns from where a line without indent starts. */
  at: number;
}

/** The rows of a line as they are drawn, and the width of a row in columns. */
const rowsOf = (page: Page, block: string, line: string) =>
  page.evaluate(
    ([id, name]) => {
      const host = document.getElementById(id!)!;
      const el = host.querySelector<HTMLElement>(`[data-line="${name}"]`)!;
      const range = document.createRange();
      const chars = (root: Element) => {
        const out: { char: string; rect: DOMRect }[] = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
          for (let i = 0; i < n.data.length; i++) {
            range.setStart(n, i);
            range.setEnd(n, i + 1);
            out.push({ char: n.data[i]!, rect: range.getBoundingClientRect() });
          }
        }
        return out;
      };
      const solid = host.querySelector('[data-line="solid"]')!;
      const [start] = chars(solid);
      // Not the width of one character's box, which WebKit rounds.
      const probe = document.createElement('i');
      probe.style.cssText = 'position: absolute; width: 100ch';
      solid.append(probe);
      const ch = probe.getBoundingClientRect().width / 100;
      probe.remove();
      const { paddingLeft, paddingRight, borderLeftWidth } = getComputedStyle(solid);
      const width = solid.getBoundingClientRect().width - parseFloat(paddingLeft) - parseFloat(paddingRight) - parseFloat(borderLeftWidth);
      const rows: { text: string; at: number; top: number }[] = [];
      for (const { char, rect } of chars(el)) {
        let row = rows.at(-1);
        if (/\s/.test(char)) {
          if (row) row.text += char;
          else rows.push({ text: char, at: NaN, top: rect.top });
          continue;
        }
        if (!row || rect.top > row.top + 5) rows.push((row = { text: '', at: NaN, top: rect.top }));
        if (Number.isNaN(row.at)) row.at = (rect.left - start!.rect.left) / ch;
        row.text += char;
      }
      const lh = parseFloat(getComputedStyle(el).lineHeight);
      return { rows: rows.map(({ text, at }) => ({ text, at })) as Row[], columns: Math.floor(width / ch + 0.01), height: el.getBoundingClientRect().height / lh, text: el.textContent };
    },
    [block, line],
  );

/** Waits for the frame in which the words are compared with the row. */
const frames = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done())))));

test.beforeEach(async ({ page }) => {
  await load(page, '/wrap-indent');
  await frames(page);
});

for (const block of BLOCKS) {
  test(`${block}: the first word stays beside its indent and the later rows keep the indent`, async ({ page }) => {
    for (const [line, indent] of [['call', 4], ['words', 4], ['tabs', 4], ['marks', 4], ['colour', 4], ['token', 4]] as const) {
      const { rows, columns } = await rowsOf(page, block, line);
      expect(rows.length, `${line} wraps`).toBeGreaterThan(1);
      expect(rows[0]!.text.trim(), `${line}: something stands on the first row`).not.toBe('');
      // A tab inside the line may come to stand at the start of a row (Firefox), before its text.
      const plain = rows.filter((row, i) => !rows[i - 1]?.text.endsWith('\t'));
      for (const [i, row] of plain.entries()) expect(row.at, `${line}: row ${i + 1} starts at the indent`).toBeCloseTo(indent, 0);
      for (const row of rows) expect(row.text.trimEnd().replace(/\t/g, '  ').length, `${line}: no row is wider than the block`).toBeLessThanOrEqual(columns);
    }
    // A word that is too long breaks inside, at the end of the row.
    const call = await rowsOf(page, block, 'call');
    // (WebKit may end it a character early.)
    expect(call.rows[0]!.text.length).toBeLessThanOrEqual(call.columns);
    expect(call.rows[0]!.text.length).toBeGreaterThanOrEqual(call.columns - 1);
    // Where the first word fits, lines break between words.
    const words = await rowsOf(page, block, 'words');
    for (const row of words.rows.slice(0, -1)) expect(row.text).toMatch(/\s$/);
  });

  test(`${block}: a deep indent leaves the later rows two thirds of the width`, async ({ page }) => {
    const { rows, columns } = await rowsOf(page, block, 'deep');
    const later = rows.filter((row) => !Number.isNaN(row.at)).slice(1);
    expect(later.length).toBeGreaterThan(0);
    for (const row of later) {
      expect(row.at).toBeLessThanOrEqual(columns / 3 + 0.1);
      expect(row.at).toBeGreaterThan(columns / 3 - 2.1);
    }
  });

  test(`${block}: a line of only spaces and an empty one are one row, a line without spaces fills its rows`, async ({ page }) => {
    for (const line of ['fits', 'spaces', 'empty']) expect((await rowsOf(page, block, line)).height, line).toBeCloseTo(1, 1);
    const { rows, columns } = await rowsOf(page, block, 'solid');
    expect(rows.length).toBeGreaterThan(1);
    for (const row of rows) expect(row.at).toBeCloseTo(0, 1);
    for (const row of rows.slice(0, -1)) expect(row.text.length).toBe(columns);
  });

  test(`${block}: the text is what the file has, selected and copied`, async ({ page }) => {
    const { source, texts, selected, copied } = await page.evaluate(async (id) => {
      const host = document.getElementById(id)!;
      const html = new DOMParser().parseFromString(await (await fetch(location.href)).text(), 'text/html');
      const read = (root: ParentNode) => Array.from(root.querySelectorAll(`#${id} [data-line]`), (el) => el.textContent!);
      const selection = getSelection()!;
      const selected = Array.from(host.querySelectorAll('[data-line]'), (el) => {
        selection.selectAllChildren(el);
        return selection.toString();
      });
      // The copy command itself: a pasted line is the line.
      const copied: string[] = [];
      for (const name of ['call', 'words', 'tabs']) {
        selection.selectAllChildren(host.querySelector(`[data-line="${name}"]`)!);
        const box = document.createElement('textarea');
        document.execCommand('copy');
        document.body.append(box);
        box.focus();
        document.execCommand('paste');
        copied.push(box.value);
        box.remove();
      }
      return { source: read(html), texts: read(document), selected, copied };
    }, block);
    expect(source).toHaveLength(11);
    expect(texts).toEqual(source);
    expect(selected).toEqual(source);
    // Pasting from a script is not allowed everywhere; where it is, it says the same.
    for (const [i, name] of [1, 2, 3].entries()) if (copied[i]) expect(copied[i]).toBe(source[name]);
  });
}

test('a new width, new text and new lines are followed; a morph that drops the style is repaired', async ({ page }) => {
  const first = async (line = 'call') => (await rowsOf(page, 'numbers', line)).rows[0]!;
  await page.evaluate(() => ((document.querySelector('#numbers')!.parentElement as HTMLElement).style.width = '900px'));
  await frames(page);
  expect((await rowsOf(page, 'numbers', 'call')).rows).toHaveLength(1);
  await page.evaluate(() => ((document.querySelector('#numbers')!.parentElement as HTMLElement).style.width = '340px'));
  await frames(page);
  expect((await first()).text.trim()).not.toBe('');

  await page.evaluate(() => {
    const line = document.querySelector('#numbers [data-line="fits"]')!;
    line.firstChild!.nodeValue = '      aNameThatIsMuchTooLongForTheRestOfItsRow()';
    const added = document.createElement('void-diff-line');
    added.dataset.line = 'added';
    added.textContent = '  anotherNameThatIsMuchTooLongForTheRestOfItsRow()';
    line.after(added);
    document.querySelector('#numbers [data-line="call"]')!.removeAttribute('style');
  });
  await frames(page);
  for (const [line, indent] of [['fits', 6], ['added', 2], ['call', 4]] as const) {
    const { rows } = await rowsOf(page, 'numbers', line);
    expect(rows.length, line).toBeGreaterThan(1);
    for (const row of rows) expect(row.at, line).toBeCloseTo(indent, 0);
    expect(rows[0]!.text.trim(), line).not.toBe('');
  }

  await page.evaluate(() => document.querySelector('#numbers')!.removeAttribute('wrap'));
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#numbers [style*="--_void-indent"]').length)).toBe(0);
});

test('the tab stops are followed: a theme that comes after the component changes them', async ({ page }) => {
  const indent = () => page.evaluate(() => document.querySelector<HTMLElement>('#numbers [data-line="tabs"]')!.style.getPropertyValue('--_void-indent'));
  const change = (tabSize: string, width: string) =>
    page.evaluate(
      ([size, w]) => {
        const host = document.querySelector<HTMLElement>('#numbers')!;
        host.style.tabSize = size!;
        host.parentElement!.style.width = w!;
      },
      [tabSize, width],
    );
  expect(await indent()).toBe('4');
  await change('8', '900px');
  await expect.poll(indent).toBe('16');
  await change('', '340px');
  await expect.poll(indent).toBe('4');
  await frames(page);
  for (const row of (await rowsOf(page, 'numbers', 'call')).rows) expect(row.at).toBeCloseTo(4, 0);
});

test('a press on the indent of a line is not a press in its gutter', async ({ page }) => {
  const line = page.locator('#comments [data-line="call"]');
  await page.evaluate(() => {
    (window as any).__comments = 0;
    document.addEventListener('void-diff-comment', () => (window as any).__comments++);
  });
  const gutter = await line.evaluate((el) => {
    const range = document.createRange();
    range.setStart(el.firstChild!, 0);
    range.setEnd(el.firstChild!, 1);
    return range.getBoundingClientRect().left - el.getBoundingClientRect().left;
  });
  await line.click({ position: { x: gutter + 6, y: 8 } });
  expect(await page.evaluate(() => (window as any).__comments)).toBe(0);
  await line.click({ position: { x: gutter - 6, y: 8 } });
  expect(await page.evaluate(() => (window as any).__comments)).toBe(1);
});
