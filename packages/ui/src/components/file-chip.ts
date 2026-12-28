import { html, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { ProjectionController } from '../projection.js';
import { styleProps } from '../style-props.js';
import { ExpiryController } from '../expiry.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { overlayKeys } from '../keymaps/overlay.js';
import { OverlayController } from '../overlay.js';
import { fileKind, formatBytes, isSvg } from '../files.js';
import { localeOf, msg, nameHost } from '../messages.js';

const ACTIONS = 'void-file-chip-actions';

/** Letters and digits of the right-to-left scripts (Hebrew, Arabic, Syriac, Thaana, N'Ko and their presentation forms). */
const RTL = '\\u0590-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufefc';
const RTL_CHAR = new RegExp(`[${RTL}]`, 'u');
const RTL_START = new RegExp(`^[^\\p{L}${RTL}]*[${RTL}]`, 'u');

/**
 * A right-to-left name that ends in left-to-right words (`תקציב Q3`): what comes before those words, and the words.
 * An extension after them continues them. Not when they begin in a bracket: then the extension stands on its own.
 * Each step reads the name once: a name comes from anyone, and one pattern for all of it backtracks for seconds.
 */
function splitLtrEnd(stem: string): [start: string, tail: string] {
  if (!RTL_START.test(stem)) return [stem, ''];
  const end = stem.split(RTL_CHAR).at(-1)!;
  const gap = /^[^\p{L}([{]*(?=\p{L})/u.exec(end);
  if (!gap) return [stem, ''];
  const at = stem.length - end.length + gap[0].length;
  return [stem.slice(0, at), stem.slice(at)];
}

/** `progress=""` is an upload of unknown length; a missing attribute is no upload. */
const progressConverter = {
  fromAttribute(value: string | null): number | '' | null {
    if (value === null) return null;
    const n = Number(value);
    return value.trim() === '' || Number.isNaN(n) ? '' : n;
  },
  toAttribute: (value: number | '' | null | undefined): string | null => (value === null || value === undefined ? null : String(value)),
};

/**
 * One file: its name, size and a thumbnail or type icon. The same chip shows a file being attached (in an
 * `<void-attachment-tray>`) and a file that was sent.
 *
 * It is uploading while `progress` is set, failed while `error` holds a message (with a Retry button), and ready
 * otherwise; a ready chip with an `href` is a download link. The chip only reports what the user asked for
 * (`void-remove`, `void-retry`): the application uploads, removes the chip and changes its attributes.
 *
 * A name too long for the chip is shortened. The whole of it appears in a tooltip while the link or a button of the
 * chip has keyboard focus (Escape hides it), and on pointer hover. Focus on your own controls does not show it.
 *
 * An SVG is never drawn as a thumbnail, it gets the image icon.
 *
 * Your own controls (a button that opens a menu) go in a `<void-file-chip-actions>` inside it, drawn before the remove
 * button. Pressing them does not download the file.
 *
 * @fires {CustomEvent<{ value: string }>} void-remove - The remove button was pressed. The chip stays until you remove it.
 * @fires {CustomEvent<{ value: string }>} void-retry - The Retry button of a failed chip was pressed.
 * @fires {CustomEvent<{ reason: 'expires'; src: string }>} void-expire - The link in `href` is about to expire (30 seconds before `expires`): set a fresh `href` and `expires`. At most once per `href`. Does not bubble.
 */
export class VoidFileChip extends VoidElement {
  /** Key bindings for this element's actions, as JSON (`{"close":["Escape"]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = overlayKeys;

  /** Id of the file among the others, sent back in `void-remove` and `void-retry`. */
  @property({ type: String, reflect: true }) value = '';
  /** File name. The end of a long name (the extension) stays visible. */
  @property({ type: String, reflect: true }) name = '';
  /** Size in bytes, shown in the units of the element's language. */
  @property({ type: Number, reflect: true }) bytes: number | null = null;
  /** MIME type; chooses the icon. Without it the extension of `name` does. */
  @property({ type: String, reflect: true }) type = '';
  /** Address of a small picture of the file (a `blob:` URL of a chosen image, say). An SVG is not drawn. */
  @property({ type: String, reflect: true }) thumbnail = '';
  /** How much is uploaded, 0 to 100. Set means uploading: empty (`progress=""`) while the amount is unknown, and removed when done. */
  @property({ reflect: true, converter: progressConverter }) progress: number | '' | null = null;
  /** Text shown while uploading, in place of the percentage or "Uploading" (`Finishing…` while the server stores the file). Used only while `progress` is set and there is no `error`. */
  @property({ type: String, reflect: true, attribute: 'progress-text' }) progressText = '';
  /** Why the upload failed. While set, the message replaces the size, on as many lines as it needs, and a Retry button appears. */
  @property({ type: String, reflect: true }) error = '';
  /** Leave out the Retry button of a failed chip (a file that can never be accepted). */
  @property({ type: Boolean, reflect: true, attribute: 'hide-retry' }) hideRetry = false;
  /** Show a remove button. */
  @property({ type: Boolean, reflect: true }) removable = false;
  /** Address the file is downloaded from. The name of a ready chip becomes the link. */
  @property({ type: String, reflect: true }) href = '';
  /** When the link in `href` stops working, as an ISO 8601 date-time with a zone (`2026-12-14T10:00:00Z`). */
  @property({ type: String, reflect: true }) expires = '';

  /** The author's actions stand between Retry and the remove button, so that Tab reaches them in the order they are drawn. */
  protected readonly _projection = new ProjectionController(this, {
    placement: 'end',
    regions: [
      {
        name: 'actions',
        accepts: (node) => (node as Element).localName === ACTIONS,
        target: () => this.querySelector(':scope > .void-file-chip-end'),
      },
    ],
  });

  /** The thumbnail that could not be loaded: the icon is drawn instead. */
  @state() private _brokenThumbnail = '';
  /** The shortened name is shown whole, over the chip. */
  @state() private _wholeName = false;
  /** What the live region of a chip in a tray says. */
  private _said = '';
  private _hadFocus = false;

  protected readonly _expiry = new ExpiryController(this, {
    src: () => this.href,
    expires: () => this.expires,
    fire: (_reason, src) => {
      this.dispatchEvent(new CustomEvent('void-expire', { bubbles: false, detail: { reason: 'expires', src } }));
    },
  });

  protected readonly _overlay: OverlayController = new OverlayController(this, {
    kind: 'tooltip',
    events: false,
    surface: () => this.querySelector<HTMLElement>('.void-file-chip-whole-name'),
    isOpen: () => this._wholeName,
    setOpen: (open) => {
      this._wholeName = open;
    },
    anchor: () => this,
    hostStyle: (property, value) => this.setHostStyle(property, value),
    placement: () => ({ side: 'top', align: 'start' }),
  });

  override connectedCallback(): void {
    super.connectedCallback();
    this._syncRole();
    this.addEventListener('focusin', this._onFocusIn);
    this.addEventListener('focusout', this._onFocusOut);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('focusin', this._onFocusIn);
    this.removeEventListener('focusout', this._onFocusOut);
  }

  /** The chip's own link or a button of it, not one of the author's actions or what opens from them. */
  private _isOwn(el: Element | null): boolean {
    return !!el && this.contains(el) && !el.closest(ACTIONS);
  }

  /** Keyboard focus only, as for a tooltip: a click is no request to read the name. */
  private _onFocusIn = (e: FocusEvent): void => {
    if (this._isOwn(e.target as Element) && (e.target as Element).matches(':focus-visible') && this._isCut()) this._overlay.requestOpen('focus');
  };

  private _onFocusOut = (e: FocusEvent): void => {
    if (!this._isOwn(e.relatedTarget as Element | null)) this._overlay.requestClose('blur');
  };

  /** Whether the theme had to shorten the name, in either piece of its stem. */
  private _isCut(): boolean {
    return Array.from(this.querySelectorAll('.void-file-chip-stem')).some((part) => part.scrollWidth > part.clientWidth);
  }

  private get _inTray(): boolean {
    return !!this.closest('void-attachment-tray');
  }

  /** An item of the tray's list; on its own, a group named after the file. */
  private _syncRole(): void {
    const item = this._inTray;
    this.setHostAttribute('role', item ? 'listitem' : 'group');
    nameHost(this, item ? null : this.name || null, (name, value) => this.setHostAttribute(name, value));
  }

  protected override willUpdate(changed: Map<string, unknown>): void {
    super.willUpdate(changed);
    this._hadFocus = this.contains(this.ownerDocument.activeElement);
    // In a tray, the end of an upload is news; a chip that arrives finished or failed is not.
    if (!this.hasUpdated || !this._inTray) return;
    if (changed.has('error') && this.error) this._said = msg(this, 'fileChip.failed', { name: this.name, error: this.error });
    else if (changed.has('progress') && this.progress === null && !this.error) this._said = msg(this, 'fileChip.uploaded', { name: this.name });
    else if (this._uploading) this._said = '';
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    this._syncRole();
    // Pressing Retry takes the Retry button away: focus stays on the chip rather than falling to the page.
    if (this._hadFocus && !this.contains(this.ownerDocument.activeElement)) this._takeFocus();
    // The focused link or button is gone (not every browser says so), or the name fits now.
    if (this._wholeName && (!this._isOwn((this.getRootNode() as Document | ShadowRoot).activeElement) || !this._isCut())) this._overlay.requestClose('blur');
  }

  /** The chip's own link or button first, else the first of the author's actions that takes focus. */
  private _takeFocus(): void {
    const own = this.querySelector<HTMLElement>('a.void-file-chip-name, .void-file-chip-retry, .void-file-chip-remove');
    const actions = this.querySelectorAll<HTMLElement>(`${ACTIONS} :is(a[href], button, [tabindex])`);
    for (const el of own ? [own] : actions) {
      el.focus();
      if (this.contains(this.ownerDocument.activeElement)) return;
    }
  }

  private get _uploading(): boolean {
    return this.progress !== null && this.progress !== undefined && !this.error;
  }

  render() {
    const uploading = this._uploading;
    // The browser's own tooltip, for the pointer; not a second one over ours.
    const hint = this._wholeName ? nothing : this.name;
    return html`
      ${this._renderMedia()}
      <span class="void-file-chip-text">
        ${this.href && !uploading && !this.error
          ? html`<a class="void-file-chip-name" dir="auto" href=${this.href} download=${this.name} aria-label=${msg(this, 'fileChip.download', { name: this.name })} title=${hint}>${this._renderName()}</a>`
          : html`<span class="void-file-chip-name" dir="auto" title=${hint}>${this._renderName()}</span>`}
        ${this._renderDetail(uploading)}
      </span>
      ${this.error && !this.hideRetry
        ? html`<button type="button" class="void-file-chip-retry" aria-label=${msg(this, 'fileChip.retryFile', { name: this.name })} @click=${this._retry}>${msg(this, 'fileChip.retry')}</button>`
        : nothing}
      <span class="void-file-chip-end"></span>
      ${this.removable
        ? html`<button type="button" class="void-file-chip-remove" aria-label=${msg(this, 'removeItem', { name: this.name })} @click=${this._remove}></button>`
        : nothing}
      ${uploading ? this._renderProgress() : nothing}
      ${this._inTray ? html`<span class="void-file-chip-status" role="status">${this._said}</span>` : nothing}
      ${this._wholeName ? this._renderWholeName() : nothing}
    `;
  }

  private _renderMedia() {
    const src = this.thumbnail;
    if (src && src !== this._brokenThumbnail && !isSvg(this.type, this.name, src)) {
      return html`<span class="void-file-chip-media"><img src=${src} alt="" draggable="false" @error=${() => { this._brokenThumbnail = src; }}></span>`;
    }
    return html`<span class="void-file-chip-media" data-kind=${fileKind(this.type, this.name)} aria-hidden="true"></span>`;
  }

  /**
   * The name in two pieces, so that the theme can shorten the first and keep the extension. Left-to-right words at the
   * end of a right-to-left name are a piece of their own, because the extension is read after them.
   */
  private _renderName() {
    const dot = this.name.lastIndexOf('.');
    const cut = dot > 0 && this.name.length - dot <= 8 ? dot : this.name.length;
    const stem = this.name.slice(0, cut);
    const extension = this.name.slice(cut);
    const [start, tail] = extension ? splitLtrEnd(stem) : [stem, ''];
    return html`<span class="void-file-chip-stem">${start}</span>${tail ? html`<span class="void-file-chip-stem void-file-chip-tail">${tail}</span>` : nothing}${extension ? html`<span class="void-file-chip-extension">${extension}</span>` : nothing}`;
  }

  private _renderWholeName() {
    // eslint-disable-next-line lit-a11y/accessible-name -- a tooltip is named by its content, here an expression
    return html`<span class="void-file-chip-whole-name" role="tooltip" popover="manual"><span dir="auto">${this.name}</span></span>`;
  }

  private _renderDetail(uploading: boolean) {
    if (this.error) return html`<span class="void-file-chip-detail void-file-chip-error" dir="auto">${this.error}</span>`;
    let text = '';
    if (uploading) {
      text = this.progressText || (this.progress === '' ? msg(this, 'fileChip.uploading') : this._percent());
    } else if (this.bytes !== null && !Number.isNaN(this.bytes)) {
      text = formatBytes(this.bytes, localeOf(this));
    }
    return text ? html`<span class="void-file-chip-detail" dir="auto">${text}</span>` : nothing;
  }

  private get _amount(): number {
    return Math.min(100, Math.max(0, Number(this.progress) || 0));
  }

  private _percent(): string {
    try {
      return new Intl.NumberFormat(localeOf(this), { style: 'percent' }).format(this._amount / 100);
    } catch {
      return `${Math.round(this._amount)}%`;
    }
  }

  private _renderProgress() {
    const unknown = this.progress === '';
    return html`<span
      class="void-file-chip-progress"
      role="progressbar"
      aria-label=${msg(this, 'fileChip.uploadingFile', { name: this.name })}
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow=${unknown ? nothing : Math.round(this._amount)}
      aria-valuetext=${this.progressText || nothing}
      style=${styleProps({ '--_void-file-chip-progress': unknown ? null : `${this._amount}%` })}
    ></span>`;
  }

  private _remove = (): void => {
    this.dispatchEvent(new CustomEvent('void-remove', { bubbles: true, composed: true, detail: { value: this.value } }));
  };

  private _retry = (): void => {
    this.dispatchEvent(new CustomEvent('void-retry', { bubbles: true, composed: true, detail: { value: this.value } }));
  };
}

if (!customElements.get('void-file-chip')) {
  customElements.define('void-file-chip', VoidFileChip);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-file-chip': VoidFileChip;
  }
}
