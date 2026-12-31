// SPDX-License-Identifier: MIT
//
// Every visible text of a page: how large it is drawn, how long its sentence is, and whether something cuts it off.
import type { Page } from '@playwright/test';

export type TextRun = {
  text: string;
  /** Where it is, for a failure message. */
  where: string;
  /** Its size in CSS pixels as drawn: an SVG's own scale counts. */
  size: number;
  /** The words of the block it stands in, or of the text itself when it is code or a key in a sentence. */
  words: number;
  /** A box that hides what does not fit, or an ellipsis, takes part of it away. */
  cut: boolean;
};

export const readText = (page: Page): Promise<TextRun[]> =>
  page.evaluate(() => {
    const words = (s: string) => (s.match(/[\p{L}\p{N}][^\s]*/gu) ?? []).length;
    const name = (el: Element) => el.localName + (el.classList.length ? `.${el.classList[0]}` : '');
    const inline = (el: Element) => getComputedStyle(el).display.startsWith('inline') && !(el instanceof SVGElement);
    const runs: TextRun[] = [];

    /** Text for screen readers only: a box of a pixel, or one that is clipped away. */
    const unseen = (el: Element) => {
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return true;
      for (let at: Element | null = el; at; at = at.parentElement) {
        const s = getComputedStyle(at);
        if (s.clipPath === 'inset(50%)' || (s.position === 'absolute' && s.clip !== 'auto')) return true;
        if (s.overflowX !== 'visible' && s.display !== 'contents' && s.display !== 'inline' && (at.clientWidth <= 1 || at.clientHeight <= 1)) return true;
      }
      return false;
    };

    const isCut = (el: Element, range: Range) => {
      const text = range.getBoundingClientRect();
      for (let at: Element | null = el; at && at !== document.body; at = at.parentElement) {
        const s = getComputedStyle(at);
        if (s.display === 'contents' || s.display === 'inline' || at instanceof SVGElement) continue;
        // What scrolls can be brought into sight.
        if (/auto|scroll/.test(s.overflowX + s.overflowY)) return false;
        if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
        const box = at.getBoundingClientRect();
        // A line box is taller than its letters, so a fifth of it may lie outside.
        const slack = text.height * 0.2;
        if (s.overflowX !== 'visible' && (text.left < box.left - 1 || text.right > box.right + 1)) return true;
        if (s.overflowY !== 'visible' && (text.top < box.top - slack || text.bottom > box.bottom + slack)) return true;
      }
      return false;
    };

    const roots: (Document | ShadowRoot)[] = [document];
    for (const root of roots) {
      for (const el of root.querySelectorAll('*')) if (el.shadowRoot) roots.push(el.shadowRoot);
      const walker = document.createTreeWalker(root === document ? document.body : root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const el = node.parentElement;
        const text = node.textContent!.replace(/\s+/g, ' ').trim();
        if (!el || !text || /^(script|style|title|option|textarea|template)$/.test(el.localName) || unseen(el)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        if (!range.getBoundingClientRect().width) continue;
        let block: Element = el;
        while (inline(block) && getComputedStyle(block).display === 'inline' && block.parentElement) block = block.parentElement;
        const scale = el instanceof SVGGraphicsElement ? (el.getScreenCTM()?.a ?? 1) : 1;
        runs.push({
          text,
          where: `${name(block.parentElement ?? block)} > ${name(el)}`,
          size: Math.round(parseFloat(getComputedStyle(el).fontSize) * scale * 100) / 100,
          words: el.closest('code, kbd, svg') ? words(text) : Math.max(words(text), words([...block.childNodes].filter((n) => n.nodeType === 3 || (n instanceof Element && getComputedStyle(n).display === 'inline')).map((n) => n.textContent).join(' '))),
          cut: isCut(el, range),
        });
      }
      for (const field of root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input:not([type=checkbox], [type=radio], [type=range], [type=file], [type=hidden], [type=color]), textarea, select')) {
        const text = field instanceof HTMLSelectElement ? (field.selectedOptions[0]?.text ?? '') : field.value || field.placeholder;
        if (!text.trim() || unseen(field)) continue;
        runs.push({
          text: text.trim(),
          where: name(field),
          size: parseFloat(getComputedStyle(field).fontSize),
          words: words(text),
          cut: field instanceof HTMLInputElement && field.scrollWidth > field.clientWidth + 1,
        });
      }
    }
    return runs;
  });
