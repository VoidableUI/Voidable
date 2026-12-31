import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { PartsController } from '../parts.js';
import { msg, nameHost } from '../messages.js';
import { OverflowWatcher } from '../overflow.js';
import { WrapIndent } from '../wrap-indent.js';
import { ClosedContent } from '../disclosure.js';
import { actionFor } from '../keyboard.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { diffKeys } from '../keymaps/diff.js';

const TITLE = 'void-diff-title';
const ACTIONS = 'void-diff-actions';
const BODY = 'void-diff-body';
const HUNK = 'void-diff-hunk';
const EXPAND = 'void-diff-expand';
const EMPTY = 'void-diff-empty';
const THREAD = 'void-diff-thread';
const LINE = 'void-diff-line';
const CELL = 'void-diff-cell';

/** Controls an author may put in the title, the actions or an expand bar; they keep their own clicks and keys. */
const CONTROL = 'a[href], button, void-button, input, select, textarea, summary, [contenteditable=""], [contenteditable="true"], [tabindex]';

/** How far (in px) a mouse or pen moves between press and release for the click to be the end of a drag. */
const DRAG = 4;

/** The ends of the selection, to tell a selection a press made from one that was there before it. */
type SelectionEnds = [Node | null, number, Node | null, number];
const selectionEnds = (): SelectionEnds | null => {
  const s = getSelection();
  return s && !s.isCollapsed && s.toString() !== '' ? [s.anchorNode, s.anchorOffset, s.focusNode, s.focusOffset] : null;
};

export type DiffSide = 'left' | 'right';
export type DiffExpandDirection = 'up' | 'down' | 'all';

export interface DiffCommentDetail {
  side: DiffSide;
  line: number;
}

export interface DiffExpandDetail {
  direction: DiffExpandDirection;
  start: number | null;
  end: number | null;
  hunk: string | null;
}

const DIRECTIONS: readonly string[] = ['up', 'down', 'all'];

const lineNumber = (value: string | null): number | null => {
  if (value === null || value.trim() === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : null;
};

/**
 * Diff of text or code for reviews, change histories and audit logs: added, removed and unchanged lines, with the
 * changed words marked inside a line, unified (one column) or split (old on the left, new on the right).
 *
 * The application or the server computes the diff; this element only presents it. Write an optional
 * `<void-diff-title>` (the file name) and `<void-diff-actions>` (a status badge, `+N −M`, a copy or "viewed"
 * button), then one `<void-diff-hunk>` per hunk, each holding an optional `<void-diff-header>` (the
 * `@@ -1,4 +1,5 @@` line) and its lines. Unified lines are `<void-diff-line>`: `kind` is `add`, `del` or (the
 * default) `context`, and `old` and `new` are its line numbers, shown with `line-numbers`. With `layout="split"`
 * a hunk holds `<void-diff-row>`s of two `<void-diff-cell>`s (`side="left"` and `side="right"`, `kind` `del`,
 * `add`, `context` or `empty` for the spacer, `line` its number); the two cells of a row share a grid row, so a
 * wrapped line keeps its partner level with no measuring. Inside a line, wrap the words that changed in native
 * `<ins>` and `<del>`. The opt-in package `@voidable/highlight` colours the code in the page (by the `language`, or
 * the file name in the title); the spans of another syntax highlighter are left as they are (colour them with the
 * `--void-color-syntax-*` tokens).
 *
 * Wrap the hunks in `<void-diff-body>` and the body becomes the sideways scroller instead of the element, so the
 * title and actions stick to the top of the page (or of a scrolling pane) while the lines scroll by. Between
 * hunks, `<void-diff-expand>` is a bar that asks for hidden context lines (`void-diff-expand`), a
 * `<void-diff-thread>` after a line or row holds a review thread or a comment form the application renders, and
 * `<void-diff-empty>` says why a file has no lines to show (binary, too large, only renamed). The parts are
 * CSS-only and are never moved, so a diff of thousands of lines costs no script per line (with `wrap`, the indent
 * of each line is counted once), and a framework may render into a thread.
 *
 * Changes are not told by colour alone: an added line carries a `+` and a removed line a `−`, inserted words are
 * underlined and deleted words struck through (`hide-underline` marks the words by a stronger fill alone, for code).
 * For assistive technology the marker of a changed line has a text
 * alternative ("added", "removed", from the messages, so in the language of the page), and `<ins>` and `<del>`
 * keep their native insertion and deletion semantics. Markers and line numbers are drawn by CSS, so selecting and
 * copying takes the text alone.
 *
 * While a line is wider than the scroller, the scroller is in the tab order (`tabindex="0"`), so the arrow keys
 * scroll it; while everything fits, or with `wrap`, it is not.
 *
 * @fires {CustomEvent<{ side: 'left' | 'right', line: number }>} void-diff-comment - With `commentable`: a press
 *   in the gutter of a line, or Enter or Space on the focused line. `side` is `left` for a removed line (its old
 *   number) and `right` for an added or unchanged one (its new number); in a split diff, the cell's side and
 *   number. Bubbles, composed, cancelable.
 * @fires {CustomEvent<{ direction: 'up' | 'down' | 'all', start: number | null, end: number | null, hunk: string | null }>} void-diff-expand -
 *   An expand bar (or a button inside it) was pressed: the application loads the lines and renders them. Bubbles,
 *   composed.
 * @fires {CustomEvent<{ reason: 'trigger' | 'keyboard' | 'find' }>} void-open - A `collapsible` diff opened: a
 *   click on the title, Enter or Space on it, or find-in-page found text inside. Does not bubble.
 * @fires {CustomEvent<{ reason: 'trigger' | 'keyboard' }>} void-close - The user is collapsing the diff.
 *   Cancelable: `preventDefault()` keeps it open. Does not bubble.
 */
export class VoidDiff extends VoidElement {
  /** Key bindings for this element's actions, as JSON (`{"activate":["Enter"]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = diffKeys;

  /** `unified` (one column of `<void-diff-line>`s) or `split` (`<void-diff-row>`s of a left and a right `<void-diff-cell>`). */
  @property({ reflect: true }) layout: 'unified' | 'split' = 'unified';
  /** Show the line numbers the lines carry: `old` and `new` in two columns before the marker (split: each cell's `line`). */
  @property({ type: Boolean, reflect: true, attribute: 'line-numbers' }) lineNumbers = false;
  /**
   * The language of the code (`python`, `bash`, `tsx`), for `@voidable/highlight`, which does the colouring.
   * Without it that package reads the file name in the title. Does nothing on its own.
   */
  @property({ type: String }) language?: string;
  /** Wrap long lines instead of scrolling sideways; the rows after the first keep the indent of their line. */
  @property({ type: Boolean, reflect: true }) wrap = false;
  /**
   * Draw no underline under inserted words and no strike-through through deleted ones, which are hard to read through
   * in code; their fill is stronger instead. Both lines come back with forced colours, with `prefers-contrast: more`
   * and in print.
   */
  @property({ type: Boolean, reflect: true, attribute: 'hide-underline' }) hideUnderline = false;
  /** The title toggles the lines: closed unless `open` is set. Find-in-page opens a closed diff. */
  @property({ type: Boolean, reflect: true }) collapsible = false;
  /** With `collapsible`, whether the lines are shown. Follows the user's toggling. */
  @property({ type: Boolean, reflect: true }) open = false;
  /** Offer a comment on any numbered line: a `+` in its gutter, and one line at a time in the tab order (the arrow keys move it). Fires `void-diff-comment`. */
  @property({ type: Boolean, reflect: true }) commentable = false;

  protected readonly _parts = new PartsController(this, {
    // Lines, rows and threads are not listed: a diff may hold thousands, and nothing is written on them (but the
    // one line that is the comment stop).
    tags: [TITLE, ACTIONS, BODY, HUNK, EXPAND, EMPTY],
    onChange: () => this._wire(),
  });

  private readonly _overflow = new OverflowWatcher(() => this._wire());
  private readonly _closed = new ClosedContent(this, this._parts);
  private readonly _indent = new WrapIndent(this, [LINE, CELL], (value) => this.setHostStyle('--_void-diff-hang-max', value)); // style-ok
  /** The commentable line (or cell) that is in the tab order. */
  private _stop: HTMLElement | null = null;
  /** Where the last press began, and the selection there was before it. */
  private _press: { x: number; y: number; touch: boolean; selection: SelectionEnds | null } | null = null;
  /** The first click of the current run on the title left the diff as it was, so a second has nothing to undo. */
  private _kept = false;

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('pointerdown', this._onPointerdown);
    this.addEventListener('click', this._onClick);
    this.addEventListener('keydown', this._onKeydown);
    this.addEventListener('beforematch', this._onBeforeMatch);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('pointerdown', this._onPointerdown);
    this.removeEventListener('click', this._onClick);
    this.removeEventListener('keydown', this._onKeydown);
    this.removeEventListener('beforematch', this._onBeforeMatch);
    this._overflow.stop();
    this._indent.stop();
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    // The text alternatives of the + and − markers, as CSS strings read by `content` in diff.css.
    this.setHostStyle('--_void-diff-added', JSON.stringify(msg(this, 'diff.added'))); // style-ok
    this.setHostStyle('--_void-diff-removed', JSON.stringify(msg(this, 'diff.removed'))); // style-ok
    this._wire();
  }

  /** The parts that are direct children of the element (a body, or the hunks, bars and notice without one). */
  private _content(): HTMLElement[] {
    const out: HTMLElement[] = [];
    for (const el of Array.from(this.children)) {
      if (el.localName === BODY || el.localName === HUNK || el.localName === EXPAND || el.localName === EMPTY) out.push(el as HTMLElement);
    }
    return out;
  }

  private _wire(): void {
    if (!this.isConnected) return;
    const set = (name: string, value: string | null): void => this.setHostAttribute(name, value);
    const title = this._parts.one(TITLE);
    const body = this._parts.one(BODY);

    // A titled diff is a group named by its title; a name the author wrote wins.
    const named = this.hasAttribute('aria-label');
    nameHost(this, title && !named ? this._parts.id(title, TITLE) : null, set, 'aria-labelledby');
    nameHost(this, named || this.hasAttribute('aria-labelledby') ? 'group' : null, set, 'role');

    // The scroller is the body when there is one (the element itself then lets the header stick to the page),
    // otherwise the element: a tab stop only while there is something to scroll to. Every hunk is as wide as the
    // widest line, so one of them tells when the content's width changes.
    const scroller = body ?? this;
    this._overflow.watch(scroller, this._parts.one(HUNK));
    const stop = this._overflow.overflowing ? '0' : null;
    nameHost(this, body ? null : stop, set, 'tabindex');
    if (body) this._parts.set(body, 'tabindex', stop);
    // Its scrollbar takes no room of its own: the theme keeps it off the last line.
    this.setHostAttribute('data-overlay-scrollbar', !body && this._overflow.covered);
    if (body) this._parts.set(body, 'data-overlay-scrollbar', this._overflow.covered);

    // Collapsible: the title is the button, the content the region it controls.
    const content = this._content();
    const open = !this.collapsible || this.open;
    if (title) {
      const toggles = this.collapsible;
      this._parts.set(title, 'role', toggles ? 'button' : null);
      this._parts.set(title, 'tabindex', toggles ? '0' : null);
      this._parts.set(title, 'aria-expanded', toggles ? String(this.open) : null);
      this._parts.set(title, 'aria-controls', toggles && content.length ? content.map(el => this._parts.id(el, el.localName)).join(' ') : null);
    }
    this._closed.sync(content, open);

    // Expand bars: a bar with no control of its own is the button.
    for (const bar of this._parts.all(EXPAND)) {
      const own = !bar.querySelector(CONTROL);
      this._parts.set(bar, 'role', own ? 'button' : null);
      this._parts.set(bar, 'tabindex', own ? '0' : null);
      const text = (bar.textContent ?? '').trim();
      const dir = this._direction(bar.getAttribute('direction'));
      // A name the author wrote wins.
      const label = own && !text && !bar.hasAttribute('aria-labelledby') ? msg(this, dir === 'up' ? 'diff.expandUp' : dir === 'down' ? 'diff.expandDown' : 'diff.expandAll') : null;
      nameHost(bar, label, (name, value) => this._parts.set(bar, name, value), 'aria-label');
    }

    this._wireStop();
    this._indent.sync(this.wrap);
  }

  // ── Comments ──

  /** Keeps exactly one commentable line in the tab order (none without `commentable`). */
  private _wireStop(): void {
    let stop = this._stop;
    if (stop && (!this.commentable || !this._parts.owns(stop) || !this._target(stop))) stop = null;
    if (this.commentable && !stop) stop = this._step(this, 1, () => true);
    if (this._stop && this._stop !== stop) this._unmark(this._stop);
    this._stop = stop;
    if (stop) this._mark(stop);
  }

  private _mark(el: HTMLElement): void {
    this._parts.set(el, 'tabindex', '0');
    this._parts.set(el, 'aria-description', msg(this, 'diff.comment'));
  }

  private _unmark(el: HTMLElement): void {
    this._parts.set(el, 'tabindex', null);
    this._parts.set(el, 'aria-description', null);
  }

  private _moveStop(to: HTMLElement): void {
    if (to === this._stop) return;
    if (this._stop) this._unmark(this._stop);
    this._stop = to;
    this._mark(to);
  }

  /** The side and number a comment on this line or cell is for, or null when it has none (a spacer, no number). */
  private _target(el: Element): DiffCommentDetail | null {
    const kind = el.getAttribute('kind');
    if (el.localName === LINE) {
      const old = kind === 'del';
      const line = lineNumber(el.getAttribute(old ? 'old' : 'new'));
      return line === null ? null : { side: old ? 'left' : 'right', line };
    }
    if (el.localName === CELL) {
      if (kind === 'empty') return null;
      const line = lineNumber(el.getAttribute('line'));
      return line === null ? null : { side: this._side(el), line };
    }
    return null;
  }

  private _side(cell: Element): DiffSide {
    const side = cell.getAttribute('side');
    if (side === 'left' || side === 'right') return side;
    return cell.previousElementSibling?.localName === CELL ? 'right' : 'left';
  }

  /** The line or cell of this diff that `node` is in (not one inside a thread). */
  private _lineOf(node: EventTarget | null): HTMLElement | null {
    if (!(node instanceof Element)) return null;
    const el = node.closest<HTMLElement>(`${LINE}, ${CELL}, ${THREAD}`);
    if (!el || el.localName === THREAD || el.closest('void-diff') !== this) return null;
    return el;
  }

  /**
   * The next (`dir` 1) or previous (-1) commentable line or cell after `from` in document order that `accept`
   * takes; threads are skipped whole. From the element itself, the first.
   */
  private _step(from: Element, dir: 1 | -1, accept: (el: HTMLElement) => boolean): HTMLElement | null {
    const walker = document.createTreeWalker(this, NodeFilter.SHOW_ELEMENT, {
      acceptNode: (n: Node) => {
        const name = (n as Element).localName;
        if (name === THREAD || name === 'void-diff') return NodeFilter.FILTER_REJECT;
        return name === LINE || name === CELL ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      },
    });
    walker.currentNode = from;
    for (let n = dir === 1 ? walker.nextNode() : walker.previousNode(); n; n = dir === 1 ? walker.nextNode() : walker.previousNode()) {
      const el = n as HTMLElement;
      if (this._target(el) && accept(el)) return el;
    }
    return null;
  }

  private _comment(el: HTMLElement): void {
    const detail = this._target(el);
    if (!detail) return;
    this._moveStop(el);
    el.dispatchEvent(new CustomEvent<DiffCommentDetail>('void-diff-comment', { bubbles: true, composed: true, cancelable: true, detail }));
  }

  /** A press in the gutter of a line: the part before its text (the + of a comment, the numbers, the marker). */
  private _inGutter(el: HTMLElement, e: MouseEvent): boolean {
    const r = el.getBoundingClientRect();
    const x = e.clientX - r.left;
    const { paddingLeft, textIndent } = getComputedStyle(el);
    // A wrapped line starts to the left of its later rows by its indent.
    return x >= 0 && x < parseFloat(paddingLeft) + (parseFloat(textIndent) || 0);
  }

  // ── Expand ──

  private _direction(value: string | null | undefined): DiffExpandDirection {
    return value && DIRECTIONS.includes(value) ? (value as DiffExpandDirection) : 'all';
  }

  private _expand(bar: HTMLElement, control: Element | null): void {
    const value = control?.getAttribute('value') ?? control?.getAttribute('data-direction');
    const detail: DiffExpandDetail = {
      direction: this._direction(value && DIRECTIONS.includes(value) ? value : bar.getAttribute('direction')),
      start: lineNumber(bar.getAttribute('start')),
      end: lineNumber(bar.getAttribute('end')),
      hunk: bar.getAttribute('hunk'),
    };
    bar.dispatchEvent(new CustomEvent<DiffExpandDetail>('void-diff-expand', { bubbles: true, composed: true, detail }));
  }

  // ── Collapsing ──

  private _toggle(reason: 'trigger' | 'keyboard'): void {
    if (!this.collapsible) return;
    if (this.open) {
      const go = this.dispatchEvent(new CustomEvent('void-close', { bubbles: false, cancelable: true, detail: { reason } }));
      if (go) this.open = false;
    } else {
      this.open = true;
      this.dispatchEvent(new CustomEvent('void-open', { bubbles: false, detail: { reason } }));
    }
  }

  /** Whether this click on the title ended a drag, or a selection made in the title by this press. */
  private _selected(title: HTMLElement, e: MouseEvent): boolean {
    const press = this._press;
    // A finger drifts within a tap, and a drag of one scrolls: only the selection counts.
    if (press && !press.touch && Math.hypot(e.clientX - press.x, e.clientY - press.y) > DRAG) return true;
    const now = selectionEnds();
    if (!now || !(title.contains(now[0]) || title.contains(now[2]))) return false;
    return !press?.selection || now.some((end, i) => end !== press.selection![i]);
  }

  /**
   * A click on the title toggles, unless it selected text. The second click of a double-click selects a word and
   * undoes the first, so the diff ends as it was with no delay on a single click; further clicks (a triple-click
   * selects the whole title) do nothing. A click with no pointer (`detail` 0: a script, assistive technology)
   * always toggles.
   */
  private _clickTitle(title: HTMLElement, e: MouseEvent): void {
    if (e.detail > 2 || (e.detail === 2 && this._kept) || (e.detail === 1 && this._selected(title, e))) {
      if (e.detail === 1) this._kept = true;
      return;
    }
    e.preventDefault();
    const before = this.open;
    this._toggle('trigger');
    if (e.detail === 1) this._kept = this.open === before;
  }

  /** Find-in-page (or a link, or a text fragment) reached text inside the closed content: open. */
  private _onBeforeMatch = (e: Event): void => {
    if (!this.collapsible || this.open || !(e.target instanceof Element) || e.target.parentElement !== this) return;
    this.open = true;
    this.dispatchEvent(new CustomEvent('void-open', { bubbles: false, detail: { reason: 'find' } }));
  };

  // ── Events ──

  /** The part of this diff (of `tag`) that the event came from, unless it came from inside a thread. */
  private _from(e: Event, tag: string): HTMLElement | null {
    if (!(e.target instanceof Element)) return null;
    if (e.target.closest(THREAD)?.closest('void-diff') === this) return null;
    const part = e.target.closest<HTMLElement>(tag);
    return part && part.closest('void-diff') === this ? part : null;
  }

  /** The author's control between the event target and `part`, if any. */
  private _control(e: Event, part: Element): Element | null {
    const control = (e.target as Element).closest(CONTROL);
    return control && control !== part && part.contains(control) ? control : null;
  }

  private _onPointerdown = (e: PointerEvent): void => {
    if (this.collapsible) this._press = { x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch', selection: selectionEnds() };
  };

  private _onClick = (e: MouseEvent): void => {
    if (e.defaultPrevented || !(e.target instanceof Element)) return;
    const bar = this._from(e, EXPAND);
    if (bar) {
      const control = this._control(e, bar);
      // A bar that holds the author's buttons answers them only, not a press beside them.
      if (control || bar.getAttribute('role') === 'button') this._expand(bar, control);
      return;
    }
    const title = this._from(e, TITLE);
    if (title) {
      if (this.collapsible && !this._control(e, title)) this._clickTitle(title, e);
      return;
    }
    if (!this.commentable) return;
    const line = this._lineOf(e.target);
    if (!line || !this._target(line) || !this._inGutter(line, e)) return;
    // The end of a drag that selected text is not a press.
    const selection = getSelection();
    if (selection && !selection.isCollapsed && selection.toString() !== '') return;
    this._comment(line);
  };

  private _onKeydown = (e: KeyboardEvent): void => {
    if (!(e.target instanceof Element)) return;
    const action = actionFor(this, e);
    if (!action) return;
    const target = e.target;

    if (action === 'activate') {
      if (target.localName === EXPAND && target.getAttribute('role') === 'button' && this._from(e, EXPAND) === target) {
        e.preventDefault();
        this._expand(target as HTMLElement, null);
        return;
      }
      if (target.localName === TITLE && this.collapsible && this._from(e, TITLE) === target) {
        e.preventDefault();
        this._toggle('keyboard');
        return;
      }
    }

    // The comment stop: only while it has focus.
    if (!this.commentable || target !== this._stop) return;
    const line = target as HTMLElement;
    if (action === 'activate') {
      e.preventDefault();
      this._comment(line);
      return;
    }
    let to: HTMLElement | null = null;
    if (action === 'next' || action === 'previous') {
      // In a split diff, down and up keep to the side the focus is on.
      const side = line.localName === CELL ? this._side(line) : null;
      to = this._step(line, action === 'next' ? 1 : -1, el => side === null || el.localName !== CELL || this._side(el) === side);
      // Nothing further: the key is the scroller's.
      if (!to) return;
    } else if ((action === 'previousColumn' || action === 'nextColumn') && line.localName === CELL) {
      const want: DiffSide = action === 'previousColumn' ? 'left' : 'right';
      if (this._side(line) === want) return;
      const row = line.parentElement;
      to = row ? (Array.from(row.children).find(c => c.localName === CELL && this._side(c) === want) as HTMLElement | undefined) ?? null : null;
      if (!to || !this._target(to)) return;
    } else {
      return;
    }
    e.preventDefault();
    this._moveStop(to);
    to.focus();
  };
}

if (!customElements.get('void-diff')) {
  customElements.define('void-diff', VoidDiff);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-diff': VoidDiff;
  }
}
