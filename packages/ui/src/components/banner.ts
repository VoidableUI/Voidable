import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { PartsController } from '../parts.js';
import { RightClickDismiss, closeControlPressed, removeWithFocus } from '../dismiss.js';
import { TouchDismiss } from '../touch-dismiss.js';

/**
 * Full-width site-level announcement for maintenance windows, cookie consent, and promotional messaging.
 *
 * It never has the `banner` role: that is the page header landmark (at most one per page, never inside
 * `<main>`), which an announcement is not. Like the alert it carries an announcement, so its role follows its
 * `color`: `alert` for `error` and `warning`, `status` for the rest. To make it a landmark users can jump to,
 * write `role="region"` and an `aria-label`; the component leaves a role you write alone.
 *
 * Its text is written as parts: an optional `<void-banner-title>`, the `<void-banner-description>`, an optional
 * `<void-banner-actions>` (buttons or links) and an optional `<void-banner-close>`. The parts are never moved. The
 * close part wraps the one control the author writes (a `<button type="button" aria-label="Dismiss">`, left empty: the theme draws the x); pressing it fires
 * `void-close` and removes the banner (focus inside it moves on to the next focusable element). Without a close part the banner cannot be dismissed.
 *
 * @fires {CustomEvent<{ reason: 'close-button' | 'context-menu' | 'swipe' | 'two-finger-tap' }>} void-close - The close
 * part was pressed, or the banner was right-clicked (`close-on-right-click`), swiped (`close-on-swipe`) or tapped with
 * two fingers (`close-on-two-finger-tap`); the banner removes itself afterwards unless a listener cancels the event.
 * Does not bubble.
 */
export class VoidBanner extends VoidElement {
  /**
   * Status colour of the announcement: `default`, `error`, `warning`, `caution`, `success`, `info`,
   * `notice` or `highlight`.
   */
  @property({ type: String, reflect: true }) color: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight' = 'default';
  /** `subtle` (default) tints the background; `filled` fills it with the status colour. */
  @property({ type: String, reflect: true }) variant: 'subtle' | 'filled' = 'subtle';
  /**
   * A right-click on the banner (or a long press, where the browser sends `contextmenu` for one) closes it instead of
   * opening the browser's menu. Off by default. Needs a `<void-banner-close>` part: a banner without one ignores it. The
   * browser's menu still opens on selected text of the banner and on its links, buttons and fields.
   */
  @property({ type: Boolean, reflect: true, attribute: 'close-on-right-click' })
  closeOnRightClick = false;
  /**
   * A one-finger swipe to the left or right on a touch screen closes the banner. Off by default. Needs a
   * `<void-banner-close>` part: a banner without one ignores it. A swipe that is too short, or whose `void-close` is
   * cancelled, puts it back. Scrolling up and down still works, and a mouse drag still selects text.
   */
  @property({ type: Boolean, reflect: true, attribute: 'close-on-swipe' })
  closeOnSwipe = false;
  /**
   * A short tap with two fingers on a touch screen closes the banner. Off by default. Needs a `<void-banner-close>` part:
   * a banner without one ignores it. A pinch or a drag with two fingers does nothing.
   */
  @property({ type: Boolean, reflect: true, attribute: 'close-on-two-finger-tap' })
  closeOnTwoFingerTap = false;

  protected readonly _parts = new PartsController(this, {
    tags: ['void-banner-title', 'void-banner-description', 'void-banner-actions', 'void-banner-close'],
    onChange: () => undefined,
  });

  protected readonly _rightClick = new RightClickDismiss(this, () => this._parts.one('void-banner-close'), () => this._close('context-menu'));

  protected readonly _touch = new TouchDismiss(this, {
    closePart: () => this._parts.one('void-banner-close'),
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

  /** `alert` for the urgent colours, `status` otherwise; a role the author wrote is left alone. */
  private _syncRole(): void {
    const current = this.getAttribute('role');
    if (current !== null && current !== this._writtenRole) return;
    this._writtenRole = this.color === 'error' || this.color === 'warning' ? 'alert' : 'status';
    this.setHostAttribute('role', this._writtenRole);
  }

  private _writtenRole: string | null = null;

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('click', this._onClick);
  }

  private _onClick = (e: Event): void => {
    if (!closeControlPressed(this._parts.one('void-banner-close'), e)) return;
    this._close('close-button');
  };

  /** Fires `void-close`; unless a listener cancels it, the banner removes itself. */
  private _close(reason: 'close-button' | 'context-menu' | 'swipe' | 'two-finger-tap'): void {
    const go = this.dispatchEvent(new CustomEvent('void-close', { bubbles: false, cancelable: true, detail: { reason } }));
    if (go) removeWithFocus(this);
  }
}

if (!customElements.get('void-banner')) {
  customElements.define('void-banner', VoidBanner);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-banner': VoidBanner;
  }
}
