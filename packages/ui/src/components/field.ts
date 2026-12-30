import { html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { PartsController } from '../parts.js';
import { ProjectionController } from '../projection.js';

const HELPER = 'void-field-helper';

/** Recorded in data-void-field-invalid when the control had no aria-invalid of its own. */
const NO_VALUE = '';

/**
 * Form field wrapper that pairs an input with its label, helper text, and validation error.
 *
 * The label names the control as it appears: the native input, select or textarea (also inside Void
 * components), else the widget a component renders inside itself (the multiselect trigger), else the first
 * child. Controls that arrive after the field (a script that runs before the page is parsed, a framework)
 * are wired when they do.
 *
 * Helper text goes in an optional `<void-field-helper>`, which can hold inline code, a link or a live
 * preview. It is shown after the control, describes it, and is hidden while there is an `error`.
 */
export class VoidField extends VoidElement {
  /**
   * Visible label. It names the control inside (`for` on a native control, `aria-labelledby` otherwise),
   * so use it instead of a `label` attribute on the control.
   */
  @property({ type: String, reflect: true }) label = '';
  /**
   * Validation message shown under the control in the error colour. While it is set the control inside
   * is marked `aria-invalid` and described by the message, and a message that appears or changes is
   * announced politely, wherever the focus is.
   */
  @property({ type: String, reflect: true }) error = '';
  /**
   * Hint shown under the control when there is no `error`. It describes the control for assistive
   * technology. Plain text only: for anything else write a `<void-field-helper>`, which wins over this.
   */
  @property({ type: String, reflect: true }) helper = '';
  /**
   * Draws an asterisk after the label. It is only the mark: put `required` on the control itself to make
   * the browser enforce it.
   */
  @property({ type: Boolean, reflect: true }) required = false;

  private _uid = Math.random().toString(36).slice(2);
  private _labelledControl: Element | null = null;
  /** The id of the helper part this field put in the control's aria-describedby (not one the author wrote there). */
  private _describedBy = '';
  /** Re-wires when the control's own rendering changes (a Void control re-rendering its native input). */
  private _controlObserver: MutationObserver | null = null;

  // The consumer's control is projected into the control container; the helper part stays a child of the
  // field, after what it renders.
  protected readonly _projection = new ProjectionController(this, {
    regions: [
      { name: 'helper', target: 'after', accepts: n => (n as Element).localName === HELPER },
      { name: 'control', target: () => this.querySelector(':scope > .void-field-control') },
    ],
    onChange: () => this.requestUpdate(),
  });

  protected readonly _parts = new PartsController(this, { tags: [HELPER], onChange: () => this._wire() });

  connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this._observeControl();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._controlObserver?.disconnect();
    this._controlObserver = null;
  }

  protected override updated(_changed: Map<string, unknown>): void {
    super.updated(_changed);
    this._parts.sync();
    this._observeControl();
    // Void controls render their inner native input asynchronously; wire again once they have.
    queueMicrotask(() => { if (this.isConnected) this._parts.sync(); });
  }

  private _observeControl(): void {
    const container = this.querySelector(':scope > .void-field-control');
    if (!container || !this.isConnected) return;
    this._controlObserver ??= new MutationObserver(() => this._parts.sync());
    this._controlObserver.disconnect();
    // Subtree child changes: a nested Void control that rebuilt its chrome after a
    // morph renders a new native input, which needs the label again.
    this._controlObserver.observe(container, { childList: true, subtree: true });
  }

  /** The element that should carry the accessible name: an inner native control (also inside Void components), else the first child. */
  private _findControl(): Element | null {
    const container = this.querySelector('.void-field-control');
    if (!container) return null;
    // Native controls first (the hidden inputs inside checkboxes and radios are not the control),
    // then the widget a Void component renders inside itself (multiselect's trigger).
    // A helper part inside an element of the author's is in the container too: what it holds is not the control.
    const helper = this._helperPart();
    const find = (selector: string) => Array.from(container.querySelectorAll(selector)).find(el => !helper?.contains(el));
    return find('input:not([aria-hidden="true"]):not([type="hidden"]), select, textarea')
      ?? find('[role="combobox"]')
      ?? container.firstElementChild;
  }

  private _helperPart(): HTMLElement | null {
    return this._parts.one(HELPER) ?? this.querySelector<HTMLElement>(`:scope > ${HELPER}`);
  }

  /** Wires the helper part and the control. Runs inside a sync of the parts, which takes back what it no longer writes. */
  private _wire(): void {
    const helper = this._helperPart();
    let id = '';
    if (helper) {
      id = this._parts.id(helper, HELPER);
      // Only filled in, so that a `hidden` of the author's stays when the error goes.
      if (this.error) this._parts.provide(helper, 'hidden', '');
    }
    // The part wins over the attribute, also one that comes or goes inside another element.
    const text = !helper && !this.error && !!this.helper;
    if (this.hasUpdated && text !== !!this.querySelector(':scope > .void-field-helper')) this.requestUpdate();
    this._wireControl(this.error ? '' : id);
  }

  private _unwireControl(): void {
    const prev = this._labelledControl;
    if (!prev) return;
    const labelId = `${this._uid}-label`;
    const ids = new Set([`${this._uid}-error`, `${this._uid}-helper`, this._describedBy]);
    this._describedBy = '';
    if (prev.getAttribute('aria-labelledby') === labelId) prev.removeAttribute('aria-labelledby');
    const rest = (prev.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(t => t && !ids.has(t));
    if (rest.length) prev.setAttribute('aria-describedby', rest.join(' '));
    else prev.removeAttribute('aria-describedby');
    this._restoreInvalid(prev);
    this._labelledControl = null;
  }

  /** `helperId`: the id of the helper part that describes the control now, if one does. */
  private _wireControl(helperId: string): void {
    const control = this._findControl();
    if (this._labelledControl && this._labelledControl !== control) this._unwireControl();
    if (!control) {
      // Nothing to label (the content is text only): drop the link to a control that left.
      this.querySelector(':scope > .void-field-label')?.removeAttribute('for');
      return;
    }
    this._labelledControl = control;

    const label = this.querySelector('.void-field-label');
    const labelId = `${this._uid}-label`;
    if (label) {
      label.id = labelId;
      // aria-labelledby wins over any aria-label the inner control sets for itself.
      control.setAttribute('aria-labelledby', labelId);
      if (/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(control.tagName)) {
        if (!control.id) control.id = `${this._uid}-control`;
        label.setAttribute('for', control.id);
      } else {
        label.removeAttribute('for');
      }
    } else if (control.getAttribute('aria-labelledby') === labelId) {
      control.removeAttribute('aria-labelledby');
    }

    const ours = new Set([`${this._uid}-error`, `${this._uid}-helper`, this._describedBy]);
    const tokens = (control.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(t => t && !ours.has(t));
    // One the author wrote is theirs: neither repeated here nor taken away later.
    this._describedBy = helperId && !tokens.includes(helperId) ? helperId : '';
    if (this._describedBy) tokens.push(this._describedBy);
    const msg = this.querySelector(':scope > .void-field-message > .void-field-error, :scope > .void-field-helper');
    if (msg && !(helperId && msg.classList.contains('void-field-helper'))) tokens.push(msg.id);
    if (tokens.length) control.setAttribute('aria-describedby', tokens.join(' '));
    else control.removeAttribute('aria-describedby');

    if (this.error) {
      // Remember what the control said before (a Void control's own aria-invalid="false"), to put it back.
      if (!control.hasAttribute('data-void-field-invalid')) {
        control.setAttribute('data-void-field-invalid', control.getAttribute('aria-invalid') ?? NO_VALUE);
      }
      control.setAttribute('aria-invalid', 'true');
    } else {
      this._restoreInvalid(control);
    }
  }

  /** Puts back the control's own aria-invalid (or removes it) once the field no longer has an error. */
  private _restoreInvalid(control: Element): void {
    const previous = control.getAttribute('data-void-field-invalid');
    if (previous === null) return;
    if (previous === NO_VALUE) control.removeAttribute('aria-invalid');
    else control.setAttribute('aria-invalid', previous);
    control.removeAttribute('data-void-field-invalid');
  }

  // The live region is always there: a screen reader announces what changes in one, not one that arrives with
  // its text. The helper stays outside it, or clearing an error would read the helper out.
  render() {
    return html`
      ${this.label ? html`<label class="void-field-label" id="${this._uid}-label">${this.label}${this.required ? html`<span class="void-field-required" aria-hidden="true"> *</span>` : ''}</label>` : nothing}
      <div class="void-field-control"></div>
      <div class="void-field-message" aria-live="polite" aria-atomic="true">${this.error ? html`<span class="void-field-error" id="${this._uid}-error">${this.error}</span>` : nothing}</div>
      ${!this.error && this.helper && !this._helperPart() ? html`<span class="void-field-helper" id="${this._uid}-helper">${this.helper}</span>` : nothing}
    `;
  }
}

if (!customElements.get('void-field')) {
  customElements.define('void-field', VoidField);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-field': VoidField;
  }
}
