import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { KeyboardActivation } from '../keyboard-activation.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { activateKeys } from '../keymaps/activation.js';
import { isInDisabledFieldset, watchDisabledAncestors } from '../form-control.js';
import { msg, nameHost } from '../messages.js';

/**
 * Pressable reaction pill with an optional count for acknowledging or voting on items.
 *
 * The glyph or custom image goes in the element's child content (`<void-reaction value="👍" count="3" pressed>👍</void-reaction>`).
 * Clicking or activating fires a cancelable `void-change` event with `{ value, pressed, count }`.
 *
 * @fires {CustomEvent<{ value: string; pressed: boolean; count: number | null }>} void-change - Fired before toggling; `preventDefault()` keeps the previous state.
 */
export class VoidReaction extends VoidElement {
  /** Key bindings for this element's actions, as JSON (`{"activate":["Enter"]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = activateKeys;

  /** Enter and Space fire a real `click`, as on a native button. */
  protected readonly _activation = new KeyboardActivation(this, { disabled: () => this.formDisabled });

  /** Key identifying this reaction in `void-change` events (e.g. an emoji or custom reaction key). */
  @property({ type: String, reflect: true }) value = '';
  /** Whether the current user has active/toggled this reaction. Exposed as `aria-pressed`. */
  @property({ type: Boolean, reflect: true }) pressed = false;
  /** Optional reaction count rendered after the glyph. Reflected to the `count` attribute. */
  @property({ type: Number, reflect: true }) count: number | null = null;
  /** Optional accessible label for the reaction (used when the child glyph is not descriptive on its own). */
  @property({ type: String, reflect: true }) label = '';
  /** Ignore clicks and keys, and take the reaction out of the tab order. A `<fieldset disabled>` ancestor does the same. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /**
   * Status colour of the pressed state: `default`, `error`, `warning`, `caution`, `success`, `info`,
   * `notice` or `highlight`.
   */
  @property({ type: String, reflect: true }) color: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight' = 'default';
  /** Size step: `sm`, `md` (default) or `lg`. */
  @property({ type: String, reflect: true }) size: 'sm' | 'md' | 'lg' = 'md';
  /** How the pressed state shows: `outline` (default) tints and frames; `filled` fills the pill. */
  @property({ type: String, reflect: true }) variant: 'outline' | 'filled' = 'outline';

  private _unwatch: (() => void) | null = null;

  /** Disabled itself or by a `<fieldset disabled>` ancestor. */
  get formDisabled(): boolean {
    return this.disabled || isInDisabledFieldset(this);
  }

  private _syncDisabled(): void {
    const off = this.formDisabled;
    this.setHostAttribute('aria-disabled', off ? 'true' : null);
    this.setHostAttribute('tabindex', off ? '-1' : '0');
  }

  private _syncName(): void {
    const name = this.label || this.value || this.textContent?.trim() || '👍';
    const text = this.count != null
      ? msg(this, 'reaction.count', { name, count: this.count })
      : msg(this, 'reaction.label', { name });
    nameHost(this, text, (attr, val) => this.setHostAttribute(attr, val));
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.setHostAttribute('role', 'button');
    this._syncDisabled();
    this._unwatch = watchDisabledAncestors(this, () => this._syncDisabled());
    this.setHostAttribute('aria-pressed', String(this.pressed));
    this._syncName();
    this.addEventListener('click', this._handleClick);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('click', this._handleClick);
    this._unwatch?.();
    this._unwatch = null;
  }

  updated(changed: Map<string, unknown>): void {
    if (changed.has('pressed')) this.setHostAttribute('aria-pressed', String(this.pressed));
    if (changed.has('disabled')) this._syncDisabled();
    if (changed.has('label') || changed.has('value') || changed.has('count')) this._syncName();
  }

  private _handleClick = (): void => {
    if (this.formDisabled) return;
    const pressed = !this.pressed;
    const count = this.count != null ? Math.max(0, this.count + (pressed ? 1 : -1)) : null;
    const event = new CustomEvent('void-change', {
      bubbles: true,
      composed: true,
      cancelable: true,
      detail: { value: this.value, pressed, count },
    });
    this.dispatchEvent(event);
    if (event.defaultPrevented) return;
    this.pressed = pressed;
    if (count !== null) this.count = count;
  };
}

if (!customElements.get('void-reaction')) {
  customElements.define('void-reaction', VoidReaction);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-reaction': VoidReaction;
  }
}
