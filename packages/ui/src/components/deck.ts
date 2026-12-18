import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';

const ITEM = 'void-deck-item';

/** Which way a deck moved: toward a later item (`forward`) or an earlier one (`backward`). */
export type DeckDirection = 'forward' | 'backward';

/** The detail of `void-change` on a `<void-deck>`. */
export interface DeckChangeDetail {
  /** The `name` of the item now shown. */
  value: string;
  /** The `name` of the item shown before. */
  previous: string;
  direction: DeckDirection;
}

/** What can take the focus inside an element marked `autofocus`. */
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/** Longest a transition may take before the deck settles it anyway (a background tab, a cancelled animation). */
const FALLBACK_SLACK_MS = 120;

/** Largest of the comma-separated CSS times in `list`, in milliseconds. */
function longestTime(list: string): number {
  let max = 0;
  for (const part of list.split(',')) {
    const t = part.trim();
    const n = parseFloat(t);
    if (!Number.isFinite(n)) continue;
    max = Math.max(max, t.endsWith('ms') ? n : n * 1000);
  }
  return max;
}

/** The animation an element runs: its names and its duration plus delay in milliseconds (0 when it runs none). */
function animationOf(el: Element): { names: string[]; time: number } {
  const cs = getComputedStyle(el);
  const names = (cs.animationName || 'none').split(',').map(n => n.trim()).filter(n => n && n !== 'none');
  if (!names.length) return { names, time: 0 };
  return { names, time: longestTime(cs.animationDuration) + Math.max(0, longestTime(cs.animationDelay)) };
}

/**
 * A stage that shows one of its `<void-deck-item>`s at a time and moves between them with a short directional
 * transition: the steps of a guided flow, the beats of an onboarding, the screens of a wizard.
 *
 * `value` is the `name` of the item shown. Change it and the deck goes straight from the current item to that one
 * (no item in between is shown), gliding forward when the target comes later in the document and backward when it
 * comes earlier; set `direction` to say which way for a branch or a recovery step. Every item stays in the page:
 * the ones not shown are `hidden`, `inert` and `aria-hidden`, so what a user typed into an earlier step is still
 * there on Back. The item that leaves is `inert` from the moment the transition starts. If the item that comes in
 * holds an element with `autofocus`, it gets the focus (without scrolling). The deck binds no keys.
 *
 * The motion is the theme's (`--void-duration-stage`, `--void-ease-emphasized`); under `prefers-reduced-motion`,
 * with `data-anim-speed="off"` or with no theme the deck cuts from one item to the next at once. Changing `value`
 * again during a transition ends it and starts the new one: the latest value wins.
 *
 * @fires {CustomEvent<{ value: string; previous: string; direction: 'forward' | 'backward' }>} void-change - The item
 *   shown changed (not on first render). Bubbles.
 */
export class VoidDeck extends VoidElement {
  /**
   * The `name` of the `<void-deck-item>` shown. Empty: the item marked `active`, or else the first, is shown and
   * its `name` is written here.
   */
  @property({ type: String, reflect: true }) value = '';

  /**
   * Which way the next transition moves. `auto` (default): `forward` when the new item comes after the current one
   * in the document, `backward` when it comes before.
   */
  @property({ type: String, reflect: true }) direction: 'auto' | 'forward' | 'backward' = 'auto';

  /** The item shown (or entering); null before the first sync. */
  private _current: VoidDeckItem | null = null;
  /** Bumped by every transition and settle; a callback from an older one does nothing. */
  private _generation = 0;
  /** Undoes the listener and timer of the transition in flight. */
  private _cleanup: (() => void) | null = null;
  private _queued = false;

  connectedCallback(): void {
    super.connectedCallback();
    this._queueSync();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    // A transition cut short by a removal ends where it was going, so a deck moved elsewhere comes back at rest.
    const moving = !!this._cleanup;
    this._finish();
    if (moving) for (const item of this.items()) item._settle(item === this._current);
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    if (changed.has('value')) this._sync(true);
  }

  protected override morphedCallback(): void {
    this._queueSync();
  }

  /** The `<void-deck-item>`s directly inside this deck, in document order (not those of a nested deck). */
  items(): VoidDeckItem[] {
    return Array.from(this.children).filter((el): el is VoidDeckItem => el instanceof VoidDeckItem);
  }

  /** @internal An item was added, removed or renamed: re-apply once per microtask, without motion. */
  _queueSync(): void {
    if (this._queued) return;
    this._queued = true;
    queueMicrotask(() => {
      this._queued = false;
      if (this.isConnected) this._sync(false);
    });
  }

  /** The item `value` names; without a match, the one marked `active`, or else the first. */
  private _resolve(items: VoidDeckItem[]): VoidDeckItem | null {
    if (this.value) {
      const named = items.find(i => i.name === this.value);
      if (named) return named;
    }
    return items.find(i => i.hasAttribute('active')) ?? items[0] ?? null;
  }

  /**
   * Brings the items in line with `value`. With `animate`, a change of the item shown after the first sync is a
   * transition (and fires `void-change`); otherwise it is an instant cut.
   */
  private _sync(animate: boolean): void {
    const items = this.items();
    for (const item of items) item._deck = this;
    const target = this._resolve(items);
    if (!target) {
      this._finish();
      this._current = null;
      return;
    }
    if (!this.value && target.name) this.value = target.name;

    const previous = this._current && items.includes(this._current) ? this._current : null;
    if (target === previous) {
      // Nothing moves; an item added or removed meanwhile is put in its place, the transition in flight goes on.
      for (const item of items) if (item !== target && !item.hasAttribute('motion')) item._settle(false);
      if (!this._cleanup) target._settle(true);
      return;
    }

    if (!animate || !previous) {
      this._finish();
      this._current = target;
      for (const item of items) item._settle(item === target);
      return;
    }

    const direction = this._direction(items, previous, target);
    this._transition(items, previous, target, direction);
    this.dispatchEvent(
      new CustomEvent<DeckChangeDetail>('void-change', {
        bubbles: true,
        composed: true,
        detail: { value: this.value, previous: previous.name, direction },
      }),
    );
  }

  private _direction(items: VoidDeckItem[], from: VoidDeckItem, to: VoidDeckItem): DeckDirection {
    if (this.direction === 'forward' || this.direction === 'backward') return this.direction;
    return items.indexOf(to) >= items.indexOf(from) ? 'forward' : 'backward';
  }

  /** Ends the transition in flight (its listener and timer); leaves the items as they are. */
  private _finish(): void {
    this._generation++;
    this._cleanup?.();
    this._cleanup = null;
  }

  private _transition(items: VoidDeckItem[], leaving: VoidDeckItem, entering: VoidDeckItem, direction: DeckDirection): void {
    this._finish();
    const generation = this._generation;
    this._current = entering;
    const focusWasInside = leaving.contains(document.activeElement);

    // Everything but the two items of this transition goes away at once (an item still leaving from the last one).
    for (const item of items) if (item !== leaving && item !== entering) item._settle(false);
    leaving._leave(direction);
    entering._enter(direction);

    const enterAnimation = animationOf(entering);
    const leaveAnimation = animationOf(leaving);
    const enterTime = enterAnimation.time;
    const leaveTime = leaveAnimation.time;
    this._focusIn(entering, focusWasInside);

    if (enterTime <= 0 && leaveTime <= 0) {
      // Reduced motion, data-anim-speed="off" or no theme: a cut.
      leaving._settle(false);
      entering._settle(true);
      return;
    }

    let leaveDone = leaveTime <= 0;
    let enterDone = enterTime <= 0;
    if (leaveDone) leaving._settle(false);
    if (enterDone) entering._settle(true);

    const settleAll = (): void => {
      if (generation !== this._generation) return;
      this._cleanup?.();
      this._cleanup = null;
      if (!leaveDone) leaving._settle(false);
      if (!enterDone) entering._settle(true);
    };
    // Only the end of the animation each item runs now: an engine may report the end or cancellation of the one a
    // previous transition started (WebKit does, late) after this one began.
    const onEnd = (e: AnimationEvent): void => {
      if (generation !== this._generation) return;
      if (e.target === leaving && !leaveDone && leaveAnimation.names.includes(e.animationName)) {
        leaveDone = true;
        leaving._settle(false);
      } else if (e.target === entering && !enterDone && enterAnimation.names.includes(e.animationName)) {
        enterDone = true;
        entering._settle(true);
      } else return;
      if (leaveDone && enterDone) settleAll();
    };
    const timer = setTimeout(settleAll, Math.max(enterTime, leaveTime) + FALLBACK_SLACK_MS);
    this.addEventListener('animationend', onEnd);
    this._cleanup = () => {
      clearTimeout(timer);
      this.removeEventListener('animationend', onEnd);
    };
  }

  /** Focuses the `[autofocus]` of the item that came in; else, if focus was in the item that left, the item itself. */
  private _focusIn(item: VoidDeckItem, focusWasInside: boolean): void {
    const auto = Array.from(item.querySelectorAll<HTMLElement>('[autofocus]:not([disabled])')).find(
      el => el.closest(ITEM) === item,
    );
    if (auto) {
      // Lay the item out first: WebKit scrolls to an element focused while its layout is pending, preventScroll or not.
      void item.offsetHeight;
      auto.focus({ preventScroll: true });
      // A Voidable control whose host is not focusable (`<void-button autofocus>`) passes it to the control inside.
      if (!auto.contains(document.activeElement)) auto.querySelector<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true });
      if (auto.contains(document.activeElement)) return;
    }
    if (focusWasInside) item._focusSelf();
  }
}

/**
 * One item of a `<void-deck>`: a step, a beat or a screen. Write its content as usual; the deck shows it while the
 * deck's `value` is its `name`.
 */
export class VoidDeckItem extends VoidElement {
  /** The key of the item: the deck's `value` while it is shown. */
  @property({ type: String, reflect: true }) name = '';

  /**
   * Written by the deck on the item shown. Write it in server markup on the item to show first (the same as the
   * deck's `value`); it also shows that item before the script loads.
   */
  @property({ type: Boolean, reflect: true }) active = false;

  /** @internal The deck this item belongs to (its parent). */
  _deck: VoidDeck | null = null;

  connectedCallback(): void {
    super.connectedCallback();
    const parent = this.parentElement;
    this._deck = parent instanceof VoidDeck ? parent : null;
    this._deck?._queueSync();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._deck?._queueSync();
    this._deck = null;
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    if (changed.has('name') && changed.get('name') !== undefined) this._deck?._queueSync();
  }

  /** @internal The resting state: shown, or hidden, inert and out of the accessibility tree. */
  _settle(shown: boolean): void {
    this.setHostAttribute('motion', null);
    this.setHostAttribute('hidden', !shown);
    this.setHostAttribute('inert', !shown);
    this.setHostAttribute('aria-hidden', shown ? null : 'true');
    if (this.active !== shown) this.active = shown;
    this.toggleAttribute('active', shown);
  }

  /** @internal Starts leaving: still drawn, but inert and hidden from assistive technology at once. */
  _leave(direction: DeckDirection): void {
    if (this.active) this.active = false;
    this.toggleAttribute('active', false);
    this.setHostAttribute('hidden', null);
    this.setHostAttribute('inert', true);
    this.setHostAttribute('aria-hidden', 'true');
    this._restart(`leave-${direction}`);
  }

  /** @internal Starts entering: shown and usable at once, drawn moving in. */
  _enter(direction: DeckDirection): void {
    this.active = true;
    this.toggleAttribute('active', true);
    this.setHostAttribute('hidden', null);
    this.setHostAttribute('inert', null);
    this.setHostAttribute('aria-hidden', null);
    this._restart(`enter-${direction}`);
  }

  /** Writes `motion`; the same value again starts its animation over. */
  private _restart(motion: string): void {
    if (this.getAttribute('motion') === motion) {
      this.setHostAttribute('motion', null);
      void this.offsetWidth;
    }
    this.setHostAttribute('motion', motion);
  }

  /** @internal Takes the focus that was in the item that left, so it does not fall to the page. */
  _focusSelf(): void {
    if (!this.hasAttribute('tabindex')) this.setHostAttribute('tabindex', '-1');
    // Lay the item out first: WebKit scrolls to an element focused while its layout is pending, preventScroll or not.
    void this.offsetHeight;
    this.focus({ preventScroll: true });
  }
}

if (!customElements.get('void-deck-item')) {
  customElements.define('void-deck-item', VoidDeckItem);
}
if (!customElements.get('void-deck')) {
  customElements.define('void-deck', VoidDeck);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-deck': VoidDeck;
    'void-deck-item': VoidDeckItem;
  }
}
