import { html, nothing, type PropertyDeclaration, type PropertyValues } from 'lit';
import { live } from 'lit/directives/live.js';
import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { nativeAutocorrect, type Autocorrect } from '../autocorrect.js';
import { writeSpellcheck, type Spellcheck } from '../spellcheck.js';
import { describeByError, errorId } from '../error-message.js';
import { NativeFormControl } from '../form-control.js';
import { isImeKey } from '../keys.js';
import { msg } from '../messages.js';
import { SecretValue, dropReflectedValue } from '../secret-value.js';
import { personSubmits } from '../person-submit.js';
import { useProjection } from '../projection.js';

useProjection();

/** Types the browser edits in parts (day, month, hour), where it has a control for them. */
const DATE_TYPES = new Set(['date', 'datetime-local', 'month', 'time', 'week']);

/** Types whose picker opens in every engine that draws no button for it; `time` and `month` open nothing there. */
const PICKER_TYPES = new Set(['date', 'datetime-local']);

/** Whether the engine (WebKit) can open a date picker but draws no button for it in the field. */
const lacksPickerButton = (): boolean =>
  typeof CSS !== 'undefined' && typeof HTMLInputElement !== 'undefined' && 'showPicker' in HTMLInputElement.prototype &&
  !!CSS.supports?.('selector(::-webkit-datetime-edit)') && !CSS.supports('selector(::-webkit-calendar-picker-indicator)');

/** Single-line text entry for login forms, search fields, and structured data capture. */
export class VoidInput extends NativeFormControl(VoidElement) {
  /** The host's `aria-label` / `aria-labelledby` name the inner control. */
  static override labelTarget = 'input';

  /** While focus is inside, a morph does not apply the server's value over what the user is typing. */
  static override editState = ['value'];
  /** Keeps a hidden value out of the page. Before `value`, whose first change it handles. */
  readonly #secret = new SecretValue(this, () => this.type === 'password');
  /**
   * Native input type. Every text-like type is forwarded to the native control. While a date or time field
   * holds nothing, not even a partly typed date, its `<input>` has the attribute `data-void-empty`, for themes.
   */
  @property({ type: String, reflect: true }) type: 'text' | 'email' | 'password' | 'number' | 'tel' | 'url' | 'search' | 'date' | 'datetime-local' | 'month' | 'time' | 'week' = 'text';
  /**
   * The text in the field. Reflected to the `value` attribute as it changes, and setting the attribute
   * sets it; the form's reset target stays the value the field started with. A `type="password"` field
   * does not reflect, and writes its value to no attribute inside it either. A `value` attribute in the
   * markup of a password field stays there, readable by every script on the page: set the property instead.
   */
  @property({ type: String, reflect: true }) value = '';
  /**
   * Hint text shown while the field is empty. It is not a label: wrap the input in `void-field
   * label="..."`.
   */
  @property({ type: String, reflect: true }) placeholder = '';
  /**
   * Stop the field accepting input and exclude it from the form submission. Also disabled by an
   * enclosing `<fieldset disabled>`.
   */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /**
   * Show the value but do not let the user edit it. Unlike `disabled`, a readonly field is focusable,
   * selectable and still submitted.
   */
  @property({ type: Boolean, reflect: true }) readonly = false;
  /**
   * The control must have a value before its form can be submitted. An empty control is invalid
   * (`valueMissing`) and the browser reports it, as for a native field.
   */
  @property({ type: Boolean, reflect: true }) required = false;
  /** Key the value is submitted under in the form's `FormData`. Without a name the field submits nothing. */
  @property({ type: String, reflect: true }) name = '';
  /**
   * Size step: `sm`, `md` (default) or `lg`. Buttons and selects of the same step share its
   * height.
   */
  @property({ type: String, reflect: true }) size: 'sm' | 'md' | 'lg' = 'md';
  /**
   * Mark the field invalid: it gets the error styling, `aria-invalid` and the message under it, which
   * describes the field and is announced when it appears or changes. Inside a `void-field`, set `error` on
   * the `void-field` instead. `aria-invalid` also follows the browser's own validation (`required`, `type`,
   * `pattern`), once an edited field loses focus or a submit is blocked.
   */
  @property({ type: String, reflect: true }) error = '';
  private readonly _errorId = errorId('void-input');

  /** Autofill hint forwarded to the native control (`autocomplete`), e.g. `current-password`, `one-time-code`, `email`. */
  @property({ type: String, reflect: true }) autocomplete = '';
  /** Minimum number of characters, enforced by the native control (`minlength`) and reported through validity. */
  @property({ type: Number }) minlength: number | undefined = undefined;
  /** Maximum number of characters accepted by the native control (`maxlength`). */
  @property({ type: Number }) maxlength: number | undefined = undefined;
  /** Regular expression the value must match (`pattern`), reported through validity. */
  @property({ type: String }) pattern = '';
  /** Virtual keyboard hint forwarded to the native control (`inputmode`). */
  @property({ type: String, attribute: 'inputmode' }) override inputMode: '' | 'none' | 'text' | 'decimal' | 'numeric' | 'tel' | 'search' | 'email' | 'url' = '';
  /** Label of the mobile keyboard's enter key (`enterkeyhint`). */
  @property({ type: String, attribute: 'enterkeyhint' }) override enterKeyHint: '' | 'enter' | 'done' | 'go' | 'next' | 'previous' | 'search' | 'send' = '';
  /** Capitalisation behaviour of virtual keyboards (`autocapitalize`). */
  @property({ type: String }) override autocapitalize: '' | 'off' | 'none' | 'on' | 'sentences' | 'words' | 'characters' = '';
  /**
   * Automatic correction of what the user types (`autocorrect`): `off` for user names, codes and other text
   * that is not prose. As a property it also takes the native booleans.
   * @type {'' | 'on' | 'off'}
   */
  @property({ type: String }) override autocorrect: Autocorrect = '';
  /**
   * The host's `spellcheck` attribute as written (`"true"`, `"false"`, `""`, or absent for the browser default),
   * forwarded to the native control: the native enumerated attribute, not a boolean.
   */
  @property({ type: String, attribute: 'spellcheck' }) protected spellcheckAttr: string | null = null;

  /**
   * The native property, which also takes the words of the attribute: the string `"false"` is false.
   * @type {boolean | 'true' | 'false' | ''}
   */
  override get spellcheck(): Spellcheck {
    return super.spellcheck;
  }
  override set spellcheck(value: Spellcheck) {
    writeSpellcheck(this, value);
  }

  override requestUpdate(name?: PropertyKey, oldValue?: unknown, options?: PropertyDeclaration): void {
    super.requestUpdate(name, oldValue, name === 'value' ? this.#secret.options(options) : options);
  }

  protected override update(changed: PropertyValues): void {
    this.#secret.reflect(changed, (oldValue, options) => super.requestUpdate('value', oldValue, options));
    super.update(changed);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    describeByError(this.formNativeControl(), this._errorId, !!this.error);
    this._markEmpty();
    // A field turned into a password field takes back what it wrote as text: the reflected value and the reset target.
    if (this.type === 'password' && changed.get('type') !== undefined) {
      dropReflectedValue(this);
      this.formRewriteNativeDefault();
    }
  }

  render() {
    return html`
      <input
        type=${this.type}
        .value=${live(this.value)}
        placeholder=${this.placeholder}
        ?disabled=${this.disabled}
        ?readonly=${this.readonly}
        ?required=${this.required}
        name=${this.name}
        autocomplete=${this.autocomplete || nothing}
        minlength=${this.minlength ?? nothing}
        maxlength=${this.maxlength ?? nothing}
        pattern=${this.pattern || nothing}
        inputmode=${this.inputMode || nothing}
        enterkeyhint=${this.enterKeyHint || nothing}
        autocapitalize=${this.autocapitalize || nothing}
        autocorrect=${nativeAutocorrect(this.autocorrect)}
        spellcheck=${this.spellcheckAttr ?? nothing}
        form=${this.formAttr ?? nothing}
        aria-invalid="false"
        @input=${this._onInput}
        @change=${this._onChange}
        @keydown=${this._onKeydown}
        @keyup=${this._markEmpty}
        @blur=${this._markEmpty}
      />
      ${PICKER_TYPES.has(this.type) && !this.readonly && lacksPickerButton() ? html`
        <button
          type="button"
          class="void-input-picker"
          aria-label=${msg(this, 'datePicker.dialog')}
          ?disabled=${this.disabled}
          tabindex="-1"
          @click=${this._openPicker}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--void-icon-stroke-width)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
            <line x1="16" y1="2" x2="16" y2="6"></line>
            <line x1="8" y1="2" x2="8" y2="6"></line>
            <line x1="3" y1="10" x2="21" y2="10"></line>
          </svg>
        </button>
      ` : nothing}
      ${this.error ? html`<span class="void-input-error" id=${this._errorId} role="alert">${this.error}</span>` : ''}
    `;
  }

  /** Also after the text is shown again (a reveal button): the reset target is still the secret. */
  protected override formKeepsDefault(): boolean {
    return this.#secret.known;
  }

  protected formWriteNativeDefault(state: unknown): void {
    const control = this.querySelector<HTMLInputElement | HTMLTextAreaElement>('input');
    if (control) control.defaultValue = String(state ?? '');
  }

  protected formReadNative(): void {
    const control = this.querySelector<HTMLInputElement | HTMLTextAreaElement>('input');
    if (control) this.value = control.value;
    this._markEmpty();
  }

  protected formSyncNative(): void {
    const control = this.querySelector<HTMLInputElement | HTMLTextAreaElement>('input');
    if (control && control.value !== this.value) control.value = this.value;
    this._markEmpty();
  }

  /**
   * WebKit draws today's date in an empty date field, so a theme has to know that it is empty. `value` cannot
   * say: it is empty for a partly typed date too, which only `badInput` tells apart, and no event but the key's
   * own reports that.
   */
  private _markEmpty(): void {
    const control = this.querySelector<HTMLInputElement>('input');
    control?.toggleAttribute('data-void-empty', DATE_TYPES.has(control.type) && !control.value && !control.validity?.badInput);
  }

  private _openPicker(): void {
    const control = this.querySelector<HTMLInputElement>('input');
    if (!control) return;
    control.focus();
    try {
      control.showPicker();
    } catch {
      // Refused in a frame from another origin: the field has focus, to type in.
    }
  }

  /**
   * Implicit submission with a void-button as the default button. Browsers
   * only treat native buttons as a form's default button; with none, Enter
   * submits only when the form has exactly one text-like field (and then the
   * browser does it). So act only when there is no native submit button, more
   * than one blocking field, and an enabled void-button[type=submit].
   */
  private _onKeydown(e: KeyboardEvent): void {
    if (e.key !== 'Enter' || e.defaultPrevented || isImeKey(e)) return;
    const input = e.target as HTMLInputElement;
    const form = input.form;
    if (!form) return;
    const controls = Array.from(form.elements);
    const nativeSubmit = controls.some((c) =>
      (c instanceof HTMLButtonElement && c.type === 'submit') ||
      (c instanceof HTMLInputElement && (c.type === 'submit' || c.type === 'image')));
    if (nativeSubmit) return;
    const blocking = controls.filter((c) => c instanceof HTMLInputElement && IMPLICIT_SUBMIT_BLOCKING.has(c.type));
    if (blocking.length <= 1) return;
    // form.elements lists void-button only where it is form-associated; also look inside the form.
    const candidates = [...controls, ...Array.from(form.querySelectorAll('void-button'))];
    const voidSubmit = candidates.find((c) => c.tagName === 'VOID-BUTTON' && c.getAttribute('type') === 'submit') as
      (HTMLElement & { formDisabled?: boolean }) | undefined;
    if (!voidSubmit || voidSubmit.formDisabled) return;
    e.preventDefault();
    personSubmits(form, () => form.requestSubmit());
  }

  private _onInput(e: Event): void {
    const input = e.target as HTMLInputElement;
    this.value = input.value;
    this._markEmpty();
    this.dispatchEvent(new CustomEvent('void-input', { bubbles: true, composed: true, detail: { value: this.value } }));
  }

  private _onChange(e: Event): void {
    const input = e.target as HTMLInputElement;
    this.value = input.value;
    this.dispatchEvent(new CustomEvent('void-change', { bubbles: true, composed: true, detail: { value: this.value } }));
  }
}

/** Input types that count as "fields that block implicit submission" (HTML spec). */
const IMPLICIT_SUBMIT_BLOCKING = new Set([
  'text', 'search', 'url', 'tel', 'email', 'password', 'date', 'month', 'week', 'time', 'datetime-local', 'number',
]);

if (!customElements.get('void-input')) {
  customElements.define('void-input', VoidInput);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-input': VoidInput;
  }
}
