import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { PartsController } from '../parts.js';
import { FOCUSABLE, RightClickDismiss, canTakeFocus, closeControlPressed, focusSuccessor, isFocusable, removeWithFocus } from '../dismiss.js';
import { TouchDismiss } from '../touch-dismiss.js';
import { msg, nameHost } from '../messages.js';
import { ModalGuest } from '../modal-guest.js';

const ANNOUNCER_HIDDEN =
  'position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;pointer-events:none';
const ANNOUNCER_CSS = `[data-void-announcer]{${ANNOUNCER_HIDDEN}}`;
type AnnouncerKind = 'polite' | 'assertive';

/**
 * An empty live region: `role="status"` for the polite one, `role="alert"` for the assertive one. Not atomic (both roles
 * are by default): each toast is an element of its own in it, and only the one that was added is spoken.
 */
function createAnnouncer(doc: Document, kind: AnnouncerKind): HTMLElement {
  const el = doc.createElement('div');
  el.setAttribute('data-void-announcer', kind);
  el.setAttribute('role', kind === 'polite' ? 'status' : 'alert');
  el.setAttribute('aria-live', kind);
  el.setAttribute('aria-atomic', 'false');
  return el;
}

let announcerStyles: CSSStyleSheet | undefined;

/** Gives `root` the visually-hidden rule of the announcers. A constructable stylesheet, because a policy without 'unsafe-inline' blocks a `<style>` element. */
function adoptAnnouncerStyles(root: ShadowRoot): void {
  try {
    announcerStyles ??= new CSSStyleSheet();
    if (!announcerStyles.cssRules.length) announcerStyles.replaceSync(ANNOUNCER_CSS);
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, announcerStyles];
  } catch {
    // An engine without constructable stylesheets (an old one, a test DOM).
    const style = root.ownerDocument.createElement('style');
    style.textContent = ANNOUNCER_CSS;
    root.append(style);
  }
}

/**
 * Temporary notification for action confirmations, error alerts, and copy-to-clipboard feedback.
 *
 * Its text is written as parts: an optional `<void-toast-title>`, the `<void-toast-description>`, an optional
 * `<void-toast-actions>` (buttons) and an optional `<void-toast-close>` wrapping the one control that dismisses
 * it (a `<button type="button" aria-label="Dismiss">`, left empty: the theme draws the x). The parts are never moved, so a toast a server rendered into the
 * container and one built by `toast()` are the same markup. Without a close part the toast cannot be dismissed by
 * the user (it still closes itself after `duration`).
 *
 * @fires {CustomEvent<{ reason: 'close-button' | 'context-menu' | 'swipe' | 'two-finger-tap' | 'timeout' | 'api' }>} void-close - The
 * toast is closing, by its close part, a right-click (`close-on-right-click`), a swipe (`close-on-swipe`), a two-finger
 * tap (`close-on-two-finger-tap`), its timer or `close()`; it removes itself afterwards. Does not bubble. Cancelable
 * except for `timeout` and `api`.
 */
export class VoidToast extends VoidElement {
  /**
   * Status colour: `default`, `error`, `warning`, `caution`, `success`, `info`, `notice` or `highlight`. `error` and `warning`
   * are announced assertively, the rest politely.
   */
  @property({ type: String, reflect: true })
  color: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight' = 'default';

  /**
   * Milliseconds before the toast closes itself. Defaults to 5000; 0 keeps it until dismissed. The timer
   * pauses while the pointer or focus is on the toast, and during a touch gesture that can close it.
   */
  @property({ type: Number })
  duration = 5000;

  /**
   * A right-click on the toast (or a long press, where the browser sends `contextmenu` for one) closes it instead of
   * opening the browser's menu. Off by default. Needs a `<void-toast-close>` part: a toast without one ignores it. The
   * browser's menu still opens on selected text of the toast and on its links, buttons and fields.
   */
  @property({ type: Boolean, reflect: true, attribute: 'close-on-right-click' })
  closeOnRightClick = false;
  /**
   * A one-finger swipe to the left or right on a touch screen closes the toast. Off by default. Needs a
   * `<void-toast-close>` part: a toast without one ignores it. A swipe that is too short, or whose `void-close` is
   * cancelled, puts it back. Scrolling up and down still works, and a mouse drag still selects text.
   */
  @property({ type: Boolean, reflect: true, attribute: 'close-on-swipe' })
  closeOnSwipe = false;
  /**
   * A short tap with two fingers on a touch screen closes the toast. Off by default. Needs a `<void-toast-close>` part:
   * a toast without one ignores it. A pinch or a drag with two fingers does nothing.
   */
  @property({ type: Boolean, reflect: true, attribute: 'close-on-two-finger-tap' })
  closeOnTwoFingerTap = false;

  protected readonly _parts = new PartsController(this, {
    tags: ['void-toast-title', 'void-toast-description', 'void-toast-actions', 'void-toast-close'],
    onChange: () => this._syncRole(),
  });

  protected readonly _rightClick = new RightClickDismiss(this, () => this._parts.one('void-toast-close'), () => this._close('context-menu'));

  protected readonly _touch = new TouchDismiss(this, {
    closePart: () => this._parts.one('void-toast-close'),
    close: reason => this._close(reason),
    onHold: held => this._onHold(held),
  });

  private _timer: ReturnType<typeof setTimeout> | undefined;
  private _remaining = 0;
  private _timerStart = 0;
  private _hovered = false;
  private _focused = false;
  private _touched = false;

  connectedCallback() {
    super.connectedCallback();
    if (this._moving) {
      // Its container was moved by taking it out and putting it in: the timer goes on. A pointer on it enters it again.
      this._hovered = false;
      this._focused = false;
      this._touched = false;
      this._resume();
      return;
    }
    this._syncRole();
    this.addEventListener('mouseenter', this._onEnter);
    this.addEventListener('mouseleave', this._onLeave);
    this.addEventListener('focusin', this._onFocusIn);
    this.addEventListener('focusout', this._onFocusOut);
    this.addEventListener('click', this._onClick);
    this._hovered = false;
    this._focused = false;
    this._touched = false;
    if (this.duration > 0) {
      this._remaining = this.duration;
      this._startTimer();
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    if (!this._moving) this.teardown();
  }

  /** The container is being moved into a modal or back (`modal-guest.ts`), and this toast with it. */
  private get _moving(): boolean {
    // Not `instanceof`: a toast in the page's markup is upgraded before the class of the container exists.
    return (this.parentElement as Partial<VoidToastContainer> | null)?.moving === true;
  }

  /** @internal Ends the timer and the listeners. */
  teardown(): void {
    clearTimeout(this._timer);
    this._timer = undefined;
    this.removeEventListener('mouseenter', this._onEnter);
    this.removeEventListener('mouseleave', this._onLeave);
    this.removeEventListener('focusin', this._onFocusIn);
    this.removeEventListener('focusout', this._onFocusOut);
    this.removeEventListener('click', this._onClick);
  }

  /**
   * The toast is a plain group, reachable by a screen reader but not a live region itself: a live region inserted
   * together with its text is commonly not announced. The container announces it instead, through its own
   * announcer elements, which exist before any toast does.
   */
  private _syncRole(): void {
    this.setHostAttribute('role', 'group');
    // The title names the group (the message when there is no title), unless the author named the toast.
    const named = this._parts.one('void-toast-title') ?? this._parts.one('void-toast-description');
    const current = this.getAttribute('aria-labelledby');
    const ours = this._labelledBy !== null && current === this._labelledBy;
    if (named && !this.hasAttribute('aria-label') && (current === null || ours)) {
      this._labelledBy = this._parts.id(named, named.localName);
      this.setHostAttribute('aria-labelledby', this._labelledBy);
    } else if (ours) {
      this._labelledBy = null;
      this.setHostAttribute('aria-labelledby', null);
    }
  }

  /** The `aria-labelledby` this toast wrote itself, so an author's own name is never replaced. */
  private _labelledBy: string | null = null;

  /** What a screen reader should say for this toast: its title, then its message (or, without parts, its text). */
  announcement(): string {
    const text = (el: Element | null | undefined): string => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const title = text(this._parts.one('void-toast-title'));
    const description = text(this._parts.one('void-toast-description'));
    if (title || description) return [title, description].filter(Boolean).join('. ');
    const clone = this.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('void-toast-close, void-toast-actions').forEach(n => n.remove());
    return text(clone);
  }

  private _startTimer(): void {
    this._timerStart = Date.now();
    this._timer = setTimeout(() => this._close('timeout'), this._remaining);
  }

  private _pause(): void {
    if (this._timer === undefined) return;
    clearTimeout(this._timer);
    this._timer = undefined;
    this._remaining = Math.max(0, this._remaining - (Date.now() - this._timerStart));
  }

  private _resume(): void {
    if (this._hovered || this._focused || this._touched || this._timer !== undefined || this.duration <= 0) return;
    this._startTimer();
  }

  private _onEnter = (): void => { this._hovered = true; this._pause(); };
  private _onLeave = (): void => { this._hovered = false; this._resume(); };
  private _onHold(held: boolean): void {
    this._touched = held;
    if (held) this._pause();
    else if (this.isConnected) this._resume();
  }
  private _onFocusIn = (): void => { this._focused = true; this._pause(); };
  private _onFocusOut = (e: FocusEvent): void => {
    if (e.relatedTarget instanceof Node && this.contains(e.relatedTarget)) return;
    this._focused = false;
    this._resume();
  };

  private _onClick = (e: Event): void => {
    if (!closeControlPressed(this._parts.one('void-toast-close'), e)) return;
    this._close('close-button');
  };

  /** Closes the toast: fires `void-close` (reason `api`) and removes it. */
  close(): void {
    this._close('api');
  }

  /** Fires `void-close`; a listener may cancel a close the user asked for (the close part, a right-click, a touch gesture), which keeps the toast. */
  private _close(reason: 'close-button' | 'context-menu' | 'swipe' | 'two-finger-tap' | 'timeout' | 'api') {
    const cancelable = reason !== 'timeout' && reason !== 'api';
    const go = this.dispatchEvent(new CustomEvent('void-close', { bubbles: false, cancelable, detail: { reason } }));
    if (!go) return;
    const container = this.parentElement instanceof VoidToastContainer ? this.parentElement : null;
    removeWithFocus(this, () => container?.focusAfter(this) ?? focusSuccessor(this));
    if (cancelable) container?.keepFocusInModal();
  }
}

if (!customElements.get('void-toast')) {
  customElements.define('void-toast', VoidToast);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-toast': VoidToast;
  }
}

/**
 * Container that manages toast positioning and provides a static show() helper for programmatic toast display.
 *
 * While it holds toasts it is shown in the top layer (a `popover="manual"`), so toasts are never clipped or buried by
 * the page's stacking contexts.
 *
 * Toasts can be used while a modal is open (a dialog, a drawer, a lightbox, or a `<dialog>` you opened with
 * `showModal()`), whether they were there before it or came after. Everything outside a modal is inert, so as long as
 * the container holds toasts it is a child of the modal on top, and it goes back to its place when that closes.
 * `parentNode` still answers with its place, and a framework or a morph can change the toasts or remove the container
 * as if it were there; `parentElement` and `closest()` see the modal, and events of the toasts bubble through it. A
 * press on a toast is not a press outside the modal, Escape closes the modal, and Tab reaches the toasts after the
 * modal's own controls. A container with `placement="inline"` is a part of the page and stays there, as does one in a
 * shadow root the modal is not in.
 *
 * When a toast that holds focus closes, focus moves to the next toast, or after the last one back to the control the
 * user came from.
 */
export class VoidToastContainer extends VoidElement {
  /** Where the container sits. The corner and centre values overlay the page at a fixed position; `inline` keeps the container in normal flow so toasts push content instead of covering it. */
  @property({ type: String, reflect: true })
  placement: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left' | 'top-center' | 'bottom-center' | 'inline' = 'bottom-right';

  private _observer: MutationObserver | null = null;
  /** The toasts still to be spoken, in order, with the announcer that was made ready for them. */
  private _waiting = new Map<AnnouncerKind, { toasts: VoidToast[]; region: HTMLElement; timer: ReturnType<typeof setTimeout> }>();
  /** The messages now in an announcer, each with the timer that takes it out. */
  private _spoken = new Map<HTMLElement, ReturnType<typeof setTimeout>>();
  /** The element outside the container that had focus last before a toast took it, and its id (a morph may replace it). */
  private _origin: HTMLElement | null = null;
  private _originId = '';
  /** Takes the container into the modal on top and back. */
  private readonly _guest = new ModalGuest(this, {
    before: () => this._hush(),
    after: moved => {
      this._raise();
      if (moved) for (const kind of [...this._waiting.keys()]) this._wait(kind);
    },
  });

  /** @internal Whether it is on its way into a modal or back, and not being removed or added. */
  get moving(): boolean {
    return this._guest.moving;
  }

  connectedCallback() {
    super.connectedCallback();
    if (!this._guest.connected()) return;
    this.addEventListener('focusin', this._onFocusIn);
    this.addEventListener('pointerdown', this._onPointerDown);
    this.setHostAttribute('role', 'region');
    this._name();
    // Neither the toasts nor the container are live regions: the two announcers below speak for them.
    if (typeof this.showPopover === 'function') this.setHostAttribute('popover', 'manual');
    this._ensureAnnouncers();
    this._observer ??= new MutationObserver(records => {
      this._syncShown(records.some(r => r.addedNodes.length > 0));
      for (const r of records) {
        for (const n of r.addedNodes) if (n instanceof VoidToast) this._announce(n);
      }
    });
    this._observer.observe(this, { childList: true });
    this._syncShown(true);
    for (const toast of this.querySelectorAll(':scope > void-toast')) this._announce(toast as VoidToast);
  }

  private _name(): void {
    nameHost(this, msg(this, 'toast.region'), (n, v) => this.setHostAttribute(n, v));
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    this._name();
    if (changed.has('placement')) this._syncShown(false);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    const gone = (): void => {
      this._teardown();
      for (const toast of this.querySelectorAll<VoidToast>(':scope > void-toast')) toast.teardown();
    };
    if (this._guest.disconnected(gone)) this._teardown();
  }

  override connectedMoveCallback(): void {
    super.connectedMoveCallback();
    this._guest.moved();
  }

  private _teardown(): void {
    this._observer?.disconnect();
    this.removeEventListener('focusin', this._onFocusIn);
    this.removeEventListener('pointerdown', this._onPointerDown);
    const waiting = [...this._waiting.values()];
    this._waiting.clear();
    for (const { region, timer } of waiting) {
      clearTimeout(timer);
      this._release(region);
    }
    for (const message of [...this._spoken.keys()]) this._forget(message);
  }

  private _onFocusIn = (e: FocusEvent): void => this._cameFrom(e.relatedTarget);
  // Safari does not focus a button that is clicked, and takes the focus off the control that had it.
  private _onPointerDown = (): void => this._cameFrom(this.ownerDocument.activeElement);

  private _cameFrom(from: EventTarget | null): void {
    if (!(from instanceof HTMLElement) || from === this.ownerDocument.body || this.contains(from)) return;
    this._origin = from;
    this._originId = from.id;
  }

  /**
   * Where focus goes when `toast`, which holds it, closes: the next toast that can take it, else the one before, else
   * the control the user came from; `null` when that is gone too.
   * @internal
   */
  focusAfter(toast: VoidToast): HTMLElement | null {
    const all = Array.from(this.querySelectorAll<VoidToast>(':scope > void-toast'));
    const at = all.indexOf(toast);
    for (const other of [...all.slice(at + 1), ...all.slice(0, at).reverse()]) {
      const control = Array.from(other.querySelectorAll<HTMLElement>(FOCUSABLE)).find(isFocusable);
      if (control) return control;
    }
    return this._cameFromNow();
  }

  /** The control the user came from, if it can take focus: with a modal open, only one that is in it. */
  private _cameFromNow(): HTMLElement | null {
    const origin = this._origin?.isConnected || !this._originId ? this._origin : this.ownerDocument.getElementById(this._originId);
    const { modal } = this._guest;
    if (!origin || (modal && !modal.host.contains(origin))) return null;
    if (canTakeFocus(origin)) return origin;
    // The close button of a dialog is in its shadow root: from here the focus seemed to be on the dialog itself.
    const inner = Array.from(origin.shadowRoot?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    return inner.find(isFocusable) ?? null;
  }

  /**
   * The user closed a toast over a modal. Safari gives a pressed button no focus but takes it off the field that had
   * it, so the toast held none to hand on: the modal gets it back.
   * @internal
   */
  keepFocusInModal(): void {
    const active = this.ownerDocument.activeElement;
    if (this._guest.modal && (!active || active === this.ownerDocument.body)) this._cameFromNow()?.focus();
  }

  /**
   * Two persistent, visually hidden live regions that exist from the container's connection: a polite one
   * (`role="status"`) and an assertive one (`role="alert"`). A screen reader announces text that changes inside a
   * region it already knows, so a toast's words are written here after the toast is in, never together with it.
   */
  private _ensureAnnouncers(): void {
    // They live in a shadow root, so a server morph or a snapshot restore of the light DOM never removes or
    // duplicates them; the toasts are slotted through.
    const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
    if (root.querySelector('slot')) return;
    const doc = this.ownerDocument;
    // A constructable stylesheet, not a `<style>` element: a Content Security Policy without 'unsafe-inline' blocks the latter.
    adoptAnnouncerStyles(root);
    root.append(createAnnouncer(doc, 'polite'), createAnnouncer(doc, 'assertive'));
    root.append(doc.createElement('slot'));
  }

  /**
   * The announcer to write in: the container's own, which is in the modal on top with it. A container that stays
   * outside is inert, and a live region there says nothing, so its text goes into one inside the native `<dialog>`.
   * It is created when first needed.
   */
  private _region(kind: AnnouncerKind): HTMLElement | null {
    const modal = this._guest.top();
    if (!modal || modal.host.contains(this)) {
      return this.shadowRoot?.querySelector<HTMLElement>(`[data-void-announcer="${kind}"]`) ?? null;
    }
    let region = modal.dialog.querySelector<HTMLElement>(`:scope > [data-void-announcer="${kind}"]`);
    if (!region) {
      region = createAnnouncer(this.ownerDocument, kind);
      // Through the CSSOM, which a Content Security Policy allows; the container's rule does not reach in here.
      region.style.cssText = `${ANNOUNCER_HIDDEN};top:0;left:0`; // style-ok: hides it, draws nothing
      modal.dialog.append(region);
    }
    return region;
  }

  /** Takes an announcer nothing uses any more out of a `<dialog>` the author wrote; the others stay, empty. */
  private _release(region: HTMLElement): void {
    if (region.childElementCount || region.getRootNode() instanceof ShadowRoot) return;
    for (const w of this._waiting.values()) if (w.region === region) return;
    region.remove();
  }

  /** Takes a message out of its announcer. */
  private _forget(message: HTMLElement): void {
    clearTimeout(this._spoken.get(message));
    this._spoken.delete(message);
    const region = message.parentElement;
    message.remove();
    if (region) this._release(region);
  }

  /** Before a move: takes out what was said, or a screen reader might say it again, and lets what waits wait anew. */
  private _hush(): void {
    for (const message of [...this._spoken.keys()]) this._forget(message);
    for (const { timer } of this._waiting.values()) clearTimeout(timer);
  }

  /** After a move: what waited and is still here waits anew. For a toast that has closed, no announcer is made in a modal. */
  private _wait(kind: AnnouncerKind): void {
    const { toasts, region } = this._waiting.get(kind)!;
    const here = toasts.filter(t => t.parentElement === this);
    this._waiting.delete(kind);
    if (here.length) this._schedule(kind, here);
    else this._release(region);
  }

  /** Queues a toast for the matching announcer. It is written on a later task, with the others that wait by then. */
  private _announce(toast: VoidToast): void {
    const kind = toast.color === 'error' || toast.color === 'warning' ? 'assertive' : 'polite';
    const waiting = this._waiting.get(kind);
    if (!waiting) this._schedule(kind, [toast]);
    else if (!waiting.toasts.includes(toast)) waiting.toasts.push(toast);
  }

  /** Makes the announcer ready now and writes the toasts a moment later: a region is only heard once a screen reader knows it. */
  private _schedule(kind: AnnouncerKind, toasts: VoidToast[]): void {
    const region = this._region(kind);
    if (region) this._waiting.set(kind, { toasts, region, timer: setTimeout(() => this._speak(kind), 150) });
  }

  /** Adds each waiting toast that is still here to the announcer, after what is there: that may still be being spoken. */
  private _speak(kind: AnnouncerKind): void {
    const { toasts, region } = this._waiting.get(kind)!;
    this._waiting.delete(kind);
    const here = toasts.filter(t => t.isConnected && t.parentElement === this);
    if (here.length && region !== this._region(kind)) {
      // A modal opened or closed meanwhile (a dialog that saves, closes and shows a toast).
      this._schedule(kind, here);
    } else {
      for (const toast of here) {
        const message = this.ownerDocument.createElement('div');
        message.textContent = toast.announcement();
        region.append(message);
        // Spoken by then; do not leave a stale copy of the message for a reader to find later.
        this._spoken.set(message, setTimeout(() => this._forget(message), 5000));
      }
    }
    this._release(region);
  }

  /** Shown while it holds a toast, in the modal on top when there is one; raised to the top of the top layer when one is added. */
  private _syncShown(added: boolean): void {
    if (!this.isConnected) return;
    const has = !!this.querySelector(':scope > void-toast');
    if (!has) {
      this._origin = null;
      this._originId = '';
    }
    this._guest.sync(has && this.placement !== 'inline');
    this._raise(added);
  }

  /** Shows it, or hides it when it is empty. With a modal open it is shown anew, which moves it above that. */
  private _raise(again = true): void {
    if (typeof this.showPopover !== 'function' || !this.isConnected) return;
    const has = !!this.querySelector(':scope > void-toast');
    // A strip in the page stays below the modal, like the page: above it, it could be seen and not pressed.
    const top = this.placement === 'inline' ? this._guest.top() : null;
    if (has && top && !top.host.contains(this)) return;
    try {
      const shown = this.matches(':popover-open');
      if (shown && (!has || (again && this._guest.top()))) this.hidePopover();
      if (has && !this.matches(':popover-open')) this.showPopover();
    } catch {
      // Not a popover in this engine, or disconnected meanwhile.
    }
  }

  /**
   * Shows a toast built from `options` and returns it. The toast it builds is the markup an author would write:
   * `<void-toast><void-toast-title>`, `<void-toast-description>`, `<void-toast-actions>` and `<void-toast-close>`
   * parts, all plain elements (text goes in as text, never as HTML).
   */
  static show(options: ToastOptions): VoidToast {
    let container = document.querySelector('void-toast-container') as VoidToastContainer | null;
    if (!container) {
      container = document.createElement('void-toast-container') as VoidToastContainer;
      document.body.appendChild(container);
    }
    const toast = buildToast(options);
    container.appendChild(toast);
    return toast;
  }
}

/** One button of the actions part of a toast built by {@link toast}. */
export interface ToastAction {
  /** Text of the button. */
  label: string;
  /** Called when the button is pressed, with the event and the toast. The toast stays open; call `toast.close()` to close it. */
  onClick?: (event: MouseEvent, toast: VoidToast) => void;
}

/** Options for {@link toast}: each one becomes a part of the toast, or an attribute of it. */
export interface ToastOptions {
  /** Text of the `<void-toast-description>` part: the message. */
  description: string;
  /** Text of the optional `<void-toast-title>` part, shown above the message. */
  title?: string;
  /** Buttons for the optional `<void-toast-actions>` part. */
  actions?: ToastAction[];
  /** The `color` attribute. */
  color?: VoidToast['color'];
  /** The `duration` attribute: milliseconds before the toast closes itself; 0 keeps it until dismissed. */
  duration?: number;
  /** Write the `<void-toast-close>` part with its button. On by default; `false` leaves it out. */
  dismissable?: boolean;
  /** The `close-on-right-click` attribute: a right-click on the toast closes it. Off by default; needs the close part. */
  closeOnRightClick?: boolean;
  /** The `close-on-swipe` attribute: a touch swipe to the left or right closes the toast. Off by default; needs the close part. */
  closeOnSwipe?: boolean;
  /** The `close-on-two-finger-tap` attribute: a tap with two fingers closes the toast. Off by default; needs the close part. */
  closeOnTwoFingerTap?: boolean;
}

/** Builds a detached `<void-toast>` with the parts an author would write. */
function buildToast(options: ToastOptions): VoidToast {
  const toast = document.createElement('void-toast') as VoidToast;
  if (options.color !== undefined) toast.color = options.color;
  if (options.duration !== undefined) toast.duration = options.duration;
  if (options.closeOnRightClick) toast.closeOnRightClick = true;
  if (options.closeOnSwipe) toast.closeOnSwipe = true;
  if (options.closeOnTwoFingerTap) toast.closeOnTwoFingerTap = true;
  const part = (tag: string, text?: string): HTMLElement => {
    const el = document.createElement(`void-toast-${tag}`);
    if (text !== undefined) el.textContent = text;
    return el;
  };
  if (options.title) toast.append(part('title', options.title));
  toast.append(part('description', options.description));
  if (options.actions?.length) {
    const actions = part('actions');
    for (const action of options.actions) {
      const button = document.createElement('void-button');
      button.setAttribute('size', 'sm');
      button.textContent = action.label;
      button.addEventListener('click', event => action.onClick?.(event as MouseEvent, toast));
      actions.append(button);
    }
    toast.append(actions);
  }
  if (options.dismissable !== false) {
    const close = part('close');
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', msg(document.querySelector('void-toast-container') ?? document.documentElement, 'dismiss'));
    // The class tells the theme, which draws the x itself, that this character is ours and not an author's.
    button.className = 'void-toast-dismiss';
    button.textContent = '×';
    close.append(button);
    toast.append(close);
  }
  return toast;
}

/**
 * Show a toast. Finds the page's `<void-toast-container>` (creating one at the
 * default position when there is none) and returns the new `<void-toast>`.
 * Same as `VoidToastContainer.show`, importable as a plain function:
 * `import { toast } from '@voidable/ui'`.
 */
export function toast(options: ToastOptions): VoidToast {
  return VoidToastContainer.show(options);
}

if (!customElements.get('void-toast-container')) {
  customElements.define('void-toast-container', VoidToastContainer);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-toast-container': VoidToastContainer;
  }
}
