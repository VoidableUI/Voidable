import { property } from 'lit/decorators.js';
import { VoidModal } from '../modal.js';
import { HeightGlide, KeyboardRoom } from '../sheet-room.js';
import { attachSwipeDismiss } from '../swipe-dismiss.js';

/**
 * Slide-out overlay panel for filters, detail views, and navigation menus; opens from any screen edge.
 *
 * A modal like `<void-dialog>`, with the same parts: `<void-drawer-title>` (required: it names the drawer), then
 * optionally `<void-drawer-description>`, `<void-drawer-body>` and `<void-drawer-actions>`. The parts are the final
 * DOM; the native `<dialog>` opened with `showModal()` (top layer, inert page, counted scroll lock) is internal to
 * the drawer. Focus moves in on open and returns on close.
 *
 * On a touch screen the drawer can be swiped back toward its edge: released past about a third of its size, or
 * flicked, it closes (`void-close` with `reason: 'swipe'`, cancelable; `hide-close` turns the gesture off). Content
 * that scrolls the same way scrolls first, and a slider (or anything marked `data-void-no-swipe`) keeps its own drag.
 *
 * With `side="bottom"` the drawer stays above the on-screen keyboard of a phone: it ends where the keyboard begins and
 * its body gets shorter. `handle` makes it a sheet: a small bar on top shows that it can be swiped down, it is as tall
 * as its content up to almost the whole window, and `hide-close` then only puts the close button out of sight.
 *
 * When the content is taller than fits, the body scrolls between the title and the actions, which stay in view, and the
 * drawer has the attribute `data-overflowing`: the theme draws a line under the title and above the actions from it.
 *
 * @attr {string} aria-label - Accessible name when there is no `<void-drawer-title>` (prefer the title).
 * @csspart surface - The native `<dialog>` that holds the parts (style its `::backdrop` through it).
 * @csspart close - The close button.
 * @csspart handle - The small bar on top of a bottom drawer with `handle`. Decoration, hidden from assistive technology.
 * @fires {CustomEvent<{ reason: 'api' }>} void-open - The drawer opened.
 * @fires {CustomEvent<{ reason: 'escape' | 'outside' | 'close-button' | 'swipe' | 'form' | 'parent' | 'api' }>} void-close -
 * The drawer is closing. Cancelable when the user caused it (`escape`, `outside`, `close-button`, `swipe`).
 */
export class VoidDrawer extends VoidModal {
  /** Edge the drawer slides in from: `right` (default), `left`, `top` or `bottom` (the screen edges), or `start` or `end` (the side the text starts or ends on, so they swap in right-to-left). */
  @property({ type: String, reflect: true }) side: 'left' | 'right' | 'start' | 'end' | 'top' | 'bottom' = 'right';
  /** Width of a side drawer, or height of a top or bottom one: `sm`, `md` (default) or `lg`. */
  @property({ type: String, reflect: true }) size: 'sm' | 'md' | 'lg' = 'md';

  /**
   * Only with `side="bottom"`: shows a small bar on top, the sign that the drawer can be swiped down, and makes the
   * drawer as tall as its content, up to almost the whole window (`size` then does nothing). With `hide-close` the
   * close button is out of sight until the keyboard reaches it, and the swipe, Escape and a press outside still close.
   */
  @property({ type: Boolean, reflect: true }) handle = false;

  private _keyboard: KeyboardRoom | null = null;
  private _glide: HeightGlide | null = null;
  private _detachSwipe: (() => void) | null = null;

  /** A bottom drawer with a handle. */
  private get _sheet(): boolean {
    return this.handle && this.side === 'bottom';
  }

  // Whoever sees the handle can swipe the drawer away, so everyone else can close it too.
  protected override get _forced(): boolean {
    return super._forced && !this._sheet;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const surface = this.shadowRoot?.querySelector('dialog');
    if (surface && !this._detachSwipe) {
      this._detachSwipe = attachSwipeDismiss(surface, {
        side: () => this.side,
        enabled: () => this.open && !this._forced,
        // The theme moves the surface (data-void-swiping and the custom properties below): no visual CSS here.
        translate: false,
        onProgress: (progress, offset) => this._swipeProgress(progress, offset),
        onDismiss: () => {
          // A cancelled void-close leaves it open; the progress reset already snapped it back.
          this._overlay.requestClose('swipe');
        },
      });
    }
    // Moved while open: the overlay controller has shown it again, and no update follows. The first time, one does.
    if (this.hasUpdated) this._watchHeight();
  }

  override disconnectedCallback(): void {
    this._detachSwipe?.();
    this._detachSwipe = null;
    this._keyboard?.stop();
    this._glide?.stop();
    super.disconnectedCallback();
  }

  protected override willUpdate(changed: Map<string, unknown>): void {
    super.willUpdate(changed);
    const surface = this._surface();
    const handle = surface.querySelector('[part="handle"]');
    if (!this._sheet) handle?.remove();
    else if (!handle) {
      const bar = this.ownerDocument.createElement('div');
      bar.setAttribute('part', 'handle');
      bar.setAttribute('aria-hidden', 'true');
      surface.prepend(bar);
    }
  }

  // After the overlay controller has shown the surface (hostUpdated), so there is a box to measure.
  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    // What the last time left behind is not there any more.
    if (changed.has('open') && this.open) this._keyboard?.reset();
    this._watchHeight();
  }

  /** Starts or stops what follows the keyboard and the content, for the drawer as it is now. */
  private _watchHeight(): void {
    if (!this.open || !this.isConnected) {
      this._keyboard?.stop();
      this._glide?.stop();
      return;
    }
    const surface = this._surface();
    if (this.side === 'bottom') (this._keyboard ??= new KeyboardRoom(surface, this._onKeyboard)).start();
    else this._keyboard?.reset();
    if (this._sheet) (this._glide ??= new HeightGlide(surface)).start();
    else this._glide?.stop();
  }

  private _onKeyboard = (): void => {
    this._glide?.settle();
    // The body got shorter around the field that is typed into. Only the body scrolls: the browser moves the page itself.
    const body = this._parts.one('void-drawer-body');
    const field = this.ownerDocument.activeElement;
    if (!body || !field || field === body || !body.contains(field)) return;
    const box = body.getBoundingClientRect();
    const { top, bottom } = field.getBoundingClientRect();
    if (bottom > box.bottom) body.scrollTop += Math.min(bottom - box.bottom, top - box.top);
    else if (top < box.top) body.scrollTop -= box.top - top;
  };

  private _swipeProgress(progress: number | null, offset: number): void {
    const style = this.style;
    if (progress === null) {
      this.removeAttribute('data-void-swiping');
      style.removeProperty('--_void-drawer-swipe-x');
      style.removeProperty('--_void-drawer-swipe-y');
      style.removeProperty('--_void-drawer-swipe-progress');
      return;
    }
    const horizontal = this.side !== 'top' && this.side !== 'bottom';
    style.setProperty('--_void-drawer-swipe-x', horizontal ? `${offset}px` : '0px');
    style.setProperty('--_void-drawer-swipe-y', horizontal ? '0px' : `${offset}px`);
    style.setProperty('--_void-drawer-swipe-progress', String(progress));
    if (!this.hasAttribute('data-void-swiping')) this.setAttribute('data-void-swiping', '');
  }
}

if (!customElements.get('void-drawer')) {
  customElements.define('void-drawer', VoidDrawer);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-drawer': VoidDrawer;
  }
}
