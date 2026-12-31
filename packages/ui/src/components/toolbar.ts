import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { actionFor } from '../keyboard.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { toolbarKeys, toolbarVerticalKeys } from '../keymaps/toolbar.js';

/** The controls a toolbar moves between with the arrow keys. Fields keep their own tab stop. */
const ITEM_SELECTOR = 'void-button, void-toggle, button, a[href], [role="button"]';

/**
 * Where a control is not the toolbar's: inside a surface that opens over the page, or inside a widget that is a
 * tab stop of its own and moves with the arrow keys itself.
 */
const FOREIGN_SELECTOR = [
  'void-popover-content', 'void-hover-card-content', 'void-tooltip-content', 'void-dropdown-menu-content',
  'void-menu-content', 'void-nav-menu-content', 'void-combobox-content', 'void-multiselect-content',
  'void-compose-input-suggestions', 'void-menu', 'void-segmented-control', 'void-tabs', 'void-tree',
  'void-radio-group', '[popover]', 'dialog',
].join(', ');

/** Elements a toolbar control may sit in: they pass focus through to the control they wrap. */
const TRANSPARENT = new Set([
  'void-popover', 'void-popover-trigger', 'void-dropdown-menu', 'void-dropdown-menu-trigger', 'void-tooltip',
  'void-tooltip-trigger', 'void-hover-card', 'void-hover-card-trigger', 'void-toggle-group', 'void-lightbox-trigger',
  'void-compose-input-toolbar',
]);

/** A key typed here belongs to the control: arrow keys move the caret or change the value. */
const EDITABLE_SELECTOR = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/**
 * A row (or column) of controls that is one tab stop: the WAI-ARIA toolbar pattern, for the formatting buttons of
 * an editor, the actions above a list, or the controls in a composer header.
 *
 * `role="toolbar"`. Its buttons, toggles and links (`<void-button>`, `<void-toggle>`, a native `<button>`,
 * `<a href>`, and those wrapped in a `<void-popover-trigger>` or `<void-dropdown-menu-trigger>`) take turns being
 * the tab stop (roving `tabindex`): Tab enters the toolbar on the one last focused, else the first, and Arrow
 * keys, Home and End move between them. Disabled and hidden controls are skipped. Text fields, selects and other
 * form fields keep their own tab stop and their own arrow keys, and so do the controls inside an open popover or
 * menu. Use `<void-divider orientation="vertical">` between groups, `<void-spacer>` to push what follows to the
 * far end. Give it a name with `label` (or `aria-label` / `aria-labelledby`).
 */
export class VoidToolbar extends VoidElement {
  /** Key bindings for this element's actions, as JSON (`{"next":["ArrowRight"]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys (horizontal; a vertical toolbar starts with ArrowDown and ArrowUp). */
  static readonly keyMap = toolbarKeys;

  /** Lay the controls out in a `horizontal` row (default) or a `vertical` column; the arrow keys follow. Exposed as `aria-orientation`. */
  @property({ type: String, reflect: true }) orientation: 'horizontal' | 'vertical' = 'horizontal';
  /**
   * Let the search field (`<void-input>`, `<void-action-input>`) take the rest of the row; what stands beside it, such as
   * a `<void-select>`, keeps its width. Without it the field is at most 20rem wide. For a horizontal toolbar.
   */
  @property({ type: Boolean, reflect: true }) stretch = false;
  /** The toolbar's accessible name (`Formatting`), written as `aria-label` unless the author gave an `aria-label` or `aria-labelledby`. */
  @property({ type: String, reflect: true }) label = '';

  /** The control that is the tab stop. */
  private _active: HTMLElement | null = null;
  /** The `tabindex` each control had before the toolbar wrote one, to give back when it leaves. */
  private _original = new Map<HTMLElement, string | null>();
  private _observer: MutationObserver | null = null;
  private _queued = false;
  /** Whether the host's `aria-label` is the toolbar's own (from `label`). */
  private _wroteLabel = false;

  connectedCallback(): void {
    super.connectedCallback();
    this.setHostAttribute('role', 'toolbar');
    this.setHostAttribute('aria-orientation', this.orientation);
    this.addEventListener('keydown', this._handleKeydown);
    this.addEventListener('focusin', this._handleFocusin);
    this._observer ??= new MutationObserver(() => this._requestSync());
    this._observer.observe(this, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled', 'aria-disabled', 'hidden', 'tabindex', 'href', 'role', 'popover', 'open'],
    });
    this._sync();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('keydown', this._handleKeydown);
    this.removeEventListener('focusin', this._handleFocusin);
    this._observer?.disconnect();
    for (const el of [...this._original.keys()]) this._release(el);
    this._active = null;
  }

  updated(changed: Map<string, unknown>): void {
    if (changed.has('orientation')) this.setHostAttribute('aria-orientation', this.orientation);
    if (changed.has('label')) this._syncLabel();
  }

  /** A morph may have replaced, added or re-enabled controls. */
  protected override morphedCallback(): void {
    this._sync();
  }

  /** @internal The controls the arrow keys move between, in document order. */
  get _items(): HTMLElement[] {
    const seen = new Set<HTMLElement>();
    for (const el of this.querySelectorAll<HTMLElement>(ITEM_SELECTOR)) {
      const target = this._focusTarget(el);
      if (target && this._usable(target)) seen.add(target);
    }
    return [...seen];
  }

  /** The element that takes focus for `el`: the inner link or button of a link `<void-button>`, else `el`. */
  private _focusTarget(el: HTMLElement): HTMLElement | null {
    if (el.localName === 'void-button') {
      return el.querySelector<HTMLElement>(':scope > a[href], :scope > button') ?? el;
    }
    return el;
  }

  /**
   * True when nothing but wrappers stands between `el` and the toolbar: a `<button>` rendered inside a select or
   * a date picker is that component's, not the toolbar's.
   */
  private _direct(el: HTMLElement): boolean {
    for (let n = el.parentElement; n && n !== this; n = n.parentElement) {
      if (!n.localName.startsWith('void-')) continue;
      if (TRANSPARENT.has(n.localName)) continue;
      if (n.localName === 'void-button' && n === el.parentElement) continue;
      return false;
    }
    return true;
  }

  private _usable(el: HTMLElement): boolean {
    if (el.closest('void-toolbar') !== this || !this._direct(el)) return false;
    const foreign = el.closest(FOREIGN_SELECTOR);
    if (foreign && this.contains(foreign)) return false;
    if (el.matches(EDITABLE_SELECTOR)) return false;
    const host = el.parentElement?.localName === 'void-button' ? el.parentElement : el;
    for (const node of [el, host]) {
      if (node.hasAttribute('disabled') || node.getAttribute('aria-disabled') === 'true') return false;
    }
    if (el.closest('fieldset[disabled]')) return false;
    // Hidden by the author, between the control and the toolbar.
    for (let n: Element | null = el; n && n !== this; n = n.parentElement) {
      if (n.hasAttribute('hidden') || n.getAttribute('aria-hidden') === 'true' || (n as HTMLElement).inert) return false;
    }
    return true;
  }

  private _requestSync(): void {
    if (this._queued) return;
    this._queued = true;
    queueMicrotask(() => {
      this._queued = false;
      if (this.isConnected) this._sync();
    });
  }

  /** Writes the roving tab stop: `tabindex="0"` on the active control, `-1` on every other one. */
  private _sync(): void {
    const items = this._items;
    for (const el of [...this._original.keys()]) {
      if (!items.includes(el)) this._release(el);
    }
    if (!this._active || !items.includes(this._active)) {
      const focused = this.ownerDocument.activeElement as HTMLElement | null;
      this._active = (focused && items.includes(focused) ? focused : items[0]) ?? null;
    }
    for (const el of items) this._write(el, el === this._active ? '0' : '-1');
    this._syncLabel();
  }

  private _write(el: HTMLElement, value: string): void {
    if (!this._original.has(el)) this._original.set(el, el.getAttribute('tabindex'));
    if (el.getAttribute('tabindex') !== value) el.setAttribute('tabindex', value);
  }

  /** Gives a control that left the toolbar (or became disabled or hidden) the `tabindex` it had before. */
  private _release(el: HTMLElement): void {
    const was = this._original.get(el);
    this._original.delete(el);
    // A control that became disabled manages its own tabindex: leave what it wrote.
    if (el.isConnected && this.contains(el) && !this._usable(el) && el.getAttribute('tabindex') === '-1') return;
    if (was === null || was === undefined) {
      // A Voidable control writes its own tab stop: put it back to the default a native control would have.
      if (el.localName.startsWith('void-')) el.setAttribute('tabindex', '0');
      else el.removeAttribute('tabindex');
    } else if (el.getAttribute('tabindex') !== was) {
      el.setAttribute('tabindex', was);
    }
  }

  private _syncLabel(): void {
    const authored = (this.hasAttribute('aria-label') && !this._wroteLabel) || this.hasAttribute('aria-labelledby');
    if (this.label && !authored) {
      this.setHostAttribute('aria-label', this.label);
      this._wroteLabel = true;
    } else if (this._wroteLabel && (!this.label || this.hasAttribute('aria-labelledby'))) {
      this.setHostAttribute('aria-label', null);
      this._wroteLabel = false;
    }
  }

  private _itemOf(target: EventTarget | null): HTMLElement | null {
    if (!(target instanceof HTMLElement)) return null;
    const items = this._items;
    for (let n: HTMLElement | null = target; n && n !== this; n = n.parentElement) {
      if (items.includes(n)) return n;
    }
    return null;
  }

  private _handleFocusin = (e: FocusEvent): void => {
    const item = this._itemOf(e.target);
    if (!item || item === this._active) return;
    this._active = item;
    this._sync();
  };

  private _handleKeydown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (!target || target.matches(EDITABLE_SELECTOR)) return;
    const foreign = target.closest(FOREIGN_SELECTOR);
    if (foreign && this.contains(foreign)) return;
    const current = this._itemOf(target);
    if (!current) return;
    const action = actionFor(this, e, this.orientation === 'vertical' ? toolbarVerticalKeys : toolbarKeys);
    if (!action) return;
    const items = this._items;
    const index = items.indexOf(current);
    let next: HTMLElement | undefined;
    if (action === 'next') next = items[(index + 1) % items.length];
    else if (action === 'previous') next = items[(index - 1 + items.length) % items.length];
    else if (action === 'first') next = items[0];
    else if (action === 'last') next = items[items.length - 1];
    if (!next) return;
    e.preventDefault();
    this._active = next;
    this._sync();
    next.focus();
  };
}

if (!customElements.get('void-toolbar')) {
  customElements.define('void-toolbar', VoidToolbar);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-toolbar': VoidToolbar;
  }
}
