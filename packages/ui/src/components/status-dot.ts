import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { msg, nameHost } from '../messages.js';

/** Presence indicator for user lists and chat rosters showing online/away/offline state at a glance. */
export class VoidStatusDot extends VoidElement {
  /**
   * Presence state: `online`, `away` or `offline` (default). Sets the colour and the accessible name
   * (`Online`, `Away`, `Offline`), unless `status-label` gives another word.
   */
  @property({ type: String, reflect: true }) status: 'online' | 'away' | 'offline' = 'offline';
  /**
   * The word a screen reader says for the state, in place of `Online`, `Away` or `Offline`: "Working" or "Idle" for
   * a program. Written in the language of the page. The colour and the shape still come from `status`, so write both.
   */
  @property({ type: String, reflect: true, attribute: 'status-label' }) statusLabel?: string;

  connectedCallback(): void {
    super.connectedCallback();
    this.setHostAttribute('role', 'status');
    this._name();
  }

  updated(): void {
    this._name();
  }

  private _name(): void {
    const text = this.statusLabel?.trim() || msg(this, this.status === 'online' ? 'statusDot.online' : this.status === 'away' ? 'statusDot.away' : 'statusDot.offline');
    nameHost(this, text, (n, v) => this.setHostAttribute(n, v));
  }
}

if (!customElements.get('void-status-dot')) {
  customElements.define('void-status-dot', VoidStatusDot);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-status-dot': VoidStatusDot;
  }
}
