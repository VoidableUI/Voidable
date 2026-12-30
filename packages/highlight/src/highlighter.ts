// SPDX-License-Identifier: MIT
import type { VoidElement } from '@voidable/ui/base';
import type { ReactiveController } from 'lit';
import {
  DEFAULT_MAX_CHARS,
  LineTokenizer,
  loadedTokenizer,
  loadTokenizer,
  tokenClass,
  type HighlightLanguage,
  type HighlightToken,
  type Tokenizer,
} from './tokenize.js';

/** Work up to this long is done at once, before the page is painted, so a text that grows never flashes plain. */
const NOW_MS = 12;

/** A text node of the author's (or of their framework's), now empty, and the nodes after it that show its text. */
interface Coloured {
  text: string;
  tokens: HighlightToken[];
  shown: ChildNode[];
}

/** The text nodes of a line, or of a whole code block. */
export type Run = Text[];

/** Code that is read as one text: its runs, with a newline between them. */
export interface Passage {
  /** Identify the passage, so that it is not read again from the start when it changes. */
  owner: Element;
  side?: number;
  runs: Run[];
  /** The text nodes that are coloured from this passage. The others are only read. All, when left out. */
  shown?: ReadonlySet<Text>;
  /** Code that is not in the page and that the passage goes on from. */
  lead?: (language: HighlightLanguage, source: string) => string;
}

/**
 * On an element while its code is still to be coloured, or coloured again as the grammar of a heredoc comes. Not public:
 * it tells the tests and the photographs of this repository (`__settle`) when the element looks as it is going to.
 */
export const COLOURING = Symbol.for('voidable.highlight.colouring');

type Host = VoidElement & { language?: string; [COLOURING]?: boolean };

/**
 * Colours the code of one element. A subclass says where its code is.
 *
 * The text nodes that were there stay, empty, each followed by the coloured spans of its text. A framework that
 * wrote a text node holds on to it and later writes the new text there; that is seen here, the spans of the old
 * text go, and the new text is coloured.
 */
export abstract class Highlighter<H extends Host> implements ReactiveController {
  private _coloured = new Map<Text, Coloured>();
  /** Every node in the `shown` of those. */
  private _own = new Set<Node>();
  private _observer: MutationObserver | null = null;
  private _work: { tokenizer: Tokenizer; lines: WeakMap<Element, LineTokenizer[]> } | null = null;
  /** Counts the texts: work for an older one is dropped. */
  private _generation = 0;
  private _language: string | undefined;
  /** The languages whose grammar did not load. This element does not ask for them again. */
  private readonly _failed = new Set<HighlightLanguage>();

  constructor(protected readonly _host: H) {
    _host.addController(this);
  }

  /** The attributes inside the element that say what its code is. */
  protected get _attributes(): string[] {
    return [];
  }

  /** Whether a change there can change the code or its language. */
  protected abstract _concerns(target: Node): boolean;

  /** The code. `null` when it has markup of the author's, such as another highlighter's spans: it is left as it is. */
  protected abstract _passages(): Passage[] | null;

  /** The language, given the text of the first passage. */
  protected abstract _choose(source: string): HighlightLanguage | null;

  hostConnected(): void {
    this._observer ??= new MutationObserver((records) => {
      if (records.some((record) => this._concerns(record.target))) this._refresh(records);
    });
    const attributes = this._attributes.length ? { attributeFilter: this._attributes } : {};
    this._observer.observe(this._host, { childList: true, characterData: true, subtree: true, ...attributes });
    this._refresh([]);
  }

  hostDisconnected(): void {
    this._observer?.disconnect();
    this._generation++;
    this._host[COLOURING] = false;
  }

  hostUpdated(): void {
    if (this._host.language !== this._language) this._refresh(this._observer?.takeRecords() ?? []);
  }

  private _refresh(records: readonly MutationRecord[]): void {
    const generation = ++this._generation;
    this._host[COLOURING] = false;
    this._language = this._host.language;
    this._read(new Set(records.filter((r) => r.type === 'characterData').map((r) => r.target)));

    const passages = this._passages();
    const sources = passages?.map(({ runs }) => runs.map((run) => this._text(run)).join('\n')) ?? [];
    const language = passages && this._size(passages) <= DEFAULT_MAX_CHARS ? this._choose(sources[0] ?? '') : null;
    if (!passages || !language) {
      this._work = null;
      this._plain();
    } else {
      const tokenizer = loadedTokenizer(language);
      const work = tokenizer && this._start(tokenizer, language, passages, sources);
      const end = performance.now() + NOW_MS;
      let done = true;
      const whole = work?.every((lines) => {
        done = lines.run(end - performance.now()) && !this._missing([lines]).length && done;
        return lines.whole;
      });
      if (whole) this._colour(passages, work!);
      else this._plain();
      // Without its own grammar there is no work, and nothing to wait for once that has failed.
      if ((!whole || !done) && (tokenizer || !this._failed.has(language))) {
        this._host[COLOURING] = true;
        void this._later(generation, language, passages, sources).finally(() => {
          // A newer text has work of its own.
          if (generation === this._generation) this._host[COLOURING] = false;
        });
      }
    }
    // What was written here is not news.
    this._observer?.takeRecords();
  }

  /** Takes in what others did to the coloured text nodes. A node in `written` has had a new text since. */
  private _read(written: ReadonlySet<Node>): void {
    for (const [node, entry] of this._coloured) {
      if (!this._host.contains(node)) {
        // Taken out of the block, perhaps to be put back or used elsewhere: with its text.
        if (!written.has(node) && node.data === '') node.data = entry.text;
        this._forget(node, entry);
      } else if (!entry.shown.every((el) => el.parentNode === node.parentNode)) this._forget(node, entry);
      else if (written.has(node) || node.data !== '') entry.text = node.data;
    }
  }

  private _forget(node: Text, entry: Coloured): void {
    for (const el of entry.shown) {
      el.remove();
      this._own.delete(el);
    }
    this._coloured.delete(node);
  }

  /** Puts every text back in its node. */
  private _plain(): void {
    for (const [node, entry] of this._coloured) {
      node.data = entry.text;
      this._forget(node, entry);
    }
  }

  private _text(run: Run): string {
    return run.map((node) => this._coloured.get(node)?.text ?? node.data).join('');
  }

  /** The characters that are to be coloured, with the newlines between their lines. */
  private _size(passages: readonly Passage[]): number {
    let size = -1;
    for (const { runs, shown } of passages) {
      for (const run of runs) {
        const nodes = shown ? run.filter((node) => shown.has(node)) : run;
        if (!shown || nodes.length) size += this._text(nodes).length + 1;
      }
    }
    return size;
  }

  /** Adds the text nodes in `parent`, without those added here, to `run`. `false` when `enter` refuses an element. */
  protected _collect(parent: Element, run: Run, enter: (el: Element) => boolean): boolean {
    for (let node = parent.firstChild; node; node = node.nextSibling) {
      if (this._own.has(node)) continue;
      if (node.nodeType === 3) run.push(node as Text);
      else if (node.nodeType === 1 && !enter(node as Element)) return false;
    }
    return true;
  }

  private _start(
    tokenizer: Tokenizer,
    language: HighlightLanguage,
    passages: readonly Passage[],
    sources: readonly string[],
  ): LineTokenizer[] {
    if (this._work?.tokenizer !== tokenizer) this._work = { tokenizer, lines: new WeakMap() };
    const { lines } = this._work;
    return passages.map(({ owner, side = 0, lead }, i) => {
      const source = sources[i]!;
      const before = lead?.(language, source) ?? '';
      const sides = lines.get(owner) ?? [];
      lines.set(owner, sides);
      if (sides[side]?.lead !== before) sides[side] = new LineTokenizer(tokenizer, before);
      sides[side]!.set(source);
      return sides[side]!;
    });
  }

  private async _later(generation: number, language: HighlightLanguage, passages: Passage[], sources: string[]): Promise<void> {
    const stopped = (): boolean => generation !== this._generation;
    const tokenizer = await this._load(language).catch(() => null);
    if (!tokenizer || stopped()) return;
    const work = this._start(tokenizer, language, passages, sources);
    for (;;) {
      for (const lines of work) if (!(await lines.finish(stopped)) || stopped()) return;
      // A change made just now has not been reported yet: it is, after this, and starts over.
      if (passages.some(({ runs }) => runs.some((run) => run.some((node) => !node.isConnected)))) return;
      const records = this._observer?.takeRecords() ?? [];
      if (records.some((record) => this._concerns(record.target))) {
        this._refresh(records);
        return;
      }
      this._colour(passages, work);
      this._observer?.takeRecords();
      // Then the code in heredocs, as each grammar comes.
      const missing = this._missing(work);
      if (!missing.length) return;
      const came = await Promise.any(missing.map((one) => this._load(one))).catch(() => null);
      if (!came || stopped()) return;
    }
  }

  /** The languages of heredocs that are still to be loaded. */
  private _missing(work: readonly LineTokenizer[]): HighlightLanguage[] {
    return [...new Set(work.flatMap((lines) => lines.missing))].filter((language) => !this._failed.has(language));
  }

  /** Loads a language, and warns the first time that it does not load for this element. */
  private async _load(language: HighlightLanguage): Promise<Tokenizer> {
    try {
      return await loadTokenizer(language);
    } catch (error) {
      // The network, or an application that leaves the grammar out: the code stays as it is, and the next block
      // tries again. Texts that came while it was loading all end up here.
      if (!this._failed.has(language)) {
        this._failed.add(language);
        console.warn(`[voidable] The ${language} grammar of @voidable/highlight did not load.`, error);
      }
      throw error;
    }
  }

  /** Shows the tokens in place of the text. Only text nodes and class names are written, never markup. */
  private _colour(passages: readonly Passage[], work: readonly LineTokenizer[]): void {
    for (const [i, passage] of passages.entries()) this._colourOne(passage, work[i]!.lines);
  }

  private _colourOne({ runs, shown }: Passage, lines: readonly HighlightToken[][]): void {
    const stream = flatten(lines);
    let token = stream.next().value as HighlightToken | undefined;
    let used = 0;
    /** The tokens of the next `length` characters. */
    const take = (length: number): HighlightToken[] => {
      const out: HighlightToken[] = [];
      while (length > 0 && token) {
        const text = used || length < token.text.length ? token.text.slice(used, used + length) : token.text;
        out.push({ text, kind: token.kind });
        length -= text.length;
        used += text.length;
        if (used === token.text.length) {
          token = stream.next().value as HighlightToken | undefined;
          used = 0;
        }
      }
      return out;
    };
    for (const [i, run] of runs.entries()) {
      // The newline between two runs is in the source and not in the page.
      if (i > 0) take(1);
      for (const node of run) {
        const tokens = take(this._text([node]).length);
        if (!shown || shown.has(node)) this._show(node, tokens);
      }
    }
  }

  private _show(node: Text, tokens: HighlightToken[]): void {
    const text = this._text([node]);
    const entry = this._coloured.get(node);
    // Nothing to colour: the text stays where it is.
    if (!tokens.some((token) => token.kind)) {
      if (entry) {
        node.data = text;
        this._forget(node, entry);
      }
      return;
    }
    // The nodes of the tokens that are still the same stay, so a text that grows costs what is new.
    const shown = entry?.shown ?? [];
    let same = 0;
    while (same < shown.length && same < tokens.length && equal(entry!.tokens[same]!, tokens[same]!)) same++;
    for (const el of shown.splice(same)) {
      el.remove();
      this._own.delete(el);
    }
    const fragment = document.createDocumentFragment();
    for (const token of tokens.slice(same)) {
      let el: ChildNode = document.createTextNode(token.text);
      if (token.kind) {
        const span = document.createElement('span');
        span.className = tokenClass(token.kind);
        span.append(el);
        el = span;
      }
      fragment.append(el);
      shown.push(el);
      this._own.add(el);
    }
    if (node.data) node.data = '';
    (shown[same - 1] ?? node).after(fragment);
    this._coloured.set(node, { text, tokens, shown });
  }
}

const equal = (a: HighlightToken, b: HighlightToken): boolean => a.text === b.text && a.kind === b.kind;

function* flatten(lines: readonly HighlightToken[][]): Generator<HighlightToken> {
  for (const [i, line] of lines.entries()) {
    if (i > 0) yield { text: '\n', kind: null };
    yield* line;
  }
}

/** On the class, so that a second copy of this package does nothing. */
const ATTACHED = Symbol.for('voidable.highlight');

/** Gives every element of a class a highlighter: those to come, and those already in the document. */
export function attach<H extends Host>(
  tag: string,
  element: (new () => H) & Pick<typeof VoidElement, 'addInitializer'> & { [ATTACHED]?: true },
  highlight: (host: H) => void,
): void {
  if (Object.hasOwn(element, ATTACHED)) return;
  element[ATTACHED] = true;
  element.addInitializer((host) => highlight(host as unknown as H));
  for (const host of document.querySelectorAll(tag)) if (host instanceof element) highlight(host);
}
