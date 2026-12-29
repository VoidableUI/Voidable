import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { closeControlEnabled } from './dismiss.js';
import { attachSwipeDismiss } from './swipe-dismiss.js';

/** Why a gesture closed a notice. */
export type TouchDismissReason = 'swipe' | 'two-finger-tap';

type TouchDismissHost = ReactiveControllerHost & HTMLElement & { closeOnSwipe: boolean; closeOnTwoFingerTap: boolean };

export interface TouchDismissOptions {
  /** The notice's close part. Without one, or while its control is disabled, no gesture does anything. */
  closePart: () => HTMLElement | null;
  /** Fires the notice's own `void-close`. */
  close: (reason: TouchDismissReason) => void;
  /** Told when the first finger lands on the notice and when the last one has left it. */
  onHold?: (held: boolean) => void;
}

/** Most px a swipe must cover: a third of a full-width banner would be a long way. */
const SWIPE_DISTANCE = 72;
/** Longest time in ms from the first finger down to the last one up. */
const TAP_TIME = 350;
/** A finger that moved this many px pinches or drags; it does not tap. */
const TAP_MOVE = 15;
/** How long after a two-finger tap a browser may still send its `contextmenu`, in ms. */
const MENU_WINDOW = 500;

const stamp = (e: Event): number => (Number.isFinite(e.timeStamp) ? e.timeStamp : performance.now());

/**
 * Closes a notice (alert, banner, toast) with a horizontal swipe while its `closeOnSwipe` is set, and with a
 * two-finger tap while its `closeOnTwoFingerTap` is. It listens for touches only while one of them is.
 *
 * During a swipe the host has `data-void-swiping`, `--_void-swipe-x` (px) and `--_void-swipe-progress` (0 to 1, the
 * part of the way to closing); the theme moves and fades it.
 *
 * Some browsers send `contextmenu` for a two-finger tap, between the two fingers lifting or after both. That one is
 * cancelled, so no menu opens and `close-on-right-click` (of this notice, or of one that took its place) does not
 * close a second time.
 */
export class TouchDismiss implements ReactiveController {
  private readonly _host: TouchDismissHost;
  private readonly _options: TouchDismissOptions;
  private _detachSwipe: (() => void) | null = null;
  private _listening = false;
  private _held = false;

  /** Where each finger of the current gesture landed. */
  private _fingers = new Map<number, { x: number; y: number }>();
  private _startTime = 0;
  /** Whether the gesture can still be a two-finger tap. */
  private _maybeTap = false;

  constructor(host: TouchDismissHost, options: TouchDismissOptions) {
    this._host = host;
    this._options = options;
    host.addController(this);
  }

  hostConnected(): void {
    this._sync();
  }

  hostUpdated(): void {
    this._sync();
  }

  hostDisconnected(): void {
    this._listen(false);
    this._swipe(false);
  }

  private _sync(): void {
    const { isConnected, closeOnSwipe, closeOnTwoFingerTap } = this._host;
    this._listen(isConnected && (closeOnSwipe || closeOnTwoFingerTap));
    this._swipe(isConnected && closeOnSwipe);
  }

  private _enabled(): boolean {
    return closeControlEnabled(this._options.closePart());
  }

  private _swipe(on: boolean): void {
    if (on === !!this._detachSwipe) return;
    this._detachSwipe?.();
    this._detachSwipe = on
      ? attachSwipeDismiss(this._host, {
          side: 'horizontal',
          enabled: () => this._enabled(),
          maxDistance: SWIPE_DISTANCE,
          translate: false,
          onProgress: (progress, offset) => this._progress(progress === null ? null : offset),
          onDismiss: () => this._options.close('swipe'),
        })
      : null;
  }

  private _progress(offset: number | null): void {
    const { style } = this._host;
    if (offset === null) {
      this._host.removeAttribute('data-void-swiping');
      style.removeProperty('--_void-swipe-x');
      style.removeProperty('--_void-swipe-progress');
      return;
    }
    style.setProperty('--_void-swipe-x', `${offset}px`);
    style.setProperty('--_void-swipe-progress', String(Math.min(1, Math.abs(offset) / SWIPE_DISTANCE)));
    this._host.setAttribute('data-void-swiping', '');
  }

  private _listen(on: boolean): void {
    if (on === this._listening) return;
    this._listening = on;
    const host = this._host;
    if (on) {
      host.addEventListener('touchstart', this._onStart, { passive: true });
      host.addEventListener('touchmove', this._onMove, { passive: true });
      host.addEventListener('touchend', this._onEnd);
      host.addEventListener('touchcancel', this._onCancel);
      host.addEventListener('contextmenu', this._onContextMenu, true);
    } else {
      host.removeEventListener('touchstart', this._onStart);
      host.removeEventListener('touchmove', this._onMove);
      host.removeEventListener('touchend', this._onEnd);
      host.removeEventListener('touchcancel', this._onCancel);
      host.removeEventListener('contextmenu', this._onContextMenu, true);
      this._maybeTap = false;
      this._fingers.clear();
      this._hold(false);
    }
  }

  private _hold(held: boolean): void {
    if (held === this._held) return;
    this._held = held;
    this._options.onHold?.(held);
  }

  /** Whether a finger is still down on the notice. */
  private _touched(e: TouchEvent): boolean {
    return Array.from(e.touches).some(t => t.target instanceof Node && this._host.contains(t.target));
  }

  private _onStart = (e: TouchEvent): void => {
    if (!this._enabled()) return;
    // Also a new gesture when the last one's end was lost, as with the node under a finger removed.
    if (!this._held || e.touches.length <= e.changedTouches.length) {
      this._fingers.clear();
      this._startTime = stamp(e);
      this._maybeTap = this._host.closeOnTwoFingerTap;
    }
    this._hold(true);
    for (const t of Array.from(e.changedTouches)) this._fingers.set(t.identifier, { x: t.clientX, y: t.clientY });
    // A third finger, or one that is somewhere else on the page.
    if (this._fingers.size > 2 || e.touches.length > this._fingers.size) this._maybeTap = false;
  };

  private _onMove = (e: TouchEvent): void => this._checkMoved(e);

  private _checkMoved(e: TouchEvent): void {
    for (const t of Array.from(e.changedTouches)) {
      const from = this._fingers.get(t.identifier);
      if (from && Math.hypot(t.clientX - from.x, t.clientY - from.y) >= TAP_MOVE) this._maybeTap = false;
    }
  }

  private _onEnd = (e: TouchEvent): void => {
    if (!this._held) return;
    this._checkMoved(e);
    if (this._touched(e)) return;
    const tapped = this._isTap(e) && !e.defaultPrevented && this._enabled();
    this._maybeTap = false;
    this._hold(false);
    if (!tapped) return;
    // No click on what was under a finger, and a notice around this one stays.
    if (e.cancelable) e.preventDefault();
    this._swallowMenu();
    this._options.close('two-finger-tap');
  };

  private _onCancel = (e: TouchEvent): void => {
    this._maybeTap = false;
    if (!this._touched(e)) this._hold(false);
  };

  /** Whether the touches so far are two fingers that stayed in place, for no longer than a tap. */
  private _isTap(e: Event): boolean {
    return this._maybeTap && this._fingers.size === 2 && stamp(e) - this._startTime <= TAP_TIME;
  }

  /** The browser's `contextmenu` for the tap, sent before the second finger lifted: the tap closes, not this. */
  private _onContextMenu = (e: Event): void => {
    if (!this._held || this._fingers.size !== 2) return;
    if (this._isTap(e)) e.preventDefault();
    // Held too long for a tap: a right-click like any other, and nothing more when the fingers lift.
    else this._maybeTap = false;
  };

  /** Cancels the browser's `contextmenu` for the tap that just ended; by then the notice may be gone. */
  private _swallowMenu(): void {
    const doc = this._host.ownerDocument;
    const swallow = (e: Event): void => {
      if ((e as PointerEvent).pointerType === 'mouse') return;
      e.preventDefault();
      stop();
    };
    const stop = (): void => {
      clearTimeout(timer);
      doc.removeEventListener('contextmenu', swallow, true);
    };
    const timer = setTimeout(stop, MENU_WINDOW);
    doc.addEventListener('contextmenu', swallow, true);
  }
}
