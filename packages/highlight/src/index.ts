// SPDX-License-Identifier: MIT
import { VoidCode } from '@voidable/ui/components/code';
import { attachHighlighter } from './code.js';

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

// The class the page uses, which is another copy's when two copies of @voidable/ui are loaded.
attachHighlighter((customElements.get('void-code') as typeof VoidCode | undefined) ?? VoidCode);
