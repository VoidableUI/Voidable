import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { PartsController } from '../parts.js';
import { ansiState, readAnsi, type AnsiRun, type AnsiState, type AnsiStyle } from '../ansi.js';
import { closeControlPressed } from '../dismiss.js';
import { actionFor, keysConverter, type KeyOverrides } from '../keys.js';
import { logViewKeys } from '../keymaps/log-view.js';
import { localeOf, msg, nameHost } from '../messages.js';
import { OverflowWatcher } from '../overflow.js';

const HEADER = 'void-log-view-header';
const TITLE = 'void-log-view-title';
const SEARCH = 'void-log-view-search';
const COUNT = 'void-log-view-count';
const PREVIOUS = 'void-log-view-previous';
const NEXT = 'void-log-view-next';
const COPY = 'void-log-view-copy';
const BODY = 'void-log-view-body';
const LATEST = 'void-log-view-latest';
const FIELD = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/** How long the copy part carries `copied` or `failed` after a copy. */
const COPIED_MS = 2000;
/** Typing in the search field is announced once it pauses for this long. */
const ANNOUNCE_MS = 500;
/** Lines drawn above and below the visible ones. */
const OVERSCAN = 12;
/** The most lines drawn at once: a body that has no height of its own must not draw the whole log. */
const MAX_DRAWN = 400;
const TAB = 8;
/**
 * The scroll position is not written for this long after the reader's last input or scroll: a write cancels a
 * smooth scroll that is under way (in Firefox on every frame, so a busy log could not be scrolled at all).
 */
const HOLD_MS = 150;
/** How long a smooth scroll that was under way when the reader jumped to the end may still move the log. */
const SETTLE_MS = 1000;
/** Input in the body that may be the start of a scroll. */
const SCROLL_INPUT = ['wheel', 'touchstart', 'touchmove', 'pointerdown', 'keydown'] as const;

export type LogStream = 'stdout' | 'stderr';

/** A line, or a chunk of one, with what its source knows about it. */
export interface LogEntry {
  text: string;
  /** When the source received it: an ISO 8601 string, milliseconds since the epoch, or a `Date`. */
  time?: string | number | Date | null;
  stream?: LogStream | null;
}

/** Why following started or stopped. */
export type LogFollowReason = 'scroll' | 'trigger' | 'find' | 'api';

interface Line {
  id: number;
  text: string;
  runs: AnsiRun[] | null;
  time: number | null;
  stream: LogStream | null;
  /** Raised when the text changes, so a drawn row knows it is stale. */
  version: number;
}

interface Row {
  el: HTMLElement;
  drawn: string;
}

interface Match {
  id: number;
  start: number;
  end: number;
}

interface Source {
  ansi: AnsiState;
  /** The line that has had no newline yet. */
  open: Line | null;
}

function timeOf(time: LogEntry['time']): number | null {
  if (time === null || time === undefined || time === '') return null;
  const ms = time instanceof Date ? time.getTime() : typeof time === 'number' ? time : Date.parse(time);
  // Beyond this a number is not a date, and formatting it would throw.
  return Math.abs(ms) <= 8.64e15 ? ms : null;
}

/** The columns a text takes in a monospace font, tabs expanded. */
function columnsOf(text: string): number {
  if (!text.includes('\t')) return text.length;
  let columns = 0;
  for (const part of text.split('\t')) columns = (Math.floor((columns + part.length) / TAB) + 1) * TAB;
  return columns;
}

/**
 * Live, growing log: the output of a running service, a build or a worker. Lines are added from a script with
 * `append()`; only the visible ones are in the DOM, so a log of 100,000 lines stays responsive. For a block of
 * text that does not grow, use `<void-code>`.
 *
 * The one required part is an empty `<void-log-view-body>`, the box that scrolls. Everything else is optional: a
 * `<void-log-view-header>` with a `<void-log-view-title>`, a `<void-log-view-search>` wrapping a native
 * `<input type="search">`, a `<void-log-view-count>`, and `<void-log-view-previous>`, `<void-log-view-next>` and
 * `<void-log-view-copy>` each wrapping one button; and after the body a `<void-log-view-latest>` wrapping the
 * button that goes back to following.
 *
 * With `follow` the log stays at its end as lines arrive. Scrolling up, or going to a search match, takes `follow`
 * off; the button in the latest part, or scrolling back to the end, puts it on again.
 *
 * ANSI colours are drawn with the theme's own inks, other escape sequences are dropped, and a line is only ever
 * text: markup in a log is shown, not parsed. The component opens no connection; that is the application's.
 *
 * @fires {CustomEvent<{ reason: 'scroll' | 'trigger' | 'find' | 'api' }>} void-follow - The log started following
 *   its end. Does not bubble.
 * @fires {CustomEvent<{ reason: 'scroll' | 'trigger' | 'find' | 'api' }>} void-unfollow - The log stopped following
 *   its end: the user scrolled up (`scroll`), went to a match (`find`), or a script did it (`api`). Does not bubble.
 * @fires {CustomEvent<{ value: string }>} void-copy - The whole log was copied to the clipboard (the copy button, or
 *   `copy()`). `detail.value` is the text that was copied.
 */
export class VoidLogView extends VoidElement {
  static readonly keyMap = logViewKeys;
  static override labelTarget = BODY;

  /** Stay at the end of the log as lines arrive. Taken off when the user scrolls up, put back when they return to the end. */
  @property({ type: Boolean, reflect: true }) follow = false;
  /** Show when each line was received, in the reader's time zone. Lines without a `time` leave the column empty. */
  @property({ type: Boolean, reflect: true, attribute: 'show-time' }) showTime = false;
  /** Put the time (ISO 8601, UTC) in front of each line that is copied. */
  @property({ type: Boolean, reflect: true, attribute: 'copy-time' }) copyTime = false;
  /** Keep at most this many lines, dropping the oldest; `0` keeps them all. */
  @property({ type: Number, reflect: true, attribute: 'max-lines' }) maxLines = 0;
  /** Rebinds or unbinds key actions (JSON in the attribute). `search` has no default key. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;

  protected readonly _parts = new PartsController(this, {
    tags: [HEADER, TITLE, SEARCH, COUNT, PREVIOUS, NEXT, COPY, BODY, LATEST],
    onChange: () => this._wire(),
  });

  private _lines: Line[] = [];
  private _nextId = 0;
  private readonly _sources = new Map<LogStream | null, Source>();
  /** The widest line so far, in columns: the log's scrolling width does not depend on which lines are drawn. */
  private _columns = 0;

  private _canvas: HTMLElement | null = null;
  private readonly _rows = new Map<number, Row>();
  private _frame = 0;
  private _observer: ResizeObserver | null = null;
  /** Whether the sideways scrollbar lies over the last line. */
  private readonly _overflow = new OverflowWatcher(() => this._parts.sync());
  private _observed: HTMLElement | null = null;
  private _lineHeight = 0;
  private _lastTop = 0;
  /** The id of the line at the top of the canvas. Lines dropped during a scroll leave a gap above until it is over. */
  private _base = 0;
  /** When the reader jumped to the end; 0 once they scroll again. */
  private _jumped = 0;
  private _holdTimer: ReturnType<typeof setTimeout> | undefined;
  /** The log has been at its end since it began to follow, so a position above that is the reader's. */
  private _atEnd = false;
  /** The user stopped the following, so returning to the end resumes it. */
  private _paused = false;
  private _reason: LogFollowReason = 'api';
  private _adopted = false;
  /** What the server wrote in the body. The canvas carries it, for a copy of the page to begin with. */
  private _written = '';

  private _term = '';
  private _pattern: RegExp | null = null;
  private _matches: Match[] = [];
  private _current = -1;
  /** The current match is to be scrolled into view by the next drawing. */
  private _reveal = false;

  private _format: { key: string; time: Intl.DateTimeFormat; full: Intl.DateTimeFormat; width: number } | null = null;
  private _outcome: 'copied' | 'failed' | null = null;
  private _copiedTimer: ReturnType<typeof setTimeout> | undefined;
  private _sayTimer: ReturnType<typeof setTimeout> | undefined;
  private _live: HTMLElement | null = null;

  /** The number of lines the log holds. */
  get lineCount(): number {
    return this._lines.length;
  }

  /** The number of search matches. */
  get matchCount(): number {
    return this._matches.length;
  }

  /** The position of the current search match, from 0; -1 without one. */
  get matchIndex(): number {
    return this._current;
  }

  /** The whole log as plain text, its lines joined by newlines (each after its time, with `copy-time`). */
  get text(): string {
    return this._lines.map((line) => this._copyText(line)).join('\n');
  }

  // ── Adding lines ──────────────────────────────────────────────────────────

  /**
   * Adds to the end of the log.
   *
   * An array is a list of complete lines. A single string or entry is a chunk, as a stream delivers it: it may hold
   * several lines, and what comes after its last newline stays open and is continued by the next chunk of the same
   * `stream`. Colours carry over from one chunk and line of a stream to the next.
   *
   * This replaces the native `append()` for text only: a DOM node is still appended as a child.
   */
  override append(...lines: (string | LogEntry | readonly (string | LogEntry)[] | Node)[]): void {
    for (const item of lines) {
      if (item instanceof Node) {
        super.append(item);
        continue;
      }
      const list = Array.isArray(item);
      for (const entry of (list ? item : [item]) as readonly (string | LogEntry)[]) {
        if (typeof entry === 'string') this._read(entry, null, null, list);
        else this._read(String(entry.text ?? ''), timeOf(entry.time), entry.stream ?? null, list);
      }
    }
    this._trim();
    this._schedule();
  }

  /** Empties the log. The search term stays and applies to the lines that come next. */
  clear(): void {
    this._lines = [];
    this._sources.clear();
    this._matches = [];
    this._current = -1;
    this._columns = 0;
    this._written = '';
    if (this.isConnected) this._parts.sync();
    this._schedule();
  }

  private _read(text: string, time: number | null, stream: LogStream | null, whole: boolean): void {
    let source = this._sources.get(stream);
    if (!source) this._sources.set(stream, (source = { ansi: ansiState(), open: null }));
    if (whole) {
      // Complete lines start on a line of their own.
      source.open = null;
      source.ansi.tail = '';
      source.ansi.cr = false;
      if (!text.endsWith('\n')) text += '\n';
    }
    const pieces = text.split('\n');
    for (let i = 0; i < pieces.length; i++) {
      const ends = i < pieces.length - 1;
      const read = readAnsi(pieces[i]!, source.ansi, ends);
      let line = source.open;
      // A chunk that only set a colour opens no line.
      if (!line && !read.text && !ends) continue;
      if (!line) this._lines.push((line = { id: this._nextId++, text: '', runs: null, time, stream, version: 0 }));
      if (read.over) {
        line.text = '';
        line.runs = null;
      }
      if (read.text) {
        const before = line.text.length;
        if (line.runs || read.runs) {
          line.runs ??= before ? [{ end: before, style: null }] : [];
          for (const run of read.runs ?? [{ end: read.text.length, style: null }]) line.runs.push({ end: before + run.end, style: run.style });
        }
        line.text += read.text;
        line.version++;
        this._columns = Math.max(this._columns, columnsOf(line.text));
        if (this._pattern) this._matchLine(line);
      }
      line.time ??= time;
      source.open = ends ? null : line;
    }
  }

  /** Drops the oldest lines beyond `max-lines`. */
  private _trim(): void {
    const over = this.maxLines > 0 ? this._lines.length - Math.floor(this.maxLines) : 0;
    if (over <= 0) return;
    this._lines.splice(0, over);
    const first = this._lines[0]?.id ?? this._nextId;
    for (const source of this._sources.values()) if (source.open && source.open.id < first) source.open = null;
    const gone = this._matchesBefore(first);
    if (gone) {
      this._matches.splice(0, gone);
      this._current = this._current < 0 ? -1 : Math.max(0, this._current - gone);
      if (!this._matches.length) this._current = -1;
    }
  }

  // ── Parts ─────────────────────────────────────────────────────────────────

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('click', this._onClick);
    this.addEventListener('input', this._onInput);
    this.addEventListener('keydown', this._onKeyDown);
    this.addEventListener('copy', this._onCopy);
    // A scroll event does not bubble; this also hears the body when it is replaced.
    this.addEventListener('scroll', this._onScroll, { capture: true, passive: true });
    for (const type of SCROLL_INPUT) this.addEventListener(type, this._onScrollInput, { passive: true });
    // While the page is being parsed the body may not hold all of its text yet.
    if (this.ownerDocument.readyState === 'loading') this.ownerDocument.addEventListener('DOMContentLoaded', this._onParsed, { once: true });
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('click', this._onClick);
    this.removeEventListener('input', this._onInput);
    this.removeEventListener('keydown', this._onKeyDown);
    this.removeEventListener('copy', this._onCopy);
    this.removeEventListener('scroll', this._onScroll, { capture: true });
    for (const type of SCROLL_INPUT) this.removeEventListener(type, this._onScrollInput);
    this.ownerDocument.removeEventListener('DOMContentLoaded', this._onParsed);
    this._observer?.disconnect();
    this._observed = null;
    this._overflow.stop();
    cancelAnimationFrame(this._frame);
    this._frame = 0;
    this._lastTop = 0;
    this._release();
    clearTimeout(this._copiedTimer);
    clearTimeout(this._sayTimer);
    this._outcome = null;
  }

  private _onParsed = (): void => this._parts.sync();

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    if (changed.has('maxLines')) this._trim();
    if (changed.has('follow')) {
      if (this._reason === 'api') this._atEnd = false;
      if (this.follow) this._paused = false;
      if (changed.get('follow') !== undefined) {
        const reason = this._reason;
        if (this.follow) this.dispatchEvent(new CustomEvent('void-follow', { bubbles: false, composed: false, detail: { reason } }));
        else this.dispatchEvent(new CustomEvent('void-unfollow', { bubbles: false, composed: false, detail: { reason } }));
      }
      this._reason = 'api';
    }
    // The language may have changed (the messages redraw the element).
    this._parts.sync();
  }

  private _wire(): void {
    const parts = this._parts;
    const body = parts.one(BODY);
    if (body) {
      const title = parts.one(TITLE);
      parts.provide(body, 'role', 'log');
      // A log is polite by default; this one may add hundreds of lines a second, and scrolling redraws it.
      parts.provide(body, 'aria-live', 'off');
      parts.provide(body, 'tabindex', '0');
      const set = (name: string, value: string | null): void => parts.set(body, name, value);
      nameHost(body, title ? null : msg(this, 'logView.log'), set);
      nameHost(body, title && !body.hasAttribute('aria-label') ? parts.id(title, TITLE) : null, set, 'aria-labelledby');
      this._ensureCanvas(body);
      // Its scrollbar takes no room of its own: the theme keeps it off the last line.
      parts.set(body, 'data-overlay-scrollbar', this._overflow.covered);
    }
    this._overflow.watch(body, this._canvas);
    const input = this._input;
    if (input) this._name(input, 'logView.search');
    for (const [tag, key] of [[PREVIOUS, 'logView.previous'], [NEXT, 'logView.next'], [COPY, 'logView.copy'], [LATEST, 'logView.latest']] as const) {
      const control = parts.one(tag)?.firstElementChild;
      if (control) this._name(control, key);
    }
    const copy = parts.one(COPY);
    if (copy) {
      parts.set(copy, 'copied', this._outcome === 'copied');
      parts.set(copy, 'failed', this._outcome === 'failed');
    }
    this._ensureLive();
    if (this._observed !== body) {
      this._observer?.disconnect();
      this._observed = body;
      if (body && typeof ResizeObserver !== 'undefined') (this._observer ??= new ResizeObserver(() => this._draw())).observe(body);
    }
    this._schedule();
  }

  /** Names a control the author left without a name. */
  private _name(control: Element, key: 'logView.search' | 'logView.previous' | 'logView.next' | 'logView.copy' | 'logView.latest'): void {
    const own = control.textContent?.trim() || control.hasAttribute('aria-labelledby') || control.hasAttribute('title') || (control as HTMLInputElement).labels?.length;
    nameHost(control, own ? null : msg(this, key), (name, value) => this._parts.set(control, name, value));
  }

  private get _input(): HTMLInputElement | null {
    return this._parts.one(SEARCH)?.querySelector('input') ?? null;
  }

  /** The element the rows are drawn in. What the server wrote in the body becomes the first lines of the log. */
  private _ensureCanvas(body: HTMLElement): void {
    if (!this._adopted) {
      if (this.ownerDocument.readyState === 'loading') return;
      this._adopted = true;
      // A snapshot (a page cache) holds only the rows that were drawn. It starts again from the server's text, as the
      // page did when it was loaded; the lines a script added are the script's to add again.
      const old = body.querySelector('[data-void-log]');
      const text = old ? old.getAttribute('data-void-log')! : (body.textContent ?? '').replace(/^\r?\n/, '').replace(/\r?\n[ \t]*$/, '');
      if (text.trim() && !this._lines.length) {
        this._written = text;
        this.append(text.split('\n'));
      }
    }
    const canvas = (this._canvas ??= this.ownerDocument.createElement('div'));
    if (canvas.parentNode !== body) body.replaceChildren(canvas);
    // Owned (and claimed again in every pass), so that the parts controller reports its removal and it is put back.
    this._parts.set(canvas, 'data-void-log', this._written);
  }

  // ── Drawing ───────────────────────────────────────────────────────────────

  private _schedule(): void {
    if (this._frame || !this.isConnected) return;
    this._frame = requestAnimationFrame(() => this._draw());
  }

  private _draw(): void {
    cancelAnimationFrame(this._frame);
    this._frame = 0;
    const canvas = this._canvas;
    const body = canvas?.parentElement;
    if (!canvas || !body || !this.isConnected) return;
    this._drawCount();
    const view = body.clientHeight;
    if (!view) {
      // Not shown: a hidden box has lost its scroll position when it returns.
      this._lastTop = 0;
      return;
    }
    this._heedScroll(body);
    this._lineHeight = parseFloat(getComputedStyle(body).lineHeight) || this._rows.values().next().value?.el.offsetHeight || 20;
    const height = this._lineHeight;
    const lines = this._lines;

    const time = this.showTime ? this._formats() : null;
    canvas.style.setProperty('--_void-log-view-time', time ? `${time.width}ch` : '0ch');
    canvas.style.setProperty('--_void-log-view-columns', `${this._columns}ch`);
    const held = this._holdTimer !== undefined;
    const firstId = lines[0]?.id ?? this._nextId;
    const dropped = held ? 0 : firstId - this._base;
    this._base += dropped;
    canvas.style.setProperty('--_void-log-view-block', `${(this._nextId - this._base) * height}px`);
    if (dropped && !this.follow) body.scrollTop -= dropped * height;

    const match = this._matches[this._current];
    if (this._reveal && match) {
      const top = (match.id - this._base) * height;
      if (top < body.scrollTop || top + height * 2 > body.scrollTop + view) body.scrollTop = top - view / 2;
    } else if (this.follow && !held) {
      body.scrollTop = body.scrollHeight;
      this._atEnd = true;
    }
    const top = (this._lastTop = body.scrollTop);

    const gap = firstId - this._base;
    const first = Math.max(0, Math.floor(top / height) - gap - OVERSCAN);
    const last = Math.min(lines.length, Math.ceil((top + view) / height) - gap + OVERSCAN, first + MAX_DRAWN);
    const wanted: number[] = [];
    for (let i = first; i < last; i++) wanted.push(i);
    // The rows that hold the ends of a selection stay, so that scrolling does not lose it.
    for (const id of this._selectedIds()) {
      const index = this._indexOf(id);
      if (index >= 0 && (index < first || index >= last)) wanted.push(index);
    }
    wanted.sort((a, b) => a - b);

    const keep = new Set(wanted.map((i) => lines[i]!.id));
    for (const [id, row] of this._rows) {
      if (keep.has(id)) continue;
      row.el.remove();
      this._rows.delete(id);
    }
    const look = `${time?.key ?? ''}|${this._term}|${msg(this, 'logView.stderr')}`;
    let next = canvas.firstChild;
    for (const index of wanted) {
      const line = lines[index]!;
      let row = this._rows.get(line.id);
      if (!row) {
        const el = this.ownerDocument.createElement('div');
        el.setAttribute('data-void-log-line', '');
        this._rows.set(line.id, (row = { el, drawn: '' }));
      }
      const drawn = `${line.version}|${line.id === match?.id ? match.start : ''}|${look}`;
      if (row.drawn !== drawn) {
        row.drawn = drawn;
        this._drawRow(row.el, line, match, time);
      }
      row.el.style.setProperty('--_void-log-view-top', `${(line.id - this._base) * height}px`);
      if (row.el === next) next = next.nextSibling;
      else canvas.insertBefore(row.el, next);
    }
    if (this._reveal) {
      this._reveal = false;
      this._revealSideways(body, canvas);
    }
  }

  private _drawRow(el: HTMLElement, line: Line, current: Match | undefined, time: VoidLogView['_format']): void {
    const doc = this.ownerDocument;
    el.replaceChildren();
    if (line.stream) el.setAttribute('data-stream', line.stream);
    if (line.stream === 'stderr') {
      const mark = doc.createElement('span');
      mark.setAttribute('data-void-log-stream', '');
      mark.setAttribute('role', 'img');
      mark.setAttribute('aria-label', msg(this, 'logView.stderr'));
      el.append(mark);
    }
    if (time && line.time !== null) {
      const stamp = doc.createElement('time');
      const date = new Date(line.time);
      stamp.dateTime = date.toISOString();
      stamp.title = time.full.format(date);
      stamp.textContent = time.time.format(date);
      el.append(stamp);
    }
    const text = doc.createElement('span');
    text.setAttribute('data-void-log-text', '');
    const matches = this._matchesOf(line.id);
    let at = 0;
    let m = 0;
    for (const run of line.runs ?? [{ end: line.text.length, style: null }]) {
      let into: HTMLElement = text;
      if (run.style) {
        into = doc.createElement('span');
        this._dress(into, run.style);
        text.append(into);
      }
      while (at < run.end) {
        while (m < matches.length && matches[m]!.end <= at) m++;
        const match = matches[m];
        const inside = !!match && match.start <= at;
        const end = Math.min(run.end, match ? (inside ? match.end : match.start) : run.end);
        const part = line.text.slice(at, end);
        if (inside) {
          const mark = doc.createElement('mark');
          if (match === current) mark.setAttribute('aria-current', 'true');
          mark.textContent = part;
          into.append(mark);
        } else {
          into.append(part);
        }
        at = end;
      }
    }
    el.append(text);
  }

  private _dress(el: HTMLElement, style: AnsiStyle): void {
    const fg = style.inverse ? (style.bg ?? 'white') : style.fg;
    const bg = style.inverse ? (style.fg ?? 'white') : style.bg;
    if (fg) el.setAttribute('data-ink', fg);
    if (bg) el.setAttribute('data-fill', bg);
    for (const name of ['bold', 'dim', 'italic', 'underline'] as const) if (style[name]) el.setAttribute(`data-${name}`, '');
  }

  private _formats(): NonNullable<VoidLogView['_format']> {
    const locale = localeOf(this);
    if (this._format?.key !== locale) {
      const clock = { hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3 } as const;
      const time = new Intl.DateTimeFormat(locale, clock);
      const full = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeStyle: 'long' });
      const width = Math.max(...[9, 21].map((hour) => time.format(new Date(2026, 0, 1, hour, 0, 0)).length));
      this._format = { key: locale, time, full, width };
    }
    return this._format;
  }

  private _indexOf(id: number): number {
    const first = this._lines[0];
    // Ids are consecutive: only the start of the log is ever dropped.
    const index = first ? id - first.id : -1;
    return index >= 0 && index < this._lines.length ? index : -1;
  }

  // ── Following ─────────────────────────────────────────────────────────────

  private _setFollow(follow: boolean, reason: LogFollowReason): void {
    if (follow === this.follow) return;
    this._reason = reason;
    this._paused = !follow;
    // Scrolling back to the end resumed it: the log is there already.
    this._atEnd = follow && reason === 'scroll';
    this.follow = follow;
  }

  private _onScrollInput = (e: Event): void => {
    if ((e.target as Element).closest?.(BODY) === this._canvas?.parentElement) {
      this._jumped = 0;
      this._hold();
    }
  };

  private _hold(): void {
    clearTimeout(this._holdTimer);
    this._holdTimer = setTimeout(() => {
      this._release();
      this._schedule();
    }, HOLD_MS);
  }

  private _release(): void {
    clearTimeout(this._holdTimer);
    this._holdTimer = undefined;
  }

  private _onScroll = (e: Event): void => {
    const body = this._canvas?.parentElement;
    if (!body || e.target !== body || !body.clientHeight) return;
    if (body.scrollTop !== this._lastTop) this._hold();
    this._heedScroll(body);
    this._schedule();
  };

  /** Up from where the last drawing left it: the reader wants to stay there. Back at the end: they are done. */
  private _heedScroll(body: HTMLElement): void {
    const top = body.scrollTop;
    const atEnd = body.scrollHeight - top - body.clientHeight <= 1;
    const settling = this._jumped > 0 && performance.now() - this._jumped < SETTLE_MS;
    if (this.follow && this._atEnd && !settling && top < this._lastTop && !atEnd) this._setFollow(false, 'scroll');
    else if (!this.follow && this._paused && top > this._lastTop && atEnd) this._setFollow(true, 'scroll');
    this._lastTop = top;
  }

  // ── Search ────────────────────────────────────────────────────────────────

  /**
   * Finds `term` in the log (plain text, any case), marks every match and goes to the first one from the top of
   * what is shown. New lines are searched as they arrive. An empty term ends the search. Returns the number of matches.
   */
  search(term: string): number {
    if (term !== this._term) {
      this._term = term;
      this._pattern = term ? new RegExp(term.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'), 'giu') : null;
      this._matches = [];
      this._current = -1;
      if (this._pattern) for (const line of this._lines) this._findIn(line, this._matches);
      const input = this._input;
      if (input && input.value !== term) input.value = term;
      if (this._matches.length) {
        const top = this._lineHeight ? Math.floor(this._lastTop / this._lineHeight) : 0;
        const from = this._matchesBefore(this._base + top);
        this._goTo(from < this._matches.length ? from : this._matches.length - 1);
      }
      this._schedule();
    }
    return this._matches.length;
  }

  /** Goes to the next match, from the last one to the first. */
  findNext(): void {
    this._step(1);
  }

  /** Goes to the previous match, from the first one to the last. */
  findPrevious(): void {
    this._step(-1);
  }

  private _step(by: 1 | -1): void {
    const count = this._matches.length;
    if (count) this._goTo(this._current < 0 ? (by > 0 ? 0 : count - 1) : (this._current + by + count) % count);
    if (this._term) this._sayMatches(0);
  }

  private _goTo(index: number): void {
    this._current = index;
    this._reveal = true;
    this._setFollow(false, 'find');
    this._schedule();
  }

  private _findIn(line: Line, into: Match[]): void {
    for (const found of line.text.matchAll(this._pattern!)) into.push({ id: line.id, start: found.index, end: found.index + found[0].length });
  }

  /** Searches one line again (it is new, or was continued). */
  private _matchLine(line: Line): void {
    const from = this._matchesBefore(line.id);
    const to = this._matchesBefore(line.id + 1);
    if (from === this._matches.length) {
      this._findIn(line, this._matches);
      return;
    }
    const found: Match[] = [];
    this._findIn(line, found);
    this._matches = this._matches.slice(0, from).concat(found, this._matches.slice(to));
    if (this._current >= to) this._current += found.length - (to - from);
    else if (this._current >= from) this._current = Math.min(this._current, from + found.length - 1);
    if (this._current >= this._matches.length || !this._matches.length) this._current = this._matches.length - 1;
  }

  /** How many matches are on lines before `id`. */
  private _matchesBefore(id: number): number {
    let low = 0;
    let high = this._matches.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this._matches[middle]!.id < id) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  private _matchesOf(id: number): Match[] {
    return this._matches.length ? this._matches.slice(this._matchesBefore(id), this._matchesBefore(id + 1)) : [];
  }

  private _revealSideways(body: HTMLElement, canvas: HTMLElement): void {
    const mark = canvas.querySelector('mark[aria-current]');
    if (!mark) return;
    const m = mark.getBoundingClientRect();
    const b = body.getBoundingClientRect();
    if (m.left < b.left || m.right > b.right) body.scrollLeft += m.left - b.left - b.width / 3;
  }

  private get _matchText(): string {
    if (!this._term) return '';
    const count = this._matches.length;
    return count ? msg(this, 'logView.matches', { index: this._current + 1, count }) : msg(this, 'logView.noMatches');
  }

  private _drawCount(): void {
    const part = this._parts.one(COUNT);
    const text = this._matchText;
    if (part && part.textContent !== text) part.textContent = text;
  }

  // ── Input ─────────────────────────────────────────────────────────────────

  private _onInput = (e: Event): void => {
    const input = this._input;
    if (!input || e.target !== input) return;
    this.search(input.value);
    this._sayMatches(ANNOUNCE_MS);
  };

  private _onKeyDown = (e: KeyboardEvent): void => {
    const action = actionFor(this, e);
    if (!action) return;
    const input = this._input;
    const target = e.target as Element;
    if (action === 'search') {
      if (!input || (target !== input && target.closest(FIELD))) return;
      input.focus();
      input.select();
    } else {
      if (!input || target !== input) return;
      if (action === 'next') this.findNext();
      else if (action === 'previous') this.findPrevious();
      // Without a term, Escape is for whatever the log is in (a dialog).
      else if (this._term) this.search('');
      else return;
    }
    e.preventDefault();
  };

  private _onClick = (e: Event): void => {
    const pressed = (tag: string): boolean => closeControlPressed(this._parts.one(tag), e);
    if (pressed(NEXT)) this.findNext();
    else if (pressed(PREVIOUS)) this.findPrevious();
    else if (pressed(COPY)) void this.copy();
    else if (pressed(LATEST)) {
      // The theme hides the button while the log follows, so focus goes to the log.
      if (this._parts.one(LATEST)?.contains(this.ownerDocument.activeElement)) this._parts.one(BODY)?.focus({ preventScroll: true });
      this._reveal = false;
      this._release();
      this._jumped = performance.now();
      this._setFollow(true, 'trigger');
      this._schedule();
    }
  };

  // ── Copying ───────────────────────────────────────────────────────────────

  private _copyText(line: Line, from = 0, to = line.text.length): string {
    const stamp = this.copyTime && from === 0 && line.time !== null ? `${new Date(line.time).toISOString()} ` : '';
    return stamp + line.text.slice(from, to);
  }

  /**
   * Copies the whole log (`text`) to the clipboard, as the copy button does. Resolves to `true` when it was written;
   * then `void-copy` fires, the copy part carries `copied` for two seconds and "Copied" is announced.
   * Resolves to `false` when the browser refused: no event, the copy part carries `failed` for two seconds and
   * "Could not copy" is announced.
   */
  async copy(): Promise<boolean> {
    const value = this.text;
    let ok = true;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // No clipboard access (an insecure origin, a frame without permission).
      ok = this._copyByCommand(value);
    }
    if (!this.isConnected) return ok;
    this._outcome = ok ? 'copied' : 'failed';
    clearTimeout(this._copiedTimer);
    this._copiedTimer = setTimeout(() => {
      this._outcome = null;
      this._parts.sync();
    }, COPIED_MS);
    this._parts.sync();
    this._say(msg(this, ok ? 'code.copied' : 'code.copyFailed'));
    if (ok) this.dispatchEvent(new CustomEvent('void-copy', { bubbles: true, composed: true, detail: { value } }));
    return ok;
  }

  /** The copy command, with its event answered by us: most of the text is not in the page to be selected. */
  private _copyByCommand(value: string): boolean {
    const doc = this.ownerDocument;
    let done = false;
    const answer = (e: ClipboardEvent): void => {
      e.clipboardData?.setData('text/plain', value);
      e.preventDefault();
      e.stopImmediatePropagation();
      done = !!e.clipboardData;
    };
    doc.addEventListener('copy', answer, { capture: true });
    try {
      return !!doc.execCommand?.('copy') && done;
    } catch {
      return false;
    } finally {
      doc.removeEventListener('copy', answer, { capture: true });
    }
  }

  /** Copying a selection takes the text from the log, not from the page: lines in the middle of it may not be drawn. */
  private _onCopy = (e: ClipboardEvent): void => {
    const range = this._selection;
    if (!range || e.defaultPrevented || !e.clipboardData || (e.target as Element).closest?.(FIELD)) return;
    const start = this._position(range.startContainer, range.startOffset, false);
    const end = this._position(range.endContainer, range.endOffset, true);
    if (!start || !end) return;
    const out = this._lines
      .slice(start.index, end.index + 1)
      .map((line, i, all) => this._copyText(line, i ? 0 : start.offset, i === all.length - 1 ? end.offset : undefined));
    e.clipboardData.setData('text/plain', out.join('\n'));
    e.preventDefault();
  };

  /** The selection, when it is inside the log. */
  private get _selection(): Range | null {
    const selection = this.ownerDocument.getSelection?.();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
    const range = selection.getRangeAt(0);
    return this._canvas?.contains(range.commonAncestorContainer) ? range : null;
  }

  private _selectedIds(): number[] {
    const range = this._selection;
    if (!range) return [];
    return [...this._rows].filter(([, { el }]) => el.contains(range.startContainer) || el.contains(range.endContainer)).map(([id]) => id);
  }

  /** The line and the offset in its text that a selection's end is at. */
  private _position(node: Node, offset: number, isEnd: boolean): { index: number; offset: number } | null {
    let within = true;
    if (node === this._canvas) {
      // Between two rows: the end of the one before, or the start of the one after.
      const row = node.childNodes[isEnd ? offset - 1 : offset];
      if (!row) return null;
      node = row;
      within = false;
    }
    for (const [id, { el }] of this._rows) {
      if (!el.contains(node)) continue;
      const index = this._indexOf(id);
      const length = this._lines[index]?.text.length ?? 0;
      if (!within) return { index, offset: isEnd ? length : 0 };
      const text = el.lastElementChild!;
      const range = this.ownerDocument.createRange();
      range.selectNodeContents(text);
      const side = range.comparePoint(node, offset);
      if (side !== 0) return { index, offset: side < 0 ? 0 : length };
      range.setEnd(node, offset);
      return { index, offset: range.toString().length };
    }
    return null;
  }

  // ── Live region and morphs ────────────────────────────────────────────────

  /** The server's markup has neither the drawn lines nor the live region: give it both, so a morph keeps them. */
  override voidBeforeMorph(incoming?: Element | null): boolean {
    if (incoming && incoming !== this) {
      const live = this._live;
      if (live?.parentNode === this && !Array.from(incoming.children).some((c) => c.getAttribute('data-void-announcer') === 'log-view')) {
        incoming.append(live.cloneNode(true));
      }
      const body = incoming.querySelector(BODY);
      if (body && this._canvas?.isConnected && !body.querySelector('[data-void-log]')) body.replaceChildren(this._canvas.cloneNode(true));
      const count = incoming.querySelector(COUNT);
      if (count) count.textContent = this._matchText;
    }
    return super.voidBeforeMorph(incoming);
  }

  private _ensureLive(): HTMLElement {
    let live = this._live;
    if (live?.parentNode !== this) {
      live = Array.from(this.children).find((c) => c.getAttribute('data-void-announcer') === 'log-view') as HTMLElement | undefined ?? null;
      if (!live) {
        live = this.ownerDocument.createElement('span');
        live.setAttribute('data-void-announcer', 'log-view');
        live.setAttribute('role', 'status');
        live.setAttribute('aria-live', 'polite');
        live.setAttribute('aria-atomic', 'true');
        this.append(live);
      }
      this._live = live;
    }
    return live!;
  }

  private _say(text: string): void {
    const live = this._ensureLive();
    // The same words twice are still news: a no-break space makes it a change.
    live.textContent = live.textContent === text ? `${text}\u00a0` : text;
  }

  private _sayMatches(after: number): void {
    clearTimeout(this._sayTimer);
    this._sayTimer = setTimeout(() => this._say(this._matchText), after);
  }
}

if (!customElements.get('void-log-view')) {
  customElements.define('void-log-view', VoidLogView);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-log-view': VoidLogView;
  }
}
