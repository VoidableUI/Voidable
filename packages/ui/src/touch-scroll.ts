/**
 * Tells a tap from a touch that was scrolling, for components whose rows people scroll by touch.
 *
 * A browser sends no click after a touch it scrolled with, but it lets some through: Chromium still clicks after a
 * drag of up to 15 px, and an engine may click for the touch that stops a list still moving. `scrolled(e)` answers at
 * click time whether the touch or pen press behind it
 *
 * - moved more than `SLOP`,
 * - scrolled a box its target is in, or
 * - stopped such a box while it was still moving from an earlier touch.
 *
 * A scroll the page made itself (`scrollTo`, scroll anchoring, a log that follows new lines) never counts, or buttons
 * would go dead while content streams in. The browser does not say who scrolled, so a scroll is the user's only where
 * it went against the finger and no further than the finger can explain, and momentum only while it goes on from there
 * without a pause, a turn, a jump or the end of the box. What is in doubt counts as the page's: the tap works.
 *
 * One set of passive listeners per document, there while a component that asked for it is connected (`watch`,
 * `release`). All state lives on the document, not in module scope.
 */

/** Movement in px from which a press is a drag. */
const SLOP = 10;
/** Movement in px too small to have scrolled anything: a resting fingertip rolls this much. */
const JITTER = 3;
/** How long before a press (ms) a box may have moved last for the press to have stopped it. */
const STOPPED = 300;
/** The longest pause (ms) between two scroll events of one momentum. */
const GAP = 100;
/** How long after the end of its press (ms) a click arrives at the latest. */
const CLICK = 500;

const KEY = Symbol.for('@voidable/ui:touch-scroll');
const PASSIVE = { capture: true, passive: true };
const EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchmove', 'touchend', 'touchcancel', 'keydown', 'click'];
const SCROLLS = ['scroll', 'scrollend'];

/** The latest touch or pen press. */
interface Press {
  /** Every element the press was in, with its scroll position when it began. */
  from: Map<Element, { x: number; y: number }>;
  x0: number;
  y0: number;
  x: number;
  y: number;
  /** Time of its latest event. */
  at: number;
  /** The fastest it moved, in px/ms. */
  speed: number;
  /** The finger is down and reports where it is (after `pointercancel` only `touchmove` does). */
  down: boolean;
  cancelled: boolean;
  /** It moved more than `SLOP`, or stopped a box that was moving. */
  scrolled: boolean;
  /** The click it ended in: no later one is its. */
  click: Event | null;
}

/** A box that a touch scrolled, and that may still be moving. */
interface Glide {
  x: number;
  y: number;
  /** Its direction on each axis: -1, 0 or 1. */
  dx: number;
  dy: number;
  at: number;
  speed: number;
  live: boolean;
}

export class TouchScroll {
  #users = 0;
  #press: Press | null = null;
  #glides = new WeakMap<Element, Glide>();
  /** Shadow roots around the press: a scroll inside one is not heard on the document. */
  #roots: ShadowRoot[] = [];

  private constructor(private readonly _doc: Document) {}

  /** The one of the element's document, listening until the matching `release()`. */
  static watch(el: Element): TouchScroll {
    const doc = el.ownerDocument as Document & { [KEY]?: TouchScroll };
    const it = (doc[KEY] ??= new TouchScroll(doc));
    if (!it.#users++) {
      for (const type of EVENTS) doc.addEventListener(type, it.#onInput, PASSIVE);
      for (const type of SCROLLS) doc.addEventListener(type, it.#onScroll, PASSIVE);
    }
    return it;
  }

  release(): void {
    if (--this.#users) return;
    for (const type of EVENTS) this._doc.removeEventListener(type, this.#onInput, PASSIVE);
    for (const type of SCROLLS) this._doc.removeEventListener(type, this.#onScroll, PASSIVE);
    this.#watchRoots([]);
    this.#press = null;
    this.#glides = new WeakMap();
  }

  /**
   * Whether this click (or the `mousedown` before it) comes from a touch or pen that was scrolling. Never for a
   * mouse, a key, assistive technology or a scripted `click()`.
   */
  scrolled(e: MouseEvent): boolean {
    const press = this.#press;
    if (!press || !e.detail || e.timeStamp - press.at > CLICK) return false;
    if (e.type === 'click' && press.click && press.click !== e) return false;
    if (press.scrolled) return true;
    for (const [el, from] of press.from) if (byFinger(press, el.scrollLeft - from.x, el.scrollTop - from.y, press.cancelled)) return true;
    return false;
  }

  #onInput = (e: Event): void => {
    if (e.type === 'pointerdown') {
      this.#begin(e as PointerEvent);
      return;
    }
    const press = this.#press;
    if (!press) return;
    if (e.type === 'keydown') {
      // Firefox gives the click of Enter on a link a `detail` of 1, like a tap.
      this.#press = null;
    } else if (e.type === 'click') {
      if ((e as MouseEvent).detail) press.click ??= e;
    } else if (e.type.startsWith('touch')) {
      const { touches, changedTouches } = e as TouchEvent;
      if (touches.length < 2 && changedTouches[0]) this.#move(press, changedTouches[0], e.timeStamp, touches.length > 0);
    } else if ((e as PointerEvent).isPrimary && (e as PointerEvent).pointerType !== 'mouse') {
      if (e.type === 'pointercancel') {
        // The browser took the press over, to scroll or zoom. The event has no position.
        press.cancelled = true;
        press.down = false;
        press.at = e.timeStamp;
      } else {
        this.#move(press, e as PointerEvent, e.timeStamp, e.type === 'pointermove');
      }
    }
  };

  #begin(e: PointerEvent): void {
    // Another finger of the same gesture.
    if (!e.isPrimary) return;
    this.#press = null;
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    const from: Press['from'] = new Map();
    const roots: ShadowRoot[] = [];
    let stopped = false;
    for (const node of e.composedPath() as Node[]) {
      if (node.nodeType === 11) roots.push(node as ShadowRoot);
      if (node.nodeType !== 1) continue;
      const el = node as Element;
      from.set(el, { x: el.scrollLeft, y: el.scrollTop });
      const glide = this.#glides.get(el);
      if (glide && e.timeStamp - glide.at <= STOPPED) stopped = true;
      // It stands still now: the next tap is a tap.
      this.#glides.delete(el);
    }
    this.#watchRoots(roots);
    const { clientX: x, clientY: y } = e;
    this.#press = { from, x0: x, y0: y, x, y, at: e.timeStamp, speed: 0, down: true, cancelled: false, scrolled: stopped, click: null };
  }

  #watchRoots(roots: ShadowRoot[]): void {
    for (const type of SCROLLS) {
      for (const root of this.#roots) root.removeEventListener(type, this.#onScroll, PASSIVE);
      for (const root of roots) root.addEventListener(type, this.#onScroll, PASSIVE);
    }
    this.#roots = roots;
  }

  #move(press: Press, { clientX: x, clientY: y }: { clientX: number; clientY: number }, at: number, down: boolean): void {
    press.speed = Math.max(press.speed, Math.hypot(x - press.x, y - press.y) / Math.max(at - press.at, 4));
    press.x = x;
    press.y = y;
    press.at = at;
    press.down = down;
    if (Math.hypot(x - press.x0, y - press.y0) > SLOP) press.scrolled = true;
  }

  /** Follows a box from the touch that scrolls it to the end of its momentum. */
  #onScroll = (e: Event): void => {
    const el = e.target === this._doc ? this._doc.scrollingElement : (e.target as Element);
    if (!el) return;
    const glide = this.#glides.get(el);
    if (e.type === 'scrollend') {
      if (glide) glide.live = false;
      return;
    }
    const at = e.timeStamp;
    const press = this.#press;
    const from = press?.from.get(el);
    const down = !!press?.down;
    if (press && from && (down || (!glide?.live && (press.scrolled || press.cancelled) && at - press.at <= GAP))) {
      const x = el.scrollLeft;
      const y = el.scrollTop;
      const dx = Math.sign(x - from.x);
      const dy = Math.sign(y - from.y);
      if (byFinger(press, x - from.x, y - from.y, !down) && (down || !atEnd(el, dx, dy))) {
        this.#glides.set(el, { x, y, dx, dy, at, speed: press.speed, live: true });
      } else if (glide) {
        glide.live = false;
      }
      return;
    }
    if (!glide?.live) return;
    const dx = el.scrollLeft - glide.x;
    const dy = el.scrollTop - glide.y;
    const speed = Math.max(Math.abs(dx), Math.abs(dy)) / Math.max(at - glide.at, 8);
    if (at - glide.at > GAP || dx * glide.dx < 0 || dy * glide.dy < 0 || speed > 3 * glide.speed + 1 || atEnd(el, glide.dx, glide.dy)) {
      glide.live = false;
      return;
    }
    glide.x += dx;
    glide.y += dy;
    glide.at = at;
    glide.speed = Math.max(glide.speed, speed);
  };
}

/** Whether a scroll by `dx`, `dy` since the press began is the finger's; with `momentum`, it may have gone on further. */
function byFinger(press: Press, dx: number, dy: number, momentum: boolean): boolean {
  const axis = (scrolled: number, moved: number): boolean =>
    scrolled * moved < 0 && Math.abs(moved) >= JITTER && Math.abs(scrolled) <= (momentum ? 4 * Math.abs(moved) : Math.abs(moved) + 2);
  return axis(dx, press.x - press.x0) || axis(dy, press.y - press.y0);
}

/**
 * Whether the box has reached an end on the axes it moves on: momentum is over there, and a page that follows its
 * content always lands there. (`scrollLeft` runs from 0 down to minus the range in right-to-left text.)
 */
function atEnd(el: Element, dx: number, dy: number): boolean {
  const end = (position: number, range: number): boolean => Math.abs(position) <= 1 || Math.abs(position) >= range - 1;
  return (!dx || end(el.scrollLeft, el.scrollWidth - el.clientWidth)) && (!dy || end(el.scrollTop, el.scrollHeight - el.clientHeight));
}
