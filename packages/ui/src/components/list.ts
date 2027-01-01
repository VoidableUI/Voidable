import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { KeyboardActivation } from '../keyboard-activation.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { activateKeys } from '../keymaps/activation.js';
import { RowSlide, ROW_ACTION } from '../row-slide.js';
import { TouchScroll } from '../touch-scroll.js';

/** What a user can operate inside a row. A `<void-button>` is found by the role it gives itself. */
const CONTROL = [
  'a[href], area[href], button, input:not([type="hidden"]), select, textarea, summary, iframe, audio[controls], video[controls]',
  '[contenteditable]:not([contenteditable="false"]), [tabindex]:not([tabindex^="-"])',
  ...['button', 'link', 'checkbox', 'switch', 'radio', 'combobox', 'textbox', 'slider', 'spinbutton'].map(role => `[role="${role}"]`),
].join(', ');

/** A control that is a word to press, so that it can be the one that does what the row does. */
const PRESS = 'a[href], area[href], button, summary, [role="button"], [role="link"]';
/**
 * What is never the row: content that floats over the page, and the label of a control, whose text is not in the control
 * itself.
 */
const APART = '[popover], dialog, [role="menu"], [role="dialog"], [role="listbox"], label, void-checkbox, void-radio, void-switch';

/**
 * Whether a press on `target` was on something in `row` with a purpose of its own: an icon button (a chevron, a star,
 * three dots), a checkbox, a switch or a field, or the open menu of a button. A link or a button that shows a word is
 * not: it does what the row does.
 */
function hasOwnPurpose(row: Element, target: EventTarget | null): boolean {
  for (let el = target instanceof Element ? target : null; el && el !== row; el = el.parentElement) {
    if (el.matches(APART)) return true;
    if (!el.matches(CONTROL)) continue;
    // A <void-button> around a native button or link: the word may be beside it, so ask the outer one.
    const control = el.closest('void-button') ?? el;
    return !el.matches(PRESS) || control.matches('[icon-only], [symbol-only], [aria-pressed]') || !control.textContent!.trim();
  }
  return false;
}

/**
 * Structured item list for menus, option sets, and content feeds with consistent spacing and optional dividers.
 *
 * It is a list to assistive technology (`role="list"`) until a row in it is itself a button (an `interactive` item with
 * no control of its own). ARIA allows no buttons directly in a list, so it is a `group` then: name it with `aria-label`.
 */
export class VoidList extends VoidElement {
  /** Draw a hairline between items. */
  @property({ type: Boolean, reflect: true }) dividers = false;

  /** The rows in this list, each with whether it is a button. */
  private _rows = new Map<VoidListItem, boolean>();
  private _buttons = 0;
  /** The row a finger touched last, as far as it can slide. */
  private _slide: RowSlide | null = null;

  constructor() {
    super();
    // One listener for all rows: a row with actions costs nothing until a finger lands on it.
    this.addEventListener('touchstart', this._onTouchStart, { capture: true, passive: true });
  }

  connectedCallback(): void {
    super.connectedCallback();
    this._syncRole();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._endSlide();
  }

  private _onTouchStart = (e: TouchEvent): void => {
    // A second finger: the row that slides sees it too and goes back by itself.
    if (e.touches.length > 1 || !(e.target instanceof Element)) return;
    this._endSlide();
    const row = e.target.closest('void-list-item');
    if (row instanceof VoidListItem && row.closest('void-list') === this) this._slide = RowSlide.start(this, row, e.touches[0]);
  };

  /** @internal Ends a slide at once, of any row or only of `row`: it left the list. */
  _endSlide(row?: VoidListItem): void {
    if (row && this._slide?.row !== row) return;
    this._slide?.end();
    this._slide = null;
  }

  /** @internal Whether a row is a button, so that the list is a group. */
  get _isGroup(): boolean {
    return this._buttons > 0;
  }

  /** @internal A row says whether it is a button, or with `null` that it left. */
  _setRow(row: VoidListItem, button: boolean | null): void {
    const was = this._isGroup;
    if (this._rows.get(row)) this._buttons--;
    if (button === null) this._rows.delete(row);
    else this._rows.set(row, button);
    if (button) this._buttons++;
    if (was === this._isGroup) return;
    this._syncRole();
    for (const other of this._rows.keys()) other._syncRole();
  }

  private _syncRole(): void {
    this.setHostAttribute('role', this._isGroup ? 'group' : 'list');
  }
}

if (!customElements.get('void-list')) {
  customElements.define('void-list', VoidList);
}

/**
 * Individual selectable item within a VoidList.
 *
 * An `interactive` item is a button: it has `role="button"`, a tab stop, and Enter and Space press it. An item that
 * holds a link, a button or another control of its own stays a plain list item without a tab stop, and that control is
 * what the keyboard reaches: pressing a link or a button with a word fires `void-click` too, so make it the one that
 * does what the row does. An icon button, a toggle, a checkbox, a switch or a field in the item, and what is chosen in
 * the menu of a button, do their own work and fire no `void-click`.
 *
 * Actions of the row (archive, delete) go last in it, each a button in a `<void-list-item-action>` with a `side`. A finger
 * slides the row to do them, and a mouse or the keyboard finds the same buttons at the end of the row. Sliding far
 * enough clicks the button, so one click handler serves all of them, and neither fires `void-click`.
 */
export class VoidListItem extends VoidElement {
  /** Key bindings for this element's actions, as JSON (`{"activate":["Enter"]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = activateKeys;

  /**
   * Mark the item as the current choice: it is drawn highlighted and exposed as `aria-current="true"`. Another
   * `aria-current` value you write yourself (`page`) is kept.
   */
  @property({ type: Boolean, reflect: true }) selected = false;
  /** Dim the item and stop it firing `void-click`. An `interactive` item leaves the tab order and is announced as unavailable. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /**
   * Make the item behave like a button: a hover and focus style, a tab stop, and a click, Enter or Space fires
   * `void-click`. Without it the item is static and fires nothing. A touch that scrolls the list is not a click.
   */
  @property({ type: Boolean, reflect: true }) interactive = false;

  /** Enter and Space fire a real `click`, as on a native button. A control inside the row keeps its own keys. */
  protected readonly _activation = new KeyboardActivation(this, {
    disabled: () => this.disabled,
    when: () => this._isButton,
  });

  /** Tells a tap from a touch that was scrolling; there while connected and `interactive`. */
  private _touch: TouchScroll | null = null;
  /** The list the row is in, while connected. */
  private _list: VoidList | null = null;
  /** Sees a control arrive in the row or leave it; there while connected and `interactive`. */
  private _observer: MutationObserver | null = null;
  /** The row holds a control of its own. */
  private _hasControl = false;
  /** The row wrote button attributes, so they are its to take off. */
  private _wroteButton = false;
  /** The row wrote `aria-current`. */
  private _wroteCurrent = false;

  /** The row itself is the button. */
  private get _isButton(): boolean {
    return this.interactive && !this._hasControl;
  }

  connectedCallback(): void {
    super.connectedCallback();
    const list = this.closest('void-list');
    this._list = list instanceof VoidList ? list : null;
    this._watch();
    this._syncState();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._unwatch();
    this._list?._setRow(this, null);
    this._list?._endSlide(this);
    this._list = null;
  }

  private _watch(): void {
    if (!this.interactive || !this.isConnected) return;
    this._touch ??= TouchScroll.watch(this);
    this._hasControl = !!this.querySelector(CONTROL);
    if (this._observer) return;
    this._observer = new MutationObserver(() => {
      const has = !!this.querySelector(CONTROL);
      if (has === this._hasControl) return;
      this._hasControl = has;
      this._syncState();
    });
    this._observer.observe(this, {
      subtree: true, childList: true, attributes: true,
      attributeFilter: ['href', 'role', 'tabindex', 'type', 'contenteditable', 'controls'],
    });
  }

  private _unwatch(): void {
    this._touch?.release();
    this._touch = null;
    this._observer?.disconnect();
    this._observer = null;
  }

  protected override updated(_changed: Map<string, unknown>): void {
    super.updated(_changed);
    if (_changed.has('interactive')) {
      if (this.interactive) {
        this.addEventListener('click', this._handleClick);
        this._watch();
      } else {
        this.removeEventListener('click', this._handleClick);
        this._unwatch();
      }
    }
    if (this.isConnected && ['interactive', 'disabled', 'selected'].some(name => _changed.has(name))) this._syncState();
  }

  /** Writes what assistive technology and the Tab key see of the row. */
  private _syncState(): void {
    const button = this._isButton;
    this._list?._setRow(this, button);
    this._syncRole();
    if (button || this._wroteButton) {
      this.setHostAttribute('tabindex', button ? (this.disabled ? '-1' : '0') : null);
      this.setHostAttribute('aria-disabled', button && this.disabled ? 'true' : null);
      this._wroteButton = button;
    }
    const current = this.getAttribute('aria-current');
    if (this.selected && (current === null || current === 'true')) {
      this.setHostAttribute('aria-current', 'true');
      this._wroteCurrent = true;
    } else if (!this.selected && this._wroteCurrent) {
      if (current === 'true') this.setHostAttribute('aria-current', null);
      this._wroteCurrent = false;
    }
  }

  /** @internal A row beside a button is no list item: the list is a group then. */
  _syncRole(): void {
    this.setHostAttribute('role', this._isButton ? 'button' : this._list?._isGroup ? null : 'listitem');
  }

  private _handleClick = (e: MouseEvent): void => {
    if (this.disabled) return;
    // An action of the row is not the row: a mail that is archived does not open too.
    if (e.target instanceof Element && this.contains(e.target.closest(ROW_ACTION))) return;
    if (this._touch?.scrolled(e)) {
      // Nor does a link in the row open.
      e.preventDefault();
      return;
    }
    if (hasOwnPurpose(this, e.target)) return;
    this.dispatchEvent(new CustomEvent('void-click', {
      bubbles: true,
      composed: true,
      detail: {},
    }));
  };

}

if (!customElements.get('void-list-item')) {
  customElements.define('void-list-item', VoidListItem);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-list': VoidList;
    'void-list-item': VoidListItem;
  }
}
