/**
 * Whether the sideways scrollbar of a box that overflows sideways lies over its content: the box is no taller
 * than what it shows, so the bar took no room (an overlay scrollbar, as on macOS or a touch screen). A box whose
 * bar is hidden (`scrollbar-width: none`) has none. Room the theme leaves for the bar is padding, which is in both
 * heights, so the answer does not depend on it.
 */
export function scrollbarCovers(el: HTMLElement): boolean {
  const { borderTopWidth, borderBottomWidth, scrollbarWidth } = getComputedStyle(el);
  const bar = el.offsetHeight - el.clientHeight - (parseFloat(borderTopWidth) || 0) - (parseFloat(borderBottomWidth) || 0);
  // Heights are rounded and a border may be a fraction of a pixel; the thinnest classic bar is wider than this.
  return bar < 2 && scrollbarWidth !== 'none';
}

/**
 * Whether a box that scrolls (sideways, or with `axis` `y` downwards) has anything to scroll to, kept current without measuring on a timer
 * or on connect (shared by the code block, the diff and the
 * caption of an image's lightbox), and whether the sideways scrollbar lies over the last line of the content.
 *
 * A box that scrolls must be reachable from the keyboard while its content is larger than it, so the arrow
 * keys can scroll it (WCAG 2.1.1), and must stay out of the tab order while it is not: a page of short
 * snippets is not a page of tab stops. Chromium and Firefox make such a box focusable themselves; Safari does
 * not, so the components write `tabindex="0"` from this.
 *
 * One `ResizeObserver` watches the scroller (its own width changes with the page) and one element inside it
 * whose size follows the content. The observer reports after layout, so reading `scrollWidth` or `scrollHeight` there forces
 * nothing, and the first report arrives before the first paint: there is no measuring in `connectedCallback`,
 * which on a page of many code blocks would be one forced layout each.
 *
 * With axis `y` the scroller is as tall as its content until it reaches its limit, so something inside it that sizes
 * itself from an observer of its own (an autosizing textarea) resizes the scroller again in the pass that has
 * just reported it, and the browser logs "ResizeObserver loop completed with undelivered notifications". The
 * watcher therefore lets go after each new size and looks again in the next frame, until the size holds.
 *
 * `covered` makes the theme leave room for the bar, which resizes the scroller, so it is reported in the next
 * frame for the same reason: an observer around the scroller has been served by then.
 */
export class OverflowWatcher {
  /** The scroller's content is larger than the scroller. */
  overflowing = false;
  /** Axis `x`: the scroller overflows and its scrollbar lies over the last line (`scrollbarCovers`). */
  covered = false;
  private _observer: ResizeObserver | null = null;
  private _scroller: HTMLElement | null = null;
  private _content: readonly (Element | null)[] = [];
  /** The sizes at the last report, and the frame in which observing resumes (axis `y`). */
  private _sizes = '';
  private _frame = 0;
  /** The frame in which it is measured whatever the observer does (axis `y`). */
  private _soonFrame = 0;
  /** The frame in which `covered` is reported. */
  private _coverFrame = 0;

  constructor(private readonly _onChange: () => void, private readonly _axis: 'x' | 'y' = 'x') {}

  /** Watches `scroller` and, inside it, `content` (either may be null: nothing overflows then). */
  watch(scroller: HTMLElement | null, ...content: (Element | null)[]): void {
    if (scroller === this._scroller && content.length === this._content.length && content.every((el, i) => el === this._content[i])) return;
    // Another scroller has not been measured yet (the observer reports it next); the caller is wiring now.
    if (scroller !== this._scroller) this.overflowing = this.covered = false;
    this._scroller = scroller;
    this._content = content;
    this._release();
    this._sizes = '';
    if (!scroller) {
      this._set(false);
      return;
    }
    if (typeof ResizeObserver === 'undefined') return;
    this._observer ??= new ResizeObserver(() => this._report());
    this._observe();
    this._soon();
  }

  /** WebKit on a busy machine can leave out the first report of a new observation, for good when nothing moves later. */
  private _soon(): void {
    if (this._axis !== 'y') return;
    cancelAnimationFrame(this._soonFrame);
    this._soonFrame = requestAnimationFrame(() => this.measure());
  }

  /** Measures again after the next layout (a new observation is always reported), without forcing one. */
  refresh(): void {
    const el = this._scroller;
    // Waiting for the next frame, everything is observed again anyway.
    if (!el || !this._observer || this._frame) return;
    this._observer.unobserve(el);
    this._observer.observe(el);
    this._soon();
  }

  /** Measures now (the observer calls this; it is public for an environment without one). */
  measure(): void {
    const el = this._scroller;
    const over = el && el.isConnected && (this._axis === 'x' ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight) > 1;
    this._set(!!over);
    if (this._axis === 'x') this._cover(!!over && scrollbarCovers(el!));
  }

  stop(): void {
    this._release();
    this._scroller = null;
    this._content = [];
  }

  private _observe(): void {
    const { _scroller: scroller, _content: content } = this;
    if (scroller) this._observer!.observe(scroller);
    for (const el of content) if (el && el !== scroller) this._observer!.observe(el);
  }

  private _release(): void {
    this._observer?.disconnect();
    cancelAnimationFrame(this._frame);
    this._frame = 0;
    cancelAnimationFrame(this._soonFrame);
    cancelAnimationFrame(this._coverFrame);
  }

  private _report(): void {
    if (this._axis === 'y') {
      const sizes = [this._scroller, ...this._content].map((el) => el && `${el.clientWidth} ${el.clientHeight}`).join();
      if (sizes !== this._sizes) {
        this._sizes = sizes;
        this._release();
        this._frame = requestAnimationFrame(() => {
          this._frame = 0;
          this._observe();
        });
      }
    }
    this.measure();
  }

  private _cover(value: boolean): void {
    cancelAnimationFrame(this._coverFrame);
    if (value === this.covered) return;
    this._coverFrame = requestAnimationFrame(() => {
      this.covered = value;
      this._onChange();
    });
  }

  private _set(value: boolean): void {
    if (value === this.overflowing) return;
    this.overflowing = value;
    this._onChange();
  }
}

/**
 * Whether the body of a dialog, drawer or scrollable card has more than fits, whatever changes it: the window, the text
 * size, an image that loads, a section that opens, content added or removed.
 *
 * A body of a fixed height (a side drawer, a card in a column) does not change size with its content, so everything
 * directly in it is watched too, and what is beside it (the title, the actions), whose size follows the text size. Text
 * written straight into the body has no size to observe: a MutationObserver reports it, and children that come and go.
 */
export class BodyOverflow {
  private readonly _watcher: OverflowWatcher;
  private _mutations: MutationObserver | null = null;
  private _body: HTMLElement | null = null;
  private _beside: readonly (Element | null)[] = [];

  constructor(onChange: () => void) {
    this._watcher = new OverflowWatcher(onChange, 'y');
  }

  get overflowing(): boolean {
    return this._watcher.overflowing;
  }

  /** Watches `body` (null: nothing) and the parts `beside` it. Cheap to call again with the same ones. */
  watch(body: HTMLElement | null, ...beside: (Element | null)[]): void {
    this._beside = beside;
    if (body !== this._body) {
      this._mutations?.disconnect();
      this._body = body;
      if (body) {
        this._mutations ??= new MutationObserver((records) => {
          if (records.some((r) => r.type === 'childList')) this._observe();
          this._watcher.refresh();
        });
        this._mutations.observe(body, { childList: true, characterData: true, subtree: true });
      }
    }
    this._observe();
  }

  private _observe(): void {
    this._watcher.watch(this._body, ...(this._body ? [...boxes(this._body), ...this._beside] : []));
  }
}

/** The children of `el` that have a box; an element drawn as its content (`display: contents`) gives its own children. */
function boxes(el: Element): Element[] {
  return Array.from(el.children).flatMap((child) => (getComputedStyle(child).display === 'contents' ? boxes(child) : [child]));
}
