import { html, nothing, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { VoidElement } from './base.js';
import { actionFor, keysConverter, type KeyOverrides } from './keys.js';
import { browseKeys, panKeys, zoomKeys } from './keymaps/lightbox.js';
import { LightboxZoom } from './lightbox-zoom.js';
import { localeOf, msg } from './messages.js';
import { OverflowWatcher } from './overflow.js';
import { OverlayController, type OverlayCloseReason, type OverlayOpenReason } from './overlay.js';
import { ProjectionController } from './projection.js';

/**
 * The lightbox shared by `<void-image>`, `<void-player>` and `<void-lightbox>`: one viewer over the page for every element of a
 * `lightbox-group`, whichever kind it is, in document order.
 *
 * The viewer is a modal `<dialog>` rendered inside the element it was opened from. While it shows another element of
 * the gallery, that element lends it its parts (header, caption, the content of a `<void-lightbox>` and the `<video>`
 * of a `<void-player>`): they are
 * moved into the viewer and back again, with `Element.moveBefore` where the browser has it, so an iframe, a video or a
 * canvas in them keeps its state. Nothing else of the author's is ever moved.
 */

/** The author's parts a lightbox can show, in reading order. */
export type LightboxPart = 'header' | 'caption' | 'content';
/** Where the dialog has them. */
const SLOTS: Record<LightboxPart, string> = {
  header: ':scope > .void-lightbox-viewer-bar > .void-lightbox-viewer-header',
  caption: ':scope > .void-lightbox-viewer-body > .void-lightbox-viewer-foot > .void-lightbox-viewer-caption',
  content: ':scope > .void-lightbox-viewer-body > .void-lightbox-viewer-stage > .void-lightbox-viewer-content',
};
/** The picture the viewer draws itself. */
const LARGE = ':scope > .void-lightbox-viewer-body > .void-lightbox-viewer-stage > img';
const ALL_PARTS: readonly LightboxPart[] = ['header', 'caption', 'content'];
/** Elements that use the arrow keys themselves. */
const TAKES_ARROWS = 'input, textarea, select, audio, video';
/** Every element that opens in a lightbox. */
const ITEMS = 'void-image, void-lightbox, void-player';

/** A text attribute that is left off while empty: `[lightbox-group]` in a stylesheet means one is set. */
const OPTIONAL_TEXT = {
  fromAttribute: (value: string | null): string => value ?? '',
  toAttribute: (value: string): string | null => value || null,
};

/** Why an element of a gallery came on show: the lightbox opened on it, or the user browsed to it. */
export type LightboxShowReason = OverlayOpenReason | 'browse';
/** Why an element of a gallery left the show: the user browsed away, or the lightbox closed. */
export type LightboxHideReason = OverlayCloseReason | 'browse';

/**
 * @internal Base class of the elements that open in a lightbox. Not registered: `<void-image>`, `<void-player>` and
 * `<void-lightbox>` extend it.
 */
export abstract class LightboxElement extends VoidElement {
  /** @internal The parts this kind of element lends to the viewer. */
  static lightboxParts: readonly LightboxPart[] = ['header', 'caption'];

  /** Key bindings for this element's actions, as JSON (`{"next":["ArrowRight","l"]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /**
   * Name shared by the elements that open as one gallery, in document order: `<void-image>`, `<void-player>` and
   * `<void-lightbox>` elements with the same name are browsed together in one lightbox.
   */
  @property({ reflect: true, attribute: 'lightbox-group', converter: OPTIONAL_TEXT }) lightboxGroup = '';
  /** Whether the lightbox is open. Set or remove it to open and close the lightbox from code. */
  @property({ type: Boolean, reflect: true }) open = false;
  /**
   * Address of the Download link of the lightbox. Its server must answer with `Content-Disposition: attachment`,
   * otherwise the page navigates to it.
   */
  @property({ type: String, reflect: true, attribute: 'download-src' }) downloadSrc = '';

  /** The element of the gallery on show, while the lightbox is open. */
  @state() private _shown: LightboxElement | null = null;
  /** The lightbox was opened once: its dialog stays, so that it can fade out and be opened again. */
  private _hasViewer = false;
  /** Announced after moving to another element; empty on opening, when focus enters the dialog. */
  private _said = '';
  /** The open lightbox (of another element of the gallery, or this one) that shows this element. */
  private _viewer: LightboxElement | null = null;
  /** The element on show when the lightbox began to close: it is told that it left the show. */
  private _lastShown: LightboxElement | null = null;

  private get _partNames(): readonly LightboxPart[] {
    return (this.constructor as typeof LightboxElement).lightboxParts;
  }

  // The author's content stays on the host where it was written, before the rendered chrome. Only while a lightbox
  // (this element's, or of another one of the gallery) shows this element are its parts in there.
  protected readonly _projection = new ProjectionController(this, {
    regions: this._partNames.map((name) => ({
      name,
      target: () => this._viewer?._slot(name),
      accepts: (node: Node) => node.nodeType === Node.ELEMENT_NODE && this._isPart(name, node as Element),
      keepsPlace: true,
      scrolls: name !== 'content',
    })),
    placement: 'end',
    onChange: () => this.requestUpdate(),
  });
  /** Header and caption scroll when they are long; the content scrolls on its own. */
  private readonly _scrolling = (['header', 'caption'] as const).map(() => new OverflowWatcher(() => this.requestUpdate(), 'y'));
  /** The slots of the last render: other ones mean that a recovery built the dialog anew. */
  private _slots: HTMLElement[] = [];
  /** How far the slots were scrolled when a morph began; the parts of another element return to them after the dialog. */
  private _scrollTops: number[] = [];
  /** What last had the focus in the lightbox. */
  private _focused: Element | null = null;
  /** Watches the lightbox while it is open, whichever element of the gallery lent it its parts: the application may remove what has the focus. */
  private _removals: MutationObserver | null = null;
  /** Where the pointer went down in the lightbox. */
  private _pressed: EventTarget | null = null;

  /** The zoom of the picture on show, whichever element of the gallery it is. */
  private readonly _zoom: LightboxZoom = new LightboxZoom({
    dialog: () => this._dialog,
    picture: (): HTMLImageElement | null => (this.open && (this._shown ?? this)._isPicture() ? (this._dialog?.querySelector<HTMLImageElement>(LARGE) ?? null) : null),
    zoomed: (scale, say) => {
      if (say) this._said = scale > 1 ? msg(this, 'image.zoom', { percent: Math.round(scale * 100) }) : msg(this, 'image.fitted');
      this.requestUpdate();
    },
  });

  protected readonly _overlay = new OverlayController(this, {
    kind: 'modal',
    surface: () => this._dialog,
    isOpen: () => this.open,
    setOpen: (open) => {
      this.open = open;
    },
    trigger: () => this._trigger(),
    initialFocus: () => this._dialog?.querySelector<HTMLElement>('.void-lightbox-viewer-close') ?? null,
  });

  // ── What each kind of element says ──

  /** @internal The element focus returns to when the lightbox closes. */
  protected abstract _trigger(): HTMLElement | null;
  /** @internal Whether this element can be shown in a gallery. */
  protected _showable(): boolean {
    return true;
  }
  /** @internal The element's name: announced after browsing to it, and shown in the bar when it has no header. */
  protected abstract _name(): string;
  /** @internal The name of the lightbox while it shows this element. */
  protected abstract _viewerName(): string;
  /** @internal The large view the viewer draws itself (the picture of an image). */
  protected _renderLarge?(open: boolean): TemplateResult | typeof nothing;
  /** @internal The Download link while this element is on show. */
  protected _download(): { href: string; saved: boolean } | null {
    return this.downloadSrc ? { href: this.downloadSrc, saved: true } : null;
  }
  /** @internal The name of the Download link while this element is on show. */
  protected _downloadLabel(): string {
    return msg(this, this._isPicture() ? 'image.download' : 'lightbox.download');
  }
  /** @internal Whether a child of this element is the author's part `name` (by default `<tag>-<name>`). */
  protected _isPart(name: LightboxPart, el: Element): boolean {
    return el.localName === `${this.localName}-${name}`;
  }
  /** @internal Whether this is a picture: a gallery of nothing but pictures says "image" in its button names. */
  protected _isPicture(): boolean {
    return false;
  }
  /** @internal This element is about to leave the show: its parts are still in the lightbox. */
  protected _onLeave?(): void;
  /** @internal This element came on show in a lightbox, or left it. */
  protected _onShown?(shown: boolean): void;

  private get _dialog(): HTMLDialogElement | null {
    return this.querySelector<HTMLDialogElement>(':scope > .void-lightbox-viewer');
  }

  /**
   * @internal Whether `el` lies in an element matching `selector` that belongs to this element (its own viewer, header or
   * caption). A match above this element (the viewer of an outer `<void-lightbox>` it is shown in) does not count.
   */
  protected _withinOwn(el: Element, selector: string): boolean {
    const match = el.closest(selector);
    return !!match && match !== this && this.contains(match);
  }

  /** During a morph the dialog is parked outside this element: the slots are then those of the last render. */
  private _slot(name: LightboxPart): HTMLElement | null {
    const dialog = this._dialog;
    return (dialog ? dialog.querySelector<HTMLElement>(SLOTS[name]) : this._slots[ALL_PARTS.indexOf(name)]) ?? null;
  }

  /** @internal Whether the author wrote this part, on the page or in the lightbox now. */
  protected _part(name: LightboxPart): Element | null {
    if (!this._partNames.includes(name)) return null;
    return Array.from(this.children).find((el) => this._isPart(name, el)) ?? (this._projection.nodes(name).find((n) => n.nodeType === Node.ELEMENT_NODE) as Element | undefined) ?? null;
  }

  private _has(name: LightboxPart): boolean {
    return !!this._part(name);
  }

  /** @internal Whether a lightbox shows this element now. */
  protected get _onShow(): boolean {
    return !!this._viewer?.open && this._viewer._shown === this;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('click', this._onStageClick);
    this.addEventListener('void-open', this._onOwnOpen);
    this.addEventListener('void-close', this._onOwnClose);
    // Taken out and put back while open: on show again.
    if (this.open) this.requestUpdate();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('click', this._onStageClick);
    this.removeEventListener('void-open', this._onOwnOpen);
    this.removeEventListener('void-close', this._onOwnClose);
    this._removals?.disconnect();
    this._zoom.watchPage(false);
    // A move connects again in the same task. Taken out for good, it hands back what it borrowed, or gets back its own.
    queueMicrotask(() => {
      if (this.isConnected) return;
      this._show(null);
      this._viewer?.requestUpdate();
    });
  }

  // ── Telling each element when it is on show ──

  private _emit(target: LightboxElement, shown: boolean, reason: LightboxShowReason | LightboxHideReason): void {
    target._onShown?.(shown);
    target.dispatchEvent(
      shown
        ? new CustomEvent('void-show', { bubbles: false, detail: { reason } })
        : new CustomEvent('void-hide', { bubbles: false, detail: { reason } }),
    );
  }

  /** The lightbox opened (the event of the overlay, on this element): the element on show is told why. */
  private _onOwnOpen = (e: Event): void => {
    if (e.target !== this) return;
    const reason = (e as CustomEvent<{ reason: OverlayOpenReason }>).detail.reason;
    queueMicrotask(() => {
      if (this.open) this._emit(this._shown ?? this, true, reason);
    });
  };

  /**
   * The lightbox is closing: once it has (a listener may have kept it open), the element on show is told why. When the
   * user closes it, `void-close` comes before the update that ends the show, so the show ends here: the element is
   * paused and has its parts back before its `void-hide`, on every way out, and a `play()` in a listener lasts.
   */
  private _onOwnClose = (e: Event): void => {
    if (e.target !== this) return;
    const reason = (e as CustomEvent<{ reason: OverlayCloseReason }>).detail.reason;
    queueMicrotask(() => {
      const last = this._lastShown;
      if (this.open || !last) return;
      this._lastShown = null;
      this._show(null);
      this._emit(last, false, reason);
    });
  };

  // ── Lightbox ──

  /** The elements of the gallery, in document order: the group's, or this one. */
  private _gallery(): LightboxElement[] {
    const group = this.lightboxGroup;
    if (!group) return [this];
    const root = this.getRootNode() as ParentNode;
    const all = Array.from(root.querySelectorAll(ITEMS)).filter((el): el is LightboxElement => el instanceof LightboxElement);
    return all.filter((el) => el === this || (el.lightboxGroup === group && el._showable()));
  }

  /** Puts another element on show (null: none), with its parts, and gives back those of the last one. */
  private _show(next: LightboxElement | null): void {
    const last = this._shown;
    if (last === next) return;
    const active = (this.getRootNode() as Document | ShadowRoot).activeElement;
    if (last && active && ALL_PARTS.some((name) => this._slot(name)?.contains(active))) this._focusClose();
    this._zoom.reset();
    this._shown = next;
    if (next) this._lastShown = next;
    last?._onLeave?.();
    this._scrollTops = [];
    for (const slot of this._slots) {
      slot.scrollTop = 0;
      slot.scrollLeft = 0;
    }
    for (const item of [last, next]) if (item?._viewer) item._projection.giveBack();
    if (last) {
      // An element opened from code over this lightbox goes on showing itself.
      last._viewer = last._shown === last ? last : null;
      if (last !== this) last.requestUpdate();
    }
    if (next) {
      next._viewer = this;
      if (next !== this) next.requestUpdate();
    }
  }

  private _focusClose(): void {
    this._dialog?.querySelector<HTMLElement>('.void-lightbox-viewer-close')?.focus({ preventScroll: true });
  }

  /** The application removed what had the focus in a part: the keys of the lightbox keep working. */
  private _keepFocus(): void {
    if (!this.open || !this._focused || this._focused.isConnected) return;
    this._focused = null;
    const active = (this.getRootNode() as Document | ShadowRoot).activeElement;
    if (!active || active === this.ownerDocument.body) this._focusClose();
  }

  /** Nothing is watched while the lightbox is closed. */
  private _watchRemovals(): void {
    if (!this.open || !this.isConnected) return this._removals?.disconnect();
    this._removals ??= new MutationObserver(() => this._keepFocus());
    this._removals.observe(this, { childList: true, subtree: true });
  }

  protected override willUpdate(changed: Map<string, unknown>): void {
    super.willUpdate(changed);
    if (this.open) {
      this._hasViewer = true;
      // The element on show was taken out of the page: back to the one the gallery was opened from.
      if (!this._shown?.isConnected) this._show(this);
    } else if (changed.has('open')) {
      this._said = '';
      this._show(null);
    }
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    // Another element's lightbox shows this one: its text and parts are drawn there.
    if (this._viewer !== this) this._viewer?.requestUpdate();
    if (!this._hasViewer) return;
    const slots = ALL_PARTS.flatMap((name) => this._slot(name) ?? []);
    if (this._slots[0] && this._slots[0] !== slots[0] && this._shown && this._shown !== this) {
      this._shown._projection.giveBack(this._slots);
      this._shown.requestUpdate();
    }
    this._slots = slots;
    slots.forEach((slot, i) => {
      if (!this._scrollTops[i] || !slot.firstElementChild) return;
      slot.scrollTop = this._scrollTops[i];
      this._scrollTops[i] = 0;
    });
    this._scrolling.forEach((watcher, i) => {
      const slot = this._shown ? slots[i] : undefined;
      watcher.watch(slot ?? null, slot?.firstElementChild ?? null);
    });
    this._zoom.update();
    this._zoom.watchPage(this.open && this.isConnected);
    this._watchRemovals();
    this._keepFocus();
  }

  override voidBeforeMorph(incoming?: Element | null): boolean {
    if (this.open && this._dialog) this._scrollTops = this._slots.map((slot) => slot.scrollTop);
    return super.voidBeforeMorph(incoming);
  }

  /** @internal Opens from a press on the trigger: the keyboard when the click has no pointer behind it. */
  protected _press = (e: MouseEvent): void => {
    this._overlay.requestOpen(e.detail === 0 ? 'keyboard' : 'trigger');
  };

  private _close = (): void => {
    this._overlay.requestClose('close-button');
  };

  /**
   * A press on the Download link: the element on show is asked first. An application that cancels `void-download`
   * keeps the browser from following the link and downloads the file itself (a fresh signed link, a fetch).
   */
  private _onDownload = (e: MouseEvent): void => {
    const shown = this._shown ?? this;
    const href = (e.currentTarget as HTMLAnchorElement).href;
    const allowed = shown.dispatchEvent(new CustomEvent('void-download', { bubbles: false, cancelable: true, detail: { href } }));
    if (!allowed) e.preventDefault();
  };

  /**
   * A press beside the picture. The dialog fills the window, so it has no outside of its own. One that went down
   * elsewhere (text of the caption selected with the pointer ending beside it) is none, nor is a drag or a pinch.
   */
  private _onStageClick = (e: Event): void => {
    const target = e.target as Element;
    const pressed = this._pressed;
    this._pressed = null;
    if (!target.matches('.void-lightbox-viewer-stage, .void-lightbox-viewer-body, .void-lightbox-viewer-foot') || (pressed && pressed !== target) || this._zoom.gesture) return;
    if (target.closest('.void-lightbox-viewer') === this._dialog) this._overlay.requestClose('outside');
  };

  private _onKeydown = (e: KeyboardEvent): void => {
    const target = e.composedPath()[0] as HTMLElement;
    if (target.isContentEditable || target.matches(TAKES_ARROWS)) return;
    // Something in a part that opened over this (an image, a dialog) has keys of its own.
    if (target.closest('dialog, void-toast-container') !== this._dialog) return;
    // The content is the application's: a zoomed document or a wide table scrolls with the arrows.
    if (this._slot('content')?.contains(target)) return;
    if (this._zoomKey(e, target)) return e.preventDefault();
    // Only the lightbox's own actions: a player's seeking keys are its media element's.
    const action = actionFor(this, e, browseKeys);
    if (action !== 'next' && action !== 'previous') return;
    if (this._gallery().length < 2) return;
    e.preventDefault();
    this._step(action === 'next' ? 1 : -1);
  };

  /** The keys of a picture: the zoom, and while it is enlarged the arrows, which move it instead of browsing. */
  private _zoomKey(e: KeyboardEvent, target: Element): boolean {
    if (!(this._shown ?? this)._isPicture()) return false;
    const zoom = this._zoom;
    switch (actionFor(this, e, zoomKeys)) {
      case 'zoomIn': zoom.step(1); return true;
      case 'zoomOut': zoom.step(-1); return true;
      case 'zoomFit': zoom.fit(); return true;
    }
    const pan = zoom.enlarged ? actionFor(this, e, panKeys) : undefined;
    if (!pan) return false;
    // A long header or caption that has the focus scrolls.
    const upright = pan === 'panUp' || pan === 'panDown';
    if (upright && this._scrolling.some((watcher, i) => watcher.overflowing && this._slots[i]?.contains(target))) return false;
    zoom.pan(pan === 'panRight' ? 1 : pan === 'panLeft' ? -1 : 0, pan === 'panDown' ? 1 : pan === 'panUp' ? -1 : 0);
    return true;
  }

  private _step(by: 1 | -1): void {
    const gallery = this._gallery();
    const last = this._shown ?? this;
    const index = gallery.indexOf(last) + by;
    const next = gallery[index];
    if (!next) return;
    this._show(next);
    const pictures = gallery.every((item) => item._isPicture());
    const position = msg(this, pictures ? 'image.position' : 'lightbox.position', { index: index + 1, count: gallery.length });
    this._said = [position, next._name()].filter(Boolean).join(', ');
    this._emit(last, false, 'browse');
    this._emit(next, true, 'browse');
  }

  /** @internal The viewer, once the lightbox has been opened. */
  protected _renderViewer() {
    if (!this._hasViewer) return nothing;
    const shown = this._shown ?? this;
    const gallery = this.open ? this._gallery() : [this];
    const index = Math.max(0, gallery.indexOf(shown));
    const pictures = gallery.every((item) => item._isPicture());
    const n = (value: number): string => {
      try {
        return new Intl.NumberFormat(localeOf(this)).format(value);
      } catch {
        return String(value);
      }
    };
    const slot = (name: 'header' | 'caption') => {
      const i = name === 'header' ? 0 : 1;
      return html`<div
        class=${`void-lightbox-viewer-${name}`}
        ?hidden=${!this.open || !shown._has(name)}
        ?data-void-lent=${shown !== this}
        tabindex=${this._scrolling[i].overflowing ? '0' : nothing}
      ></div>`;
    };
    const download = shown._download();
    const zoom = this._zoom;
    const zoomButton = (part: string, label: 'image.zoomOut' | 'image.fit' | 'image.zoomIn', off: boolean, press: () => void) =>
      html`<button type="button" class=${`void-lightbox-viewer-${part}`} aria-label=${msg(this, label)} aria-disabled=${off ? 'true' : nothing} @click=${press}></button>`;
    return html`<dialog
      class="void-lightbox-viewer"
      data-void-surface="media"
      aria-label=${this.open ? shown._viewerName() : msg(this, pictures ? 'image.viewer' : 'lightbox.viewer')}
      @keydown=${this._onKeydown}
      @focusin=${(e: Event) => (this._focused = e.target as Element)}
      @pointerdown=${(e: Event) => (this._pressed = e.target)}
    >
      <div class="void-lightbox-viewer-bar">
        ${slot('header')}
        <span class="void-lightbox-viewer-title" aria-hidden="true" ?hidden=${shown._has('header')}>${this.open ? shown._name() : ''}</span>
        ${gallery.length > 1 ? html`<span class="void-lightbox-viewer-count" aria-hidden="true">${n(index + 1)} / ${n(gallery.length)}</span>` : nothing}
        ${download
          ? html`<a
              class="void-lightbox-viewer-download"
              href=${download.href}
              download
              target=${download.saved ? nothing : '_blank'}
              rel=${download.saved ? nothing : 'noopener'}
              aria-label=${shown._downloadLabel()}
              @click=${this._onDownload}
            ></a>`
          : nothing}
        <button type="button" class="void-lightbox-viewer-close" aria-label=${msg(this, 'close')} @click=${this._close}></button>
      </div>
      ${shown._isPicture()
        ? html`<div class="void-lightbox-viewer-zoom">
            ${zoomButton('zoom-out', 'image.zoomOut', !zoom.enlarged, () => zoom.step(-1))}
            ${zoomButton('fit', 'image.fit', !zoom.enlarged, () => zoom.fit())}
            ${zoomButton('zoom-in', 'image.zoomIn', zoom.atMost, () => zoom.step(1))}
          </div>`
        : nothing}
      <div class="void-lightbox-viewer-body">
        <div class="void-lightbox-viewer-stage">
          ${keyed(shown, shown._renderLarge?.(this.open) ?? nothing)}
          <div class="void-lightbox-viewer-content" ?hidden=${!this.open || !shown._has('content')} ?data-void-lent=${shown !== this}></div>
        </div>
        <div class="void-lightbox-viewer-foot">${slot('caption')}</div>
      </div>
      ${gallery.length > 1
        ? html`
            <button type="button" class="void-lightbox-viewer-previous" aria-label=${msg(this, pictures ? 'image.previous' : 'lightbox.previous')} aria-disabled=${index === 0 ? 'true' : nothing} @click=${() => this._step(-1)}></button>
            <button type="button" class="void-lightbox-viewer-next" aria-label=${msg(this, pictures ? 'image.next' : 'lightbox.next')} aria-disabled=${index === gallery.length - 1 ? 'true' : nothing} @click=${() => this._step(1)}></button>
          `
        : nothing}
      <span class="void-lightbox-viewer-status" role="status">${this._said}</span>
    </dialog>`;
  }
}
