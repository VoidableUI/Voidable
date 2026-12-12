import { html, nothing } from 'lit';
import { live } from 'lit/directives/live.js';
import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { NativeFormControl } from '../form-control.js';
import { msg } from '../messages.js';
import { PartsController } from '../parts.js';
import { ProjectionController } from '../projection.js';
import { actionFor } from '../keyboard.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { composeInputKeys } from '../keymaps/fields.js';

const PART_TAGS = ['void-compose-input-description', 'void-compose-input-actions'] as const;
const SUBMIT_SELECTOR = 'void-button[type="submit"], button[type="submit"], input[type="submit"]';

/** Whether the browser sizes a textarea to its content in CSS (`field-sizing: content`). */
const fieldSizing = (): boolean => typeof CSS !== 'undefined' && !!CSS.supports?.('field-sizing', 'content');

/**
 * Auto-growing message composer with explicit helper description and action parts.
 *
 * Write its footer regions as explicit parts: an optional `<void-compose-input-description>` (for
 * keyboard hints, character counts, or unavailable reasons, linked via `aria-describedby`) and
 * `<void-compose-input-actions>` holding author action controls (including `<void-button type="submit">`
 * or `<button type="submit">`). The rendered `<textarea>` comes first and the parts are never moved,
 * so `<void-field>` labels, describes, and marks the box invalid as with any form control.
 *
 * @fires {CustomEvent<{ value: string }>} void-input - Fired on each edit of the draft.
 * @fires {CustomEvent<{ value: string }>} void-change - Fired when the draft is committed on blur/change.
 * @fires {CustomEvent<{ value: string }>} void-submit - Cancelable event fired on submit before clearing the draft (`el.value` is still the submitted text inside listeners). Call `preventDefault()` to keep the draft (and cancel enclosing form submission) for async or server-cleared workflows.
 */
export class VoidComposeInput extends NativeFormControl(VoidElement) {
  /** Key bindings for this element's actions, as JSON (`{"send":["Control+Enter"]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = composeInputKeys;

  /** The host's `aria-label` / `aria-labelledby` name the inner control. */
  static override labelTarget = 'textarea';

  /** While focus is inside, a morph does not apply the server's value over what the user is typing. */
  static override editState = ['value'];

  /** The draft text, reflected to the `value` attribute as it changes. */
  @property({ type: String, reflect: true }) value = '';
  /** Hint shown while the box is empty. Defaults to the `composeInput.placeholder` message (English: `Type a message...`). */
  @property({ type: String, reflect: true }) placeholder = '';
  private get _hint(): string { return this.placeholder || msg(this, 'composeInput.placeholder'); }
  /** Stop the box and its actions reacting and exclude the value from form submission. Also disabled by an enclosing `<fieldset disabled>`. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /** Show the draft without letting the user edit it. */
  @property({ type: Boolean, reflect: true }) readonly = false;
  /** The box must have text before its form can submit (`valueMissing`). */
  @property({ type: Boolean, reflect: true }) required = false;
  /** Key the draft is submitted under in a surrounding `<form>`. */
  @property({ type: String, reflect: true }) name = '';
  /** In-flight send state: suppresses sending via Enter or the submit button while keeping the text box editable. */
  @property({ type: Boolean, reflect: true }) sending = false;
  /** Minimum visible height in lines of text. Defaults to 1. */
  @property({ type: Number, reflect: true }) rows = 1;
  /** Maximum lines of text the box grows to before scrolling. Defaults to 6; unset or 0 lets it grow without bound. */
  @property({ type: Number, reflect: true, attribute: 'max-rows' }) maxRows: number | undefined = 6;

  /** Autofill hint forwarded to the native textarea (`autocomplete`). */
  @property({ type: String, reflect: true }) autocomplete = '';
  /** Minimum number of characters accepted by the native textarea (`minlength`). */
  @property({ type: Number }) minlength: number | undefined = undefined;
  /** Maximum number of characters accepted by the native textarea (`maxlength`). */
  @property({ type: Number }) maxlength: number | undefined = undefined;
  /** Virtual keyboard hint forwarded to the native textarea (`inputmode`). */
  @property({ type: String, attribute: 'inputmode' }) override inputMode: '' | 'none' | 'text' | 'decimal' | 'numeric' | 'tel' | 'search' | 'email' | 'url' = '';
  /** Label of the mobile keyboard's enter key (`enterkeyhint`). */
  @property({ type: String, attribute: 'enterkeyhint' }) override enterKeyHint: '' | 'enter' | 'done' | 'go' | 'next' | 'previous' | 'search' | 'send' = '';
  /** Capitalisation behaviour of virtual keyboards (`autocapitalize`). */
  @property({ type: String }) override autocapitalize: '' | 'off' | 'none' | 'on' | 'sentences' | 'words' | 'characters' = '';
  /**
   * The host's `spellcheck` attribute as written (`"true"`, `"false"`, `""`, or absent for the browser default),
   * forwarded to the native textarea as written.
   */
  @property({ type: String, attribute: 'spellcheck' }) protected spellcheckAttr: string | null = null;

  /** Rendered textarea stays first, ahead of `-description` and `-actions`, so `<void-field>` always finds it. */
  protected readonly _projection = new ProjectionController(this, { placement: 'start' });

  protected readonly _parts = new PartsController(this, {
    tags: [...PART_TAGS],
    onChange: () => {
      this._wire();
      this._scheduleSubmitCheck();
    },
  });

  #observer: ResizeObserver | null = null;
  #observed: Element | null = null;
  #width = 0;
  #fitted = false;
  #dirtySinceSubmit = false;
  #clearAfterMorph = false;
  #submitCheckQueued = false;
  #warnedMissingSubmit = false;
  #pendingClickSubmit: { value: string; submit: HTMLElement; form: HTMLFormElement | null } | null = null;

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('click', this._onCaptureClick, true);
    this.addEventListener('click', this._onBubbleClick);
    if (this.hasUpdated) {
      this._syncSize(true);
      this._parts.sync();
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('click', this._onCaptureClick, true);
    this.removeEventListener('click', this._onBubbleClick);
    this.#pendingClickSubmit = null;
    this.#observer?.disconnect();
    this.#observer = this.#observed = null;
  }

  protected override willUpdate(changed: Map<PropertyKey, unknown>): void {
    super.willUpdate(changed);
    const max = this.maxRows !== undefined && this.maxRows >= 1 ? Math.max(this.maxRows, this.rows) : null;
    this.setHostStyle('--_void-compose-rows', String(this.rows));
    this.setHostStyle('--_void-compose-max-rows', max ? String(max) : null);
  }

  protected override updated(changed: Map<PropertyKey, unknown>): void {
    super.updated(changed);
    if (changed.has('value') || changed.has('disabled') || changed.has('sending') || changed.has('ancestorDisabled')) {
      this._parts.sync();
    } else if (!this.isConnected) {
      this._wire();
    }
    if (['value', 'rows', 'maxRows'].some(k => changed.has(k)) || !this.#fitted) {
      this._syncSize(true);
    }
    this._scheduleSubmitCheck();
  }

  /** Clear the draft text, sync the native textarea, and reset autosize height. */
  clear(): void {
    this.#dirtySinceSubmit = false;
    this.value = '';
    const ta = this.formNativeControl();
    if (ta) {
      if (ta.value !== '') ta.value = '';
      ta.style.removeProperty('block-size');
    }
    if (this.#fitted) {
      this.#fitted = false;
      this.setHostStyle('--_void-compose-fit', null);
    }
    if (this.hasUpdated) this._parts.sync();
    this.formSync();
  }

  override voidBeforeMorph(incoming?: Element | null): boolean {
    const clearOnSendDone =
      !!incoming &&
      incoming !== this &&
      this.sending &&
      !incoming.hasAttribute('sending') &&
      !this.#dirtySinceSubmit &&
      (incoming.getAttribute('value') ?? '') === '' &&
      this.value !== '';
    this.#clearAfterMorph = clearOnSendDone;
    const parked = super.voidBeforeMorph(incoming);
    if (clearOnSendDone && incoming && incoming.getAttribute('value') !== '') {
      incoming.setAttribute('value', '');
    }
    return parked;
  }

  protected override morphedCallback(): void {
    super.morphedCallback();
    if (this.#clearAfterMorph) {
      this.#clearAfterMorph = false;
      this.clear();
    }
  }

  protected override formNativeControl(): HTMLTextAreaElement | null {
    return this.querySelector<HTMLTextAreaElement>(':scope > .void-compose-input-textarea');
  }

  protected formWriteNativeDefault(state: unknown): void {
    const control = this.formNativeControl();
    if (control) control.defaultValue = String(state ?? '');
  }

  protected formReadNative(): void {
    const control = this.formNativeControl();
    if (control) this.value = control.value;
  }

  protected formSyncNative(): void {
    const control = this.formNativeControl();
    if (control && control.value !== this.value) control.value = this.value;
  }

  render() {
    return html`
      <textarea
        class="void-compose-input-textarea"
        .value=${live(this.value)}
        placeholder=${this._hint}
        ?disabled=${this.formDisabled}
        ?readonly=${this.readonly}
        ?required=${this.required}
        name=${this.name || nothing}
        autocomplete=${this.autocomplete || nothing}
        minlength=${this.minlength ?? nothing}
        maxlength=${this.maxlength ?? nothing}
        inputmode=${this.inputMode || nothing}
        enterkeyhint=${this.enterKeyHint || nothing}
        autocapitalize=${this.autocapitalize || nothing}
        spellcheck=${this.spellcheckAttr ?? nothing}
        form=${this.formAttr ?? nothing}
        rows=${this.rows}
        @input=${this._onInput}
        @change=${this._onChange}
        @keydown=${this._onKeydown}
      ></textarea>
      ${!fieldSizing() ? html`<span class="void-compose-input-sizer" aria-hidden="true"></span>` : nothing}
    `;
  }

  private _submitControl(actions: Element | null): HTMLElement | null {
    if (!actions) return null;
    for (const candidate of Array.from(actions.querySelectorAll<HTMLElement>(SUBMIT_SELECTOR))) {
      if (!this._parts.owns(candidate)) continue;
      // Avoid matching an inner native button nested inside a <void-button type="submit">.
      const outer = candidate.parentElement?.closest(SUBMIT_SELECTOR);
      if (outer && actions.contains(outer) && this._parts.owns(outer)) continue;
      return candidate;
    }
    return null;
  }

  private _wire(): void {
    this.setHostAttribute('empty', !this.value || null);
    const ta = this.formNativeControl();
    const desc = this._parts.one('void-compose-input-description');
    if (ta && desc) {
      const id = this._parts.id(desc, 'void-compose-input-description');
      this._parts.token(ta, 'aria-describedby', id, true);
    }
    const actions = this._parts.one('void-compose-input-actions');
    const submit = this._submitControl(actions);
    if (submit && !submit.hasAttribute('disabled') && (this.formDisabled || this.sending || !this.value)) {
      this._parts.provide(submit, 'aria-disabled', 'true');
    }
  }

  private _scheduleSubmitCheck(): void {
    if (this.#submitCheckQueued || !this.isConnected) return;
    this.#submitCheckQueued = true;
    queueMicrotask(() => {
      this.#submitCheckQueued = false;
      if (!this.isConnected) return;
      const actions = this._parts.one('void-compose-input-actions');
      const submit = this._submitControl(actions);
      if (!this.sending && actions && !submit) {
        if (!this.#warnedMissingSubmit) {
          this.#warnedMissingSubmit = true;
          this.reportDev(
            'missing-child',
            'void-compose-input-actions',
            '<void-compose-input-actions> has no submit control: add a <void-button type="submit">Send</void-button> (or <button type="submit">) inside it.',
          );
        }
      } else {
        this.#warnedMissingSubmit = false;
      }
    });
  }

  private _isSubmitBlocked(submit: HTMLElement | null): boolean {
    if (this.formDisabled || this.sending || !this.value) return true;
    if (!submit) return false;
    return submit.hasAttribute('disabled') || submit.getAttribute('aria-disabled') === 'true';
  }

  private _syncSize(force: boolean): void {
    if (fieldSizing()) {
      this.#observer?.disconnect();
      this.#observer = this.#observed = null;
      if (this.#fitted) this.setHostStyle('--_void-compose-fit', null);
      this.#fitted = false;
      return;
    }
    const sizer = this.querySelector(':scope > .void-compose-input-sizer');
    if (sizer && sizer !== this.#observed && typeof ResizeObserver !== 'undefined') {
      this.#observer ??= new ResizeObserver(() => this._syncSize(false));
      this.#observer.disconnect();
      this.#observer.observe((this.#observed = sizer));
    }
    const ta = this.formNativeControl();
    if (!ta) return;
    const width = ta.clientWidth;
    if (!width || (!force && width === this.#width)) {
      this.#width = width;
      return;
    }
    this.#width = width;
    this.style.setProperty('min-block-size', `${this.offsetHeight}px`);
    ta.style.setProperty('block-size', 'auto');
    const fit = ta.scrollHeight + ta.offsetHeight - ta.clientHeight;
    ta.style.removeProperty('block-size');
    this.style.removeProperty('min-block-size');
    this.#fitted = true;
    this.setHostStyle('--_void-compose-fit', `${fit}px`);
  }

  private _onInput(e: Event): void {
    const ta = e.target as HTMLTextAreaElement;
    this.#dirtySinceSubmit = true;
    this.value = ta.value;
    this._syncSize(true);
    this._parts.sync();
    this.dispatchEvent(new CustomEvent('void-input', { bubbles: true, composed: true, detail: { value: this.value } }));
  }

  private _onChange(e: Event): void {
    const ta = e.target as HTMLTextAreaElement;
    this.value = ta.value;
    this.dispatchEvent(new CustomEvent('void-change', { bubbles: true, composed: true, detail: { value: this.value } }));
  }

  /** Validates enclosing form and dispatches cancelable `void-submit`; returns payload when submission should proceed. */
  private _beginSubmit(): { value: string; form: HTMLFormElement | null } | null {
    const form = this.form;
    if (form && !form.reportValidity()) return null;
    const value = this.value;
    this.#dirtySinceSubmit = false;
    const ev = new CustomEvent('void-submit', {
      bubbles: true,
      composed: true,
      cancelable: true,
      detail: { value },
    });
    this.dispatchEvent(ev);
    return ev.defaultPrevented ? null : { value, form };
  }

  private _onKeydown(e: KeyboardEvent): void {
    if (actionFor(this, e) !== 'send') return;
    e.preventDefault();
    this._parts.sync();
    const submit = this._submitControl(this._parts.one('void-compose-input-actions'));
    if (this._isSubmitBlocked(submit)) return;
    const started = this._beginSubmit();
    if (!started) return;
    if (started.form) started.form.requestSubmit();
    if (!this.#dirtySinceSubmit && this.value === started.value) this.clear();
  }

  private _onCaptureClick = (e: Event): void => {
    const target = e.target as Element | null;
    const actions = this._parts.one('void-compose-input-actions');
    const submit = this._submitControl(actions);
    if (!submit || !target || !submit.contains(target)) return;
    this._parts.sync();
    if (this._isSubmitBlocked(submit)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    const started = this._beginSubmit();
    if (!started) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    this.#pendingClickSubmit = { ...started, submit };
  };

  private _onBubbleClick = (e: Event): void => {
    const pending = this.#pendingClickSubmit;
    this.#pendingClickSubmit = null;
    if (!pending) return;
    if (pending.form && pending.submit.localName !== 'void-button' && !e.defaultPrevented) {
      e.preventDefault();
      pending.form.requestSubmit(pending.submit);
    }
    if (!this.#dirtySinceSubmit && this.value === pending.value) {
      this.clear();
    }
  };
}

if (!customElements.get('void-compose-input')) {
  customElements.define('void-compose-input', VoidComposeInput);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-compose-input': VoidComposeInput;
  }
}
