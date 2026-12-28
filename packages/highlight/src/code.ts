// SPDX-License-Identifier: MIT
import type { VoidCode } from '@voidable/ui/components/code';
import { Highlighter, type Passage, type Run } from './highlighter.js';
import { chooseLanguage, type HighlightLanguage } from './tokenize.js';

const LINE = 'void-code-line';

/** Colours the code of one `<void-code>`. */
export class CodeHighlighter extends Highlighter<VoidCode> {
  /** The code and the title count; the copy button and its announcement do not. */
  protected _concerns(target: Node): boolean {
    if (target === this._host) return true;
    const el = target instanceof Element ? target : target.parentElement;
    return !el || el.closest('pre, void-code-title') !== null;
  }

  protected _choose(source: string): HighlightLanguage | null {
    const fileName = this._host.querySelector('void-code-title')?.textContent ?? '';
    return chooseLanguage(source, { language: this._host.language, fileName });
  }

  /** One text: that of the lines, or of the whole. */
  protected _passages(): Passage[] | null {
    const pre = this._host.querySelector('pre');
    const code = pre?.querySelector('code') ?? pre;
    if (!code) return null;
    const all: Run = [];
    const lines: Run[] = [];
    const plain = this._collect(code, all, (el) => {
      if (el.localName !== LINE) return false;
      const line: Run = [];
      lines.push(line);
      return this._collect(el, line, () => false);
    });
    return plain ? [{ owner: this._host, runs: lines.length ? lines : [all] }] : null;
  }
}
