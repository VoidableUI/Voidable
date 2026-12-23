/**
 * Whether a box that scrolls (sideways, or with `axis` `y` downwards) has anything to scroll to, kept current without measuring on a timer
 * or on connect (shared by the code block, the diff and the
 * caption of an image's lightbox).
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
 */
export class OverflowWatcher {
  /** The scroller's content is larger than the scroller. */
  overflowing = false;
  private _observer: ResizeObserver | null = null;
  private _scroller: HTMLElement | null = null;
  private _content: Element | null = null;
  /** The sizes at the last report, and the frame in which observing resumes (axis `y`). */
  private _sizes = '';
  private _frame = 0;

  constructor(private readonly _onChange: () => void, private readonly _axis: 'x' | 'y' = 'x') {}

  /** Watches `scroller` and, inside it, `content` (either may be null: nothing overflows then). */
  watch(scroller: HTMLElement | null, content: Element | null): void {
    if (scroller === this._scroller && content === this._content) return;
    // Another scroller has not been measured yet (the observer reports it next); the caller is wiring now.
    if (scroller !== this._scroller) this.overflowing = false;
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
  }

  /** Measures now (the observer calls this; it is public for an environment without one). */
  measure(): void {
    const el = this._scroller;
    const over = el && el.isConnected && (this._axis === 'x' ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight) > 1;
    this._set(!!over);
  }

  stop(): void {
    this._release();
    this._scroller = null;
    this._content = null;
  }

  private _observe(): void {
    const { _scroller: scroller, _content: content } = this;
    if (scroller) this._observer!.observe(scroller);
    if (content && content !== scroller) this._observer!.observe(content);
  }

  private _release(): void {
    this._observer?.disconnect();
    cancelAnimationFrame(this._frame);
  }

  private _report(): void {
    if (this._axis === 'y') {
      const sizes = [this._scroller, this._content].map((el) => el && `${el.clientWidth} ${el.clientHeight}`).join();
      if (sizes !== this._sizes) {
        this._sizes = sizes;
        this._release();
        this._frame = requestAnimationFrame(() => this._observe());
      }
    }
    this.measure();
  }

  private _set(value: boolean): void {
    if (value === this.overflowing) return;
    this.overflowing = value;
    this._onChange();
  }
}
