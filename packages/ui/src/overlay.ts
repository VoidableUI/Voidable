import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { projectionApi } from './projection-api.js';
import { actionFor, isImeKey } from './keys.js';
import { TABBABLE, isRendered, isTabbable, tabbables } from './tabbable.js';
import { REGISTRY_KEY, modalCloses } from './top-modal.js';

/**
 * The shared overlay model behind every Void UI component that opens something
 * on top of the page: dialog, drawer, popover, hover-card, dropdown-menu,
 * nav-menu, tooltip, the combobox / multiselect / date-picker panels and the toast
 * container.
 *
 * The platform does the heavy lifting:
 *
 * - **Modal** overlays (dialog, drawer) render a native `<dialog>` opened with
 *   `showModal()`: top layer, `::backdrop`, an inert page behind it (so Tab and
 *   assistive technology cannot reach it) and focus kept inside.
 * - **Non-modal** overlays render a `popover="manual"` element shown with
 *   `showPopover()`: top layer, so no `overflow`, `transform` or `z-index` of an
 *   ancestor can clip or bury it, and `display: none` (nothing visible,
 *   focusable or exposed) while closed.
 * - **Placement** uses CSS anchor positioning (`position-anchor`,
 *   `position-area`, `position-try-fallbacks`), where the browser supports it.
 *   Elsewhere, and whenever the CSS result would still overflow the viewport, a
 *   small JavaScript positioner places the overlay with flipping and clamping.
 *
 * What the platform does not decide is shared here, once per document:
 *
 * - **One stack.** Escape and outside pointer presses close only the topmost
 *   overlay, whatever the engine's own close-request rules are, and an overlay
 *   that is not closable (`hide-close`) swallows them. Overlays nest
 *   (a select inside a popover inside a dialog inside a drawer); closing one
 *   closes the overlays opened inside it.
 * - **Counted scroll lock** while any modal is open.
 * - **Focus**: moved in on open (modal always; non-modal when opened by the
 *   user), returned to the opener on close, with fallbacks when the opener was
 *   removed or hidden meanwhile.
 * - **Trigger ARIA**: `aria-haspopup`, `aria-expanded` and `aria-controls`.
 * - **Events**: `void-open` and `void-close` with `detail.reason`; `void-close`
 *   is cancelable when the user caused it. Like the native `toggle` and `close`
 *   events they do not bubble, so a tooltip or select closing inside a dialog is
 *   never mistaken for the dialog closing.
 * - **Morph resilience**: if the surface was taken out of the document and put
 *   back (a morph without `Element.moveBefore`), rebuilt by recovery, or dropped
 *   from the top layer by a move (`moveBefore` in Firefox, for a surface in a
 *   shadow root), an open overlay is shown again with focus kept where it was,
 *   below the overlays that were above it.
 *
 * Document listeners exist only while at least one overlay is open, and all
 * shared state lives on the document (not in module scope).
 */

export type OverlayKind = 'modal' | 'dialog' | 'menu' | 'listbox' | 'tooltip' | 'hover';
/** Why an overlay closed. All but `api` and `parent` come from the user and make `void-close` cancelable. */
export type OverlayCloseReason =
  | 'escape'
  | 'outside'
  | 'blur'
  | 'trigger'
  | 'close-button'
  | 'swipe'
  | 'select'
  | 'hover'
  | 'form'
  | 'parent'
  | 'api';
/** Why an overlay opened. */
export type OverlayOpenReason = 'trigger' | 'keyboard' | 'hover' | 'focus' | 'api';
export type OverlaySide = 'top' | 'bottom' | 'left' | 'right';
export type OverlayAlign = 'start' | 'center' | 'end';

export interface OverlayCloseDetail {
  reason: OverlayCloseReason;
}
export interface OverlayOpenDetail {
  reason: OverlayOpenReason;
}

export interface OverlayOptions {
  kind: OverlayKind;
  /** The rendered `<dialog>` (modal) or `popover` element (everything else). */
  surface: () => HTMLElement | null | undefined;
  /** The component's open state (usually its `open` property). */
  isOpen: () => boolean;
  /** Changes the component's open state; the controller reacts in the next update. */
  setOpen: (open: boolean) => void;
  /** The element that opens the overlay: gets trigger ARIA, counts as inside, receives focus as a fallback. */
  trigger?: () => HTMLElement | null | undefined;
  /** `aria-haspopup` value written on the trigger. Omit to leave the trigger's ARIA alone. */
  haspopup?: 'dialog' | 'menu' | 'listbox';
  /** The element the overlay is placed against. Omit for overlays that are not anchored. */
  anchor?: () => Element | null | undefined;
  /**
   * Virtual viewport coordinates (e.g. a textarea caret rect) to anchor against.
   * Forces JS `fixed` placement, skipping CSS `anchor-name` and `--void-overlay-anchor-width`.
   */
  anchorRect?: () => { left: number; top: number; right: number; bottom: number; width: number; height: number } | null | undefined;
  /**
   * Writes a style property on the host (the component's `setHostStyle`), used
   * when the anchor is the host itself so the anchor name survives morphs.
   */
  hostStyle?: (property: string, value: string | null) => void;
  placement?: () => { side: OverlaySide; align: OverlayAlign };
  /** Whether Escape, outside presses and the close button may close it (default: always). */
  closable?: () => boolean;
  /**
   * The element whose key actions (`keys`, `configureKeys`) say which key closes the overlay, when that is not the
   * host: an entry of a navigation menu is closed by its menu's `close`. Default: the host.
   */
  keyHost?: () => HTMLElement | null | undefined;
  /**
   * What receives focus when the overlay opens. Return `null` to use the default
   * for the kind, `false` to leave focus where it is.
   */
  initialFocus?: (reason: OverlayOpenReason) => HTMLElement | null | false;
  /**
   * Writes (`null` removes) an attribute the controller manages on an element
   * the author wrote (trigger ARIA on the trigger's control, placement
   * attributes on a content part). Components with explicit parts pass their
   * PartsController's `set`, so the attributes survive morphs. Default: plain
   * `setAttribute` / `removeAttribute`.
   */
  attr?: (el: Element, name: string, value: string | null) => void;
  /** Same as `attr` for inline style properties (anchor names, positioner coordinates). */
  style?: (el: HTMLElement, property: string, value: string | null) => void;
  /**
   * `false` for an overlay that is a detail of the component and not a state of it (the whole name of a file chip):
   * no `void-open` or `void-close` is dispatched. Default: they are.
   */
  events?: boolean;
}

/** Same as a native `<dialog>`'s `cancel`: not cancelable for programmatic changes. */
const USER_REASONS = new Set<OverlayCloseReason>(['escape', 'outside', 'blur', 'trigger', 'close-button', 'swipe', 'select', 'hover']);
/** Overlays that come and go with the pointer or focus and never take outside presses. */
const TRANSIENT = new Set<OverlayKind>(['tooltip', 'hover']);
const notTransient = (c: OverlayController): boolean => !TRANSIENT.has(c.kind);

/** The parts of the platform's `CloseWatcher` used here (not in every DOM typing yet). */
interface CloseWatcherLike extends EventTarget {
  destroy(): void;
}
type CloseWatcherConstructor = new () => CloseWatcherLike;

function canFocus(el: Element | null | undefined): boolean {
  if (!el || !el.isConnected || typeof (el as HTMLElement).focus !== 'function') return false;
  const h = el as HTMLElement;
  if ((h as HTMLButtonElement).disabled || h.closest('[inert]')) return false;
  if (h !== h.ownerDocument.body && h.tabIndex < 0 && !h.hasAttribute('tabindex')) return false;
  return isRendered(h);
}

/** Fields typed into: a browser shows their focus however they got it, so theirs is never held back. */
const TEXT_ENTRY =
  'textarea, select, [contenteditable]:not([contenteditable="false"]), input:not([type="button"], [type="submit"], [type="reset"], [type="checkbox"], [type="radio"], [type="range"], [type="color"], [type="file"], [type="image"])';

function matchesSafe(el: Element, selector: string): boolean | null {
  try {
    return el.matches(selector);
  } catch {
    return null;
  }
}

/**
 * Whether a press, not a key, is opening an overlay now, told without a listener on the document while nothing is
 * open: a pressed control has focus but not `:focus-visible`. A press on something that takes no focus leaves
 * nothing focused, while a key needs a focused control; without any recent input (opened as the page loads) it is
 * no press.
 */
function openedByPress(doc: Document): boolean {
  let active = doc.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  if (active && active !== doc.body) return matchesSafe(active, ':focus-visible') === false;
  return !!doc.defaultView?.navigator.userActivation?.isActive;
}

const supportsPopover = (el: HTMLElement): boolean => typeof el.showPopover === 'function';

const plainAttr = (el: Element, name: string, value: string | null): void => {
  if (value === null) {
    if (el.hasAttribute(name)) el.removeAttribute(name);
  } else if (el.getAttribute(name) !== value) {
    el.setAttribute(name, value);
  }
};

const plainStyle = (el: HTMLElement, property: string, value: string | null): void => {
  if (value === null) el.style.removeProperty(property);
  else if (el.style.getPropertyValue(property) !== value) el.style.setProperty(property, value);
};

/** Whether the surface is currently shown the way the controller shows it. */
/** Marks a surface shown again while open, for one frame: the theme drops its entry transition. */
const RESHOW_ATTR = 'data-void-reshow';

/** Marks a surface whose entry transition has begun, until it closes: the theme lets no other transition start. */
const ENTERED_ATTR = 'data-void-entered';

function isShown(surface: HTMLElement, modal: boolean): boolean {
  if (modal) {
    const dialog = surface as HTMLDialogElement;
    if (!dialog.open) return false;
    // Every engine with the Popover API also has :modal (it shipped first);
    // without either (test DOMs), an open dialog counts as shown.
    return supportsPopover(dialog) ? (matchesSafe(dialog, ':modal') ?? true) : true;
  }
  if (supportsPopover(surface)) return matchesSafe(surface, ':popover-open') ?? !surface.hidden;
  return !surface.hidden;
}

/**
 * Chromium: a modal surface shown again as its exit transition ends, before the page was restyled without that
 * transition, computes to its open `display` and has no box for two more frames. Nothing in it can take focus and
 * it cannot be measured. Styled once as not displayed, with no transition, it gets its box now and enters as usual.
 * A surface that has its box is left alone.
 */
function ensureBox(surface: HTMLElement): void {
  if (typeof surface.checkVisibility !== 'function' || surface.checkVisibility()) return;
  const { style } = surface;
  const saved = (['transition', 'display'] as const).map(p => [p, style.getPropertyValue(p), style.getPropertyPriority(p)] as const);
  style.setProperty('transition', 'none', 'important');
  style.setProperty('display', 'none', 'important');
  surface.checkVisibility();
  for (const [property, value, priority] of saved) {
    if (value) style.setProperty(property, value, priority);
    else style.removeProperty(property);
  }
  if (!surface.getAttribute('style')) surface.removeAttribute('style');
}

/** Overrides for feature detection, set by tests and probes on the document. */
const FORCE_KEY = Symbol.for('@voidable/ui:overlay-force-fallback');

/** CSS anchor positioning with flip fallbacks, as the positioner needs it. */
function supportsAnchoring(doc: Document): boolean {
  if ((doc as unknown as Record<symbol, unknown>)[FORCE_KEY]) return false;
  const css = doc.defaultView?.CSS;
  if (!css?.supports) return false;
  return (
    css.supports('anchor-name: --void-a') &&
    css.supports('position-area: block-end span-inline-end') &&
    css.supports('position-try-fallbacks: flip-block')
  );
}

/** A unique id for generated `id`s and anchor names (random: no module state, safe across library copies). */
function nextId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

// ── Per-document registry ───────────────────────────────────────────────────

type RegistryDocument = Document & { [REGISTRY_KEY]?: OverlayRegistry };

/** Saved inline styles of the root element while scroll is locked. */
interface ScrollLock {
  overflow: string;
  overflowPriority: string;
  gutter: string;
  gutterPriority: string;
}

class OverlayRegistry {
  readonly stack: OverlayController[] = [];
  private _locks = 0;
  private _saved: ScrollLock | null = null;
  private _listening = false;
  private _positioned = new Set<OverlayController>();
  private _frame = 0;
  private _resize: ResizeObserver | null = null;
  private readonly _listeners = new Set<(count: number) => void>();
  private _count = 0;

  /** The user got here with a press (mouse, touch, pen) and not a key. Set as an overlay opens, then by input while one is open. */
  pressed = false;

  /** An open overlay is being shown again: the focus changes that causes are not the user leaving an overlay. */
  reshowing = false;

  constructor(private readonly _doc: Document) {}

  /**
   * Moves focus for the user. After a press it does so without `:focus-visible`. Opening and closing a `<dialog>`
   * leaves focus on nothing for a moment, and a browser shows a ring on what code focuses next: WebKit always,
   * Chromium and Firefox when the press was on something that takes no focus. After a key the browser decides.
   */
  focus(target: HTMLElement, options: FocusOptions = {}): void {
    if (!this.pressed || matchesSafe(target, TEXT_ENTRY)) {
      target.focus(options);
      return;
    }
    const quiet = { ...options, focusVisible: false };
    target.focus(quiet);
    // The native dialog had focused it already, and focusing the focused element changes nothing.
    if (target.ownerDocument.activeElement === target && matchesSafe(target, ':focus-visible')) {
      target.blur();
      target.focus(quiet);
    }
  }

  static of(doc: Document): OverlayRegistry {
    const d = doc as RegistryDocument;
    return (d[REGISTRY_KEY] ??= new OverlayRegistry(doc));
  }

  push(c: OverlayController): void {
    const i = this.stack.indexOf(c);
    if (i >= 0) this.stack.splice(i, 1);
    this.stack.push(c);
    this._listen();
    this._notify();
  }

  remove(c: OverlayController): void {
    const i = this.stack.indexOf(c);
    if (i >= 0) this.stack.splice(i, 1);
    this.unposition(c);
    if (!this.stack.length) this._unlisten();
    this._notify();
  }

  /** Open overlays that are not transient (tooltips and hover cards come and go with the pointer). */
  get count(): number {
    return this.stack.filter(notTransient).length;
  }

  subscribe(listener: (count: number) => void): () => void {
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  private _notify(): void {
    const count = this.count;
    if (count === this._count) return;
    this._count = count;
    // A snapshot: a listener may unsubscribe (itself or another) while being called.
    for (const listener of [...this._listeners]) {
      if (!this._listeners.has(listener)) continue;
      try {
        listener(count);
      } catch (error) {
        // One failing listener must not keep the others (or the overlay) from working.
        queueMicrotask(() => {
          throw error;
        });
      }
    }
  }

  top(filter: (c: OverlayController) => boolean = () => true): OverlayController | undefined {
    for (let i = this.stack.length - 1; i >= 0; i--) if (filter(this.stack[i])) return this.stack[i];
    return undefined;
  }

  /** Overlays above `c` in the stack whose host is inside `c`'s host (opened inside it). */
  nestedIn(c: OverlayController): OverlayController[] {
    const i = this.stack.indexOf(c);
    if (i < 0) return [];
    return this.stack.slice(i + 1).filter(o => o !== c && c.host.contains(o.host));
  }

  get locked(): number {
    return this._locks;
  }

  lock(): void {
    if (this._locks++ > 0) return;
    const root = this._doc.documentElement;
    const win = this._doc.defaultView;
    const style = root.style;
    this._saved = {
      overflow: style.getPropertyValue('overflow'),
      overflowPriority: style.getPropertyPriority('overflow'),
      gutter: style.getPropertyValue('scrollbar-gutter'),
      gutterPriority: style.getPropertyPriority('scrollbar-gutter'),
    };
    // Keep the scrollbar's space so the page does not shift sideways.
    if (win && win.innerWidth > root.clientWidth) style.setProperty('scrollbar-gutter', 'stable');
    style.setProperty('overflow', 'hidden');
  }

  unlock(): void {
    if (this._locks === 0) return;
    if (--this._locks > 0) return;
    const style = this._doc.documentElement.style;
    const saved = this._saved;
    this._saved = null;
    style.removeProperty('overflow');
    style.removeProperty('scrollbar-gutter');
    if (saved?.overflow) style.setProperty('overflow', saved.overflow, saved.overflowPriority);
    if (saved?.gutter) style.setProperty('scrollbar-gutter', saved.gutter, saved.gutterPriority);
  }

  /** Keeps a JavaScript-positioned overlay placed while the page scrolls or resizes, or a webfont arrives. */
  position(c: OverlayController): void {
    this._positioned.add(c);
    const win = this._doc.defaultView;
    if (win && typeof win.ResizeObserver === 'function') {
      this._resize ??= new win.ResizeObserver(() => {
        // Before the browser paints, so that a surface that grew is never seen on its other side.
        for (const c of [...this._positioned]) c.resized();
        this._schedule();
      });
      const surface = c.surfaceElement;
      if (surface) this._resize.observe(surface);
      const anchor = c.anchorElement;
      if (anchor) this._resize.observe(anchor);
    }
  }

  unposition(c: OverlayController): void {
    if (!this._positioned.delete(c)) return;
    if (!this._positioned.size) {
      this._resize?.disconnect();
      this._resize = null;
    }
  }

  private _schedule = (): void => {
    if (this._frame || !this._positioned.size) return;
    const win = this._doc.defaultView;
    if (!win) return;
    this._frame = win.requestAnimationFrame(() => {
      this._frame = 0;
      for (const c of this._positioned) c.reposition();
    });
  };

  /**
   * A font swap moves the text an overlay is anchored to (a caret) without resizing anything observed.
   * `ready`, not the `loadingdone` event: WebKit does not fire it for `@font-face` fonts.
   */
  private _awaitFonts = (): void => {
    void this._doc.fonts?.ready?.then(this._schedule);
  };

  private _listen(): void {
    if (this._listening) return;
    this._listening = true;
    const doc = this._doc;
    doc.addEventListener('keydown', this._onKeydown);
    doc.addEventListener('pointerdown', this._onPointerdown, true);
    doc.addEventListener('focusin', this._onFocusin);
    doc.addEventListener('scroll', this._schedule, { capture: true, passive: true });
    doc.defaultView?.addEventListener('resize', this._schedule);
    // Fonts already on their way, and those first asked for while the overlay is open.
    this._awaitFonts();
    doc.fonts?.addEventListener?.('loading', this._awaitFonts);
  }

  private _unlisten(): void {
    if (!this._listening) return;
    this._listening = false;
    const doc = this._doc;
    doc.removeEventListener('keydown', this._onKeydown);
    doc.removeEventListener('pointerdown', this._onPointerdown, true);
    doc.removeEventListener('focusin', this._onFocusin);
    doc.removeEventListener('scroll', this._schedule, { capture: true });
    doc.defaultView?.removeEventListener('resize', this._schedule);
    doc.fonts?.removeEventListener?.('loading', this._awaitFonts);
    if (this._frame) doc.defaultView?.cancelAnimationFrame(this._frame);
    this._frame = 0;
    this._resize?.disconnect();
    this._resize = null;
    this._positioned.clear();
  }

  /**
   * The `close` action (Escape unless the application rebound it, see keys.ts) closes the topmost overlay only; a
   * non-closable one swallows it. A key an application already cancelled (`defaultPrevented`) does nothing here and
   * the browser honours that too.
   */
  private _onKeydown = (e: KeyboardEvent): void => {
    this.pressed = false;
    if (e.defaultPrevented || isImeKey(e)) return;
    const top = this.top();
    if (!top) return;
    if (actionFor(top.keyHost, e) !== 'close') {
      // Escape with `close` unbound: the browser's own close request (a modal's `<dialog>`, a non-modal overlay's
      // CloseWatcher) must not close it either.
      if (e.key === 'Escape' && notTransient(top)) e.preventDefault();
      return;
    }
    // Handled here for every engine: the native dialog's own close request
    // (which may not be cancelable a second time) must not run as well.
    e.preventDefault();
    top.requestClose('escape');
  };

  /** A press outside the topmost (non-transient) overlay closes it, and only it. */
  private _onPointerdown = (e: PointerEvent): void => {
    this.pressed = true;
    if (e.button !== undefined && e.button > 0) return;
    const top = this.top(c => !TRANSIENT.has(c.kind));
    if (!top || top.containsEvent(e)) return;
    // Nor is a press on a toast that lies over a modal: it may be in another one, a <dialog> the author opened over this.
    if (top.kind === 'modal' && e.composedPath().some(n => (n as Element).localName === 'void-toast-container')) return;
    // The press landed on the backdrop: the rest of it must not reach the page, which nothing covers any more.
    if (top.requestClose('outside') && top.kind === 'modal') this._holdPress(e);
  };

  /**
   * Keeps what is left of the press `down` from the page: its `mousedown`, which moves focus (away from the opener
   * that just got it back), its `click`, and the `contextmenu` of a long touch. A mouse sends `mousedown` at once, a
   * touch sends all of it only when the finger lifts, however long that takes: no timer can tell.
   *
   * Cancelling the `touchend` makes the browser send none of it, also not to a frame, which no listener here would
   * hear. It goes to the element the touch began on, even one that is no longer in the document.
   *
   * It is over when the press is: with the `click`, with the last finger, or, as Firefox sends no `click` for a mouse
   * that went down on the dialog and up on the page, right after the `pointerup` of a mouse. Where none of these
   * comes, it is over when the browser takes the touch for a scroll, and when the next press (not a second finger
   * beside this one) or a key begins.
   */
  private _holdPress(down: PointerEvent): void {
    const doc = this._doc;
    const start = down.composedPath?.()[0] ?? down.target;
    const types = ['mousedown', 'click', 'contextmenu', 'pointerup', 'pointercancel', 'pointerdown', 'keydown'] as const;
    const done = (): void => {
      for (const type of types) doc.removeEventListener(type, next, true);
      start?.removeEventListener('touchend', lift);
    };
    const lift = (e: Event): void => {
      if (e.cancelable) e.preventDefault();
      if (!(e as TouchEvent).touches?.length) done();
    };
    const next = (e: Event): void => {
      const { type } = e;
      const other = (e as PointerEvent).pointerId !== down.pointerId;
      switch (type) {
        case 'click':
          // Not one that no pointer made: a script's is not trusted, and one of a key or a screen reader has `detail` 0.
          if (!e.isTrusted || !(e as MouseEvent).detail) return;
          done();
          break;
        case 'mousedown':
        case 'contextmenu':
          break;
        case 'pointerup':
          // A mouse sends its `click` in the same task.
          if (!other && down.pointerType === 'mouse') doc.defaultView?.setTimeout(done);
          return;
        default:
          if (!other || type === 'keydown' || (type === 'pointerdown' && (e as PointerEvent).isPrimary)) done();
          return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    for (const type of types) doc.addEventListener(type, next, true);
    start?.addEventListener('touchend', lift, { passive: false });
  }

  /** Focus moving out of non-modal overlays closes them (down to the one that holds focus). */
  private _onFocusin = (e: FocusEvent): void => {
    if (this.reshowing) return;
    const hostTarget = e.target as Node | null;
    const path = e.composedPath?.() ?? [];
    const target = (path[0] ?? hostTarget) as Node | null;
    if (!target || target === this._doc || target === this._doc.body || target === this._doc.documentElement) return;
    if (hostTarget === this._doc || hostTarget === this._doc.body || hostTarget === this._doc.documentElement) return;
    for (let i = this.stack.length - 1; i >= 0; i--) {
      const c = this.stack[i];
      // Tooltips and hover cards follow focus on their own (and may already
      // have opened for this very focus change).
      if (TRANSIENT.has(c.kind)) continue;
      // Inside it (including shadow DOM or native picker subtrees), or on an element around it
      // (a click on non-focusable content focuses the nearest focusable ancestor, such as an
      // enclosing dialog whose `<dialog>` lives in its shadow root and retargets `e.target` to the host).
      if (
        c.host.contains(target) ||
        target.contains(c.host) ||
        (hostTarget && (c.host.contains(hostTarget) || hostTarget.contains(c.host))) ||
        c.inSurface(target) ||
        path.includes(c.host)
      ) return;
      if (c.kind === 'modal') return;
      c.requestClose('blur');
    }
  };
}

/** The controller of the nearest overlay host around `node`, if any. */
const CONTROLLER_KEY = Symbol.for('@voidable/ui:overlay-controller');
type ControlledHost = HTMLElement & { [CONTROLLER_KEY]?: OverlayController };

function closestController(node: Element | null): OverlayController | undefined {
  // Not `parentNode`: a part lent to a lightbox answers that with the image it belongs to.
  for (let n = node; n; n = n.parentElement) {
    const c = (n as ControlledHost)[CONTROLLER_KEY];
    if (c) return c;
  }
  return undefined;
}

/**
 * Runs the update an element still has queued, so that the control it draws inside itself is there now and not a
 * microtask later. Any Lit element will do; one that is not defined yet has nothing to run. A modal about to open
 * keeps its turn: it opens after the one around it.
 */
function drawNow(el: Element): void {
  const lit = el as ControlledHost & { isUpdatePending?: boolean; performUpdate?: () => void; open?: boolean };
  if (!lit.isUpdatePending || typeof lit.performUpdate !== 'function') return;
  if (lit[CONTROLLER_KEY]?.kind === 'modal' && lit.open) return;
  try {
    lit.performUpdate();
  } catch (error) {
    // Reported as it would have been from the queued update; the overlay still opens.
    void Promise.reject(error);
  }
}

/** The first element inside `root` that Tab reaches, once everything before it has drawn itself. */
function firstControl(root: Element): HTMLElement | null {
  // A walker, not a list: it also visits what an element has just drawn.
  const walker = root.ownerDocument.createTreeWalker(root, 1 /* elements */);
  while (walker.nextNode()) {
    const el = walker.currentNode as Element;
    drawNow(el);
    if (el.matches(TABBABLE) && isTabbable(el)) return el;
  }
  return null;
}

/** The first `[autofocus]` inside `root` that takes focus, itself or through the control it draws. */
function autofocused(root: Element): HTMLElement | null {
  for (const el of root.querySelectorAll<HTMLElement>('[autofocus]')) {
    // From the outside in: an element that draws itself may move what is in it, which would drop the focus.
    const path: Element[] = [];
    for (let n: Element | null = el; n && n !== root; n = n.parentElement) path.unshift(n);
    path.forEach(drawNow);
    const target = canFocus(el) ? el : firstControl(el);
    if (target) return target;
  }
  return null;
}

function parseLength(value: string, el: Element): number {
  const v = value.trim();
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return 0;
  if (v.endsWith('rem')) return n * (parseFloat(getComputedStyle(el.ownerDocument.documentElement).fontSize) || 16);
  if (v.endsWith('em')) return n * (parseFloat(getComputedStyle(el).fontSize) || 16);
  return n;
}

/**
 * Places a fixed-position box of `size` next to `anchor` inside a viewport of
 * `vw` x `vh`, flipping to the opposite side and the opposite alignment when
 * the preferred one does not fit, and finally clamping it into the viewport.
 * With `keep` it never flips and is only clamped.
 * Exported for tests.
 */
export function placeOverlay(
  anchor: { left: number; top: number; right: number; bottom: number },
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  side: OverlaySide,
  align: OverlayAlign,
  gap: number,
  rtl = false,
  keep = false
): { x: number; y: number; side: OverlaySide; align: OverlayAlign } {
  const vertical = side === 'top' || side === 'bottom';
  const edge = gap;
  const along = (s: OverlaySide): number =>
    s === 'bottom' ? anchor.bottom + gap : s === 'top' ? anchor.top - gap - size.height : s === 'right' ? anchor.right + gap : anchor.left - gap - size.width;
  const fitsAlong = (s: OverlaySide, v: number): boolean =>
    s === 'bottom' || s === 'top' ? v >= edge && v + size.height <= viewport.height - edge : v >= edge && v + size.width <= viewport.width - edge;
  const opposite: Record<OverlaySide, OverlaySide> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
  let finalSide = side;
  let main = along(side);
  if (!keep && !fitsAlong(side, main)) {
    const flipped = along(opposite[side]);
    if (fitsAlong(opposite[side], flipped)) {
      finalSide = opposite[side];
      main = flipped;
    }
  }
  const physical = (a: OverlayAlign): OverlayAlign => (vertical && rtl ? (a === 'start' ? 'end' : a === 'end' ? 'start' : a) : a);
  const cross = (a: OverlayAlign): number => {
    const p = physical(a);
    if (vertical) {
      return p === 'start' ? anchor.left : p === 'end' ? anchor.right - size.width : (anchor.left + anchor.right) / 2 - size.width / 2;
    }
    return p === 'start' ? anchor.top : p === 'end' ? anchor.bottom - size.height : (anchor.top + anchor.bottom) / 2 - size.height / 2;
  };
  const limit = vertical ? viewport.width : viewport.height;
  const extent = vertical ? size.width : size.height;
  const fitsCross = (v: number): boolean => v >= edge && v + extent <= limit - edge;
  let finalAlign = align;
  let c = cross(align);
  if (!keep && !fitsCross(c) && align !== 'center') {
    const other: OverlayAlign = align === 'start' ? 'end' : 'start';
    if (fitsCross(cross(other))) {
      finalAlign = other;
      c = cross(other);
    }
  }
  const clamp = (v: number, size_: number, max: number): number => Math.max(edge, Math.min(v, max - size_ - edge));
  let x = vertical ? c : main;
  let y = vertical ? main : c;
  x = clamp(x, size.width, viewport.width);
  y = clamp(y, size.height, viewport.height);
  return { x: Math.round(x), y: Math.round(y), side: finalSide, align: finalAlign };
}

// ── Controller ──────────────────────────────────────────────────────────────

type Host = ReactiveControllerHost & HTMLElement;

/**
 * @internal Drives one overlay of a component. Create it in a field initializer
 * after the component's ProjectionController, so it runs after projection on
 * every update.
 */
export class OverlayController implements ReactiveController {
  readonly host: Host;
  readonly kind: OverlayKind;
  /** Animations around the anchor whose end is already waited for. */
  private readonly _awaited = new WeakSet<Animation>();
  private readonly _o: OverlayOptions;
  private readonly _modal: boolean;
  /** Open as far as the controller is concerned: in the stack, shown, listeners attached. */
  private _active = false;
  private _surface: HTMLElement | null = null;
  private _opener: HTMLElement | null = null;
  private _openerId = '';
  private _openReason: OverlayOpenReason = 'api';
  /** Set when a close was announced (void-close dispatched) before the state changed. */
  private _closeReason: OverlayCloseReason | null = null;
  private _formClosing = false;
  private _ariaTrigger: HTMLElement | null = null;
  private _anchorName = '';
  private _anchorEl: Element | null = null;
  private _mode: 'anchor' | 'fixed' | null = null;
  /** Where a hover surface was when it was last placed (physical), and the size it had. */
  private _placed: { side: OverlaySide; align: OverlayAlign; width: number; height: number } | null = null;
  /** The place a hover surface keeps until it closes, once it has grown out of it. */
  private _kept: { side: OverlaySide; align: OverlayAlign } | null = null;
  private _locked = false;
  private _checkFrame = 0;
  private _reshowing = false;
  /** Frame that ends the no-transition mark of a reshow (see `_markReshow`). */
  private _reshowFrame = 0;
  /** Element carrying the mark (the surface, or the host when the surface is in its shadow root). */
  private _reshowMarked: HTMLElement | null = null;
  /** Focus was inside the surface at some point while open. */
  private _hadFocus = false;
  /** The platform close watcher of an open non-modal overlay (Back on Android, Escape elsewhere). */
  private _closeWatcher: CloseWatcherLike | null = null;
  private readonly _attr: (el: Element, name: string, value: string | null) => void;
  private readonly _css: (el: HTMLElement, property: string, value: string | null) => void;

  constructor(host: ReactiveControllerHost & HTMLElement, options: OverlayOptions) {
    this.host = host;
    this.kind = options.kind;
    this._o = options;
    this._modal = options.kind === 'modal';
    this._attr = options.attr ?? plainAttr;
    this._css = options.style ?? plainStyle;
    (host as ControlledHost)[CONTROLLER_KEY] = this;
    host.addController(this);
  }

  /** Whether the overlay is open and shown. */
  get active(): boolean {
    return this._active;
  }

  get surfaceElement(): HTMLElement | null {
    return this._surface;
  }

  get anchorElement(): Element | null {
    return this._anchorEl;
  }

  /** The element whose key actions decide which key closes the overlay. */
  get keyHost(): HTMLElement {
    return this._o.keyHost?.() ?? this.host;
  }

  /** Whether the user's last input was a press (mouse, touch, pen) and not a key. Kept while an overlay is open. */
  get pressed(): boolean {
    return this._registry.pressed;
  }

  private get _registry(): OverlayRegistry {
    return OverlayRegistry.of(this.host.ownerDocument);
  }

  // ── Requests from the component ──

  /** Opens because of the user (`trigger`, `keyboard`, `hover`, `focus`) or code (`api`). */
  requestOpen(reason: OverlayOpenReason = 'api'): void {
    if (this._o.isOpen()) return;
    this._openReason = reason;
    this._o.setOpen(true);
  }

  /**
   * Closes for `reason`, dispatching a `void-close` that the listener may cancel
   * (when the user caused it). Returns false if it stays open. A request while
   * the overlay is already closing is accepted without a second event.
   */
  requestClose(reason: OverlayCloseReason): boolean {
    if (!this._o.isOpen()) return true;
    if ((reason === 'escape' || reason === 'outside' || reason === 'close-button') && this._o.closable && !this._o.closable()) {
      return false;
    }
    const event = new CustomEvent<OverlayCloseDetail>('void-close', {
      bubbles: false,
      cancelable: USER_REASONS.has(reason),
      detail: { reason },
    });
    if (!this._announce(event)) return false;
    this._closeReason = reason;
    this._o.setOpen(false);
    return true;
  }

  /** Dispatches `void-open` or `void-close` on the host, unless the component has none; false when a listener cancelled it. */
  private _announce(event: CustomEvent<OverlayOpenDetail | OverlayCloseDetail>): boolean {
    return this._o.events === false || this.host.dispatchEvent(event);
  }

  /** Toggles from the trigger. */
  toggle(reason: OverlayOpenReason = 'trigger'): void {
    if (this._o.isOpen()) this.requestClose('trigger');
    else this.requestOpen(reason);
  }

  /** Whether a pointer event happened inside the overlay (host, trigger or surface, not a modal's backdrop). */
  containsEvent(e: Event): boolean {
    const target = e.composedPath?.()[0] ?? e.target;
    if (!(target instanceof Node) || !this._withinHost(target)) return false;
    const surface = this._surface;
    if (this._modal && surface && target === surface && 'clientX' in e) {
      const r = surface.getBoundingClientRect();
      const { clientX: x, clientY: y } = e as MouseEvent;
      if (r.width && r.height && (x < r.left || x > r.right || y < r.top || y > r.bottom)) return false;
    }
    return true;
  }

  /** `node` is the host, inside it, or inside its shadow root (the internal `<dialog>` of a modal). */
  private _withinHost(node: Node): boolean {
    return this.host.contains(node) || !!this.host.shadowRoot?.contains(node);
  }

  /**
   * `node` is inside the surface. A surface in the host's shadow root (a modal's
   * internal `<dialog>`) shows the host's light-DOM children through its slot,
   * so everything in the host counts as inside it.
   */
  inSurface(node: Node | null | undefined): boolean {
    const surface = this._surface;
    if (!node || !surface) return false;
    if (surface.contains(node)) return true;
    return surface.getRootNode() === this.host.shadowRoot && this._withinHost(node);
  }

  /** Re-runs placement now (JavaScript positioner only). */
  reposition(): void {
    if (this._active && this._mode === 'fixed') this._placeFixed();
    this._notePlace();
  }

  /**
   * The surface of a hover card changed its size while open: its content arrived. When it no longer fits where it
   * is, it would flip to the other side of its trigger, away from the pointer that rests on it, and close. It keeps
   * its side instead, and is moved only as far as it takes to stay in the window.
   */
  resized(): void {
    const surface = this._surface;
    if (this.kind !== 'hover' || !this._active || !surface) return;
    const was = this._placed;
    if (!was || (was.width === surface.offsetWidth && was.height === surface.offsetHeight)) {
      if (!was) this._notePlace();
      return;
    }
    const now = this._place(surface);
    if (!this._kept && (this._mode === 'fixed' || now?.side !== was.side || now.align !== was.align || this._overflows(surface))) {
      this._kept = { side: was.side, align: was.align };
      this._mode = 'fixed';
      this._position();
    } else if (this._kept) this._placeFixed();
    this._notePlace();
  }

  private _notePlace(): void {
    const surface = this._surface;
    if (this.kind !== 'hover' || !this._active || !surface) return;
    const place = this._kept ?? this._place(surface);
    this._placed = place && { ...place, width: surface.offsetWidth, height: surface.offsetHeight };
  }

  /** The side of its anchor `surface` is on, and the edge it shares with it, as they are on the screen. */
  private _place(surface: HTMLElement): { side: OverlaySide; align: OverlayAlign } | null {
    const a = (this._anchorEl ?? this._o.anchor?.())?.getBoundingClientRect();
    const s = placedRect(surface);
    if (!a || !s.width || !s.height) return null;
    const requested = this._o.placement?.().side ?? 'bottom';
    const near = (x: number, y: number): boolean => Math.abs(x - y) < 1.5;
    if (requested === 'top' || requested === 'bottom') {
      return {
        side: s.top + s.bottom < a.top + a.bottom ? 'top' : 'bottom',
        align: near(s.left, a.left) ? 'start' : near(s.right, a.right) ? 'end' : 'center',
      };
    }
    return {
      side: s.left + s.right < a.left + a.right ? 'left' : 'right',
      align: near(s.top, a.top) ? 'start' : near(s.bottom, a.bottom) ? 'end' : 'center',
    };
  }

  // ── Lifecycle ──

  hostConnected(): void {
    // A modal connected open for the first time: the elements inside come after their host, so none of them is ready
    // to take the focus. It opens at the end of the host's first update, in the same task.
    this._sync(!this._modal || (this.host as { hasUpdated?: boolean }).hasUpdated !== false);
  }

  hostDisconnected(): void {
    // A move (reorder, morph) reconnects in the same task; only a real removal closes.
    queueMicrotask(() => {
      if (!this.host.isConnected && this._active) this._deactivate(true);
    });
  }

  hostUpdated(): void {
    this._sync();
  }

  /**
   * The host, or an element around it, was moved with `Element.moveBefore`. An open surface that lost the top layer
   * (Firefox, in a shadow root) is shown again. One that kept it is styled anew by Chromium, which would run the
   * entry transition once more: it gets the mark of a reshow.
   */
  hostMoved(): void {
    const surface = this._surface;
    if (!this._active || !surface) return;
    if (!isShown(surface, this._modal)) {
      this._sync();
      return;
    }
    this._markReshow(surface);
    this._settleReshow(surface);
  }

  private _sync(mayOpen = true): void {
    const host = this.host;
    if (!host.isConnected) return;
    const surface = this._o.surface() ?? null;
    if (surface && surface !== this._surface) this._adopt(surface);
    const want = this._o.isOpen();
    if (want && surface) {
      if (!this._active) {
        if (!mayOpen) return;
        this._activate(surface);
      } else if (!isShown(surface, this._modal)) {
        this._reshow(surface);
      }
      this._position();
    } else if (!want && this._active) {
      this._deactivate(true);
    } else if (!want && surface && isShown(surface, this._modal)) {
      this._hide(surface);
    }
    this._syncTriggerAria();
  }

  /** First sight of a (new) surface element: listeners for native closes and the closed state. */
  private _adopt(surface: HTMLElement): void {
    const previous = this._surface;
    if (previous) {
      previous.removeEventListener('cancel', this._onCancel);
      previous.removeEventListener('close', this._onNativeClose);
      previous.removeEventListener('submit', this._onSubmit);
      previous.removeEventListener('toggle', this._onToggle);
      previous.removeEventListener('focusin', this._onSurfaceFocus);
      previous.removeEventListener('transitionrun', this._onEntryRun);
    }
    this._surface = surface;
    // Through the attribute hook, so a component with explicit parts owns the id
    // (it is carried into the server's markup across a morph).
    if (!surface.id) this._attr(surface, 'id', nextId(`${this.host.localName}-overlay`));
    surface.addEventListener('focusin', this._onSurfaceFocus);
    if (this._modal) {
      surface.addEventListener('cancel', this._onCancel);
      surface.addEventListener('close', this._onNativeClose);
      surface.addEventListener('submit', this._onSubmit);
    } else {
      if (!supportsPopover(surface)) {
        this._attr(surface, 'popover', null);
        if (!this._active) surface.hidden = true;
      }
      surface.addEventListener('toggle', this._onToggle);
    }
  }

  private _activate(surface: HTMLElement): void {
    const doc = this.host.ownerDocument;
    const active = doc.activeElement as HTMLElement | null;
    // Hover and tooltip overlays open without focus moving; focus returns to their trigger.
    this._opener = TRANSIENT.has(this.kind) ? (this._o.trigger?.() ?? null) : active && active !== doc.body ? active : null;
    this._openerId = this._opener?.id ?? '';
    this._active = true;
    this._hadFocus = false;
    // Before the surface is shown: `showModal()` takes the focus off the opener.
    this._registry.pressed = this._openReason !== 'keyboard' && openedByPress(doc);
    this._registry.push(this);
    if (this._modal) {
      this._closeNonAncestors();
      this._registry.lock();
      this._locked = true;
    }
    // Inert until it is shown: `showModal()` would focus a control of its own choice first, and then focus would
    // move on to the right one.
    if (this._modal) surface.inert = true;
    this._show(surface);
    if (this._modal) {
      surface.inert = false;
      ensureBox(surface);
    }
    this._watchClose();
    this._position();
    this._syncTriggerAria();
    const reason = this._openReason;
    this._openReason = 'api';
    this._focusInitial(surface, reason);
    this._announce(
      new CustomEvent<OverlayOpenDetail>('void-open', { bubbles: false, detail: { reason } })
    );
  }

  /** A modal opening closes the non-modal overlays it is not inside, like `showModal()` does for popovers. */
  private _closeNonAncestors(): void {
    for (const c of [...this._registry.stack]) {
      if (c === this || c.kind === 'modal' || c.host.contains(this.host)) continue;
      c.requestClose('parent');
    }
  }

  private _show(surface: HTMLElement, reshow = false): void {
    if (this._modal) {
      const dialog = surface as HTMLDialogElement;
      // Open but no longer modal (it was taken out of the document and put back):
      // close silently and show it again as a modal.
      if (dialog.open && !isShown(dialog, true)) {
        this._reshowing = true;
        try {
          dialog.close();
        } finally {
          this._reshowing = false;
        }
      }
      if (!dialog.open && typeof dialog.showModal === 'function') {
        try {
          dialog.showModal();
        } catch {
          dialog.setAttribute('open', '');
        }
      }
      return;
    }
    if (supportsPopover(surface)) {
      try {
        if (!matchesSafe(surface, ':popover-open')) {
          surface.showPopover();
          if (!reshow) {
            surface.addEventListener('transitionrun', this._onEntryRun);
            this._watchFade(surface);
          }
          // Shown again after a morph took it out of the document: the item
          // that had focus inside can take it back now.
          projectionApi.current?.restoreParkedFocus(surface.ownerDocument);
        }
      } catch {
        // Disconnected or not a popover any more; the next update tries again.
      }
    } else {
      surface.hidden = false;
    }
  }

  /**
   * WebKit: when the entry transition of a surface with position-try fallbacks
   * ends, it starts again, which shows as a flicker, and later openings have
   * none. Once the entry runs, the surface is marked with `data-void-entered`
   * until it closes, and while it is open the theme gives it transitions of no
   * duration: the one that runs keeps its own, and no other can start.
   */
  private readonly _onEntryRun = (e: Event): void => {
    const surface = this._surface;
    if (!surface || e.target !== surface) return;
    surface.removeEventListener('transitionrun', this._onEntryRun);
    if (this._active) this._attr(surface, ENTERED_ATTR, '');
  };

  /**
   * Firefox: when anchor positioning picks a position-try fallback (a flipped
   * surface) while the entry fade runs, the surface keeps the fade's starting
   * opacity once it ends, invisible though placed correctly. Once the entry
   * transition is over, a surface that is open but still fully transparent
   * has its position resolved again, which restyles it to its real opacity.
   * Elsewhere the check finds opacity 1 and does nothing.
   */
  private _watchFade(surface: HTMLElement): void {
    const done = (e: Event): void => {
      if (e.target !== surface) return;
      surface.removeEventListener('transitionend', done);
      surface.removeEventListener('transitioncancel', done);
      if (!this._active || !matchesSafe(surface, ':popover-open')) return;
      const view = surface.ownerDocument.defaultView;
      if (!view || view.getComputedStyle(surface).opacity !== '0') return;
      const mode = surface.getAttribute('data-void-position');
      if (mode !== 'anchor') return;
      surface.removeAttribute('data-void-position');
      void surface.getBoundingClientRect();
      surface.setAttribute('data-void-position', mode);
    };
    surface.addEventListener('transitionend', done);
    surface.addEventListener('transitioncancel', done);
  }

  private _hide(surface: HTMLElement): void {
    if (this._modal) {
      const dialog = surface as HTMLDialogElement;
      if (dialog.open) dialog.close();
      return;
    }
    if (supportsPopover(surface)) {
      try {
        if (matchesSafe(surface, ':popover-open')) surface.hidePopover();
      } catch {
        // Already hidden.
      }
    } else {
      surface.hidden = true;
    }
  }

  /** The surface lost its shown state while open (taken out of the document by a morph, moved, or rebuilt). */
  private _reshow(surface: HTMLElement): void {
    const doc = this.host.ownerDocument;
    const focused = doc.activeElement as HTMLElement | null;
    const registry = this._registry;
    // Shown again, the surface goes to the top of the top layer: what was above it has to follow.
    const above = registry.stack
      .slice(registry.stack.indexOf(this) + 1)
      .filter(c => c._surface && isShown(c._surface, c._modal));
    const keep = focused && [this, ...above].some(c => c.inSurface(focused)) ? focused : null;
    const api = projectionApi.current;
    const parked = this._modal && !keep && !!api?.isFocusParked(this.host);
    const refocus = (): void => {
      if (keep && doc.activeElement !== keep && keep.isConnected) registry.focus(keep, { preventScroll: true });
    };
    // So that a field does not take the blur for the user leaving it (and commit, or close its list).
    if (keep) api?.parkFocus(keep);
    const nested = registry.reshowing;
    registry.reshowing = true;
    try {
      this._markReshow(surface);
      this._show(surface, true);
      this._settleReshow(surface);
      refocus();
      for (const c of above) {
        c._raise();
        refocus();
      }
    } finally {
      registry.reshowing = nested;
    }
    if (keep) api?.restoreParkedFocus(doc);
    // showModal() focused the first control; a morph holds the focus of the one the user was in.
    const first = parked ? (doc.activeElement as HTMLElement | null) : null;
    if (first && first !== doc.body) {
      first.blur();
      if (!api!.restoreParkedFocus(doc)) this._registry.focus(first, { preventScroll: true });
    }
  }

  /** Puts the shown surface back on top of the top layer, which only hiding and showing it does. */
  private _raise(): void {
    const surface = this._surface;
    if (!surface) return;
    this._markReshow(surface);
    this._reshowing = true;
    try {
      this._hide(surface);
    } finally {
      this._reshowing = false;
    }
    this._show(surface, true);
    this._settleReshow(surface);
  }

  /**
   * Marks a surface that is being shown again while open with `data-void-reshow`, so that the theme
   * gives it (and its ::backdrop) no transition: `showModal()` and `showPopover()` start the entry
   * transition from its `@starting-style`, and an overlay that was open all along would flash and fade
   * in again. The mark is on the surface, or on the host when the surface is in its shadow root
   * (dialog, drawer: the theme reaches it through `::part(surface)`). It stays for one rendered frame.
   */
  private _markReshow(surface: HTMLElement): void {
    this._unmarkReshow();
    const target = surface.getRootNode() === this.host.shadowRoot ? (this.host as HTMLElement) : surface;
    this._reshowMarked = target;
    if (target === surface) this._attr(surface, RESHOW_ATTR, '');
    else target.setAttribute(RESHOW_ATTR, '');
  }

  /** Resolves the shown style with the mark on, then takes the mark off after a rendered frame. */
  private _settleReshow(surface: HTMLElement): void {
    const view = this.host.ownerDocument.defaultView;
    if (!view || !this._reshowMarked) return;
    // Style the surface now: the open state is then its before-change style, so nothing transitions
    // when the mark goes.
    void view.getComputedStyle(surface).opacity;
    if (this._modal) void view.getComputedStyle(surface, '::backdrop').opacity;
    this._reshowFrame = view.requestAnimationFrame(() => {
      this._reshowFrame = view.requestAnimationFrame(() => {
        this._reshowFrame = 0;
        this._unmarkReshow();
      });
    });
  }

  private _unmarkReshow(): void {
    if (this._reshowFrame) this.host.ownerDocument.defaultView?.cancelAnimationFrame(this._reshowFrame);
    this._reshowFrame = 0;
    const target = this._reshowMarked;
    if (!target) return;
    this._reshowMarked = null;
    if (target === this.host) target.removeAttribute(RESHOW_ATTR);
    else this._attr(target, RESHOW_ATTR, null);
  }

  private _deactivate(restoreFocus: boolean): void {
    const surface = this._surface;
    const doc = this.host.ownerDocument;
    // A close right after a reshow keeps its exit transition.
    this._unmarkReshow();
    const focused = doc.activeElement as HTMLElement | null;
    // Overlays opened inside this one go first (a select inside a popover inside a dialog).
    for (const nested of this._registry.nestedIn(this).reverse()) nested._closeForParent();
    this._active = false;
    this._unwatchClose();
    if (this._checkFrame) doc.defaultView?.cancelAnimationFrame(this._checkFrame);
    this._checkFrame = 0;
    // Asked now: toasts that are in the modal, and maybe hold the focus, leave it before it is hidden.
    const inside = !!focused && !!surface && this.inSurface(focused);
    if (surface) {
      if (this._modal) modalCloses(doc, surface);
      this._hide(surface);
      surface.removeEventListener('transitionrun', this._onEntryRun);
      this._attr(surface, ENTERED_ATTR, null);
    }
    this._registry.remove(this);
    if (this._locked) {
      this._locked = false;
      this._registry.unlock();
    }
    this._syncTriggerAria();
    const reason = this._closeReason ?? (this._formClosing ? 'form' : 'api');
    const announced = this._closeReason !== null;
    this._closeReason = null;
    this._formClosing = false;
    if (restoreFocus && this._shouldRestoreFocus(reason, focused, inside)) this._restoreFocus();
    this._opener = null;
    this._mode = null;
    this._placed = null;
    this._kept = null;
    if (!announced && this.host.isConnected) {
      this._announce(
        new CustomEvent<OverlayCloseDetail>('void-close', { bubbles: false, detail: { reason } })
      );
    }
  }

  /**
   * Focus goes back only when it would otherwise be lost or stranded: it is
   * inside the closing surface, on nothing, or on a removed element. Never when
   * the user moved it on (closing because focus left, the pointer left, or a
   * press outside a non-modal overlay landed somewhere else).
   */
  private _shouldRestoreFocus(reason: OverlayCloseReason, focused: HTMLElement | null, inside: boolean): boolean {
    if (reason === 'blur' || reason === 'hover') return false;
    if (reason === 'outside' && !this._modal) return false;
    const doc = this.host.ownerDocument;
    if (inside) return true;
    // Lost (on nothing, or on a removed element) after having been inside.
    return this._hadFocus && (!focused || focused === doc.body || !focused.isConnected);
  }

  /** Closed because the overlay it was opened inside closed. */
  private _closeForParent(): void {
    if (!this._o.isOpen()) return;
    this._closeReason = 'parent';
    this._announce(
      new CustomEvent<OverlayCloseDetail>('void-close', { bubbles: false, detail: { reason: 'parent' } })
    );
    this._o.setOpen(false);
    // Hide now rather than in the next update, so focus restore of the parent sees a closed child.
    if (this._active) this._deactivate(false);
  }

  // ── Focus ──

  private _focusInitial(surface: HTMLElement, reason: OverlayOpenReason): void {
    const doc = this.host.ownerDocument;
    const before = doc.activeElement;
    const custom = this._o.initialFocus?.(reason);
    if (custom === false) return;
    let target: HTMLElement | null = custom ?? null;
    if (!target) {
      if (this._modal) {
        target = this._defaultModalFocus(surface);
      } else if (this.kind === 'dialog' && reason !== 'api' && reason !== 'hover') {
        target = autofocused(surface) ?? firstControl(surface) ?? this._focusableSurface(surface);
      }
    }
    // An element of the application that drew itself just now may have put the focus where it wants it.
    if (doc.activeElement !== before && this.inSurface(doc.activeElement)) return;
    if (target && target.isConnected) this._registry.focus(target, { preventScroll: !this._modal });
  }

  private _defaultModalFocus(surface: HTMLElement): HTMLElement {
    // A shadow-root surface shows the host's children: search those first.
    const shadow = surface.getRootNode() === this.host.shadowRoot;
    const roots: Element[] = shadow ? [this.host, surface] : [surface];
    for (const root of roots) {
      const auto = autofocused(root);
      if (auto) return auto;
    }
    const body = shadow ? this.host : surface.querySelector('[data-void-projection]');
    return (body && firstControl(body)) ?? firstControl(surface) ?? this._focusableSurface(surface);
  }

  private _focusableSurface(surface: HTMLElement): HTMLElement {
    if (!surface.hasAttribute('tabindex')) this._attr(surface, 'tabindex', '-1');
    return surface;
  }

  private _restoreFocus(): void {
    const doc = this.host.ownerDocument;
    const target = this._focusReturnTarget();
    if (target) {
      this._registry.focus(target, { preventScroll: true });
    } else if (doc.activeElement && doc.activeElement !== doc.body) {
      (doc.activeElement as HTMLElement).blur?.();
    }
  }

  /**
   * Where focus goes back to: the opener; else an element with the opener's id
   * (a morph replaced it); else, for an opener hidden inside a closed overlay,
   * that overlay's trigger; else this overlay's own trigger; else the topmost
   * overlay still open; else nowhere (the document).
   */
  private _focusReturnTarget(): HTMLElement | null {
    const doc = this.host.ownerDocument;
    const opener = this._opener;
    if (opener && canFocus(opener)) return opener;
    if (this._openerId) {
      const same = doc.getElementById(this._openerId);
      if (same && canFocus(same)) return same;
    }
    if (opener?.isConnected) {
      for (let c = closestController(opener); c; c = closestController(c.host.parentElement)) {
        if (c === this) continue;
        const t = c._o.trigger?.();
        if (t && canFocus(t)) return t;
        if (c._active && c._surface) return tabbables(c._surface)[0] ?? c._focusableSurface(c._surface);
      }
    }
    const own = this._o.trigger?.();
    if (own && canFocus(own)) return own;
    const below = this._registry.top(c => c !== this && !TRANSIENT.has(c.kind));
    if (below?._surface) return tabbables(below._surface)[0] ?? below._focusableSurface(below._surface);
    return null;
  }

  // ── Native events ──

  private _onCancel = (e: Event): void => {
    // Escape is routed through the stack (see OverlayRegistry); never let the
    // dialog close itself, which could bypass hide-close or void-close.
    e.preventDefault();
    // A tooltip still showing inside the dialog does not stand in the way.
    if (this._registry.top(notTransient) === this) this.requestClose('escape');
  };

  /**
   * A `popover="manual"` surface gets no close request from the platform, so the Back gesture of a phone (or an
   * installed web app) would leave the page instead of closing the open menu. A `CloseWatcher`, where the browser has
   * one, routes it through `requestClose('escape')`: the topmost overlay only, `hide-close` and a cancelled
   * `void-close` keep it open. Modals have the native `<dialog>`'s own (handled in `_onCancel`), and tooltips and hover
   * cards take none.
   */
  private _watchClose(): void {
    if (this._modal || TRANSIENT.has(this.kind) || this._closeWatcher) return;
    const view = this.host.ownerDocument.defaultView as (Window & { CloseWatcher?: CloseWatcherConstructor }) | null;
    const Watcher = view?.CloseWatcher;
    if (typeof Watcher !== 'function') return;
    let watcher: CloseWatcherLike;
    try {
      watcher = new Watcher();
    } catch {
      return;
    }
    // Set when `cancel` already made the close request, so the `close` that follows does not make it again.
    let handled = false;
    const isTop = (): boolean => this._registry.top(notTransient) === this;
    watcher.addEventListener('cancel', e => {
      if (!isTop()) {
        e.preventDefault();
        handled = false;
        return;
      }
      if (!this.requestClose('escape')) {
        e.preventDefault();
        // Kept alive (the event could be cancelled): a later request is a new one. Not cancellable (no user
        // activation): the `close` that follows must not make the refused request a second time.
        handled = !e.defaultPrevented;
        return;
      }
      handled = true;
    });
    watcher.addEventListener('close', () => {
      if (this._closeWatcher === watcher) this._closeWatcher = null;
      if (!handled && this._active && this._o.isOpen() && isTop()) this.requestClose('escape');
      handled = false;
      // Still open (the close was refused, or the browser would not let `cancel` keep the watcher): watch again.
      if (this._active && this._o.isOpen()) this._watchClose();
    });
    this._closeWatcher = watcher;
  }

  private _unwatchClose(): void {
    const watcher = this._closeWatcher;
    this._closeWatcher = null;
    // Fires neither `cancel` nor `close`.
    watcher?.destroy();
  }

  private _onSurfaceFocus = (): void => {
    if (this._active) this._hadFocus = true;
  };

  private _onSubmit = (e: Event): void => {
    const form = e.target as HTMLFormElement | null;
    const submitter = (e as SubmitEvent).submitter as HTMLButtonElement | null;
    const method = submitter?.getAttribute('formmethod') ?? form?.getAttribute('method');
    if (method?.toLowerCase() !== 'dialog') return;
    this._formClosing = true;
    // A form slotted into a shadow-root <dialog> (void-dialog's parts) has no
    // <dialog> ancestor in its own tree, so the browser does not close one for
    // it: do what it would, once the submit event has run its course.
    const surface = this._surface as HTMLDialogElement | null;
    if (!surface || !form || form.closest('dialog')) return;
    queueMicrotask(() => {
      if (e.defaultPrevented || !surface.open) {
        this._formClosing = false;
        return;
      }
      surface.close(submitter?.value ?? '');
    });
  };

  /** The native dialog closed without us (`method="dialog"` form, `dialog.close()` by other code). */
  private _onNativeClose = (): void => {
    const surface = this._surface as HTMLDialogElement | null;
    if (this._reshowing || !this._active || !surface || surface.open) return;
    this._o.setOpen(false);
  };

  /** Someone else hid the popover (`hidePopover()` by other code). */
  private _onToggle = (e: Event): void => {
    const surface = this._surface;
    if ((e as ToggleEvent).newState !== 'closed' || !this._active || !surface || !surface.isConnected) return;
    if (isShown(surface, false)) return;
    this._o.setOpen(false);
  };

  // ── Trigger ARIA ──

  private _syncTriggerAria(): void {
    if (!this._o.haspopup) return;
    const trigger = this._o.trigger?.() ?? null;
    const previous = this._ariaTrigger;
    if (previous && previous !== trigger) {
      for (const name of ['aria-haspopup', 'aria-expanded', 'aria-controls']) this._attr(previous, name, null);
    }
    this._ariaTrigger = trigger;
    if (!trigger) return;
    const set = (name: string, value: string) => this._attr(trigger, name, value);
    set('aria-haspopup', this._o.haspopup);
    set('aria-expanded', String(this._active));
    if (this._surface?.id) set('aria-controls', this._surface.id);
  }

  // ── Placement ──

  private _position(): void {
    const surface = this._surface;
    const rect = this._o.anchorRect?.() ?? null;
    const anchor = this._o.anchor?.() ?? null;
    if (!surface || (!anchor && !rect) || !this._active) return;
    const { side, align } = this._o.placement?.() ?? { side: 'bottom', align: 'start' };
    this._attr(surface, 'data-void-side', side);
    this._attr(surface, 'data-void-align', align);
    if (!this._o.anchorRect && anchor) {
      this._linkAnchor(anchor, surface);
      // Select-like panels are at least as wide as their field.
      const width = `${Math.round(anchor.getBoundingClientRect().width)}px`;
      this._css(surface, '--void-overlay-anchor-width', width);
      this._measureAfterMotion(anchor);
    }
    const doc = this.host.ownerDocument;
    if (this._o.anchorRect) {
      this._mode = 'fixed';
    } else if (this._mode === null) {
      this._mode = supportsAnchoring(doc) && supportsPopover(surface) ? 'anchor' : 'fixed';
    }
    if (this._mode === 'anchor' && anchor) {
      this._attr(surface, 'data-void-position', 'anchor');
      // CSS places it, but a hover card has to know when its content grows.
      if (this.kind === 'hover') this._registry.position(this);
      else this._registry.unposition(this);
      // Flip fallbacks cover most edges; if the result still leaves the viewport
      // (too wide for either alignment), hand over to the JavaScript positioner.
      if (!this._checkFrame && doc.defaultView) {
        this._checkFrame = doc.defaultView.requestAnimationFrame(() => {
          this._checkFrame = 0;
          if (this._active && this._mode === 'anchor' && this._overflows(surface)) {
            this._mode = 'fixed';
            this._position();
          } else if (this._active && this._mode === 'anchor') this._checkPinned(surface, anchor, side);
        });
      }
    } else {
      this._attr(surface, 'data-void-position', 'fixed');
      this._placeFixed();
      this._registry.position(this);
    }
  }

  /**
   * An anchor in a dialog that is still scaling in measures too narrow, and no ResizeObserver tells when it is done:
   * a transform changes no layout. So it is measured again as each animation around it ends.
   */
  private _measureAfterMotion(anchor: Element): void {
    for (let el: Element | null = anchor; el; el = el.parentElement) {
      for (const animation of el.getAnimations?.() ?? []) {
        if (this._awaited.has(animation)) continue;
        this._awaited.add(animation);
        const measure = () => { if (this._active) this._position(); };
        animation.finished.then(measure, measure);
      }
    }
  }

  /**
   * Anchored placement leaves a surface beside its anchor on the cross axis (it spans the anchor's extent or runs
   * on from it). A surface that shares none of it has been pinned elsewhere by the page, usually an inset
   * (`right: 0`, `left`, `top`, `bottom`) on the content, which beats anchor positioning and sends the panel to a
   * screen edge. Reported to `@voidable/ui/dev`; nothing is changed.
   */
  private _checkPinned(surface: HTMLElement, anchor: Element, side: OverlaySide): void {
    const dev = (globalThis as Record<symbol, unknown>)[Symbol.for('voidable.dev')] as
      | { report?: (w: { kind: string; tag: string; subject: string; message: string; element?: Element }) => void }
      | undefined;
    if (!dev?.report) return;
    const s = placedRect(surface);
    const a = anchor.getBoundingClientRect();
    if (!s.width || !s.height || !a.width || !a.height) return;
    const horizontal = side === 'top' || side === 'bottom';
    const apart = horizontal ? s.left > a.right + 1 || s.right < a.left - 1 : s.top > a.bottom + 1 || s.bottom < a.top - 1;
    if (!apart) return;
    const tag = surface.localName;
    dev.report({
      kind: 'misplaced-overlay',
      tag,
      subject: horizontal ? 'left/right' : 'top/bottom',
      message:
        `<${tag}> opened away from its trigger: its ${horizontal ? 'horizontal' : 'vertical'} position does not meet the trigger's. ` +
        `A CSS rule on <${tag}> that sets left, right, top, bottom or inset pins it to the viewport and overrides anchor positioning. ` +
        `Remove that rule and use the align attribute (start, center, end) to choose which edge lines up with the trigger.`,
      element: surface,
    });
  }

  private _overflows(surface: HTMLElement): boolean {
    const r = placedRect(surface);
    const root = surface.ownerDocument.documentElement;
    const w = root.clientWidth;
    const h = root.clientHeight;
    return r.left < -0.5 || r.top < -0.5 || r.right > w + 0.5 || r.bottom > h + 0.5;
  }

  private _linkAnchor(anchor: Element, surface: HTMLElement): void {
    if (!this._anchorName) this._anchorName = `--${nextId('void-anchor')}`;
    const name = this._anchorName;
    if (this._anchorEl && this._anchorEl !== anchor) this._clearAnchor(this._anchorEl);
    this._anchorEl = anchor;
    if (anchor === this.host && this._o.hostStyle) this._o.hostStyle('anchor-name', name);
    else if ((anchor as HTMLElement).style) this._css(anchor as HTMLElement, 'anchor-name', name);
    this._css(surface, 'position-anchor', name);
  }

  private _clearAnchor(el: Element): void {
    if (el === this.host && this._o.hostStyle) this._o.hostStyle('anchor-name', null);
    else if ((el as HTMLElement).style) this._css(el as HTMLElement, 'anchor-name', null);
  }

  private _placeFixed(): void {
    const surface = this._surface;
    const anchor = this._anchorEl ?? this._o.anchor?.() ?? this.host;
    const rect = this._o.anchorRect?.() ?? (this._anchorEl ?? this._o.anchor?.())?.getBoundingClientRect() ?? null;
    if (!surface || !rect) return;
    const { side, align } = this._o.placement?.() ?? { side: 'bottom', align: 'start' };
    const root = surface.ownerDocument.documentElement;
    const style = getComputedStyle(surface);
    const gap = parseLength(style.getPropertyValue('--void-overlay-gap'), surface);
    const rtl = getComputedStyle(anchor).direction === 'rtl';
    // `left` and `right` are sides in the reading direction, as the CSS placement has them.
    const mirrored: OverlaySide = rtl && side === 'left' ? 'right' : rtl && side === 'right' ? 'left' : side;
    const placed = placeOverlay(
      rect,
      { width: surface.offsetWidth, height: surface.offsetHeight },
      { width: root.clientWidth, height: root.clientHeight },
      this._kept?.side ?? mirrored,
      this._kept?.align ?? align,
      gap,
      rtl && !this._kept,
      !!this._kept
    );
    this._css(surface, '--void-overlay-x', `${placed.x}px`);
    this._css(surface, '--void-overlay-y', `${placed.y}px`);
    this._attr(surface, 'data-void-placed', placed.side);
  }
}

/** Where `surface` is placed: its box without the `translate` it may be sliding in with (px lengths). */
function placedRect(surface: HTMLElement): DOMRect {
  const r = surface.getBoundingClientRect();
  const [x = 0, y = 0] = (getComputedStyle(surface).translate || '')
    .split(' ')
    .map(v => (v.endsWith('px') ? parseFloat(v) : 0));
  return new DOMRect(r.x - x, r.y - y, r.width, r.height);
}

/** @internal Test hook: forces the JavaScript positioner in `doc` (as if anchor positioning were missing). */
export function forceOverlayFallback(doc: Document, force: boolean): void {
  (doc as unknown as Record<symbol, unknown>)[FORCE_KEY] = force || undefined;
}

/** @internal Test hook: the open overlays of `doc`, bottom to top, and the scroll-lock count. */
export function overlayState(doc: Document): { stack: HTMLElement[]; locks: number } {
  const r = (doc as RegistryDocument)[REGISTRY_KEY];
  return { stack: r ? r.stack.map(c => c.host) : [], locks: r ? r.locked : 0 };
}

function registryOf(doc: Document | undefined): OverlayRegistry | null {
  const d = doc ?? (typeof document === 'undefined' ? undefined : document);
  return d ? OverlayRegistry.of(d) : null;
}

/**
 * How many overlays are open in `doc` (default: the current document), counting dialogs, drawers, lightboxes,
 * popovers, menus and pickers but not tooltips or hover cards. For a host's Back button: when it is above zero,
 * Back should close an overlay ({@link dismissTopOverlay}) rather than navigate.
 */
export function openOverlayCount(doc?: Document): number {
  return registryOf(doc)?.count ?? 0;
}

/**
 * Asks the topmost open overlay of `doc` (tooltips and hover cards aside) to close, as Escape does: its `void-close`
 * (`reason: 'escape'`) may be cancelled and `hide-close` keeps it open. Returns `false` when nothing was open, and
 * `true` when an overlay took the request, whether or not it closed (a Back press it consumed must not also navigate).
 */
export function dismissTopOverlay(doc?: Document): boolean {
  const top = registryOf(doc)?.top(notTransient);
  if (!top) return false;
  top.requestClose('escape');
  return true;
}

/**
 * Calls `listener` with {@link openOverlayCount} whenever it changes in `doc` (default: the current document).
 * Returns the function that unsubscribes. The state lives on the document, so every copy of the library loaded in
 * the page (Module Federation) reports the same stack.
 */
export function onOverlayStackChange(listener: (count: number) => void, doc?: Document): () => void {
  return registryOf(doc)?.subscribe(listener) ?? (() => {});
}
