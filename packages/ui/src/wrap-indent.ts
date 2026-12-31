import { mayRepair, type Repairs } from './repair.js';

const INDENT = '--_void-indent';
const BREAK = '--_void-indent-break';

/** At most this part of a row is indent on the rows after the first, so a deeply nested line keeps room for its text. */
const SHARE = 3;
/** The same in columns until a row is measured, as in the theme's `--_void-*-hang-max`. */
const MOST = 8;
/** A first word is not measured further than this many columns: no row a word has to fit in is wider. */
const FAR = 1000;

/** The white space a line starts with and its first word, in columns. */
interface Start {
  indent: number;
  word: number;
  /** The word is wider than what the indent leaves of the row. */
  tight: boolean;
}

/** Characters two columns wide (East Asian text, emoji), near enough. */
const wide = (code: number): boolean => code >= 0x1100 && (code <= 0x115f || (code >= 0x2e80 && code <= 0xa4cf) || (code >= 0xac00 && code <= 0xd7a3) || (code >= 0xf900 && code <= 0xfaff) || (code >= 0xff00 && code <= 0xff60) || code >= 0x1f300);

/** The text nodes in `el`, in order. */
function* texts(el: Element): Generator<Text> {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) yield n as Text;
}

/** Reads a line up to the end of its first word; null when it has no indent, or nothing after it. */
function readStart(line: Element, tabSize: () => number): Start | null {
  let indent = 0;
  let word = 0;
  let tabs = false;
  scan: for (const { data } of texts(line)) {
    for (const char of data) {
      const space = char === ' ' || char === '\t';
      if (char === '\n' || (space && word) || word > FAR) break scan;
      if (char === '\t') {
        tabs = true;
        indent += tabSize() - (indent % tabSize());
      } else if (space) indent++;
      else if (!indent) return null;
      else word += wide(char.codePointAt(0)!) ? 2 : 1;
    }
  }
  if (!word) return null;
  // Tab stops are counted from the edge the later rows start at: it stays on one.
  if ((tabs || line.textContent!.includes('\t')) && indent > tabSize()) indent -= indent % tabSize();
  return { indent, word, tight: false };
}

/**
 * The indent of wrapped lines of code (shared by the diff and the code block).
 *
 * The theme draws the rows after the first under the indent of their line, which CSS cannot count, so each line
 * that has one gets its number of columns in `--_void-indent`. And a browser breaks a line between its indent and
 * its first word when the word does not fit beside it, which leaves a row with nothing on it; such a line gets
 * `--_void-indent-break: break-all`, so that the word breaks instead. Only these two properties are written: the
 * text stays the author's, so copying it, a framework that renders it and a highlighter are not affected.
 *
 * A line is read once, up to the end of its first word, and again when its content changes. Which words are too long
 * is a comparison of numbers, done again when the width of a row changes; one line is measured, not all.
 */
export class WrapIndent {
  private _on = false;
  /** The columns between tab stops, once a tab was met. */
  private _tabSize = 0;
  /** The widest indent of a later row, in columns: at first what the theme has. */
  private _most = MOST;
  private _starts = new Map<HTMLElement, Start>();
  private _mutations: MutationObserver | null = null;
  private _resize: ResizeObserver | null = null;
  /** The line that is measured for all. */
  private _sample: HTMLElement | null = null;
  private _frame = 0;
  private _repairs = new WeakMap<Element, Repairs>();
  private readonly _selector: string;

  /**
   * @param _host The element whose lines wrap.
   * @param _lines The tags of its lines.
   * @param _limit Told the widest indent of a later row, as a length in `ch`.
   */
  constructor(private readonly _host: HTMLElement, private readonly _lines: readonly string[], private readonly _limit: (value: string) => void) {
    this._selector = _lines.join(',');
  }

  /** Follows the lines while `on`. */
  sync(on: boolean): void {
    if (on === this._on) return;
    if (!on) {
      this.stop();
      for (const line of this._starts.keys()) this._write(line, null);
      this._starts.clear();
      return;
    }
    this._on = true;
    this._tabSize = 0;
    this._readAll(this._host);
    this._mutations ??= new MutationObserver((records) => {
      this._read(records);
      this._written();
    });
    this._mutations.observe(this._host, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['style'] });
    this._written();
  }

  /** Lets go (the host left the page); what is written stays until the next `sync`. */
  stop(): void {
    this._on = false;
    this._mutations?.disconnect();
    this._resize?.disconnect();
    this._sample = null;
    cancelAnimationFrame(this._frame);
    this._frame = 0;
  }

  /** After writing: drops the echo of it, and looks at the widths before the next paint. */
  private _written(): void {
    this._mutations!.takeRecords();
    this._soon();
  }

  private _soon(): void {
    if (this._frame || !this._starts.size) return;
    this._frame = requestAnimationFrame(() => {
      this._frame = 0;
      this._fit();
    });
  }

  private readonly _tab = (): number => (this._tabSize ||= this._readTab());

  private _readTab(): number {
    return Math.max(1, Math.round(parseFloat(getComputedStyle(this._host.querySelector(this._selector) ?? this._host).tabSize)) || 8);
  }

  private _isLine(el: Element): el is HTMLElement {
    return this._lines.includes(el.localName) && el.closest(this._host.localName) === this._host;
  }

  private _readAll(root: Element): void {
    if (this._isLine(root)) this._readLine(root);
    for (const el of Array.from(root.querySelectorAll(this._selector))) if (this._isLine(el)) this._readLine(el);
  }

  private _read(records: readonly MutationRecord[]): void {
    const changed = new Set<HTMLElement>();
    for (const { type, target, addedNodes } of records) {
      if (type === 'attributes') {
        const line = target as HTMLElement;
        // A morph takes away what the server did not send.
        if (this._starts.has(line) && !line.style.getPropertyValue(INDENT) && this._mayRepair(line)) changed.add(line);
        continue;
      }
      const line = (target instanceof Element ? target : target.parentElement)?.closest(this._selector);
      if (line) {
        if (this._isLine(line)) changed.add(line);
      } else {
        for (const node of Array.from(addedNodes)) if (node instanceof Element) this._readAll(node);
      }
    }
    for (const line of changed) this._readLine(line);
  }

  private _mayRepair(line: HTMLElement): boolean {
    let repairs = this._repairs.get(line);
    if (!repairs) this._repairs.set(line, (repairs = new Map()));
    return mayRepair(repairs, 'style', line, () => `something keeps removing the indent that <${this._host.localName} wrap> writes here`);
  }

  private _readLine(line: HTMLElement): void {
    const start = readStart(line, this._tab);
    if (start) {
      start.tight = this._starts.get(line)?.tight ?? false;
      this._starts.set(line, start);
    } else if (!this._starts.delete(line)) return;
    this._write(line, start);
  }

  private _write({ style }: HTMLElement, start: Start | null): void {
    const set = (name: string, value: string): void => {
      if (style.getPropertyValue(name) === value) return;
      if (value) style.setProperty(name, value); // style-ok
      else style.removeProperty(name);
    };
    set(INDENT, start ? String(start.indent) : '');
    set(BREAK, start?.tight ? 'break-all' : '');
  }

  /** Compares every first word with the row, measured on one line. */
  private _fit(): void {
    // What changed since is read first: the echo of the writes below is dropped.
    this._read(this._mutations!.takeRecords());
    // The lines may have been counted before the theme was there, with the tab stops of the browser.
    const tab = this._readTab();
    if (this._tabSize && tab !== this._tabSize) {
      this._tabSize = tab;
      this._readAll(this._host);
    }
    let sample: HTMLElement | null = null;
    let deepest = 0;
    for (const [line, { indent }] of this._starts) {
      if (!line.isConnected || !this._isLine(line)) this._starts.delete(line);
      else {
        sample ??= line;
        deepest = Math.max(deepest, indent);
      }
    }
    if (sample !== this._sample && typeof ResizeObserver !== 'undefined') {
      // Its content box changes with the width of the host, the gutter and the font. The writes wait for a frame of
      // their own, as they change the height of what others observe.
      this._resize ??= new ResizeObserver(() => this._soon());
      this._resize.disconnect();
      if (sample) this._resize.observe(sample);
    }
    this._sample = sample;
    if (!sample) return;
    const { paddingLeft, paddingRight, textIndent } = getComputedStyle(sample);
    // The first row starts to the left of the others by the indent.
    const row = sample.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight) - parseFloat(textIndent);
    // The theme indents by the columns of the line, up to the limit, so this is exact where a glyph's box is rounded.
    const column = -parseFloat(textIndent) / Math.min(this._starts.get(sample)!.indent, this._most);
    if (!(row > 0) || !(column > 0)) return;
    // Every line is laid out again for a new limit, so it is written only when it moves one.
    const most = Math.max(1, Math.floor(row / column / SHARE / this._tab()) * this._tab());
    if (most !== this._most && deepest > Math.min(most, this._most)) this._limit(`${(this._most = most)}ch`);
    for (const [line, start] of this._starts) {
      const tight = (start.indent + start.word) * column > row - 1;
      if (tight === start.tight) continue;
      start.tight = tight;
      this._write(line, start);
    }
    this._mutations!.takeRecords();
  }
}
