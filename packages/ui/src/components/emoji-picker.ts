import { html, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { actionFor, keysConverter, type KeyOverrides } from '../keys.js';
import { emojiPickerKeys } from '../keymaps/pickers.js';
import { langOf, msg, nameHost } from '../messages.js';
import { useProjection } from '../projection.js';
import type { EmojiCategory, EmojiEntry } from '../emoji-data.js';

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
type CategoryMessageKey =
  | 'emojiPicker.cat.all'
  | 'emojiPicker.cat.smileys'
  | 'emojiPicker.cat.gestures'
  | 'emojiPicker.cat.symbols'
  | 'emojiPicker.cat.objects'
  | 'emojiPicker.cat.nature';
const CATEGORIES: readonly CategoryFilter[] = ['all', 'smileys', 'gestures', 'symbols', 'objects', 'nature'];

const CATEGORY_MESSAGE_KEYS: Record<CategoryFilter, CategoryMessageKey> = {
  all: 'emojiPicker.cat.all',
  smileys: 'emojiPicker.cat.smileys',
  gestures: 'emojiPicker.cat.gestures',
  symbols: 'emojiPicker.cat.symbols',
  objects: 'emojiPicker.cat.objects',
  nature: 'emojiPicker.cat.nature',
};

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
 * Inline emoji picker with quick reactions, search, category tabs, and 2D keyboard grid navigation.
 *
 * Compose inside `<void-popover close-on-select>` for an anchored picker popup.
 * Selecting an emoji fires `void-select` with `{ value, item, label }`.
 *
 * @fires {CustomEvent<{ value: string; item: HTMLElement; label: string }>} void-select - Fired when an emoji is chosen.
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
   * Optional custom emoji list overriding the built-in curated catalog. Not reflected to the attribute.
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
  @state() private _category: CategoryFilter = 'all';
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

  private _filteredEntries(): EmojiEntry[] {
    const entries = this._allEntries();
    const q = this._query.trim().toLowerCase();
    const out: EmojiEntry[] = [];
    for (const entry of entries) {
      if (!q && this._category !== 'all' && entry.category !== this._category) continue;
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

  private _select(entry: EmojiEntry, item: HTMLElement): void {
    const label = this._labelFor(entry);
    this.dispatchEvent(
      new CustomEvent('void-select', {
        bubbles: true,
        composed: true,
        detail: { value: entry.emoji, item, label },
      }),
    );
  }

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
      <div class="void-emoji-picker-tabs" role="tablist" aria-label=${msg(this, 'emojiPicker.categories')}>
        ${CATEGORIES.map(
          (cat) => html`
            <button
              type="button"
              role="tab"
              class="void-emoji-picker-tab"
              aria-selected=${String(this._category === cat)}
              ?data-active=${this._category === cat}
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
                      return html`
                        <span class="void-emoji-picker-gridcell" role="gridcell">
                          <button
                            type="button"
                            class="void-emoji-picker-cell"
                            tabindex=${idx === activeIndex ? '0' : '-1'}
                            aria-label=${label}
                            title=${label}
                            @focus=${() => { this._focusedIndex = idx; }}
                            @click=${(e: Event) => this._select(entry, e.currentTarget as HTMLElement)}
                          >${entry.emoji}</button>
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
