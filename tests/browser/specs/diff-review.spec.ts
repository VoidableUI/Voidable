// SPDX-License-Identifier: MIT
//
// void-diff for code review (pages/diff-review.html): split rows that stay level when a side wraps, the header of
// a diff with a body sticking to the top of a scrolling pane, collapsing from the title (and find-in-page),
// comments from the gutter and the keyboard with the side and line they are for, threads the application renders
// between lines (whose fields keep their own keys), expand bars, the empty notice, and syntax colours over the
// added and removed fills.
import { test, expect, load, settle, type Page } from '../helpers/test';

test.beforeEach(async ({ page }) => {
  await load(page, '/diff-review');
});

type Box = { x: number; y: number; width: number; height: number; right: number; bottom: number };
const box = (page: Page, selector: string): Promise<Box> =>
  page.locator(selector).first().evaluate((el) => {
    // Scroll only when it is not in view, so boxes measured one after the other do not move between.
    const before = el.getBoundingClientRect();
    if (before.top < 0 || before.bottom > innerHeight) el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom };
  });

/** Records the given events on `window.__events` as `[type, detail]`. */
async function record(page: Page, types: string[]): Promise<void> {
  await page.evaluate((list) => {
    const w = window as any;
    w.__events = [];
    for (const type of list) document.addEventListener(type, (e) => w.__events.push([type, (e as CustomEvent).detail]), true);
  }, types);
}
const events = (page: Page): Promise<Array<[string, any]>> => page.evaluate(() => (window as any).__events);

test.describe('split layout', () => {
  test('the two cells of a row share a row: a side that wraps makes its partner as tall, and each column is half', async ({ page }) => {
    const m = await page.locator('#split').evaluate((diff) => {
      const rows = Array.from(diff.querySelectorAll('void-diff-row'));
      const lh = parseFloat(getComputedStyle(diff.querySelector('void-diff-cell')!).lineHeight);
      const body = diff.querySelector('void-diff-body')!;
      return {
        lh,
        rows: rows.map((row) => Array.from(row.querySelectorAll('void-diff-cell')).map((c) => {
          const r = c.getBoundingClientRect();
          return { top: r.top, height: r.height, left: r.left, width: r.width };
        })),
        body: body.getBoundingClientRect().width,
        scrolls: body.scrollWidth > body.clientWidth + 1,
        empty: getComputedStyle(rows[2].querySelector('[kind="empty"]')!).backgroundColor,
        context: getComputedStyle(rows[0].querySelector('void-diff-cell')!).backgroundColor,
      };
    });
    expect(m.scrolls, 'with wrap, nothing scrolls').toBe(false);
    for (const [left, right] of m.rows) {
      expect(right.top).toBeCloseTo(left.top, 0);
      expect(right.height).toBeCloseTo(left.height, 0);
      expect(left.width).toBeCloseTo(m.body / 2, -1);
      expect(right.left).toBeGreaterThanOrEqual(left.left + left.width - 1);
    }
    expect(m.rows[1][1].height, 'the long right line wraps').toBeGreaterThan(m.lh * 1.5);
    expect(m.rows[1][0].height, 'and its left partner grows with it').toBeGreaterThan(m.lh * 1.5);
    expect(m.empty, 'the spacer has a fill').not.toBe(m.context);
  });

  test('cells draw their marker and number, and the alternatives say added and removed', async ({ page }) => {
    // Engines differ in how they serialise the parts of `content` ("a" "b" or "ab"): join them.
    const c = (sel: string) => page.locator(sel).evaluate((el) => getComputedStyle(el, '::before').content.replace(/"\s+"/g, ''));
    expect(await c('#split void-diff-cell[kind="add"][line="2"]')).toMatch(/attr\(line\)|2 \+/);
    expect(await c('#split void-diff-cell[kind="add"][line="2"]')).toMatch(/\/\s*"added"/);
    expect(await c('#split void-diff-cell[kind="del"]')).toMatch(/\/\s*"removed"/);
    expect(await c('#split void-diff-cell[kind="empty"]')).toBe('none');
  });

  test('without wrap, the two columns of every row line up, and the body scrolls', async ({ page }) => {
    await page.locator('#split').evaluate((el) => el.removeAttribute('wrap'));
    await settle(page);
    const m = await page.locator('#split').evaluate((diff) => {
      const lefts = Array.from(diff.querySelectorAll('void-diff-cell[side="right"]')).map((c) => Math.round(c.getBoundingClientRect().left));
      const body = diff.querySelector('void-diff-body') as HTMLElement;
      return { lefts, scrolls: body.scrollWidth > body.clientWidth + 1 };
    });
    expect(new Set(m.lefts).size).toBe(1);
    expect(m.scrolls).toBe(true);
    await expect(page.locator('#split void-diff-body')).toHaveAttribute('tabindex', '0');
    expect(await page.locator('#split').getAttribute('tabindex')).toBeNull();
  });
});

test.describe('header and body', () => {
  test('the title and actions stick to the top of a scrolling pane, over the lines', async ({ page }) => {
    const pane = await box(page, '#pane');
    await page.locator('#pane').evaluate((el) => (el.scrollTop = 180));
    await settle(page);
    const title = await box(page, '#sticky void-diff-title');
    const actions = await box(page, '#sticky void-diff-actions');
    expect(title.y).toBeCloseTo(pane.y, 0);
    expect(actions.y).toBeCloseTo(pane.y, 0);
    expect(actions.right).toBeLessThanOrEqual(pane.x + pane.width + 0.5);
    // What is under the title at its middle is the title, not a line.
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('void-diff-title, void-diff-line')?.localName, [title.x + 40, title.y + title.height / 2]);
    expect(hit).toBe('void-diff-title');
    const bg = await page.locator('#sticky void-diff-title').evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).not.toBe('rgba(0, 0, 0, 0)');
    // A long title is cut with an ellipsis, not pushing the actions out.
    expect(title.right).toBeLessThanOrEqual(actions.x + 0.5);
  });

  test('the body is the sideways scroller and the tab stop; the arrow keys scroll it', async ({ page }) => {
    const body = page.locator('#sticky void-diff-body');
    await expect(body).toHaveAttribute('tabindex', '0');
    expect(await page.locator('#sticky').getAttribute('tabindex')).toBeNull();
    await body.focus();
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
    await expect.poll(() => body.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    // The header does not scroll sideways with it.
    const title = await box(page, '#sticky void-diff-title');
    expect(title.x).toBeCloseTo((await box(page, '#sticky')).x + 1, -1);
  });

  test('the actions are controls of their own: Tab reaches them and a click does not touch the diff', async ({ page }) => {
    await record(page, ['void-open', 'void-close', 'void-diff-comment']);
    await page.locator('#copy-path').click();
    await page.locator('#viewed').click();
    expect(await events(page)).toEqual([]);
    await expect(page.locator('#collapsed')).not.toHaveAttribute('open', '');
  });

  test('a diff with only an empty notice: the notice is shown under the title, with its button', async ({ page }) => {
    const title = await box(page, '#empty void-diff-title');
    const empty = await box(page, '#empty void-diff-empty');
    expect(empty.y).toBeGreaterThanOrEqual(title.bottom - 0.5);
    expect(empty.height).toBeGreaterThan(40);
    await expect(page.locator('#empty void-diff-empty')).toBeVisible();
    await expect(page.locator('#load')).toBeEnabled();
    const rule = await page.locator('#empty void-diff-empty').evaluate((el) => getComputedStyle(el).borderTopStyle);
    expect(rule).not.toBe('none');
  });
});

test.describe('collapsible', () => {
  test('closed: the title is a collapsed button and the lines take no room', async ({ page }) => {
    const title = page.locator('#collapsed void-diff-title');
    await expect(title).toHaveAttribute('role', 'button');
    await expect(title).toHaveAttribute('aria-expanded', 'false');
    await expect(title).toHaveAttribute('tabindex', '0');
    const body = page.locator('#collapsed void-diff-body');
    const id = await body.getAttribute('id');
    expect(id).toBeTruthy();
    await expect(title).toHaveAttribute('aria-controls', id!);
    expect((await box(page, '#collapsed void-diff-body')).height).toBe(0);
    await expect(page.locator('#collapsed void-diff-line')).not.toBeVisible();
    const untilFound = await page.evaluate(() => 'onbeforematch' in HTMLElement.prototype);
    if (untilFound) await expect(body).toHaveAttribute('hidden', 'until-found');
    await expect(page.getByRole('button', { name: 'src/collapsed.js' })).toHaveCount(1);
  });

  test('a click on the title or Enter on it opens and closes it; void-close can be cancelled', async ({ page }) => {
    await record(page, ['void-open', 'void-close']);
    const diff = page.locator('#collapsed');
    const title = page.locator('#collapsed void-diff-title');
    await title.click();
    await expect(diff).toHaveAttribute('open', '');
    await expect(title).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#collapsed void-diff-line')).toBeVisible();
    expect(await page.locator('#collapsed void-diff-body').getAttribute('hidden')).toBeNull();
    await title.focus();
    await page.keyboard.press('Enter');
    await expect(diff).not.toHaveAttribute('open', '');
    await page.keyboard.press('Space');
    await expect(diff).toHaveAttribute('open', '');
    expect(await events(page)).toEqual([
      ['void-open', { reason: 'trigger' }],
      ['void-close', { reason: 'keyboard' }],
      ['void-open', { reason: 'keyboard' }],
    ]);
    await diff.evaluate((el) => el.addEventListener('void-close', (e) => e.preventDefault(), { once: true }));
    await title.click();
    await expect(diff).toHaveAttribute('open', '');
  });

  test('the title can be selected: a drag or a double-click keeps the diff as it was, and a plain click still toggles', async ({ page }) => {
    const diff = page.locator('#collapsed');
    const title = page.locator('#collapsed void-diff-title');
    await title.scrollIntoViewIfNeeded();
    const text = await title.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const r = range.getBoundingClientRect();
      return { left: r.left, right: r.right, y: r.top + r.height / 2 };
    });
    const selected = () => page.evaluate(() => getSelection()!.toString().trim());

    for (const open of [false, true]) {
      await diff.evaluate((el: any, value) => { el.open = value; return el.updateComplete; }, open);
      await record(page, ['void-open', 'void-close']);

      await page.mouse.move(text.left + 1, text.y);
      await page.mouse.down();
      await page.mouse.move(text.right + 6, text.y, { steps: 8 });
      await page.mouse.up();
      await settle(page);
      expect(await selected()).toBe('src/collapsed.js');
      expect(await diff.evaluate((el: any) => el.open)).toBe(open);
      expect(await events(page)).toEqual([]);

      // A plain click on the selected text drops the selection and toggles.
      await page.mouse.click(text.left + 40, text.y);
      await settle(page);
      expect(await diff.evaluate((el: any) => el.open)).toBe(!open);
      expect(await selected()).toBe('');

      // Elsewhere on the text, so that it does not count as a second click.
      await diff.evaluate((el: any, value) => { el.open = value; return el.updateComplete; }, open);
      await page.mouse.dblclick(text.left + 60, text.y);
      await settle(page);
      expect(await selected()).toMatch(/collapsed/);
      expect(await diff.evaluate((el: any) => el.open)).toBe(open);
      await page.evaluate(() => getSelection()!.removeAllRanges());
    }

    // The keyboard toggles whatever is selected.
    await title.evaluate((el) => getSelection()!.selectAllChildren(el));
    await title.focus();
    await page.keyboard.press('Enter');
    await expect(diff).not.toHaveAttribute('open', '');
    await page.keyboard.press('Space');
    await expect(diff).toHaveAttribute('open', '');
  });

  test('find-in-page (beforematch) on the hidden lines opens it with the reason find', async ({ page }) => {
    const supported = await page.evaluate(() => 'onbeforematch' in HTMLElement.prototype);
    test.skip(!supported, 'hidden="until-found" is not supported by this engine');
    await record(page, ['void-open']);
    await page.locator('#collapsed void-diff-body').evaluate((el) => el.dispatchEvent(new Event('beforematch', { bubbles: true })));
    await expect(page.locator('#collapsed')).toHaveAttribute('open', '');
    expect(await events(page)).toEqual([['void-open', { reason: 'find' }]]);
  });
});

test.describe('comments', () => {
  test('one line is the tab stop, the first that can take a comment; no other line gets an attribute', async ({ page }) => {
    const stops = await page.locator('#comment').evaluate((diff) => Array.from(diff.querySelectorAll('void-diff-line[tabindex]')).map((l) => l.textContent));
    expect(stops).toEqual(['let sum = 0;']);
    const written = await page.locator('#comment').evaluate((diff) => Array.from(diff.querySelectorAll('void-diff-line')).filter((l) => l.hasAttribute('aria-description')).length);
    expect(written).toBe(1);
  });

  test('a press in the gutter comments on that line: left for a removed line, right for the others; a press on the text does not', async ({ page }) => {
    await record(page, ['void-diff-comment']);
    for (const sel of ['#comment void-diff-line[kind="del"]', '#comment void-diff-line[kind="add"]', '#comment void-diff-line[kind="context"]']) {
      const r = await box(page, sel);
      await page.mouse.click(r.x + 8, r.y + r.height / 2);
    }
    const line = await box(page, '#comment void-diff-line[kind="add"]');
    await page.mouse.click(line.right - 20, line.y + line.height / 2);
    // A line with no number takes no comment.
    const plain = await box(page, '#comment void-diff-line:not([old]):not([new])');
    await page.mouse.click(plain.x + 8, plain.y + plain.height / 2);
    expect(await events(page)).toEqual([
      ['void-diff-comment', { side: 'left', line: 11 }],
      ['void-diff-comment', { side: 'right', line: 11 }],
      ['void-diff-comment', { side: 'right', line: 12 }],
    ]);
  });

  test('the + shows in the gutter of a line under the pointer', async ({ page }) => {
    const line = page.locator('#comment void-diff-line[kind="add"]');
    expect(await line.evaluate((el) => getComputedStyle(el).backgroundImage)).toBe('none');
    await line.hover();
    expect(await line.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('gradient');
    // The fill of the line is still there under it.
    expect(await line.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  });

  test('keyboard: the arrows move the stop over the lines that take a comment (not the thread), Enter and Space comment', async ({ page }) => {
    await record(page, ['void-diff-comment']);
    const lines = page.locator('#comment void-diff-line');
    await lines.first().focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#comment void-diff-line[kind="del"]')).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#comment void-diff-line[kind="context"]')).toBeFocused();
    await page.keyboard.press('Space');
    // The last line has no number: the stop stays.
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#comment void-diff-line[kind="context"]')).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(page.locator('#comment void-diff-line[kind="add"]')).toBeFocused();
    expect(await events(page)).toEqual([
      ['void-diff-comment', { side: 'left', line: 11 }],
      ['void-diff-comment', { side: 'right', line: 12 }],
    ]);
    const stops = await page.locator('#comment').evaluate((diff) => diff.querySelectorAll('void-diff-line[tabindex]').length);
    expect(stops).toBe(1);
    // Tab from the stop leaves the lines.
    await page.keyboard.press('Tab');
    await expect(page.locator('#thread-input')).toBeFocused();
  });

  test('keys are remappable and cancellable', async ({ page }) => {
    await record(page, ['void-diff-comment']);
    await page.locator('#comment').evaluate((el) => el.setAttribute('keys', '{"activate":["c"]}'));
    await page.locator('#comment void-diff-line').first().focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('c');
    await page.locator('#comment void-diff-line').first().evaluate((el) => el.addEventListener('keydown', (e) => e.preventDefault()));
    await page.keyboard.press('c');
    expect(await events(page)).toEqual([['void-diff-comment', { side: 'right', line: 10 }]]);
  });

  test('a thread is left alone: typing, Space, Enter and the arrows in its fields, and clicks in it', async ({ page }) => {
    await record(page, ['void-diff-comment']);
    const input = page.locator('#thread-input');
    await input.click();
    await page.keyboard.type('a b');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    await expect(input).toHaveValue('a b');
    await expect(input).toBeFocused();
    const text = page.locator('#thread-text');
    await text.click();
    await page.keyboard.type('one');
    await page.keyboard.press('Enter');
    await page.keyboard.type('two ');
    await page.keyboard.press('ArrowUp');
    await expect(text).toHaveValue('one\ntwo ');
    await page.locator('#thread-send').click();
    const thread = await box(page, '#thread');
    await page.mouse.click(thread.x + 4, thread.y + 4);
    expect(await events(page)).toEqual([]);
  });

  test('a thread sits under the line before it, as wide as the diff', async ({ page }) => {
    const m = await page.locator('#thread').evaluate((thread) => {
      thread.scrollIntoView({ block: 'center' });
      const r = (el: Element) => el.getBoundingClientRect();
      return { line: r(thread.previousElementSibling!), thread: r(thread), next: r(thread.nextElementSibling!), whiteSpace: getComputedStyle(thread).whiteSpace, font: getComputedStyle(thread).fontFamily, code: getComputedStyle(thread.previousElementSibling!).fontFamily };
    });
    expect(m.thread.top).toBeCloseTo(m.line.bottom, 0);
    expect(m.next.top).toBeCloseTo(m.thread.bottom, 0);
    expect(m.thread.width).toBeCloseTo(m.line.width, 0);
    expect(m.whiteSpace).toBe('normal');
    expect(m.font, 'a thread is in the interface face, not the code face').not.toBe(m.code);
  });

  test('split: the stop moves between the sides and down a side, skipping spacers; the event carries the cell\'s side and line', async ({ page }) => {
    await record(page, ['void-diff-comment']);
    const cell = (sel: string) => page.locator(`#comment-split ${sel}`);
    await expect(cell('void-diff-cell').first()).toHaveAttribute('tabindex', '0');
    await cell('void-diff-cell').first().focus();
    await page.keyboard.press('ArrowRight');
    await expect(cell('void-diff-cell[side="right"]').first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(cell('void-diff-cell[side="right"][kind="add"]')).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowLeft');
    await expect(cell('void-diff-cell[side="left"][line="3"]')).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(cell('void-diff-cell[side="left"][kind="del"]')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    // The spacer opposite takes no comment: the focus stays.
    await expect(cell('void-diff-cell[side="left"][kind="del"]')).toBeFocused();
    await page.keyboard.press('Space');
    const empty = await box(page, '#comment-split void-diff-cell[kind="empty"]');
    await page.mouse.click(empty.x + 8, empty.y + empty.height / 2);
    expect(await events(page)).toEqual([
      ['void-diff-comment', { side: 'right', line: 2 }],
      ['void-diff-comment', { side: 'left', line: 2 }],
    ]);
  });

  test('split: a thread with a side sits under that column, one without spans both', async ({ page }) => {
    const left = await box(page, '#comment-split void-diff-cell[side="left"]');
    const right = await box(page, '#comment-split void-diff-cell[side="right"]');
    const tl = await box(page, '#thread-left');
    const tr = await box(page, '#thread-right');
    const tb = await box(page, '#thread-both');
    expect(tl.x).toBeCloseTo(left.x, 0);
    expect(tl.width).toBeCloseTo(left.width, 0);
    expect(tr.x).toBeCloseTo(right.x, 0);
    expect(tr.width).toBeCloseTo(right.width, 0);
    expect(tb.x).toBeCloseTo(left.x, 0);
    expect(tb.right).toBeCloseTo(right.right, 0);
  });

  test('split: a thread on one side keeps the line between the sides, and a full-width thread after it keeps its whole top rule', async ({ page }) => {
    const m = await page.evaluate(() => {
      const cs = (sel: string) => getComputedStyle(document.querySelector(sel)!);
      const seam = cs('#comment-split void-diff-cell + void-diff-cell');
      return {
        seam: [seam.borderLeftStyle, seam.borderLeftWidth, seam.borderLeftColor],
        left: [cs('#thread-left').borderRightStyle, cs('#thread-left').borderRightWidth, cs('#thread-left').borderRightColor],
        right: [cs('#thread-right').borderLeftStyle, cs('#thread-right').borderLeftWidth, cs('#thread-right').borderLeftColor],
        both: [cs('#thread-both').borderTopStyle, cs('#thread-both').borderTopWidth],
        bothSides: [cs('#thread-both').borderLeftStyle, cs('#thread-both').borderRightStyle],
      };
    });
    expect(m.seam[0]).not.toBe('none');
    expect(m.left, 'the left thread ends at the seam').toEqual(m.seam);
    expect(m.right, 'the right thread starts at the seam').toEqual(m.seam);
    expect(m.both[0], 'the full-width thread after a side thread keeps its top rule').not.toBe('none');
    expect(parseFloat(m.both[1])).toBeGreaterThan(0);
    expect(m.bothSides).toEqual(['none', 'none']);
  });
});

test.describe('right to left', () => {
  test.beforeEach(async ({ page }) => {
    await page.evaluate(() => document.documentElement.setAttribute('dir', 'rtl'));
    await settle(page);
  });

  test('the body opens at the start of the lines: the gutter and the short lines are in view', async ({ page }) => {
    const m = await page.locator('#sticky').evaluate((diff) => {
      diff.scrollIntoView({ block: 'start' });
      const body = diff.querySelector('void-diff-body') as HTMLElement;
      const b = body.getBoundingClientRect();
      const short = diff.querySelector('void-diff-line[old="8"]')!;
      const range = document.createRange();
      range.selectNodeContents(short);
      const text = range.getBoundingClientRect();
      const cs = (el: Element) => getComputedStyle(el).direction;
      return {
        scrolls: body.scrollWidth > body.clientWidth + 1,
        scrollLeft: body.scrollLeft,
        body: { left: b.left, right: b.right },
        line: short.getBoundingClientRect().left,
        text: { left: text.left, right: text.right },
        bodyDir: cs(body),
        lineDir: cs(short),
        titleDir: cs(diff.querySelector('void-diff-title')!),
      };
    });
    expect(m.scrolls, 'a long line makes the body scroll').toBe(true);
    expect(m.scrollLeft).toBe(0);
    expect(m.line).toBeCloseTo(m.body.left, 0);
    expect(m.text.left, 'a short line is in view').toBeGreaterThanOrEqual(m.body.left);
    expect(m.text.right).toBeLessThanOrEqual(m.body.right);
    expect(m).toMatchObject({ bodyDir: 'ltr', lineDir: 'ltr', titleDir: 'rtl' });
  });

  test('threads, expand bars and the empty notice read right to left; the code does not', async ({ page }) => {
    const m = await page.evaluate(() => {
      const cs = (sel: string) => getComputedStyle(document.querySelector(sel)!);
      return {
        thread: cs('#thread-left').direction,
        threadAlign: cs('#thread-both').textAlign,
        expand: cs('#expand-up').direction,
        empty: cs('#empty void-diff-empty').direction,
        emptyAlign: cs('#empty void-diff-empty').textAlign,
        line: cs('#expand void-diff-line').direction,
        cell: cs('#comment-split void-diff-cell').direction,
      };
    });
    expect(m.thread).toBe('rtl');
    expect(['start', 'right']).toContain(m.threadAlign);
    expect(m.expand).toBe('rtl');
    expect(m.empty).toBe('rtl');
    expect(m.emptyAlign).toBe('center');
    expect(m.line).toBe('ltr');
    expect(m.cell).toBe('ltr');
  });

  test('a split diff keeps the old file on the left', async ({ page }) => {
    const left = await box(page, '#comment-split void-diff-cell[side="left"]');
    const right = await box(page, '#comment-split void-diff-cell[side="right"]');
    expect(left.x).toBeLessThan(right.x);
  });

  test('a split thread on one side keeps the seam between the two sides', async ({ page }) => {
    const m = await page.evaluate(() => {
      const cs = (sel: string) => getComputedStyle(document.querySelector(sel)!);
      const l = cs('#thread-left');
      const r = cs('#thread-right');
      return { lL: l.borderLeftStyle, lR: l.borderRightStyle, rL: r.borderLeftStyle, rR: r.borderRightStyle };
    });
    expect(m.lR, 'left thread: seam on its right').not.toBe('none');
    expect(m.lL).toBe('none');
    expect(m.rL, 'right thread: seam on its left').not.toBe('none');
    expect(m.rR).toBe('none');
  });
});

test.describe('expand bars', () => {
  test('a bare bar is a named button that fires void-diff-expand with its range', async ({ page }) => {
    await record(page, ['void-diff-expand']);
    const bar = page.locator('#expand-up');
    await expect(bar).toHaveAttribute('role', 'button');
    await expect(page.getByRole('button', { name: 'Show lines above' })).toHaveCount(1);
    await bar.click();
    await bar.focus();
    await page.keyboard.press('Enter');
    const expected = { direction: 'up', start: 1, end: 9, hunk: 'h1' };
    expect(await events(page)).toEqual([['void-diff-expand', expected], ['void-diff-expand', expected]]);
  });

  test('a bar with buttons is not a button; each button fires with its own direction, the text beside them nothing', async ({ page }) => {
    await record(page, ['void-diff-expand']);
    const bar = page.locator('#expand-buttons');
    expect(await bar.getAttribute('role')).toBeNull();
    expect(await bar.getAttribute('tabindex')).toBeNull();
    await page.locator('#expand-down').click();
    await page.locator('#expand-all').focus();
    await page.keyboard.press('Enter');
    await page.locator('#expand-text').click();
    expect(await events(page)).toEqual([
      ['void-diff-expand', { direction: 'down', start: 11, end: 39, hunk: 'h2' }],
      ['void-diff-expand', { direction: 'all', start: 11, end: 39, hunk: 'h2' }],
    ]);
  });

  test('the bars span the diff and are not copied with the code', async ({ page }) => {
    const bar = await box(page, '#expand-up');
    const line = await box(page, '#expand void-diff-line');
    expect(bar.width).toBeCloseTo(line.width, 0);
    const selected = await page.locator('#expand void-diff-body').evaluate((el) => {
      const sel = getSelection()!;
      sel.selectAllChildren(el);
      const text = sel.toString();
      sel.removeAllRanges();
      return text;
    });
    expect(selected).toContain('ten');
    expect(selected).not.toContain('29 hidden lines');
  });
});

test.describe('syntax colours', () => {
  for (const scheme of ['dark', 'light']) test(`${scheme}: a highlighter's spans keep their colour inside ins and del, at 4.5:1 or more over the fills`, async ({ page }) => {
    await page.evaluate((s) => document.documentElement.setAttribute('data-theme', s), scheme);
    await settle(page);
    const ratios = await page.locator('#syntax').evaluate((diff) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      const rgba = (css: string): [number, number, number, number] => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = '#000';
        ctx.fillStyle = css;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        return [r, g, b, a / 255];
      };
      const over = (top: number[], under: number[]): number[] => top.slice(0, 3).map((c, i) => c * top[3] + under[i] * (1 - top[3])).concat(1);
      const lum = (c: number[]) => {
        const f = (v: number) => {
          const s = v / 255;
          return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
      };
      const ratio = (a: number[], b: number[]) => {
        const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
        return (x + 0.05) / (y + 0.05);
      };
      // The backdrop of a span: every fill from the page up to it.
      const backdrop = (el: Element): number[] => {
        const chain: Element[] = [];
        for (let e: Element | null = el; e; e = e.parentElement) chain.unshift(e);
        let base = [255, 255, 255, 1];
        for (const e of chain) {
          const c = rgba(getComputedStyle(e).backgroundColor);
          if (c[3] > 0) base = over(c, base);
        }
        return base;
      };
      const out: Record<string, number> = {};
      const style = getComputedStyle(document.documentElement);
      for (const span of Array.from(diff.querySelectorAll('span[class^="tok-"]'))) {
        const token = `--void-color-syntax-${({ k: 'keyword', s: 'string', c: 'comment', n: 'number', f: 'function', t: 'type', o: 'operator', p: 'punctuation' } as Record<string, string>)[span.className.slice(4)]}`;
        const own = rgba(getComputedStyle(span).color);
        const want = style.getPropertyValue(token).trim();
        if (!want) throw new Error(`${token} is not defined`);
        // The colour is the token's, not the inherited ink of ins or del.
        const ink = rgba(want);
        if (own.some((v, i) => Math.abs(v - ink[i]) > 2)) throw new Error(`${span.className} is ${own}, not ${token} ${ink}`);
        const where = `${span.closest('void-diff-line')!.getAttribute('kind')}${span.closest('ins, del') ? ' word' : ''} ${span.className}`;
        out[where] = ratio(own, backdrop(span));
      }
      return out;
    });
    expect(Object.keys(ratios).length).toBeGreaterThanOrEqual(12);
    for (const [where, r] of Object.entries(ratios)) expect(r, where).toBeGreaterThanOrEqual(4.5);
  });
});
