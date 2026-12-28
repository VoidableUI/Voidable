import { html, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { actionFor, keysConverter, type KeyOverrides } from '../keys.js';
import { emojiPickerKeys } from '../keymaps/pickers.js';
import { langOf, msg, nameHost } from '../messages.js';
import { idOf, isText, parseJsonArray, parsePictures, PickerGrid, type JsonSource, type PickerEntry } from '../picker-grid.js';
import { useProjection } from '../projection.js';
import type { CustomEmojiEntry, EmojiCategory, EmojiEntry } from '../emoji-data.js';
import { applySkinTone, EMOJI_SKIN_TONE_MODIFIERS, type EmojiSkinTone } from '../emoji-tones.js';

useProjection();

type CatalogModule = typeof import('../emoji-data.js');

const CATALOG_KEY = Symbol.for('@voidable/ui:emoji-catalog');
const CATALOG_PROMISE_KEY = Symbol.for('@voidable/ui:emoji-catalog-promise');

function cachedCatalog(): CatalogModule | undefined {
  return (globalThis as Record<symbol, CatalogModule | undefined>)[CATALOG_KEY];
}

function loadCatalog(): Promise<CatalogModule> {
  const existing = cachedCatalog();
  if (existing) return Promise.resolve(existing);
  const g = globalThis as Record<symbol, Promise<CatalogModule> | undefined>;
  return (g[CATALOG_PROMISE_KEY] ??= import('../emoji-data.js').then((mod) => {
    (globalThis as Record<symbol, CatalogModule | undefined>)[CATALOG_KEY] = mod;
    return mod;
  }));
}

/** The tab of the custom entries that name no category. */
const CUSTOM = 'custom';
type NamedCategory = 'all' | EmojiCategory | typeof CUSTOM;
type CategoryFilter = NamedCategory | (string & {});
type CategoryMessageKey = `emojiPicker.cat.${NamedCategory}`;
// Literal keys, so the message checker sees which strings this component writes.
const CATEGORY_MESSAGE_KEYS: Record<NamedCategory, CategoryMessageKey> = {
  all: 'emojiPicker.cat.all',
  smileys: 'emojiPicker.cat.smileys',
  people: 'emojiPicker.cat.people',
  animals: 'emojiPicker.cat.animals',
  food: 'emojiPicker.cat.food',
  travel: 'emojiPicker.cat.travel',
  activities: 'emojiPicker.cat.activities',
  objects: 'emojiPicker.cat.objects',
  symbols: 'emojiPicker.cat.symbols',
  flags: 'emojiPicker.cat.flags',
  custom: 'emojiPicker.cat.custom',
};
/** The tabs of the built-in catalog, in order; those of `custom` follow. */
const CATEGORIES = (Object.keys(CATEGORY_MESSAGE_KEYS) as NamedCategory[]).filter((cat) => cat !== CUSTOM);

/** Longest edge, in pixels, of the still frame drawn of a picture under reduced motion. */
const STILL_EDGE = 96;

const TONE_MESSAGE_KEYS: Record<EmojiSkinTone, `emojiPicker.tone.${EmojiSkinTone}`> = {
  default: 'emojiPicker.tone.default',
  light: 'emojiPicker.tone.light',
  'medium-light': 'emojiPicker.tone.medium-light',
  medium: 'emojiPicker.tone.medium',
  'medium-dark': 'emojiPicker.tone.medium-dark',
  dark: 'emojiPicker.tone.dark',
};
const TONES = Object.keys(TONE_MESSAGE_KEYS) as EmojiSkinTone[];
/** The swatch of each tone option: a raised hand. */
const TONE_SAMPLE = '\u270B';

function isEmojiEntry(v: unknown): v is EmojiEntry {
  return (
    !!v &&
    typeof v === 'object' &&
    typeof (v as EmojiEntry).emoji === 'string' &&
    typeof (v as EmojiEntry).label === 'string' &&
    typeof (v as EmojiEntry).category === 'string'
  );
}

/**
 * Inline emoji picker over the complete Unicode emoji catalog, with quick reactions, search, category tabs, a
 * skin-tone choice and 2D keyboard grid navigation. The catalog (every emoji of the nine Unicode groups) loads lazily;
 * the picker opens on Smileys, and a search always covers the whole catalog.
 *
 * Compose inside `<void-popover close-on-select>` for an anchored picker popup.
 * Selecting an emoji fires `void-select` with `{ value, item, label }`; `value` carries the chosen skin tone.
 *
 * `custom` adds pictures (`{ value, label, src }`) to the catalog, in a tab of their own after the built-in ones; the
 * search and `quick` find them. A set too large to send at once comes in pages from the application: see `manual`.
 *
 * @fires {CustomEvent<{ value: string; item: HTMLElement; label: string }>} void-select - Fired when an emoji is chosen.
 * @fires {CustomEvent<{ value: EmojiSkinTone }>} void-skin-tone-change - Fired when the user picks another skin tone (`skinTone` is already updated).
 * @fires {CustomEvent<{ value: string }>} void-input - With `manual`: the text in the search box changed (per keystroke; `detail.value` is the text). Answer by replacing `custom`.
 * @fires {CustomEvent<{ value: string }>} void-load-more - With `manual`: the user nears the end of the custom entries. Append the next page to `custom`; `detail.value` is the text in the search box. Fires again only after entries were added. Does not bubble.
 */
export class VoidEmojiPicker extends VoidElement {
  /** Key bindings for this element's actions, as JSON; `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = emojiPickerKeys;

  /** Hide the search input above the grid. */
  @property({ type: Boolean, attribute: 'hide-search', reflect: true }) hideSearch = false;
  /** Number of columns in the emoji grid (clamped to 4–12). */
  @property({ type: Number, reflect: true }) columns = 8;
  /** Custom placeholder for the search box (defaults to `emojiPicker.search` message). */
  @property({ type: String }) placeholder = '';
  /** Size step: `sm`, `md` (default) or `lg`. */
  @property({ type: String, reflect: true }) size: 'sm' | 'md' | 'lg' = 'md';
  /**
   * Skin tone applied to every emoji that supports one (people and hands), and carried by `void-select`:
   * `default` (no modifier), `light`, `medium-light`, `medium`, `medium-dark` or `dark`. The user changes it with
   * the skin-tone choice; set it to restore a saved preference.
   */
  @property({ type: String, attribute: 'skin-tone', reflect: true })
  skinTone: 'default' | 'light' | 'medium-light' | 'medium' | 'medium-dark' | 'dark' = 'default';
  /** Hide the skin-tone choice (the `skin-tone` attribute still applies). */
  @property({ type: Boolean, attribute: 'hide-skin-tone', reflect: true }) hideSkinTone = false;

  /**
   * The application supplies the custom entries for each search: `void-input` carries the text, and the `custom`
   * entries you then set are shown as they are, unfiltered (the built-in catalog is still searched here).
   * `void-load-more` asks for the next page of them. For sets too large to send at once.
   */
  @property({ type: Boolean, reflect: true }) manual = false;

  private _quick: string[] = [];
  private _quickSource: JsonSource = { value: null };
  /**
   * Optional quick-reaction emoji row shown above search/grid, as an array or JSON array string
   * (`quick='["👍","👀","🎉","❤️","🚀","✅"]'`). The `value` of a `custom` entry shows its picture. Not reflected to the attribute.
   * @default []
   */
  @property({ attribute: 'quick' })
  get quick(): string[] { return this._quick; }
  set quick(input: string[]) {
    const parsed = parseJsonArray<string>(
      input,
      'quick',
      'a JSON array of emoji strings, e.g. ["👍","🎉"]',
      this._quickSource,
      isText,
      (subject, message) => this.reportDev('invalid-attribute', subject, message),
    );
    if (!parsed) return;
    this._quick = parsed;
    this.requestUpdate('quick');
  }

  private _emojis: EmojiEntry[] | null = null;
  private _emojisSource: JsonSource = { value: null };
  /**
   * Optional custom emoji list overriding the built-in Unicode catalog. Not reflected to the attribute.
   * @default null
   */
  @property({ attribute: 'emojis' })
  get emojis(): EmojiEntry[] | null { return this._emojis; }
  set emojis(input: EmojiEntry[] | null) {
    if (input === null || input === undefined) {
      this._emojisSource.value = null;
      this._emojis = null;
      this.requestUpdate('emojis');
      return;
    }
    const parsed = parseJsonArray<EmojiEntry>(
      input,
      'emojis',
      'an array of { emoji, label, category, keywords?, src? } entries',
      this._emojisSource,
      isEmojiEntry,
      (subject, message) => this.reportDev('invalid-attribute', subject, message),
    );
    if (!parsed) return;
    this._emojis = parsed;
    this.requestUpdate('emojis');
  }

  private readonly _picker = new PickerGrid(
    this,
    { columns: { min: 4, max: 12, fallback: 8 }, untitled: CUSTOM, frame: STILL_EDGE, label: (entry, lang) => this._labelFor(entry, lang) },
    'void-emoji-picker',
  );

  private _custom: CustomEmojiEntry[] = [];
  private _customSource: JsonSource = { value: null };
  /**
   * Pictures added to the built-in catalog, as an array or JSON array string of
   * `{ value, label, src, still?, keywords?, category? }`. `value` is an opaque id and what `void-select` returns; a
   * new `src` for the same `value` replaces the picture in place. They follow the built-in emojis, in a Custom tab or
   * in one per `category`. Not reflected to the attribute.
   * @default []
   */
  @property({ attribute: 'custom' })
  get custom(): CustomEmojiEntry[] { return this._custom; }
  set custom(input: CustomEmojiEntry[]) {
    const parsed = parsePictures(input, 'custom', this._customSource, (subject, message) =>
      this.reportDev('invalid-attribute', subject, message),
    );
    if (!parsed) return;
    this._custom = parsed;
    this._picker.setPictures(input, parsed);
    this.requestUpdate('custom');
  }

  @state() private _catalog: CatalogModule | undefined = cachedCatalog();

  /** Resolves once the lazy emoji catalog has loaded (resolves immediately when custom `emojis` are provided). */
  get ready(): Promise<void> {
    if (this._emojis !== null || this._catalog) return Promise.resolve();
    return loadCatalog().then((mod) => {
      this._catalog = mod;
    });
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.setHostAttribute('role', 'region');
    if (!this._catalog && this._emojis === null) {
      void loadCatalog().then((mod) => {
        this._catalog = mod;
      });
    }
  }

  protected willUpdate(changed: Map<string, unknown>): void {
    super.willUpdate(changed);
    this._picker.willUpdate();
  }

  protected updated(changed: Map<string, unknown>): void {
    if (changed.has('columns') || !this.style.getPropertyValue('--_void-emoji-columns')) {
      this.setHostStyle('--_void-emoji-columns', String(this._picker.columns()));
    }
    nameHost(this, msg(this, 'emojiPicker.label'), (n, v) => this.setHostAttribute(n, v));
    this._picker.updated();
  }

  private _labelFor(entry: PickerEntry, lang: string): string {
    const mod = this._catalog;
    return mod && !entry.custom ? mod.emojiLabel(entry, lang) : entry.label;
  }

  private _allEntries(): readonly PickerEntry[] {
    const base = this._emojis ?? this._catalog?.EMOJI_CATALOG ?? [];
    const { pictures } = this._picker;
    return pictures.length ? [...base, ...pictures] : base;
  }

  /** The tabs only custom entries have, in the order they first appeared. */
  private _ownTabs(): string[] {
    return [...this._picker.categories].filter((cat) => !(CATEGORIES as string[]).includes(cat));
  }

  private _activeCategory(): CategoryFilter {
    const picked = this._picker.category;
    if (picked !== null && ((CATEGORIES as string[]).includes(picked) || this._picker.categories.has(picked))) return picked;
    return this._emojis === null ? 'smileys' : 'all';
  }

  private _tone(): EmojiSkinTone {
    return Object.hasOwn(EMOJI_SKIN_TONE_MODIFIERS, this.skinTone) ? this.skinTone : 'default';
  }

  private _resolveQuickEntry(emoji: string, all: readonly PickerEntry[]): PickerEntry {
    return (
      this._picker.pictures.find((e) => e.value === emoji) ??
      (this.manual ? this._picker.seen.get(emoji) : undefined) ??
      all.find((e) => idOf(e) === emoji) ?? { emoji, label: emoji, category: 'symbols' }
    );
  }

  private _pickTone(tone: EmojiSkinTone): void {
    if (tone === this._tone()) return;
    this.skinTone = tone;
    this.dispatchEvent(new CustomEvent('void-skin-tone-change', { bubbles: true, composed: true, detail: { value: tone } }));
  }

  private _onToneKeydown = (e: KeyboardEvent): void => {
    const action = actionFor(this, e);
    const step =
      action === 'nextColumn' || action === 'nextRow' ? 1 : action === 'previousColumn' || action === 'previousRow' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const tone = TONES[(TONES.indexOf(this._tone()) + step + TONES.length) % TONES.length]!;
    this._pickTone(tone);
    void this.updateComplete.then(() => {
      this.querySelector<HTMLElement>(`.void-emoji-picker-tone[data-tone="${tone}"]`)?.focus();
    });
  };

  protected render() {
    const all = this._allEntries();
    const lang = langOf(this);
    const category = this._activeCategory();
    const entries = this._picker.filter(all, category === 'all' ? null : category, lang);
    const tone = this._tone();
    const present = new Set(all.map((e) => e.category));
    const tabs: CategoryFilter[] = [
      ...CATEGORIES.filter((cat) => cat === 'all' || present.has(cat) || this._picker.categories.has(cat)),
      ...this._ownTabs(),
    ];
    const showTones = !this.hideSkinTone && all.some((e) => !e.custom && e.tones);
    const searchLabel = this.placeholder || msg(this, 'emojiPicker.search');

    return html`
      ${this._quick.length
        ? html`
            <div class="void-emoji-picker-quick" role="group" aria-label=${msg(this, 'emojiPicker.quick')}>
              ${this._quick.map((emoji) => {
                const entry = this._resolveQuickEntry(emoji, all);
                const label = this._labelFor(entry, lang);
                return html`
                  <button
                    type="button"
                    class="void-emoji-picker-quick-btn"
                    aria-label=${label}
                    title=${label}
                    @click=${(e: Event) => this._picker.select(entry, e.currentTarget as HTMLElement)}
                  >${this._picker.face(entry, idOf(entry), label)}</button>
                `;
              })}
            </div>
          `
        : nothing}
      ${this.hideSearch ? nothing : this._picker.search(searchLabel)}
      ${showTones
        ? html`
            <div
              class="void-emoji-picker-tones"
              role="radiogroup"
              aria-label=${msg(this, 'emojiPicker.skinTone')}
              @keydown=${this._onToneKeydown}
            >
              ${TONES.map((t) => {
                const label = msg(this, TONE_MESSAGE_KEYS[t]);
                return html`
                  <button
                    type="button"
                    role="radio"
                    class="void-emoji-picker-tone"
                    data-tone=${t}
                    aria-checked=${String(t === tone)}
                    tabindex=${t === tone ? '0' : '-1'}
                    aria-label=${label}
                    title=${label}
                    @click=${() => this._pickTone(t)}
                  >${TONE_SAMPLE + EMOJI_SKIN_TONE_MODIFIERS[t]}</button>
                `;
              })}
            </div>
          `
        : nothing}
      ${this._picker.tabs(
        tabs.map((cat) => ({
          value: cat,
          label: Object.hasOwn(CATEGORY_MESSAGE_KEYS, cat) ? msg(this, CATEGORY_MESSAGE_KEYS[cat as NamedCategory]) : cat,
        })),
        category,
        msg(this, 'emojiPicker.categories'),
      )}
      ${this._picker.grid(entries, msg(this, 'emojiPicker.label'), lang, (entry) =>
        entry.custom ? entry.value : applySkinTone(entry, tone),
      )}
      ${entries.length
        ? nothing
        : html`<div class="void-emoji-picker-empty" role="status">${msg(this, 'emojiPicker.empty')}</div>`}
    `;
  }
}

if (!customElements.get('void-emoji-picker')) {
  customElements.define('void-emoji-picker', VoidEmojiPicker);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-emoji-picker': VoidEmojiPicker;
  }
}
