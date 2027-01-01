// SPDX-License-Identifier: MIT
//
// An icon in a badge or a tag stands on the line of the word, centred on the control, and does not move the control off
// the line of the text beside it. An inline flex box takes the baseline of its first item, so an icon before the word
// used to lend its foot; in a badge, a grid, it stood in a row of its own above the word. A button has no such empty
// line: applications spread its content over its width, and one more item would move the word.
import { test, expect, load, settle, type Page } from '../helpers/test';

const SVG = '<svg data-icon viewBox="0 0 16 16" width="SIZE" height="SIZE" fill="currentColor" aria-hidden="true"><circle cx="8" cy="8" r="6"></circle></svg>';
const icon = (size: number) => SVG.replaceAll('SIZE', String(size));
const DOT = '<void-status-dot data-icon status="online"></void-status-dot>';
const SIZES = ['sm', 'md', 'lg'] as const;
const DIRS = ['ltr', 'rtl'] as const;
/** The drawing without the empty line that carries the baseline: what the control looked like before it had one. */
const WITHOUT_LINE = '<style>void-tag::before, void-badge::before { content: none !important; }</style>';
/** A badge of only a number or words is centred by its capitals, one with an icon by its line: they differ by this much at most. */
const TRIMMED = 0.6;
/** The badge as it was laid out before: a grid. */
const AS_GRID = '<style>void-badge { display: inline-grid !important; place-content: center !important; } void-badge::before { content: none !important; }</style>';

async function show(page: Page, html: string): Promise<void> {
  await page.evaluate((html) => {
    document.getElementById('root')!.innerHTML = html;
    return document.fonts.ready.then(() => undefined);
  }, html);
  await settle(page);
}

/** Boxes of the control, its icon and its word, and how much lower the word's baseline is than that of the text before it. */
function measure(page: Page) {
  return page.evaluate(() => {
    const control = document.querySelector('[data-control]')!;
    const find = (root: Node) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) if (walker.currentNode.textContent!.trim()) return walker.currentNode;
      return null;
    };
    const rect = (r: DOMRect) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, middle: (r.top + r.bottom) / 2 });
    const text = find(control);
    const range = document.createRange();
    if (text) range.selectNodeContents(text);
    const image = control.querySelector('[data-icon]');
    const result = {
      box: rect(control.getBoundingClientRect()),
      word: text ? rect(range.getBoundingClientRect()) : null,
      icon: image ? rect(image.getBoundingClientRect()) : null,
      low: 0,
    };
    // The foot of an empty inline-block is on the baseline of the text it follows. A badge of only words is laid out
    // otherwise while it holds the mark, so both are marked at once and what that moved is taken off again.
    const mark = (node: Node) => {
      const run = document.createElement('span');
      const mark = document.createElement('span');
      mark.style.cssText = 'display:inline-block;width:0;height:0';
      node.parentNode!.replaceChild(run, node);
      run.append(node, mark);
      return { y: () => mark.getBoundingClientRect().bottom, remove: () => run.replaceWith(node) };
    };
    const top = (node: Node) => {
      const r = document.createRange();
      r.selectNodeContents(node);
      return r.getBoundingClientRect().top;
    };
    const beside = document.querySelector('[data-line]')?.firstChild;
    if (text && beside) {
      const drawn = top(text) - top(beside);
      const marks = [mark(text), mark(beside)] as const;
      result.low = marks[0].y() - marks[1].y() + drawn - (top(text) - top(beside));
      for (const m of marks) m.remove();
    }
    return result;
  });
}

const line = (control: string, dir = 'ltr') => `<p data-line dir="${dir}" style="margin:0">Ref ${control}</p>`;

for (const dir of DIRS) {
  test(`BadgeIconStandsBesideWord: ${dir}`, async ({ page }) => {
    await load(page, '/blank');
    for (const size of SIZES) {
      const badge = (content: string) => line(`<void-badge data-control size="${size}">${content}</void-badge>`, dir);
      await show(page, badge('Word'));
      const plain = await measure(page);
      for (const [kind, mark] of Object.entries({ icon: icon(12), dot: DOT })) {
        for (const before of [true, false]) {
          const name = `${size}, ${kind} ${before ? 'before' : 'after'} the word`;
          await show(page, badge(before ? `${mark} Word` : `Word ${mark}`));
          const { box, icon: image, word } = await measure(page);
          expect(Math.abs(box.height - plain.box.height), `${name}: ${box.height}px tall, ${plain.box.height}px without`).toBeLessThanOrEqual(0.1);
          const leftOfWord = before === (dir === 'ltr');
          const gap = leftOfWord ? word!.left - image!.right : image!.left - word!.right;
          expect(Math.abs(gap - 4), `${name}: the gap is ${gap}px`).toBeLessThanOrEqual(0.5);
          expect(Math.abs(image!.middle - box.middle), `${name}: the icon is centred`).toBeLessThanOrEqual(0.5);
        }
      }
      // A number alone: as large as it was when the badge was a grid, the number in the middle.
      await show(page, AS_GRID + badge('3'));
      const was = await measure(page);
      await show(page, badge('3'));
      const { box, word } = await measure(page);
      expect(Math.abs(box.width - was.box.width), `${size}: ${box.width}px wide, was ${was.box.width}px`).toBeLessThanOrEqual(0.1);
      expect(Math.abs(box.height - was.box.height), `${size}: ${box.height}px tall, was ${was.box.height}px`).toBeLessThanOrEqual(0.1);
      expect(Math.abs(word!.top - box.top - (was.word!.top - was.box.top)), `${size}: the number is as high as it was, but for its centring`).toBeLessThanOrEqual(TRIMMED);
      expect(Math.abs((word!.left + word!.right - box.left - box.right) / 2), `${size}: the number is in the middle`).toBeLessThanOrEqual(0.5);
    }
  });
}

const CONTROLS: Record<string, (size: string, content: string) => string> = {
  badge: (size, content) => `<void-badge data-control size="${size}">${content}</void-badge>`,
  tag: (size, content) => `<void-tag data-control size="${size}">${content}</void-tag>`,
  'removable tag': (size, content) => `<void-tag data-control removable size="${size}">${content}</void-tag>`,
};
const CONTENTS: Record<string, string> = {
  'no icon': 'Word',
  'icon before': `${icon(14)} Word`,
  'icon after': `Word ${icon(14)}`,
  'dot before': `${DOT} Word`,
};

for (const [control, markup] of Object.entries(CONTROLS)) {
  test(`IconDoesNotMoveBaseline: ${control}`, async ({ page }) => {
    await load(page, '/blank');
    for (const size of SIZES) {
      for (const [content, html] of Object.entries(CONTENTS)) {
        await show(page, line(markup(size, html)));
        const { low } = await measure(page);
        expect(Math.abs(low), `${size}, ${content}: the word is ${low}px lower than the text`).toBeLessThanOrEqual(0.5);
      }
    }
  });

  test(`IconStaysCentred: ${control}, and the word stays where it was`, async ({ page }) => {
    await load(page, '/blank');
    for (const dir of DIRS) {
      for (const size of SIZES) {
        const inside = async (html: string) => {
          await show(page, html);
          const { box, icon: image, word } = await measure(page);
          return { width: box.width, height: box.height, wordTop: word!.top - box.top, wordLeft: word!.left - box.left, off: image ? image.middle - box.middle : 0 };
        };
        const plain = await inside(line(markup(size, 'Word'), dir));
        for (const [content, html] of Object.entries(CONTENTS)) {
          const name = `${dir}, ${size}, ${content}`;
          const now = await inside(line(markup(size, html), dir));
          const was = await inside(WITHOUT_LINE + line(markup(size, html), dir));
          expect(Math.abs(now.off), `${name}: the icon is ${now.off}px off the middle`).toBeLessThanOrEqual(0.5);
          expect(Math.abs(now.wordTop - plain.wordTop), `${name}: the word is as high as without an icon`).toBeLessThanOrEqual(control === 'badge' ? TRIMMED : 0.5);
          for (const key of ['width', 'height', 'wordTop', 'wordLeft'] as const) {
            expect(Math.abs(now[key] - was[key]), `${name}: ${key} is ${now[key]}, was ${was[key]}`).toBeLessThanOrEqual(0.1);
          }
        }
      }
    }
  });
}

for (const dir of DIRS) {
  test(`ButtonLayoutsKeepTheirPlaces: space-between, ${dir}`, async ({ page }) => {
    await load(page, '/blank');
    for (const size of SIZES) {
      await show(page, `<div dir="${dir}"><void-button data-control size="${size}" style="width: 300px; justify-content: space-between">Word ${icon(16)}</void-button></div>`);
      const { box, icon: image, word } = await measure(page);
      const inset = await page.locator('void-button').evaluate((el) => {
        const style = getComputedStyle(el);
        return { left: parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft), right: parseFloat(style.borderRightWidth) + parseFloat(style.paddingRight) };
      });
      const [first, last] = dir === 'ltr' ? [word!, image!] : [image!, word!];
      expect(Math.abs(box.width - 300), `${size}: ${box.width}px wide`).toBeLessThanOrEqual(0.1);
      expect(Math.abs(first.left - box.left - inset.left), `${size}: the first starts at the left padding`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(box.right - last.right - inset.right), `${size}: the last ends at the right padding`).toBeLessThanOrEqual(0.5);
    }
  });
}
