import { html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { ExpiryController, type ExpireReason } from '../expiry.js';
import { imageKeys } from '../keymaps/image.js';
import { msg } from '../messages.js';
import { LightboxElement } from '../lightbox.js';
import { useProjection } from '../projection.js';

// The shared base lends the parts to the viewer with a ProjectionController of its own.
useProjection();

/**
 * Frame around a native `<img>`: a placeholder while it loads, a lightbox that shows it large, and a request for a
 * fresh link when a signed one expires.
 *
 * Write the `<img>` inside, with its own `src`, `alt`, `width` and `height` (the browser reserves the space from
 * these two, so nothing moves when the picture arrives) and `loading="lazy"` where it helps. It stays the element you
 * wrote: to replace the link set `src` on it, and an open lightbox shows the new one.
 *
 * With `lightbox` a press on the image shows it over the page. Images with the same `lightbox-group` open as one
 * gallery, together with any `<void-lightbox>` of that group (a document, a PDF view): the arrow keys and two buttons
 * move between them. Escape, the close button and a press beside the picture
 * close it, and focus returns to the image it was opened from. The page stays visible behind it, dimmed.
 *
 * The picture in the lightbox can be enlarged with its buttons, a pinch, a double tap or double click, Ctrl + wheel and
 * the keys `+`, `-` and `0`. While it is enlarged, dragging, a single press and the arrow keys move it.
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
 * @fires {CustomEvent<{ reason: 'trigger' | 'keyboard' | 'api' | 'browse' }>} void-show - A lightbox shows this image now: it opened on it (the reason of its `void-open`), or the user browsed to it in a gallery (`browse`). Fires on the image shown, whichever element the lightbox was opened from. Does not bubble.
 * @fires {CustomEvent<{ reason: 'escape' | 'outside' | 'close-button' | 'parent' | 'api' | 'browse' }>} void-hide - The lightbox no longer shows this image: the user browsed to another element (`browse`), or the lightbox closed (the reason of its `void-close`). Does not bubble.
 * @fires {CustomEvent<{ href: string }>} void-download - The Download link of the lightbox was pressed while it shows this image, before the browser follows it. `detail.href` is the link. Cancelable: cancel it to keep the browser from following the link and start the download yourself (for example with a freshly signed link). Fires on the image shown, whichever element the lightbox was opened from. Does not bubble.
 */
export class VoidImage extends LightboxElement {
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = imageKeys;

  /** Open the image large over the page when it is pressed. */
  @property({ type: Boolean, reflect: true }) lightbox = false;
  /** When the link in the image's `src` stops working, as an ISO 8601 date-time with a zone (`2026-12-14T10:00:00Z`). */
  @property({ type: String, reflect: true }) expires = '';

  /** Where the author's `<img>` is; `data-*` state is never written on it. */
  private _img: HTMLImageElement | null = null;
  private _failed = false;
  private _observer: MutationObserver | null = null;

  protected readonly _expiry = new ExpiryController(this, {
    src: () => this._src,
    expires: () => this.expires,
    fire: (reason: ExpireReason, src: string) => {
      this.dispatchEvent(new CustomEvent('void-expire', { bubbles: false, detail: { reason, src } }));
    },
  });

  private get _opens(): boolean {
    return this.lightbox || !!this.lightboxGroup;
  }

  protected override _trigger(): HTMLElement | null {
    return this.querySelector<HTMLElement>(':scope > .void-image-open');
  }

  protected override _showable(): boolean {
    return !!this._img;
  }

  protected override _name(): string {
    return this._alt;
  }

  protected override _viewerName(): string {
    return msg(this, 'image.viewer');
  }

  protected override _isPicture(): boolean {
    return true;
  }

  /** A link to `src` gets a new tab, as the browser may open it instead of saving it. `download-src` is always saved. */
  protected override _download(): { href: string; saved: boolean } | null {
    const href = this.downloadSrc || this._src;
    return href ? { href, saved: !!this.downloadSrc } : null;
  }

  // ── The author's image ──

  private _findImage(): HTMLImageElement | null {
    return Array.from(this.querySelectorAll('img')).find((img) => !this._withinOwn(img, '.void-lightbox-viewer, void-image-header, void-image-caption')) ?? null;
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
    this._observer ??= new MutationObserver(this._onMutations);
    this._observer.observe(this, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset', 'alt', 'width', 'height'] });
    this._adopt();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('load', this._onLoad, true);
    this.removeEventListener('error', this._onError, true);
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

  render() {
    return html`
      ${this._opens && this._img && !this._failed
        ? html`<button type="button" class="void-image-open" aria-haspopup="dialog" aria-label=${msg(this, 'image.open', { alt: this._alt })} @click=${this._press}></button>`
        : nothing}
      ${this._renderViewer()}
    `;
  }

  /** The large picture: the same file, or the largest of its `srcset`. A failure counts as one of this image's link. */
  protected override _renderLarge(open: boolean) {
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
