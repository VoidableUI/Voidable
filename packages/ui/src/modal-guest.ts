import { MORPH_KEY, type MorphDocument } from './before-morph.js';
import { ModalWatch, type OpenModal } from './top-modal.js';

/**
 * Keeps an element that lies over the page (the toast container) usable while a modal is open.
 *
 * `showModal()` makes everything outside the `<dialog>` inert, and nothing but being inside it changes that. So while
 * a modal is open the element is a child of it: of the native `<dialog>`, or of the host when the `<dialog>` is in a
 * shadow root around a slot (`void-dialog`, `void-drawer`), where the styles of the page reach it. With several modals
 * open it is in the one on top, and it goes back to its place when the last one closes.
 *
 * The application put the element somewhere else and goes on treating it as being there. So a comment keeps its place,
 * the element answers `parentNode`, `nextSibling` and `previousSibling` from that place, and the parent there takes
 * `removeChild`, `insertBefore`, `replaceChild` and `moveBefore` with the element as if it had never left. When the
 * comment goes (a framework cleared the range around it, or its parent went), so does the element. `parentElement`,
 * `closest()` and selectors see the real tree. Before a morph it returns for as long as that takes ({@link MORPH_KEY}).
 *
 * It is moved with `Element.moveBefore` where the browser has it; elsewhere (Safari) it is inserted again, and `moving`
 * tells the element and its children to ignore that they were disconnected and connected. Its focus, scroll positions
 * and animations are put back where the browser lost them.
 */

export interface ModalGuestOptions {
  /** It is about to move. */
  before: () => void;
  /** It has moved (`moved`), or a modal came to the top of the top layer once more. */
  after: (moved: boolean) => void;
}

type Move = (node: Node, child: Node | null) => void;
const nativeMove = (): Move | undefined => (typeof Element === 'undefined' ? undefined : (Element.prototype as { moveBefore?: Move }).moveBefore);
const real = <T>(name: 'parentNode' | 'nextSibling' | 'previousSibling', node: Node): T => Reflect.get(Node.prototype, name, node) as T;

/** The element each comment stands for. */
const standsFor = new WeakMap<Node, ModalGuest>();
/** The elements that are away from a parent. */
const awayFrom = new WeakMap<Node, Set<ModalGuest>>();

/** The sibling of a comment as the application knows it. */
function neighbour(name: 'nextSibling' | 'previousSibling', place: Node): Node | null {
  const node = real<Node | null>(name, place);
  return (node && standsFor.get(node)?.element) ?? node;
}

/** Gives `parent` methods of its own that find the elements that are away from it. */
function patchParent(parent: Node, guest: ModalGuest): void {
  const known = awayFrom.get(parent);
  if (known) {
    known.add(guest);
    return;
  }
  const guests = new Set([guest]);
  awayFrom.set(parent, guests);
  const find = (node: Node | null): ModalGuest | undefined => [...guests].find(g => g.element === node);
  // Looked up at each call: an element of the library has its own versions on its prototype.
  const call = (name: string, ...args: unknown[]): unknown => (Object.getPrototypeOf(parent) as Record<string, (...a: unknown[]) => unknown>)[name].apply(parent, args);
  const own = (name: string, value: (...args: never[]) => unknown): void => {
    Object.defineProperty(parent, name, { configurable: true, writable: true, value });
  };
  own('insertBefore', (node: Node, ref: Node | null) => call('insertBefore', node, find(ref)?.place ?? ref));
  if ('moveBefore' in parent) own('moveBefore', (node: Node, ref: Node | null) => call('moveBefore', node, find(ref)?.place ?? ref));
  own('removeChild', (child: Node) => {
    if (!find(child)) return call('removeChild', child);
    (child as ChildNode).remove();
    return child;
  });
  own('replaceChild', (node: Node, child: Node) => {
    const away = find(child);
    if (!away) return call('replaceChild', node, child);
    call('insertBefore', node, away.place);
    (child as ChildNode).remove();
    return child;
  });
}

function unpatchParent(parent: Node, guest: ModalGuest): void {
  const guests = awayFrom.get(parent);
  if (!guests?.delete(guest) || guests.size) return;
  awayFrom.delete(parent);
  for (const name of ['insertBefore', 'moveBefore', 'removeChild', 'replaceChild']) delete (parent as unknown as Record<string, unknown>)[name];
}

/**
 * What a move loses, and the function that puts it back once the element is shown again. An insertion loses all of it;
 * Chromium's `moveBefore` the animations and scroll positions, when the new parent shows its children through a slot.
 */
function keepState(el: HTMLElement): () => void {
  const doc = el.ownerDocument;
  const active = doc.activeElement as HTMLElement | null;
  const focused = active && active !== doc.body && el.contains(active) ? active : null;
  const ring = focused?.matches(':focus-visible');
  const field = focused as Partial<HTMLInputElement> | null;
  let range: [number, number] | null = null;
  try {
    if (typeof field?.selectionStart === 'number') range = [field.selectionStart, field.selectionEnd ?? field.selectionStart];
  } catch {
    // An input type without a selection.
  }
  const scrolled = [el, ...el.querySelectorAll('*')].filter(n => n.scrollTop || n.scrollLeft).map(n => [n, n.scrollTop, n.scrollLeft] as const);
  const key = (a: Animation): string => {
    const named = a as Animation & { animationName?: string; transitionProperty?: string };
    return `${(a.effect as KeyframeEffect | null)?.pseudoElement ?? ''} ${named.animationName ?? ''} ${named.transitionProperty ?? ''}`;
  };
  const target = (a: Animation): Element | null => (a.effect as KeyframeEffect | null)?.target ?? null;
  const ran = (el.getAnimations?.({ subtree: true }) ?? []).map(a => ({ key: key(a), target: target(a), time: a.currentTime, animation: a, paused: a.playState === 'paused' }));
  return () => {
    for (const a of el.getAnimations?.({ subtree: true }) ?? []) {
      const at = ran.find(r => r.target === target(a) && r.key === key(a));
      try {
        if (at) {
          if (a !== at.animation) a.currentTime = at.time;
          if (at.paused) a.pause();
        } else a.finish(); // It was over before, or there was none: an entry does not play twice.
      } catch {
        // One that never ends.
      }
    }
    for (const [n, top, left] of scrolled) {
      n.scrollTop = top;
      n.scrollLeft = left;
    }
    if (!focused?.isConnected || doc.activeElement === focused) return;
    focused.focus({ preventScroll: true, focusVisible: ring } as FocusOptions);
    if (range) field!.setSelectionRange?.(...range);
  };
}

export class ModalGuest {
  /** It is being moved by this class: nothing is torn down or set up. */
  moving = false;
  /** The modal it is in for the time being. */
  modal: OpenModal | null = null;
  /** The comment in its place. */
  place: Comment | null = null;
  /** The parent the application put it in. */
  private _parent: Node | null = null;

  private _watch: ModalWatch | null = null;
  private _wanted = false;
  private _held = false;
  /** Sees the comment, or what it is in, being taken out of the page. */
  private _removals: MutationObserver | null = null;

  constructor(
    readonly element: HTMLElement,
    private readonly _o: ModalGuestOptions,
  ) {}

  /** What the modal shows it in. */
  private get _into(): HTMLElement | null {
    const { modal } = this;
    return modal && (modal.dialog.getRootNode() === modal.host.shadowRoot ? modal.host : modal.dialog);
  }

  /** The modal on top, whether or not it is in it. */
  top(): OpenModal | null {
    return this._watch?.top() ?? null;
  }

  /** Starts to follow the modals. Returns false when it is connected only because of a move. */
  connected(): boolean {
    if (this.moving) return false;
    this._watch ??= ModalWatch.join(this.element.ownerDocument, this._onModals);
    return true;
  }

  /** Returns false when it is only being moved, or may be on its way back from a modal that was removed. */
  disconnected(gone: () => void): boolean {
    if (this.moving) return false;
    if (this.modal && !this.element.isConnected && this.element.parentElement === this._into) {
      // Not removed itself. The modal may come back in this task, as in a morph; otherwise it returns to its place.
      this.moving = true;
      queueMicrotask(() => {
        this.moving = false;
        if (this.element.isConnected) return this._sync(true);
        if (this.place?.isConnected) {
          this._return();
          this._sync();
          return;
        }
        this._goWithPlace();
        this._leave();
        gone();
      });
      return false;
    }
    this._leave();
    return true;
  }

  /** It was moved with `moveBefore`, by this class or by the application. */
  moved(): void {
    if (this.moving || !this.modal || this.element.parentElement === this._into) return;
    this._drop();
    this._sync();
  }

  /** Puts it where it belongs: into the modal on top when it has something to show there, else in its place. */
  sync(wanted: boolean): void {
    this._wanted = wanted;
    this._sync();
  }

  private _onModals = (): void => this._sync(true);

  private _sync(raise = false): void {
    const { element } = this;
    if (this._held || this.moving || !this._watch || !element.isConnected) return;
    const top = this._wanted ? this._watch.top() : null;
    if (top?.dialog === this.modal?.dialog) {
      if (raise && top) this._o.after(false);
      return;
    }
    const at = this.place ?? element;
    // Written in the modal itself; or in another shadow root, whose styles do not reach into the modal.
    const inside = top && (top.host.contains(at) || at.getRootNode() !== top.host.getRootNode());
    if (top && !inside) this._enter(top);
    else if (this.modal) this._return();
    else if (raise) this._o.after(false);
  }

  private _enter(modal: OpenModal): void {
    if (!this.place) this._leavePlace();
    this.modal = modal;
    this._move(this._into!, null);
  }

  private _leavePlace(): void {
    const { element } = this;
    const doc = element.ownerDocument as MorphDocument;
    const parent = element.parentNode!;
    const place = (this.place = doc.createComment(element.localName));
    standsFor.set(place, this);
    Node.prototype.insertBefore.call(parent, place, element);
    patchParent((this._parent = parent), this);
    const answer = (name: string, get: () => Node | null): void => {
      Object.defineProperty(element, name, { configurable: true, get });
    };
    answer('parentNode', () => real('parentNode', place));
    answer('nextSibling', () => neighbour('nextSibling', place));
    answer('previousSibling', () => neighbour('previousSibling', place));
    this._removals = new MutationObserver(() => this._checkPlace());
    this._removals.observe(place.getRootNode(), { childList: true, subtree: true });
    (doc[MORPH_KEY] ??= new Set()).add(this._back);
  }

  /** The application took the place away: what was there goes too. */
  private _checkPlace(): void {
    if (this.place && !this.place.isConnected && !this.moving) this._goWithPlace();
  }

  private _goWithPlace(): void {
    const { place, element } = this;
    if (!place) return;
    const parent = real<Node | null>('parentNode', place);
    const next = real<Node | null>('nextSibling', place);
    this._drop();
    // With its parent, which the application may keep and put back.
    if (parent) Node.prototype.insertBefore.call(parent, element, next);
    else element.remove();
  }

  /** The place stops standing for the element, wherever that is now. */
  private _forget(): void {
    const { place, element } = this;
    this.modal = null;
    this.place = null;
    if (!place) return;
    standsFor.delete(place);
    this._removals?.disconnect();
    this._removals = null;
    if (this._parent) unpatchParent(this._parent, this);
    this._parent = null;
    for (const name of ['parentNode', 'nextSibling', 'previousSibling']) delete (element as unknown as Record<string, unknown>)[name];
    (element.ownerDocument as MorphDocument)[MORPH_KEY]?.delete(this._back);
  }

  private _drop(): void {
    const { place } = this;
    this._forget();
    place?.remove();
  }

  private _leave(): void {
    this._drop();
    this._watch?.leave(this._onModals);
    this._watch = null;
  }

  private _return(): void {
    const place = this.place!;
    this.modal = null;
    this._move(real<Node>('parentNode', place), place);
    this._drop();
  }

  /** Back for a morph (see `before-morph.ts` for `hold`). */
  private readonly _back = (hold?: number): void => {
    const { place } = this;
    if (!place?.isConnected) return;
    this._held = true;
    this.modal = null;
    this._move(real<Node>('parentNode', place), real<Node | null>('nextSibling', place));
    this._forget();
    // In the middle of a morph the comment stays until that is over: whoever morphs may hold it as the next node.
    if (hold !== undefined) place.remove();
    const again = (): void => {
      this._held = false;
      place.remove();
      this._sync(true);
    };
    if (hold) setTimeout(again, hold);
    else queueMicrotask(again);
  };

  private _move(parent: Node, before: Node | null): void {
    const { element } = this;
    this._o.before();
    this.moving = true;
    const restore = keepState(element);
    try {
      const move = nativeMove();
      if (move && element.isConnected && parent.isConnected) move.call(parent, element, before);
      else Node.prototype.insertBefore.call(parent, element, before);
    } finally {
      this.moving = false;
    }
    this._o.after(true);
    restore();
  }
}
