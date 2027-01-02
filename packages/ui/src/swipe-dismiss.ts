/**
 * Touch swipe-to-dismiss for a surface docked to a screen edge (`<void-drawer>`, or a responsive sidebar an
 * application writes itself), for a notice that goes to either side (`<void-toast>`, `<void-alert>`, `<void-banner>`),
 * and for a row with an action behind each side (`<void-list-item>`).
 *
 * Touch only: a mouse drag keeps selecting text. A drag that starts toward the dismiss edge and stays mostly along
 * its axis takes the gesture; anything else (a vertical scroll in a side drawer, a pinch, a drag inside a slider or a
 * scroller that can still move that way) is left to the browser. On release the surface is dismissed when it travelled
 * far enough (`threshold`) or was flicked fast enough (`velocity`); otherwise it snaps back. A finger that was coming
 * back when it lifted did not flick, however fast it went out.
 *
 * Of two nested elements that could both take a drag, the inner one does.
 *
 * A touch keeps reporting to the node it landed on. When that node is taken out of the element during the drag (a
 * framework draws the content again), its events no longer pass through the element, so they are read from the node.
 *
 * No module state: every attached element keeps its gesture in its own closure.
 */

/**
 * The edge a surface slides toward to be dismissed. `start` and `end` follow the reading direction; `horizontal` is
 * left or right, whichever way the drag starts.
 */
export type SwipeDismissSide = 'left' | 'right' | 'start' | 'end' | 'top' | 'bottom' | 'horizontal';

/** The edge a drag heads for, on the screen. */
export type SwipeDismissEdge = 'left' | 'right' | 'top' | 'bottom';

export interface SwipeDismissOptions {
  /** Edge the surface slides toward to dismiss; a function is read again at the start of every gesture. */
  side: SwipeDismissSide | (() => SwipeDismissSide);
  /** Called with the edge when a released swipe crossed the distance threshold or the flick velocity. */
  onDismiss: (edge: SwipeDismissEdge) => void;
  /** Asked once a drag has a direction: `false` leaves it alone, and the element does not move (default: every edge of `side`). */
  accepts?: (edge: SwipeDismissEdge) => boolean;
  /** Checked when a gesture starts (default: always enabled). */
  enabled?: () => boolean;
  /**
   * Move the element with the finger through its inline `translate` (default `true`; never while the user prefers
   * reduced motion). `false` leaves movement to `onProgress` (a themed component sets custom properties instead).
   */
  translate?: boolean;
  /**
   * Called during the drag with how far the element has travelled, as a fraction of its extent from 0 to 1, and
   * the signed offset in pixels along the dismiss axis (negative toward the left or top); `(null, 0)` when the drag
   * ends, is cancelled or snaps back.
   */
  onProgress?: (progress: number | null, offsetPx: number) => void;
  /** Fraction of the element's extent along the axis a drag must cover to dismiss (default `0.35`). */
  threshold?: number;
  /** Most px a drag must cover to dismiss, for an element so wide that `threshold` is a long way (default: no limit). */
  maxDistance?: number;
  /**
   * Flick speed toward the dismiss edge, in px/ms, that dismisses whatever the distance (default `0.45`). The finger
   * must still be heading for the edge when it lifts.
   */
  velocity?: number;
}

/** Movement in px before the gesture decides whether it is a dismiss drag. */
const DEADZONE = 10;
/** Least travel a flick needs, so that a tap or a twitch never dismisses. */
const MIN_FLICK = 24;
/** Samples older than this (ms) are left out of the release velocity. */
const VELOCITY_WINDOW = 100;
/** Movement in px too small to give a direction: a fingertip rolls back a pixel or two as it lifts from a flick. */
const JITTER = 3;

/** The event's time (a time of 0 is a time; only a missing one falls back to the clock). */
const stamp = (e: Event): number => (Number.isFinite(e.timeStamp) ? e.timeStamp : performance.now());

/**
 * Whether the finger was last heading for the dismiss edge: the latest earlier sample that differs from the last one
 * by more than jitter decides, so a slow return in small steps counts as a return.
 */
function headingOut(samples: ReadonlyArray<{ d: number }>): boolean {
  const last = samples[samples.length - 1];
  for (let i = samples.length - 2; i >= 0; i--) {
    const moved = last.d - samples[i].d;
    if (Math.abs(moved) > JITTER) return moved > 0;
  }
  return false;
}

/** Set on a touchmove that an element has taken as its drag, so that one around it leaves it alone. */
const TAKEN = Symbol.for('voidable.swipe-taken');

/** Where a touch never starts a swipe: controls that are dragged themselves, and toasts that lie over a drawer and are in it. */
const NO_SWIPE = 'input[type="range"], void-slider, void-toast-container, [data-void-no-swipe]';
const SCROLLS = /^(auto|scroll|overlay)$/;

interface Axis {
  /** `x` or `y`. */
  axis: 'x' | 'y';
  /** +1 when the dismiss edge is right or bottom, -1 when left or top. */
  sign: 1 | -1;
}

const edgeOf = ({ axis, sign }: Axis): SwipeDismissEdge => (axis === 'x' ? (sign > 0 ? 'right' : 'left') : sign > 0 ? 'bottom' : 'top');

/** `dx` is how far the finger has gone to the right: it picks the edge when both sides dismiss. */
function resolveAxis(side: SwipeDismissSide, element: HTMLElement, dx: number): Axis {
  if (side === 'horizontal') return { axis: 'x', sign: dx < 0 ? -1 : 1 };
  if (side === 'top') return { axis: 'y', sign: -1 };
  if (side === 'bottom') return { axis: 'y', sign: 1 };
  if (side === 'left') return { axis: 'x', sign: -1 };
  if (side === 'right') return { axis: 'x', sign: 1 };
  const view = element.ownerDocument.defaultView;
  const rtl = view?.getComputedStyle(element).direction === 'rtl';
  const toRight = side === 'end' ? !rtl : rtl;
  return { axis: 'x', sign: toRight ? 1 : -1 };
}

/**
 * Whether `el` scrolls along `axis` and can still move with a finger travelling `sign` (content follows the finger:
 * a finger moving down reveals what is above, so it needs room above).
 */
function canScroll(el: Element, axis: 'x' | 'y', sign: 1 | -1): boolean {
  const view = el.ownerDocument.defaultView;
  if (!view) return false;
  const style = view.getComputedStyle(el);
  if (axis === 'y') {
    if (!SCROLLS.test(style.overflowY)) return false;
    const max = el.scrollHeight - el.clientHeight;
    if (max <= 1) return false;
    return sign > 0 ? el.scrollTop > 1 : el.scrollTop < max - 1;
  }
  if (!SCROLLS.test(style.overflowX)) return false;
  const max = el.scrollWidth - el.clientWidth;
  if (max <= 1) return false;
  // Right to left, scrollLeft runs from 0 (right end) down to -max (left end).
  const rtl = style.direction === 'rtl';
  const left = rtl ? el.scrollLeft + max : el.scrollLeft;
  return sign > 0 ? left > 1 : left < max - 1;
}

/** Attaches swipe-to-dismiss to `element`; returns a function that removes it (and undoes a drag in progress). */
export function attachSwipeDismiss(element: HTMLElement, options: SwipeDismissOptions): () => void {
  const threshold = options.threshold ?? 0.35;
  const maxDistance = options.maxDistance ?? Infinity;
  const velocity = options.velocity ?? 0.45;
  const moveElement = options.translate ?? true;

  let state: 'idle' | 'pending' | 'dragging' | 'ignored' = 'idle';
  let path: EventTarget[] = [];
  /** The node the finger landed on: every event of the touch goes to it, wherever it is by then. */
  let landed: EventTarget | null = null;
  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let axis: Axis = { axis: 'x', sign: 1 };
  let extent = 0;
  let offset = 0;
  let samples: Array<{ t: number; d: number }> = [];
  let styled = false;
  let saved: { translate: string; translatePriority: string; transition: string; transitionPriority: string } | null = null;

  const side = (): SwipeDismissSide => (typeof options.side === 'function' ? options.side() : options.side);

  const reducedMotion = (): boolean =>
    !!element.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const excluded = (): boolean => {
    for (const node of path) {
      if (node === element) return false;
      if (node instanceof Element && node.matches(NO_SWIPE)) return true;
    }
    return false;
  };

  /** A scroller between the touch and the element (the element included) that can still scroll this way. */
  const scrollerYields = (sign: 1 | -1): boolean => {
    for (const node of path) {
      if (node instanceof Element && canScroll(node, axis.axis, sign)) return true;
      if (node === element) break;
    }
    return false;
  };

  const restore = (): void => {
    if (!styled) return;
    styled = false;
    const style = element.style;
    style.removeProperty('translate');
    style.removeProperty('transition');
    if (saved?.translate) style.setProperty('translate', saved.translate, saved.translatePriority);
    if (saved?.transition) style.setProperty('transition', saved.transition, saved.transitionPriority);
    saved = null;
  };

  const reset = (): void => {
    const wasDragging = state === 'dragging';
    state = 'idle';
    path = [];
    follow(null);
    samples = [];
    offset = 0;
    restore();
    if (wasDragging) options.onProgress?.(null, 0);
  };

  /** An event of a touch whose node has left the element; one that still passes through it is heard there. */
  const onStray = (e: Event): void => {
    if (e.composedPath().includes(element)) return;
    if (e.type === 'touchmove') onMove(e as TouchEvent);
    else if (e.type === 'touchend') onEnd(e as TouchEvent);
    else onCancel();
  };

  const follow = (node: EventTarget | null): void => {
    for (const type of ['touchmove', 'touchend', 'touchcancel']) {
      landed?.removeEventListener(type, onStray);
      node?.addEventListener(type, onStray, { passive: type !== 'touchmove' });
    }
    landed = node;
  };

  const along = (t: Touch): number => (axis.axis === 'x' ? t.clientX - startX : t.clientY - startY) * axis.sign;

  const onStart = (e: TouchEvent): void => {
    if (e.touches.length > 1) {
      // A second finger: a pinch or a zoom, never a swipe.
      reset();
      state = 'ignored';
      return;
    }
    reset();
    if (options.enabled && !options.enabled()) return;
    const t = e.touches[0];
    if (!t) return;
    path = e.composedPath();
    if (excluded()) {
      state = 'ignored';
      return;
    }
    startX = t.clientX;
    startY = t.clientY;
    startTime = stamp(e);
    state = 'pending';
    if (path[0] !== element) follow(path[0]);
  };

  const onMove = (e: TouchEvent): void => {
    if (state === 'idle' || state === 'ignored') return;
    if (e.touches.length > 1) {
      reset();
      state = 'ignored';
      return;
    }
    const t = e.touches[0];
    if (!t) return;
    if (state === 'pending') {
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < DEADZONE) return;
      axis = resolveAxis(side(), element, dx);
      const main = axis.axis === 'x' ? dx : dy;
      const cross = axis.axis === 'x' ? dy : dx;
      // Toward the edge, and more along the axis than across it; a drag that could scroll something, or that an
      // element inside this one has taken, is not ours.
      if (TAKEN in e || main * axis.sign <= Math.abs(cross) || scrollerYields(main > 0 ? 1 : -1) || options.accepts?.(edgeOf(axis)) === false) {
        state = 'ignored';
        return;
      }
      const rect = element.getBoundingClientRect();
      extent = axis.axis === 'x' ? rect.width : rect.height;
      state = 'dragging';
      // The touch-down is the first sample: a fast flick can be one move between start and end, and a sample older
      // than the velocity window is dropped at the end anyway.
      samples = [{ t: startTime, d: 0 }];
      if (moveElement && !reducedMotion()) {
        const style = element.style;
        saved = {
          translate: style.getPropertyValue('translate'),
          translatePriority: style.getPropertyPriority('translate'),
          transition: style.getPropertyValue('transition'),
          transitionPriority: style.getPropertyPriority('transition'),
        };
        styled = true;
        style.setProperty('transition', 'none');
      }
    }
    if (e.cancelable) e.preventDefault();
    Object.defineProperty(e, TAKEN, { value: true, configurable: true });
    offset = Math.max(0, along(t));
    const now = stamp(e);
    samples.push({ t: now, d: offset });
    while (samples.length > 2 && now - samples[0].t > VELOCITY_WINDOW) samples.shift();
    const signed = offset * axis.sign;
    if (styled) element.style.setProperty('translate', axis.axis === 'x' ? `${signed}px 0px` : `0px ${signed}px`);
    options.onProgress?.(extent > 0 ? Math.min(1, offset / extent) : 1, signed);
  };

  const onEnd = (e: TouchEvent): void => {
    if (state !== 'dragging') {
      // Another finger is still down: the gesture as a whole is not over.
      if (!e.touches.length) reset();
      return;
    }
    // A finger that stopped before lifting is not a flick: only the last moments count.
    const now = stamp(e);
    const recent = samples.filter(s => now - s.t <= VELOCITY_WINDOW);
    const first = recent[0];
    const last = recent[recent.length - 1];
    const dt = recent.length > 1 ? last.t - first.t : 0;
    const speed = dt > 0 ? (last.d - first.d) / dt : 0;
    const dismiss = offset >= Math.min(extent * threshold, maxDistance) || (speed >= velocity && offset >= MIN_FLICK && headingOut(recent));
    const edge = edgeOf(axis);
    reset();
    if (dismiss) options.onDismiss(edge);
  };

  const onCancel = (): void => reset();

  element.addEventListener('touchstart', onStart, { passive: true });
  element.addEventListener('touchmove', onMove, { passive: false });
  element.addEventListener('touchend', onEnd);
  element.addEventListener('touchcancel', onCancel);

  return () => {
    element.removeEventListener('touchstart', onStart);
    element.removeEventListener('touchmove', onMove);
    element.removeEventListener('touchend', onEnd);
    element.removeEventListener('touchcancel', onCancel);
    reset();
  };
}
