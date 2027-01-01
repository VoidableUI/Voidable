import { html, nothing } from 'lit';
import { live } from 'lit/directives/live.js';
import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { describeByError, errorId } from '../error-message.js';
import { msg } from '../messages.js';
import { InternalsFormControl } from '../form-control.js';
import { OverlayController, type OverlayCloseReason } from '../overlay.js';
import { PartsController } from '../parts.js';
import { isFocusParked, ProjectionController } from '../projection.js';
import { actionFor, edgeEnabled, stepEnabled } from '../keyboard.js';
import { isImeKey, keysConverter, type KeyOverrides } from '../keys.js';
import { comboboxKeys } from '../keymaps/pickers.js';
import { TouchScroll } from '../touch-scroll.js';
import { optionLabel, revealOption, syncGroups, VoidOption } from './option.js';

/**
 * Filterable dropdown for long option lists like country selectors, user assignment fields, and tag pickers.
 *
 * One part, `<void-combobox-content>`, holding the `<void-option>`s: it is the list (`role="listbox"`) shown in the
 * top layer under the field. The component renders the text field itself (after the content part) and never
 * moves, copies or wraps the options: each `<void-option>` is the `role="option"` the browser and assistive
 * technology see. Options may be grouped under headings with `<void-option-group>`.
 *
 * Follows the WAI-ARIA "editable combobox with list autocomplete" pattern (manual selection): the rendered input
 * carries `role="combobox"` and keeps DOM focus; the highlighted option is exposed with `aria-activedescendant`
 * and drawn with the `active` attribute; the chosen option has `aria-selected="true"`.
 *
 * Keyboard (focus in the input): ArrowDown opens the list and highlights the chosen option, else the first one
 * (open: the next option, wrapping); ArrowUp the same towards the last; Alt+ArrowDown opens it without
 * highlighting; Enter chooses the highlighted option and closes the list (with nothing highlighted it closes the
 * list and lets a surrounding form submit); Escape closes the list (a second Escape reaches the surrounding
 * dialog); ArrowLeft, ArrowRight, Home and End move the text cursor and take the highlight off the list; typing
 * filters the options; Tab closes the list. Disabled options are skipped.
 *
 * The list is shown in the top layer (never clipped by an `overflow` or `transform` ancestor) and placed under the
 * input with CSS anchor positioning, flipping above it near the bottom of the viewport. A press outside closes it
 * too; focus stays in the input.
 *
 * With `allow-custom` the field also takes text that matches no option (an editable combobox whose value is free
 * text, like a native `<input list>`): opening keeps the current text in the field and shows every option until
 * the user types; Enter with no option highlighted, and focus leaving after an edit, commit the typed text as
 * `value`. Text that is exactly an option's label or value chooses that option, and so does its label in another
 * case (`germany` for Germany, `de`) unless label and value differ only by case: then the text is kept as typed
 * (`gpt-5` beside an option `GPT-5`). A value that is not exactly an option's leaves every option unselected.
 * Escape puts the committed value back.
 *
 * With `manual` the application supplies the options for what was typed (a search on a server, or in a list too long
 * to write out). Nothing is listed until the user types: focus and the arrow keys do not open the list, and emptying
 * the field closes it. Every edit fires `void-input` with the text; the application answers by replacing the
 * `<void-option>`s, all of which are listed (the component filters nothing), and sets `loading` until it has them. The
 * field keeps the chosen option's label after the option is gone from the list. A focused field keeps its text,
 * selected, so that typing replaces it. What the list shows is announced: searching, how many options, or none.
 *
 * @fires {CustomEvent<{ value: string }>} void-change - The value was committed: an option was chosen, or (with `allow-custom`) typed text.
 * @fires {CustomEvent<{ value: string }>} void-input - With `allow-custom` or `manual`: the text in the field changed (per keystroke; `detail.value` is the text, not yet the value).
 * @fires {CustomEvent<{ reason: 'keyboard' | 'focus' | 'api' }>} void-open - The option list opened.
 * @fires {CustomEvent<{ reason: 'escape' | 'outside' | 'blur' | 'select' | 'parent' | 'api' }>} void-close - The option list is closing.
 */
export class VoidCombobox extends InternalsFormControl(VoidElement) {
  /** Key bindings for this element's actions, as JSON (`{"close":["Escape"]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = comboboxKeys;

  /** The host's `aria-label` / `aria-labelledby` name the inner control. */
  static override labelTarget = 'input[role=combobox]';

  /**
   * `value` of the chosen `void-option`. Reflected to the attribute as the choice changes. Written in markup
   * it is the initial choice (without it, an option marked `selected` is), which a form reset restores.
   */
  @property({ type: String, reflect: true }) value = '';
  /**
   * Accept typed text that matches no option as the value (committed on Enter and when focus leaves), so the
   * options are suggestions rather than the only choices. Text that differs from an option's value only by case is
   * a value of its own, kept as typed. Without it only an option can be chosen.
   */
  @property({ type: Boolean, reflect: true, attribute: 'allow-custom' }) allowCustom = false;
  /**
   * The application supplies the options for each query: nothing is listed until the user types, `void-input` carries
   * the text, and the options you then write are listed as they are, unfiltered. For long or remote lists.
   */
  @property({ type: Boolean, reflect: true }) manual = false;
  /**
   * With `manual`: the options for the typed text are on their way. The list says so in place of the options it still
   * holds. Set it when `void-input` starts a search and remove it with the results.
   */
  @property({ type: Boolean, reflect: true }) loading = false;
  /**
   * Hint shown in the search field while it is empty. Defaults to the `combobox.placeholder` message (English: `Search...`). It is also the field's
   * accessible name when no `void-field` label names it.
   */
  @property({ type: String }) placeholder = '';
  private get _hint(): string { return this.placeholder || msg(this, 'combobox.placeholder'); }
  /** Stop the field opening and exclude the value from the form submission. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /** Size step: `sm`, `md` (default) or `lg`. */
  @property({ type: String, reflect: true }) size: 'sm' | 'md' | 'lg' = 'md';
  /**
   * Mark the field invalid: it gets the error styling, `aria-invalid` and the message under it, which
   * describes the field and is announced when it appears or changes. Inside a `void-field`, set `error` on
   * the `void-field` instead. `aria-invalid` also follows the browser's own validation (`required`) once
   * the user has changed the choice or a submit is blocked.
   */
  @property({ type: String, reflect: true }) error = '';
  private readonly _errorId = errorId('void-combobox');
  @property({ type: String, reflect: true }) name = '';
  /** Whether the option list is showing. Reflected, so it can be read (and set) from markup. */
  @property({ type: Boolean, reflect: true }) open = false;

  private _query = '';
  /** The user edited the text since the list opened or the field took focus (with `allow-custom`, committed on blur). */
  private _typed = false;
  /** The option with visual focus (`aria-activedescendant`), or null. */
  private _active: VoidOption | null = null;
  /** Inside updated(): the wiring it runs must not schedule another update. */
  private _wiring = false;
  /** With `manual`: labels of the options that were chosen, which the next results may no longer hold. */
  private readonly _labels = new Map<string, string>();
  /** With `manual`: the press that focuses the field has not ended (its click selects the text). */
  private _pressing = false;
  /** With `manual`: closing on the component's own terms, so the close commits nothing. */
  private _settling = false;
  /** With `manual`: select the text the field shows after the next update (a choice or Escape put it there). */
  private _reselect = false;

  /** The rendered input comes first, so reading order puts the field before its (top-layer) list. */
  protected readonly _projection = new ProjectionController(this, { placement: 'start' });

  protected readonly _parts = new PartsController(this, {
    tags: ['void-combobox-content', 'void-option', 'void-option-group'],
    onChange: () => {
      this._wire();
      // An option added, removed or renamed changes what the field shows.
      if (!this._wiring) this.requestUpdate();
    },
  });

  protected readonly _overlay = new OverlayController(this, {
    kind: 'listbox',
    surface: () => this._content(),
    isOpen: () => this._shown,
    setOpen: open => {
      // Closed from outside (a press elsewhere, focus moving away): an edit is committed, as on blur. The
      // component's own closes (Escape, a choice) have already settled the text.
      if (!open && this.allowCustom && this._typed && !this._settling && !this.disabled) this._commitText(false);
      this.open = open;
    },
    anchor: () => this._input(),
    attr: (el, name, value) => this._parts.set(el, name, value),
    style: (el, p, v) => this._parts.style(el, p, v),
    // Focus stays in the input (aria-activedescendant).
    initialFocus: () => false,
  });

  /** With `manual`: there is typed text to list options for. */
  private get _searching(): boolean {
    return this._typed && this._query.trim() !== '';
  }

  /** The list is showing. With `manual`, only for typed text. */
  private get _shown(): boolean {
    return this.open && !this.disabled && (!this.manual || this._searching);
  }

  /** `manual` is waiting for the options of the typed text. */
  private get _busy(): boolean {
    return this.manual && this.loading;
  }

  private _content(): HTMLElement | null {
    return this._parts.one('void-combobox-content');
  }

  private _input(): HTMLInputElement | null {
    return this.querySelector<HTMLInputElement>(':scope > input[role=combobox]');
  }

  /** The host has no role: the field inside carries `aria-invalid`, for `error` and for the browser's validation. */
  protected override formInvalidTarget(): Element | null {
    return this._input();
  }

  /** The options of this combobox, in document order (inside its content part). */
  private get _options(): VoidOption[] {
    const content = this._content();
    return content ? this._parts.within<VoidOption>(content, 'void-option') : [];
  }

  /** Options the current query leaves in the list, in document order. */
  private get _visible(): VoidOption[] {
    if (this._busy) return [];
    const q = this._filter.toLowerCase();
    if (!q) return this._options;
    return this._options.filter(opt => optionLabel(opt).toLowerCase().includes(q));
  }

  /**
   * The text the options are filtered by. With `allow-custom` the field opens holding the current text, which
   * filters nothing until the user edits it. With `manual` the application has filtered them.
   */
  private get _filter(): string {
    if (this.manual) return '';
    return this.allowCustom && !this._typed ? '' : this._query;
  }

  /** What the closed field shows: the chosen option's label, else the value itself. */
  private _text(): string {
    const chosen = this._options.find(o => o.value === this.value);
    if (chosen) return optionLabel(chosen);
    return (this.manual && this._labels.get(this.value)) || this.value || '';
  }

  /** Starts a fresh query: empty (a search field), or with `allow-custom` or `manual` the current text, ready to edit. */
  private _resetQuery(): void {
    this._query = this.allowCustom || this.manual ? this._text() : '';
    this._typed = false;
    this._active = null;
  }

  /** The markup wrote a `value` attribute (read before the reflected default can add one). */
  private _authoredValue: boolean | null = null;

  /** Tells a tap from a touch that was scrolling; there while connected. */
  private _touch: TouchScroll | null = null;

  override connectedCallback(): void {
    this._authoredValue ??= this.hasAttribute('value');
    super.connectedCallback();
    // A press on an option chooses it; mousedown keeps focus in the input. (A touch sends it when it ends.)
    this._touch ??= TouchScroll.watch(this);
    this.addEventListener('mousedown', this._onPointerDown);
  }

  /** Whether the initial choice has been settled (a value, or an option marked `selected`). */
  private _initial = false;

  /** Without an initial value, an option marked `selected` is the initial choice (as in a native select). */
  private _adoptSelected(options: VoidOption[]): void {
    if (this._initial) return;
    if (this.value || this._authoredValue) {
      this._initial = true;
      return;
    }
    const marked = options.find(o => o.hasAttribute('selected'));
    if (marked) {
      this._initial = true;
      // From the attribute: in parsed markup the options upgrade after the combobox.
      this.value = marked.getAttribute('value') ?? '';
    }
  }

  protected override willUpdate(changed: Map<string, unknown>): void {
    super.willUpdate(changed);
    // `manual` has no list to open without typed text.
    if (this.manual && this.open && !this._searching) this.open = false;
    // Emptying the field closes the list of a `manual` one, and the field stays empty while it is edited.
    if (changed.has('open') && !this.open && !(this.manual && this._typed && !this._searching)) this._resetQuery();
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    describeByError(this._input(), this._errorId, !!this.error);
    this._wiring = true;
    try {
      this._parts.sync();
    } finally {
      this._wiring = false;
    }
    if (this._reselect) {
      this._reselect = false;
      const input = this._input();
      if (input?.matches(':focus')) input.select();
    }
    // Keep the highlighted option in view while arrowing through a long list.
    if (this.open) revealOption(this._active);
  }

  /**
   * The content part is the listbox in the top layer; every option is a `role="option"` with an id, chosen
   * (`aria-selected`), highlighted (`active`) and filtered out (`hidden`) by the parent.
   */
  private _wire(): void {
    const content = this._content();
    const input = this._input();
    const options = this._options;
    const open = this._shown;
    const busy = open && this._busy;
    const q = open ? this._filter.toLowerCase() : '';
    this._adoptSelected(options);
    if (this._active && (!options.includes(this._active) || this._active.disabled)) this._active = null;
    let shown = 0;
    if (this.manual && this.value) {
      const chosen = options.find(o => o.value === this.value);
      if (chosen) this._labels.set(this.value, optionLabel(chosen));
    }
    for (const opt of options) {
      this._parts.set(opt, 'role', 'option');
      this._parts.id(opt, 'void-option');
      this._parts.set(opt, 'aria-selected', opt.value === this.value ? 'true' : null);
      this._parts.set(opt, 'aria-disabled', opt.disabled ? 'true' : null);
      const match = !busy && (!q || optionLabel(opt).toLowerCase().includes(q));
      this._parts.set(opt, 'hidden', !match);
      if (match) shown++;
      else if (opt === this._active) this._active = null;
      this._parts.set(opt, 'active', opt === this._active);
    }
    syncGroups(this._parts, content);
    if (content) {
      this._parts.set(content, 'popover', 'manual');
      this._parts.set(content, 'role', 'listbox');
      this._parts.id(content, 'void-combobox-content');
      // Named like the field: by its label where a void-field labels the input, else by the placeholder.
      // Named only while open, so that the field's label finds one element (the control) while closed.
      const labelledby = open ? input?.getAttribute('aria-labelledby') ?? null : null;
      this._parts.set(content, 'aria-labelledby', labelledby);
      this._parts.set(content, 'aria-label', open && !labelledby ? input?.getAttribute('aria-label') || this._hint || null : null);
      // The "no options" text is drawn by the theme while nothing matches, from this property.
      this.setHostStyle('--_void-combobox-empty', JSON.stringify(msg(this, 'combobox.empty'))); // style-ok
      // A `manual` list has no answer yet while loading; closed, it keeps the one it fades out with.
      this._parts.set(content, 'empty', !open && this.manual ? content.hasAttribute('empty') : shown === 0 && !busy);
      this._parts.set(content, 'aria-busy', busy ? 'true' : null);
      if (this.manual) this.setHostStyle('--_void-combobox-loading', JSON.stringify(msg(this, 'combobox.loading'))); // style-ok
      if (input) {
        this._parts.set(input, 'aria-activedescendant', open && this._active ? this._parts.id(this._active, 'void-option') : null);
      }
    }
  }

  /** The id of the content part while the list is open (one is generated where the author wrote none). */
  private _controls(open: boolean): string | typeof nothing {
    const content = open ? this._content() : null;
    return content ? this._parts.id(content, 'void-combobox-content') : nothing;
  }

  /** What a screen reader hears about the list of a `manual` combobox, whose options arrive after the typing. */
  private _status(listed: boolean): string {
    if (!this._shown) return '';
    if (this._busy) return msg(this, 'combobox.loading');
    // Free text that matches nothing is a value like any other, not a failed search.
    if (!listed) return '';
    const count = this._visible.length;
    return count ? msg(this, 'combobox.results', { count }) : msg(this, 'combobox.empty');
  }

  render() {
    const open = this._shown;
    // With allow-custom the options are suggestions: none matching shows no list (the theme hides the empty one).
    const listed = open && !(this.allowCustom && !this._busy && this._visible.length === 0);
    return html`
      <input
        class="void-combobox-input"
        role="combobox"
        .value=${live(open || (this.manual && this._typed) ? this._query : this._text())}
        placeholder=${this._hint}
        aria-label=${this._hint}
        ?disabled=${this.disabled}
        autocomplete="off"
        aria-autocomplete="list"
        aria-haspopup="listbox"
        aria-expanded=${String(listed)}
        aria-controls=${this._controls(listed)}
        aria-required=${this.required ? 'true' : nothing}
        @focus=${this._onInputFocus}
        @mousedown=${this._onInputPress}
        @click=${this._onInputClick}
        @input=${this._onInput}
        @keydown=${this._onInputKeydown}
        @blur=${this._onInputBlur}
      />
      ${this.error ? html`<span class="void-combobox-error" id=${this._errorId} role="alert">${this.error}</span>` : nothing}
      ${this.manual ? html`<span class="void-combobox-status" role="status">${this._status(listed)}</span>` : nothing}
    `;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('mousedown', this._onPointerDown);
    this._touch?.release();
    this._touch = null;
    // A move (reorder, morph) reconnects in the same task and keeps the delay; a real removal ends it now.
    queueMicrotask(() => {
      if (this.isConnected || this._blurTimer === undefined) return;
      this._clearBlurTimer();
      this._close('blur');
    });
  }

  /** The pending close after the input lost focus. */
  private _blurTimer: ReturnType<typeof setTimeout> | undefined;

  private _clearBlurTimer(): void {
    clearTimeout(this._blurTimer);
    this._blurTimer = undefined;
  }

  private _onPointerDown = (e: MouseEvent): void => {
    const content = this._content();
    if (!content || !content.contains(e.target as Node)) return;
    e.preventDefault();
    const opt = (e.target as Element).closest('void-option') as VoidOption | null;
    if (opt && !opt.disabled && this._options.includes(opt) && !this._touch?.scrolled(e)) this._selectOption(opt);
  };

  /** Closes the list through the overlay stack (so `void-close` carries the reason). */
  private _close(reason: OverlayCloseReason = 'api'): void {
    if (this.manual) {
      // A cancelled close keeps the list, and with it the text it is for.
      this._settling = true;
      const closed = !this._shown || this._overlay.requestClose(reason);
      this._settling = false;
      if (!closed) return;
      this._resetQuery();
      this._reselect = reason !== 'blur';
      this.requestUpdate();
      return;
    }
    this._typed = false;
    if (this.open) this._overlay.requestClose(reason);
    this._resetQuery();
  }

  private _onInputFocus = (): void => {
    // Focus coming back after a morph moved the input (browsers without
    // Element.moveBefore) keeps what the user typed.
    if (this.disabled || isFocusParked(this)) return;
    if (this.manual) {
      // Back within the blur delay: the edit goes on.
      if (this._typed) return;
      this._resetQuery();
      // Focus by a press: the click selects (WebKit drops a selection made while the button is down).
      if (!this._pressing) this._input()?.select();
      return;
    }
    this._overlay.requestOpen('focus');
    this._resetQuery();
  };

  private _onInputPress = (): void => {
    this._pressing = this.manual && document.activeElement !== this._input();
  };

  /** The press that focused the field placed the cursor: select the text, unless a drag selected some. */
  private _onInputClick = (): void => {
    const input = this._input();
    if (this._pressing && !this._typed && input && input.selectionStart === input.selectionEnd) input.select();
    this._pressing = false;
  };

  private _onInput = (e: Event): void => {
    this._query = (e.target as HTMLInputElement).value;
    this._typed = true;
    if (!this.manual) this.open = true;
    else if (this._searching) this._overlay.requestOpen('keyboard');
    else this.open = false;
    // Manual selection: filtering never highlights an option by itself.
    this._active = null;
    this.requestUpdate();
    if (this.allowCustom || this.manual) {
      this.dispatchEvent(new CustomEvent('void-input', { bubbles: true, composed: true, detail: { value: this._query } }));
    }
  };

  /** Moves the highlight: `step` from the current option, or to the first/last enabled option. */
  private _moveActive(to: 'next' | 'prev'): void {
    const visible = this._visible;
    const disabled = visible.map(o => o.disabled);
    const from = this._active ? visible.indexOf(this._active) : -1;
    if (from < 0 && !this._filter) {
      // Nothing highlighted yet in the full list: start on the chosen option.
      const chosen = visible.find(o => o.value === this.value && !o.disabled);
      if (chosen) {
        this._active = chosen;
        return;
      }
    }
    let i: number;
    if (to === 'next') i = stepEnabled(disabled, from, 1);
    else i = from < 0 ? edgeEnabled(disabled, -1) : stepEnabled(disabled, from, -1);
    this._active = i >= 0 ? visible[i]! : null;
  }

  private _onInputKeydown = (e: KeyboardEvent): void => {
    if (this.disabled || isImeKey(e)) return;
    const key = e.key;
    const action = actionFor(this, e);
    // Nothing typed, nothing to list: the key is left to the field.
    if (this.manual && !this.open && (action === 'next' || action === 'previous' || action === 'open')) return;
    if (action === 'next' || action === 'previous') {
      e.preventDefault();
      if (!this.open) {
        this._resetQuery();
        this._overlay.requestOpen('keyboard');
        // Opening highlights the chosen option, else the first (next) or last (previous) one.
        const visible = this._visible;
        const chosen = visible.find(o => o.value === this.value && !o.disabled);
        if (chosen) this._active = chosen;
        else this._moveActive(action === 'next' ? 'next' : 'prev');
      } else {
        this._moveActive(action === 'next' ? 'next' : 'prev');
      }
      this.requestUpdate();
    } else if (action === 'open') {
      // Opens the list without highlighting an option.
      e.preventDefault();
      if (!this.open) {
        this._resetQuery();
        this._overlay.requestOpen('keyboard');
      }
      this.requestUpdate();
    } else if (action === 'activate') {
      if (this.open && this._active && !this._active.disabled) {
        e.preventDefault();
        this._selectOption(this._active);
      } else if (this.allowCustom && this._typed) {
        // Nothing highlighted: the typed text is the value; the key goes on to a surrounding form, which
        // (submitting on this Enter) already sees the new value.
        this._commitText();
      } else if (this.open && this._busy) {
        // The options are on their way: neither give up the search nor submit a form without its answer.
        e.preventDefault();
      } else if (this.open) {
        // Nothing highlighted: close the list; the key goes on to a surrounding form.
        this._close('escape');
      }
    } else if (action === 'close') {
      // Closes this list only (a second Escape reaches an enclosing dialog).
      if (this.open) {
        e.preventDefault();
        e.stopPropagation();
        this._close('escape');
      }
    } else if (!e.defaultPrevented && (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'Home' || key === 'End')) {
      // Text editing keys: the cursor moves in the field, the highlight leaves the list.
      if (this._active) {
        this._active = null;
        this.requestUpdate();
      }
    }
  };

  private _onInputBlur = (): void => {
    this._pressing = false;
    // Committed now, not after the delay: a press on a submit button blurs the field and submits at once.
    if (this.allowCustom && this._typed && !this.disabled) {
      // Closing a `manual` list commits the text (setOpen); without a list it is committed here.
      if (this.manual && this._shown) this._overlay.requestClose('blur');
      if (this._typed) this._commitText(false);
    }
    this._clearBlurTimer();
    this._blurTimer = setTimeout(() => {
      this._blurTimer = undefined;
      // Focus may have returned to the input meanwhile (a click on the list keeps it there).
      if (this.contains(document.activeElement) && document.activeElement?.tagName === 'INPUT') return;
      this._close('blur');
    }, 150);
  };

  /**
   * The option typed text names: by its exact label, else its exact value, else its label ignoring case. The last
   * is for a label that is another word than the value (`germany` for `de`); where the two differ only by case,
   * the case typed is part of the value, so the text names no option.
   */
  private _named(text: string): VoidOption | undefined {
    const options = this._options.filter(o => !o.disabled);
    const t = text.toLowerCase();
    return options.find(o => optionLabel(o) === text)
      ?? options.find(o => o.value === text)
      ?? options.find(o => optionLabel(o).toLowerCase() === t && o.value.toLowerCase() !== t);
  }

  /**
   * With `allow-custom`: makes the typed text the value (or the value of the option it names) and fires `void-change`
   * when the value changed. `close` closes the list now (blur closes it after its delay).
   */
  private _commitText(close = true): void {
    const text = this._query;
    const named = this._named(text);
    const next = named ? named.value : text;
    // A `manual` list is open for typed text only: `_close` settles it after the close.
    if (!(this.manual && close)) this._typed = false;
    this._initial = true;
    // The field keeps showing what will be committed until the list closes.
    if (named) this._query = optionLabel(named);
    if (named && this.manual) this._labels.set(next, this._query);
    const changed = next !== this.value;
    this.value = next;
    if (close) this._close('select');
    if (changed) this.dispatchEvent(new CustomEvent('void-change', { bubbles: true, composed: true, detail: { value: this.value } }));
  }

  private _selectOption(opt: VoidOption): void {
    this._initial = true;
    this.value = opt.value;
    if (this.manual) this._labels.set(opt.value, optionLabel(opt));
    this._close('select');
    this.dispatchEvent(new CustomEvent('void-change', { bubbles: true, composed: true, detail: { value: this.value } }));
  }
}

if (!customElements.get('void-combobox')) {
  customElements.define('void-combobox', VoidCombobox);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-combobox': VoidCombobox;
  }
}
