import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';

/**
 * One option of a `<void-combobox>`, `<void-multiselect>`, or `<void-compose-input>`, inside its
 * `-content` or `-suggestions` part. The option itself is the `role="option"` in the list: the parent
 * gives it an id and writes `aria-selected` (chosen), `active` (highlighted) and, in a combobox,
 * `hidden` while the typed text filters it out.
 */
export class VoidOption extends VoidElement {
  /**
   * Value this option contributes when chosen: what the parent `void-combobox`, `void-multiselect`, or
   * `void-compose-input` reports and submits. The option's text content is what the user sees.
   */
  @property({ type: String, reflect: true }) value = '';
  /**
   * Mark the option as chosen. In a `void-multiselect` it is the option's state (any number may be selected);
   * in a `void-combobox` it is the initial choice when the combobox has no `value`.
   */
  @property({ type: Boolean, reflect: true }) selected = false;
  /** A disabled option is listed but cannot be highlighted or chosen. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /**
   * Text shown for the option once chosen (in the combobox field, on a multiselect chip) and used for
   * filtering and type-ahead, when its content is more than plain text (an icon, a second line). Defaults to
   * the option's text content.
   */
  @property({ type: String }) label = '';

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    // Let the owning picker re-wire (and re-submit) on programmatic changes.
    const changedAny = ['selected', 'disabled', 'label', 'value'].some(k => changed.has(k) && changed.get(k) !== undefined);
    if (changedAny) {
      (this.closest('void-multiselect') ?? this.closest('void-combobox') ?? this.closest('void-compose-input'))?.requestUpdate();
    }
  }
}

if (!customElements.get('void-option')) {
  customElements.define('void-option', VoidOption);
}

/** What an option is called once chosen: its `label`, else its text, else its value. */
export function optionLabel(opt: Element): string {
  return opt.getAttribute('label') || opt.textContent?.trim() || opt.getAttribute('value') || '';
}

declare global {
  interface HTMLElementTagNameMap {
    'void-option': VoidOption;
  }
}
