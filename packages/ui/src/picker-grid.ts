import { html, nothing, type ReactiveController } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import type { VoidElement } from './base.js';
import type { EmojiEntry } from './emoji-data.js';
import { actionFor } from './keys.js';
import { langOf } from './messages.js';

/**
 * What the emoji picker and the sticker picker share: a search box, category tabs and a grid of buttons with 2D
 * keyboard movement, pictures an application supplies (local, or paged by it under `manual`), and how a picture is
 * drawn. The component declares the public properties and events and lays the pieces out; the classes of what is
 * rendered here start with its tag name.
 */

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/** A picture as an application writes it. */
export interface PictureEntry {
  value: string;
  label: string;
  src: string;
  still?: string;
  keywords?: string[];
  category?: string;
}

/** A picture of the application in the grid. */
export interface PictureItem extends PictureEntry {
  category: string;
  custom: true;
}

/** An entry of the grid: a built-in emoji (or one of an application's emoji list), or a picture. */
export type PickerEntry = (EmojiEntry & { custom?: undefined }) | PictureItem;

/** What identifies an entry and is the value of `void-select`. */
export const idOf = (entry: PickerEntry): string => (entry.custom ? entry.value : entry.emoji);

type Host = VoidElement & { manual: boolean; columns: number };

/** The last JSON text an attribute was parsed from, so that the same text again is no change. */
export interface JsonSource {
  value: string | null;
}

type Warn = (subject: string, message: string) => void;

export const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

/** An array from a property or a JSON attribute; null when the text is the one parsed last. */
export function parseJsonArray<T>(
  input: unknown,
  attr: string,
  shape: string,
  lastText: JsonSource,
  validate: (item: unknown) => item is T,
  warn: Warn,
): T[] | null {
  if (typeof input !== 'string') {
    lastText.value = null;
    if (input == null) return [];
    if (!Array.isArray(input)) {
      warn(attr, `${attr} expects ${shape}.`);
      return [];
    }
    return input.filter(validate);
  }
  if (input === lastText.value) return null;
  lastText.value = input;
  if (input.trim() === '') return [];
  let raw: unknown;
  try {
    raw = JSON.parse(input);
  } catch (err) {
    warn(attr, `${attr} is not valid JSON (${(err as Error).message}). Expected ${shape}.`);
    return [];
  }
  if (!Array.isArray(raw) || !raw.every(validate)) {
    warn(attr, `${attr} does not match ${shape}.`);
    return [];
  }
  return raw;
}

function isPicture(v: unknown): v is PictureEntry {
  const e = v as PictureEntry | null;
  return !!e && typeof e === 'object' && isText(e.value) && typeof e.label === 'string' && typeof e.src === 'string';
}

/** The pictures of a property or JSON attribute; null when the text is the one parsed last. */
export function parsePictures(input: unknown, attr: string, source: JsonSource, warn: Warn): PictureEntry[] | null {
  const shape = 'an array of { value, label, src, still?, keywords?, category? } entries';
  const parsed = parseJsonArray(input, attr, shape, source, isPicture, warn);
  if (parsed && Array.isArray(input) && parsed.length < input.length) {
    warn(attr, `${attr} leaves out entries without a string value, label or src.`);
  }
  return parsed;
}

export interface PickerGridOptions {
  /** How many columns the grid may have, and has when `columns` is no number. */
  columns: { min: number; max: number; fallback: number };
  /** The tab of pictures that name no category; `''` for none of their own. */
  untitled: string;
  /** The longest edge, in pixels, of the canvas a still first frame is drawn on: sharp on a dense screen. */
  frame: number;
  /** The label an entry is shown under in `lang` (by default its own). */
  label?: (entry: PickerEntry, lang: string) => string;
  /**
   * Load a picture only once its cell is in sight (within half the grid's height), and hide it again when it is not,
   * so that it does not play. For pictures heavy enough that the browser's own `loading="lazy"`, which reaches
   * several screens ahead, loads too many.
   */
  inSight?: boolean;
}

export class PickerGrid implements ReactiveController {
  /** The text in the search box. */
  query = '';
  /** The tab the user picked; `null` until then. */
  category: string | null = null;
  /** The pictures of the application, in order. */
  pictures: PictureItem[] = [];
  /** Every picture seen under `manual`, so that one can be named after its page or search is gone. */
  readonly seen = new Map<string, PictureItem>();
  /** The categories of the pictures, in the order they first appeared. Under `manual` one stays while a search has no entry for it. */
  readonly categories = new Set<string>();
  /** Under `manual`: the text was edited and the application has not answered yet. */
  searching = false;

  private readonly _prefix: string;
  private _focusedIndex = 0;
  private _input: unknown = null;
  private _picturesChanged = false;
  /** Whether `void-load-more` may fire: once after entries were added. */
  private _wantsMore = false;
  /** Where the grid was scrolled to last. */
  private _top = 0;
  private _endObserver: IntersectionObserver | null = null;
  private _sightObserver: IntersectionObserver | null = null;
  private readonly _watched = new Set<Element>();
  private readonly _inSight = new Set<Element>();
  /** The entries of the last render, in grid order. */
  private _shown: readonly PickerEntry[] = [];
  /** The entry whose button has focus while the pictures change. */
  private _focusedEntry: PickerEntry | undefined;
  /** Image addresses that failed to load since the picker was connected. */
  private readonly _failed = new Set<string>();
  private _failedFrame = 0;
  private _motion: MediaQueryList | null = null;
  private readonly _onMotionChange = (): void => this._host.requestUpdate();

  constructor(
    private readonly _host: Host,
    private readonly _options: PickerGridOptions,
    prefix: string,
  ) {
    this._prefix = prefix;
    _host.addController(this);
  }

  // ── Lifecycle ──

  hostConnected(): void {
    this._motion = globalThis.matchMedia?.(REDUCED_MOTION) ?? null;
    this._motion?.addEventListener?.('change', this._onMotionChange);
    // Another try for pictures that failed the last time round.
    this._failed.clear();
    if (this._host.hasUpdated) this._host.requestUpdate();
  }

  hostDisconnected(): void {
    this._motion?.removeEventListener?.('change', this._onMotionChange);
    this._endObserver?.disconnect();
    this._endObserver = null;
    this._dropSight();
    cancelAnimationFrame(this._failedFrame);
    this._failedFrame = 0;
  }

  /** Call from the host's `willUpdate`: remembers the entry that has focus before its pictures change. */
  willUpdate(): void {
    if (!this._picturesChanged) return;
    this._picturesChanged = false;
    const active = this._active();
    if (active && this._host.contains(active) && active.classList.contains(`${this._prefix}-cell`)) {
      this._focusedEntry = this._shown[this._focusedIndex];
    }
  }

  /** Call from the host's `updated`. */
  updated(): void {
    if (this._focusedEntry) {
      this._focusedEntry = undefined;
      const cells = this._cells();
      const cell = cells[Math.min(this._focusedIndex, cells.length - 1)] ?? this._host.querySelector<HTMLElement>(`.${this._prefix}-search`);
      if (cell && cell !== this._active()) cell.focus({ preventScroll: true });
    }
    this._watchEnd();
    if (this._options.inSight) this._watchSight();
  }

  private _active(): Element | null {
    return (this._host.getRootNode() as Document | ShadowRoot).activeElement;
  }

  private _grid(): HTMLElement | null {
    return this._host.querySelector<HTMLElement>(`.${this._prefix}-grid`);
  }

  private _cells(): HTMLButtonElement[] {
    return Array.from(this._host.querySelectorAll<HTMLButtonElement>(`.${this._prefix}-cell`));
  }

  // ── Entries ──

  /** Takes the pictures parsed from `input`. */
  setPictures(input: unknown, pictures: readonly PictureEntry[]): void {
    const before = new Set(this.pictures.map((e) => e.value));
    this.pictures = pictures.map((e) => ({
      value: e.value,
      label: e.label,
      category: e.category || this._options.untitled,
      keywords: Array.isArray(e.keywords) ? e.keywords.filter(isText) : undefined,
      src: e.src,
      still: e.still,
      custom: true,
    }));
    if (input == null || !this._host.manual) {
      this.seen.clear();
      this.categories.clear();
    }
    for (const entry of this.pictures) {
      this.seen.set(entry.value, entry);
      if (entry.category) this.categories.add(entry.category);
    }
    // The same array set again (a re-render) is neither an answer to the search nor a new page.
    if ((this.searching && input !== this._input) || this.pictures.some((e) => !before.has(e.value))) {
      this.searching = false;
      this._wantsMore = true;
    }
    this._input = input;
    this._picturesChanged = true;
  }

  columns(): number {
    const { min, max, fallback } = this._options.columns;
    const wanted = this._host.columns;
    return Math.max(min, Math.min(max, Number.isFinite(wanted) ? Math.round(wanted) : fallback));
  }

  labelOf(entry: PickerEntry, lang = langOf(this._host)): string {
    return this._options.label?.(entry, lang) ?? entry.label;
  }

  /** The entries to show: those the search finds, in every category, or without one those of `category` (`null`: all). */
  filter(entries: readonly PickerEntry[], category: string | null, lang: string): PickerEntry[] {
    const q = this.query.trim().toLowerCase();
    const out: PickerEntry[] = [];
    for (const entry of entries) {
      if (!q && category !== null && entry.category !== category) continue;
      // Under manual the application has searched its own entries.
      if (q && !(entry.custom && this._host.manual)) {
        const localized = this.labelOf(entry, lang).toLowerCase();
        const kw = entry.keywords?.some((k) => k.toLowerCase().includes(q)) ?? false;
        // The value of a picture is opaque: it is not searched.
        if (!localized.includes(q) && !entry.label.toLowerCase().includes(q) && !(!entry.custom && entry.emoji.includes(q)) && !kw) {
          continue;
        }
      }
      out.push(entry);
    }
    return out;
  }

  /** Entries came or went: the focused one stays the focused one, wherever it is now. */
  private _placeFocus(entries: readonly PickerEntry[]): void {
    const kept = this._focusedEntry;
    if (!kept) return;
    const same = (e: PickerEntry | undefined): boolean => !!e && idOf(e) === idOf(kept) && !e.custom === !kept.custom;
    if (same(entries[this._focusedIndex])) return;
    const index = entries.findIndex(same);
    if (index >= 0) this._focusedIndex = index;
  }

  private _focusIndex(index: number): void {
    if (index === this._focusedIndex) return;
    this._focusedIndex = index;
    this._host.requestUpdate();
  }

  // ── Paging ──

  /** Watches the last picture while `void-load-more` may fire, with a grid's height to spare. */
  private _watchEnd(): void {
    this._endObserver?.disconnect();
    this._endObserver = null;
    if (!this._host.manual || !this._wantsMore || this.searching || !this._shown.at(-1)?.custom) return;
    const grid = this._grid();
    const last = grid?.lastElementChild?.lastElementChild;
    if (!grid || !last || typeof IntersectionObserver === 'undefined') return;
    this._endObserver = new IntersectionObserver(
      (records) => {
        if (!this._wantsMore || this.searching || !records.some((r) => r.isIntersecting)) return;
        this._wantsMore = false;
        this._endObserver?.disconnect();
        this._endObserver = null;
        this._host.dispatchEvent(new CustomEvent('void-load-more', { detail: { value: this.query } }));
      },
      { root: grid, rootMargin: '0px 0px 100% 0px' },
    );
    this._endObserver.observe(last);
  }

  private readonly _onScroll = (e: Event): void => {
    const top = (e.currentTarget as HTMLElement).scrollTop;
    const down = top > this._top;
    this._top = top;
    // An answer equal to the entries already there may never be set. Whoever scrolls on has seen it.
    if (!down || !this.searching) return;
    this.searching = false;
    this._wantsMore = true;
    this._watchEnd();
  };

  // ── Pictures in sight ──

  private _dropSight(): void {
    this._sightObserver?.disconnect();
    this._sightObserver = null;
    this._watched.clear();
    this._inSight.clear();
  }

  private _watchSight(): void {
    const grid = this._grid();
    if (this._sightObserver && this._sightObserver.root !== grid) this._dropSight();
    if (!grid) return;
    if (typeof IntersectionObserver === 'undefined') {
      for (const cell of this._cells()) this._load(cell);
      return;
    }
    const observer = (this._sightObserver ??= new IntersectionObserver(
      (records) => {
        for (const { target, isIntersecting } of records) {
          if (isIntersecting) {
            this._inSight.add(target);
            this._load(target);
          } else {
            this._inSight.delete(target);
            target.querySelector(`.${this._prefix}-picture`)?.toggleAttribute('data-away', true);
          }
        }
      },
      { root: grid, rootMargin: '50% 0px' },
    ));
    for (const cell of this._watched) {
      if (cell.isConnected) continue;
      observer.unobserve(cell);
      this._watched.delete(cell);
      this._inSight.delete(cell);
    }
    for (const cell of this._cells()) {
      if (this._watched.has(cell)) continue;
      this._watched.add(cell);
      observer.observe(cell);
    }
    // A cell in sight may hold another picture now, or another address.
    for (const cell of this._inSight) this._load(cell);
  }

  private _load(cell: Element): void {
    const picture = cell.querySelector(`.${this._prefix}-picture`);
    const img = picture?.querySelector('img');
    if (!img) return;
    picture!.removeAttribute('data-away');
    const src = img.dataset.src!;
    // Not written again: that would start an animation over.
    if (img.getAttribute('src') !== src) img.setAttribute('src', src);
  }

  // ── Drawing ──

  private _onPictureError(src: string): void {
    this._failed.add(src);
    // A set whose server is down fails picture by picture: one update a frame, not one each.
    this._failedFrame ||= requestAnimationFrame(() => {
      this._failedFrame = 0;
      this._host.requestUpdate();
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
    const scale = Math.min(1, this._options.frame / Math.max(w, h));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    context.imageSmoothingQuality = 'high';
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
  }

  /** What a button holds: the glyph, the picture, or the label of a picture that failed to load. */
  face(entry: PickerEntry, glyph: string, label: string): unknown {
    if (typeof entry.src !== 'string') return glyph;
    const reduced = this._motion?.matches ?? false;
    const src = (reduced && entry.still) || entry.src;
    if (this._failed.has(src)) return html`<span class="${this._prefix}-name">${label}</span>`;
    const freeze = reduced && !entry.still;
    const id = idOf(entry);
    const wait = !!this._options.inSight;
    // Keyed by the entry: a new address replaces the picture in place, and another entry never shows this one's
    // picture while its own loads. A frozen picture is hidden once drawn, so there the address is part of the key.
    return keyed(
      freeze ? `${id} ${src}` : id,
      html`<span class="${this._prefix}-picture">${freeze ? html`<canvas></canvas>` : nothing}<img
          alt="" loading="lazy" decoding="async" draggable="false"
          @load=${freeze ? (e: Event) => this._freeze(e.currentTarget as HTMLImageElement) : nothing}
          @error=${() => this._onPictureError(src)}
          data-src=${wait ? src : nothing}
          src=${wait ? nothing : src}
        /></span>`,
    );
  }

  // ── Pieces of the picker ──

  private readonly _onSearch = (e: Event): void => {
    this.query = (e.target as HTMLInputElement).value;
    this._focusedIndex = 0;
    this._host.requestUpdate();
    if (!this._host.manual) return;
    this.searching = true;
    this._host.dispatchEvent(new CustomEvent('void-input', { bubbles: true, composed: true, detail: { value: this.query } }));
  };

  search(label: string): unknown {
    return html`
      <input
        type="search"
        class="${this._prefix}-search"
        .value=${this.query}
        placeholder=${label}
        aria-label=${label}
        @input=${this._onSearch}
      />
    `;
  }

  tabs(tabs: ReadonlyArray<{ value: string; label: string }>, active: string, label: string): unknown {
    return html`
      <div class="${this._prefix}-tabs" role="tablist" aria-label=${label}>
        ${tabs.map(
          (tab) => html`
            <button
              type="button"
              role="tab"
              class="${this._prefix}-tab"
              aria-selected=${String(active === tab.value)}
              ?data-active=${active === tab.value}
              @click=${() => {
                this.category = tab.value;
                this._focusedIndex = 0;
                this._host.requestUpdate();
              }}
            >${tab.label}</button>
          `,
        )}
      </div>
    `;
  }

  /** The grid of `entries`; `value` is what an entry selects as, and its glyph (its id unless given). */
  grid(entries: readonly PickerEntry[], label: string, lang: string, value: (entry: PickerEntry) => string = idOf): unknown {
    this._placeFocus(entries);
    this._shown = entries;
    if (!entries.length) return nothing;
    const cols = this.columns();
    const rows: PickerEntry[][] = [];
    for (let i = 0; i < entries.length; i += cols) rows.push(entries.slice(i, i + cols));
    const activeIndex = Math.min(this._focusedIndex, entries.length - 1);
    const p = this._prefix;
    return html`
      <div class="${p}-grid" role="grid" aria-label=${label} @keydown=${this._onKeydown} @scroll=${this._onScroll}>
        ${rows.map(
          (row, rIdx) => html`
            <div class="${p}-row" role="row">
              ${row.map((entry, cIdx) => {
                const idx = rIdx * cols + cIdx;
                const name = this.labelOf(entry, lang);
                const chosen = value(entry);
                return html`
                  <span class="${p}-gridcell" role="gridcell">
                    <button
                      type="button"
                      class="${p}-cell"
                      tabindex=${idx === activeIndex ? '0' : '-1'}
                      aria-label=${name}
                      title=${name}
                      @focus=${() => this._focusIndex(idx)}
                      @click=${(e: Event) => this.select(entry, e.currentTarget as HTMLElement, chosen)}
                    >${this.face(entry, chosen, name)}</button>
                  </span>
                `;
              })}
            </div>
          `,
        )}
      </div>
    `;
  }

  select(entry: PickerEntry, item: HTMLElement, value = idOf(entry)): void {
    this._host.dispatchEvent(
      new CustomEvent('void-select', {
        bubbles: true,
        composed: true,
        detail: { value, item, label: this.labelOf(entry) },
      }),
    );
  }

  private readonly _onKeydown = (e: KeyboardEvent): void => {
    const action = actionFor(this._host, e);
    if (!action) return;
    const buttons = this._cells();
    if (!buttons.length) return;
    const cols = this.columns();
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
    this._focusIndex(idx);
    buttons[idx]?.focus();
  };
}
