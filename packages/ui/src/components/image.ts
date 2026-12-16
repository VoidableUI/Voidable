import { html, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { VoidElement } from '../base.js';
import { ExpiryController, type ExpireReason } from '../expiry.js';
import { actionFor, keysConverter, type KeyOverrides } from '../keys.js';
import { imageKeys } from '../keymaps/image.js';
import { localeOf, msg } from '../messages.js';
import { OverflowWatcher } from '../overflow.js';
import { OverlayController } from '../overlay.js';
import { ProjectionController } from '../projection.js';

/** The author's parts the lightbox shows, in reading order. */
const PARTS = ['header', 'caption'] as const;
/** Where the dialog has them. */
const SLOTS = {
  header: ':scope > .void-image-viewer-bar > .void-image-viewer-header',
  caption: ':scope > .void-image-viewer-body > .void-image-viewer-foot > .void-image-viewer-caption',
};
/** Elements that use the arrow keys themselves. */
const TAKES_ARROWS = 'input, textarea, select, audio, video';

/**
 * Frame around a native `<img>`: a placeholder while it loads, a lightbox that shows it large, and a request for a
 * fresh link when a signed one expires.
 *
 * Write the `<img>` inside, with its own `src`, `alt`, `width` and `height` (the browser reserves the space from
 * these two, so nothing moves when the picture arrives) and `loading="lazy"` where it helps. It stays the element you
 * wrote: to replace the link set `src` on it, and an open lightbox shows the new one.
 *
 * With `lightbox` a press on the image shows it over the page. Images with the same `lightbox-group` open as one
 * gallery: the arrow keys and two buttons move between them. Escape, the close button and a press beside the picture
 * close it, and focus returns to the image it was opened from. The page stays visible behind it, dimmed.
 *
 * `<void-image-header>` and `<void-image-caption>` hold what the lightbox shows above and below the picture (who sent
 * it, a description). On the page they are never shown. They stay the elements you wrote: while the lightbox shows this
 * image they are in it, otherwise they are where you put them, and they may be changed, added or removed at any time.
 *
 * While the picture loads the element is `aria-busy="true"`; `failed` is set while it could not be loaded.
 *
 * @fires {CustomEvent<{ reason: 'error' | 'expires'; src: string }>} void-expire - The link needs replacing: it failed to load (`error`; a browser does not say whether it had expired) or is about to expire (`expires`, 30 seconds before the time in `expires`). Set a fresh `src` on the `<img>`, and a fresh `download-src` if that is signed too. At most once per `src`. Does not bubble.
 * @fires {CustomEvent<{ reason: 'trigger' | 'keyboard' | 'api' }>} void-open - The lightbox opened. Does not bubble.
 * @fires {CustomEvent<{ reason: 'escape' | 'outside' | 'close-button' | 'parent' | 'api' }>} void-close - The lightbox is closing. Cancelable when the user caused it (`escape`, `close-button`, or `outside`, a press beside the picture). Does not bubble.
 */
export class VoidImage extends VoidElement {
  /** Key bindings for this element's actions, as JSON (`{"next":["ArrowRight","l"]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = imageKeys;

  /** Open the image large over the page when it is pressed. */
  @property({ type: Boolean, reflect: true }) lightbox = false;
  /** Name shared by images that open as one gallery, in document order. Turns the lightbox on. */
  @property({ type: String, reflect: true, attribute: 'lightbox-group' }) lightboxGroup = '';
  /** Whether the lightbox is open. Set or remove it to open and close the lightbox from code. */
  @property({ type: Boolean, reflect: true }) open = false;
  /** When the link in the image's `src` stops working, as an ISO 8601 date-time with a zone (`2026-12-14T10:00:00Z`). */
  @property({ type: String, reflect: true }) expires = '';
  /**
   * Address the Download link of the lightbox uses instead of the image's `src`. Its server must answer with
   * `Content-Disposition: attachment`, otherwise the page navigates to it.
   */
  @property({ type: String, reflect: true, attribute: 'download-src' }) downloadSrc = '';

  /** The image of the gallery on show, while the lightbox is open. */
  @state() private _shown: VoidImage | null = null;
  /** The lightbox was opened once: its dialog stays, so that it can fade out and be opened again. */
  private _hasViewer = false;
  /** Announced after moving to another image; empty on opening, when focus enters the dialog. */
  private _said = '';
  /** The open lightbox (of another image of the gallery, or this one) that shows this image. */
  private _viewer: VoidImage | null = null;

  /** Where the author's `<img>` is; `data-*` state is never written on it. */
  private _img: HTMLImageElement | null = null;
  private _failed = false;
  private _observer: MutationObserver | null = null;

  // The author's content stays on the host where it was written, before the rendered button and dialog. Only while a
  // lightbox (this image's, or of another one of the gallery) shows this image are its header and caption in there.
  protected readonly _projection = new ProjectionController(this, {
    regions: PARTS.map((name) => ({
      name,
      target: () => this._viewer?._slot(name),
      accepts: (node: Node) => (node as Element).localName === `void-image-${name}`,
      keepsPlace: true,
      scrolls: true,
    })),
    placement: 'end',
    onChange: () => this.requestUpdate(),
  });
  private readonly _scrolling = PARTS.map(() => new OverflowWatcher(() => this.requestUpdate(), 'y'));
  /** The slots of the last render: other ones mean that a recovery built the dialog anew. */
  private _slots: HTMLElement[] = [];
  /** How far the slots were scrolled when a morph began; the parts of another image return to them after the dialog. */
  private _scrollTops: number[] = [];
  /** What last had the focus in the lightbox. */
  private _focused: Element | null = null;
  /** Where the pointer went down in the lightbox. */
  private _pressed: EventTarget | null = null;

  protected readonly _overlay = new OverlayController(this, {
    kind: 'modal',
    surface: () => this._dialog,
    isOpen: () => this.open,
    setOpen: (open) => {
      this.open = open;
    },
    trigger: () => this.querySelector<HTMLElement>(':scope > .void-image-open'),
    initialFocus: () => this._dialog?.querySelector<HTMLElement>('.void-image-viewer-close') ?? null,
  });

  protected readonly _expiry = new ExpiryController(this, {
    src: () => this._src,
    expires: () => this.expires,
    fire: (reason: ExpireReason, src: string) => {
      this.dispatchEvent(new CustomEvent('void-expire', { bubbles: false, detail: { reason, src } }));
    },
  });

  private get _dialog(): HTMLDialogElement | null {
    return this.querySelector<HTMLDialogElement>(':scope > .void-image-viewer');
  }

  /** During a morph the dialog is parked outside this element: the slots are then those of the last render. */
  private _slot(name: (typeof PARTS)[number]): HTMLElement | null {
    const dialog = this._dialog;
    return (dialog ? dialog.querySelector<HTMLElement>(SLOTS[name]) : this._slots[PARTS.indexOf(name)]) ?? null;
  }

  /** Whether the author wrote this part, on the page or in the lightbox now. */
  private _has(name: (typeof PARTS)[number]): boolean {
    return !!this.querySelector(`:scope > void-image-${name}`) || this._projection.nodes(name).length > 0;
  }

  private get _opens(): boolean {
    return this.lightbox || !!this.lightboxGroup;
  }

  // ── The author's image ──

  private _findImage(): HTMLImageElement | null {
    return Array.from(this.querySelectorAll('img')).find((img) => !img.closest('.void-image-viewer, void-image-header, void-image-caption')) ?? null;
  }

  private get _src(): string {
    return this._img?.getAttribute('src') || this._img?.currentSrc || '';
  }

  private get _alt(): string {
    return this._img?.alt.trim() ?? '';
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // load and error do not bubble; they are seen on the way down.
    this.addEventListener('load', this._onLoad, true);
    this.addEventListener('error', this._onError, true);
    this.addEventListener('click', this._onStageClick);
    this._observer ??= new MutationObserver(this._onMutations);
    this._observer.observe(this, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset', 'alt', 'width', 'height'] });
    this._adopt();
    // Taken out and put back while open: on show again.
    if (this.open) this.requestUpdate();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('load', this._onLoad, true);
    this.removeEventListener('error', this._onError, true);
    this.removeEventListener('click', this._onStageClick);
    this._observer?.disconnect();
    // A move connects again in the same task. Taken out for good, it hands back what it borrowed, or gets back its own.
    queueMicrotask(() => {
      if (this.isConnected) return;
      this._show(null);
      this._viewer?.requestUpdate();
    });
  }

  private _onMutations = (records: MutationRecord[]): void => {
    this._keepFocus();
    const img = this._findImage();
    if (img !== this._img) return this._adopt();
    if (!img) return;
    let changed = false;
    let source = false;
    for (const r of records) {
      if (r.target !== img || r.type !== 'attributes') continue;
      changed = true;
      if (r.attributeName === 'src' || r.attributeName === 'srcset') source = true;
    }
    if (!changed) return;
    // The browser keeps drawing the old picture until the new one is there: only an empty frame is busy.
    if (source) this._setState(this._src !== '' && img.naturalWidth === 0, false);
    this._changed();
  };

  /** Takes up the image written inside, which may have loaded (or failed) before this element was defined. */
  private _adopt(): void {
    const img = (this._img = this._findImage());
    const src = this._src;
    this._setState(!!img && src !== '' && !img.complete, false);
    if (img && src && img.complete && img.naturalWidth === 0) {
      // Failed, or an SVG with no size of its own: decoding tells them apart.
      img.decode?.().catch(() => {
        if (this._img === img && this._src === src && img.naturalWidth === 0) this._fail(src);
      });
    }
    this._changed();
  }

  /** The image, its size, its text or its link changed. */
  private _changed(): void {
    const img = this._img;
    const width = Number(img?.getAttribute('width')) || img?.naturalWidth || 0;
    const height = Number(img?.getAttribute('height')) || img?.naturalHeight || 0;
    this.setHostStyle('--_void-image-ratio', width && height ? String(width / height) : null);
    this.requestUpdate();
  }

  private _setState(busy: boolean, failed: boolean): void {
    this._failed = failed;
    this.setHostAttribute('aria-busy', busy ? 'true' : null);
    this.setHostAttribute('failed', failed ? '' : null);
  }

  private _onLoad = (e: Event): void => {
    if (e.target !== this._img) return;
    this._setState(false, false);
    this._changed();
  };

  private _onError = (e: Event): void => {
    if (e.target === this._img) this._fail(this._src);
  };

  private _fail(src: string): void {
    this._setState(false, true);
    this._expiry.failed(src);
    this._changed();
  }

  // ── Lightbox ──

  /** The images of the gallery, in document order: the group's, or this one. */
  private _gallery(): VoidImage[] {
    const group = this.lightboxGroup;
    if (!group) return [this];
    const root = this.getRootNode() as ParentNode;
    const all = Array.from(root.querySelectorAll<VoidImage>(this.localName));
    return all.filter((el) => el === this || (el.lightboxGroup === group && !!el._img));
  }

  /** Puts another image on show (null: none), with its header and caption, and gives back those of the last one. */
  private _show(next: VoidImage | null): void {
    const last = this._shown;
    if (last === next) return;
    const active = (this.getRootNode() as Document | ShadowRoot).activeElement;
    if (last && active && PARTS.some((name) => this._slot(name)?.contains(active))) this._focusClose();
    this._shown = next;
    this._scrollTops = [];
    for (const slot of this._slots) slot.scrollTop = 0;
    for (const image of [last, next]) if (image?._viewer) image._projection.giveBack();
    if (last) {
      // An image opened from code over this lightbox goes on showing itself.
      last._viewer = last._shown === last ? last : null;
      if (last !== this) last.requestUpdate();
    }
    if (next) {
      next._viewer = this;
      if (next !== this) next.requestUpdate();
    }
  }

  private _focusClose(): void {
    this._dialog?.querySelector<HTMLElement>('.void-image-viewer-close')?.focus({ preventScroll: true });
  }

  /** The application removed what had the focus in a part: the keys of the lightbox keep working. */
  private _keepFocus(): void {
    if (!this.open || !this._focused || this._focused.isConnected) return;
    this._focused = null;
    const active = (this.getRootNode() as Document | ShadowRoot).activeElement;
    if (!active || active === this.ownerDocument.body) this._focusClose();
  }

  protected override willUpdate(changed: Map<string, unknown>): void {
    super.willUpdate(changed);
    if (this.open) {
      this._hasViewer = true;
      // The image on show was taken out of the page: back to the one the gallery was opened from.
      if (!this._shown?.isConnected) this._show(this);
    } else if (changed.has('open')) {
      this._said = '';
      this._show(null);
    }
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    // Another image's lightbox shows this one: its link, text and parts are drawn there.
    if (this._viewer !== this) this._viewer?.requestUpdate();
    if (!this._hasViewer) return;
    const slots = PARTS.flatMap((name) => this._slot(name) ?? []);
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
    this._keepFocus();
  }

  override voidBeforeMorph(incoming?: Element | null): boolean {
    if (this.open && this._dialog) this._scrollTops = this._slots.map((slot) => slot.scrollTop);
    return super.voidBeforeMorph(incoming);
  }

  private _press = (e: MouseEvent): void => {
    this._overlay.requestOpen(e.detail === 0 ? 'keyboard' : 'trigger');
  };

  private _close = (): void => {
    this._overlay.requestClose('close-button');
  };

  /**
   * A press beside the picture. The dialog fills the window, so it has no outside of its own. One that went down
   * elsewhere (text of the caption selected with the pointer ending beside it) is none.
   */
  private _onStageClick = (e: Event): void => {
    const target = e.target as Element;
    const pressed = this._pressed;
    this._pressed = null;
    if (!target.matches('.void-image-viewer-stage, .void-image-viewer-body, .void-image-viewer-foot') || (pressed && pressed !== target)) return;
    if (target.closest('.void-image-viewer') === this._dialog) this._overlay.requestClose('outside');
  };

  private _onKeydown = (e: KeyboardEvent): void => {
    const target = e.composedPath()[0] as HTMLElement;
    if (target.isContentEditable || target.matches(TAKES_ARROWS)) return;
    // An image inside the header or the caption, opened over this one, has keys of its own.
    if (target.closest('.void-image-viewer') !== this._dialog && this.contains(target)) return;
    const action = actionFor(this, e);
    if (action !== 'next' && action !== 'previous') return;
    if (this._gallery().length < 2) return;
    e.preventDefault();
    this._step(action === 'next' ? 1 : -1);
  };

  private _step(by: 1 | -1): void {
    const gallery = this._gallery();
    const index = gallery.indexOf(this._shown ?? this) + by;
    const next = gallery[index];
    if (!next) return;
    this._show(next);
    this._said = [msg(this, 'image.position', { index: index + 1, count: gallery.length }), next._alt].filter(Boolean).join(', ');
  }

  render() {
    return html`
      ${this._opens && this._img && !this._failed
        ? html`<button type="button" class="void-image-open" aria-haspopup="dialog" aria-label=${msg(this, 'image.open', { alt: this._alt })} @click=${this._press}></button>`
        : nothing}
      ${this._hasViewer ? this._renderViewer() : nothing}
    `;
  }

  private _renderViewer() {
    const shown = this._shown ?? this;
    const gallery = this.open ? this._gallery() : [this];
    const index = Math.max(0, gallery.indexOf(shown));
    const n = (value: number): string => {
      try {
        return new Intl.NumberFormat(localeOf(this)).format(value);
      } catch {
        return String(value);
      }
    };
    const slot = (i: 0 | 1) =>
      html`<div
        class=${`void-image-viewer-${PARTS[i]}`}
        ?hidden=${!this.open || !shown._has(PARTS[i])}
        ?data-void-lent=${shown !== this}
        tabindex=${this._scrolling[i].overflowing ? '0' : nothing}
      ></div>`;
    return html`<dialog
      class="void-image-viewer"
      data-void-surface="media"
      aria-label=${msg(this, 'image.viewer')}
      @keydown=${this._onKeydown}
      @focusin=${(e: Event) => (this._focused = e.target as Element)}
      @pointerdown=${(e: Event) => (this._pressed = e.target)}
    >
      <div class="void-image-viewer-bar">
        ${slot(0)}
        <span class="void-image-viewer-title" aria-hidden="true" ?hidden=${shown._has('header')}>${this.open ? shown._alt : ''}</span>
        ${gallery.length > 1 ? html`<span class="void-image-viewer-count" aria-hidden="true">${n(index + 1)} / ${n(gallery.length)}</span>` : nothing}
        ${shown._renderDownload(msg(this, 'image.download'))}
        <button type="button" class="void-image-viewer-close" aria-label=${msg(this, 'close')} @click=${this._close}></button>
      </div>
      <div class="void-image-viewer-body">
        <div class="void-image-viewer-stage">
          ${keyed(shown, shown._renderLarge(this.open))}
        </div>
        <div class="void-image-viewer-foot">${slot(1)}</div>
      </div>
      ${gallery.length > 1
        ? html`
            <button type="button" class="void-image-viewer-previous" aria-label=${msg(this, 'image.previous')} aria-disabled=${index === 0 ? 'true' : nothing} @click=${() => this._step(-1)}></button>
            <button type="button" class="void-image-viewer-next" aria-label=${msg(this, 'image.next')} aria-disabled=${index === gallery.length - 1 ? 'true' : nothing} @click=${() => this._step(1)}></button>
          `
        : nothing}
      <span class="void-image-viewer-status" role="status">${this._said}</span>
    </dialog>`;
  }

  /** A link to `src` gets a new tab, as the browser may open it instead of saving it. `download-src` is always saved. */
  private _renderDownload(label: string) {
    const saved = this.downloadSrc;
    const href = saved || this._src;
    if (!href) return nothing;
    return html`<a class="void-image-viewer-download" href=${href} download target=${saved ? nothing : '_blank'} rel=${saved ? nothing : 'noopener'} aria-label=${label}></a>`;
  }

  /** The large picture: the same file, or the largest of its `srcset`. A failure counts as one of this image's link. */
  private _renderLarge(open: boolean) {
    const img = this._img;
    if (!img || !open) return nothing;
    const srcset = img.getAttribute('srcset');
    const src = img.closest('picture') ? img.currentSrc || this._src : this._src;
    return html`<img
      srcset=${srcset || nothing}
      sizes=${srcset ? '100vw' : nothing}
      src=${src || nothing}
      width=${img.getAttribute('width') || img.naturalWidth || nothing}
      height=${img.getAttribute('height') || img.naturalHeight || nothing}
      alt=${img.alt}
      @error=${() => this._expiry.failed()}
    >`;
  }
}

if (!customElements.get('void-image')) {
  customElements.define('void-image', VoidImage);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-image': VoidImage;
  }
}
