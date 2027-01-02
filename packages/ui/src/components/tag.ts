import { html, nothing, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { ProjectionController } from '../projection.js';
import { msg } from '../messages.js';
import { colorOf } from '../name-color.js';
import { spokenText } from '../native-label.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { overlayKeys } from '../keymaps/overlay.js';
import { OverlayController } from '../overlay.js';

/** How many colours the theme has for tags: `--void-color-tag-1` to `--void-color-tag-5`. */
const COLORS = 5;

/**
 * Removable label chip for selected filters, applied tags, and multi-value inputs.
 *
 * Inside a `<void-list>` or an element with `role="list"` a tag is a list item (`role="listitem"`);
 * anywhere else it has no role.
 *
 * The remove button is named after the tag's text ("Remove Design"), and follows it when it changes.
 *
 * With `color="auto"` or `"neutral"`, or with a colour of its own in the custom property `--void-tag-color`, a tag is a
 * soft fill without an outline, and a long text ends in "…" (the setting `--void-tag-width`). The whole text appears on
 * pointer hover, and in a tooltip while a link or the remove button in the tag has keyboard focus (Escape hides it).
 *
 * @fires {CustomEvent} void-remove - The remove button of a `removable` tag was pressed. Bubbles. Cancelable:
 *   `preventDefault()` keeps the tag in the page so the application (or a framework's list state) removes it;
 *   otherwise the tag removes itself afterwards.
 */
export class VoidTag extends VoidElement {
  /** Key bindings for this element's actions, as JSON (`{"close":["Escape"]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = overlayKeys;

  /**
   * Status colour: `default`, `error`, `warning`, `caution`, `success`, `info`, `notice` or `highlight`. `auto` picks one
   * of five fixed colours from the text, so that the same tag has the same colour in every application; it has no
   * meaning. `neutral` is the same shape in grey, for a count such as "+2".
   */
  @property({ type: String, reflect: true }) color: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight' | 'auto' | 'neutral' = 'default';
  /**
   * With `color="auto"`, the text the colour is picked from instead of the tag's own, such as a stable id. A tag that
   * is renamed or translated then keeps its colour.
   */
  @property({ type: String, reflect: true, attribute: 'color-key' }) colorKey: string = '';
  /** Show a remove button. Clicking it fires `void-remove` and then removes the tag from the page, unless that event is cancelled. */
  @property({ type: Boolean, reflect: true }) removable = false;
  /** Size step: `sm`, `md` (default) or `lg`. */
  @property({ type: String, reflect: true }) size: 'sm' | 'md' | 'lg' = 'md';

  // Consumer content stays on the host, before the rendered remove button.
  protected readonly _projection = new ProjectionController(this, {
    regions: [{ name: 'label', target: 'before' }],
  });

  /** Watches the tag's text, which names the remove button and picks the colour. Only while one of them needs it. */
  private _textWatch: MutationObserver | null = null;
  /** The text the remove button was last named after. */
  private _named = '';
  /** The shortened text is shown whole, over the tag. */
  @state() private _whole = false;
  /** The `title` is this element's, not the author's. */
  private _hinted = false;
  /** Made when a shortened text is first shown whole: most tags never need it. */
  private _overlay: OverlayController | null = null;

  /**
   * A list item only inside a list: a `<void-list>` or an element with `role="list"` (a row of tags marked
   * up as a list). Anywhere else a tag is a plain chip with no role, as `listitem` outside a list is invalid.
   */
  connectedCallback(): void {
    super.connectedCallback();
    const parent = this.parentElement;
    const inList = !!parent && (parent.localName === 'void-list' || parent.getAttribute('role') === 'list');
    this.setHostAttribute('role', inList ? 'listitem' : null);
    this._watchText();
    this.addEventListener('focusin', this._onFocusIn);
    this.addEventListener('focusout', this._onFocusOut);
    this.addEventListener('pointerenter', this._onPointerEnter);
    this.addEventListener('pointerleave', this._onPointerLeave);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._textWatch?.disconnect();
    this.removeEventListener('focusin', this._onFocusIn);
    this.removeEventListener('focusout', this._onFocusOut);
    this.removeEventListener('pointerenter', this._onPointerEnter);
    this.removeEventListener('pointerleave', this._onPointerLeave);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('removable') || changed.has('color') || changed.has('colorKey')) this._watchText();
    // What had focus is gone (not every browser says so), or the text fits now.
    if (this._whole && (!this._holdsFocus() || !this._isCut())) this._overlay?.requestClose('blur');
  }

  private _watchText(): void {
    this._textWatch?.disconnect();
    this._pickColor();
    if (!this.isConnected || !(this.removable || (this.color === 'auto' && !this.colorKey.trim()))) return;
    this._textWatch ??= new MutationObserver(() => {
      this._pickColor();
      this._renameIfChanged();
    });
    this._textWatch.observe(this, {
      subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ['aria-label', 'aria-hidden', 'alt'],
    });
    // What changed before the watch began: while the tag was out of the page, or between render and now.
    this._renameIfChanged();
  }

  private _renameIfChanged(): void {
    if (this.hasUpdated && this.removable && this._text() !== this._named) this.requestUpdate();
  }

  /** Tells the theme which colour to draw. */
  private _pickColor(): void {
    const color = this.color === 'auto' ? (colorOf(this.colorKey, COLORS) ?? colorOf(this._shown(), COLORS)) : null;
    // The parser may not have read the text yet: a number the server wrote stays until then.
    if (color || this.hasUpdated) this.setHostAttribute('data-void-color', color);
  }

  /** What the author wrote in the tag, as the page shows it: not what the tag draws, and white space as one space. */
  private _shown(): string {
    let text = '';
    for (const node of this.childNodes) {
      if (node.nodeType === Node.TEXT_NODE || (node instanceof Element && !node.matches('.void-tag-close, .void-tag-whole-name'))) text += node.textContent;
    }
    return text.replace(/\s+/g, ' ').trim();
  }

  /** Whether the theme had to shorten the text. */
  private _isCut(): boolean {
    const style = getComputedStyle(this);
    if (style.textOverflow !== 'ellipsis') return false;
    const range = this.ownerDocument.createRange();
    range.selectNodeContents(this);
    const own = this.querySelector(':scope > :is(.void-tag-close, .void-tag-whole-name)');
    if (own) range.setEndBefore(own);
    const room = this.getBoundingClientRect().width - parseFloat(style.paddingInlineStart) - parseFloat(style.paddingInlineEnd);
    return range.getBoundingClientRect().width > room + 0.5;
  }

  private _holdsFocus(): boolean {
    const active = (this.getRootNode() as Document | ShadowRoot).activeElement;
    return !!active && this.contains(active);
  }

  /** Keyboard focus only, as for a tooltip: a click is no request to read the text. */
  private _onFocusIn = (e: FocusEvent): void => {
    if (!(e.target as Element).matches(':focus-visible') || !this._isCut()) return;
    this._overlay ??= new OverlayController(this, {
      kind: 'tooltip',
      events: false,
      surface: () => this.querySelector<HTMLElement>(':scope > .void-tag-whole-name'),
      isOpen: () => this._whole,
      setOpen: (open) => {
        this._whole = open;
      },
      anchor: () => this,
      hostStyle: (property, value) => this.setHostStyle(property, value),
      placement: () => ({ side: 'top', align: 'start' }),
    });
    this._onPointerLeave();
    this._overlay.requestOpen('focus');
  };

  private _onFocusOut = (e: FocusEvent): void => {
    if (!(e.relatedTarget instanceof Node && this.contains(e.relatedTarget))) this._overlay?.requestClose('blur');
  };

  /** The browser's own tooltip, for the pointer. Written only while it is needed: a screen reader would read the text twice. */
  private _onPointerEnter = (): void => {
    if (this._whole || this.hasAttribute('title') || !this._isCut()) return;
    this._hinted = true;
    this.setHostAttribute('title', this._shown());
  };

  private _onPointerLeave = (): void => {
    if (this._hinted) this.setHostAttribute('title', null);
    this._hinted = false;
  };

  /** The tag's own text, without the remove button. */
  private _text(): string {
    return spokenText(this, this.querySelector(':scope > .void-tag-close')).replace(/\s+/g, ' ').trim();
  }

  render() {
    if (!this.removable && !this._whole) return nothing;
    const name = (this._named = this._text());
    const label = name ? msg(this, 'removeItem', { name }) : msg(this, 'remove');
    return html`${this.removable ? html`<button type="button" class="void-tag-close" aria-label=${label} @click="${this._remove}">×</button>` : nothing}${
      // Hidden from screen readers, which read the whole text in the tag.
      this._whole ? html`<span class="void-tag-whole-name" popover="manual" aria-hidden="true">${this._shown()}</span>` : nothing
    }`;
  }

  private _remove(): void {
    const go = this.dispatchEvent(new CustomEvent('void-remove', { bubbles: true, composed: true, cancelable: true }));
    if (!go) return;
    this.remove();
  }
}

if (!customElements.get('void-tag')) {
  customElements.define('void-tag', VoidTag);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-tag': VoidTag;
  }
}
