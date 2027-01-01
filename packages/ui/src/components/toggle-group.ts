import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { actionFor } from '../keyboard.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { toggleGroupKeys, toggleGroupVerticalKeys } from '../keymaps/choice.js';
import { InternalsFormControl, type FormSubmission } from '../form-control.js';
import type { VoidToggle } from './toggle.js';

/**
 * Multi-button toggle set for text editor toolbars and filter chips where one or many options can be active.
 *
 * @fires {CustomEvent<{ value: string[] } | { value: string }>} void-change - The user pressed or released a toggle; `value` is a list with `multiple`. `preventDefault()` puts the group back to what it was.
 */
export class VoidToggleGroup extends InternalsFormControl(VoidElement) {
  /** Key bindings for this element's actions, as JSON (`{"next":["ArrowRight"]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys (horizontal; a vertical group starts with ArrowDown and ArrowUp). */
  static readonly keyMap = toggleGroupKeys;

  /**
   * Comma-separated `value`s of the pressed toggles (`bold,italic`), or the single pressed value. Reflected to the
   * attribute as the pressed toggles change; the form's reset target stays the state it started with. Without it (or with an empty one) the
   * toggles that carry `pressed` in the markup set the initial value (the first of them unless
   * `multiple`); a non-empty `value` wins over their `pressed`.
   */
  @property({ type: String, reflect: true }) value = '';
  /** Let several toggles be pressed at once. Without it pressing one releases the others. */
  @property({ type: Boolean, reflect: true }) multiple = false;
  /** Stop every toggle reacting and exclude the value from the form submission. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /** Size step: `sm`, `md` (default) or `lg`. */
  @property({ type: String, reflect: true }) size: 'sm' | 'md' | 'lg' = 'md';
  /** Status colour of the pressed toggles: `default`, `error`, `warning`, `caution`, `success`, `info`, `notice` or `highlight`. */
  @property({ type: String, reflect: true }) color: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight' = 'default';
  /** Lay the toggles out in a `horizontal` row (default) or a `vertical` column. */
  @property({ type: String, reflect: true }) orientation: 'horizontal' | 'vertical' = 'horizontal';

  connectedCallback(): void {
    super.connectedCallback();
    if (!this.hasUpdated) this._adoptPressed(this._toggles());
    this.setHostAttribute('role', 'group');
    this.addEventListener('void-change', this._handleChildChange as EventListener);
    this.addEventListener('keydown', this._handleKeydown);
    this._syncToggles();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('void-change', this._handleChildChange as EventListener);
    this.removeEventListener('keydown', this._handleKeydown);
  }

  updated(changed: Map<string, unknown>): void {
    if (changed.has('value') || changed.has('disabled') || changed.has('size') || changed.has('color')) {
      this._syncToggles();
    }
  }

  /** Multiple: one entry per pressed toggle. Single: the pressed value, or nothing. */
  protected formSubmission(): FormSubmission {
    if (this.multiple) return this._selectedValues();
    return this.value || null;
  }

  private _toggles(): VoidToggle[] {
    return Array.from(this.querySelectorAll('void-toggle')) as VoidToggle[];
  }

  private _selectedValues(): string[] {
    if (!this.value) return [];
    return this.value.split(',').map(v => v.trim()).filter(Boolean);
  }

  /** A morph may have replaced or added toggles that do not show the group's value yet. */
  protected override morphedCallback(): void {
    this._syncToggles();
  }

  private _syncToggles(): void {
    const selected = this._selectedValues();
    for (const toggle of this._toggles()) this._applyTo(toggle, selected);
  }

  /** @internal Gives one toggle the group's state; toggles call it when they connect after the group (a blocking script in the head, framework rendering). */
  _syncToggle(toggle: VoidToggle): void {
    if (toggle.closest('void-toggle-group') !== this) return;
    if (!this.hasUpdated) this._adoptPressed([toggle]);
    this._applyTo(toggle, this._selectedValues());
  }

  /**
   * Before the first render, with no value of its own from the markup, the
   * group takes its value from toggles written with `pressed` (server
   * markup often marks the pressed toggle rather than the group).
   */
  private _adoptPressed(toggles: VoidToggle[]): void {
    if (this.getAttribute('value')) return;
    const selected = this._selectedValues();
    for (const toggle of toggles) {
      const val = toggle.getAttribute('value') || '';
      if (!val || !toggle.hasAttribute('pressed') || selected.includes(val)) continue;
      if (!this.multiple && selected.length) break;
      selected.push(val);
    }
    const next = selected.join(',');
    if (next !== this.value) this.value = next;
  }

  private _applyTo(toggle: VoidToggle, selected: string[]): void {
    const val = toggle.getAttribute('value') || '';
    toggle.pressed = selected.includes(val);
    if (this.disabled) {
      toggle.disabled = true;
    }
    toggle.size = this.size;
    if (this.color !== 'default') {
      toggle.color = this.color;
    }
  }

  private _handleChildChange = (e: CustomEvent): void => {
    const target = e.target as Element;
    const toggle = target.closest('void-toggle') as VoidToggle | null;
    if (!toggle || toggle.closest('void-toggle-group') !== this) return;

    e.stopImmediatePropagation();
    // Refused on the toggle itself, which puts itself back.
    if (e.defaultPrevented) return;

    if (this.formDisabled) {
      // e.g. inside <fieldset disabled>: undo the toggle's own flip.
      this._syncToggles();
      return;
    }

    const toggleValue = toggle.getAttribute('value') || '';
    if (!toggleValue) return;

    const before = this.value;
    let after: string;
    let kept: boolean;
    if (this.multiple) {
      const selected = this._selectedValues();
      const idx = selected.indexOf(toggleValue);
      if (idx >= 0) {
        selected.splice(idx, 1);
      } else {
        selected.push(toggleValue);
      }
      this.value = after = selected.join(',');

      // sync pressed state back since the toggle already toggled itself
      this._syncToggles();

      kept = this.dispatchEvent(new CustomEvent('void-change', {
        bubbles: true,
        composed: true,
        cancelable: true,
        detail: { value: selected },
      }));
    } else {
      // single mode — clicking the already-selected toggle deselects it
      const newValue = this.value === toggleValue ? '' : toggleValue;
      this.value = after = newValue;

      // sync pressed state back
      this._syncToggles();

      kept = this.dispatchEvent(new CustomEvent('void-change', {
        bubbles: true,
        composed: true,
        cancelable: true,
        detail: { value: newValue },
      }));
    }
    if (kept) return;
    // The listener may have written another value: that one stays.
    if (this.value === after) this.value = before;
    this._syncToggles();
  };

  private _handleKeydown = (e: KeyboardEvent): void => {
    // Inside a toolbar the toggles are among the toolbar's controls: its arrow keys move across them and on to
    // the controls beside the group, so the group leaves the keys alone.
    if (this.closest('void-toolbar')) return;
    const toggles = this._toggles().filter(t => !t.disabled);
    if (!toggles.length) return;

    const action = actionFor(this, e, this.orientation === 'horizontal' ? toggleGroupKeys : toggleGroupVerticalKeys);
    if (action !== 'next' && action !== 'previous') return;

    e.preventDefault();
    const currentIndex = toggles.indexOf(e.target as VoidToggle);
    let nextIndex: number;
    if (action === 'next') {
      nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % toggles.length;
    } else {
      nextIndex = currentIndex < 0 ? toggles.length - 1 : (currentIndex - 1 + toggles.length) % toggles.length;
    }
    toggles[nextIndex].focus();
  };
}

if (!customElements.get('void-toggle-group')) {
  customElements.define('void-toggle-group', VoidToggleGroup);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-toggle-group': VoidToggleGroup;
  }
}
