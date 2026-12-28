// SPDX-License-Identifier: MIT
//
// The plain function: no DOM, no custom elements, so it also runs on a server.
import type { IGrammar, StateStack } from '@shikijs/vscode-textmate';
import type { HighlightKind } from './kinds.js';
import { detectLanguage, loadGrammars, resolveLanguage, type HighlightLanguage } from './languages.js';

export type { HighlightKind } from './kinds.js';
export { detectLanguage, HIGHLIGHT_LANGUAGES, resolveLanguage, type HighlightLanguage } from './languages.js';

/** Longer sources (about 2,000 lines) stay plain: that many elements at once would hold up the page. */
export const DEFAULT_MAX_CHARS = 100_000;
/** A longer line stays plain (minified code), and so does the rest of a construct it leaves open. */
const MAX_LINE = 2_000;
/** How long one line may take before the rest of it stays plain, and how long work runs before the page gets a turn. */
const LINE_MS = 250;
/** How many times, for one language, a line that ran out of time is tried again. */
const RETRIES = 12;
const SLICE_MS = 10;

/** A piece of a line and what it is (`null`: nothing in particular). */
export interface HighlightToken {
  text: string;
  kind: HighlightKind | null;
}

export interface TokenizeOptions {
  /** The language, by any of its names (`python`, `py`). A name this package does not have gives plain text. */
  language?: string | null;
  /** Used without a `language`, after the `#!` line: `build.fish` is fish. */
  fileName?: string;
  /** Longer sources are not tokenized. */
  maxChars?: number;
}

export interface TokenizeResult {
  /** The language that was used, or `null` when the code is plain. */
  language: HighlightLanguage | null;
  /** The tokens of each line. Their texts, joined, with a newline between lines, are the source. */
  lines: HighlightToken[][];
}

/** The language for some code, from what the author said, its `#!` line and its file name, in that order. */
export function chooseLanguage(source: string, { language, fileName }: TokenizeOptions): HighlightLanguage | null {
  return language ? resolveLanguage(language) : detectLanguage(source, fileName);
}

/** A grammar ready to use, with the kind of each of its colour ids. */
export interface Tokenizer {
  grammar: IGrammar;
  initial: StateStack;
  kinds: readonly (HighlightKind | null)[];
  /** Tries used of RETRIES. */
  retries?: number;
}

const loading = new Map<HighlightLanguage, Promise<Tokenizer>>();
const loaded = new Map<HighlightLanguage, Tokenizer>();

/** The tokenizer of a language if it has been loaded. */
export const loadedTokenizer = (language: HighlightLanguage): Tokenizer | undefined => loaded.get(language);

/** Loads the engine (once) and the grammar of a language (once). A failed load is tried again the next time. */
export function loadTokenizer(language: HighlightLanguage): Promise<Tokenizer> {
  let promise = loading.get(language);
  if (!promise) {
    promise = Promise.all([import('./engine.js'), loadGrammars(language)]).then(([engine, grammars]) => {
      const tokenizer = engine.createTokenizer(grammars);
      loaded.set(language, tokenizer);
      return tokenizer;
    });
    promise.catch(() => loading.delete(language));
    loading.set(language, promise);
  }
  return promise;
}

function tokenizeLine(tokenizer: Tokenizer, line: string, state: StateStack): [HighlightToken[], StateStack] {
  if (!line) return [[], state];
  if (line.length > MAX_LINE) return [[{ text: line, kind: null }], state];
  let result = tokenizer.grammar.tokenizeLine2(line, state, LINE_MS);
  // The first lines of a language also pay for compiling its patterns, which can take a slow machine several times the
  // limit. What is compiled stays compiled, so each try gets further. The tries are counted for the language, not the
  // line: compiling happens once, and lines that are slow by themselves cannot hold up the page again and again.
  while (result.stoppedEarly && (tokenizer.retries ?? 0) < RETRIES) {
    tokenizer.retries = (tokenizer.retries ?? 0) + 1;
    result = tokenizer.grammar.tokenizeLine2(line, state, LINE_MS);
  }
  const { tokens, ruleStack } = result;
  const out: HighlightToken[] = [];
  for (let i = 0; i < tokens.length; i += 2) {
    const text = line.slice(tokens[i], tokens[i + 2] ?? line.length);
    // Bits 15 to 23 of a token's metadata are its colour id.
    const kind = tokenizer.kinds[(tokens[i + 1]! >>> 15) & 0x1ff] ?? null;
    const last = out.at(-1);
    if (last && last.kind === kind) last.text += text;
    else if (text) out.push({ text, kind });
  }
  return [out, ruleStack];
}

/**
 * The tokens of a text that changes. The lines before the first changed one are kept, so a text that grows at its
 * end (a log, an answer being written) costs its new lines only.
 */
export class LineTokenizer {
  readonly lines: HighlightToken[][] = [];
  private _source: string[] = [];
  /** The state after each line. */
  private _states: StateStack[] = [];

  private readonly _initial: StateStack;

  /** `lead` is a line of code to go on from, which is not in the lines. */
  constructor(
    private readonly _tokenizer: Tokenizer,
    readonly lead = '',
  ) {
    this._initial = tokenizeLine(_tokenizer, lead, _tokenizer.initial)[1];
  }

  /** Sets the text. `run` does the work. */
  set(source: string): void {
    const next = source.split('\n');
    let same = 0;
    while (same < this.lines.length && same < next.length && next[same] === this._source[same]) same++;
    this.lines.length = this._states.length = same;
    this._source = next;
  }

  /** Works for about `ms`; `true` when every line is done. */
  run(ms: number): boolean {
    const end = performance.now() + ms;
    while (this.lines.length < this._source.length) {
      const i = this.lines.length;
      const [tokens, state] = tokenizeLine(this._tokenizer, this._source[i]!, this._states[i - 1] ?? this._initial);
      this.lines.push(tokens);
      this._states.push(state);
      if (performance.now() > end) break;
    }
    return this.lines.length === this._source.length;
  }

  /** Works in slices, with a turn for the page between them. `false` when `stopped` said to give up. */
  async finish(stopped: () => boolean = () => false): Promise<boolean> {
    while (!this.run(SLICE_MS)) {
      await new Promise((resolve) => setTimeout(resolve));
      if (stopped()) return false;
    }
    return true;
  }
}

/** Splits code into tokens, each with what it is. Loads the language the first time it is asked for. */
export async function tokenize(source: string, options: TokenizeOptions = {}): Promise<TokenizeResult> {
  const language = source.length > (options.maxChars ?? DEFAULT_MAX_CHARS) ? null : chooseLanguage(source, options);
  if (!language) return { language, lines: source.split('\n').map((text) => (text ? [{ text, kind: null }] : [])) };
  const work = new LineTokenizer(await loadTokenizer(language));
  work.set(source);
  await work.finish();
  return { language, lines: work.lines };
}

/** The class styles.css colours a kind with. */
export const tokenClass = (kind: HighlightKind): string => `void-tok-${kind}`;
