import { html, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { VoidElement } from '../base.js';
import { ExpiryController, type ExpireReason } from '../expiry.js';
import { actionFor, keysConverter, type KeyOverrides } from '../keys.js';
import { imageKeys } from '../keymaps/image.js';
import { localeOf, msg } from '../messages.js';
import { OverlayController } from '../overlay.js';
import { ProjectionController } from '../projection.js';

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
 * close it, and focus returns to the image it was opened from.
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

  // The author's content stays on the host, before the rendered button and dialog.
  protected readonly _projection = new ProjectionController(this, {
    regions: [{ name: 'image', target: 'before' }],
  });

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

  private get _opens(): boolean {
    return this.lightbox || !!this.lightboxGroup;
  }

  // ── The author's image ──

  private _findImage(): HTMLImageElement | null {
    return Array.from(this.querySelectorAll('img')).find((img) => !img.closest('.void-image-viewer')) ?? null;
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
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('load', this._onLoad, true);
    this.removeEventListener('error', this._onError, true);
    this.removeEventListener('click', this._onStageClick);
    this._observer?.disconnect();
  }

  private _onMutations = (records: MutationRecord[]): void => {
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
    this._viewer?.requestUpdate();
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

  private _show(next: VoidImage | null): void {
    if (this._shown === next) return;
    if (this._shown) this._shown._viewer = null;
    this._shown = next;
    if (next) next._viewer = this;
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
    // Another image's lightbox shows this one: its link is drawn there.
    if (changed.has('downloadSrc') && this._viewer !== this) this._viewer?.requestUpdate();
  }

  private _press = (e: MouseEvent): void => {
    this._overlay.requestOpen(e.detail === 0 ? 'keyboard' : 'trigger');
  };

  private _close = (): void => {
    this._overlay.requestClose('close-button');
  };

  /** A press beside the picture. The dialog fills the window, so it has no outside of its own. */
  private _onStageClick = (e: Event): void => {
    if ((e.target as Element).matches('.void-image-viewer-stage')) this._overlay.requestClose('outside');
  };

  private _onKeydown = (e: KeyboardEvent): void => {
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
    return html`<dialog class="void-image-viewer" aria-label=${msg(this, 'image.viewer')} @keydown=${this._onKeydown}>
      <div class="void-image-viewer-bar">
        <span class="void-image-viewer-caption" aria-hidden="true">${shown._alt}</span>
        ${gallery.length > 1 ? html`<span class="void-image-viewer-count" aria-hidden="true">${n(index + 1)} / ${n(gallery.length)}</span>` : nothing}
        ${shown._renderDownload(msg(this, 'image.download'))}
        <button type="button" class="void-image-viewer-close" aria-label=${msg(this, 'close')} @click=${this._close}></button>
      </div>
      <div class="void-image-viewer-stage">
        ${keyed(shown, shown._renderLarge(this.open))}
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
