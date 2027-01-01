import { property, state } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { actionFor } from '../keyboard.js';
import { isRtl, keysConverter, type KeyOverrides } from '../keys.js';
import { sidebarEndKeys, sidebarKeys } from '../keymaps/sidebar.js';
import { msg, nameHost } from '../messages.js';
import { spokenText } from '../native-label.js';
import { OverlayController } from '../overlay.js';
import { PartsController, partId } from '../parts.js';

export interface SidebarResizeDetail {
  /** The width the user left the sidebar at, in pixels (`"312px"`). */
  width: string;
}

/** Pixels per arrow key press, and per Shift + arrow. */
const STEP = 10;
const PAGE_STEP = 50;

interface DragState {
  pointerId: number;
  separator: HTMLElement;
  startX: number;
  startWidth: number;
  /** +1 when moving the pointer towards the inline end widens the sidebar, -1 when it narrows it. */
  direction: 1 | -1;
  min: number;
  max: number;
  changed: boolean;
}

/** Milliseconds the pointer rests on an item of the rail before its name appears, and has to reach the name in. */
const NAME_DELAY = 200;

/** What the theme turns into a square with an icon in a collapsed sidebar (narrow-src/sidebar.css). */
const RAIL_ITEM = [
  'void-nav-links > a',
  'void-sidebar > :is(void-brand, void-button)',
  'void-sidebar > :is(void-dropdown-menu, void-popover) > :is(void-dropdown-menu-trigger, void-popover-trigger) > void-button',
].join(',');

/** The count at the end of a link, which the theme draws as a dot in the rail (narrow-src/sidebar.css). */
const COUNT = 'void-nav-links > a > void-badge, void-nav-links > a > void-spacer ~ :not(svg, i, kbd)';

/** On a count that is `0` while the sidebar is collapsed: the theme draws no dot. */
const ZERO = 'data-void-zero';

const isZero = (count: Element): boolean => count.textContent?.trim() === '0';

/** Keys that neither press nor open the focused item, so its name stays. */
const PASSIVE_KEYS = new Set(['Escape', 'Tab', 'Shift', 'Control', 'Alt', 'Meta']);

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/**
 * Collapsible side navigation for app shells, admin panels, and documentation sites.
 *
 * With `collapsed` it is a rail of icons: the links of a `<void-nav-links>`, the `<void-brand>`, and a button or a menu
 * trigger that is a child of the sidebar show their icon (the first letter of their name without one), a count at the
 * end of a link is a dot (none while it is `0`), and the label of a group is a line. The names stay in the document,
 * so assistive technology reads what it reads in the expanded sidebar; on hover and on keyboard focus the name appears
 * beside the icon, and Escape hides it. In the narrow layout of `<void-shell>` the sidebar is a bar with its names, collapsed or not.
 *
 * With `resizable` and a `<void-sidebar-separator>` child, the user drags the separator (or focuses it and uses
 * the arrow keys) to change the width between `min-width` and `max-width`. The new width is not written to
 * `width`, which stays the authored width that a double-click or Enter restores; save `detail.width` of
 * `void-resize` and hand it back as `width` (or `--void-sidebar-width`) on the next visit.
 *
 * @fires {CustomEvent<{ reason: 'api' }>} void-collapse - `toggle()` collapsed it. Does not bubble.
 * @fires {CustomEvent<{ reason: 'api' }>} void-expand - `toggle()` expanded it. Does not bubble.
 * @fires {CustomEvent<SidebarResizeDetail>} void-resize - The user finished resizing it: at the end of a drag, after a key press on the separator, or on reset (double-click, Enter). `detail.width` is the new width in pixels (`"312px"`). Fired once per resize, never while the pointer moves, and only when the width changed. Does not bubble.
 */
export class VoidSidebar extends VoidElement {
  /** Key bindings for the actions of the separator and of the names in the rail, as JSON; `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = sidebarKeys;

  /**
   * Show the narrow, collapsed width (a rail of icons that stays on screen, not a closed panel). `toggle()` fires
   * `void-collapse` or `void-expand`; the element
   * has no built-in toggle button, so wire one (for example a `void-hamburger`) to this attribute.
   */
  @property({ type: Boolean, reflect: true }) collapsed = false;
  /**
   * CSS width when expanded. Without it the width is `--void-sidebar-width`, which you can set in CSS on the
   * sidebar or an ancestor; the attribute overrides it. A resizable sidebar returns to it on reset, and changing
   * it discards the width the user dragged to.
   */
  @property({ type: String, reflect: true }) width: string | null = null;
  /** CSS width when collapsed. Without it the width is `--void-sidebar-collapsed-width`. */
  @property({ type: String, attribute: 'collapsed-width', reflect: true }) collapsedWidth: string | null = null;
  /** Which side of the content the sidebar sits on, in the reading direction: `start` (default) or `end`. */
  @property({ type: String, reflect: true }) side: 'start' | 'end' = 'start';
  /**
   * Let the user change the width with the `<void-sidebar-separator>` child (drag, arrow keys, Home, End;
   * double-click or Enter restores `width`). Without it the separator is hidden and does nothing; while
   * `collapsed` resizing is off.
   */
  @property({ type: Boolean, reflect: true }) resizable = false;
  /**
   * Narrowest width the user can resize to, as a CSS length (`180px`, `12rem`). Without it, the collapsed width.
   */
  @property({ type: String, attribute: 'min-width', reflect: true }) minWidth: string | null = null;
  /**
   * Widest width the user can resize to, as a CSS length (`480px`, `30rem`). Without it, half the width of the
   * sidebar's container.
   */
  @property({ type: String, attribute: 'max-width', reflect: true }) maxWidth: string | null = null;

  protected readonly _parts = new PartsController(this, {
    tags: ['void-sidebar-separator'],
    onChange: () => this._wire(),
  });

  /** The width the user resized to (`"312px"`), or null for the authored width. */
  #resized: string | null = null;
  #drag: DragState | null = null;
  /** The name of an item of the rail is shown beside it. */
  @state() private _nameShown = false;
  /** The item whose name is shown, or about to be. */
  #item: HTMLElement | null = null;
  /** The element that shows the name: in the document only while it does. */
  #name: HTMLElement | null = null;
  #nameTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly _overlay: OverlayController = new OverlayController(this, {
    kind: 'tooltip',
    events: false,
    surface: () => this.#name,
    isOpen: () => this._nameShown,
    setOpen: open => {
      this._nameShown = open;
    },
    anchor: () => this.#item,
    placement: () => ({ side: this.side === 'end' ? 'left' : 'right', align: 'center' }),
  });

  /** Re-measures the visible box the separator covers when the sidebar's size or padding changes. */
  #viewObserver: ResizeObserver | null = null;

  /** Follows the numbers of the counts while the sidebar is collapsed: CSS cannot read them. */
  #countObserver: MutationObserver | null = null;

  /**
   * Collapses or expands the sidebar on behalf of the user (call it from the
   * control that toggles it, such as a `void-hamburger`) and dispatches
   * `void-collapse` or `void-expand`. Setting `collapsed` directly, or the
   * server changing the attribute, dispatches nothing.
   */
  toggle(force?: boolean): void {
    const next = force ?? !this.collapsed;
    if (next === this.collapsed) return;
    this.collapsed = next;
    const detail = { reason: 'api' as const };
    if (this.collapsed) this.dispatchEvent(new CustomEvent('void-collapse', { bubbles: false, detail }));
    else this.dispatchEvent(new CustomEvent('void-expand', { bubbles: false, detail }));
  }

  connectedCallback(): void {
    // Before anything reads layout (the separator's wiring does): a style flush at the token's width would make the
    // theme animate from there to the authored one.
    this._updateWidth();
    super.connectedCallback();
    this.setHostAttribute('role', 'navigation');
    this._name();
    this.addEventListener('pointerdown', this._onPointerDown);
    this.addEventListener('pointermove', this._onPointerMove);
    this.addEventListener('pointerup', this._onPointerUp);
    this.addEventListener('pointercancel', this._onPointerCancel);
    this.addEventListener('lostpointercapture', this._onPointerCancel);
    this.addEventListener('keydown', this._onKeydown);
    this.addEventListener('dblclick', this._onDblClick);
    this.addEventListener('focusin', this._onFocusIn);
    this.addEventListener('focusout', this._onFocusOut);
    this.addEventListener('pointerover', this._onPointerOver);
    this.addEventListener('pointerout', this._onPointerOut);
    for (const type of ['pointerdown', 'keydown', 'click']) this.addEventListener(type, this._onPress, true);
    this._observeView();
    this._observeCounts();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('pointerdown', this._onPointerDown);
    this.removeEventListener('pointermove', this._onPointerMove);
    this.removeEventListener('pointerup', this._onPointerUp);
    this.removeEventListener('pointercancel', this._onPointerCancel);
    this.removeEventListener('lostpointercapture', this._onPointerCancel);
    this.removeEventListener('keydown', this._onKeydown);
    this.removeEventListener('dblclick', this._onDblClick);
    this.removeEventListener('focusin', this._onFocusIn);
    this.removeEventListener('focusout', this._onFocusOut);
    this.removeEventListener('pointerover', this._onPointerOver);
    this.removeEventListener('pointerout', this._onPointerOut);
    for (const type of ['pointerdown', 'keydown', 'click']) this.removeEventListener(type, this._onPress, true);
    this._hideName();
    this.#viewObserver?.disconnect();
    this.#viewObserver = null;
    this.#countObserver?.disconnect();
    this.#countObserver = null;
    this._endDrag(false);
  }

  private _name(): void {
    nameHost(this, msg(this, 'sidebar.label'), (n, v) => this.setHostAttribute(n, v));
  }

  updated(changed: Map<string, unknown>): void {
    this._name();
    // The overlay has closed by now: nothing of it stays among the author's elements.
    if (!this._nameShown) this.#name?.remove();
    if (changed.has('collapsed')) this._hideName();
    // A new authored width (the application restoring a saved one, the server) replaces the dragged one.
    if (changed.has('width') && changed.get('width') !== undefined) this.#resized = null;
    if (changed.has('collapsed') || changed.has('width') || changed.has('collapsedWidth')) {
      this._updateWidth();
    }
    if (changed.has('collapsed') && this.collapsed) this._endDrag(false);
    if (['resizable', 'collapsed', 'minWidth', 'maxWidth', 'width', 'collapsedWidth', 'side'].some(k => changed.has(k))) {
      // Through the controller, so a pass that writes nothing (resizable turned off) takes the old wiring off.
      if (this.isConnected) {
        this._parts.sync();
        this._observeView();
        this._observeCounts();
      }
    }
  }

  private _updateWidth(): void {
    // A private override the theme reads before the token, so an attribute wins and an unset one leaves the
    // token (set in CSS on the sidebar or an ancestor) in charge.
    this.setHostStyle('--_void-sidebar-width', this.collapsed ? this.collapsedWidth : (this.#resized ?? this.width));
  }

  // ── Resizing ──

  /** Resizing is on: `resizable`, not collapsed. */
  private get _active(): boolean {
    return this.resizable && !this.collapsed;
  }

  /** The separator: a direct child, the first one. */
  private _separator(): HTMLElement | null {
    return this._parts.all('void-sidebar-separator').find(el => el.parentElement === this) ?? null;
  }

  private _wire(): void {
    if (!this.isConnected) return;
    // Written on every count, so that a mark a morph paired with the wrong one goes. Expanded, none is: the sync
    // takes the marks off.
    if (this.collapsed) for (const count of this._parts.all(COUNT)) this._parts.set(count, ZERO, isZero(count));
    const sep = this._separator();
    this._measureView();
    if (!sep || !this.resizable) return; // nothing written: the sync takes off what an earlier pass wrote
    const active = this._active;
    this._parts.set(sep, 'role', 'separator');
    this._parts.set(sep, 'aria-orientation', 'vertical');
    this._parts.provide(sep, 'aria-label', msg(this, 'sidebar.resize'));
    if (!this.id) this.setHostAttribute('id', partId('void-sidebar'));
    this._parts.set(sep, 'aria-controls', this.id);
    this._parts.set(sep, 'tabindex', active ? '0' : null);
    this._parts.set(sep, 'aria-disabled', active ? null : 'true');
    this._writeValues(sep);
  }

  /** Watches the text of the counts while the sidebar is collapsed. */
  private _observeCounts(): void {
    if (!this.collapsed) {
      this.#countObserver?.disconnect();
      this.#countObserver = null;
    } else if (!this.#countObserver) {
      this.#countObserver = new MutationObserver(() => {
        // Most changes are none of a count (the name of an item comes and goes in here): only a wrong mark is work.
        if (this._parts.all(COUNT).some(count => isZero(count) !== count.hasAttribute(ZERO))) this._parts.sync();
      });
      this.#countObserver.observe(this, { childList: true, characterData: true, subtree: true });
    }
  }

  /** Watches the sidebar's box while it is resizable. */
  private _observeView(): void {
    if (!this.resizable) {
      this.#viewObserver?.disconnect();
      this.#viewObserver = null;
    } else if (!this.#viewObserver && typeof ResizeObserver !== 'undefined') {
      this.#viewObserver = new ResizeObserver(() => this._measureView());
      this.#viewObserver.observe(this);
    }
  }

  /**
   * The sidebar's visible box, for the theme: CSS keeps the separator along the whole inner edge while the content
   * scrolls (a sticky strip), but has no way to name the height of the scroller or its padding and gap.
   */
  private _measureView(): void {
    if (!this.resizable || !this._separator()) {
      for (const name of ['view', 'padding-top', 'stick', 'padding-edge', 'gap']) this.setHostStyle(`--_void-sidebar-${name}`, null);
      return;
    }
    const cs = getComputedStyle(this);
    const px = (v: string): string => `${parseFloat(v) || 0}px`;
    // clientHeight is rounded: never taller than the box, which would add to the scroll height.
    const view = this.clientHeight - (parseFloat(cs.height) % 1 ? 1 : 0);
    // Only a sidebar that is a scroller pins the strip; with visible overflow it would follow the page's scroller.
    const scrolls = !/^(visible|clip)$/.test(cs.overflowY);
    const padding = px(cs.paddingTop);
    this.setHostStyle('--_void-sidebar-view', `${Math.max(0, view)}px`);
    this.setHostStyle('--_void-sidebar-padding-top', padding);
    this.setHostStyle('--_void-sidebar-stick', scrolls ? `-${padding}` : null);
    this.setHostStyle('--_void-sidebar-padding-edge', px(this.side === 'end' ? cs.paddingInlineStart : cs.paddingInlineEnd));
    this.setHostStyle('--_void-sidebar-gap', px(cs.rowGap));
  }

  /** aria-valuenow / min / max in pixels. Reads layout, so it only runs where the values may have changed. */
  private _writeValues(sep: HTMLElement): void {
    const { min, max } = this._bounds();
    this._parts.set(sep, 'aria-valuemin', String(Math.round(min)));
    this._parts.set(sep, 'aria-valuemax', String(Math.round(max)));
    this._parts.set(sep, 'aria-valuenow', String(Math.round(this._currentWidth())));
  }

  /** A CSS length in pixels, or null when it cannot be resolved without layout (a `calc()`, a `var()`). */
  private _px(length: string | null | undefined, percentOf: () => number): number | null {
    const m = /^\s*(-?\d*\.?\d+)(px|rem|em|vw|vh|vi|%)?\s*$/i.exec(length ?? '');
    if (!m) return null;
    const n = Number(m[1]);
    const unit = (m[2] ?? 'px').toLowerCase();
    const view = this.ownerDocument.defaultView;
    const fontSize = (el: Element) => parseFloat(getComputedStyle(el).fontSize) || 16;
    switch (unit) {
      case 'px':
        return n;
      case 'rem':
        return n * fontSize(this.ownerDocument.documentElement);
      case 'em':
        return n * fontSize(this);
      case 'vw':
      case 'vi':
        return (n * (view?.innerWidth ?? 0)) / 100;
      case 'vh':
        return (n * (view?.innerHeight ?? 0)) / 100;
      default:
        return (n * percentOf()) / 100;
    }
  }

  private _containerWidth(): number {
    const parent = this.parentElement;
    return parent ? parent.getBoundingClientRect().width || parent.clientWidth : 0;
  }

  /**
   * The expanded width in pixels: the one the user resized to, else the authored one (`width`, the token). One that
   * only layout can resolve is read from there.
   */
  private _currentWidth(): number {
    const given = this.#resized ?? this.width ?? getComputedStyle(this).getPropertyValue('--void-sidebar-width');
    return this._px(given, () => this._containerWidth()) ?? this._layoutWidth();
  }

  /** The rendered width, or the one it is animating to: what a `var()` or `calc()` comes to. */
  private _layoutWidth(): number {
    const transition = this.getAnimations?.().find(a => (a as CSSTransition).transitionProperty === 'width');
    const frames = (transition?.effect as KeyframeEffect | null | undefined)?.getKeyframes() ?? [];
    const target = parseFloat(String(frames[frames.length - 1]?.width));
    return Number.isNaN(target) ? this.getBoundingClientRect().width : target;
  }

  /** The range the user can resize in, in pixels. */
  private _bounds(): { min: number; max: number } {
    const of = () => this._containerWidth();
    const collapsed = this.collapsedWidth ?? getComputedStyle(this).getPropertyValue('--void-sidebar-collapsed-width');
    const min = Math.max(0, this._px(this.minWidth, of) ?? this._px(collapsed, of) ?? 0);
    const max = this._px(this.maxWidth, of) ?? of() / 2;
    return { min, max: Math.max(min, max) };
  }

  /** Sets the width (clamped) and returns whether it changed. */
  private _resizeTo(px: number, min: number, max: number): boolean {
    const next = Math.round(clamp(px, min, max));
    if (next === Math.round(this._currentWidth())) return false;
    this.#resized = `${next}px`;
    this._updateWidth();
    const sep = this._separator();
    if (sep) this._writeValues(sep);
    return true;
  }

  private _emitResize(width: number): void {
    const detail: SidebarResizeDetail = { width: `${Math.round(width)}px` };
    this.dispatchEvent(new CustomEvent<SidebarResizeDetail>('void-resize', { bubbles: false, detail }));
  }

  /** The separator an event came from, when resizing is on. */
  private _target(e: Event): HTMLElement | null {
    if (!this._active) return null;
    const sep = this._separator();
    return sep && e.target instanceof Node && sep.contains(e.target) ? sep : null;
  }

  private _onPointerDown = (e: PointerEvent): void => {
    if (e.defaultPrevented || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const sep = this._target(e);
    if (!sep) return;
    e.preventDefault(); // no text selection, no native drag
    // A press, not the keyboard: without focusVisible a script's focus() shows the focus ring.
    sep.focus?.({ preventScroll: true, focusVisible: false });
    const { min, max } = this._bounds();
    // Towards the inline end widens a start sidebar; the direction flips for an end sidebar and in RTL.
    const flip = (this.side === 'end') !== isRtl(this);
    this.#drag = {
      pointerId: e.pointerId,
      separator: sep,
      startX: e.clientX,
      startWidth: this._currentWidth(),
      direction: flip ? -1 : 1,
      min,
      max,
      changed: false,
    };
    this.setHostAttribute('dragging', true);
    try {
      sep.setPointerCapture(e.pointerId);
    } catch { /* a synthetic pointer event has no active pointer */ }
  };

  private _onPointerMove = (e: PointerEvent): void => {
    const d = this.#drag;
    if (!d || e.pointerId !== d.pointerId) return;
    const target = d.startWidth + (e.clientX - d.startX) * d.direction;
    if (this._resizeTo(target, d.min, d.max)) d.changed = true;
  };

  private _onPointerUp = (e: PointerEvent): void => {
    if (this.#drag && e.pointerId === this.#drag.pointerId) this._endDrag(true);
  };

  private _onPointerCancel = (e: PointerEvent): void => {
    // A cancelled drag keeps the width it reached and still reports it: the width on screen is the user's.
    if (this.#drag && e.pointerId === this.#drag.pointerId) this._endDrag(true);
  };

  private _endDrag(commit: boolean): void {
    const d = this.#drag;
    if (!d) return;
    this.#drag = null;
    this.setHostAttribute('dragging', null);
    try {
      if (d.separator.hasPointerCapture?.(d.pointerId)) d.separator.releasePointerCapture(d.pointerId);
    } catch { /* already released */ }
    if (commit && d.changed) this._emitResize(this._currentWidth());
  }

  private _onKeydown = (e: KeyboardEvent): void => {
    const sep = this._target(e);
    if (!sep) return;
    const action = actionFor(this, e, this.side === 'end' ? sidebarEndKeys : sidebarKeys);
    if (!action || action === 'close') return;
    e.preventDefault();
    e.stopPropagation();
    if (action === 'reset') {
      this._reset();
      return;
    }
    const { min, max } = this._bounds();
    const now = this._currentWidth();
    const target =
      action === 'decrement' ? now - STEP
      : action === 'increment' ? now + STEP
      : action === 'previousPage' ? now - PAGE_STEP
      : action === 'nextPage' ? now + PAGE_STEP
      : action === 'first' ? min
      : action === 'last' ? max
      : now;
    if (this._resizeTo(target, min, max)) this._emitResize(this._currentWidth());
  };

  private _onDblClick = (e: MouseEvent): void => {
    if (!this._target(e)) return;
    e.preventDefault();
    this._reset();
  };

  /** Restores the authored width (`width`, or `--void-sidebar-width`); `void-resize` if the width changed. */
  private _reset(): void {
    if (this.#resized === null) return;
    const before = this._currentWidth();
    this.#resized = null;
    this._updateWidth();
    const after = this._currentWidth();
    const sep = this._separator();
    if (sep) this._writeValues(sep);
    if (Math.round(after) !== Math.round(before)) this._emitResize(after);
  }

  private _onFocusIn = (e: FocusEvent): void => {
    // The container may have changed size since the values were written: refresh them for assistive technology.
    const sep = this._target(e);
    if (sep) this._writeValues(sep);
    const item = this._railItem(e.target);
    // Keyboard focus only: a press that focuses the item is not a question about its name.
    if (item && (e.target as Element).matches(':focus-visible')) this._showName(item, 'focus');
  };

  // ── The names in the rail ──

  /** The item of the rail that `node` is in, when its name is hidden and nothing else shows it. */
  private _railItem(node: EventTarget | null): HTMLElement | null {
    if (!this.collapsed || !(node instanceof Element)) return null;
    const item = node.closest<HTMLElement>(RAIL_ITEM);
    if (!item || item.closest('void-sidebar') !== this || item.getAttribute('aria-expanded') === 'true') return null;
    // The theme says whether this is a rail: without it, and in the shell's narrow layout, the names are there to read.
    return getComputedStyle(this).getPropertyValue('--_void-rail').trim() ? item : null;
  }

  private _showName(item: HTMLElement, reason: 'hover' | 'focus'): void {
    clearTimeout(this.#nameTimer);
    // The parts of the name one by one: `<span>Inbox</span><span>12</span>` is two words.
    const text = item.getAttribute('aria-label')?.trim()
      || Array.from(item.childNodes, n => spokenText(n, null).trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ');
    if (!text) return;
    if (!this.#name) {
      this.#name = this.ownerDocument.createElement('span');
      this.#name.className = 'void-sidebar-name';
      this.#name.setAttribute('popover', 'manual');
      // The item has this name already: it is not read twice.
      this.#name.setAttribute('aria-hidden', 'true');
    }
    this.#name.textContent = text;
    if (this.#name.parentNode !== this) this.append(this.#name);
    this.#item = item;
    // From the item to the edge of the sidebar on the side of the page: the theme starts its gap there.
    const [box, own] = [this.getBoundingClientRect(), item.getBoundingClientRect()];
    const room = (this.side === 'end') === isRtl(this) ? box.right - own.right : own.left - box.left;
    this.#name.style.setProperty('--_void-rail-room', `${Math.max(0, room)}px`);
    // Shown for another item, it moves to this one.
    if (this._nameShown) this.requestUpdate();
    else this._overlay.requestOpen(reason);
  }

  private _hideName(reason: 'hover' | 'blur' | 'api' = 'api'): void {
    clearTimeout(this.#nameTimer);
    this._overlay.requestClose(reason);
  }

  private _onPointerOver = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return;
    if (this.#name?.contains(e.target as Node)) {
      clearTimeout(this.#nameTimer);
      return;
    }
    const item = this._railItem(e.target);
    if (!item || (e.relatedTarget instanceof Node && item.contains(e.relatedTarget))) return;
    clearTimeout(this.#nameTimer);
    if (this._nameShown) this._showName(item, 'hover');
    else this.#nameTimer = setTimeout(() => this._railItem(item) && this._showName(item, 'hover'), NAME_DELAY);
  };

  private _onPointerOut = (e: PointerEvent): void => {
    const to = e.relatedTarget;
    if (to instanceof Node && (this.#name?.contains(to) || (this._railItem(e.target)?.contains(to) ?? false))) return;
    clearTimeout(this.#nameTimer);
    if (!this._nameShown) return;
    this.#nameTimer = setTimeout(() => {
      // The item with the keyboard focus keeps its name, or takes it back.
      const focused = this.querySelector(':focus-visible');
      const item = this._railItem(focused);
      if (item) this._showName(item, 'focus');
      else this._hideName('hover');
    }, NAME_DELAY);
  };

  private _onFocusOut = (): void => {
    if (!this.#name?.matches(':hover')) this._hideName('blur');
  };

  /** A press on an item, or a key that opens it, is the end of the question: a menu opens without the name over it. */
  private _onPress = (e: Event): void => {
    if (e instanceof KeyboardEvent && PASSIVE_KEYS.has(e.key)) return;
    if (!this.#name?.contains(e.target as Node)) this._hideName();
  };
}

if (!customElements.get('void-sidebar')) {
  customElements.define('void-sidebar', VoidSidebar);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-sidebar': VoidSidebar;
  }
}
