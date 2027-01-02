// SPDX-License-Identifier: MIT
//
// Wrapped lines of code in void-diff and void-code (pages/wrap-indent.html). A browser breaks a line between its
// indent and its first word when the word does not fit beside it, which leaves a row with a number and nothing else.
// What is asserted is where the characters are drawn: the first word on the first row, the later rows under the
// indent; and that the text is what the file has, in the page and on the clipboard.
import { inkOf } from '../helpers/pixels';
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
    // A word that is too long breaks after a sign.
    const call = await rowsOf(page, block, 'call');
    expect(call.rows[0]!.text).toMatch(/[.(]$/);
    // Where the first word fits, lines break between words.
    const words = await rowsOf(page, block, 'words');
    for (const row of words.rows.slice(0, -1)) expect(row.text).toMatch(/\s$/);
  });

  test(`${block}: a deep indent leaves the later rows two thirds of the width`, async ({ page }) => {
    const { rows, columns } = await rowsOf(page, block, 'deep');
    const later = rows.filter((row) => !Number.isNaN(row.at)).slice(1);
    expect(later.length).toBeGreaterThan(0);
    expect(rows.some((row) => /\bwords$/.test(row.text)), 'the last word is whole').toBe(true);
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

for (const block of ['signs-numbers', 'signs-plain', 'signs-code', 'signs-code-numbers']) {
  test(`${block}: a first word that is too long breaks after a sign, and inside a name only when it has none`, async ({ page }) => {
    const texts = async (line: string) => {
      const { rows, columns, text } = await rowsOf(page, block, line);
      expect(rows.map((row) => row.text).join(''), `${line}: every character is drawn`).toBe(text);
      return { rows: rows.map((row) => row.text), columns };
    };
    const call = await texts('call');
    expect(call.rows.slice(0, -1).every((row) => /[.(]$/.test(row)), call.rows.join('|')).toBe(true);
    const path = await texts('path');
    for (const row of path.rows.slice(0, -1)) expect(row).toMatch(/[/.]$/);
    // The later words of such a line break between words.
    const later = await texts('later');
    for (const row of later.rows.slice(0, -1)) expect(row).toMatch(/[.(\s]$/);
    // A name without a sign fills its row, and so does a number with a point in it.
    const name = await texts('name');
    expect(name.rows[0]!.length).toBeGreaterThanOrEqual(name.columns - 1);
    const number = await texts('number');
    expect(number.rows[0]).toBe('    values.append(');
    expect(number.rows[1]!.length).toBeGreaterThanOrEqual(number.columns - 4 - 1);
    // Up to characters whose width is not known, and no further.
    expect((await texts('wide')).rows.length).toBeGreaterThan(1);
  });
}

test('the numbers and markers stand where they stand on other lines, and the pointer reaches the text', async ({ page }) => {
  // How many signs the gutter shows; in the split one, the line between the two sides is one.
  for (const [block, signs] of [['signs-numbers', 3], ['split', 3], ['signs-plain', 1], ['signs-code-numbers', 1]] as const) {
    const first = page.locator(`#${block} [data-line="call"]`);
    await expect(first).toHaveAttribute('style', /--_void-indent-shape/);
    // The first row's gutter, with the shape and without it.
    const clip = await first.evaluate((el) => {
      el.scrollIntoView({ block: 'center' });
      const range = document.createRange();
      range.setStart(el.firstChild!, 0);
      range.setEnd(el.firstChild!, 1);
      const box = el.getBoundingClientRect();
      // Without the edge it shares with the lines above and below.
      return { x: box.left, y: box.top + 2, width: range.getBoundingClientRect().left - box.left, height: parseFloat(getComputedStyle(el).lineHeight) - 4 };
    });
    const shaped = await page.screenshot({ clip });
    await first.evaluate((el) => {
      const copy = el.cloneNode(true) as HTMLElement;
      copy.textContent = 'x';
      copy.style.cssText = 'color: transparent';
      el.replaceWith(copy);
    });
    // Not pixel for pixel: a browser may round the place by 1/64px, which changes the smoothing with some fonts.
    const scale = await page.evaluate(() => devicePixelRatio);
    const there = await inkOf(page, await page.screenshot({ clip }));
    const here = await inkOf(page, shaped);
    expect(there, `${block}: the numbers and the marker`).toHaveLength(signs);
    expect(here, `${block}: as many signs in the gutter`).toHaveLength(signs);
    for (const [i, sign] of here.entries()) {
      expect(Math.abs(sign.x - there[i]!.x) / scale, `${block}: sign ${i + 1} is not moved sideways`).toBeLessThan(0.25);
      expect(Math.abs(sign.y - there[i]!.y) / scale, `${block}: sign ${i + 1} is not moved up or down`).toBeLessThan(0.25);
      expect(Math.abs(sign.amount / there[i]!.amount - 1), `${block}: sign ${i + 1} is whole`).toBeLessThan(0.02);
    }
  }
  // A double-click selects the word under the pointer on a later row.
  const line = page.locator('#signs-code-numbers [data-line="path"]');
  const at = await line.evaluate((el) => {
    const text = el.firstChild as Text;
    const from = text.data.indexOf('modules');
    const range = document.createRange();
    range.setStart(text, from);
    range.setEnd(text, from + 7);
    el.scrollIntoView({ block: 'center' });
    const r = range.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.dblclick(at.x, at.y);
  expect(await page.evaluate(() => getSelection()!.toString())).toContain('modules');
});

test('the text of a line with a shape is selected and copied as it is in the file', async ({ page }) => {
  const result = await page.evaluate(() =>
    Array.from(document.querySelectorAll('#signs-numbers [data-line], #signs-code [data-line]'), (el) => {
      getSelection()!.selectAllChildren(el);
      return { selected: getSelection()!.toString(), text: el.textContent, nodes: el.childNodes.length };
    }),
  );
  expect(result).toHaveLength(14);
  for (const { selected, text, nodes } of result) expect({ selected, nodes }).toEqual({ selected: text, nodes: 1 });
});

test('a hidden first hunk does not keep the others from being measured, and is measured when it is shown', async ({ page }) => {
  const first = async (line: string) => (await rowsOf(page, 'hidden', line)).rows[0]!.text;
  expect(await first('call')).toMatch(/\S[.(]$/);
  // All hidden, then another width, then the first one alone.
  await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('#hidden')!;
    for (const hunk of host.querySelectorAll<HTMLElement>('void-diff-hunk')) hunk.hidden = true;
  });
  await frames(page);
  await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('#hidden')!;
    host.parentElement!.style.width = '260px';
    host.querySelector<HTMLElement>('void-diff-hunk')!.hidden = false;
  });
  await frames(page);
  const { rows, offset } = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('#hidden [data-line="first"]')!;
    const range = document.createRange();
    const text = el.firstChild as Text;
    const tops: number[] = [];
    const rows: string[] = [];
    for (let i = 4; i < text.data.length; i++) {
      range.setStart(text, i);
      range.setEnd(text, i + 1);
      const { top } = range.getBoundingClientRect();
      if (!tops.length || top > tops.at(-1)! + 5) (tops.push(top), rows.push(''));
      rows[rows.length - 1] += text.data[i];
    }
    return { rows, offset: tops[0]! - el.getBoundingClientRect().top };
  });
  expect(offset, 'the first word is on the first row').toBeLessThan(10);
  expect(rows[0]).toMatch(/[.(]$/);
});

for (const block of ['signs-numbers', 'signs-plain', 'signs-code', 'signs-code-numbers']) {
  test(`${block}: a row that is a whole number of characters wide ends after a sign too`, async ({ page }) => {
    // Every width from 24 to 40 characters: exactly, and a little less and more.
    const wrong = await page.evaluate(async (id) => {
      const host = document.getElementById(id)!;
      const cell = host.parentElement!;
      const solid = host.querySelector<HTMLElement>('[data-line="solid"]')!;
      const probe = document.createElement('i');
      probe.style.cssText = 'position: absolute; width: 100ch';
      solid.append(probe);
      const ch = probe.getBoundingClientRect().width / 100;
      probe.remove();
      const { paddingLeft, paddingRight } = getComputedStyle(solid);
      const around = cell.getBoundingClientRect().width - (solid.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight));
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      const range = document.createRange();
      const wrong: string[] = [];
      for (let columns = 24; columns <= 40; columns++) {
        for (const extra of [0, -0.5, 0.5]) {
          cell.style.width = `${around + columns * ch + extra}px`;
          for (let i = 0; i < 3; i++) await frame();
          for (const name of ['call', 'path']) {
            const text = host.querySelector(`[data-line="${name}"]`)!.firstChild as Text;
            const rows = [''];
            let top = NaN;
            for (let i = text.data.search(/\S/); i < text.data.length; i++) {
              range.setStart(text, i);
              range.setEnd(text, i + 1);
              const at = range.getBoundingClientRect().top;
              if (at > top + 5) rows.push('');
              top = at;
              rows[rows.length - 1] += text.data[i];
            }
            if (!rows.slice(0, -1).every((row) => /[./(]$/.test(row))) wrong.push(`${columns} characters ${extra}px: ${rows.join('|')}`);
          }
        }
      }
      return wrong;
    }, block);
    expect(wrong).toEqual([]);
  });
}

test('a long file has all its rows after the first pass: a late line does not move while it is read', async ({ page }) => {
  const { shaped, rows, tops } = await page.evaluate(async () => {
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    // Each of these lines gains a row when it breaks after its signs.
    const line = '<void-code-line>    service.reconnectWithExponentialBackoff.andThenContinueProcessing()</void-code-line>';
    document.querySelector('main')!.innerHTML = `<div class="cell"><void-code id="long" wrap><pre><code>${line.repeat(2000)}</code></pre></void-code></div>`;
    await frame();
    await frame();
    const late = document.querySelectorAll<HTMLElement>('#long void-code-line')[1600]!;
    late.scrollIntoView({ block: 'center' });
    const shaped = document.querySelectorAll('#long [style*="--_void-indent-shape"]').length;
    const tops = [late.getBoundingClientRect().top];
    for (let i = 0; i < 40; i++) {
      await frame();
      tops.push(late.getBoundingClientRect().top);
    }
    return { shaped, rows: Math.round(late.getBoundingClientRect().height / parseFloat(getComputedStyle(late).lineHeight)), tops };
  });
  expect(shaped).toBe(2000);
  expect(rows).toBeGreaterThan(2);
  expect(new Set(tops.map(Math.round)).size, tops.join(' ')).toBe(1);
});
