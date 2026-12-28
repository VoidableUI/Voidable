// SPDX-License-Identifier: MIT
import type { VoidDiff } from '@voidable/ui/components/diff';
import { Highlighter, type Passage, type Run } from './highlighter.js';
import { leadOf } from './lead.js';
import { chooseLanguage, type HighlightLanguage } from './tokenize.js';

const HUNK = 'void-diff-hunk';
/** What is in a diff and is not its code. */
const OTHER = 'void-diff-thread, void-diff-actions, void-diff-header, void-diff-expand, void-diff-empty';

/**
 * Colours the lines of one `<void-diff>`.
 *
 * Each hunk is read twice, as the old file has it and as the new one does, so a comment or a string that is open at
 * the end of a line goes on in the next line of the same file, whatever lies between them. A line of context, which
 * a unified diff shows once, is coloured as in the new file.
 */
export class DiffHighlighter extends Highlighter<VoidDiff> {
  protected override get _attributes(): string[] {
    return ['kind', 'side'];
  }

  protected _concerns(target: Node): boolean {
    const el = target instanceof Element ? target : target.parentElement;
    const other = el?.closest(OTHER);
    // This diff may itself be in the thread of another.
    return !other || !this._host.contains(other);
  }

  private _title(): string {
    const title = Array.from(this._host.children).find((el) => el.localName === 'void-diff-title');
    return title?.textContent?.trim() ?? '';
  }

  protected _choose(): HighlightLanguage | null {
    return chooseLanguage('', { language: this._host.language, fileName: this._title() });
  }

  protected _passages(): Passage[] | null {
    const passages: Passage[] = [];
    const title = this._title();
    const lead = (language: HighlightLanguage, source: string): string => leadOf(language, source, title);
    for (const hunk of this._host.querySelectorAll(HUNK)) {
      if (hunk.closest('void-diff') !== this._host) continue;
      const old = { owner: hunk, side: 0, runs: [] as Run[], shown: new Set<Text>(), lead };
      const now = { owner: hunk, side: 1, runs: [] as Run[], shown: new Set<Text>(), lead };
      for (const line of hunk.querySelectorAll('void-diff-line, void-diff-cell')) {
        // Not those of a diff in a thread.
        if (line.closest(HUNK) !== hunk) continue;
        const kind = line.getAttribute('kind');
        const cell = line.localName === 'void-diff-cell';
        if (cell && kind === 'empty') continue;
        const all: Run = [];
        const removed = new Set<Text>();
        const inserted = new Set<Text>();
        const changed = (el: Element): boolean => {
          if (el.localName !== 'ins' && el.localName !== 'del') return false;
          const words: Run = [];
          if (!this._collect(el, words, () => false)) return false;
          for (const node of words) (el.localName === 'del' ? removed : inserted).add(node);
          all.push(...words);
          return true;
        };
        if (!this._collect(line, all, changed)) return null;
        if (cell || kind === 'del' || kind === 'add') {
          const side = (cell ? isLeft(line) : kind === 'del') ? old : now;
          side.runs.push(all);
          for (const node of all) side.shown.add(node);
        } else {
          // In both files, but for words that are marked in it: only one of them has those.
          old.runs.push(all.filter((node) => !inserted.has(node)));
          now.runs.push(all.filter((node) => !removed.has(node)));
          for (const node of all) (removed.has(node) ? old : now).shown.add(node);
        }
      }
      passages.push(old, now);
    }
    return passages;
  }
}

/** Without a `side`, the first cell of a row is the old one, as `<void-diff>` has it. */
function isLeft(cell: Element): boolean {
  const side = cell.getAttribute('side');
  return side === 'left' || (side !== 'right' && cell.previousElementSibling?.localName !== 'void-diff-cell');
}
