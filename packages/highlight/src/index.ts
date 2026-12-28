// SPDX-License-Identifier: MIT
import { VoidCode } from '@voidable/ui/components/code';
import { VoidDiff } from '@voidable/ui/components/diff';
import { CodeHighlighter } from './code.js';
import { DiffHighlighter } from './diff.js';
import { attach } from './highlighter.js';

export {
  DEFAULT_MAX_CHARS,
  detectLanguage,
  HIGHLIGHT_LANGUAGES,
  resolveLanguage,
  tokenClass,
  tokenize,
  type HighlightKind,
  type HighlightLanguage,
  type HighlightToken,
  type TokenizeOptions,
  type TokenizeResult,
} from './tokenize.js';

/** The class the page uses, which is another copy's when two copies of @voidable/ui are loaded. */
const used = <T>(tag: string, own: T): T => (customElements.get(tag) as T | undefined) ?? own;

attach('void-code', used('void-code', VoidCode), (host) => new CodeHighlighter(host));
attach('void-diff', used('void-diff', VoidDiff), (host) => new DiffHighlighter(host));
