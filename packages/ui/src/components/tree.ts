import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { ClosedContent } from '../disclosure.js';
import { actionFor, Typeahead } from '../keyboard.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { treeKeys } from '../keymaps/tree.js';
import { PartsController } from '../parts.js';
import { TouchScroll } from '../touch-scroll.js';

const ITEM = 'void-tree-item';
const LABEL = 'void-tree-item-label';
const DESCRIPTION = 'void-tree-item-description';
const META = 'void-tree-item-meta';
const GROUP = 'void-tree-group';

/** Why an item opened or is closing. */
export type TreeToggleReason = 'trigger' | 'keyboard' | 'find';

/** The detail of `void-open` and `void-close` on a `<void-tree-item>`. */
export interface TreeToggleDetail {
  value: string;
  item: VoidTreeItem;
  reason: TreeToggleReason;
}

/** The detail of `void-select` and `void-change` on a `<void-tree>`. */
export interface TreeSelectDetail {
  value: string;
  item: VoidTreeItem;
}

/** A native control inside an item (a button in its meta part) keeps its own clicks and keys. */
const CONTROL = 'a[href], button, input, select, textarea, [contenteditable=""], [contenteditable="true"]';

/**
 * Hierarchical list for file trees, directory explorers and nested outlines (the WAI-ARIA tree view pattern).
 *
 * Holds `<void-tree-item>`s, each with a `<void-tree-item-label>`, an optional `<void-avatar>` before it, an optional
 * `<void-tree-item-description>` (a second line) and `<void-tree-item-meta>` and, for a branch, a `<void-tree-group>` of nested items. Everything is written by the author and never moved. The tree is
 * `role="tree"` and needs a name (`aria-label` or `aria-labelledby`); it keeps one tab stop among its visible items
 * (roving tabindex). Keyboard: ArrowDown and ArrowUp move between visible items, ArrowRight opens a closed branch or
 * moves into an open one, ArrowLeft closes an open branch or moves to the parent, Home and End go to the first and last
 * item, typing a letter moves to the next item whose label starts with it, and Enter or Space selects the item (with
 * `selection="none"`, opens or closes a branch). A click on an item selects it; a click on the chevron of a branch
 * opens or closes it and leaves the selection alone. Every key can be rebound or switched off with `keys`.
 *
 * @fires {CustomEvent<{ value: string; item: VoidTreeItem }>} void-select - The user selected an item (a click, Enter
 *   or Space). Bubbles.
 * @fires {CustomEvent<{ value: string; item: VoidTreeItem }>} void-change - The selected value changed because the
 *   user selected another item. Bubbles. `preventDefault()` puts the selection back to what it was; the focus stays.
 */
export class VoidTree extends VoidElement {
  /** Key bindings for this element's actions, as JSON (`{"expand":["ArrowRight","l"]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = treeKeys;

  /**
   * `single` (default): a click, Enter or Space selects one item, whose `value` becomes the tree's. `none`: nothing is
   * selected; Enter, Space and a click open and close branches (a tree of links or a plain outline).
   */
  @property({ type: String, reflect: true }) selection: 'single' | 'none' = 'single';

  /**
   * The `value` of the selected item, or empty. As an attribute it is the initial selection (`selected` on an item
   * does the same); selecting an item updates it (it reflects) and fires `void-select` and `void-change`.
   */
  @property({ type: String, reflect: true }) value = '';

  private readonly _typeahead = new Typeahead();
  /** The item that holds the tab stop. */
  private _stop: VoidTreeItem | null = null;
  private _queued = false;
  /** Selection has been read from the items' `selected` attribute once. */
  private _adopted = false;

  /** Tells a tap from a touch that was scrolling; there while connected. */
  private _touch: TouchScroll | null = null;

  connectedCallback(): void {
    super.connectedCallback();
    this.setHostAttribute('role', 'tree');
    this._touch ??= TouchScroll.watch(this);
    this.addEventListener('click', this._onClick);
    this.addEventListener('keydown', this._onKeydown);
    this.addEventListener('focusin', this._onFocusin);
    this._queueSync();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('click', this._onClick);
    this._touch?.release();
    this._touch = null;
    this.removeEventListener('keydown', this._onKeydown);
    this.removeEventListener('focusin', this._onFocusin);
    this._typeahead.reset();
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    if (changed.has('value') || changed.has('selection')) this._sync();
  }

  /** Every item of this tree (not of a tree nested inside it), in document order. */
  items(): VoidTreeItem[] {
    return Array.from(this.querySelectorAll<VoidTreeItem>(ITEM)).filter(
      item => item instanceof VoidTreeItem && item.closest('void-tree') === this,
    );
  }

  /** The items a user can see: every item whose ancestor items are all open. */
  visibleItems(): VoidTreeItem[] {
    return this.items().filter(item => this._visible(item));
  }

  private _visible(item: VoidTreeItem): boolean {
    for (let p = item.parentElement; p && p !== this; p = p.parentElement) {
      if (p instanceof VoidTreeItem && !p.open) return false;
    }
    return true;
  }

  /** @internal An item was added, removed, opened, closed or changed; re-wire once per microtask. */
  _queueSync(): void {
    if (this._queued) return;
    this._queued = true;
    queueMicrotask(() => {
      this._queued = false;
      if (this.isConnected) this._sync();
    });
  }

  /** @internal An item's own `selected` was set or cleared by the application. */
  _itemSelected(item: VoidTreeItem, selected: boolean): void {
    if (this.selection === 'none' || !item.value) return;
    if (selected && this.value !== item.value) this.value = item.value;
    else if (!selected && this.value === item.value) this.value = '';
  }

  /** Writes selection and the roving tab stop onto the items. */
  private _sync(): void {
    const items = this.items();
    const single = this.selection !== 'none';
    if (!this._adopted && items.length) {
      this._adopted = true;
      if (single && !this.value) {
        const marked = items.find(i => i.hasAttribute('selected') && i.value);
        if (marked) this.value = marked.value;
      }
    }
    let selected: VoidTreeItem | null = null;
    for (const item of items) {
      const on = single && !!this.value && item.value === this.value;
      if (on && !selected) selected = item;
      item._applySelection(single, on);
    }
    const visible = items.filter(i => this._visible(i));
    const usable = (i: VoidTreeItem | null): i is VoidTreeItem => !!i && visible.includes(i) && !i.disabled;
    let stop = usable(this._stop) ? this._stop : null;
    if (!stop && usable(selected)) stop = selected;
    stop ??= visible.find(i => !i.disabled) ?? null;
    this._stop = stop;
    for (const item of items) item._applyTabStop(item === stop);
  }

  private _itemOf(target: EventTarget | null): VoidTreeItem | null {
    const item = target instanceof Element ? target.closest(ITEM) : null;
    return item instanceof VoidTreeItem && item.closest('void-tree') === this ? item : null;
  }

  private _focus(item: VoidTreeItem | undefined | null): void {
    if (!item) return;
    this._stop = item;
    this._sync();
    item.focus();
  }

  /** Selects `item` as the user did. */
  private _select(item: VoidTreeItem): void {
    if (item.disabled || !item.value) return;
    const before = this.value;
    this.value = item.value;
    this._stop = item;
    this._sync();
    const detail: TreeSelectDetail = { value: item.value, item };
    this.dispatchEvent(new CustomEvent('void-select', { bubbles: true, composed: true, detail }));
    if (before === item.value || this.dispatchEvent(new CustomEvent('void-change', { bubbles: true, composed: true, cancelable: true, detail }))) return;
    // The listener may have written another value: that one stays.
    if (this.value === item.value) this.value = before;
    this._sync();
  }

  private _onFocusin = (e: FocusEvent): void => {
    const item = this._itemOf(e.target);
    if (item && e.target === item && item !== this._stop) {
      this._stop = item;
      this._sync();
    }
  };

  private _onClick = (e: MouseEvent): void => {
    if (e.defaultPrevented) return;
    const item = this._itemOf(e.target);
    if (!item || item.disabled || this._touch?.scrolled(e)) return;
    const target = e.target as Element;
    // A link or a button in the item does its own thing.
    if (target.closest(CONTROL) && item.contains(target.closest(CONTROL))) return;
    // Inside the item's group but not on an item: the indent or the guide line.
    const avatar = item.querySelector(':scope > void-avatar');
    if (target !== item && !target.closest(`${LABEL}, ${DESCRIPTION}, ${META}`) && !avatar?.contains(target)) return;
    // A click on the item's own box rather than a part is the chevron (drawn by the theme before the label).
    let onChevron = target === item;
    // The item's own box also runs down beside its open group (its inline
    // padding and the group's margin). A pointer click there, below the item's
    // own row (everything above the group), is not on the chevron: ignore it rather than collapse the branch.
    // A synthetic click (no coordinates) still counts as the chevron.
    if (onChevron && (e.clientX !== 0 || e.clientY !== 0)) {
      const group = item.querySelector(`:scope > ${GROUP}`)?.getBoundingClientRect();
      if (group && group.height > 0 && e.clientY >= group.top) return;
      // The space around an avatar belongs to the row, not to the chevron before it.
      const box = avatar?.getBoundingClientRect();
      if (box && box.width > 0) onChevron = getComputedStyle(item).direction === 'rtl' ? e.clientX > box.right : e.clientX < box.left;
    }
    if (onChevron && item.branch) {
      item._toggle('trigger');
      return;
    }
    if (this.selection === 'none') {
      if (item.branch) item._toggle('trigger');
      return;
    }
    this._select(item);
  };

  private _onKeydown = (e: KeyboardEvent): void => {
    const item = this._itemOf(e.target);
    // Keys typed into a control inside an item are the control's.
    if (!item || e.target !== item) return;
    const action = actionFor(this, e);
    if (!action) return;
    const visible = this.visibleItems();
    const enabled = visible.filter(i => !i.disabled);
    const index = enabled.indexOf(item);
    switch (action) {
      case 'next':
        e.preventDefault();
        this._focus(index < 0 ? enabled.find(i => visible.indexOf(i) > visible.indexOf(item)) : enabled[index + 1]);
        return;
      case 'previous':
        e.preventDefault();
        this._focus(index < 0 ? enabled.filter(i => visible.indexOf(i) < visible.indexOf(item)).pop() : enabled[index - 1]);
        return;
      case 'first':
        e.preventDefault();
        this._focus(enabled[0]);
        return;
      case 'last':
        e.preventDefault();
        this._focus(enabled[enabled.length - 1]);
        return;
      case 'expand':
        if (!item.branch) return;
        e.preventDefault();
        if (item.disabled) return;
        if (!item.open) item._toggle('keyboard');
        else this._focus(item.childItems().find(i => !i.disabled));
        return;
      case 'collapse': {
        e.preventDefault();
        if (item.branch && item.open && !item.disabled) {
          item._toggle('keyboard');
          return;
        }
        const parent = item.parentItem();
        if (parent && parent.closest('void-tree') === this) this._focus(parent);
        return;
      }
      case 'activate':
        e.preventDefault();
        if (item.disabled) return;
        if (this.selection === 'none') {
          if (item.branch) item._toggle('keyboard');
        } else {
          this._select(item);
        }
        return;
      case 'typeahead': {
        const labels = visible.map(i => i.label);
        const found = this._typeahead.match(e.key, labels, visible.map(i => i.disabled), visible.indexOf(item));
        if (found >= 0) {
          e.preventDefault();
          this._focus(visible[found]);
        }
        return;
      }
    }
  };
}

if (!customElements.get('void-tree')) {
  customElements.define('void-tree', VoidTree);
}

/**
 * One node of a `<void-tree>` (`role="treeitem"`): a `<void-tree-item-label>` (the text, with an optional leading
 * icon), an optional `<void-tree-item-description>` (a second line under it, which describes the item for assistive
 * technology), an optional `<void-avatar>` before the label (beside both lines; mark it `aria-hidden="true"`, the
 * label names the item), an optional `<void-tree-item-meta>` at the inline end (a badge, a count; it is read after
 * the label, as part of the name), and for a branch a `<void-tree-group>` holding the nested items. An item with a
 * group, or marked `expandable` (children not loaded yet), is a branch: it carries `aria-expanded` and the theme
 * draws a chevron before the label. A closed group is hidden by the theme from the item's `open` attribute, before
 * the script loads as well; where the browser supports `hidden="until-found"` it also carries that, so find-in-page
 * opens the branch (and every closed branch above it) when it finds text inside.
 *
 * @fires {CustomEvent<{ value: string; item: VoidTreeItem; reason: 'trigger' | 'keyboard' | 'find' }>} void-open - The
 *   branch opened: a click on its chevron, ArrowRight, Enter or Space with `selection="none"`, or find-in-page found
 *   text inside. Load the children of an `expandable` item here. Does not bubble.
 * @fires {CustomEvent<{ value: string; item: VoidTreeItem; reason: 'trigger' | 'keyboard' }>} void-close - The branch is
 *   closing because the user closed it. Cancelable: `preventDefault()` keeps it open. Does not bubble.
 */
export class VoidTreeItem extends VoidElement {
  /** Key of the item: the tree's `value` while it is selected. An item without one cannot be selected. */
  @property({ type: String, reflect: true }) value = '';
  /** Whether the branch shows its children. Add the attribute to start open; it is updated when the user toggles it. */
  @property({ type: Boolean, reflect: true }) open = false;
  /**
   * A branch whose children are not in the page yet: it gets a chevron and `aria-expanded` without a
   * `<void-tree-group>`. Listen for `void-open` and add the group then.
   */
  @property({ type: Boolean, reflect: true }) expandable = false;
  /** Set by the tree on the selected item. Write it in server markup to choose the initial selection. */
  @property({ type: Boolean, reflect: true }) selected = false;
  /** The item cannot be selected, opened or focused with the arrow keys. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  protected readonly _parts = new PartsController(this, {
    tags: [LABEL, DESCRIPTION, META, GROUP],
    onChange: () => this._wire(),
  });

  private readonly _closed = new ClosedContent(this, this._parts);
  private _tree: VoidTree | null = null;
  /** What the tree last wrote to `selected`, so its own write is not reported back to it. */
  private _written: boolean | null = null;

  connectedCallback(): void {
    super.connectedCallback();
    this.setHostAttribute('role', 'treeitem');
    if (!this.hasAttribute('tabindex')) this.setHostAttribute('tabindex', '-1');
    this.addEventListener('beforematch', this._onBeforeMatch);
    this._tree = this.closest('void-tree');
    this._tree?._queueSync?.();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('beforematch', this._onBeforeMatch);
    this._tree?._queueSync?.();
    this._tree = null;
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    if (changed.has('open') || changed.has('expandable') || changed.has('disabled')) this._wire();
    // The application set or cleared `selected` itself (not the first render, and not the tree's own echo).
    if (changed.has('selected') && changed.get('selected') !== undefined && this.selected !== this._written) this._tree?._itemSelected?.(this, this.selected);
    if (changed.has('open') || changed.has('disabled') || changed.has('value')) this._tree?._queueSync?.();
  }

  /** Whether the item is a branch: it has a `<void-tree-group>` or is `expandable`. */
  get branch(): boolean {
    return this.expandable || !!this._parts.one(GROUP);
  }

  /** The text of the label part, for type-ahead. */
  get label(): string {
    return (this._parts.one(LABEL)?.textContent ?? '').trim();
  }

  /** The items directly inside this item's group. */
  childItems(): VoidTreeItem[] {
    const group = this._parts.one(GROUP);
    if (!group) return [];
    return Array.from(group.querySelectorAll<VoidTreeItem>(ITEM)).filter(
      i => i instanceof VoidTreeItem && i.parentItem() === this,
    );
  }

  /** The item whose group holds this one, or null at the top level. */
  parentItem(): VoidTreeItem | null {
    const parent = this.parentElement?.closest(`${ITEM}, void-tree`);
    return parent instanceof VoidTreeItem ? parent : null;
  }

  private _wire(): void {
    const label = this._parts.one(LABEL);
    const description = this._parts.one(DESCRIPTION);
    const meta = this._parts.one(META);
    const group = this._parts.one(GROUP);
    const branch = this.expandable || !!group;
    this.setHostAttribute('aria-expanded', branch ? String(this.open) : null);
    this.setHostAttribute('aria-disabled', this.disabled ? 'true' : null);
    // Named by its own label and meta: the name from content would also read every nested item.
    const name = label && [this._parts.id(label, 'void-tree-item-label'), meta && this._parts.id(meta, 'void-tree-item-meta')];
    this.setHostAttribute('aria-labelledby', name ? name.filter(Boolean).join(' ') : null);
    if (description) this._parts.token(this, 'aria-describedby', this._parts.id(description, 'void-tree-item-description'));
    if (group) this._parts.set(group, 'role', 'group');
    this._closed.sync(group, this.open);
    this._tree?._queueSync?.();
  }

  /** @internal Written by the tree: `selected` and `aria-selected`. */
  _applySelection(selectable: boolean, on: boolean): void {
    this._written = on;
    if (this.selected !== on) this.selected = on;
    this.setHostAttribute('aria-selected', selectable ? String(on) : null);
  }

  /** @internal Written by the tree: the roving tab stop. */
  _applyTabStop(stop: boolean): void {
    this.setHostAttribute('tabindex', stop && !this.disabled ? '0' : '-1');
  }

  /** Find-in-page (or a link, or a text fragment) reached text inside the closed group: open. */
  private _onBeforeMatch = (e: Event): void => {
    if (this.open || e.target !== this._parts.one(GROUP)) return;
    this._setOpen(true, 'find');
  };

  /** @internal Opens or closes the branch as the user did (`void-close` may be cancelled). */
  _toggle(reason: 'trigger' | 'keyboard'): void {
    if (this.disabled || !this.branch) return;
    this._setOpen(!this.open, reason);
  }

  private _setOpen(open: boolean, reason: TreeToggleReason): void {
    const detail: TreeToggleDetail = { value: this.value, item: this, reason };
    if (!open) {
      const go = this.dispatchEvent(new CustomEvent('void-close', { bubbles: false, cancelable: true, detail }));
      if (!go) return;
      // Focus inside the closing group would be lost: keep it on this item.
      const active = document.activeElement;
      const group = this._parts.one(GROUP);
      this.open = false;
      if (active && group?.contains(active)) this.focus();
      return;
    }
    this.open = true;
    this.dispatchEvent(new CustomEvent('void-open', { bubbles: false, detail }));
  }
}

if (!customElements.get('void-tree-item')) {
  customElements.define('void-tree-item', VoidTreeItem);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-tree': VoidTree;
    'void-tree-item': VoidTreeItem;
  }
}
