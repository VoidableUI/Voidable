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
  // An application that leaves a grammar out may put an empty module in its place. That is no grammar.
  const own = grammars[0] as Partial<IRawGrammar> | null | undefined;
  if (!own?.scopeName || !own.patterns?.length) throw new Error('The module holds no grammar');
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
  const grammar = registry.loadGrammar(own.scopeName);
  if (!grammar) throw new Error(`No grammar for ${own.scopeName}`);
  return { grammar, initial: INITIAL, kinds: kindsOf(registry.getColorMap()) };
}
