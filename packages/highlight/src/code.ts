// SPDX-License-Identifier: MIT
import type { VoidCode } from '@voidable/ui/components/code';
import type { ReactiveController } from 'lit';
import {
  chooseLanguage,
  DEFAULT_MAX_CHARS,
  LineTokenizer,
  loadedTokenizer,
  loadTokenizer,
  tokenClass,
  type HighlightLanguage,
  type HighlightToken,
  type Tokenizer,
} from './tokenize.js';

const LINE = 'void-code-line';
/** Work up to this long is done at once, before the page is painted, so a text that grows never flashes plain. */
const NOW_MS = 12;

/** A text node of the author's (or of their framework's), now empty, and the nodes after it that show its text. */
interface Coloured {
  text: string;
  tokens: HighlightToken[];
  shown: ChildNode[];
}

/** The text of the code: the text nodes of each line, or of the whole. */
type Run = Text[];

/**
 * Colours the code of one `<void-code>`.
 *
 * The text nodes that were there stay, empty, each followed by the coloured spans of its text. A framework that
 * wrote a text node holds on to it and later writes the new text there; that is seen here, the spans of the old
 * text go, and the new text is coloured.
 */
class CodeHighlighter implements ReactiveController {
  private _coloured = new Map<Text, Coloured>();
  /** Every node in the `shown` of those. */
  private _own = new Set<Node>();
  private _observer: MutationObserver | null = null;
  private _work: { tokenizer: Tokenizer; lines: LineTokenizer } | null = null;
  /** Counts the texts: work for an older one is dropped. */
  private _generation = 0;
  private _language: string | undefined;

  constructor(private readonly _host: VoidCode) {
    _host.addController(this);
  }

  hostConnected(): void {
    this._observer ??= new MutationObserver((records) => {
      if (records.some((record) => this._concerns(record.target))) this._refresh(records);
    });
    this._observer.observe(this._host, { childList: true, characterData: true, subtree: true });
    this._refresh([]);
  }

  hostDisconnected(): void {
    this._observer?.disconnect();
    this._generation++;
  }

  hostUpdated(): void {
    if (this._host.language !== this._language) this._refresh(this._observer?.takeRecords() ?? []);
  }

  /** The code and the title count; the copy button and its announcement do not. */
  private _concerns(target: Node): boolean {
    if (target === this._host) return true;
    const el = target instanceof Element ? target : target.parentElement;
    return !el || el.closest('pre, void-code-title') !== null;
  }

  private _refresh(records: readonly MutationRecord[]): void {
    const generation = ++this._generation;
    this._language = this._host.language;
    this._read(new Set(records.filter((r) => r.type === 'characterData').map((r) => r.target)));

    const pre = this._host.querySelector('pre');
    const runs = this._runs(pre?.querySelector('code') ?? pre);
    const source = runs?.map((run) => run.map((node) => this._text(node)).join('')).join('\n') ?? '';
    const language =
      source.length > DEFAULT_MAX_CHARS
        ? null
        : chooseLanguage(source, {
            language: this._language,
            fileName: this._host.querySelector('void-code-title')?.textContent ?? '',
          });
    if (!runs || !language) {
      this._work = null;
      this._plain();
    } else {
      const tokenizer = loadedTokenizer(language);
      if (tokenizer && this._start(tokenizer, source).run(NOW_MS)) this._colour(runs);
      else {
        this._plain();
        void this._later(generation, language, source, runs);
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

  private _text(node: Text): string {
    return this._coloured.get(node)?.text ?? node.data;
  }

  /**
   * The text nodes of the code, by line, without the nodes that were added here. `null` when there is markup of the
   * author's, such as the spans of another highlighter: it is left as it is.
   */
  private _runs(code: Element | null): Run[] | null {
    if (!code) return null;
    const all: Run = [];
    const lines = new Map<Element, Run>();
    const walk = (parent: Element, run: Run): boolean => {
      for (let node = parent.firstChild; node; node = node.nextSibling) {
        if (this._own.has(node)) continue;
        if (node.nodeType === 3) run.push(node as Text);
        else if (node.nodeType === 1) {
          if ((node as Element).localName !== LINE || parent !== code) return false;
          const line: Run = [];
          lines.set(node as Element, line);
          if (!walk(node as Element, line)) return false;
        }
      }
      return true;
    };
    if (!walk(code, all)) return null;
    return lines.size ? [...lines.values()] : [all];
  }

  private _start(tokenizer: Tokenizer, source: string): LineTokenizer {
    if (this._work?.tokenizer !== tokenizer) this._work = { tokenizer, lines: new LineTokenizer(tokenizer) };
    this._work.lines.set(source);
    return this._work.lines;
  }

  private async _later(generation: number, language: HighlightLanguage, source: string, runs: Run[]): Promise<void> {
    const stopped = (): boolean => generation !== this._generation;
    let tokenizer: Tokenizer;
    try {
      tokenizer = await loadTokenizer(language);
    } catch (error) {
      // The network, most often: the code stays plain, and the next block tries again.
      console.warn(`[voidable] The ${language} grammar of @voidable/highlight did not load.`, error);
      return;
    }
    if (stopped() || !(await this._start(tokenizer, source).finish(stopped))) return;
    // A change made just now has not been reported yet: it is, after this, and starts over.
    if (runs.some((run) => run.some((node) => !node.isConnected))) return;
    const records = this._observer?.takeRecords() ?? [];
    if (records.some((record) => this._concerns(record.target))) {
      this._refresh(records);
      return;
    }
    this._colour(runs);
    this._observer?.takeRecords();
  }

  /** Shows the tokens in place of the text. Only text nodes and class names are written, never markup. */
  private _colour(runs: readonly Run[]): void {
    const stream = flatten(this._work!.lines.lines);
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
      // The newline between two <void-code-line> elements is in the source and not in the page.
      if (i > 0) take(1);
      for (const node of run) this._show(node, take(this._text(node).length));
    }
  }

  private _show(node: Text, tokens: HighlightToken[]): void {
    const text = this._text(node);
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

/** Gives every `<void-code>` a highlighter: those to come, and those already in the document. */
export function attachHighlighter(code: typeof VoidCode & { [ATTACHED]?: true }): void {
  if (Object.hasOwn(code, ATTACHED)) return;
  code[ATTACHED] = true;
  code.addInitializer((host) => new CodeHighlighter(host as VoidCode));
  for (const host of document.querySelectorAll('void-code')) if (host instanceof code) new CodeHighlighter(host);
}
