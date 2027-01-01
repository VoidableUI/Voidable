import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { KeyboardActivation } from '../keyboard-activation.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { activateKeys } from '../keymaps/activation.js';
import { RowSlide, ROW_ACTION } from '../row-slide.js';
import { listKeys } from '../keymaps/list.js';
import { actionFor } from '../keyboard.js';
import { localeOf } from '../messages.js';
import { TouchScroll } from '../touch-scroll.js';
import type { VoidCheckbox } from './checkbox.js';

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

/** What opens over the page from inside a row or the bar: its clicks and keys are its own. */
const SURFACE = '[popover], dialog';

/** The checkbox that selects the row `el` is in: one that holds the row's avatar. */
const selectorOf = (row: Element): VoidCheckbox | null =>
  row.querySelector<HTMLElement>('void-checkbox > void-avatar')?.parentElement as VoidCheckbox | null;

/** A count as the reader's locale writes it; plain digits for a `lang` that is none. */
function formatCount(n: number, locale: string): string {
  try {
    return new Intl.NumberFormat(locale).format(n);
  } catch {
    return String(n);
  }
}

/** The list that fills in a bar: with two lists on one bar, only one puts back what it finds changed. */
const barOwners = new WeakMap<HTMLElement, VoidList>();
/** What the list writes on a bar or reads from it, and a server that draws it again may change. */
const BAR_ATTRIBUTES = ['hidden', 'checked', 'indeterminate', 'data-replaces', 'data-count', 'data-select-all'];

const isChecked = (box: VoidCheckbox): boolean => box.checked ?? box.hasAttribute('checked');

/**
 * Structured item list for menus, option sets, and content feeds with consistent spacing and optional dividers.
 *
 * It is a list to assistive technology (`role="list"`) until a row in it is itself a button (an `interactive` item with
 * no control of its own). ARIA allows no buttons directly in a list, so it is a `group` then: name it with `aria-label`.
 *
 * **Selecting several rows.** Put a row's `<void-avatar>` inside a `<void-checkbox>` with a `value` and a name
 * (`aria-label="Select Sam Rivera"`), and the row can be selected. With the touch interface the avatar turns into a check
 * circle while the list is `selecting`; without it a square checkbox stands before the avatar. The first row checked starts
 * selecting: from then on a press anywhere on a row checks it and does not open it, Shift adds a range, and Escape ends it.
 * Your application owns the selection: write `checked` on the checkboxes, and read `void-change`, or refuse it.
 *
 * @fires {CustomEvent<{ value: string[], all: boolean, selecting: boolean }>} void-change - The user changed which rows are selected. `preventDefault()` puts the selection, `selecting` and the bar back to what they were.
 */
export class VoidList extends VoidElement {
  /** Key bindings for this element's actions, as JSON (`{"cancel":[]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = listKeys;

  /** Draw a hairline between items. */
  @property({ type: Boolean, reflect: true }) dividers = false;
  /**
   * The user is selecting rows: a press on a row checks it instead of opening it. The list writes it while a row is checked.
   * Set it to start with no row checked (a "Select" button); remove it to end selecting and uncheck every row.
   */
  @property({ type: Boolean, reflect: true }) selecting = false;
  /**
   * The `id` of the bar with the actions for the selected rows, usually a `<void-toolbar hidden>`. The list shows it while
   * `selecting`, writes the number of selected rows into its `data-count` element, and wires its
   * `<void-checkbox data-select-all>` and its `data-clear-selection` button. `data-replaces="id"` on the bar names what is hidden meanwhile.
   */
  @property({ type: String, reflect: true, attribute: 'selection-bar' }) selectionBar = '';
  /**
   * How many rows there are in all, when the list holds only some of them (more load later, or stay on the server).
   * "Select all" then means all of them: it sets `all-selected`. Without it, "Select all" covers the rows in the list.
   */
  @property({ type: Number, reflect: true, attribute: 'total-rows' }) totalRows: number | null = null;
  /** Every one of the `total-rows` is selected, also those not in the list: a row added now is checked. Unchecking a row ends it. */
  @property({ type: Boolean, reflect: true, attribute: 'all-selected' }) allSelected = false;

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

  /** Sees rows come, go and change, whoever changes them. */
  private _observer: MutationObserver | null = null;
  /** There while connected with rows that can be selected. */
  private _touch: TouchScroll | null = null;
  /** The checkboxes seen before: a new one is checked while `all-selected`. */
  private _seen = new WeakSet<Element>();
  /** How many rows were checked at the last look. */
  private _count = 0;
  /** The row checked or unchecked last, where a range starts. */
  private _anchor: VoidCheckbox | null = null;
  /** Where focus returns to: that row, or the one that followed it when it is gone. */
  private _back: VoidCheckbox | null = null;
  /** The checkboxes at the last look, in order. */
  private _order: VoidCheckbox[] = [];
  /** Shift was held for the click a checkbox is about to report. */
  private _shift = false;
  /** The last press came from the keyboard. */
  private _byKey = false;
  /** The bar that is listened to. */
  private _bar: HTMLElement | null = null;
  /** What the bar takes the place of, while it does. */
  private _replaced: HTMLElement | null = null;
  /** Sees anyone else write on the bar, take it away or bring another one; there while selecting. */
  private _barObserver: MutationObserver | null = null;
  /** What it observes: the root, the bar and what that replaces. */
  private _watched: Array<Node | null> = [];

  connectedCallback(): void {
    super.connectedCallback();
    this._syncRole();
    this.addEventListener('click', this._onClickCapture, true);
    this.addEventListener('mousedown', this._onMousedown);
    this.addEventListener('pointerdown', this._onPointerdown, true);
    this.addEventListener('keydown', this._onKeydownCapture, true);
    this.addEventListener('keydown', this._onKeydown);
    this.addEventListener('void-change', this._onBoxChange);
    this._observer ??= new MutationObserver(() => this._syncSelection());
    this._observer.observe(this, {
      subtree: true, childList: true, attributes: true, attributeFilter: ['checked', 'disabled', 'aria-disabled', 'hidden'],
    });
    this._syncSelection();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._endSlide();
    this.removeEventListener('click', this._onClickCapture, true);
    this.removeEventListener('mousedown', this._onMousedown);
    this.removeEventListener('pointerdown', this._onPointerdown, true);
    this.removeEventListener('keydown', this._onKeydownCapture, true);
    this.removeEventListener('keydown', this._onKeydown);
    this.removeEventListener('void-change', this._onBoxChange);
    this._observer?.disconnect();
    this._touch?.release();
    this._touch = null;
    this._barObserver?.disconnect();
    this._watched = [];
    const bar = this._bar;
    this._listenTo(null);
    // Taken away for good, and not only moved: its bar goes too, unless a new list has it now.
    if (bar && this.selecting) queueMicrotask(() => { if (!this.isConnected && barOwners.get(bar) === this) this._showBar(bar, false); });
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    if (!this.isConnected) return;
    // The application ended it.
    if (changed.get('selecting') === true && !this.selecting && this._count) {
      for (const box of this._boxes()) box.checked = false;
      this.allSelected = false;
    }
    if (changed.has('allSelected') && this.allSelected) this._seen = new WeakSet();
    if (['selecting', 'selectionBar', 'totalRows', 'allSelected'].some((name) => changed.has(name))) this._syncSelection();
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

  // ── Selecting ─────────────────────────────────────────────────────────────

  /** The checkboxes that select a row of this list, in document order. */
  private _boxes(): VoidCheckbox[] {
    return (Array.from(this.getElementsByTagName('void-checkbox')) as VoidCheckbox[]).filter((box) => this._owns(box));
  }

  private _owns(box: Element): boolean {
    const row = box.closest('void-list-item');
    return !!row && row.closest('void-list') === this && selectorOf(row) === box;
  }

  /** Whether the user can check it: shown and not disabled. */
  private _usable(box: VoidCheckbox): boolean {
    const row = box.closest('void-list-item')!;
    return !row.hasAttribute('disabled') && !box.hasAttribute('disabled') && box.getAttribute('aria-disabled') !== 'true' && !row.closest('[hidden]');
  }

  /**
   * Reads the checkboxes, whoever wrote them, and brings `selecting` and the bar in line. Fires nothing. With `repair`
   * only the bar changed, under the list's hands: that gives the list no claim to a bar it shares.
   */
  private _syncSelection(repair = false): void {
    if (!this.getElementsByTagName('void-checkbox').length && !this._count && !this.selecting) return;
    const boxes = this._boxes();
    if (boxes.length) this._touch ??= TouchScroll.watch(this);
    this._follow(boxes);
    for (const box of boxes) {
      if (this.allSelected && !isChecked(box) && this._usable(box)) {
        if (this._seen.has(box)) this.allSelected = false;
        else box.checked = true;
      }
      this._seen.add(box);
    }
    this._count = this._settle(boxes);
    this._paintBar(boxes);
    this._watchBar(repair);
  }

  /** The row toggled last may be gone, or drawn again as another element with the same value. */
  private _follow(boxes: VoidCheckbox[]): void {
    const again = (gone: VoidCheckbox | null): VoidCheckbox | null =>
      !gone || boxes.includes(gone) ? gone : boxes.find((box) => box.value === gone.value) ?? null;
    if (this._back && !boxes.includes(this._back)) {
      const at = this._order.indexOf(this._back);
      const near = [this._back, ...this._order.slice(at + 1), ...this._order.slice(0, Math.max(at, 0)).reverse()];
      this._back = null;
      for (const box of near) if ((this._back = again(box))) break;
    }
    this._anchor = again(this._anchor);
    this._order = boxes;
  }

  /** `selecting` follows the checked rows: on with the first, off when the last one goes. */
  private _settle(boxes: VoidCheckbox[]): number {
    const count = boxes.filter(isChecked).length;
    if (count) this.selecting = true;
    else if (this._count) {
      this.selecting = false;
      this.allSelected = false;
    }
    return count;
  }

  /** What the selection is besides the checkboxes, and the control of the bar that has the focus. */
  private _state() {
    const active = this.ownerDocument.activeElement;
    const { selecting, allSelected, _count, _anchor, _back } = this;
    return { selecting, allSelected, _count, _anchor, _back, focused: this._bar?.contains(active) ? (active as HTMLElement) : null };
  }

  /**
   * The user made `flipped` be `on`: bring everything in line and fire `void-change` once. When the application refuses
   * it, all goes back to `before`, and the result is false.
   */
  private _commit(before: ReturnType<VoidList['_state']>, flipped: VoidCheckbox[], on: boolean): boolean {
    this._syncSelection();
    const { selecting, allSelected } = this;
    const kept = this.dispatchEvent(new CustomEvent('void-change', {
      bubbles: true,
      composed: true,
      cancelable: true,
      detail: { value: this._boxes().filter(isChecked).map((box) => box.value), all: this.allSelected, selecting: this.selecting },
    }));
    if (kept) return true;
    // Only what the user changed: the listener may have written the rest.
    for (const box of flipped) box.checked = !on;
    if (selecting !== before.selecting) this.selecting = before.selecting;
    if (allSelected !== before.allSelected) this.allSelected = before.allSelected;
    this._count = before._count;
    this._anchor = before._anchor;
    this._back = before._back;
    this._syncSelection();
    // The bar was away for a moment, and its focus with it.
    if (before.focused) this._focus(before.focused);
    return false;
  }

  /** Checks or unchecks a row, with `range` also those between it and the last one. False when the application refused it. */
  private _toggle(box: VoidCheckbox, on: boolean, range: boolean): boolean {
    const before = this._state();
    const boxes = this._boxes().filter((b) => b === box || b === this._anchor || this._usable(b));
    const from = range && this._anchor ? boxes.indexOf(this._anchor) : -1;
    const to = boxes.indexOf(box);
    const targets = from < 0 ? [box] : boxes.slice(Math.min(from, to), Math.max(from, to) + 1);
    // A checkbox that was pressed itself has flipped already.
    const flipped = targets.filter((b) => b === box || (this._usable(b) && isChecked(b) !== on));
    for (const b of flipped) b.checked = on;
    if (!on) this.allSelected = false;
    this._anchor = this._back = box;
    return this._commit(before, flipped, on);
  }

  private _selectAll(on: boolean): boolean {
    const before = this._state();
    const boxes = this._boxes();
    const flipped = boxes.filter((box) => isChecked(box) !== on && (!on || this._usable(box)));
    for (const box of flipped) box.checked = on;
    this.allSelected = on && this.totalRows !== null && this.totalRows > boxes.length;
    if (!on) this.selecting = false;
    return this._commit(before, flipped, on);
  }

  /** Focus without a scroll, and without a ring after a press. After a key the browser decides. */
  private _focus(box: HTMLElement): void {
    const options: FocusOptions & { focusVisible?: boolean } = { preventScroll: true };
    if (!this._byKey) options.focusVisible = false;
    if (this.ownerDocument.activeElement !== box) box.focus(options);
  }

  // ── The bar ───────────────────────────────────────────────────────────────

  private _byId(id: string | null, near: Node = this): HTMLElement | null {
    return id ? (near.getRootNode() as Document).getElementById?.(id) ?? null : null;
  }

  /** Shows the bar and hides what it takes the place of, or the other way round. */
  private _showBar(bar: HTMLElement | null, on: boolean): void {
    const replaced = bar && this._byId(bar.getAttribute('data-replaces'), bar);
    // The bar went, or takes the place of something else now.
    if (this._replaced && this._replaced !== replaced) this._replaced.hidden = false;
    if (replaced && replaced.hidden !== on) replaced.hidden = on;
    this._replaced = on ? replaced : null;
    if (bar && bar.hidden === on) bar.hidden = !on;
  }

  /**
   * A server that draws the bar again sends it as it is at rest: hidden, with a count of 0, the search back in its place.
   * So while selecting the list watches both, and the page for a bar that comes or goes. The callback runs before the
   * browser paints. The list's own writes are not reported to it.
   */
  private _watchBar(repair: boolean): void {
    const bar = this._bar;
    const watched = this.selecting && this.selectionBar ? [this.getRootNode(), bar, this._replaced] : [];
    if (bar && this.selecting && !repair) barOwners.set(bar, this);
    if (watched.length === this._watched.length && watched.every((node, i) => node === this._watched[i])) {
      this._barObserver?.takeRecords();
      return;
    }
    this._barObserver?.disconnect();
    this._watched = watched;
    const [root, , replaced] = watched;
    if (!root) return;
    this._barObserver ??= new MutationObserver(this._onBarMutation);
    this._barObserver.observe(root, { subtree: true, childList: true, attributeFilter: ['id'] });
    if (bar) this._barObserver.observe(bar, { subtree: true, childList: true, characterData: true, attributeFilter: BAR_ATTRIBUTES });
    if (replaced) this._barObserver.observe(replaced, { attributeFilter: ['hidden'] });
  }

  private _onBarMutation = (records: MutationRecord[]): void => {
    const [, bar, replaced] = this._watched;
    const now = this._byId(this.selectionBar);
    if (now === bar && (now && this._byId(now.getAttribute('data-replaces'), now)) === replaced) {
      // The same two elements. Most of what a page does is not about them.
      if (!bar || barOwners.get(now!) !== this || !records.some(({ target }) => bar.contains(target) || target === replaced)) return;
    } else if (now && now !== bar) barOwners.set(now, this);
    this._syncSelection(true);
  };

  private _listenTo(bar: HTMLElement | null): void {
    if (bar === this._bar) return;
    for (const [el, on] of [[this._bar, false], [bar, true]] as const) {
      const method = on ? 'addEventListener' : 'removeEventListener';
      el?.[method]('click', this._onBarClick as EventListener);
      el?.[method]('keydown', this._onKeydown as EventListener);
      el?.[method]('void-change', this._onBarChange);
    }
    this._bar = bar;
  }

  private _paintBar(boxes: VoidCheckbox[]): void {
    const bar = this._byId(this.selectionBar);
    if (this._bar && this._bar !== bar && this.selecting) this._bar.hidden = true;
    this._listenTo(bar);
    if (!bar) {
      this._showBar(null, false);
      return;
    }
    const usable = boxes.filter((box) => this._usable(box));
    const every = usable.length > 0 && usable.every(isChecked) && (this.allSelected || this.totalRows === null || this.totalRows <= boxes.length);
    for (const all of bar.querySelectorAll<VoidCheckbox>('void-checkbox[data-select-all]')) {
      all.checked = every;
      all.indeterminate = !every && this._count > 0;
    }
    const counted = formatCount(this.allSelected && this.totalRows !== null ? this.totalRows : this._count, localeOf(this));
    // Not while the bar goes: it would say "0 selected" on its way out.
    if (this.selecting) for (const el of bar.querySelectorAll('[data-count]')) if (el.textContent !== counted) el.textContent = counted;
    // Focus on a control of the bar would be lost with it: it goes back to the list.
    const back = !this.selecting && !bar.hidden && bar.contains(this.ownerDocument.activeElement);
    this._showBar(bar, this.selecting);
    if (!back) return;
    const target = this._back && usable.includes(this._back) ? this._back : usable[0];
    if (target) this._focus(target);
  }

  private _onBarClick = (e: MouseEvent): void => {
    this._byKey = !e.detail;
    if (e.defaultPrevented || !(e.target as Element).closest('[data-clear-selection]')) return;
    this._selectAll(false);
  };

  private _onBarChange = (e: Event): void => {
    const box = e.target as VoidCheckbox;
    if (!box.matches('void-checkbox[data-select-all]')) return;
    // Reported once, as a change of the list.
    e.stopPropagation();
    if (!e.defaultPrevented && !this._selectAll(box.checked)) e.preventDefault();
  };

  // ── Presses and keys ──────────────────────────────────────────────────────

  /** The row a press is in and its checkbox, when the row can be selected. Not for a surface opened from the row. */
  private _hit(e: Event): { row: Element; box: VoidCheckbox; target: Element; inBox: boolean } | null {
    const target = e.target as Element;
    const row = target.closest('void-list-item');
    if (!row || row.closest('void-list') !== this) return null;
    const box = selectorOf(row);
    const surface = target.closest(SURFACE);
    if (!box || (surface && row.contains(surface))) return null;
    return { row, box, target, inBox: box.contains(target) };
  }

  private _onPointerdown = (): void => {
    this._byKey = false;
  };

  /** A press with Shift would select the text between two rows. */
  private _onMousedown = (e: MouseEvent): void => {
    if (!e.shiftKey) return;
    const hit = this._hit(e);
    if (hit && (hit.inBox || this.selecting)) e.preventDefault();
  };

  /** Before the link, the button or the row itself sees the click. */
  private _onClickCapture = (e: MouseEvent): void => {
    this._shift = e.shiftKey;
    const hit = this._hit(e);
    if (!hit || (!hit.inBox && !this.selecting)) return;
    const { row, box, target, inBox } = hit;
    const scrolled = !!this._touch?.scrolled(e);
    if (inBox && !scrolled && !row.hasAttribute('disabled')) {
      // The press with Shift did not focus it (see _onMousedown).
      if (e.shiftKey) this._focus(box);
      return;
    }
    // From the keyboard, a link or a button in the row does what it says: Space on the checkbox is there to select.
    const control = target.closest(CONTROL);
    if (!inBox && (this._byKey || !e.detail) && control && control !== row && row.contains(control)) return;
    e.preventDefault();
    e.stopPropagation();
    if (scrolled || !this._usable(box)) return;
    this._focus(box);
    this._toggle(box, !isChecked(box), e.shiftKey);
  };

  /** A checkbox was pressed. Its change is the list's, reported once. */
  private _onBoxChange = (e: Event): void => {
    const box = e.target as VoidCheckbox;
    if (box.localName !== 'void-checkbox' || !this._owns(box)) return;
    e.stopImmediatePropagation();
    const range = this._shift;
    this._shift = false;
    // Refused on the checkbox itself, which puts itself back; or refused as the list's change, and the checkbox follows.
    if (!e.defaultPrevented && !this._toggle(box, box.checked, range)) e.preventDefault();
  };

  /** Before the checkbox, whose own Space also answers with Shift held. */
  private _onKeydownCapture = (e: KeyboardEvent): void => {
    this._byKey = true;
    const box = e.target as VoidCheckbox;
    if (box.localName !== 'void-checkbox' || actionFor(this, e) !== 'selectRange' || !this._owns(box) || !this._usable(box)) return;
    e.preventDefault();
    if (!e.repeat) this._toggle(box, !isChecked(box), true);
  };

  /** On the list and on its bar. */
  private _onKeydown = (e: KeyboardEvent): void => {
    this._byKey = true;
    if (!this.selecting || actionFor(this, e) !== 'cancel') return;
    // A menu or a tooltip that is open takes the key first.
    if ([this, this._bar].some((el) => el?.querySelector('[popover]:popover-open, dialog[open]'))) return;
    e.preventDefault();
    this._selectAll(false);
  };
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
