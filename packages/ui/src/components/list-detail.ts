import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { closeControlPressed } from '../dismiss.js';
import { PartsController } from '../parts.js';

/** What can take the focus inside an element that cannot itself (a `<void-button>` host, a wrapper). */
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/** The item of a list the user is on, as a link, a tab, a tree item or a table row says it. */
const CURRENT = '[aria-current]:not([aria-current="false"]), [aria-selected="true"]';

/**
 * A list beside the detail of the item chosen in it: messages, orders, settings. On a narrow screen it is one column
 * that shows the list or, with `open`, the detail with a Back button.
 *
 * Written as parts, both direct children: a `<void-list-detail-list>` and a `<void-list-detail-content>`, which holds
 * a `<void-list-detail-back>` around the one control that goes back to the list (a `<void-button>` or a link). The
 * parts are never moved. The Back part is drawn only while the layout is one column.
 *
 * The application owns the choice: when the user picks an item, render its detail and set `open`; the element fires no
 * event for that. Pressing Back fires `void-close` and removes `open`. While both columns fit, `open` changes nothing on screen,
 * so the application sets it at every width and never measures the window. The one-column layout starts at the theme's
 * narrow breakpoint (48rem, movable with `data-void-narrow` on `<html>` or the shadow host).
 *
 * When one column replaces the other, focus that was in the hidden one moves along: to the `[autofocus]` element of the
 * detail or else its Back control, and on the way back to the item the user came from, with the list scrolled to where
 * it was. No key is bound, and the browser's history is left to the application.
 *
 * @fires {CustomEvent<{ reason: 'close-button' }>} void-close - The Back control was pressed. Cancelable: `preventDefault()`
 *   keeps the detail open (and a Back link does not navigate). Does not bubble.
 */
export class VoidListDetail extends VoidElement {
  /**
   * Whether an item is open. On a narrow screen the detail is then shown in place of the list; on a wide one both are
   * always shown. Set it when the user picks an item; Back removes it.
   */
  @property({ type: Boolean, reflect: true }) open = false;

  protected readonly _parts = new PartsController(this, {
    tags: ['void-list-detail-list', 'void-list-detail-content', 'void-list-detail-back'],
    onChange: () => undefined,
  });

  /** The first update shows what the page came with: nothing moves. */
  private _settled = false;
  /** The control in the list the user last used: where focus returns. */
  private _opener: HTMLElement | null = null;
  /** The user has used this element, so focus on nothing is focus it lost (Safari does not focus a clicked button). */
  private _used = false;
  /** The last use was a pointer press: focus moved by it shows no ring. */
  private _pressed = false;
  /** Where the list and what it scrolls in stood when the user last clicked in it. */
  private _seen: Map<Element, number> | null = null;
  /** The same, from when the detail replaced the list. */
  private _left: Map<Element, number> | null = null;

  connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('click', this._onUse, true);
    this.addEventListener('keydown', this._onUse, true);
    this.addEventListener('pointerdown', this._onUse, true);
    this.addEventListener('click', this._onClick);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('click', this._onUse, true);
    this.removeEventListener('keydown', this._onUse, true);
    this.removeEventListener('pointerdown', this._onUse, true);
    this.removeEventListener('click', this._onClick);
  }

  protected override willUpdate(changed: Map<string, unknown>): void {
    super.willUpdate(changed);
    // Set as a property, `open` is not on the element yet and the list is still laid out: the exact position.
    if (this._settled && changed.has('open') && this.open && !this.hasAttribute('open')) this._seen = this._positions();
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    if (!this._settled) this._settled = true;
    else if (changed.has('open')) this._swap();
  }

  private _onUse = (e: Event): void => {
    const target = e.target as HTMLElement;
    this._used = true;
    // Not read off the click: Firefox counts one press on a link activated with Enter.
    if (e.type !== 'click') this._pressed = e.type === 'pointerdown';
    if (!this._parts.one('void-list-detail-list')?.contains(target)) return;
    this._opener = target.closest<HTMLElement>(`${FOCUSABLE}, [tabindex]`) ?? target;
    if (e.type === 'click') this._seen = this._positions();
  };

  private _onClick = (e: MouseEvent): void => {
    if (e.defaultPrevented || !closeControlPressed(this._parts.one('void-list-detail-back'), e)) return;
    // A link opened in a new tab or window leaves this page as it is.
    if ((e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) && (e.target as Element).closest('a[href]')) return;
    const go = this.dispatchEvent(new CustomEvent('void-close', { bubbles: false, cancelable: true, detail: { reason: 'close-button' } }));
    if (go) this.open = false;
    else e.preventDefault();
  };

  /** The scroll position of the list and of every ancestor that is scrolled. */
  private _positions(): Map<Element, number> {
    const out = new Map<Element, number>();
    for (let el: Element | null = this._parts.one('void-list-detail-list'); el; el = el.parentElement) {
      if (el.scrollTop > 0) out.set(el, el.scrollTop);
    }
    return out;
  }

  /** `open` changed: where that hid one column, takes focus and the scroll position to the other. */
  private _swap(): void {
    const list = this._parts.one('void-list-detail-list');
    const content = this._parts.one('void-list-detail-content');
    const hidden = this.open ? list : content;
    const shown = this.open ? content : list;
    const seen = this._seen;
    const left = this._left;
    this._seen = this._left = null;
    if (!hidden || !shown) return;
    const doc = this.ownerDocument;
    // Read before the layout: a browser takes focus off an element it finds hidden.
    const active = doc.activeElement;
    // The theme decides when the layout is one column.
    if (getComputedStyle(hidden).display !== 'none') return;
    const moves = hidden.contains(active) || (this._used && (!active || active === doc.body));

    if (this.open) {
      this._left = seen;
      shown.scrollTop = 0;
      // A list scrolled a long way down would open the detail at its end.
      const scroller = [...(seen?.keys() ?? [])].find(el => el !== list);
      if (scroller) {
        const top = scroller === doc.scrollingElement ? 0 : scroller.getBoundingClientRect().top;
        if (this.getBoundingClientRect().top < top) this.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
      if (!moves) return;
      const auto = shown.querySelector<HTMLElement>('[autofocus]:not([disabled])');
      const back = this._parts.one('void-list-detail-back')?.firstElementChild as HTMLElement | null | undefined;
      if (!this._focus(auto, true) && !this._focus(back, true)) this._focusPart(shown, true);
      return;
    }

    if (left) for (const [el, top] of left) el.scrollTo({ top, behavior: 'instant' });
    if (!moves) return;
    const opener = this._opener && list!.contains(this._opener) ? this._opener : null;
    // Without a position to restore, focus scrolls the item into view.
    const still = !!left;
    if (!this._focus(opener, still) && !this._focus(list!.querySelector<HTMLElement>(CURRENT), still)) this._focusPart(shown, still);
  }

  /** Focuses `el`, or the first control inside it when it takes no focus itself. Returns whether it worked. */
  private _focus(el: HTMLElement | null | undefined, preventScroll: boolean): boolean {
    if (!el) return false;
    // `focusVisible` is not in every DOM typing yet. After a key the browser decides.
    const options = (this._pressed ? { preventScroll, focusVisible: false } : { preventScroll }) as FocusOptions;
    el.focus(options);
    if (!el.contains(this.ownerDocument.activeElement)) el.querySelector<HTMLElement>(FOCUSABLE)?.focus(options);
    return el.contains(this.ownerDocument.activeElement);
  }

  /** Focuses a part itself, so that focus does not fall to the page. */
  private _focusPart(part: HTMLElement, preventScroll: boolean): void {
    this._parts.provide(part, 'tabindex', '-1');
    this._focus(part, preventScroll);
  }
}

if (!customElements.get('void-list-detail')) {
  customElements.define('void-list-detail', VoidListDetail);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-list-detail': VoidListDetail;
  }
}
