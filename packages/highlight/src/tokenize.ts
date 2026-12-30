// SPDX-License-Identifier: MIT
//
// The plain function: no DOM, no custom elements, so it also runs on a server.
import type { IGrammar, IToken, StateStack } from '@shikijs/vscode-textmate';
import { inBody, openedHeredoc, type Heredoc } from './heredoc.js';
import type { HighlightKind } from './kinds.js';
import { detectLanguage, isShell, loadGrammars, resolveLanguage, type HighlightLanguage } from './languages.js';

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
/** How deep heredocs in the shell code of heredocs are followed. */
const MAX_DEPTH = 3;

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
  /** Whether it reads shell code, which has heredocs. */
  shell?: boolean;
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
      const tokenizer: Tokenizer = { ...engine.createTokenizer(grammars), shell: isShell(language) };
      loaded.set(language, tokenizer);
      return tokenizer;
    });
    promise.catch(() => loading.delete(language));
    loading.set(language, promise);
  }
  return promise;
}

/** Reads a line with a grammar, which stops when it has taken LINE_MS. */
function read<T extends { stoppedEarly: boolean }>(tokenizer: Tokenizer, once: () => T): T {
  let result = once();
  // The first lines of a language also pay for compiling its patterns, which can take a slow machine several times the
  // limit. What is compiled stays compiled, so each try gets further. The tries are counted for the language, not the
  // line: compiling happens once, and lines that are slow by themselves cannot hold up the page again and again.
  while (result.stoppedEarly && (tokenizer.retries ?? 0) < RETRIES) {
    tokenizer.retries = (tokenizer.retries ?? 0) + 1;
    result = once();
  }
  return result;
}

function tokenizeLine(tokenizer: Tokenizer, line: string, state: StateStack): [HighlightToken[], StateStack] {
  if (!line) return [[], state];
  if (line.length > MAX_LINE) return [[{ text: line, kind: null }], state];
  const { tokens, ruleStack } = read(tokenizer, () => tokenizer.grammar.tokenizeLine2(line, state, LINE_MS));
  const out: HighlightToken[] = [];
  for (let i = 0; i < tokens.length; i += 2) {
    // Bits 15 to 23 of a token's metadata are its colour id.
    const kind = tokenizer.kinds[(tokens[i + 1]! >>> 15) & 0x1ff] ?? null;
    append(out, line.slice(tokens[i], tokens[i + 2] ?? line.length), kind);
  }
  return [out, ruleStack];
}

function append(out: HighlightToken[], text: string, kind: HighlightKind | null): void {
  const last = out.at(-1);
  if (last && last.kind === kind) last.text += text;
  else if (text) out.push({ text, kind });
}

/** The scopes of a line, which say where a heredoc is. */
const scopesOf = (tokenizer: Tokenizer, line: string, state: StateStack): { tokens: IToken[]; ruleStack: StateStack } =>
  read(tokenizer, () => tokenizer.grammar.tokenizeLine(line, state, LINE_MS));

/** What is open after a line. */
interface State {
  stack: StateStack;
  /** The heredoc that is open, until its first line shows that its language is not known. */
  heredoc?: Heredoc & { body?: { tokenizer: Tokenizer; state: State } };
}

/** Reads the lines of one text, with a grammar for each language in it. */
class LineReader {
  /** `need` is told of a language that has not been loaded; its code is read without it. */
  constructor(private readonly _need: (language: HighlightLanguage) => void) {}

  /** The tokens of a line and the state after it. `next` is the line below. */
  read(tokenizer: Tokenizer, line: string, state: State, next: string, depth = 0): [HighlightToken[], State] {
    if (state.heredoc) {
      const read = this._readBody(tokenizer, line, state, next, depth);
      if (read) return read;
    }
    const [tokens, stack] = tokenizeLine(tokenizer, line, state.stack);
    if (!tokenizer.shell || depth === MAX_DEPTH || line.length > MAX_LINE || !line.includes('<<')) return [tokens, { stack }];
    const heredoc = openedHeredoc(line, scopesOf(tokenizer, line, state.stack).tokens);
    return [tokens, heredoc ? { stack, heredoc } : { stack }];
  }

  /** The same for a line in the body of a heredoc. `null` when it is not in it, or the language is not there. */
  private _readBody(outer: Tokenizer, line: string, state: State, next: string, depth: number): [HighlightToken[], State] | null {
    const { indent, language, body: open } = state.heredoc!;
    let { stack } = state;
    // The shell grammar reads every line, and so finds the end whatever the body leaves open.
    if (line && line.length <= MAX_LINE) {
      const { tokens, ruleStack } = scopesOf(outer, line, stack);
      if (!inBody(tokens)) return null;
      stack = ruleStack;
    }
    const strip = (text: string): string => (indent ? text.replace(/^\t+/, '') : text);
    const code = strip(line);
    const body = open ?? this._begin(outer, detectLanguage(`${code}\n${strip(next)}`) ?? language);
    if (!body) return null;
    const [tokens, after] = this.read(body.tokenizer, code, body.state, strip(next), depth + 1);
    const out: HighlightToken[] = [];
    append(out, line.slice(0, line.length - code.length), null);
    for (const { text, kind } of tokens) append(out, text, kind);
    return [out, { stack, heredoc: { indent, language, body: { tokenizer: body.tokenizer, state: after } } }];
  }

  private _begin(outer: Tokenizer, language: HighlightLanguage | null): { tokenizer: Tokenizer; state: State } | null {
    if (!language) return null;
    // Every shell has the same grammar.
    const tokenizer = isShell(language) ? outer : loaded.get(language);
    if (!tokenizer) this._need(language);
    return tokenizer ? { tokenizer, state: { stack: tokenizer.initial } } : null;
  }
}

/**
 * The tokens of a text that changes. The lines before the first changed one are kept, so a text that grows at its
 * end (a log, an answer being written) costs its new lines only.
 */
export class LineTokenizer {
  readonly lines: HighlightToken[][] = [];
  private _source: string[] = [];
  /** The state after each line. */
  private _states: State[] = [];
  /** The lines from here on were read before a grammar they need was there. They stand until they are read again. */
  private _done = 0;
  /** The heredocs whose grammar is not there: their first lines. */
  private _missing: { language: HighlightLanguage; line: number }[] = [];

  private readonly _initial: State;
  private readonly _reader = new LineReader((language) => this._missing.push({ language, line: this._at }));
  /** The line that is being read. */
  private _at = 0;

  /** `lead` is a line of code to go on from, which is not in the lines. */
  constructor(
    private readonly _tokenizer: Tokenizer,
    readonly lead = '',
  ) {
    this._initial = { stack: tokenizeLine(_tokenizer, lead, _tokenizer.initial)[1] };
  }

  /** Whether every line has tokens, if only those from before a grammar came. */
  get whole(): boolean {
    return this.lines.length === this._source.length;
  }

  /** The languages of heredocs that are to be loaded. */
  get missing(): HighlightLanguage[] {
    return [...new Set(this._missing.map(({ language }) => language))];
  }

  /** Sets the text. `run` does the work. */
  set(source: string): void {
    const next = source.split('\n');
    let same = 0;
    while (same < this.lines.length && same < next.length && next[same] === this._source[same]) same++;
    // This `#!` line is read with the line below it.
    if (same && this._tokenizer.shell && /^\t*#!.*nix-shell/.test(next[same - 1]!)) same--;
    this.lines.length = this._states.length = same;
    this._forget(same);
    this._source = next;
  }

  /** Works for about `ms`; `true` when every line is done. */
  run(ms: number): boolean {
    const end = performance.now() + ms;
    for (const { language, line } of this._missing) if (loaded.has(language)) this._forget(line);
    while (!this.whole || this._done < this.lines.length) {
      // New lines first, so that there is something to show for each.
      this._read(this.whole ? this._done : this.lines.length);
      if (performance.now() > end) break;
    }
    return this.whole && this._done === this.lines.length;
  }

  private _forget(from: number): void {
    this._done = Math.min(this._done, from);
    this._missing = this._missing.filter(({ line }) => line < from);
  }

  private _read(i: number): void {
    this._at = i;
    const before = this._states[i - 1] ?? this._initial;
    [this.lines[i], this._states[i]] = this._reader.read(this._tokenizer, this._source[i]!, before, this._source[i + 1] ?? '');
    if (i === this._done) this._done++;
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
  // The code in heredocs, which may have heredocs of its own. One whose grammar does not load looks like a string.
  const tried = new Set<HighlightLanguage>();
  for (let next = work.missing; next.length; next = work.missing.filter((one) => !tried.has(one))) {
    for (const one of next) tried.add(one);
    await Promise.allSettled(next.map(loadTokenizer));
    await work.finish();
  }
  return { language, lines: work.lines };
}

/** The class styles.css colours a kind with. */
export const tokenClass = (kind: HighlightKind): string => `void-tok-${kind}`;
