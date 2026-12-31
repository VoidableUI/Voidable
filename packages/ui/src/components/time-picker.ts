import { html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { InternalsFormControl } from '../form-control.js';
import { OverlayController } from '../overlay.js';
import { actionFor, uid } from '../keyboard.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { timePickerKeys } from '../keymaps/pickers.js';
import { localeOf, msg } from '../messages.js';
import { useProjection } from '../projection.js';
import { minutesOf, timeOf, timesOfDay, TimeText } from '../time-text.js';
import { TouchScroll } from '../touch-scroll.js';
import { TypedField, type Refusal } from '../typed-field.js';

useProjection();

/**
 * Field for a time of day, shown with a 12 or a 24 hour clock: a text field with a button that opens a list of times.
 *
 * The list opens in the top layer under the field, at the chosen time, else at the time nearest to now. A click on
 * the field, the clock button, Enter or the arrow keys open it; focus stays in the field, and the arrow keys move
 * through the list. Choosing a time, Escape, or a press outside closes it.
 *
 * Any minute can be typed, whatever `step` says, and with either clock: `8:45`, `845`, `8.45`, `8:45 pm`, `8p` and
 * `20:45` are all read, when the field loses focus and on Enter, and `void-change` fires once with the value. A time
 * without AM or PM is taken as written, so `8:45` is the morning. A text that is not a time, or is before `min` or
 * after `max`, is refused: it stays for correction, `error` explains it, the field is `aria-invalid` and described by
 * the message, and the form is not submitted (`badInput`, `rangeUnderflow` or `rangeOverflow`). An empty field clears
 * the value.
 *
 * @fires {CustomEvent<{ value: string }>} void-change - Another time was chosen or typed, or the field was cleared.
 * `preventDefault()` puts the value and the text back to what they were; the list stays closed.
 * @fires {CustomEvent<{ reason: 'trigger' | 'focus' | 'keyboard' | 'api' }>} void-open - The list opened: `trigger`
 * from the clock button, `focus` from a click on the field, `keyboard` from a key.
 * @fires {CustomEvent<{ reason: 'trigger' | 'select' | 'escape' | 'outside' | 'blur' | 'parent' | 'api' }>} void-close -
 * The list is closing. Cancelable when the user caused it.
 */
export class VoidTimePicker extends TypedField(InternalsFormControl(VoidElement)) {
  /** Key bindings for this element's actions, as JSON (`{"close":["Escape"]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = timePickerKeys;

  /** The host's `aria-label` / `aria-labelledby` name the inner control. */
  static override labelTarget = '.void-time-picker-input';

  /**
   * Chosen time as `HH:MM` in 24 hours, whatever clock is shown. It is what the form submits and the reset target.
   * The seconds of a `HH:MM:SS` are not shown.
   */
  @property({ type: String, reflect: true }) value = '';
  /** Earliest time that is taken, as `HH:MM` in 24 hours. The list starts there. */
  @property({ type: String }) min = '';
  /** Latest time that is taken, as `HH:MM` in 24 hours. The list ends there. */
  @property({ type: String }) max = '';
  /** Minutes between the times in the list, counted from midnight. Any minute can be typed all the same. */
  @property({ type: Number }) step = 30;
  /** The clock times are shown with: `h12` (8:45 PM) or `h23` (20:45). Without it the locale decides. It does not change `value`. */
  @property({ attribute: 'hour-cycle', type: String, reflect: true }) hourCycle: 'h12' | 'h23' | '' = '';
  /** Stop the field and its list reacting and exclude the value from the form submission. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /** Size step: `sm`, `md` (default) or `lg`. */
  @property({ type: String, reflect: true }) size: 'sm' | 'md' | 'lg' = 'md';
  /**
   * BCP 47 language tag for the way times are written, such as `de-DE`: the clock where `hour-cycle` does not say,
   * the words for AM and PM, and the order of the parts. Without it the field follows the closest `lang`, and
   * `en-US` where there is none.
   */
  @property({ type: String }) locale = '';
  /** Whether the list of times is showing. Clicking the field or the button toggles it; Escape closes it. */
  @property({ type: Boolean, reflect: true }) open = false;
  /** Hint shown in the field while no time is chosen. Defaults to the `timePicker.placeholder` message (English: `Select time`). */
  @property({ type: String }) placeholder = '';
  /** Status colour of the field: `default`, `error`, `warning`, `caution`, `success`, `info`, `notice` or `highlight`. */
  @property({ type: String, reflect: true }) color: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight' = 'default';
  /**
   * Error message shown under the field; while it is set the field has the error styling, is `aria-invalid`
   * and is described by the message. Set it for a server-side message; inside a `void-field`, set `error` on
   * the `void-field` instead. The time picker also sets it itself, with the reason, when a typed time is not
   * taken, and clears what it set once a valid time is typed or picked. A message you set is left alone.
   * `aria-invalid` also follows the browser's own validation (`required`) once the user has changed the time or
   * a submit is blocked.
   */
  @property({ type: String, reflect: true }) error = '';

  /** The time in the list that the arrow keys are on (`aria-activedescendant`), in minutes; null when they are on none. */
  private _active: number | null = null;
  /** The press on the clock button came from a finger. */
  private _byTouch = false;
  private _cachedText: TimeText | null = null;
  /** Tells a tap from a touch that was scrolling the list; there while connected. */
  private _touch: TouchScroll | null = null;

  private readonly _listId = uid('void-time-picker-list');
  protected readonly _overlay = new OverlayController(this, {
    kind: 'listbox',
    surface: () => this._list,
    isOpen: () => this.open,
    setOpen: open => {
      this.open = open;
    },
    trigger: () => this._field,
    anchor: () => this.querySelector(':scope > .void-time-picker-anchor'),
    // Focus stays in the field (aria-activedescendant). The button gives it to the field, except under a finger,
    // where the on-screen keyboard would cover the list.
    initialFocus: reason => {
      this._reveal(this._nearest(), 'center');
      return reason === 'trigger' && !this._byTouch ? this._field : false;
    },
  });

  private get _list(): HTMLElement | null {
    return this.querySelector<HTMLElement>(':scope > .void-time-picker-list');
  }

  /** Writes and reads times for the locale and the clock in force. */
  private get _text(): TimeText {
    const locale = localeOf(this, this.locale);
    const cycle = this.hourCycle === 'h12' || this.hourCycle === 'h23' ? this.hourCycle : null;
    const cached = this._cachedText;
    if (cached && cached.locale === locale && cached.asked === cycle) return cached;
    return (this._cachedText = new TimeText(locale, cycle));
  }

  private get _times(): number[] {
    return timesOfDay(this.step, minutesOf(this.min), minutesOf(this.max));
  }

  /** The time of the list nearest to what the field says, else to now. */
  private _nearest(): number | null {
    const now = new Date();
    const from = (this._draft !== null ? this._text.read(this._draft) : null)
      ?? minutesOf(this.value)
      ?? now.getHours() * 60 + now.getMinutes();
    return this._times.reduce<number | null>((best, t) => (best === null || Math.abs(t - from) < Math.abs(best - from) ? t : best), null);
  }

  private _optionId(time: number): string {
    return `${this._listId}-${time}`;
  }

  /** Scrolls the list, and nothing around it, to a time. */
  private _reveal(time: number | null, where: 'center' | 'nearest'): void {
    const list = this._list;
    const option = time === null ? null : list?.querySelector<HTMLElement>(`[id="${this._optionId(time)}"]`);
    if (!list || !option) return;
    const box = list.getBoundingClientRect();
    const row = option.getBoundingClientRect();
    if (where === 'center') list.scrollTop += (row.top + row.bottom - box.top - box.bottom) / 2;
    else if (row.top < box.top) list.scrollTop -= box.top - row.top + row.height / 2;
    else if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom + row.height / 2;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this._touch ??= TouchScroll.watch(this);
    this.addEventListener('pointerdown', this._onPress);
    this.addEventListener('click', this._onClick);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._touch?.release();
    this._touch = null;
    this.removeEventListener('pointerdown', this._onPress);
    this.removeEventListener('click', this._onClick);
  }

  protected override _write(value: string): string {
    const time = minutesOf(value);
    return time === null ? value : this._text.show(time);
  }

  protected override _read(text: string): string | Refusal {
    const time = this._text.read(text);
    // Shown as an example, so that people see which clock the field has.
    if (time === null) return { flags: { badInput: true }, message: msg(this, 'timePicker.invalid', { example: this._text.show(20 * 60 + 45) }) };
    const min = minutesOf(this.min);
    const max = minutesOf(this.max);
    if (min !== null && time < min) return { flags: { rangeUnderflow: true }, message: msg(this, 'timePicker.tooEarly', { time: this._text.show(min) }) };
    if (max !== null && time > max) return { flags: { rangeOverflow: true }, message: msg(this, 'timePicker.tooLate', { time: this._text.show(max) }) };
    return timeOf(time);
  }

  protected override _announceChange(): boolean {
    return this.dispatchEvent(new CustomEvent('void-change', { bubbles: true, composed: true, cancelable: true, detail: { value: this.value } }));
  }

  protected override willUpdate(changed: Map<string, unknown>): void {
    super.willUpdate(changed);
    // `min` and `max` can leave no time of the list between them.
    if (this.open && !this._times.length) this.open = false;
    if (!this.open || (this._active !== null && !this._times.includes(this._active))) this._active = null;
    // The refusal names times, which are written another way now.
    if (changed.has('hourCycle') || changed.has('locale')) this._refuseAgain();
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    if (this.open) this._reveal(this._active, 'nearest');
  }

  render() {
    const chosen = minutesOf(this.value);
    // tabindex on the list: a box that scrolls is a tab stop of its own otherwise.
    return html`
      ${this._renderField({
        hint: this.placeholder || msg(this, 'timePicker.placeholder'),
        popup: 'listbox',
        popupId: this._listId,
        toggle: msg(this, 'timePicker.toggle'),
        icon: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--void-icon-stroke-width)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9"></circle>
            <polyline points="12 7 12 12 15.5 14"></polyline>
          </svg>`,
        active: this.open && this._active !== null ? this._optionId(this._active) : null,
        onClick: this._onFieldClick,
        onKeydown: this._onKeydown,
        onToggle: this._onToggle,
      })}
      ${this.open ? html`
        <div class="void-time-picker-list" id=${this._listId} role="listbox" aria-label=${msg(this, 'timePicker.list')} popover="manual" tabindex="-1" @mousedown=${this._keepFocus}>
          ${this._times.map(time => html`<div class="void-time-picker-option" id=${this._optionId(time)} role="option"
            data-time=${timeOf(time)}
            aria-selected=${time === chosen ? 'true' : 'false'}
            ?data-active=${time === this._active}><bdi>${this._text.show(time)}</bdi></div>`)}
        </div>
      ` : nothing}
    `;
  }

  private _toggle(reason: 'trigger' | 'focus' | 'keyboard'): void {
    if (!this.disabled && (this.open || this._times.length)) this._overlay.toggle(reason);
  }

  private _onFieldClick = (): void => this._toggle('focus');

  /** Asked at the press: the click of a touch says it is a mouse's in WebKit. */
  private _onPress = (e: PointerEvent): void => {
    this._byTouch = e.pointerType === 'touch';
  };

  private _onToggle = (e: MouseEvent): void => {
    // A click that no pointer made: a key, assistive technology, a script.
    if (!e.detail) this._byTouch = false;
    this._toggle('trigger');
  };

  protected override _onInput = (e: Event): void => {
    this._draft = (e.target as HTMLInputElement).value;
    // Enter takes the text now, not a time the arrow keys were on.
    this._active = null;
    this.requestUpdate();
  };

  /** A press on the list leaves focus in the field. */
  private _keepFocus = (e: MouseEvent): void => e.preventDefault();

  /** A click on a time of the list; the arrow keys and Enter choose one from the field. */
  private _onClick = (e: MouseEvent): void => {
    const time = (e.target as Element).closest<HTMLElement>('.void-time-picker-option')?.dataset['time'];
    if (time && !this._touch?.scrolled(e)) this._choose(time);
  };

  private _choose(time: string): void {
    if (this.disabled) return;
    const { value, error, _draft, _rejected, _ownError } = this;
    this._draft = null;
    this._accept();
    this.value = time;
    this._overlay.requestClose('select');
    if (minutesOf(time) === minutesOf(value) || this._announceChange()) return;
    // The listener may have written another value: that one stays. A typed time that was not taken is back with its message.
    if (this.value !== time) return;
    Object.assign(this, { value, _draft, _rejected, _ownError });
    if (_rejected && !this.error) this.error = error;
  }

  private _onKeydown = (e: KeyboardEvent): void => {
    if (this.disabled) return;
    const action = actionFor(this, e);
    if (action === 'next' || action === 'previous') {
      const times = this._times;
      if (!times.length) return;
      e.preventDefault();
      if (!this.open) this._overlay.requestOpen('keyboard');
      // The first press goes to the time the list opened at.
      const at = this._active === null ? -1 : times.indexOf(this._active);
      this._active = at < 0 ? this._nearest() : times[(at + (action === 'next' ? 1 : -1) + times.length) % times.length]!;
      this.requestUpdate();
    } else if (action === 'open') {
      e.preventDefault();
      if (!this.open) this._toggle('keyboard');
    } else if (action === 'activate') {
      e.preventDefault();
      if (this.open && this._active !== null) {
        this._choose(timeOf(this._active));
      } else if (this._edited) {
        // Text was typed: the key takes it (it does not open the list).
        this._commit();
        if (!this._rejected && this.open) this._overlay.requestClose('select');
      } else {
        this._toggle('keyboard');
      }
    }
  };
}

if (!customElements.get('void-time-picker')) {
  customElements.define('void-time-picker', VoidTimePicker);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-time-picker': VoidTimePicker;
  }
}
