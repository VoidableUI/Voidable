import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { actionFor } from '../keyboard.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { splitterKeys, splitterVerticalKeys } from '../keymaps/splitter.js';
import { msg } from '../messages.js';
import { PartsController } from '../parts.js';

export interface SplitterEventDetail {
  sizes: number[];
  index: number;
}

interface DragState {
  pointerId: number;
  separator: HTMLElement;
  index: number;
  startPos: number;
  trackSize: number;
  startSizes: number[];
  rtl: boolean;
  changed: boolean;
}

const numAttr = (el: Element, name: string, fallback: number): number => {
  const raw = el.getAttribute(name);
  if (raw === null || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
};

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

const roundPct = (v: number): number => Math.round(v * 1000) / 1000;

/**
 * Resizable split pane layout container following the WAI-ARIA window splitter pattern.
 *
 * Explicit parts: alternating `<void-splitter-item>` panes and `<void-splitter-separator>` handles
 * (`role="separator"`). Children are never moved or wrapped; pane sizes are applied as CSS custom
 * properties via CSSOM (`--_void-splitter-size`).
 *
 * @fires {CustomEvent<SplitterEventDetail>} void-input - Continuously dispatched while dragging a separator (`{ sizes, index }`).
 * @fires {CustomEvent<SplitterEventDetail>} void-change - Dispatched when a resize finishes, or on keyboard / double-click adjustment (`{ sizes, index }`).
 */
export class VoidSplitter extends VoidElement {
  /** Key bindings for separator actions, as JSON; `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = splitterKeys;

  /** Layout axis of the panes: `horizontal` (default, side-by-side) or `vertical` (stacked). */
  @property({ type: String, reflect: true }) orientation: 'horizontal' | 'vertical' = 'horizontal';
  /** Stop pointer and keyboard resizing and mark separators disabled. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /** Percentage step per Arrow key press (`Shift` multiplies by 10). Defaults to `1`. */
  @property({ type: Number, reflect: true }) step = 1;

  protected readonly _parts = new PartsController(this, {
    tags: ['void-splitter-item', 'void-splitter-separator'],
    onChange: () => {
      if (!this.#wiring) this._syncFromDom(false);
    },
  });

  #sizes: number[] = [];
  #initialSizes: number[] = [];
  #collapsed = new WeakMap<HTMLElement, boolean>();
  #expandedSizes = new WeakMap<HTMLElement, number>();
  #structureKey = '';
  #wiring = false;
  #drag: DragState | null = null;

  /** Current pane sizes in percentages (summing to 100). */
  get sizes(): number[] {
    if (!this.#sizes.length && this.isConnected) this._syncFromDom(true);
    return [...this.#sizes];
  }
  set sizes(next: number[]) {
    const items = this._items();
    if (!items.length || !Array.isArray(next) || next.length !== items.length) return;
    this.#sizes = this._normalize(next, items);
    for (let i = 0; i < items.length; i++) {
      const item = items[i]!;
      if (item.hasAttribute('collapsible')) {
        const cSize = this._collapsedSize(item);
        const min = this._min(item);
        const collapsed = min > cSize && this.#sizes[i]! <= cSize + 0.01;
        this.#collapsed.set(item, collapsed);
        if (!collapsed) this.#expandedSizes.set(item, this.#sizes[i]!);
      } else {
        this.#collapsed.set(item, false);
      }
    }
    if (this.isConnected) this._apply();
  }

  /** Restores every pane to its initial authored sizes (and uncollapses unless initially collapsed). */
  reset(): void {
    const items = this._items();
    if (!items.length) return;
    const before = [...this.#sizes];
    this._syncFromDom(true);
    const seps = this._separators();
    if (seps.length && before.some((v, i) => Math.abs(v - (this.#sizes[i] ?? 0)) > 0.001)) {
      this._emit('void-change', 0);
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('pointerdown', this._onPointerDown);
    this.addEventListener('keydown', this._onKeydown);
    this.addEventListener('dblclick', this._onDblClick);
    this._syncFromDom(true);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('pointerdown', this._onPointerDown);
    this.removeEventListener('keydown', this._onKeydown);
    this.removeEventListener('dblclick', this._onDblClick);
    this._endDrag(false);
  }

  protected override updated(changed: Map<PropertyKey, unknown>): void {
    super.updated(changed);
    if (changed.has('orientation') || changed.has('disabled')) {
      this._apply();
    }
  }

  private _items(): HTMLElement[] {
    return this._parts.all('void-splitter-item').filter(el => el.parentElement === this);
  }

  private _separators(): HTMLElement[] {
    return this._parts.all('void-splitter-separator').filter(el => el.parentElement === this);
  }

  private _min(item: HTMLElement): number {
    return clamp(numAttr(item, 'min', 0), 0, 100);
  }

  private _max(item: HTMLElement): number {
    return clamp(numAttr(item, 'max', 100), this._min(item), 100);
  }

  private _collapsedSize(item: HTMLElement): number {
    return clamp(numAttr(item, 'collapsed-size', 0), 0, this._min(item));
  }

  private _normalize(raw: number[], items: HTMLElement[]): number[] {
    const clean = raw.map(v => (Number.isFinite(v) && v >= 0 ? v : 100 / items.length));
    const total = clean.reduce((a, b) => a + b, 0) || 100;
    const out = clean.map(v => (v / total) * 100);
    const rounded = out.map(roundPct);
    const drift = 100 - rounded.reduce((a, b) => a + b, 0);
    if (rounded.length) rounded[rounded.length - 1] = roundPct(rounded[rounded.length - 1]! + drift);
    return rounded;
  }

  private _computeInitial(items: HTMLElement[]): number[] {
    const specified = items.map(el => {
      const raw = el.getAttribute('size');
      if (raw === null || raw === '') return null;
      const n = Number(raw);
      return Number.isFinite(n) && n >= 0 ? n : null;
    });
    const used = specified.reduce<number>((sum, v) => sum + (v ?? 0), 0);
    const unsetCount = specified.filter(v => v === null).length;
    const remaining = Math.max(0, 100 - used);
    const fill = unsetCount > 0 ? remaining / unsetCount : 0;
    const base = this._normalize(
      specified.map(v => (v === null ? fill : v)),
      items,
    );
    const sizes = [...base];
    for (let i = 0; i < items.length; i++) {
      const item = items[i]!;
      this.#expandedSizes.set(item, base[i]!);
      if (item.hasAttribute('collapsible') && item.hasAttribute('collapsed')) {
        const cSize = this._collapsedSize(item);
        const delta = sizes[i]! - cSize;
        const neighbor = i + 1 < items.length ? i + 1 : i - 1;
        if (neighbor >= 0) {
          sizes[i] = cSize;
          sizes[neighbor] = roundPct(sizes[neighbor]! + delta);
        }
        this.#collapsed.set(item, true);
      } else {
        this.#collapsed.set(item, false);
      }
    }
    return sizes;
  }

  private _syncFromDom(force: boolean): void {
    const items = this._items();
    const seps = this._separators();
    if (!items.length) {
      this.#sizes = [];
      this.#initialSizes = [];
      this.#structureKey = '';
      return;
    }
    const key = `${items.length}:${seps.length}`;
    if (force || key !== this.#structureKey || this.#sizes.length !== items.length) {
      this.#structureKey = key;
      const init = this._computeInitial(items);
      this.#initialSizes = [...init];
      this.#sizes = [...init];
    }
    this._apply();
  }

  private _pairForSeparator(sep: HTMLElement, items: HTMLElement[], seps: HTMLElement[]): { leftIdx: number; rightIdx: number; sepIdx: number } | null {
    const sepIdx = seps.indexOf(sep);
    if (sepIdx < 0) return null;
    let prev: HTMLElement | null = null;
    for (let cur = sep.previousElementSibling; cur; cur = cur.previousElementSibling) {
      if (cur.localName === 'void-splitter-item') {
        prev = cur as HTMLElement;
        break;
      }
    }
    let next: HTMLElement | null = null;
    for (let cur = sep.nextElementSibling; cur; cur = cur.nextElementSibling) {
      if (cur.localName === 'void-splitter-item') {
        next = cur as HTMLElement;
        break;
      }
    }
    const leftIdx = prev ? items.indexOf(prev) : sepIdx;
    const rightIdx = next ? items.indexOf(next) : leftIdx + 1;
    if (leftIdx < 0 || rightIdx < 0 || leftIdx === rightIdx || leftIdx >= items.length || rightIdx >= items.length) return null;
    return { leftIdx, rightIdx, sepIdx };
  }

  private _apply(): void {
    if (this.#wiring) return;
    this.#wiring = true;
    try {
      const items = this._items();
      const seps = this._separators();
      if (!items.length) return;
      const ariaOrientation = this.orientation === 'vertical' ? 'horizontal' : 'vertical';
      for (let i = 0; i < items.length; i++) {
        const item = items[i]!;
        const pct = this.#sizes[i] ?? 0;
        this._parts.id(item, 'void-splitter-item');
        this._parts.style(item, '--_void-splitter-size', String(pct));
        this._parts.set(item, 'collapsed', this.#collapsed.get(item) ? true : null);
      }
      for (const sep of seps) {
        const pair = this._pairForSeparator(sep, items, seps);
        this._parts.set(sep, 'role', 'separator');
        this._parts.set(sep, 'tabindex', this.disabled ? null : '0');
        this._parts.set(sep, 'aria-disabled', this.disabled ? 'true' : null);
        this._parts.set(sep, 'aria-orientation', ariaOrientation);
        this._parts.provide(sep, 'aria-label', msg(this, 'splitter.handle'));
        if (pair) {
          const left = items[pair.leftIdx]!;
          const right = items[pair.rightIdx]!;
          const pairTotal = (this.#sizes[pair.leftIdx] ?? 0) + (this.#sizes[pair.rightIdx] ?? 0);
          const minLeft = left.hasAttribute('collapsible') ? this._collapsedSize(left) : this._min(left);
          const minRight = right.hasAttribute('collapsible') ? this._collapsedSize(right) : this._min(right);
          const vmin = clamp(Math.max(minLeft, pairTotal - this._max(right)), 0, 100);
          const vmax = clamp(Math.min(this._max(left), pairTotal - minRight), vmin, 100);
          this._parts.set(sep, 'aria-controls', this._parts.id(left, 'void-splitter-item'));
          this._parts.set(sep, 'aria-valuemin', String(Math.round(vmin)));
          this._parts.set(sep, 'aria-valuemax', String(Math.round(vmax)));
          this._parts.set(sep, 'aria-valuenow', String(Math.round(this.#sizes[pair.leftIdx] ?? 0)));
        }
      }
    } finally {
      this.#wiring = false;
    }
  }

  private _setPairTarget(
    leftIdx: number,
    rightIdx: number,
    targetLeft: number,
    baseSizes: number[],
    allowSnap: boolean,
  ): boolean {
    const items = this._items();
    const left = items[leftIdx]!;
    const right = items[rightIdx]!;
    const baseLeft = baseSizes[leftIdx] ?? 0;
    const baseRight = baseSizes[rightIdx] ?? 0;
    const pairTotal = baseLeft + baseRight;

    const leftCollapsible = left.hasAttribute('collapsible');
    const rightCollapsible = right.hasAttribute('collapsible');
    const leftMin = this._min(left);
    const leftMax = this._max(left);
    const leftCollapsedSize = this._collapsedSize(left);
    const rightMin = this._min(right);
    const rightMax = this._max(right);
    const rightCollapsedSize = this._collapsedSize(right);

    let nextLeft = targetLeft;
    let leftCollapsed = false;
    let rightCollapsed = false;

    const maxLeftWithRightMin = pairTotal - (rightCollapsible ? rightCollapsedSize : rightMin);
    const minLeftWithRightMax = pairTotal - rightMax;

    if (leftCollapsible && nextLeft < (leftCollapsedSize + leftMin) / 2 && leftCollapsedSize >= minLeftWithRightMax) {
      if (allowSnap || targetLeft <= leftCollapsedSize + 0.01) {
        nextLeft = leftCollapsedSize;
        leftCollapsed = true;
      } else {
        nextLeft = Math.max(leftMin, minLeftWithRightMax);
      }
    } else {
      const hardMinLeft = Math.max(leftMin, minLeftWithRightMax);
      const hardMaxLeft = Math.min(leftMax, maxLeftWithRightMin);
      nextLeft = clamp(nextLeft, hardMinLeft, Math.max(hardMinLeft, hardMaxLeft));
    }

    let nextRight = pairTotal - nextLeft;
    if (!leftCollapsed && rightCollapsible && nextRight < (rightCollapsedSize + rightMin) / 2 && pairTotal - rightCollapsedSize <= leftMax) {
      if (allowSnap || targetLeft >= pairTotal - rightCollapsedSize - 0.01) {
        nextRight = rightCollapsedSize;
        nextLeft = pairTotal - nextRight;
        rightCollapsed = true;
      } else {
        nextRight = Math.max(rightMin, pairTotal - leftMax);
        nextLeft = pairTotal - nextRight;
      }
    }

    const rLeft = roundPct(nextLeft);
    const rRight = roundPct(pairTotal - rLeft);
    const changed = Math.abs((this.#sizes[leftIdx] ?? 0) - rLeft) > 0.001 || Math.abs((this.#sizes[rightIdx] ?? 0) - rRight) > 0.001;
    if (!changed) return false;

    if (!leftCollapsed && rLeft >= leftMin) this.#expandedSizes.set(left, rLeft);
    if (!rightCollapsed && rRight >= rightMin) this.#expandedSizes.set(right, rRight);
    this.#collapsed.set(left, leftCollapsed);
    this.#collapsed.set(right, rightCollapsed);
    this.#sizes[leftIdx] = rLeft;
    this.#sizes[rightIdx] = rRight;
    this._apply();
    return true;
  }

  private _emit(name: 'void-input' | 'void-change', index: number): void {
    const detail: SplitterEventDetail = { sizes: [...this.#sizes], index };
    this.dispatchEvent(
      name === 'void-input'
        ? new CustomEvent<SplitterEventDetail>('void-input', { bubbles: true, composed: true, detail })
        : new CustomEvent<SplitterEventDetail>('void-change', { bubbles: true, composed: true, detail }),
    );
  }

  private _onPointerDown = (e: PointerEvent): void => {
    if (this.disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const sep = (e.target as Element | null)?.closest('void-splitter-separator') as HTMLElement | null;
    if (!sep || sep.parentElement !== this) return;
    e.stopPropagation();

    const items = this._items();
    const seps = this._separators();
    const pair = this._pairForSeparator(sep, items, seps);
    if (!pair) return;

    e.preventDefault();
    // A press, not the keyboard: without focusVisible a script's focus() shows the focus ring.
    sep.focus?.({ preventScroll: true, focusVisible: false });

    const horizontal = this.orientation !== 'vertical';
    const rect = this.getBoundingClientRect();
    const sepSpan = seps.reduce((sum, s) => {
      const sr = s.getBoundingClientRect();
      return sum + (horizontal ? sr.width : sr.height);
    }, 0);
    const trackSize = Math.max(1, (horizontal ? rect.width : rect.height) - sepSpan);
    const rtl = horizontal && getComputedStyle(this).direction === 'rtl';

    this.#drag = {
      pointerId: e.pointerId,
      separator: sep,
      index: pair.sepIdx,
      startPos: horizontal ? e.clientX : e.clientY,
      trackSize,
      startSizes: [...this.#sizes],
      rtl,
      changed: false,
    };
    this.setHostAttribute('dragging', true);
    this._parts.set(sep, 'dragging', true);
    try {
      sep.setPointerCapture(e.pointerId);
    } catch { /* happy-dom / synthetic pointer events */ }

    const doc = this.ownerDocument;
    doc.addEventListener('pointermove', this._onPointerMove);
    doc.addEventListener('pointerup', this._onPointerUp);
    doc.addEventListener('pointercancel', this._onPointerUp);
  };

  private _onPointerMove = (e: PointerEvent): void => {
    const d = this.#drag;
    if (!d || e.pointerId !== d.pointerId) return;
    const horizontal = this.orientation !== 'vertical';
    const pos = horizontal ? e.clientX : e.clientY;
    const rawDeltaPx = (pos - d.startPos) * (horizontal && d.rtl ? -1 : 1);
    const deltaPct = (rawDeltaPx / d.trackSize) * 100;
    const items = this._items();
    const seps = this._separators();
    const pair = this._pairForSeparator(d.separator, items, seps);
    if (!pair) return;

    const target = (d.startSizes[pair.leftIdx] ?? 0) + deltaPct;
    if (this._setPairTarget(pair.leftIdx, pair.rightIdx, target, d.startSizes, true)) {
      d.changed = true;
      this._emit('void-input', d.index);
    }
  };

  private _onPointerUp = (e: PointerEvent): void => {
    if (!this.#drag || e.pointerId !== this.#drag.pointerId) return;
    this._endDrag(true);
  };

  private _endDrag(commit: boolean): void {
    const d = this.#drag;
    if (!d) return;
    this.#drag = null;
    const doc = this.ownerDocument;
    doc.removeEventListener('pointermove', this._onPointerMove);
    doc.removeEventListener('pointerup', this._onPointerUp);
    doc.removeEventListener('pointercancel', this._onPointerUp);
    this.setHostAttribute('dragging', null);
    this._parts.set(d.separator, 'dragging', null);
    try {
      if (d.separator.hasPointerCapture?.(d.pointerId)) d.separator.releasePointerCapture(d.pointerId);
    } catch { /* ignore */ }
    if (commit && d.changed) this._emit('void-change', d.index);
  }

  private _onKeydown = (e: KeyboardEvent): void => {
    if (this.disabled) return;
    const sep = (e.target as Element | null)?.closest('void-splitter-separator') as HTMLElement | null;
    if (!sep || sep.parentElement !== this) return;

    const map = this.orientation === 'vertical' ? splitterVerticalKeys : splitterKeys;
    const action = actionFor(this, e, map);
    if (!action) return;

    const items = this._items();
    const seps = this._separators();
    const pair = this._pairForSeparator(sep, items, seps);
    if (!pair) return;

    e.preventDefault();
    e.stopPropagation();

    const { leftIdx, rightIdx, sepIdx } = pair;
    const left = items[leftIdx]!;
    const right = items[rightIdx]!;
    const curLeft = this.#sizes[leftIdx] ?? 0;
    const curRight = this.#sizes[rightIdx] ?? 0;
    const pairTotal = curLeft + curRight;
    const step = Math.max(0.1, Number.isFinite(this.step) ? this.step : 1);
    const largeStep = step * 10;

    let changed = false;
    if (action === 'decrement' || action === 'previousPage') {
      const delta = action === 'previousPage' ? largeStep : step;
      if (this.#collapsed.get(right)) {
        const minR = this._min(right);
        changed = this._setPairTarget(leftIdx, rightIdx, pairTotal - minR, this.#sizes, false);
      } else {
        changed = this._setPairTarget(leftIdx, rightIdx, curLeft - delta, this.#sizes, true);
      }
    } else if (action === 'increment' || action === 'nextPage') {
      const delta = action === 'nextPage' ? largeStep : step;
      if (this.#collapsed.get(left)) {
        const minL = this._min(left);
        changed = this._setPairTarget(leftIdx, rightIdx, minL, this.#sizes, false);
      } else {
        changed = this._setPairTarget(leftIdx, rightIdx, curLeft + delta, this.#sizes, true);
      }
    } else if (action === 'first') {
      const minLeft = left.hasAttribute('collapsible') ? this._collapsedSize(left) : this._min(left);
      changed = this._setPairTarget(leftIdx, rightIdx, Math.max(minLeft, pairTotal - this._max(right)), this.#sizes, true);
    } else if (action === 'last') {
      const minRight = right.hasAttribute('collapsible') ? this._collapsedSize(right) : this._min(right);
      changed = this._setPairTarget(leftIdx, rightIdx, Math.min(this._max(left), pairTotal - minRight), this.#sizes, true);
    } else if (action === 'activate') {
      changed = this._toggleOrResetPair(leftIdx, rightIdx);
    }

    if (changed) this._emit('void-change', sepIdx);
  };

  private _onDblClick = (e: MouseEvent): void => {
    if (this.disabled) return;
    const sep = (e.target as Element | null)?.closest('void-splitter-separator') as HTMLElement | null;
    if (!sep || sep.parentElement !== this) return;
    e.stopPropagation();
    const items = this._items();
    const seps = this._separators();
    const pair = this._pairForSeparator(sep, items, seps);
    if (!pair) return;
    if (this._resetPair(pair.leftIdx, pair.rightIdx)) {
      this._emit('void-change', pair.sepIdx);
    }
  };

  private _toggleOrResetPair(leftIdx: number, rightIdx: number): boolean {
    const items = this._items();
    const left = items[leftIdx]!;
    const right = items[rightIdx]!;
    const pairTotal = (this.#sizes[leftIdx] ?? 0) + (this.#sizes[rightIdx] ?? 0);

    if (left.hasAttribute('collapsible')) {
      if (this.#collapsed.get(left)) {
        const restore = this.#expandedSizes.get(left) ?? this.#initialSizes[leftIdx] ?? Math.max(this._min(left), pairTotal / 2);
        return this._setPairTarget(leftIdx, rightIdx, Math.max(this._min(left), restore), this.#sizes, false);
      }
      this.#expandedSizes.set(left, this.#sizes[leftIdx]!);
      return this._setPairTarget(leftIdx, rightIdx, this._collapsedSize(left), this.#sizes, true);
    }
    if (right.hasAttribute('collapsible')) {
      if (this.#collapsed.get(right)) {
        const restore = this.#expandedSizes.get(right) ?? this.#initialSizes[rightIdx] ?? Math.max(this._min(right), pairTotal / 2);
        return this._setPairTarget(leftIdx, rightIdx, pairTotal - Math.max(this._min(right), restore), this.#sizes, false);
      }
      this.#expandedSizes.set(right, this.#sizes[rightIdx]!);
      return this._setPairTarget(leftIdx, rightIdx, pairTotal - this._collapsedSize(right), this.#sizes, true);
    }
    return this._resetPair(leftIdx, rightIdx);
  }

  private _resetPair(leftIdx: number, rightIdx: number): boolean {
    const pairTotal = (this.#sizes[leftIdx] ?? 0) + (this.#sizes[rightIdx] ?? 0);
    const initL = this.#initialSizes[leftIdx] ?? pairTotal / 2;
    const initR = this.#initialSizes[rightIdx] ?? pairTotal / 2;
    const initSum = initL + initR || 1;
    const targetLeft = (initL / initSum) * pairTotal;
    return this._setPairTarget(leftIdx, rightIdx, targetLeft, this.#sizes, false);
  }
}

if (!customElements.get('void-splitter')) {
  customElements.define('void-splitter', VoidSplitter);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-splitter': VoidSplitter;
  }
}
