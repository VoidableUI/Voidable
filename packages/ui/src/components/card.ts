import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { BodyOverflow } from '../overflow.js';
import { PartsController } from '../parts.js';
import { tabbables } from '../tabbable.js';

/**
 * Content grouping container for dashboard widgets, product listings, and media previews.
 *
 * Its regions are parts, in this order: an optional `<void-card-header>` (holding a `<void-card-title>` and an
 * optional `<void-card-description>`), the `<void-card-body>`, and an optional `<void-card-footer>`. The parts are
 * CSS-only and never moved, so the markup looks the same before and after the script loads and survives any morph
 * or re-render.
 *
 * A card is static, or it is one link, or it is one button. To make the
 * whole card a destination, write one real `<a href>` or `<button>` inside `<void-card-title>`: the theme stretches
 * it over the card, so a click anywhere on the card follows the link or presses the button, Tab stops once on the
 * card, and the control's text is the card's accessible name. Do not wrap the card in `<a>` or `<button>` (block
 * content inside one is invalid HTML and announces badly). The card points the control's `aria-describedby` at the
 * `<void-card-description>`, so the description is announced after the name. Text inside a linked card cannot be
 * selected. Other controls, such as a menu, go in the header beside the title or in the footer: the theme lays them
 * above the link, so each takes its own clicks and keys. In the title, the description or the body the link covers them.
 *
 * One of a row of cards can be picked, and its control says which: `aria-current` on the link when each choice has an
 * address, `aria-pressed="true"` on the button when not. The theme draws that card as selected.
 *
 * With `scrollable` the body scrolls between the header and the footer, which stay in view. While it has more than
 * fits, the card has the attribute `data-overflowing` (the theme draws a line under the header and above the footer
 * from it), and a body with nothing to focus in it is a tab stop, so the arrow keys can scroll it.
 */
export class VoidCard extends VoidElement {
  /** Surface style: `default`, `elevated` (lifted, with a shadow) or `bordered` (a visible border). */
  @property({ type: String, reflect: true }) variant: 'default' | 'elevated' | 'bordered' = 'default';
  /**
   * Space around the card's parts: `none`, `sm`, `md` (default) or `lg`. Use `none` for edge-to-edge
   * content such as a table or an image.
   */
  @property({ type: String, reflect: true }) padding: 'none' | 'sm' | 'md' | 'lg' = 'md';

  /**
   * Let the card shrink inside a height-constrained flex or grid parent (or under a `max-height`) and scroll its body
   * between the header and the footer. Without it the card keeps its content height and never scrolls. A scrollable
   * card without a `<void-card-body>` scrolls as a whole.
   */
  @property({ type: Boolean, reflect: true }) scrollable = false;

  /** Whether the body of a scrollable card has anything to scroll to. */
  private readonly _overflow = new BodyOverflow(() => this._parts.sync());

  protected readonly _parts = new PartsController(this, {
    tags: ['void-card-header', 'void-card-title', 'void-card-description', 'void-card-body', 'void-card-footer'],
    onChange: () => this._wire(),
  });

  /** Re-wires when the author turns `aria-disabled` on or off (it is not a declared attribute). */
  private _watch: MutationObserver | null = null;

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('click', this._onClick, true);
    this._watch ??= new MutationObserver(() => this._parts.requestSync());
    this._watch.observe(this, { attributes: true, attributeFilter: ['aria-disabled'] });
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('click', this._onClick, true);
    this._watch?.disconnect();
    this._overflow.watch(null);
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    if (changed.has('scrollable') && (this.scrollable || changed.get('scrollable'))) this._parts.sync();
  }

  /** An unavailable card (`aria-disabled="true"`) does nothing when its link or button is activated. */
  private _onClick = (e: Event): void => {
    if (this.getAttribute('aria-disabled') !== 'true') return;
    const control = this._control();
    if (control && e.target instanceof Node && control.contains(e.target)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  };

  private _control(): Element | null {
    return this._parts.one('void-card-title')?.querySelector('a[href], button') ?? null;
  }

  /**
   * A linked card: its title holds the one link or button, which the description describes. An unavailable
   * card (`aria-disabled="true"`) gives its control `aria-disabled` too; the control stays focusable, so the
   * reason in the description is reachable.
   */
  private _wire(): void {
    const control = this._control();
    const description = this._parts.one('void-card-description');
    const disabled = this.getAttribute('aria-disabled') === 'true';
    // A static card that is available needs no id on its description.
    const describedby = description && (control || disabled) ? this._parts.id(description, 'void-card-description') : null;
    if (control) {
      if (disabled) {
        this._parts.provide(control, 'aria-disabled', 'true');
        // What is disabled holds for everything in it, but the controls beside the title and in the footer still work.
        for (const el of this.querySelectorAll('void-card-header > :not(void-avatar, void-card-title, void-card-description), void-card-footer')) {
          if (el.closest('void-card') === this) this._parts.provide(el, 'aria-disabled', 'false');
        }
      }
      if (describedby) this._parts.token(control, 'aria-describedby', describedby);
    } else if (disabled && describedby) {
      // A static card: the reason is reachable from the card itself.
      this._parts.token(this, 'aria-describedby', describedby);
    }
    if (!this.scrollable || !this.isConnected) return this._overflow.watch(null);
    const body = this._parts.one('void-card-body');
    this._overflow.watch(body, this._parts.one('void-card-header'), this._parts.one('void-card-footer'));
    const overflowing = !!body && this._overflow.overflowing;
    this._parts.set(this, 'data-overflowing', overflowing);
    // As the body of a dialog: Safari does not make a scroller focusable by itself.
    if (overflowing && !tabbables(body!).length) this._parts.provide(body!, 'tabindex', '0');
  }
}

if (!customElements.get('void-card')) {
  customElements.define('void-card', VoidCard);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-card': VoidCard;
  }
}
