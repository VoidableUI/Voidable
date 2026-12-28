// SPDX-License-Identifier: MIT
//
// Shiki's parts: its TextMate tokenizer and its JavaScript regular expression engine (no WebAssembly). Loaded with
// the first language, never before.
import { createJavaScriptRegexEngine } from '@shikijs/engine-javascript';
import { INITIAL, Registry, type IRawGrammar } from '@shikijs/vscode-textmate';
import { kindsOf, theme } from './kinds.js';
import type { Tokenizer } from './tokenize.js';

/**
 * A tokenizer for the first grammar. It has a registry of its own, holding only the grammars it was given, so what
 * a language looks like never depends on which others the page has loaded.
 */
export function createTokenizer(grammars: readonly IRawGrammar[]): Tokenizer {
  // `forgiving`: a pattern the engine cannot translate matches nothing instead of throwing.
  const engine = createJavaScriptRegexEngine({ forgiving: true });
  const registry = new Registry({
    theme,
    onigLib: {
      createOnigScanner: (patterns) => engine.createScanner(patterns),
      createOnigString: (text) => engine.createString(text),
    },
    loadGrammar: (scope) => grammars.find((g) => g.scopeName === scope) ?? null,
  });
  const grammar = registry.loadGrammar(grammars[0]!.scopeName);
  if (!grammar) throw new Error(`No grammar for ${grammars[0]!.scopeName}`);
  return { grammar, initial: INITIAL, kinds: kindsOf(registry.getColorMap()) };
}
