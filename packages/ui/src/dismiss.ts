import type { ReactiveController, ReactiveControllerHost } from 'lit';

/**
 * Dismissing a notice (alert, banner, toast), shared so the three behave alike.
 *
 * The close part wraps the author's own control. Pressing it fires `void-close`
 * (cancelable, not bubbling; each notice dispatches it from its own source) and
 * the notice removes itself. With `close-on-right-click` a right-click does the
 * same ({@link RightClickDismiss}), and touch gestures can too (`TouchDismiss`, in
 * `touch-dismiss.ts`). When focus was inside the notice, it would
 * fall to the document body with the node, so it moves first to the next
 * focusable element after the notice in document order (where the reader's
 * attention continues), or the last one before it when nothing follows. A toast
 * is not part of the text around it, so its container chooses first: the next
 * toast, then the control the user came from.
 */

/** Matches the native controls, and anything else that takes focus. */
export const FOCUSABLE = [
  'a[href]',
  'area[href]',
  'button',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'summary',
  'iframe',
  'audio[controls]',
  'video[controls]',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]',
].join(',');

/** Whether `el` is a tab stop now. */
export function isFocusable(el: HTMLElement): boolean {
  return el.tabIndex >= 0 && canTakeFocus(el);
}

/** Whether an element that had focus could take it again: on the page, enabled and visible (it may have `tabindex="-1"`). */
export function canTakeFocus(el: HTMLElement): boolean {
  if (!el.isConnected || el.hasAttribute('disabled') || el.closest('[inert], fieldset[disabled]')) return false;
  if (el.hidden || el.closest('[hidden]:not([hidden="until-found"])')) return false;
  const check = (el as HTMLElement & { checkVisibility?: (o?: object) => boolean }).checkVisibility;
  if (typeof check === 'function' && !check.call(el, { visibilityProperty: true })) return false;
  return true;
}

/** The element focus should go to when `host`, which holds it, is removed; `null` for none. */
export function focusSuccessor(host: HTMLElement): HTMLElement | null {
  // A notice inside a modal or a popover must not hand focus to the inert page behind it. (The toast
  // container is a popover too, but only to sit in the top layer: focus goes back to the page.)
  const scope: ParentNode =
    host.parentElement?.closest('dialog, void-dialog, void-drawer, [popover]:not(void-toast-container), [role="dialog"]') ?? host.ownerDocument;
  const candidates = Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(el => !host.contains(el) && isFocusable(el));
  const after = candidates.find(el => host.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
  if (after) return after;
  const before = candidates.filter(el => host.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING);
  return before[before.length - 1] ?? null;
}

/** Removes `host` and, if it held focus, moves focus to what `successor` finds for it (see the file comment). */
export function removeWithFocus(host: HTMLElement, successor: (host: HTMLElement) => HTMLElement | null = focusSuccessor): void {
  const active = host.ownerDocument.activeElement;
  const held = !!active && active !== host.ownerDocument.body && host.contains(active);
  const next = held ? successor(host) : null;
  host.remove();
  if (next?.isConnected) next.focus();
}

/**
 * Whether a click landed on a working control inside a notice's close part (one
 * that is not disabled). The notice then fires `void-close` itself (so the event
 * is declared in its own source and manifest) and calls {@link removeWithFocus}.
 */
export function closeControlPressed(close: HTMLElement | null, e: Event): boolean {
  return e.target instanceof Node && !!close?.contains(e.target) && closeControlEnabled(close);
}

/** Whether a notice can be dismissed by the user: it has a close part, whose control is not disabled. */
export function closeControlEnabled(close: HTMLElement | null): boolean {
  if (!close) return false;
  const control = close.firstElementChild as (HTMLElement & { disabled?: boolean }) | null;
  return !(control?.disabled || control?.hasAttribute('disabled') || control?.getAttribute('aria-disabled') === 'true');
}

type RightClickHost = ReactiveControllerHost & HTMLElement & { closeOnRightClick: boolean };

/**
 * Closes a notice on a right-click (or a long press, where the browser sends
 * `contextmenu` for one) while its `closeOnRightClick` is set and it has a
 * working close part. The browser's menu still opens on text the user had
 * selected, on the notice's links, buttons and fields, and for an event another
 * handler cancelled. `close` fires the notice's own `void-close`.
 */
export class RightClickDismiss implements ReactiveController {
  private readonly _host: RightClickHost;
  private readonly _closePart: () => HTMLElement | null;
  private readonly _close: () => void;
  /** Whether text of the notice was selected when the press that may open a context menu began. */
  private _selectedAtPress: boolean | undefined;

  constructor(host: RightClickHost, closePart: () => HTMLElement | null, close: () => void) {
    this._host = host;
    this._closePart = closePart;
    this._close = close;
    host.addController(this);
  }

  hostConnected(): void {
    this._host.addEventListener('pointerdown', this._onPointerDown);
    this._host.addEventListener('contextmenu', this._onContextMenu);
  }

  hostDisconnected(): void {
    this._host.removeEventListener('pointerdown', this._onPointerDown);
    this._host.removeEventListener('contextmenu', this._onContextMenu);
  }

  /** Whether some text is selected and the selection starts or ends in the notice. */
  private _hasSelection(): boolean {
    const s = this._host.ownerDocument.getSelection();
    return !!s && !s.isCollapsed && (this._host.contains(s.anchorNode) || this._host.contains(s.focusNode));
  }

  // On macOS a right-click, and on Android a long press, selects the word under it before `contextmenu` fires. Only a
  // selection the user had already made keeps the browser's menu, so look when the press begins.
  private _onPointerDown = (e: PointerEvent): void => {
    const opensMenu = e.button === 2 || e.ctrlKey || e.pointerType !== 'mouse';
    this._selectedAtPress = this._host.closeOnRightClick && opensMenu ? this._hasSelection() : undefined;
  };

  private _onContextMenu = (e: Event): void => {
    const selected = this._selectedAtPress ?? this._hasSelection();
    this._selectedAtPress = undefined;
    if (!this._host.closeOnRightClick || e.defaultPrevented || selected) return;
    const close = this._closePart();
    if (!closeControlEnabled(close)) return;
    // A link, button or field of the notice keeps its own menu; the close part is there to close.
    for (const node of e.composedPath()) {
      if (node === this._host || node === close) break;
      if (node instanceof Element && node.matches(FOCUSABLE) && !close!.contains(node)) return;
    }
    e.preventDefault();
    this._close();
  };
}
