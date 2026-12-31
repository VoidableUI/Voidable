import { property } from 'lit/decorators.js';
import { VoidModal } from '../modal.js';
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
 * When the content is taller than fits, the body scrolls between the title and the actions, which stay in view, and the
 * drawer has the attribute `data-overflowing`: the theme draws a line under the title and above the actions from it.
 *
 * @attr {string} aria-label - Accessible name when there is no `<void-drawer-title>` (prefer the title).
 * @csspart surface - The native `<dialog>` that holds the parts (style its `::backdrop` through it).
 * @csspart close - The close button.
 * @fires {CustomEvent<{ reason: 'api' }>} void-open - The drawer opened.
 * @fires {CustomEvent<{ reason: 'escape' | 'outside' | 'close-button' | 'swipe' | 'form' | 'parent' | 'api' }>} void-close -
 * The drawer is closing. Cancelable when the user caused it (`escape`, `outside`, `close-button`, `swipe`).
 */
export class VoidDrawer extends VoidModal {
  /** Edge the drawer slides in from: `right` (default), `left`, `top` or `bottom` (the screen edges), or `start` or `end` (the side the text starts or ends on, so they swap in right-to-left). */
  @property({ type: String, reflect: true }) side: 'left' | 'right' | 'start' | 'end' | 'top' | 'bottom' = 'right';
  /** Width of a side drawer, or height of a top or bottom one: `sm`, `md` (default) or `lg`. */
  @property({ type: String, reflect: true }) size: 'sm' | 'md' | 'lg' = 'md';

  private _detachSwipe: (() => void) | null = null;

  override connectedCallback(): void {
    super.connectedCallback();
    const surface = this.shadowRoot?.querySelector('dialog');
    if (surface && !this._detachSwipe) {
      this._detachSwipe = attachSwipeDismiss(surface, {
        side: () => this.side,
        enabled: () => this.open && !this.hideClose,
        // The theme moves the surface (data-void-swiping and the custom properties below): no visual CSS here.
        translate: false,
        onProgress: (progress, offset) => this._swipeProgress(progress, offset),
        onDismiss: () => {
          // A cancelled void-close leaves it open; the progress reset already snapped it back.
          this._overlay.requestClose('swipe');
        },
      });
    }
  }

  override disconnectedCallback(): void {
    this._detachSwipe?.();
    this._detachSwipe = null;
    super.disconnectedCallback();
  }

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
