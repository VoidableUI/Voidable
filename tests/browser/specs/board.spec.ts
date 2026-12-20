// SPDX-License-Identifier: MIT
//
// Real-browser checks for the CSS-only <void-board> pattern: lanes sit side
// by side and scroll sideways instead of wrapping, the column width token
// applies (capped at 85% of the board), columns are as tall as the tallest,
// a bounded board scrolls each column under a sticky head, an empty column
// shows its dashed area, and nothing overflows a 390px page. In every skin.
import { test, expect, load, settle, type Page } from '../helpers/test';

const card = (n: number) => `
  <void-card>
    <void-card-header>
      <void-card-title><a href="#c${n}">Card ${n}</a></void-card-title>
    </void-card-header>
    <void-card-body>Description of card ${n}.</void-card-body>
  </void-card>`;

const column = (name: string, cards: number, start = 0, badge = false) => `
  <void-board-column data-lane="${name}">
    <void-board-column-head>
      <h2>${name}</h2>
      ${badge ? `<void-badge color="info" variant="outline">${cards}</void-badge>` : `<span data-void-type="caption">${cards}</span>`}
      <void-actions><void-button size="sm" variant="ghost">Add</void-button></void-actions>
    </void-board-column-head>
    ${Array.from({ length: cards }, (_, i) => card(start + i)).join('')}
  </void-board-column>`;

const BOARD = (attrs = '') => `
  <void-page>
    <void-board role="group" aria-label="Release board" ${attrs}>
      ${column('Todo', 6, 0)}
      ${column('Doing', 2, 10, true)}
      ${column('Empty', 0)}
      <void-board-column data-lane="Review">
        <void-board-column-head><h2>Review</h2><span data-void-type="caption">1</span></void-board-column-head>
        ${card(20)}
      </void-board-column>
      ${column('Done', 3, 30)}
    </void-board>
  </void-page>`;

async function mount(page: Page, html: string, skin = 'none'): Promise<void> {
  // The blank page loads the theme only; without its stylesheet the attribute does nothing.
  if (skin !== 'none') await page.addStyleTag({ url: `/build/${skin}.css` });
  await page.evaluate(([markup, s]) => {
    if (s !== 'none') document.documentElement.setAttribute('data-void-skin', s);
    document.querySelector('main')!.innerHTML = markup;
  }, [html, skin] as const);
  await settle(page);
}

/** Each lane as it is drawn: its head across, its own box down (the box is wider, with room for the cards' shadows). */
const lanes = (page: Page) =>
  page.locator('void-board-column').evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      const head = el.querySelector('void-board-column-head')!.getBoundingClientRect();
      return { x: head.x, y: r.y, w: head.width, h: r.height };
    }),
  );

for (const skin of ['none', 'loft', 'slab']) {
  test(`void-board keeps its lanes on one row and scrolls sideways (${skin})`, async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 900 });
    await load(page, '/blank');
    await mount(page, BOARD(), skin);

    const rects = await lanes(page);
    expect(rects).toHaveLength(5);
    // At rest the board is not scrolled, and its first lane starts where the page's content does.
    const rest = await page.locator('void-board').evaluate((el) => {
      const ring = parseFloat(getComputedStyle(el).paddingInlineStart);
      return { scrollLeft: el.scrollLeft, ring, edge: el.getBoundingClientRect().x + ring };
    });
    expect(rest.scrollLeft).toBe(0);
    expect(rest.ring).toBeGreaterThan(0);
    expect(Math.abs(rects[0].x - rest.edge)).toBeLessThan(0.5);
    // One row: every lane starts at the same top, each to the right of the last.
    for (let i = 1; i < rects.length; i++) {
      expect(Math.abs(rects[i].y - rects[0].y)).toBeLessThan(1);
      expect(rects[i].x).toBeGreaterThan(rects[i - 1].x + rects[i - 1].w - 1);
    }
    // 18rem columns, all as tall as the tallest (the empty one included).
    for (const r of rects) {
      expect(Math.abs(r.w - 18 * 16)).toBeLessThan(1);
      expect(Math.abs(r.h - rects[0].h)).toBeLessThan(1);
    }

    // Neither the lane nor the board cuts off a card's shadow or focus ring: there is room beside and below.
    const room = await page.locator('void-board-column[data-lane="Todo"]').evaluate((el) => {
      const lane = el.getBoundingClientRect();
      const box = el.parentElement!.getBoundingClientRect();
      const card = el.querySelector('void-card:last-of-type')!.getBoundingClientRect();
      return Math.min(card.left - lane.left, lane.right - card.right, lane.bottom - card.bottom, card.left - box.left, box.bottom - card.bottom);
    });
    expect(room).toBeGreaterThanOrEqual(4);

    const board = page.locator('void-board');
    const m = await board.evaluate((el) => ({
      scroll: el.scrollWidth,
      client: el.clientWidth,
      snap: getComputedStyle(el).scrollSnapType,
      docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    expect(m.scroll).toBeGreaterThan(m.client);
    expect(m.snap).toMatch(/^inline( proximity)?$/);
    expect(m.docOverflow).toBeLessThanOrEqual(0);

    // The board scrolls; the page does not.
    await board.evaluate((el) => el.scrollBy({ left: 400, behavior: 'instant' }));
    await expect.poll(() => board.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  });
}

test('void-board column width token applies and is capped at 85% of the board on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await load(page, '/blank');
  await mount(page, BOARD('style="--void-board-column-width: 22rem; --void-board-gap: 2rem"'));
  let rects = await lanes(page);
  expect(Math.abs(rects[0].w - 22 * 16)).toBeLessThan(1);
  expect(Math.abs(rects[1].x - (rects[0].x + rects[0].w) - 32)).toBeLessThan(1);

  await page.setViewportSize({ width: 390, height: 844 });
  await mount(page, BOARD());
  rects = await lanes(page);
  const boardWidth = await page.locator('void-board').evaluate((el) => el.clientWidth);
  expect(rects[0].w).toBeLessThanOrEqual(boardWidth * 0.85 + 1);
  // The next lane peeks in at the edge.
  expect(rects[1].x).toBeLessThan(390);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('a bounded void-board scrolls each column under a head that stays in view', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await load(page, '/blank');
  await mount(page, BOARD('style="--void-board-height: 16rem"'));

  const board = await page.locator('void-board').boundingBox();
  expect(board!.height).toBeLessThanOrEqual(16 * 16 + 1);

  const todo = page.locator('void-board-column[data-lane="Todo"]');
  const box = await todo.boundingBox();
  expect(box!.height).toBeLessThanOrEqual(16 * 16);
  const sizes = await todo.evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight }));
  expect(sizes.scroll).toBeGreaterThan(sizes.client);

  const headBefore = await todo.locator('void-board-column-head').boundingBox();
  await todo.evaluate((el) => el.scrollBy({ top: 200, behavior: 'instant' }));
  await expect.poll(() => todo.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  const headAfter = await todo.locator('void-board-column-head').boundingBox();
  expect(Math.abs(headAfter!.y - headBefore!.y)).toBeLessThan(1);

  // The head is opaque, so the cards pass under it and are not seen through it.
  const bg = await todo.locator('void-board-column-head').evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).not.toBe('rgba(0, 0, 0, 0)');
});

test('cards do not show above or beside the head of a padded, filled column while it scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await load(page, '/blank');
  await mount(page, BOARD('style="--void-board-height: 20rem; --void-board-column-surface: var(--void-color-bg-secondary); --void-board-column-padding: 16px"'));
  const todo = page.locator('void-board-column[data-lane="Todo"]');
  const strip = async () => {
    const lane = (await todo.boundingBox())!;
    const head = (await todo.locator('void-board-column-head').boundingBox())!;
    // From the lane's top edge to just above the rule under the head, the full width of the lane.
    return page.screenshot({ clip: { x: lane.x, y: lane.y, width: lane.width, height: head.y + head.height - lane.y - 2 } });
  };
  const atRest = await strip();
  await todo.evaluate((el) => el.scrollBy({ top: 60, behavior: 'instant' }));
  await expect.poll(() => todo.evaluate((el) => el.scrollTop)).toBe(60);
  await settle(page);
  expect((await strip()).equals(atRest), 'the head looks the same with cards scrolled under it').toBe(true);
});

test('an empty void-board-column shows a dashed area; a column with void-empty does not', async ({ page }) => {
  await load(page, '/blank');
  await mount(page, `
    <void-board role="group" aria-label="Board">
      ${column('Empty', 0)}
      <void-board-column data-lane="Explained">
        <void-board-column-head><h2>Explained</h2></void-board-column-head>
        <void-empty size="sm" bordered><p>Nothing is blocked.</p></void-empty>
      </void-board-column>
      ${column('Full', 1)}
    </void-board>`);
  const after = (lane: string) =>
    page.locator(`void-board-column[data-lane="${lane}"]`).evaluate((el) => {
      const s = getComputedStyle(el, '::after');
      return { content: s.content, border: s.borderTopStyle, height: parseFloat(s.height) };
    });
  const empty = await after('Empty');
  expect(empty.border).toBe('dashed');
  expect(empty.height).toBeGreaterThan(40);
  expect((await after('Explained')).content).toBe('none');
  expect((await after('Full')).content).toBe('none');
});

test('void-board-column-head draws its heading as a label with the actions at the far end', async ({ page }) => {
  await load(page, '/blank');
  await mount(page, BOARD());
  const head = page.locator('void-board-column[data-lane="Todo"] void-board-column-head');
  const m = await head.evaluate((el) => {
    const h2 = el.querySelector('h2')!;
    const actions = el.querySelector('void-actions')!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const s = getComputedStyle(h2);
    return { transform: s.textTransform, margin: s.marginTop, actionsEnd: actions.right, headEnd: box.right, borderBottom: getComputedStyle(el).borderBottomStyle };
  });
  expect(m.transform).toBe('uppercase');
  expect(m.margin).toBe('0px');
  expect(Math.abs(m.actionsEnd - m.headEnd)).toBeLessThan(2);
  expect(m.borderBottom).toBe('solid');
  // Heads of a board are one height whatever they hold, so the rules line up.
  const heights = await page.locator('void-board-column-head').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  for (const h of heights) expect(Math.abs(h - heights[0])).toBeLessThan(1);
});

test('void-board takes a focus ring when made focusable for keyboard scrolling', async ({ page }) => {
  await load(page, '/blank');
  await mount(page, BOARD('tabindex="0"'));
  await page.locator('void-board').focus();
  await page.keyboard.press('ArrowRight');
  const outline = await page.locator('void-board').evaluate((el) => getComputedStyle(el).outlineStyle);
  // :focus-visible applies after a programmatic focus followed by a key press.
  expect(['solid', 'auto']).toContain(outline);
});
