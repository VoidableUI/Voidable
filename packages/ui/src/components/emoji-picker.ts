import { html, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { actionFor, keysConverter, type KeyOverrides } from '../keys.js';
import { emojiPickerKeys } from '../keymaps/pickers.js';
import { langOf, msg, nameHost } from '../messages.js';
import { useProjection } from '../projection.js';
import type { EmojiCategory, EmojiEntry } from '../emoji-data.js';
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

type CategoryFilter = 'all' | EmojiCategory;
type CategoryMessageKey = `emojiPicker.cat.${CategoryFilter}`;
// Literal keys, so the message checker sees which strings this component writes.
const CATEGORY_MESSAGE_KEYS: Record<CategoryFilter, CategoryMessageKey> = {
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
};
const CATEGORIES = Object.keys(CATEGORY_MESSAGE_KEYS) as CategoryFilter[];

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

/**
 * Inline emoji picker over the complete Unicode emoji catalog, with quick reactions, search, category tabs, a
 * skin-tone choice and 2D keyboard grid navigation. The catalog (every emoji of the nine Unicode groups) loads lazily;
 * the picker opens on Smileys, and a search always covers the whole catalog.
 *
 * Compose inside `<void-popover close-on-select>` for an anchored picker popup.
 * Selecting an emoji fires `void-select` with `{ value, item, label }`; `value` carries the chosen skin tone.
 *
 * @fires {CustomEvent<{ value: string; item: HTMLElement; label: string }>} void-select - Fired when an emoji is chosen.
 * @fires {CustomEvent<{ value: EmojiSkinTone }>} void-skin-tone-change - Fired when the user picks another skin tone (`skinTone` is already updated).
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

  private _quick: string[] = [];
  private _quickSource = { value: null as string | null };
  /**
   * Optional quick-reaction emoji row shown above search/grid, as an array or JSON array string
   * (`quick='["👍","👀","🎉","❤️","🚀","✅"]'`). Not reflected to the attribute.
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
      'an array of { emoji, label, category, keywords? } entries',
      this._emojisSource,
      isEmojiEntry,
      (subject, message) => this.reportDev('invalid-attribute', subject, message),
    );
    if (!parsed) return;
    this._emojis = parsed.value;
    this.requestUpdate('emojis');
  }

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
    if (!this._catalog && this._emojis === null) {
      void loadCatalog().then((mod) => {
        this._catalog = mod;
      });
    }
  }

  protected updated(changed: Map<string, unknown>): void {
    const cols = Math.max(4, Math.min(12, Number.isFinite(this.columns) ? Math.round(this.columns) : 8));
    if (changed.has('columns') || !this.style.getPropertyValue('--_void-emoji-columns')) {
      this.setHostStyle('--_void-emoji-columns', String(cols));
    }
    nameHost(this, msg(this, 'emojiPicker.label'), (n, v) => this.setHostAttribute(n, v));
  }

  private _cols(): number {
    return Math.max(4, Math.min(12, Number.isFinite(this.columns) ? Math.round(this.columns) : 8));
  }

  private _labelFor(entry: EmojiEntry): string {
    const mod = this._catalog;
    return mod ? mod.emojiLabel(entry, langOf(this)) : entry.label;
  }

  private _allEntries(): readonly EmojiEntry[] {
    if (this._emojis !== null) return this._emojis;
    return this._catalog?.EMOJI_CATALOG ?? [];
  }

  private _activeCategory(): CategoryFilter {
    return this._category ?? (this._emojis === null ? 'smileys' : 'all');
  }

  private _tone(): EmojiSkinTone {
    return Object.hasOwn(EMOJI_SKIN_TONE_MODIFIERS, this.skinTone) ? this.skinTone : 'default';
  }

  private _filteredEntries(): EmojiEntry[] {
    const entries = this._allEntries();
    const q = this._query.trim().toLowerCase();
    const category = this._activeCategory();
    const out: EmojiEntry[] = [];
    for (const entry of entries) {
      if (!q && category !== 'all' && entry.category !== category) continue;
      if (q) {
        const localized = this._labelFor(entry).toLowerCase();
        const kw = entry.keywords?.some((k) => k.toLowerCase().includes(q)) ?? false;
        if (!localized.includes(q) && !entry.label.toLowerCase().includes(q) && !entry.emoji.includes(q) && !kw) {
          continue;
        }
      }
      out.push(entry);
    }
    return out;
  }

  private _resolveQuickEntry(emoji: string): EmojiEntry {
    return this._allEntries().find((e) => e.emoji === emoji) ?? { emoji, label: emoji, category: 'symbols' };
  }

  private _select(entry: EmojiEntry, item: HTMLElement, value = entry.emoji): void {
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
    const entries = this._filteredEntries();
    const category = this._activeCategory();
    const tone = this._tone();
    const all = this._allEntries();
    const present = new Set(all.map((e) => e.category));
    const tabs = CATEGORIES.filter((cat) => cat === 'all' || present.has(cat));
    const showTones = !this.hideSkinTone && all.some((e) => e.tones);
    const cols = this._cols();
    const rows: EmojiEntry[][] = [];
    for (let i = 0; i < entries.length; i += cols) rows.push(entries.slice(i, i + cols));
    const activeIndex = entries.length ? Math.min(this._focusedIndex, entries.length - 1) : 0;
    const searchLabel = this.placeholder || msg(this, 'emojiPicker.search');

    return html`
      ${this._quick.length
        ? html`
            <div class="void-emoji-picker-quick" role="group" aria-label=${msg(this, 'emojiPicker.quick')}>
              ${this._quick.map((emoji) => {
                const entry = this._resolveQuickEntry(emoji);
                const label = this._labelFor(entry);
                return html`
                  <button
                    type="button"
                    class="void-emoji-picker-quick-btn"
                    aria-label=${label}
                    title=${label}
                    @click=${(e: Event) => this._select(entry, e.currentTarget as HTMLElement)}
                  >${entry.emoji}</button>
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
            >${msg(this, CATEGORY_MESSAGE_KEYS[cat])}</button>
          `,
        )}
      </div>
      ${entries.length
        ? html`
            <div class="void-emoji-picker-grid" role="grid" aria-label=${msg(this, 'emojiPicker.label')} @keydown=${this._onGridKeydown}>
              ${rows.map(
                (row, rIdx) => html`
                  <div class="void-emoji-picker-row" role="row">
                    ${row.map((entry, cIdx) => {
                      const idx = rIdx * cols + cIdx;
                      const label = this._labelFor(entry);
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
                          >${emoji}</button>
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
