import { html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { ProjectionController } from '../projection.js';
import { msg } from '../messages.js';

/**
 * Removable label chip for selected filters, applied tags, and multi-value inputs.
 *
 * Inside a `<void-list>` or an element with `role="list"` a tag is a list item (`role="listitem"`);
 * anywhere else it has no role.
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
  /**
   * A list item only inside a list: a `<void-list>` or an element with `role="list"` (a row of tags marked
   * up as a list). Anywhere else a tag is a plain chip with no role, as `listitem` outside a list is invalid.
   */
  connectedCallback(): void {
    super.connectedCallback();
    const parent = this.parentElement;
    const inList = !!parent && (parent.localName === 'void-list' || parent.getAttribute('role') === 'list');
    this.setHostAttribute('role', inList ? 'listitem' : null);
  }

  render() {
    if (!this.removable) return nothing;
    return html`<button type="button" class="void-tag-close" aria-label=${msg(this, 'remove')} @click="${this._remove}">×</button>`;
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
