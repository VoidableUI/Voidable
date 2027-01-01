import { html } from 'lit';
import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { msg, nameHost } from '../messages.js';
import { useProjection } from '../projection.js';

useProjection();

/**
 * Mark on the corner of a button, an icon or an avatar: a count, or a small dot that says only that something is new.
 * If the kind of news matters, write a word or use a `<void-badge>` with a text. Whether somebody is online is
 * `<void-avatar status>` or `<void-status-dot>`. Say what is new with an `aria-label` on the indicator, such as
 * `aria-label="New comments"`: without one a dot is only "notification" to a screen reader.
 */
export class VoidIndicator extends VoidElement {
  /**
   * Colour of the dot: `default`, `error`, `warning`, `caution`, `success`, `info`, `notice` or `highlight`.
   * It is decoration: nothing else tells the colours apart, and in forced colours they all look the same.
   */
  @property({ type: String, reflect: true }) color: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight' = 'default';
  /**
   * Which corner of the wrapped content the dot sits on: `top-right` (default), `top-left`,
   * `bottom-right` or `bottom-left`.
   */
  @property({ type: String, reflect: true }) placement: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left' = 'top-right';
  /**
   * Number shown in the dot, such as unread notifications. Without it the dot says only that
   * something is new. The accessible name becomes `N notifications`; an `aria-label` of your own replaces
   * all of it, so write the number in it too.
   */
  @property({ type: Number, reflect: true }) count: number | null = null;
  /**
   * Draw an expanding ring around the dot to draw attention. It is not drawn when the user prefers
   * reduced motion.
   */
  @property({ type: Boolean, reflect: true }) ping = false;
  /** Size step: `sm`, `md` (default) or `lg`. */
  @property({ type: String, reflect: true }) size: 'sm' | 'md' | 'lg' = 'md';

  connectedCallback(): void {
    super.connectedCallback();
    this.setHostAttribute('role', 'status');
  }

  updated(): void {
    nameHost(this, this.count != null ? msg(this, 'indicator.count', { count: this.count }) : msg(this, 'indicator.label'), (n, v) => this.setHostAttribute(n, v));
  }

  // The dot is rendered after the consumer content it decorates.
  render() {
    return html`<span class="void-indicator-dot">${this.count != null ? String(this.count) : ''}</span>`;
  }
}

if (!customElements.get('void-indicator')) {
  customElements.define('void-indicator', VoidIndicator);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-indicator': VoidIndicator;
  }
}
