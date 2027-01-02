import { html, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { describeByError } from '../error-message.js';
import { PartsController } from '../parts.js';
import { watchNativeSubmits } from '../person-submit.js';
import { ProjectionController } from '../projection.js';
import type { ReportingControl } from '../validation-report.js';

const HELPER = 'void-field-helper';

/** What people see and focus in a file upload. The native file input beside it is hidden and only opens the chooser. */
const UPLOAD = 'void-file-upload';
const DROP_ZONE = '.void-file-upload-dropzone';

/** Recorded in data-void-field-invalid when the control had no aria-invalid of its own. */
const NO_VALUE = '';

/**
 * The mouse button is down. What moves the page then takes the button that was pressed from under the pointer, and
 * the click is lost: leaving a field by pressing Save would show its message and not save.
 */
let pressed = false;
/** Fields that wait for the click. */
const waiting = new Set<() => void>();

function release(): void {
  pressed = false;
  // The click is dispatched after the mouseup.
  if (waiting.size) setTimeout(() => {
    const run = [...waiting];
    waiting.clear();
    for (const show of run) show();
  });
}

if (typeof document !== 'undefined') {
  document.addEventListener('mousedown', (e) => { pressed = e.button === 0; }, true);
  // Not every press ends in a mouseup here: a drag, a context menu, another window or a cancelled press take it.
  for (const end of ['mouseup', 'dragend', 'contextmenu', 'pointercancel']) document.addEventListener(end, release, true);
  document.addEventListener('mousemove', (e) => { if (pressed && !(e.buttons & 1)) release(); }, true);
  window.addEventListener('blur', release);
}
watchNativeSubmits();

/**
 * Form field wrapper that pairs an input with its label, helper text, and validation error.
 *
 * The label names the control as it appears: the native input, select or textarea (also inside Void
 * components), else the widget a component renders inside itself (the multiselect trigger, the drop zone of
 * a file upload), else the first child. Controls that arrive after the field (a script that runs before the page is parsed, a framework)
 * are wired when they do.
 *
 * Helper text goes in an optional `<void-field-helper>`: plain text, inline code, a link or a live
 * preview. It is shown after the control, describes it, and is hidden while there is an `error`.
 *
 * Without an `error`, a Void control that the browser finds invalid has the browser's own message under it
 * (`validationMessage`), from a blocked submit or an edit on and until the value is right. The helper text stays.
 * When a person submits, the message stands in for the browser's bubble at the first wrong control, which has the focus.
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
   * announced politely, wherever the focus is. It is shown instead of the browser's own message.
   */
  @property({ type: String, reflect: true }) error = '';
  /**
   * Draws an asterisk after the label. It is only the mark: put `required` on the control itself to make
   * the browser enforce it.
   */
  @property({ type: Boolean, reflect: true }) required = false;
  /**
   * Leave out the browser's own message about an invalid control, for an application that shows one itself. The
   * control is still marked `aria-invalid` and drawn as invalid.
   */
  @property({ type: Boolean, reflect: true, attribute: 'hide-validation-message' }) hideValidationMessage = false;

  private _uid = Math.random().toString(36).slice(2);
  private _labelledControl: Element | null = null;
  /** The file upload whose drop zone is the control: it writes the name, which has the zone's own text too. */
  private _upload: VoidElement | null = null;
  /** The id of the helper part this field put in the control's aria-describedby (not one the author wrote there). */
  private _describedBy = '';
  /** What the browser finds wrong with a control inside, and whether the live region says it. */
  @state() private _invalid = { message: '', spoken: false };
  /** The controls that have a message; the first one's is shown. */
  private readonly _wrong = new Set<ReportingControl>();
  /** The control whose message is shown, where it is not the one the field labels. */
  private _describedOther: Element | null = null;
  /** The message that was there when the focus came, and was read with the control. */
  private _heard = '';
  /** An `invalid` event is being handled: a submit or a check, not an edit. */
  private _checking = false;
  /** A control has reported something since the message was last taken over. */
  private _news = false;

  constructor() {
    super();
    this.addEventListener('invalid', this._onInvalid, true);
    this.addEventListener('focusin', this._onFocusIn);
    this.addEventListener('focusout', this._onFocusOut);
  }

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

  /** @internal A control inside has something else to say about its validity, or nothing any more. */
  _controlValidity(control: ReportingControl): void {
    this._wrong.add(control);
    this._news = true;
    this._askInvalid();
  }

  /**
   * Follows the controls themselves. One that was replaced, removed or moved to another field does not report it, and
   * takes its message with it; one that was moved here brings its message along.
   */
  private _syncControls(): void {
    let changed = false;
    for (const c of this._wrong) if (!this._holds(c)) changed = this._wrong.delete(c);
    for (const el of this.querySelectorAll(':scope > .void-field-control *')) {
      const c = el as ReportingControl;
      if (!c._shownValidationMessage || this._wrong.has(c) || !this._holds(c) || !c._shownValidationMessage()) continue;
      this._wrong.add(c);
      changed = true;
    }
    if (changed) this._askInvalid();
  }

  private _holds(control: Element): boolean {
    return control.closest('void-field') === this;
  }

  /** @internal Whether the browser's message about this control, or about the one it is in, is shown here. */
  _showsMessageOf(control: Element): boolean {
    return !this.error && !this.hideValidationMessage && !!this._invalid.message
      && !!this._wrongControl()?.contains(control) && this.checkVisibility?.() !== false;
  }

  private _askInvalid(): void {
    if (pressed && !this._checking) waiting.add(this._syncInvalid);
    else this._syncInvalid();
  }

  /** Takes over the message of the first control that has one. */
  private _syncInvalid = (): void => {
    for (const c of this._wrong) if (!c._shownValidationMessage()) this._wrong.delete(c);
    const message = this._wrongControl()?._shownValidationMessage() ?? '';
    const news = this._news;
    this._news = false;
    if (message === this._invalid.message) return;
    // Put right meanwhile: the same words are news again.
    if (!message) this._heard = '';
    // Announced where the focus is elsewhere. Not while the user types, and not for a blocked submit: the browser
    // moves the focus to the first wrong control, and each is read with its message when the user gets there.
    // Nor where only the controls changed: nobody did anything to the one whose message is shown now.
    this._invalid = { message, spoken: news && !this._checking && !this._hasFocus() };
    // The browser moves the focus as soon as the events are through: the message describes the control by then.
    if (this._checking && this.hasUpdated) this.performUpdate();
  };

  private _wrongControl(): ReportingControl | undefined {
    return [...this._wrong].filter(c => this._holds(c))
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING ? 1 : -1))[0];
  }

  private _hasFocus(): boolean {
    return this.contains(document.activeElement);
  }

  /** Before the control hears of it: what it reports meanwhile comes from a check. */
  private _onInvalid = (): void => {
    this._checking = true;
    const focused = this._hasFocus();
    // Once the event has been handled everywhere, and the browser has moved the focus.
    setTimeout(() => {
      this._checking = false;
      // The focus was here before and did not move: nothing else reads the message.
      if (focused && this._hasFocus()) this._speak();
    });
  };

  private _onFocusIn = (e: FocusEvent): void => {
    if (!this.contains(e.relatedTarget as Node | null)) this._heard = this._invalid.message;
  };

  /** After the control's own handlers, which decide whether it is invalid now. */
  private _onFocusOut = (e: FocusEvent): void => {
    if (!this._checking && !this.contains(e.relatedTarget as Node | null)) this._speak();
  };

  /** Lets the live region say the message, unless it has been read. */
  private _speak(): void {
    const { message, spoken } = this._invalid;
    if (!message || spoken || message === this._heard) return;
    this._heard = message;
    this._invalid = { message, spoken: true };
  }

  /** The message under the control: the application's, else the browser's. */
  private get _message(): string {
    return this.error || (this.hideValidationMessage ? '' : this._invalid.message);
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
    // then the widget a Void component renders inside itself (multiselect's trigger, a file upload's drop zone).
    // A helper part inside an element of the author's is in the container too: what it holds is not the control.
    const helper = this._helperPart();
    const find = (selector: string) => Array.from(container.querySelectorAll(selector)).find(el => !helper?.contains(el));
    return find('input:not([aria-hidden="true"]):not([type="hidden"]):not(.void-file-upload-input), select, textarea')
      ?? find(`[role="combobox"], ${DROP_ZONE}`)
      // A file upload that has not rendered yet is wired when it has: what is written on it counts as the author's.
      ?? (container.firstElementChild?.localName === UPLOAD ? null : container.firstElementChild);
  }

  private _helperPart(): HTMLElement | null {
    return this._parts.one(HELPER) ?? this.querySelector<HTMLElement>(`:scope > ${HELPER}`);
  }

  /** Wires the helper part and the control. Runs inside a sync of the parts, which takes back what it no longer writes. */
  private _wire(): void {
    this._syncControls();
    const helper = this._helperPart();
    let id = '';
    if (helper) {
      id = this._parts.id(helper, HELPER);
      // Only filled in, so that a `hidden` of the author's stays when the error goes.
      if (this.error) this._parts.provide(helper, 'hidden', '');
    }
    this._wireControl(this.error ? '' : id);
  }

  private _unwireControl(): void {
    const prev = this._labelledControl;
    if (!prev) return;
    const labelId = `${this._uid}-label`;
    const ids = new Set([`${this._uid}-error`, this._describedBy]);
    this._describedBy = '';
    this._upload?.setFieldLabel?.(labelId, false);
    this._upload = null;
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
    this._upload = control.matches(DROP_ZONE) ? control.closest<VoidElement>(UPLOAD) : null;

    const label = this.querySelector('.void-field-label');
    const labelId = `${this._uid}-label`;
    if (label) {
      label.id = labelId;
      // aria-labelledby wins over any aria-label the inner control sets for itself.
      if (this._upload) this._upload.setFieldLabel?.(labelId, true);
      else control.setAttribute('aria-labelledby', labelId);
      // A press on the label of a file upload opens the file chooser, as on a native file input.
      const pressed = this._upload?.querySelector('.void-file-upload-input') ?? control;
      if (/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(pressed.tagName)) {
        if (!pressed.id) pressed.id = `${this._uid}-control`;
        label.setAttribute('for', pressed.id);
      } else {
        label.removeAttribute('for');
      }
    } else if (this._upload) {
      this._upload.setFieldLabel?.(labelId, false);
    } else if (control.getAttribute('aria-labelledby') === labelId) {
      control.removeAttribute('aria-labelledby');
    }

    const ours = new Set([`${this._uid}-error`, this._describedBy]);
    const tokens = (control.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(t => t && !ours.has(t));
    // One the author wrote is theirs: neither repeated here nor taken away later.
    this._describedBy = helperId && !tokens.includes(helperId) ? helperId : '';
    const error = this.querySelector(':scope > .void-field-message > .void-field-error');
    const other = error && !this.error ? this._otherControl(control) : null;
    if (this._describedOther !== other) describeByError(this._describedOther, `${this._uid}-error`, false);
    this._describedOther = other;
    describeByError(other, `${this._uid}-error`, true);
    if (error && !other) tokens.push(error.id);
    if (this._describedBy) tokens.push(this._describedBy);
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

  /** In a field with several controls: what assistive technology reads of the wrong one, if that is not `labelled`. */
  private _otherControl(labelled: Element): Element | null {
    const wrong = this._wrongControl();
    if (!wrong || wrong.contains(labelled) || labelled.contains(wrong)) return null;
    return wrong.querySelector('input:not([aria-hidden="true"]):not([type="hidden"]), select, textarea, [role="combobox"]') ?? wrong;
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
  // its text. The helper stays outside it, or clearing an error would read the helper out. A message that is not
  // to be announced stands in the place beside it.
  render() {
    const message = this._message;
    const spoken = Boolean(this.error) || this._invalid.spoken;
    const text = message ? html`<span class="void-field-error" id="${this._uid}-error">${message}</span>` : nothing;
    return html`
      ${this.label ? html`<label class="void-field-label" id="${this._uid}-label">${this.label}${this.required ? html`<span class="void-field-required" aria-hidden="true"> *</span>` : ''}</label>` : nothing}
      <div class="void-field-control"></div>
      <div class="void-field-message" aria-live="polite" aria-atomic="true">${spoken ? text : nothing}</div>
      <div class="void-field-message">${spoken ? nothing : text}</div>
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
