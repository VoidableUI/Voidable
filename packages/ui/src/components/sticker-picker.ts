import { html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { stickerPickerKeys } from '../keymaps/pickers.js';
import { langOf, msg, nameHost } from '../messages.js';
import { PartsController } from '../parts.js';
import { parsePictures, PickerGrid, type JsonSource } from '../picker-grid.js';
import { ProjectionController } from '../projection.js';

/** A picture an application puts in the picker with `stickers`. */
export interface StickerEntry {
  /** Opaque, unique identity: what `void-select` returns. Independent of the label and the image. */
  value: string;
  /** Accessible name and tooltip, searched, and drawn when the image fails to load. Need not be unique. */
  label: string;
  /** Address of the image. */
  src: string;
  /** Address of a still image, used in place of an animated `src` under `prefers-reduced-motion: reduce`. */
  still?: string;
  /** More words the search finds the entry by. */
  keywords?: string[];
  /** The tab the entry is under, headed with this text; without one it is under All only. */
  category?: string;
}

const EMPTY = 'void-sticker-picker-empty';
/** Longest edge, in pixels, of the still frame drawn of a picture under reduced motion. */
const STILL_EDGE = 384;

/**
 * A searchable grid of larger pictures an application supplies, such as stickers and GIFs its users uploaded, with
 * category tabs and 2D keyboard grid navigation. It has no pictures of its own and calls no service.
 *
 * Compose inside `<void-popover close-on-select>` for an anchored picker popup, beside a `<void-emoji-picker>` in
 * `<void-tabs>` where both are wanted. Selecting a sticker fires `void-select` with `{ value, item, label }`.
 *
 * One optional part, `<void-sticker-picker-empty>`: what to show while there are no stickers at all, with room for the
 * application's own upload button.
 *
 * Only the pictures in sight load and play. A set too large to send at once comes in pages from the application: see
 * `manual`.
 *
 * @fires {CustomEvent<{ value: string; item: HTMLElement; label: string }>} void-select - Fired when a sticker is chosen.
 * @fires {CustomEvent<{ value: string }>} void-input - With `manual`: the text in the search box changed (per keystroke; `detail.value` is the text). Answer by replacing `stickers`.
 * @fires {CustomEvent<{ value: string }>} void-load-more - With `manual`: the user nears the end of the stickers. Append the next page to `stickers`; `detail.value` is the text in the search box. Fires again only after entries were added. Does not bubble.
 */
export class VoidStickerPicker extends VoidElement {
  /** Key bindings for this element's actions, as JSON; `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = stickerPickerKeys;

  /** Hide the search input above the grid. */
  @property({ type: Boolean, attribute: 'hide-search', reflect: true }) hideSearch = false;
  /** Number of columns in the grid (clamped to 2–8). Previews shrink where the columns do not fit. */
  @property({ type: Number, reflect: true }) columns = 3;
  /** Custom placeholder for the search box (defaults to `stickerPicker.search` message). */
  @property({ type: String }) placeholder = '';
  /** Size of the previews: `sm` (64px), `md` (96px, default) or `lg` (128px). */
  @property({ type: String, reflect: true }) size: 'sm' | 'md' | 'lg' = 'md';
  /**
   * The application supplies the stickers for each search: `void-input` carries the text, and the `stickers` you then
   * set are shown as they are, unfiltered. `void-load-more` asks for the next page of them. For sets too large to send
   * at once.
   */
  @property({ type: Boolean, reflect: true }) manual = false;

  protected readonly _projection = new ProjectionController(this, { placement: 'start' });

  private readonly _parts = new PartsController(this, {
    tags: [EMPTY],
    onChange: () => {
      const part = this._parts.one(EMPTY);
      if (part) this._parts.set(part, 'hidden', !this._bare());
      if (!!part !== this._hasPart) this.requestUpdate();
    },
  });
  /** Whether the author wrote the empty part, as of the last render. */
  private _hasPart = false;

  private readonly _picker = new PickerGrid(
    this,
    { columns: { min: 2, max: 8, fallback: 3 }, untitled: '', frame: STILL_EDGE, inSight: true },
    'void-sticker-picker',
  );

  private _stickers: StickerEntry[] = [];
  private _source: JsonSource = { value: null };
  /** The application has set `stickers`, if only to an empty list. */
  private _answered = false;
  /**
   * The pictures, as an array or JSON array string of `{ value, label, src, still?, keywords?, category? }`. `value` is
   * an opaque id and what `void-select` returns; a new `src` for the same `value` replaces the picture in place. Not
   * reflected to the attribute.
   * @default []
   */
  @property({ attribute: 'stickers' })
  get stickers(): StickerEntry[] { return this._stickers; }
  set stickers(input: StickerEntry[]) {
    const parsed = parsePictures(input, 'stickers', this._source, (subject, message) =>
      this.reportDev('invalid-attribute', subject, message),
    );
    if (!parsed) return;
    this._answered = input != null;
    this._stickers = parsed;
    this._picker.setPictures(input, parsed);
    this.requestUpdate('stickers');
  }

  /** There is nothing to search: no sticker, and no search or first page under way. */
  private _bare(): boolean {
    const { pictures, query, searching } = this._picker;
    return !pictures.length && !query.trim() && !searching && (this._answered || !this.manual);
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.setHostAttribute('role', 'region');
  }

  protected willUpdate(changed: Map<string, unknown>): void {
    super.willUpdate(changed);
    this._picker.willUpdate();
    this._hasPart = !!this._parts.one(EMPTY);
  }

  protected updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    this.setHostStyle('--_void-sticker-columns', String(this._picker.columns()));
    nameHost(this, msg(this, 'stickerPicker.label'), (n, v) => this.setHostAttribute(n, v));
    this._parts.sync();
    this._picker.updated();
  }

  /** The line in place of the grid: nothing found, nothing there (unless the part says it), or nothing yet. */
  private _note(): string {
    if (this._bare()) return this._hasPart ? '' : msg(this, 'stickerPicker.empty');
    return this._answered || !this.manual ? msg(this, 'stickerPicker.noResults') : '';
  }

  protected render() {
    const picker = this._picker;
    const lang = langOf(this);
    const categories = [...picker.categories];
    // The All tab has the empty name, which no category of an application has.
    const category = picker.category && picker.categories.has(picker.category) ? picker.category : '';
    const entries = picker.filter(picker.pictures, category || null, lang);
    const note = entries.length ? '' : this._note();
    const searchLabel = this.placeholder || msg(this, 'stickerPicker.search');
    // Nothing to search in an empty picker. Under manual the box stays once there was something: it may have focus.
    const search = !this.hideSearch && !(this._bare() && !picker.seen.size);

    return html`
      ${search ? picker.search(searchLabel) : nothing}
      ${categories.length
        ? picker.tabs(
            [{ value: '', label: msg(this, 'stickerPicker.all') }, ...categories.map((c) => ({ value: c, label: c }))],
            category,
            msg(this, 'stickerPicker.categories'),
          )
        : nothing}
      ${picker.grid(entries, msg(this, 'stickerPicker.label'), lang)}
      ${note ? html`<div class="void-sticker-picker-note" role="status">${note}</div>` : nothing}
    `;
  }
}

if (!customElements.get('void-sticker-picker')) {
  customElements.define('void-sticker-picker', VoidStickerPicker);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-sticker-picker': VoidStickerPicker;
  }
}
