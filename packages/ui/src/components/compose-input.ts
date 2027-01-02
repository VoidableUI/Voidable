import { html, nothing } from 'lit';
import { live } from 'lit/directives/live.js';
import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { nativeAutocorrect, type Autocorrect } from '../autocorrect.js';
import { writeSpellcheck, type Spellcheck } from '../spellcheck.js';
import { NativeFormControl } from '../form-control.js';
import { msg } from '../messages.js';
import { OverlayController, type OverlayCloseReason } from '../overlay.js';
import { PartsController } from '../parts.js';
import { personSubmits } from '../person-submit.js';
import { ProjectionController } from '../projection.js';
import { actionFor, edgeEnabled, stepEnabled } from '../keyboard.js';
import { isImeKey, keysConverter, type KeyOverrides } from '../keys.js';
import { composeInputKeys, composeInputSendKeys, composeInputSuggestionsKeys } from '../keymaps/fields.js';
import { syncOptionParts, VoidOption } from './option.js';

const PART_TAGS = ['void-compose-input-toolbar', 'void-compose-input-description', 'void-compose-input-actions', 'void-compose-input-suggestions'] as const;
const SUBMIT_SELECTOR = 'void-button[type="submit"], button[type="submit"], input[type="submit"]';
const MIRROR_CSS_PROPS = [
  'direction', 'overflow-x', 'overflow-y',
  'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
  'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'font-style', 'font-variant', 'font-variant-ligatures', 'font-weight', 'font-stretch', 'font-size', 'line-height', 'font-family',
  'text-align', 'text-transform', 'text-indent', 'text-decoration', 'letter-spacing', 'word-spacing', 'tab-size',
] as const;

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
 * An optional `<void-compose-input-toolbar>` is a header band inside the box's border, above the text, for
 * formatting buttons or a `<void-toolbar>`; it is drawn first whatever its place in the markup. Its buttons call
 * `replaceRange()`, which returns focus to the text and keeps the edit on the browser's undo stack.
 *
 * @fires {CustomEvent<{ value: string; composing: boolean }>} void-input - Fired on each edit of the draft (`composing` is true during IME composition).
 * @fires {CustomEvent<{ value: string }>} void-change - Fired when the draft is committed on blur/change.
 * @fires {CustomEvent<{ value: string }>} void-submit - Cancelable event fired on submit before clearing the draft (`el.value` is still the submitted text inside listeners). Call `preventDefault()` to keep the draft (and cancel enclosing form submission) for async or server-cleared workflows.
 * @fires {CustomEvent<{ value: string; item: VoidOption }>} void-select - Fired when an autocomplete suggestion is chosen.
 * @fires {CustomEvent<{ selectionStart: number; selectionEnd: number }>} void-selection-change - Fired when the textarea selection or caret moves.
 * @fires {CustomEvent<{ reason: 'api' }>} void-open - The suggestions popover opened.
 * @fires {CustomEvent<{ reason: 'escape' | 'outside' | 'blur' | 'select' | 'parent' | 'api' }>} void-close - The suggestions popover is closing.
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
  /**
   * Let the composer send with no text, for a message that is only attachments. Set it while the application
   * holds files ready to send and remove it otherwise; `void-submit` then fires with `detail.value === ''`.
   * `disabled`, `sending`, `required` and a disabled submit control still block sending. The `empty` host
   * attribute keeps meaning "no text".
   */
  @property({ type: Boolean, reflect: true, attribute: 'allow-empty' }) allowEmpty = false;
  /** In-flight send state: suppresses sending via Enter or the submit button while keeping the text box editable. */
  @property({ type: Boolean, reflect: true }) sending = false;
  /** Whether the `<void-compose-input-suggestions>` autocomplete popover is open. */
  @property({ type: Boolean, reflect: true }) open = false;
  /** Minimum visible height in lines of text. Defaults to 1. */
  @property({ type: Number, reflect: true }) rows = 1;
  /** Maximum lines of text the box grows to before scrolling. Defaults to 6; unset or 0 lets it grow without bound. */
  @property({ type: Number, reflect: true, attribute: 'max-rows' }) maxRows: number | undefined = 6;
  /** Place actions inline beside the textarea instead of in a bottom row. Best suited for 1–2 small action buttons. */
  @property({ type: Boolean, reflect: true }) inline = false;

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
   * Automatic correction of what the user types (`autocorrect`): `off` for user names, codes and other text
   * that is not prose. As a property it also takes the native booleans.
   * @type {'' | 'on' | 'off'}
   */
  @property({ type: String }) override autocorrect: Autocorrect = '';
  /**
   * The host's `spellcheck` attribute as written (`"true"`, `"false"`, `""`, or absent for the browser default),
   * forwarded to the native textarea as written.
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

  /** Rendered textarea stays first, ahead of `-description` and `-actions`, so `<void-field>` always finds it. */
  protected readonly _projection = new ProjectionController(this, { placement: 'start' });

  protected readonly _parts = new PartsController(this, {
    tags: [...PART_TAGS, 'void-option', 'void-option-start'],
    onChange: () => {
      this._wire();
      if (this.open) this._overlay.reposition();
      this._scheduleSubmitCheck();
      if (!this.#wiring) this.requestUpdate();
    },
  });

  protected readonly _overlay: OverlayController = new OverlayController(this, {
    kind: 'listbox',
    surface: () => this._suggestions(),
    isOpen: () => this.open && !this.formDisabled && !this.disabled,
    setOpen: open => {
      this.open = open;
    },
    anchor: (): HTMLElement => this.formNativeControl() ?? this,
    anchorRect: () => this.getCaretRect(),
    placement: () => ({ side: 'top', align: 'start' }),
    attr: (el, name, value) => this._parts.set(el, name, value),
    style: (el, p, v) => this._parts.style(el, p, v),
    // Focus always remains in the textarea (aria-activedescendant tracks the highlight).
    initialFocus: () => false,
  });

  #observer: ResizeObserver | null = null;
  #observed: Element | null = null;
  #width = 0;
  #fitted = false;
  #dirtySinceSubmit = false;
  #clearAfterMorph = false;
  #submitCheckQueued = false;
  #warnedMissingSubmit = false;
  /** The send a click on the submit control started, until the click has passed through that control. */
  #pendingClickSubmit: { value: string; submit: HTMLElement; form: HTMLFormElement | null; event: Event } | null = null;
  /** A click is being answered: the submit control is not marked as blocked until it is over. */
  #clickSending = false;
  #clickTimer: ReturnType<typeof setTimeout> | undefined;
  #active: VoidOption | null = null;
  #wiring = false;
  #composing = false;
  #suppressNativeInput = false;
  /** The text was last replaced from script by a native edit: the browser's `change` on blur is not the user's. */
  #scriptEdited = false;
  #docListening = false;
  #lastSelectionStart = 0;
  #lastSelectionEnd = 0;

  private _suggestions(): HTMLElement | null {
    return this._parts.one('void-compose-input-suggestions');
  }

  private get _options(): VoidOption[] {
    const suggestions = this._suggestions();
    return suggestions ? this._parts.within<VoidOption>(suggestions, 'void-option') : [];
  }

  private get _eligibleOptions(): VoidOption[] {
    return this._options.filter(o => !o.disabled && !o.hidden);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('click', this._onCaptureClick, true);
    this.addEventListener('click', this._onBubbleClick);
    this.addEventListener('mousedown', this._onPointerDown);
    if (this.hasUpdated) {
      this._syncSize(true);
      this._parts.sync();
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('click', this._onCaptureClick, true);
    this.removeEventListener('click', this._onBubbleClick);
    this.removeEventListener('mousedown', this._onPointerDown);
    this._detachSelectionListener();
    clearTimeout(this.#clickTimer);
    this.#pendingClickSubmit = null;
    this.#clickSending = false;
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
    if (
      changed.has('value') ||
      changed.has('open') ||
      changed.has('disabled') ||
      changed.has('sending') ||
      changed.has('allowEmpty') ||
      changed.has('required') ||
      changed.has('ancestorDisabled') ||
      !this.isConnected
    ) {
      this.#wiring = true;
      try {
        if (this.isConnected) this._parts.sync();
        else this._wire();
      } finally {
        this.#wiring = false;
      }
    }
    if (this.open) this.#active?.scrollIntoView?.({ block: 'nearest' });
    if (['value', 'rows', 'maxRows', 'inline'].some(k => changed.has(k)) || !this.#fitted) {
      this._syncSize(true);
    }
    this._scheduleSubmitCheck();
  }

  /** Caret/selection start offset inside the inner textarea. */
  get selectionStart(): number {
    return this.formNativeControl()?.selectionStart ?? 0;
  }
  set selectionStart(v: number) {
    const ta = this.formNativeControl();
    if (!ta) return;
    ta.selectionStart = v;
    this._emitSelectionChange();
    if (this.open) this._overlay.reposition();
  }

  /** Caret/selection end offset inside the inner textarea. */
  get selectionEnd(): number {
    return this.formNativeControl()?.selectionEnd ?? 0;
  }
  set selectionEnd(v: number) {
    const ta = this.formNativeControl();
    if (!ta) return;
    ta.selectionEnd = v;
    this._emitSelectionChange();
    if (this.open) this._overlay.reposition();
  }

  /** Sets the selection range on the inner textarea and emits `void-selection-change` if changed. */
  setSelectionRange(start: number, end: number, direction?: 'forward' | 'backward' | 'none'): void {
    const ta = this.formNativeControl();
    if (!ta) return;
    ta.setSelectionRange(start, end, direction);
    this._emitSelectionChange();
    if (this.open) this._overlay.reposition();
  }

  /**
   * Replaces `[start, end)` in the inner textarea, then syncs value/height/overlay and fires a single `void-input`.
   *
   * Focus and undo: the edit goes through the browser's own text insertion, so Control+Z (Command+Z) undoes it
   * like typed text. That needs the textarea to have focus, so when focus is elsewhere (a toolbar button that was
   * clicked, an emoji picker in a popover) and the composer is neither `disabled` nor `readonly`, the textarea
   * takes focus first (`preventScroll`) and keeps it afterwards, with the caret or selection given by
   * `selectMode`. A disabled or read-only composer is edited without focus and without an undo entry.
   */
  replaceRange(start: number, end: number, text: string, selectMode: 'select' | 'start' | 'end' | 'preserve' = 'end'): void {
    const ta = this.formNativeControl();
    if (!ta) return;
    const len = ta.value.length;
    const lo = Math.max(0, Math.min(start, len));
    const hi = Math.max(lo, Math.min(end, len));
    const prevStart = ta.selectionStart ?? lo;
    const prevEnd = ta.selectionEnd ?? hi;
    const expected = `${ta.value.slice(0, lo)}${text}${ta.value.slice(hi)}`;
    const doc = this.ownerDocument;
    // Native insertion (and so undo) needs focus: take it back from a toolbar button or a popover.
    if (doc.activeElement !== ta && ta.isConnected && !ta.disabled && !ta.readOnly && !this.formDisabled && this.getAttribute('aria-disabled') !== 'true') {
      ta.focus({ preventScroll: true });
    }
    this.#scriptEdited = false;
    if (!this.#nativeEdit(ta, lo, hi, text, expected)) {
      ta.setRangeText(text, lo, hi, selectMode);
    }
    if (selectMode === 'end') {
      ta.setSelectionRange(lo + text.length, lo + text.length);
    } else if (selectMode === 'select') {
      ta.setSelectionRange(lo, lo + text.length);
    } else if (selectMode === 'start') {
      ta.setSelectionRange(lo, lo);
    } else if (selectMode === 'preserve') {
      const delta = text.length - (hi - lo);
      const nextStart = prevStart > hi ? prevStart + delta : prevStart > lo ? lo + text.length : prevStart;
      const nextEnd = prevEnd > hi ? prevEnd + delta : prevEnd > lo ? lo + text.length : prevEnd;
      ta.setSelectionRange(nextStart, nextEnd);
    }
    this.#dirtySinceSubmit = true;
    this.value = ta.value;
    this._syncSize(true);
    this._parts.sync();
    if (this.open) this._overlay.reposition();
    this._emitSelectionChange();
    this.dispatchEvent(
      new CustomEvent('void-input', {
        bubbles: true,
        composed: true,
        detail: { value: this.value, composing: this.#composing },
      }),
    );
  }

  /**
   * Replaces `[lo, hi)` with one edit of the browser's own, which Undo reverts in one step, without firing
   * `void-input`. Returns false when that is not possible (no focus, no `execCommand`) or did not give
   * `expected`; the caller then writes the text itself.
   */
  #nativeEdit(ta: HTMLTextAreaElement, lo: number, hi: number, text: string, expected: string): boolean {
    const doc = this.ownerDocument;
    if (doc.activeElement !== ta || typeof doc.execCommand !== 'function') return false;
    ta.setSelectionRange(lo, hi);
    if (!text && lo === hi) return true;
    this.#suppressNativeInput = true;
    try {
      const ok = text ? doc.execCommand('insertText', false, text) : doc.execCommand('delete');
      return ok && ta.value === expected;
    } catch {
      return false;
    } finally {
      this.#suppressNativeInput = false;
    }
  }

  /**
   * Computes viewport coordinates for the current textarea caret using a transient CSSOM mirror
   * (compatible with strict CSP `style-src-attr 'none'`).
   */
  getCaretRect(): DOMRect | null {
    if (!this.isConnected) return null;
    const ta = this.formNativeControl();
    if (!ta) return null;
    const doc = this.ownerDocument;
    const taRect = ta.getBoundingClientRect();
    const toRect = (left: number, top: number, height: number): DOMRect => {
      if (typeof DOMRect === 'function') return new DOMRect(left, top, 1, height);
      return {
        x: left, y: top, left, top, right: left + 1, bottom: top + height, width: 1, height,
        toJSON() { return this; },
      } as DOMRect;
    };
    if (!taRect.width && !taRect.height) return toRect(taRect.left, taRect.top, 0);
    const view = doc.defaultView;
    const cs = view?.getComputedStyle(ta);
    const hostParent = doc.body ?? doc.documentElement;
    if (!cs || !hostParent) return toRect(taRect.left, taRect.top, taRect.height);

    const mirror = doc.createElement('div');
    mirror.className = 'void-compose-input-mirror';
    mirror.setAttribute('aria-hidden', 'true');
    mirror.style.setProperty('position', 'fixed');
    mirror.style.setProperty('left', `${taRect.left}px`);
    mirror.style.setProperty('top', `${taRect.top}px`);
    mirror.style.setProperty('visibility', 'hidden');
    mirror.style.setProperty('pointer-events', 'none');
    mirror.style.setProperty('white-space', 'pre-wrap');
    mirror.style.setProperty('overflow-wrap', 'break-word');
    for (const prop of MIRROR_CSS_PROPS) {
      const val = cs.getPropertyValue(prop);
      if (val) mirror.style.setProperty(prop, val);
    }
    const borderX = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0);
    mirror.style.setProperty('box-sizing', 'border-box');
    mirror.style.setProperty('width', `${ta.clientWidth + borderX}px`);

    const pos = ta.selectionEnd ?? ta.value.length;
    mirror.textContent = ta.value.slice(0, pos);
    const marker = doc.createElement('span');
    marker.textContent = '\u200b';
    mirror.appendChild(marker);
    if (pos < ta.value.length) mirror.appendChild(doc.createTextNode(ta.value.slice(pos)));

    hostParent.appendChild(mirror);
    try {
      const m = marker.getBoundingClientRect();
      const lineH = parseFloat(cs.lineHeight) || m.height || 16;
      const left = Math.max(taRect.left, Math.min(taRect.right, m.left - ta.scrollLeft));
      const top = Math.max(taRect.top, Math.min(taRect.bottom, m.top - ta.scrollTop));
      return toRect(left, top, m.height || lineH);
    } finally {
      mirror.remove();
    }
  }

  /** Clear the draft text, sync the native textarea, and reset autosize height. */
  clear(): void {
    this.#dirtySinceSubmit = false;
    this.value = '';
    const ta = this.formNativeControl();
    if (ta) {
      this.formSyncNative();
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
    const ta = this.formNativeControl();
    const text = this._nativeText;
    if (!ta || ta.value === text) return;
    if (this.ownerDocument.activeElement !== ta) {
      ta.value = text;
      return;
    }
    // Assigning under the user's caret breaks the undo history, and undoing afterwards can crash WebKitGTK
    // (https://bugs.webkit.org/show_bug.cgi?id=279313). An assignment fires no events, so neither does this.
    const view = this.ownerDocument.defaultView;
    const silence = (e: Event): void => {
      if (e.target === ta) e.stopImmediatePropagation();
    };
    view?.addEventListener('beforeinput', silence, true);
    view?.addEventListener('input', silence, true);
    try {
      this.#scriptEdited = this.#nativeEdit(ta, 0, ta.value.length, text, text);
      if (!this.#scriptEdited) ta.value = text;
    } finally {
      view?.removeEventListener('beforeinput', silence, true);
      view?.removeEventListener('input', silence, true);
    }
    ta.setSelectionRange(text.length, text.length);
  }

  /** `value` as a textarea reports it: line breaks are always `\n`. */
  private get _nativeText(): string {
    return String(this.value ?? '').replace(/\r\n?/g, '\n');
  }

  render() {
    return html`
      <textarea
        class="void-compose-input-textarea"
        .value=${live(this._nativeText)}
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
        autocorrect=${nativeAutocorrect(this.autocorrect)}
        spellcheck=${this.spellcheckAttr ?? nothing}
        form=${this.formAttr ?? nothing}
        rows=${this.rows}
        @input=${this._onInput}
        @change=${this._onChange}
        @keydown=${this._onKeydown}
        @focus=${this._onTextareaFocus}
        @blur=${this._onTextareaBlur}
        @keyup=${this._onPointerOrKeyUp}
        @pointerup=${this._onPointerOrKeyUp}
        @scroll=${this._onTextareaScroll}
        @compositionstart=${this._onCompositionStart}
        @compositionend=${this._onCompositionEnd}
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
    if (submit && !this.#clickSending && !submit.hasAttribute('disabled') && this._blocksSending()) {
      this._parts.provide(submit, 'aria-disabled', 'true');
    }

    const suggestions = this._suggestions();
    const options = this._options;
    const open = this.open && !this.formDisabled && !this.disabled && !!suggestions;
    const eligible = open ? this._eligibleOptions : [];
    if (!open) {
      this.#active = null;
    } else if (!this.#active || !eligible.includes(this.#active)) {
      this.#active = eligible[0] ?? null;
    }

    for (const opt of options) {
      this._parts.set(opt, 'role', 'option');
      this._parts.id(opt, 'void-option');
      this._parts.set(opt, 'aria-selected', opt.selected ? 'true' : 'false');
      this._parts.set(opt, 'aria-disabled', opt.disabled ? 'true' : null);
      this._parts.set(opt, 'active', open && opt === this.#active);
      // Never focused (the textarea keeps focus), but focusable: axe asks for that in a list that scrolls.
      this._parts.provide(opt, 'tabindex', '-1');
    }

    syncOptionParts(this._parts, suggestions);
    if (suggestions) {
      this._parts.set(suggestions, 'popover', 'manual');
      this._parts.set(suggestions, 'role', 'listbox');
      // Chromium and Firefox make a scroller without a tab stop inside it one itself, unless it has a tabindex.
      this._parts.provide(suggestions, 'tabindex', '-1');
      const sid = this._parts.id(suggestions, 'void-compose-input-suggestions');
      // Named only while open, so an enclosing void-field labels the textarea alone when closed.
      const labelledby = open ? ta?.getAttribute('aria-labelledby') ?? null : null;
      this._parts.set(suggestions, 'aria-labelledby', labelledby);
      this._parts.set(suggestions, 'aria-label', open && !labelledby ? ta?.getAttribute('aria-label') || this._hint || null : null);
      if (ta) {
        this._parts.set(ta, 'aria-autocomplete', 'list');
        this._parts.set(ta, 'aria-controls', open ? sid : null);
        this._parts.set(ta, 'aria-activedescendant', open && this.#active ? this._parts.id(this.#active, 'void-option') : null);
      }
    } else if (ta) {
      this._parts.set(ta, 'aria-autocomplete', null);
      this._parts.set(ta, 'aria-controls', null);
      this._parts.set(ta, 'aria-activedescendant', null);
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

  /** Whether the composer's own state stops a send: disabled, in flight, or no text unless `allow-empty` (and not `required`). */
  private _blocksSending(): boolean {
    return this.formDisabled || this.sending || (!this.value && (!this.allowEmpty || this.required));
  }

  private _isSubmitBlocked(submit: HTMLElement | null): boolean {
    if (this._blocksSending()) return true;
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
    if (this.#suppressNativeInput) return;
    const ta = e.target as HTMLTextAreaElement;
    this.#scriptEdited = false;
    this.#dirtySinceSubmit = true;
    this.value = ta.value;
    this._syncSize(true);
    this._parts.sync();
    if (this.open) this._overlay.reposition();
    this._emitSelectionChange();
    const composing = Boolean((e as InputEvent).isComposing || this.#composing);
    this.dispatchEvent(new CustomEvent('void-input', { bubbles: true, composed: true, detail: { value: this.value, composing } }));
  }

  private _onCompositionStart = (): void => {
    this.#composing = true;
  };

  private _onCompositionEnd = (): void => {
    this.#composing = false;
  };

  private _onTextareaFocus = (): void => {
    if (!this.#docListening) {
      this.#docListening = true;
      this.ownerDocument.addEventListener('selectionchange', this._onSelectionChange);
    }
    this._emitSelectionChange();
  };

  private _onTextareaBlur = (e: FocusEvent): void => {
    this._detachSelectionListener();
    const next = e.relatedTarget as Node | null;
    if (this.open && !this._suggestions()?.contains(next)) {
      this._close('blur');
    }
  };

  private _onTextareaScroll = (): void => {
    if (this.open) this._overlay.reposition();
  };

  private _onPointerOrKeyUp = (): void => {
    this._emitSelectionChange();
    if (this.open) this._overlay.reposition();
  };

  private _onSelectionChange = (): void => {
    const ta = this.formNativeControl();
    if (!ta || this.ownerDocument.activeElement !== ta) return;
    if (this._emitSelectionChange() && this.open) this._overlay.reposition();
  };

  private _detachSelectionListener(): void {
    if (!this.#docListening) return;
    this.#docListening = false;
    this.ownerDocument.removeEventListener('selectionchange', this._onSelectionChange);
  }

  private _emitSelectionChange(): boolean {
    const ta = this.formNativeControl();
    if (!ta) return false;
    const selectionStart = ta.selectionStart ?? 0;
    const selectionEnd = ta.selectionEnd ?? 0;
    if (selectionStart === this.#lastSelectionStart && selectionEnd === this.#lastSelectionEnd) return false;
    this.#lastSelectionStart = selectionStart;
    this.#lastSelectionEnd = selectionEnd;
    this.dispatchEvent(
      new CustomEvent('void-selection-change', {
        bubbles: true,
        composed: true,
        detail: { selectionStart, selectionEnd },
      }),
    );
    return true;
  }

  private _onPointerDown = (e: MouseEvent): void => {
    const suggestions = this._suggestions();
    if (!suggestions || !suggestions.contains(e.target as Node)) return;
    e.preventDefault();
    const opt = (e.target as Element).closest('void-option') as VoidOption | null;
    if (opt && !opt.disabled && !opt.hidden && this._options.includes(opt)) {
      this._selectOption(opt);
    }
  };

  private _close(reason: OverlayCloseReason = 'api'): void {
    if (this.open) this._overlay.requestClose(reason);
    this.#active = null;
  }

  private _moveActive(to: 'next' | 'prev'): void {
    const eligible = this._eligibleOptions;
    if (!eligible.length) {
      this.#active = null;
      return;
    }
    const disabled = eligible.map(o => o.disabled);
    const from = this.#active ? eligible.indexOf(this.#active) : -1;
    const idx = to === 'next' ? stepEnabled(disabled, from, 1) : from < 0 ? edgeEnabled(disabled, -1) : stepEnabled(disabled, from, -1);
    this.#active = idx >= 0 ? eligible[idx]! : null;
  }

  private _selectOption(opt: VoidOption): void {
    this.dispatchEvent(
      new CustomEvent('void-select', {
        bubbles: true,
        composed: true,
        detail: { value: opt.value || opt.getAttribute('value') || '', item: opt },
      }),
    );
    this._close('select');
  }

  private _onChange(e: Event): void {
    if (this.#scriptEdited && e.isTrusted) {
      this.#scriptEdited = false;
      e.stopImmediatePropagation();
      return;
    }
    const ta = e.target as HTMLTextAreaElement;
    this.value = ta.value;
    this.dispatchEvent(new CustomEvent('void-change', { bubbles: true, composed: true, detail: { value: this.value } }));
  }

  /** Validates enclosing form and dispatches cancelable `void-submit`; returns payload when submission should proceed. */
  private _beginSubmit(): { value: string; form: HTMLFormElement | null } | null {
    const form = this.form;
    if (form && !personSubmits(form, () => form.reportValidity())) return null;
    const value = this.value;
    this.#dirtySinceSubmit = false;
    // The next message starts untouched: a `required` composer emptied by the send is not an error.
    this.formForgetInteraction();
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
    if (this.formDisabled || this.disabled || isImeKey(e)) return;
    const suggestions = this._suggestions();
    const open = this.open && !!suggestions;
    if (open) {
      this.#wiring = true;
      try {
        this._parts.sync();
      } finally {
        this.#wiring = false;
      }
      const sAction = actionFor(this, e, composeInputSuggestionsKeys);
      if (sAction === 'next' || sAction === 'previous') {
        if (this._eligibleOptions.length) {
          e.preventDefault();
          this._moveActive(sAction === 'next' ? 'next' : 'prev');
          this.#wiring = true;
          try {
            this._parts.sync();
          } finally {
            this.#wiring = false;
          }
          this.#active?.scrollIntoView?.({ block: 'nearest' });
          return;
        }
      } else if (sAction === 'activate') {
        if (this.#active && !this.#active.disabled && !this.#active.hidden) {
          e.preventDefault();
          this._selectOption(this.#active);
          return;
        }
        if (suggestions.hasAttribute('loading') && actionFor(this, e, composeInputSendKeys) === 'send') {
          e.preventDefault();
          return;
        }
      } else if (sAction === 'close') {
        e.preventDefault();
        e.stopPropagation();
        this._close('escape');
        return;
      }
    }
    if (actionFor(this, e, composeInputSendKeys) !== 'send') return;
    e.preventDefault();
    if (open && suggestions.hasAttribute('loading')) return;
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
    this._settleClick();
    this._parts.sync();
    if (this._isSubmitBlocked(submit)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    // A `void-submit` handler may change what blocks sending (`sending`, `allow-empty`, the text), and the
    // composer updates before a real click reaches the control: marking the control then would stop this send.
    this.#clickSending = true;
    const started = this._beginSubmit();
    if (!started) {
      this._endClick();
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (!this.isConnected) return;
    this.#pendingClickSubmit = { ...started, submit, event: e };
    // The click may never bubble back here.
    this.#clickTimer = setTimeout(this._settleClick);
  };

  /** The click is over: the submit control says again whether sending is blocked. */
  private _endClick(): void {
    clearTimeout(this.#clickTimer);
    this.#pendingClickSubmit = null;
    this.#clickSending = false;
    if (this.isConnected) this._parts.sync();
  }

  /**
   * Ends a click that did not bubble back. A `<void-button>` the `void-submit` handler disabled swallows it
   * (a native button does not), so the send that had started is completed here.
   */
  private _settleClick = (): void => {
    const pending = this.#pendingClickSubmit;
    if (!pending) return;
    this.#pendingClickSubmit = null;
    const { submit, event, form, value } = pending;
    const swallowed =
      submit.localName === 'void-button' &&
      event.defaultPrevented &&
      (submit.hasAttribute('disabled') || submit.getAttribute('aria-disabled') === 'true');
    if (swallowed) {
      form?.requestSubmit();
      if (!this.#dirtySinceSubmit && this.value === value) this.clear();
    }
    this._endClick();
  };

  private _onBubbleClick = (e: Event): void => {
    const pending = this.#pendingClickSubmit;
    if (!pending) return;
    this.#pendingClickSubmit = null;
    if (pending.form && pending.submit.localName !== 'void-button' && !e.defaultPrevented) {
      e.preventDefault();
      pending.form.requestSubmit(pending.submit);
    }
    if (!this.#dirtySinceSubmit && this.value === pending.value) {
      this.clear();
    }
    this._endClick();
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
