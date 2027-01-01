import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { PartsController } from '../parts.js';

/**
 * One option of a `<void-combobox>`, `<void-multiselect>`, or `<void-compose-input>`, inside its
 * `-content` or `-suggestions` part. The option itself is the `role="option"` in the list: the parent
 * gives it an id and writes `aria-selected` (chosen), `active` (highlighted) and, in a combobox,
 * `hidden` while the typed text filters it out. Options of a combobox or a multiselect may sit in
 * `<void-option-group>`s.
 *
 * Beside its label an option may hold two parts: `<void-option-start>`, an icon or an emoji before the label
 * (decoration, hidden from assistive technology), and `<void-option-description>`, a quiet second text at the end,
 * read with the label. Neither is part of the label: only the label is shown once chosen, filtered and jumped to.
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
   * filtering and type-ahead, when its content is more than plain text. Defaults to the option's text content
   * without its `void-option-start` and `void-option-description`.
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

/**
 * Labelled group of `<void-option>`s inside a `<void-combobox-content>` or `<void-multiselect-content>`, what
 * `<optgroup>` is to a native select. Its heading is a `<void-option-group-label>` first in the group, which names
 * the group (`role="group"`) and is not an option: it cannot be highlighted or chosen.
 *
 * Grouped and ungrouped options can be mixed in one list; groups do not nest. Keys, typing and filtering treat the
 * options of a list as one sequence in document order, whatever their group. The picker writes `hidden` on a group
 * while it has no option to show (the typed text filters them all out, or it is empty).
 */
export class VoidOptionGroup extends VoidElement {
  protected readonly _parts = new PartsController(this, {
    tags: ['void-option-group-label'],
    onChange: () => this._wire(),
  });

  /** The name comes from a label part (and not from the author's own `aria-labelledby`). */
  private _labelled = false;

  /** The group is named by its label part. */
  private _wire(): void {
    const label = this._parts.one('void-option-group-label');
    if (label) this.setHostAttribute('aria-labelledby', this._parts.id(label, 'void-option-group-label'));
    else if (this._labelled) this.setHostAttribute('aria-labelledby', null);
    this._labelled = !!label;
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.setHostAttribute('role', 'group');
  }
}

if (!customElements.get('void-option-group')) {
  customElements.define('void-option-group', VoidOptionGroup);
}

/** Hides the groups of a picker's list that have no option to show, with their labels. */
export function syncGroups(parts: PartsController, content: Element | null): void {
  for (const group of parts.within(content, 'void-option-group')) {
    parts.set(group, 'hidden', !group.querySelector('void-option:not([hidden])'));
  }
}

/** Scrolls the highlighted option into view; the first one of a group brings the group's label with it. */
export function revealOption(opt: Element | null): void {
  const group = opt?.closest('void-option-group');
  if (group && group.querySelector('void-option:not([hidden], [disabled])') === opt) {
    group.querySelector('void-option-group-label')?.scrollIntoView?.({ block: 'nearest' });
  }
  opt?.scrollIntoView?.({ block: 'nearest' });
}

/** Parts of an option that are not its label. */
const BESIDE_LABEL = 'void-option-start, void-option-description';

/** The text of an option without the parts beside its label. */
function labelText(node: Node): string {
  if (!(node as Element).firstElementChild) return node.textContent ?? '';
  let text = '';
  for (const n of node.childNodes) {
    if (n.nodeType === 3) text += (n as Text).data;
    else if (n.nodeType === 1 && !(n as Element).matches(BESIDE_LABEL)) text += labelText(n);
  }
  return text;
}

/** What an option is called once chosen: its `label`, else its text, else its value. */
export function optionLabel(opt: Element): string {
  return opt.getAttribute('label') || labelText(opt).trim() || opt.getAttribute('value') || '';
}

/** The icon at the start of an option is decoration: the option is named by its label and its description. */
export function syncOptionParts(parts: PartsController, content: Element | null): void {
  for (const start of parts.within(content, 'void-option-start')) parts.set(start, 'aria-hidden', 'true');
}

declare global {
  interface HTMLElementTagNameMap {
    'void-option': VoidOption;
    'void-option-group': VoidOptionGroup;
  }
}
