import { property } from 'lit/decorators.js';
import { VoidElement } from './base.js';
import { BodyOverflow } from './overflow.js';
import { OverlayController } from './overlay.js';
import { attachChrome, PartsController } from './parts.js';
import { tabbables } from './tabbable.js';
import { msg } from './messages.js';
import { keysConverter, type KeyOverrides } from './keys.js';
import { overlayKeys } from './keymaps/overlay.js';

/**
 * The shared modal behind `<void-dialog>` and `<void-drawer>`.
 *
 * The author's parts (title, description, body, actions) stay the host's own
 * light-DOM children; the native `<dialog>` that `showModal()` needs lives in
 * the host's shadow root around a `<slot>`, so the top layer, `::backdrop`,
 * the inert page and focus containment come from the platform while the
 * author's markup stays the final DOM. The close button is part of that
 * internal structure too. The theme styles both with `::part(surface)` and
 * `::part(close)`.
 * @internal
 */
export class VoidModal extends VoidElement {
  /** Key bindings for this element's actions, as JSON (`{"close":["Escape"]}`); `[]` switches an action off, which leaves a modal with no keyboard exit. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = overlayKeys;

  /** Whether it is open. Set or remove the attribute (or property) to open and close it; the server may do the same through a morph. */
  @property({ type: Boolean, reflect: true }) open = false;
  /**
   * Leave out the close button, and ignore Escape and presses on the backdrop: the user closes it only with a
   * button you put in its actions part (a forced choice).
   */
  @property({ type: Boolean, attribute: 'hide-close', reflect: true }) hideClose = false;

  protected readonly _parts = new PartsController(this, {
    tags: ['title', 'description', 'body', 'actions'].map(p => `${this.localName}-${p}`),
    onChange: () => this._wire(),
  });

  protected readonly _overlay = new OverlayController(this, {
    kind: 'modal',
    surface: () => this._surface(),
    isOpen: () => this.open,
    setOpen: open => {
      this.open = open;
    },
    closable: () => !this._forced,
  });

  /** No way out but the actions: no close button, and Escape, the backdrop and a swipe do nothing. */
  protected get _forced(): boolean {
    return this.hideClose;
  }

  /** Whether the body has anything to scroll to, watched only while open. */
  private readonly _overflow = new BodyOverflow(() => this._parts.sync());

  private _chrome(): ShadowRoot {
    return attachChrome(this, doc => {
      const dialog = doc.createElement('dialog');
      dialog.setAttribute('part', 'surface');
      const close = doc.createElement('button');
      close.type = 'button';
      close.setAttribute('part', 'close');
      close.textContent = '×'; // for an application without the theme, which draws its own x instead
      dialog.append(close, doc.createElement('slot'));
      return dialog;
    });
  }

  protected _surface(): HTMLDialogElement {
    return this._chrome().querySelector('dialog')!;
  }

  override connectedCallback(): void {
    const close = this._chrome().querySelector('button')!;
    close.addEventListener('click', this._close);
    this.addEventListener('focusin', this._showFocused);
    super.connectedCallback();
  }

  override disconnectedCallback(): void {
    this._chrome().querySelector('button')!.removeEventListener('click', this._close);
    this.removeEventListener('focusin', this._showFocused);
    this._overflow.watch(null);
    super.disconnectedCallback();
  }

  // willUpdate, not updated: the overlay controller opens (and moves focus)
  // in hostUpdated, which runs before updated(), so the button must be hidden
  // first or a dialog opened with hide-close focuses it.
  protected override willUpdate(changed: Map<string, unknown>): void {
    super.willUpdate(changed);
    const close = this._chrome().querySelector('button')!;
    close.setAttribute('aria-label', msg(this, 'close'));
    const forced = this._forced;
    if (close.hidden !== forced) {
      close.hidden = forced;
      // Out of ::part(close) while hidden: the theme's display rule comes from
      // the outer tree and would outrank the [hidden] rule and any inline style.
      close.setAttribute('part', forced ? '' : 'close');
    }
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    if (!changed.has('open')) return;
    const wasTabStop = this._overflow.overflowing;
    this._watchBody();
    // Closed: off the tab stop now, so the next opening starts with the same focus as this one.
    if (wasTabStop && !this.open) this._parts.sync();
  }

  private _watchBody(): HTMLElement | null {
    const body = this.open && this.isConnected ? this._parts.one(`${this.localName}-body`) : null;
    this._overflow.watch(body, ...['title', 'description', 'actions'].map(p => this._parts.one(`${this.localName}-${p}`)));
    return body;
  }

  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, 'aria-label'];
  }

  override attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    super.attributeChangedCallback(name, old, value);
    if (name === 'aria-label' && old !== value && this.isConnected) this._wire();
  }

  /**
   * Names the native dialog after the title part and describes it with the
   * description part. The dialog role lives only on the native `<dialog>` in
   * the shadow root, the one element assistive technology sees while it is
   * modal; giving the host the role as well exposes two nested dialogs to
   * DOM-based tools (Testing Library, Playwright) and, likely, Firefox.
   * See "Dialogs and drawers" in the composition guide for what this means for
   * role-scoped test queries.
   */
  private _wire(): void {
    const dialog = this._surface();
    const title = this._parts.one(`${this.localName}-title`);
    const description = this._parts.one(`${this.localName}-description`);
    if (title) {
      // The title is the dialog's heading, as the rendered <h2> used to be.
      this._parts.provide(title, 'role', 'heading');
      this._parts.provide(title, 'aria-level', '2');
    }
    // The dialog is in the shadow root and its title in the light DOM: an id
    // reference cannot cross that boundary, element references can.
    const reflect = dialog as HTMLDialogElement & { ariaLabelledByElements?: Element[] | null; ariaDescribedByElements?: Element[] | null };
    if ('ariaLabelledByElements' in reflect) {
      reflect.ariaLabelledByElements = title ? [title] : null;
      reflect.ariaDescribedByElements = description ? [description] : null;
    }
    const label = this.getAttribute('aria-label');
    if (title || !label) dialog.removeAttribute('aria-label');
    else dialog.setAttribute('aria-label', label);
    if (title && !('ariaLabelledByElements' in reflect)) dialog.setAttribute('aria-label', title.textContent?.trim() ?? '');
    // The body scrolls between the title and the actions. A long text with nothing to focus in it is a tab stop,
    // or the arrow keys could not reach it (Safari does not make a scroller focusable). The measurement arrives after
    // the dialog has opened, so the initial focus does not go there.
    const body = this._watchBody();
    if (body && this._overflow.overflowing && !tabbables(body).length) this._parts.provide(body, 'tabindex', '0');
    // For the lines of the theme. Closed, it stays as it was: the exit transition still shows the dialog.
    this._parts.set(this, 'data-overflowing', body ? this._overflow.overflowing : !this.open && this.hasAttribute('data-overflowing'));
  }

  /**
   * A stack of buttons scrolls when it is higher than the theme lets it be. Firefox does not scroll to a control that
   * Tab reaches while any part of it shows, so the focus could be on a button of which only a strip is in sight.
   * A press leaves the bar where it is, or the button would move from under the finger.
   */
  private _showFocused = (e: FocusEvent): void => {
    if (this._overlay.pressed) return;
    const control = e.target as Element;
    const bar = control.closest(`${this.localName}-actions`);
    if (bar && bar.scrollHeight > bar.clientHeight) control.scrollIntoView?.({ block: 'nearest' });
  };

  private _close = (): void => {
    this._overlay.requestClose('close-button');
  };
}
