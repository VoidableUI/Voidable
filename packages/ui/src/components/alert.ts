import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { PartsController } from '../parts.js';
import { RightClickDismiss, closeControlPressed, removeWithFocus } from '../dismiss.js';
import { TouchDismiss } from '../touch-dismiss.js';

/**
 * Inline contextual message for form validation feedback, permission warnings, and system status notices.
 *
 * Its role follows the colour: `error` and `warning` are `role="alert"` (announced at once, interrupting), every
 * other colour is `role="status"` (announced politely). A role you write on it is kept.
 *
 * Its text is written as parts: an optional `<void-alert-title>`, the `<void-alert-description>`, an optional
 * `<void-alert-actions>` (buttons or links such as Retry, small by default, below the text at the trailing edge) and an optional
 * `<void-alert-close>`. The parts are never moved. The close part wraps the one control the author writes (a
 * `<button type="button" aria-label="Dismiss">`, left empty: the theme draws the x); pressing it fires `void-close` and, unless that is cancelled, removes the alert (focus inside
 * it moves on to the next focusable element). Without a close part the alert cannot be dismissed.
 *
 * @fires {CustomEvent<{ reason: 'close-button' | 'context-menu' | 'swipe' | 'two-finger-tap' }>} void-close - The close
 *   control was pressed, or the alert was right-clicked (`close-on-right-click`), swiped (`close-on-swipe`) or tapped
 *   with two fingers (`close-on-two-finger-tap`). Cancelable: `preventDefault()` keeps the alert;
 *   otherwise it removes itself afterwards. Does not bubble.
 */
export class VoidAlert extends VoidElement {
  /**
   * Status colour of the message: `default`, `error`, `warning`, `caution`, `success`, `info`,
   * `notice` or `highlight`. Pick the one that matches the meaning (error for a failure, success for a confirmation).
   */
  @property({ type: String, reflect: true }) color: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight' = 'default';
  /**
   * `subtle` (default) tints the background; `filled` fills it with the status colour for a louder
   * message.
   */
  @property({ type: String, reflect: true }) variant: 'subtle' | 'filled' = 'subtle';
  /**
   * Draws no warning sign. The theme puts one at the start of a `warning`, `caution` or `error` alert, so that it is
   * recognised without its colour; the other colours have none. For a small box, or an alert with an icon of its own.
   */
  @property({ type: Boolean, reflect: true, attribute: 'hide-icon' })
  hideIcon = false;
  /**
   * A right-click on the alert (or a long press, where the browser sends `contextmenu` for one) closes it instead of
   * opening the browser's menu. Off by default. Needs a `<void-alert-close>` part: an alert without one ignores it. The
   * browser's menu still opens on selected text of the alert and on its links, buttons and fields.
   */
  @property({ type: Boolean, reflect: true, attribute: 'close-on-right-click' })
  closeOnRightClick = false;
  /**
   * A one-finger swipe to the left or right on a touch screen closes the alert. Off by default. Needs a
   * `<void-alert-close>` part: an alert without one ignores it. A swipe that is too short, or whose `void-close` is
   * cancelled, puts it back. Scrolling up and down still works, and a mouse drag still selects text.
   */
  @property({ type: Boolean, reflect: true, attribute: 'close-on-swipe' })
  closeOnSwipe = false;
  /**
   * A short tap with two fingers on a touch screen closes the alert. Off by default. Needs a `<void-alert-close>` part:
   * an alert without one ignores it. A pinch or a drag with two fingers does nothing.
   */
  @property({ type: Boolean, reflect: true, attribute: 'close-on-two-finger-tap' })
  closeOnTwoFingerTap = false;

  protected readonly _parts = new PartsController(this, {
    tags: ['void-alert-title', 'void-alert-description', 'void-alert-actions', 'void-alert-close'],
    onChange: () => undefined,
  });

  protected readonly _rightClick = new RightClickDismiss(this, () => this._parts.one('void-alert-close'), () => this._close('context-menu'));

  protected readonly _touch = new TouchDismiss(this, {
    closePart: () => this._parts.one('void-alert-close'),
    close: reason => this._close(reason),
  });

  connectedCallback(): void {
    super.connectedCallback();
    this._syncRole();
    this.addEventListener('click', this._onClick);
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    if (changed.has('color')) this._syncRole();
  }

  /**
   * `alert` (assertive: it interrupts) only for the urgent colours, `error` and `warning`; every other
   * alert is `status` (polite). A role the author wrote is left alone.
   */
  private _syncRole(): void {
    const current = this.getAttribute('role');
    if (current !== null && current !== this._writtenRole) return;
    this._writtenRole = this.color === 'error' || this.color === 'warning' ? 'alert' : 'status';
    this.setHostAttribute('role', this._writtenRole);
  }

  /** The role this alert wrote itself, so one the author wrote is told apart from it. */
  private _writtenRole: string | null = null;

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('click', this._onClick);
  }

  private _onClick = (e: Event): void => {
    if (!closeControlPressed(this._parts.one('void-alert-close'), e)) return;
    this._close('close-button');
  };

  /** Fires `void-close`; unless a listener cancels it, the alert removes itself. */
  private _close(reason: 'close-button' | 'context-menu' | 'swipe' | 'two-finger-tap'): void {
    const go = this.dispatchEvent(new CustomEvent('void-close', { bubbles: false, cancelable: true, detail: { reason } }));
    if (go) removeWithFocus(this);
  }
}

if (!customElements.get('void-alert')) {
  customElements.define('void-alert', VoidAlert);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-alert': VoidAlert;
  }
}
