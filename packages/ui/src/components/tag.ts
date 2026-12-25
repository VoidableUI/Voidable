import { html, nothing, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { ProjectionController } from '../projection.js';
import { msg } from '../messages.js';
import { spokenText } from '../native-label.js';

/**
 * Removable label chip for selected filters, applied tags, and multi-value inputs.
 *
 * Inside a `<void-list>` or an element with `role="list"` a tag is a list item (`role="listitem"`);
 * anywhere else it has no role.
 *
 * The remove button is named after the tag's text ("Remove Design"), and follows it when it changes.
 *
 * @fires {CustomEvent} void-remove - The remove button of a `removable` tag was pressed. Bubbles. Cancelable:
 *   `preventDefault()` keeps the tag in the page so the application (or a framework's list state) removes it;
 *   otherwise the tag removes itself afterwards.
 */
export class VoidTag extends VoidElement {
  /** Status colour: `default`, `error`, `warning`, `caution`, `success`, `info`, `notice` or `highlight`. */
  @property({ type: String, reflect: true }) color: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight' = 'default';
  /** Show a remove button. Clicking it fires `void-remove` and then removes the tag from the page, unless that event is cancelled. */
  @property({ type: Boolean, reflect: true }) removable = false;
  /** Size step: `sm`, `md` (default) or `lg`. */
  @property({ type: String, reflect: true }) size: 'sm' | 'md' | 'lg' = 'md';

  // Consumer content stays on the host, before the rendered remove button.
  protected readonly _projection = new ProjectionController(this, {
    regions: [{ name: 'label', target: 'before' }],
  });

  /** Watches the tag's text, which names the remove button. Only while the tag is `removable`. */
  private _textWatch: MutationObserver | null = null;
  /** The text the remove button was last named after. */
  private _named = '';

  /**
   * A list item only inside a list: a `<void-list>` or an element with `role="list"` (a row of tags marked
   * up as a list). Anywhere else a tag is a plain chip with no role, as `listitem` outside a list is invalid.
   */
  connectedCallback(): void {
    super.connectedCallback();
    const parent = this.parentElement;
    const inList = !!parent && (parent.localName === 'void-list' || parent.getAttribute('role') === 'list');
    this.setHostAttribute('role', inList ? 'listitem' : null);
    if (this.hasUpdated) this._watchText();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._textWatch?.disconnect();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('removable')) this._watchText();
  }

  private _watchText(): void {
    this._textWatch?.disconnect();
    if (!this.removable || !this.isConnected) return;
    this._textWatch ??= new MutationObserver(() => this._renameIfChanged());
    this._textWatch.observe(this, {
      subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ['aria-label', 'aria-hidden', 'alt'],
    });
    // What changed before the watch began: while the tag was out of the page, or between render and now.
    this._renameIfChanged();
  }

  private _renameIfChanged(): void {
    if (this._text() !== this._named) this.requestUpdate();
  }

  /** The tag's own text, without the remove button. */
  private _text(): string {
    return spokenText(this, this.querySelector(':scope > .void-tag-close')).replace(/\s+/g, ' ').trim();
  }

  render() {
    if (!this.removable) return nothing;
    const name = (this._named = this._text());
    const label = name ? msg(this, 'removeItem', { name }) : msg(this, 'remove');
    return html`<button type="button" class="void-tag-close" aria-label=${label} @click="${this._remove}">×</button>`;
  }

  private _remove(): void {
    const go = this.dispatchEvent(new CustomEvent('void-remove', { bubbles: true, composed: true, cancelable: true }));
    if (!go) return;
    this.remove();
  }
}

if (!customElements.get('void-tag')) {
  customElements.define('void-tag', VoidTag);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-tag': VoidTag;
  }
}
