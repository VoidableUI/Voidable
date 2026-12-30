import { html } from 'lit';
import { property } from 'lit/decorators.js';
import { holdPause } from '../hold-pause.js';
import { lightboxKeys } from '../keymaps/lightbox.js';
import { LightboxElement, type LightboxPart } from '../lightbox.js';
import { msg } from '../messages.js';
import { PartsController, triggerControl } from '../parts.js';
import { useProjection } from '../projection.js';

// The shared base lends the parts to the viewer with a ProjectionController of its own.
useProjection();

/**
 * The lightbox of `<void-image>` around content the application supplies: a document, a PDF view, a table, a
 * player. A press on the control in `<void-lightbox-trigger>` shows `<void-lightbox-content>` large over the page.
 *
 * `<void-lightbox>` and `<void-image>` elements with the same `lightbox-group` open as one gallery, in document
 * order: one viewer, one count, the Previous and Next buttons and the arrow keys. While the focus is inside the
 * content, the arrow keys are the content's (a zoomed PDF or a wide table scrolls sideways) and the buttons browse.
 * Escape, the close button and a press beside the content close it, and focus returns to the trigger.
 *
 * The parts stay the elements you wrote. `<void-lightbox-content>` is never shown on the page; while the lightbox
 * shows this element it is in the lightbox, otherwise it is where you put it. It is moved with `Element.moveBefore`
 * where the browser has it, so an iframe, a canvas or a video in it keeps its state; in a browser without it an
 * iframe in it loads again when it moves. `<void-lightbox-header>` and `<void-lightbox-caption>` are shown above and
 * below it, as on `<void-image>`.
 *
 * A `<video>` or `<audio>` in the content is paused when the lightbox closes or the user browses away from it, before
 * `void-hide` fires: to keep it playing, call its `play()` there.
 *
 * To load the content only when it is seen, listen for `void-show` and `void-hide` on this element: they fire when
 * the lightbox opens on it, when the user browses to it or away from it, and when the lightbox closes. While it is
 * shown, `<void-lightbox-content>` has the `active` attribute.
 *
 * @fires {CustomEvent<{ reason: 'trigger' | 'keyboard' | 'api' }>} void-open - The lightbox opened from this element. Does not bubble.
 * @fires {CustomEvent<{ reason: 'escape' | 'outside' | 'close-button' | 'parent' | 'api' }>} void-close - The lightbox opened from this element is closing. Cancelable when the user caused it (`escape`, `close-button`, or `outside`, a press beside the content). Does not bubble.
 * @fires {CustomEvent<{ reason: 'trigger' | 'keyboard' | 'api' | 'browse' }>} void-show - A lightbox shows this element now: it opened on it (the reason of its `void-open`), or the user browsed to it in a gallery (`browse`). Fires on the element shown, whichever element the lightbox was opened from. Does not bubble.
 * @fires {CustomEvent<{ reason: 'escape' | 'outside' | 'close-button' | 'parent' | 'api' | 'browse' }>} void-hide - The lightbox no longer shows this element: the user browsed to another one (`browse`), or the lightbox closed (the reason of its `void-close`). Does not bubble.
 * @fires {CustomEvent<{ href: string }>} void-download - The Download link of the lightbox was pressed while it shows this element, before the browser follows it. `detail.href` is the link. Cancelable: cancel it to keep the browser from following the link and start the download yourself (for example with a freshly signed link). Fires on the element shown, whichever element the lightbox was opened from. Does not bubble.
 */
export class VoidLightbox extends LightboxElement {
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = lightboxKeys;
  /** @internal */
  static override lightboxParts: readonly LightboxPart[] = ['header', 'caption', 'content'];

  /** Name of the content: the lightbox is called by it and announces it after browsing. Without it, the text of `<void-lightbox-header>` is the name. */
  @property({ type: String, reflect: true }) label = '';

  private readonly _parts = new PartsController(this, {
    tags: ['void-lightbox-trigger'],
    onChange: () => this._wire(),
  });

  private _control(): HTMLElement | null {
    return triggerControl(this._parts.one('void-lightbox-trigger'));
  }

  private _wire(): void {
    const control = this._control();
    if (control) this._parts.set(control, 'aria-haspopup', 'dialog');
  }

  protected override _trigger(): HTMLElement | null {
    return this._control();
  }

  protected override _name(): string {
    const header = this._part('header')?.textContent?.replace(/\s+/g, ' ').trim();
    return header || this.label.trim() || this.getAttribute('aria-label')?.trim() || '';
  }

  protected override _viewerName(): string {
    return this._name() || msg(this, 'lightbox.viewer');
  }

  /** The content is not on the page: a video or audio in it would play on where nobody can see or stop it. */
  protected override _onLeave(): void {
    for (const media of this._content()?.querySelectorAll<HTMLMediaElement>('video, audio') ?? []) holdPause(media);
  }

  protected override _onShown(shown: boolean): void {
    this._content()?.toggleAttribute('active', shown);
  }

  private _content(): Element | null {
    return this._part('content');
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('click', this._onTriggerClick);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('click', this._onTriggerClick);
  }

  /** A press on the trigger's control. A link opens here too; with a modifier key it is left to the browser. */
  private _onTriggerClick = (e: MouseEvent): void => {
    const control = this._control();
    if (!control || e.defaultPrevented || !e.composedPath().includes(control)) return;
    if (control.matches('[disabled], [aria-disabled="true"]')) return;
    if (control.closest('a[href]')) {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
    }
    this._press(e);
  };

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    const content = this._content();
    if (content && content.hasAttribute('active') !== this._onShow) content.toggleAttribute('active', this._onShow);
    this._wire();
  }

  /** The server's markup has no `active`: it is carried onto it, so a morph does not take it off the content on show. */
  override voidBeforeMorph(incoming?: Element | null): boolean {
    if (this._onShow) incoming?.querySelector(':scope > void-lightbox-content')?.setAttribute('active', '');
    return super.voidBeforeMorph(incoming);
  }

  render() {
    return html`${this._renderViewer()}`;
  }
}

if (!customElements.get('void-lightbox')) {
  customElements.define('void-lightbox', VoidLightbox);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-lightbox': VoidLightbox;
  }
}
