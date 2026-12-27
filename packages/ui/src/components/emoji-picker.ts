import { html, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { VoidElement } from '../base.js';
import { actionFor, keysConverter, type KeyOverrides } from '../keys.js';
import { emojiPickerKeys } from '../keymaps/pickers.js';
import { langOf, msg, nameHost } from '../messages.js';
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

/** An entry as the picker draws it: one of `custom` has its `value` in `emoji`. */
type PickerEntry = EmojiEntry & { custom?: true };

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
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

function parseJsonArray<T>(
  input: unknown,
  attr: string,
  shape: string,
  lastText: { value: string | null },
  validate: (item: unknown) => item is T,
  warn: (subject: string, message: string) => void,
): { value: T[] } | null {
  if (typeof input !== 'string') {
    lastText.value = null;
    if (input == null) return { value: [] };
    if (!Array.isArray(input)) {
      warn(attr, `${attr} expects ${shape}.`);
      return { value: [] };
    }
    return { value: input.filter(validate) };
  }
  if (input === lastText.value) return null;
  lastText.value = input;
  if (input.trim() === '') return { value: [] };
  let raw: unknown;
  try {
    raw = JSON.parse(input);
  } catch (err) {
    warn(attr, `${attr} is not valid JSON (${(err as Error).message}). Expected ${shape}.`);
    return { value: [] };
  }
  if (!Array.isArray(raw) || !raw.every(validate)) {
    warn(attr, `${attr} does not match ${shape}.`);
    return { value: [] };
  }
  return { value: raw };
}

function isEmojiString(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0;
}

function isEmojiEntry(v: unknown): v is EmojiEntry {
  return (
    !!v &&
    typeof v === 'object' &&
    typeof (v as EmojiEntry).emoji === 'string' &&
    typeof (v as EmojiEntry).label === 'string' &&
    typeof (v as EmojiEntry).category === 'string'
  );
}

function isCustomEntry(v: unknown): v is CustomEmojiEntry {
  return (
    !!v &&
    typeof v === 'object' &&
    typeof (v as CustomEmojiEntry).value === 'string' &&
    (v as CustomEmojiEntry).value !== '' &&
    typeof (v as CustomEmojiEntry).label === 'string' &&
    typeof (v as CustomEmojiEntry).src === 'string'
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
  private _quickSource = { value: null as string | null };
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
      isEmojiString,
      (subject, message) => this.reportDev('invalid-attribute', subject, message),
    );
    if (!parsed) return;
    this._quick = parsed.value;
    this.requestUpdate('quick');
  }

  private _emojis: EmojiEntry[] | null = null;
  private _emojisSource = { value: null as string | null };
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
    this._emojis = parsed.value;
    this.requestUpdate('emojis');
  }

  private _custom: CustomEmojiEntry[] = [];
  private _customSource = { value: null as string | null };
  private _customInput: unknown = null;
  private _customEntries: PickerEntry[] = [];
  /** Every custom entry seen under `manual`, so a quick reaction outlives the page or search it came with. */
  private _seen = new Map<string, PickerEntry>();
  /** The tabs of the custom entries. Under `manual` a tab stays while a search has no entry for it. */
  private _customTabs = new Set<string>();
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
    const parsed = parseJsonArray<CustomEmojiEntry>(
      input,
      'custom',
      'an array of { value, label, src, still?, keywords?, category? } entries',
      this._customSource,
      isCustomEntry,
      (subject, message) => this.reportDev('invalid-attribute', subject, message),
    );
    if (!parsed) return;
    if (Array.isArray(input) && parsed.value.length < input.length) {
      this.reportDev('invalid-attribute', 'custom', 'custom leaves out entries without a string value, label or src.');
    }
    const before = new Set(this._customEntries.map((e) => e.emoji));
    this._custom = parsed.value;
    this._customEntries = parsed.value.map((e) => ({
      emoji: e.value,
      label: e.label,
      category: e.category || CUSTOM,
      keywords: Array.isArray(e.keywords) ? e.keywords.filter(isEmojiString) : undefined,
      src: e.src,
      still: e.still,
      custom: true,
    }));
    if (input == null || !this.manual) {
      this._seen.clear();
      this._customTabs.clear();
    }
    for (const entry of this._customEntries) {
      this._seen.set(entry.emoji, entry);
      this._customTabs.add(entry.category);
    }
    // The same array set again (a re-render) is neither an answer to the search nor a new page.
    if ((this._searching && input !== this._customInput) || this._customEntries.some((e) => !before.has(e.emoji))) {
      this._searching = false;
      this._wantsMore = true;
    }
    this._customInput = input;
    this.requestUpdate('custom');
  }

  /** Under `manual`: the text was edited and the application has not answered yet. */
  private _searching = false;
  /** Whether `void-load-more` may fire: once after entries were added. */
  private _wantsMore = false;
  /** Where the grid was scrolled to last. */
  private _top = 0;
  private _endObserver: IntersectionObserver | null = null;
  /** The entries of the last render, in grid order. */
  private _shown: PickerEntry[] = [];
  /** The entry whose button has focus while `custom` changes. */
  private _focusedEntry: PickerEntry | undefined;
  /** Image addresses that failed to load since the picker was connected. */
  private _failed = new Set<string>();
  private _failedFrame = 0;
  private _motion: MediaQueryList | null = null;
  private _onMotionChange = (): void => this.requestUpdate();

  @state() private _query = '';
  /** `null` until the user picks a tab: Smileys for the built-in catalog, All for a custom list. */
  @state() private _category: CategoryFilter | null = null;
  @state() private _focusedIndex = 0;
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
    this._motion = globalThis.matchMedia?.(REDUCED_MOTION) ?? null;
    this._motion?.addEventListener?.('change', this._onMotionChange);
    // Another try for pictures that failed the last time round.
    this._failed.clear();
    if (this.hasUpdated) this.requestUpdate();
    if (!this._catalog && this._emojis === null) {
      void loadCatalog().then((mod) => {
        this._catalog = mod;
      });
    }
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._motion?.removeEventListener?.('change', this._onMotionChange);
    this._endObserver?.disconnect();
    this._endObserver = null;
    cancelAnimationFrame(this._failedFrame);
    this._failedFrame = 0;
  }

  protected willUpdate(changed: Map<string, unknown>): void {
    super.willUpdate(changed);
    if (!changed.has('custom') || !this.hasUpdated) return;
    const active = (this.getRootNode() as Document | ShadowRoot).activeElement;
    if (active && this.contains(active) && active.classList.contains('void-emoji-picker-cell')) {
      this._focusedEntry = this._shown[this._focusedIndex];
    }
  }

  /** Entries came or went: the focused one stays the focused one, wherever it is now. */
  private _placeFocus(entries: readonly PickerEntry[]): void {
    const kept = this._focusedEntry;
    if (!kept) return;
    const same = (e: PickerEntry | undefined): boolean => !!e && e.emoji === kept.emoji && !e.custom === !kept.custom;
    if (same(entries[this._focusedIndex])) return;
    const index = entries.findIndex(same);
    if (index >= 0) this._focusedIndex = index;
  }

  /** Watches the last custom entry while `void-load-more` may fire, with a grid's height to spare. */
  private _watchEnd(): void {
    this._endObserver?.disconnect();
    this._endObserver = null;
    if (!this.manual || !this._wantsMore || this._searching || !this._shown.at(-1)?.custom) return;
    const grid = this.querySelector('.void-emoji-picker-grid');
    const last = grid?.lastElementChild?.lastElementChild;
    if (!grid || !last || typeof IntersectionObserver === 'undefined') return;
    this._endObserver = new IntersectionObserver(
      (records) => {
        if (!this._wantsMore || this._searching || !records.some((r) => r.isIntersecting)) return;
        this._wantsMore = false;
        this._endObserver?.disconnect();
        this._endObserver = null;
        this.dispatchEvent(new CustomEvent('void-load-more', { detail: { value: this._query } }));
      },
      { root: grid, rootMargin: '0px 0px 100% 0px' },
    );
    this._endObserver.observe(last);
  }

  private _onGridScroll = (e: Event): void => {
    const top = (e.currentTarget as HTMLElement).scrollTop;
    const down = top > this._top;
    this._top = top;
    // An answer equal to the entries already there may never be set. Whoever scrolls on has seen it.
    if (!down || !this._searching) return;
    this._searching = false;
    this._wantsMore = true;
    this._watchEnd();
  };

  protected updated(changed: Map<string, unknown>): void {
    const cols = Math.max(4, Math.min(12, Number.isFinite(this.columns) ? Math.round(this.columns) : 8));
    if (changed.has('columns') || !this.style.getPropertyValue('--_void-emoji-columns')) {
      this.setHostStyle('--_void-emoji-columns', String(cols));
    }
    nameHost(this, msg(this, 'emojiPicker.label'), (n, v) => this.setHostAttribute(n, v));
    if (this._focusedEntry) {
      this._focusedEntry = undefined;
      const cells = this.querySelectorAll<HTMLElement>('.void-emoji-picker-cell');
      const cell = cells[Math.min(this._focusedIndex, cells.length - 1)] ?? this.querySelector<HTMLElement>('.void-emoji-picker-search');
      const active = (this.getRootNode() as Document | ShadowRoot).activeElement;
      if (cell && cell !== active) cell.focus({ preventScroll: true });
    }
    this._watchEnd();
  }

  private _cols(): number {
    return Math.max(4, Math.min(12, Number.isFinite(this.columns) ? Math.round(this.columns) : 8));
  }

  private _labelFor(entry: PickerEntry, lang = langOf(this)): string {
    const mod = this._catalog;
    return mod && !entry.custom ? mod.emojiLabel(entry, lang) : entry.label;
  }

  private _allEntries(): readonly PickerEntry[] {
    const base = this._emojis ?? this._catalog?.EMOJI_CATALOG ?? [];
    return this._customEntries.length ? [...base, ...this._customEntries] : base;
  }

  /** The tabs only custom entries have, in the order they first appeared. */
  private _ownTabs(): string[] {
    return [...this._customTabs].filter((cat) => !(CATEGORIES as string[]).includes(cat));
  }

  private _activeCategory(): CategoryFilter {
    const picked = this._category;
    if (picked !== null && ((CATEGORIES as string[]).includes(picked) || this._customTabs.has(picked))) return picked;
    return this._emojis === null ? 'smileys' : 'all';
  }

  private _tone(): EmojiSkinTone {
    return Object.hasOwn(EMOJI_SKIN_TONE_MODIFIERS, this.skinTone) ? this.skinTone : 'default';
  }

  private _filteredEntries(entries: readonly PickerEntry[], lang: string): PickerEntry[] {
    const q = this._query.trim().toLowerCase();
    const category = this._activeCategory();
    const out: PickerEntry[] = [];
    for (const entry of entries) {
      if (!q && category !== 'all' && entry.category !== category) continue;
      // Under manual the application has searched its own entries.
      if (q && !(entry.custom && this.manual)) {
        const localized = this._labelFor(entry, lang).toLowerCase();
        const kw = entry.keywords?.some((k) => k.toLowerCase().includes(q)) ?? false;
        if (!localized.includes(q) && !entry.label.toLowerCase().includes(q) && !(!entry.custom && entry.emoji.includes(q)) && !kw) {
          continue;
        }
      }
      out.push(entry);
    }
    return out;
  }

  private _resolveQuickEntry(emoji: string, all: readonly PickerEntry[]): PickerEntry {
    return (
      this._customEntries.find((e) => e.emoji === emoji) ??
      (this.manual ? this._seen.get(emoji) : undefined) ??
      all.find((e) => e.emoji === emoji) ?? { emoji, label: emoji, category: 'symbols' }
    );
  }

  private _onPictureError(src: string): void {
    this._failed.add(src);
    // A set whose server is down fails picture by picture: one update a frame, not one each.
    this._failedFrame ||= requestAnimationFrame(() => {
      this._failedFrame = 0;
      this.requestUpdate();
    });
  }

  /** Draws the first frame of a loaded picture on the canvas before it, and takes the picture (which may move) away. */
  private _freeze(img: HTMLImageElement): void {
    const canvas = img.previousElementSibling as HTMLCanvasElement;
    const { naturalWidth: w, naturalHeight: h } = img;
    const context = w && h ? canvas.getContext('2d') : null;
    canvas.hidden = !context;
    img.hidden = !!context;
    if (!context) return;
    const scale = Math.min(1, STILL_EDGE / Math.max(w, h));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    context.imageSmoothingQuality = 'high';
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
  }

  /** What a button holds: the glyph, the picture, or the label of a picture that failed to load. */
  private _face(entry: PickerEntry, glyph: string, label: string): unknown {
    if (typeof entry.src !== 'string') return glyph;
    const reduced = this._motion?.matches ?? false;
    const src = (reduced && entry.still) || entry.src;
    if (this._failed.has(src)) return html`<span class="void-emoji-picker-name">${label}</span>`;
    const freeze = reduced && !entry.still;
    // Keyed by the entry: a new address replaces the picture in place, and another entry never shows this one's
    // picture while its own loads. A frozen picture is hidden once drawn, so there the address is part of the key.
    return keyed(
      freeze ? `${entry.emoji} ${src}` : entry.emoji,
      freeze
        ? html`<span class="void-emoji-picker-picture"><canvas></canvas><img
              alt="" loading="lazy" decoding="async" draggable="false"
              @load=${(e: Event) => this._freeze(e.currentTarget as HTMLImageElement)}
              @error=${() => this._onPictureError(src)}
              src=${src}
            /></span>`
        : html`<span class="void-emoji-picker-picture"><img
              alt="" loading="lazy" decoding="async" draggable="false"
              @error=${() => this._onPictureError(src)}
              src=${src}
            /></span>`,
    );
  }

  private _select(entry: PickerEntry, item: HTMLElement, value = entry.emoji): void {
    const label = this._labelFor(entry);
    this.dispatchEvent(
      new CustomEvent('void-select', {
        bubbles: true,
        composed: true,
        detail: { value, item, label },
      }),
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

  private _onSearchInput = (e: Event): void => {
    this._query = (e.target as HTMLInputElement).value;
    this._focusedIndex = 0;
    if (!this.manual) return;
    this._searching = true;
    this.dispatchEvent(new CustomEvent('void-input', { bubbles: true, composed: true, detail: { value: this._query } }));
  };

  private _onCategoryClick(cat: CategoryFilter): void {
    this._category = cat;
    this._focusedIndex = 0;
  }

  private _onGridKeydown = (e: KeyboardEvent): void => {
    const action = actionFor(this, e);
    if (!action) return;
    const buttons = Array.from(this.querySelectorAll<HTMLButtonElement>('.void-emoji-picker-cell'));
    if (!buttons.length) return;
    const cols = this._cols();
    let idx = Math.max(0, Math.min(this._focusedIndex, buttons.length - 1));
    if (action === 'activate') {
      e.preventDefault();
      buttons[idx]?.click();
      return;
    }
    if (action === 'nextColumn') {
      idx = (idx + 1) % buttons.length;
    } else if (action === 'previousColumn') {
      idx = (idx - 1 + buttons.length) % buttons.length;
    } else if (action === 'nextRow') {
      if (idx + cols < buttons.length) idx += cols;
    } else if (action === 'previousRow') {
      if (idx - cols >= 0) idx -= cols;
    } else if (action === 'startOfRow') {
      idx = Math.floor(idx / cols) * cols;
    } else if (action === 'endOfRow') {
      idx = Math.min(buttons.length - 1, Math.floor(idx / cols) * cols + cols - 1);
    } else {
      return;
    }
    e.preventDefault();
    this._focusedIndex = idx;
    buttons[idx]?.focus();
  };

  protected render() {
    const all = this._allEntries();
    const lang = langOf(this);
    const entries = this._filteredEntries(all, lang);
    this._placeFocus(entries);
    this._shown = entries;
    const category = this._activeCategory();
    const tone = this._tone();
    const present = new Set(all.map((e) => e.category));
    const tabs: CategoryFilter[] = [
      ...CATEGORIES.filter((cat) => cat === 'all' || present.has(cat) || this._customTabs.has(cat)),
      ...this._ownTabs(),
    ];
    const showTones = !this.hideSkinTone && all.some((e) => e.tones);
    const cols = this._cols();
    const rows: PickerEntry[][] = [];
    for (let i = 0; i < entries.length; i += cols) rows.push(entries.slice(i, i + cols));
    const activeIndex = entries.length ? Math.min(this._focusedIndex, entries.length - 1) : 0;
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
                    @click=${(e: Event) => this._select(entry, e.currentTarget as HTMLElement)}
                  >${this._face(entry, entry.emoji, label)}</button>
                `;
              })}
            </div>
          `
        : nothing}
      ${this.hideSearch
        ? nothing
        : html`
            <input
              type="search"
              class="void-emoji-picker-search"
              .value=${this._query}
              placeholder=${searchLabel}
              aria-label=${searchLabel}
              @input=${this._onSearchInput}
            />
          `}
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
      <div class="void-emoji-picker-tabs" role="tablist" aria-label=${msg(this, 'emojiPicker.categories')}>
        ${tabs.map(
          (cat) => html`
            <button
              type="button"
              role="tab"
              class="void-emoji-picker-tab"
              aria-selected=${String(category === cat)}
              ?data-active=${category === cat}
              @click=${() => this._onCategoryClick(cat)}
            >${Object.hasOwn(CATEGORY_MESSAGE_KEYS, cat) ? msg(this, CATEGORY_MESSAGE_KEYS[cat as NamedCategory]) : cat}</button>
          `,
        )}
      </div>
      ${entries.length
        ? html`
            <div class="void-emoji-picker-grid" role="grid" aria-label=${msg(this, 'emojiPicker.label')} @keydown=${this._onGridKeydown} @scroll=${this._onGridScroll}>
              ${rows.map(
                (row, rIdx) => html`
                  <div class="void-emoji-picker-row" role="row">
                    ${row.map((entry, cIdx) => {
                      const idx = rIdx * cols + cIdx;
                      const label = this._labelFor(entry, lang);
                      const emoji = applySkinTone(entry, tone);
                      return html`
                        <span class="void-emoji-picker-gridcell" role="gridcell">
                          <button
                            type="button"
                            class="void-emoji-picker-cell"
                            tabindex=${idx === activeIndex ? '0' : '-1'}
                            aria-label=${label}
                            title=${label}
                            @focus=${() => { this._focusedIndex = idx; }}
                            @click=${(e: Event) => this._select(entry, e.currentTarget as HTMLElement, emoji)}
                          >${this._face(entry, emoji, label)}</button>
                        </span>
                      `;
                    })}
                  </div>
                `,
              )}
            </div>
          `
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
