import type { ComplexAttributeConverter, PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { InternalsFormControl, type FormSubmission, type FormValidityResult } from '../form-control.js';
import { actionFor } from '../keyboard.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { tableKeys } from '../keymaps/table.js';
import { localeOf, msg } from '../messages.js';
import { scrollbarCovers } from '../overflow.js';
import { TouchScroll } from '../touch-scroll.js';

/** A list of row values in a `value` attribute: a JSON array; empty is no attribute at all (a plain table carries none). */
const rowValues: ComplexAttributeConverter<string[]> = {
  fromAttribute(attribute: string | null): string[] {
    if (attribute === null || attribute.trim() === '') return [];
    try {
      const parsed: unknown = JSON.parse(attribute);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      // Not JSON: one value.
    }
    return [attribute];
  },
  toAttribute(values: string[] | null | undefined): string | null {
    return values && values.length ? JSON.stringify(values) : null;
  },
};

type Direction = 'ascending' | 'descending';
type SortType = 'text' | 'number' | 'date';

/** One body row: its value, where the server put it, and what was read from it (all dropped when the markup changes). */
interface Row {
  el: HTMLTableRowElement;
  value: string;
  orig: number;
  cells: string[] | null;
  hay: string | null;
  haySig: string;
  key: number | string | null;
  keyCol: number;
  /** The row's checkbox (a void-checkbox or a native one), when the table is selectable. */
  box: HTMLElement | null;
}

interface Header {
  th: Element;
  key: string;
  type: SortType | null;
  /** Left out of a filter over every column (selection and action columns). */
  skip: boolean;
}

const BOX = 'void-checkbox, input[type="checkbox"]';

/** The state of a checkbox of either kind. */
const boxChecked = (b: HTMLElement): boolean => (b as HTMLInputElement).checked ?? b.hasAttribute('checked');
const boxDisabled = (b: HTMLElement): boolean => Boolean((b as HTMLInputElement).disabled ?? b.hasAttribute('disabled'));
function setBox(b: HTMLElement, checked: boolean, indeterminate = false): void {
  if ('checked' in b) {
    if ((b as HTMLInputElement).checked !== checked) (b as HTMLInputElement).checked = checked;
  } else b.toggleAttribute('checked', checked);
  if ('indeterminate' in b) {
    if ((b as HTMLInputElement).indeterminate !== indeterminate) (b as HTMLInputElement).indeterminate = indeterminate;
  } else b.toggleAttribute('indeterminate', indeterminate);
}

/** Case- and accent-insensitive form of text, for matching. */
const fold = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const separators = new Map<string, { group: string; decimal: string }>();
/** The group and decimal separators a locale writes numbers with. */
function separatorsOf(locale: string): { group: string; decimal: string } {
  let s = separators.get(locale);
  if (!s) {
    s = { group: ',', decimal: '.' };
    try {
      for (const p of new Intl.NumberFormat(locale).formatToParts(-12345.6)) {
        if (p.type === 'group') s.group = p.value;
        else if (p.type === 'decimal') s.decimal = p.value;
      }
    } catch {
      // An unknown locale writes numbers as English does.
    }
    separators.set(locale, s);
  }
  return s;
}

/** A number as a reader of `locale` writes it ("1.234,5" in German, "1 234,5" in French, Arabic-Indic digits in Arabic). */
function parseNumber(raw: string, locale: string): number {
  const { group, decimal } = separatorsOf(locale);
  let s = raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[\s  ]/g, '')
    .replace(/[−–]/g, '-');
  if (group.trim() !== '') s = s.split(group).join('');
  if (decimal !== '.') s = s.split(decimal).join('.');
  const n = Number(s);
  return Number.isNaN(n) ? Number.parseFloat(s.replace(/[^\d.+\-eE]/g, '')) : n;
}

/** A count as the reader's locale writes it (the number in a `data-count` element). */
function formatCount(n: number, locale: string): string {
  try {
    return new Intl.NumberFormat(locale).format(n);
  } catch {
    return String(n);
  }
}

const collators = new Map<string, Intl.Collator>();
function collator(lang: string): Intl.Collator {
  let c = collators.get(lang);
  if (!c) {
    try {
      c = new Intl.Collator(lang || undefined, { numeric: true });
    } catch {
      c = new Intl.Collator(undefined, { numeric: true });
    }
    collators.set(lang, c);
  }
  return c;
}

/** How long typing in a filter field waits before the table filters (the one timer here: input debounce). */
const FILTER_DEBOUNCE = 150;

/** Table row groups, rows and cells, with the roles a browser may drop once their `display` changes. */
/** What marks a header cell as something to use (select all, sort) rather than only a column name. */
const CONTROLS = 'button, a[href], input, select, textarea, [tabindex], [role="checkbox"], [role="button"], [role="switch"]';

/** Rows above which a stacked table skips layout of rows that are out of view. */
const LONG_TABLE = 100;

const ROLES: Record<string, string> = {
  TABLE: 'table',
  THEAD: 'rowgroup',
  TBODY: 'rowgroup',
  TFOOT: 'rowgroup',
  TR: 'row',
  TD: 'cell',
};

/** The cells of a row (`row.cells` is missing in some DOM implementations). */
function cellsOf(row: Element): Element[] {
  return Array.from(row.children).filter((c) => c.tagName === 'TD' || c.tagName === 'TH');
}

function span(cell: Element): number {
  return Math.max(1, Number.parseInt(cell.getAttribute('colspan') ?? '1', 10) || 1);
}

interface Column {
  label: string;
  stack: string | null;
  align: string | null;
}

/** A bar takes the full width of a stacked row, without a label. */
const BARS = 'void-progress, progress, meter';

/** Elements without a box of their own: what is in them stands in the cell itself. */
const BOXLESS = new Set(['VOID-DROPDOWN-MENU', 'VOID-POPOVER', 'VOID-TOOLTIP', 'VOID-HOVER-CARD', 'SLOT']);
const NOT_DRAWN = new Set(['TEMPLATE', 'SCRIPT', 'STYLE']);

/** Width (rem) below which a stacked row is a column of lines: the theme's container query. */
const LINES_BELOW = 30;

type CellKind = 'empty' | 'bar' | 'mixed' | null;

/**
 * What a cell holds, for the layout of a stacked row: nothing (white space and comments count as nothing), a bar,
 * several pieces side by side, or one piece (null).
 */
function kindOf(cell: Element): CellKind {
  let pieces = 0;
  let text = false;
  let element = false;
  for (let n = cell.firstChild; n; n = n.nextSibling) {
    if (n.nodeType === 3) {
      // Text on both sides of a comment is one piece.
      if (!text && /\S/.test((n as Text).data)) {
        text = true;
        pieces++;
      }
    } else if (n.nodeType === 1 && !NOT_DRAWN.has((n as Element).tagName)) {
      element = true;
      text = false;
      pieces += BOXLESS.has((n as Element).tagName) ? 2 : 1;
    }
  }
  if (pieces === 0) return 'empty';
  if (element) {
    const bar = cell.querySelector(BARS);
    if (bar && bar.closest('td, th') === cell) return 'bar';
  }
  return pieces > 1 ? 'mixed' : null;
}

/** Whether what a cell holds takes more than one line: its boxes and lines of text have no height in common. */
function wraps(cell: Element): boolean {
  const range = cell.ownerDocument.createRange();
  range.selectNodeContents(cell);
  let top = -Infinity;
  let bottom = Infinity;
  for (const r of range.getClientRects()) {
    // Text for a screen reader only is clipped to a pixel.
    if (r.width <= 1 || r.height <= 1) continue;
    top = Math.max(top, r.top);
    bottom = Math.min(bottom, r.bottom);
  }
  return top >= bottom;
}

/** What a cell across every column takes from the header row: nothing. */
const WHOLE_ROW: Column = { label: '', stack: null, align: null };

/**
 * Data table around a native `<table>`: sets how it looks (`striped`, `hoverable`, `compact`,
 * `bordered`, `inset`), how it behaves when the container is narrow (`stack`) and when it is wider
 * than its container (`scrollable`, `sticky-header`, `sticky-column`).
 *
 * **Stacked presentation.** `stack` turns each row into a block of label and value pairs while the
 * table's container (not the viewport) is narrower than a breakpoint (`stack="48rem"`, `stack="always"`). Below 30rem (a phone)
 * each pair is a line, the label at the start and the value at the end; an empty cell is left out, a bar takes the full width,
 * and a value too long for the line goes below its label. From 30rem the pairs are tiles. The label of a cell is the
 * text of the header cell of its column; it is copied to the cell as `data-label` (a `data-label`
 * written on a cell is kept). `data-stack` on a header cell sets the role of a column in the block:
 * `title` (the block's heading, no label), `select` (a row checkbox, beside the title), `toggle` (a button that
 * unfolds the row, beside the title), `actions` (buttons, grouped at the end) or `hide` (left out). It is copied to
 * the cells of the column. A cell that spans every column (the unfolded row) has no label. While the table is stacked,
 * the words "Sort by" (message `table.sortBy`) stand in front of the first sort button.
 * `data-align="end"` on a header cell right-aligns a numeric column. Because browsers can drop table
 * semantics when `display` changes, a table with `stack` carries explicit table, row and cell roles.
 *
 * **Name.** A table needs a name: write a `<caption>` (the caption part; it can be visually hidden), or an
 * `aria-label` (or `label`) on the `<void-table>`, which the component copies onto the native `<table>`. `voidable check`
 * reports a `<void-table>` with neither (rule `missing-name`).
 *
 * **Overflow.** Nothing is clipped by default, so a menu, popover or tooltip opened from a cell is
 * always fully visible. `scrollable` makes the table its own horizontal scroll region: it is
 * focusable and labelled (`label`, else the `<caption>`, else an `aria-label` you wrote, else the message `table.scrollRegion`) only while it actually
 * overflows, and fades its edges while there is more to scroll to. `max-height` makes the region
 * scroll vertically too, which is what `sticky-header` needs; without it a sticky header sticks to
 * the page. Where the scrollbar lies over the content (macOS, touch screens) the theme leaves
 * `--void-scrollbar-room` for it under the last row while the table overflows.
 *
 * **Sorting.** `data-sort` on a header cell (`data-sort="number"` or `"date"`; text by default) makes the column
 * sortable: the component wraps the header's content in a `<button>`, writes `aria-sort` and, on activation,
 * cycles ascending, descending, none. A cell's `data-sort-value` is the value compared (ISO dates, raw numbers).
 * Text uses `Intl.Collator` for the closest `lang` with numeric collation; empty cells sort last in both
 * directions. One column at a time. `sort` is the column's `data-key` (else its index) and `sort-direction` its direction.
 *
 * **Filtering.** `filter` hides (with `hidden`) the body rows that do not contain every word, ignoring case and accents,
 * in all columns or in the `data-key`s of `filter-columns`. An author-written `<void-table-filter>` holding a search
 * input is wired to it (typing is debounced). A visually hidden live region says "N of M rows" and a
 * `<void-table-empty>` part shows while nothing matches.
 *
 * **Selection.** `selectable` (or `selectable="single"`) wires the checkboxes the author wrote in the rows (a
 * `void-checkbox` or a native one, in the `data-stack="select"` column) and in the header (select all, which acts
 * on the rows shown). Rows are identified by `data-value` (else their position). `value` is the selected row
 * values as a JSON array, submitted with the form when `name` is set. `<void-table-selection>` is shown while
 * anything is selected and `<void-table-select-all>` offers "all N rows" across server pages (`total-rows`,
 * `all-selected`).
 *
 * **Server mode.** `manual` leaves ordering, visibility and selection markup to the server: the table only
 * updates header state and fires the events.
 *
 * Shortcuts are opt-in: the `selectAll` key action has no default key, and `keys='{"selectAll":["Control+a","Meta+a"]}'` lets Ctrl or Cmd plus A inside the body select every shown row.
 *
 * @cssprop --void-table-max-height - Height at which a scrollable table starts scrolling vertically.
 * @fires {CustomEvent<{ column: string, direction: 'ascending' | 'descending' | 'none' }>} void-sort - A user activated a sortable header; cancelable.
 * @fires {CustomEvent<{ filter: string, shown: number, total: number }>} void-filter - The user changed the filter.
 * @fires {CustomEvent<{ value: string[], all: boolean }>} void-change - The user changed the selection. `preventDefault()` puts it back to what it was.
 */
export class VoidTable extends InternalsFormControl(VoidElement) {
  /** Shade every other body row. */
  @property({ type: Boolean, reflect: true }) striped = false;
  /** Highlight the body row under the pointer. */
  @property({ type: Boolean, reflect: true }) hoverable = false;
  /** Reduce the padding of the cells for a denser table. */
  @property({ type: Boolean, reflect: true }) compact = false;
  /** Draw a border around every cell. */
  @property({ type: Boolean, reflect: true }) bordered = false;
  /** For a table placed in a card or panel: its dividers and stripes run to the container's edge and its text stays aligned with the container's content. */
  @property({ type: Boolean, reflect: true }) inset = false;
  /**
   * Presents each row as a block of label and value pairs while the table's container is narrow: one line for
   * each pair below 30rem (a phone), tiles from there.
   * Present without a value: stack below the theme's breakpoint (`--void-table-stack-at`, 40rem).
   * A CSS length (`48rem`, `600px`) sets the breakpoint for this table, `always` stacks at every
   * width. Absent: always a table.
   */
  @property({ type: String, reflect: true }) stack: string | null = null;
  /** Makes the table a horizontal scroll region (focusable and labelled while it overflows) with faded edges. */
  @property({ type: Boolean, reflect: true }) scrollable = false;
  /** Keeps the header row in view: against the table's own scroll (with `max-height`) or against the page. */
  @property({ type: Boolean, reflect: true, attribute: 'sticky-header' }) stickyHeader = false;
  /** Keeps the first column in view while the table scrolls horizontally. */
  @property({ type: Boolean, reflect: true, attribute: 'sticky-column' }) stickyColumn = false;
  /** Height (a CSS length) at which a scrollable table scrolls vertically. */
  @property({ type: String, reflect: true, attribute: 'max-height' }) maxHeight: string | null = null;
  /** Accessible name of the scroll region (default: the table's caption, then an `aria-label` you wrote, then the `table.scrollRegion` message). */
  @property({ type: String, reflect: true }) label: string | null = null;
  /** The key (`data-key` of the header cell, else its position) of the column the rows are sorted by. */
  @property({ type: String, reflect: true }) sort: string | null = null;
  /** Direction of the sort. A `sort` without it is ascending. */
  @property({ type: String, reflect: true, attribute: 'sort-direction' }) sortDirection: string | null = null;
  /** Hides the body rows that do not contain every whitespace-separated word, ignoring case and accents. */
  @property({ type: String, reflect: true }) filter: string | null = null;
  /** The `data-key`s (or positions), separated by spaces or commas, of the columns `filter` looks at. Default: every column. */
  @property({ type: String, reflect: true, attribute: 'filter-columns' }) filterColumns: string | null = null;
  /**
   * Wires the row checkboxes. Present without a value: any number of rows; `single`: one row at a time.
   */
  @property({ type: String, reflect: true }) selectable: string | null = null;
  /** The server renders order, visibility, `aria-sort` and selection; the table only fires its events and updates header state. */
  @property({ type: Boolean, reflect: true }) manual = false;
  /** How many rows there are in all, across the server's pages. Enables `<void-table-select-all>`. */
  @property({ type: Number, reflect: true, attribute: 'total-rows' }) totalRows: number | null = null;
  /** Every row across the server's pages is selected (the user activated the select-all part). The server applies the action to the full set. */
  @property({ type: Boolean, reflect: true, attribute: 'all-selected' }) allSelected = false;
  /** Key actions (JSON): `{"selectAll":["Control+a","Meta+a"]}` turns on select-all by keyboard, which has no default key. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = tableKeys;

  /** Selected row values: the component's own state, the single source of truth. */
  #selected = new Set<string>();
  #valueCache: string[] | null = null;
  #rows: Row[] | null = null;
  #byEl = new Map<Element, Row>();
  /** The rows in the order they are in the document. */
  #display: Row[] = [];
  #head: HTMLTableRowElement | null = null;
  #table: HTMLTableElement | null = null;
  #sortable = false;
  #dirty = true;
  #selDirty = true;
  #hiddenDirty = false;
  #sortSig = '';
  /** The locale the cached sort keys were read for. */
  #keyLocale = '';
  #filterSig = '';
  /** The rows were last read while the parser was still adding to the table. */
  #partial = false;
  /** Whether checked boxes in the markup still become the selection: undecided until there are rows, over once all are read. */
  #adopting: boolean | null = null;
  /** Rows and boxes whose initial state was read: what the user does to them since is not read as markup. */
  #adopted = new WeakSet<Element>();
  #anchor: string | null = null;
  #shift = false;
  #ours = new WeakSet<Element>();
  #autoName = new WeakMap<Element, string>();
  #live: HTMLElement | null = null;
  #message: string | null = null;
  #debounce: ReturnType<typeof setTimeout> | null = null;
  #typing = false;
  #lastFilterShown = { shown: 0, total: 0 };

  #mutations: MutationObserver | null = null;
  #resize: ResizeObserver | null = null;
  #queued = false;
  /** The `<table>` the resize observer watches beside the host: wider cells can leave the host's own size as it is. */
  #watched: HTMLTableElement | null = null;
  /** The resize observer has reported since the table was connected. */
  #resized = false;
  #barFrame = 0;
  /** The pass that is due comes from the resize observer. */
  #resizing = false;
  #fitFrame = 0;
  /** Rows of a long table that came into view and whose values are to be measured. */
  #drawn = new Set<Element>();
  #fitAll = false;
  #autoLabels = new WeakMap<Element, string>();
  #tableLabels = new WeakMap<Element, string>();
  /** Watches the host's own name, which no property reflects. */
  #nameWatch: MutationObserver | null = null;
  #autoStack = new WeakMap<Element, string>();
  #autoAlign = new WeakMap<Element, string>();
  #autoCell = new WeakMap<Element, string>();
  #autoIndex = new WeakMap<Element, string>();
  /** The table, header cells and rows' cells that carry a column number, because a cell of theirs is left out. */
  #indexed = new Set<Element>();
  #autoSortLabel = new WeakMap<Element, string>();
  /** The header cell with the words in front of the sort buttons. */
  #sortLabelled: Element | null = null;
  /** The cells that hold several pieces, whose fit beside the label is measured. */
  #mixed: Element[] = [];
  #writtenLabel: string | null = null;
  #wroteTabindex = false;
  #wroteRole = false;
  #stackStyled = false;

  /** Tells a tap from a touch that was scrolling; there while connected. */
  #touch: TouchScroll | null = null;

  override connectedCallback(): void {
    super.connectedCallback();
    this.#mutations ??= new MutationObserver((records) => this.#noticeMutations(records));
    this.#mutations.observe(this, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: [
        'data-label', 'data-stack', 'data-align', 'role', 'colspan',
        'data-value', 'data-sort-value', 'data-key', 'data-sort', 'hidden', 'aria-selected', 'checked', 'disabled',
      ],
    });
    this.addEventListener('click', this.#onClickCapture, true);
    this.#touch ??= TouchScroll.watch(this);
    this.addEventListener('click', this.#onClick);
    this.addEventListener('change', this.#onChange);
    this.addEventListener('void-change', this.#onVoidChange);
    this.addEventListener('input', this.#onInput);
    this.addEventListener('keydown', this.#onKeydown);
    this.#dirty = true;
    this.#selDirty = true;
    this.#nameWatch ??= new MutationObserver(() => this.#schedule());
    this.#nameWatch.observe(this, { attributes: true, attributeFilter: ['aria-label'] });
    if (typeof ResizeObserver !== 'undefined') {
      this.#resize ??= new ResizeObserver(() => {
        this.#resized = true;
        this.#resizing = true;
        this.#schedule();
      });
      this.#resize.observe(this);
    }
    this.addEventListener('scroll', this.#onScroll, { passive: true });
    this.addEventListener('contentvisibilityautostatechange', this.#onRowShown, true);
    this.#schedule();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.ownerDocument.removeEventListener('DOMContentLoaded', this.#onParsed);
    this.#mutations?.disconnect();
    this.#nameWatch?.disconnect();
    this.#resize?.disconnect();
    this.#watched = null;
    cancelAnimationFrame(this.#barFrame);
    cancelAnimationFrame(this.#fitFrame);
    this.#resized = false;
    this.removeEventListener('scroll', this.#onScroll);
    this.removeEventListener('contentvisibilityautostatechange', this.#onRowShown, true);
    this.removeEventListener('click', this.#onClickCapture, true);
    this.removeEventListener('click', this.#onClick);
    this.#touch?.release();
    this.#touch = null;
    this.removeEventListener('change', this.#onChange);
    this.removeEventListener('void-change', this.#onVoidChange);
    this.removeEventListener('input', this.#onInput);
    this.removeEventListener('keydown', this.#onKeydown);
    if (this.#debounce !== null) clearTimeout(this.#debounce);
    this.#debounce = null;
  }

  // ── Selection state (value) ───────────────────────────────────────────────

  /**
   * The values of the selected rows, as a list; the `value` attribute is the same list as a JSON array
   * (`value='["a","b"]'`), kept in step as the selection changes. Setting it selects those rows (it does not fire `void-change`).
   * Values that match no row are dropped when the rows are known.
   * @default []
   */
  @property({ converter: rowValues, reflect: true })
  get value(): string[] {
    if (this.#valueCache) return [...this.#valueCache];
    const rows = this.#rows;
    let list = [...this.#selected];
    if (rows && rows.length) {
      list = rows.filter((r) => this.#selected.has(r.value)).map((r) => r.value);
      // Selected rows the parser has not reached are part of the selection.
      if (this.#partial) list = [...new Set([...list, ...this.#selected])];
    }
    this.#valueCache = list;
    return [...list];
  }

  set value(values: string[]) {
    const list = Array.isArray(values) ? values.map(String) : [];
    this.#selected = new Set(list);
    if (this.#adopting) this.#adopting = false;
    this.#valueCache = null;
    this.#selDirty = true;
    this.requestUpdate('value', undefined);
  }

  /**
   * One entry per selected row. A table that is not `selectable` has nothing to submit: it is form-associated
   * (that is fixed per class, so it is listed in `form.elements` either way) but it adds no entry to the form.
   */
  protected formSubmission(): FormSubmission {
    return this.selectable === null ? null : this.value;
  }

  /** `required` means "select at least one row": it has no meaning on a table that is not `selectable`. */
  protected override formValidity(): FormValidityResult | null {
    return this.selectable === null ? null : super.formValidity();
  }

  /**
   * A morph may have reset what a row's checkbox shows or whether a row is hidden without any change a
   * mutation observer sees (a property): the component's own state is written again, nothing is read back.
   */
  protected override morphedCallback(): void {
    if (!this.#rows) return;
    this.#selDirty = true;
    this.#hiddenDirty = true;
    this.#schedule();
  }

  /** The server rendered a new `value` or `selectable`: re-apply it to the rows. */
  protected override serverChangedCallback(names: ReadonlySet<string>): void {
    super.serverChangedCallback(names);
    this.#selDirty = true;
    this.#schedule();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.setHostStyle('--void-table-max-height', this.maxHeight || '');
    const at = (this.stack ?? '').trim();
    if (/^\d*\.?\d+(px|rem|em)$/.test(at)) {
      this.setHostStyle('--void-table-stack-at', at);
      this.#stackStyled = true;
    } else if (this.#stackStyled) {
      this.setHostStyle('--void-table-stack-at', null);
      this.#stackStyled = false;
    }
    // A filter set from outside (attribute, script, server) is shown in the field; what the user is typing is never overwritten.
    if (changed.has('filter') && !this.#typing) {
      const input = this.#filterInput();
      const text = this.filter ?? '';
      if (input && input.value !== text) input.value = text;
    }
    // A redraw with nothing changed is the language changing (the messages registry): sort and name for it.
    if (changed.size === 0) {
      this.#sortSig = '';
      this.#selDirty = true;
    }
    if (changed.has('sort') || changed.has('sortDirection')) this.#sortSig = '';
    if (changed.has('selectable') || changed.has('allSelected') || changed.has('totalRows')) this.#selDirty = true;
    this.#schedule();
  }

  #onScroll = (): void => this.#syncEdges();

  #onParsed = (): void => this.#schedule();

  /**
   * Whether the parser may still add rows: the elements were defined before the table was parsed (a blocking
   * script, a streamed page). A node after the table means its end tag was read. The document's own end is
   * listened for, because the end of a table changes nothing inside it.
   */
  #parsing(): boolean {
    const doc = this.ownerDocument;
    if (doc.readyState !== 'loading' || this.nextSibling) return false;
    doc.addEventListener('DOMContentLoaded', this.#onParsed, { once: true });
    return true;
  }

  /** Coalesces every trigger (mutations, resizes, property changes) into one pass after layout. */
  #schedule(): void {
    if (this.#queued) return;
    this.#queued = true;
    queueMicrotask(() => {
      this.#queued = false;
      if (!this.isConnected) return;
      this.#syncCells(this.stack !== null);
      // A value that moves below its label resizes the table: not while the observer's reports are handed out.
      if (this.#resizing) this.#fitLater();
      else this.#fit(this.#mixed);
      this.#resizing = false;
      this.#syncData();
      this.#syncRegion();
      this.#syncBar();
      // Writing labels and roles is not news to the observer.
      this.#mutations?.takeRecords();
    });
  }

  /** Has the size of the `<table>` reported too. Observing it a second time would report it again, so only a new one. */
  #watchTable(): void {
    if (this.#watched === this.#table) return;
    if (this.#watched) this.#resize?.unobserve(this.#watched);
    this.#watched = this.#table;
    if (this.#watched) this.#resize?.observe(this.#watched);
  }

  // ── Stacked presentation ──────────────────────────────────────────────────

  /** Copies each column's label, role and alignment from its header cell to the cells under it. */
  #syncCells(stacked: boolean): void {
    let title = false;
    let select = false;
    let toggle = false;
    let sortCell: Element | null = null;
    const indexed = new Set<Element>();
    this.#mixed = [];
    let rowCount = 0;
    let primary: HTMLTableElement | null = null;
    let sortable = false;
    for (const table of this.querySelectorAll('table')) {
      if (!this.#ownTable(table)) continue;
      primary ??= table;
      this.#syncName(table);
      if (stacked) this.#setRole(table);
      const headRow = this.#headerRow(table);
      const columns: Column[] = [];
      if (headRow) {
        for (const th of cellsOf(headRow)) {
          if (table === primary && th.hasAttribute('data-sort')) {
            sortable = true;
            this.#ensureSortButton(th);
          }
          const label = th.hasAttribute('data-label')
            ? (th.getAttribute('data-label') ?? '')
            : (th.textContent ?? '').replace(/\s+/g, ' ').trim();
          const column: Column = { label, stack: th.getAttribute('data-stack'), align: th.getAttribute('data-align') };
          if (column.stack === 'title') title = true;
          if (column.stack === 'select') select = true;
          if (column.stack === 'toggle') toggle = true;
          const controls = th.querySelector(CONTROLS) !== null;
          if (controls !== th.hasAttribute('data-controls')) th.toggleAttribute('data-controls', controls);
          if (stacked && table === primary && controls && sortCell === null && column.stack !== 'hide' && th.hasAttribute('data-sort')) sortCell = th;
          for (let i = 0; i < span(th); i++) columns.push(column);
        }
      }
      if (headRow) {
        const controls = headRow.querySelector('[data-controls]') !== null;
        if (controls !== headRow.hasAttribute('data-controls')) headRow.toggleAttribute('data-controls', controls);
      }
      if (stacked) for (const el of table.querySelectorAll(':scope > thead, :scope > tbody, :scope > tfoot')) this.#setRole(el);
      for (const row of Array.from(table.querySelectorAll('tr'))) {
        if (row.closest('table') !== table) continue;
        rowCount++;
        if (stacked) this.#setRole(row);
        const inHead = row.parentElement?.tagName === 'THEAD' || row === headRow;
        let index = 0;
        let leftOut = false;
        const cells = cellsOf(row);
        for (const cell of cells) {
          if (stacked) {
            if (cell.tagName === 'TH') this.#setRole(cell, inHead || cell.getAttribute('scope') === 'col' ? 'columnheader' : 'rowheader');
            else this.#setRole(cell);
          }
          if (!inHead) {
            const own = columns[index];
            // A cell across every column (an unfolded detail) belongs to none: it takes no label, role or alignment.
            const whole = columns.length > 1 && span(cell) >= columns.length;
            const column = own && whole ? WHOLE_ROW : own;
            if (column) {
              if (stacked) this.#sync(cell, 'data-label', column.label, this.#autoLabels, true);
              this.#sync(cell, 'data-stack', column.stack, this.#autoStack);
              this.#sync(cell, 'data-align', column.align, this.#autoAlign);
            }
            if (stacked) {
              const kind = kindOf(cell);
              if (kind === 'empty') leftOut = true;
              this.#syncKind(cell, whole && kind !== 'empty' ? 'span' : kind);
            }
          }
          index += span(cell);
        }
        if (leftOut) this.#number(cells, indexed);
      }
      if (indexed.size && headRow) {
        this.#number(cellsOf(headRow), indexed);
        this.#sync(table, 'aria-colcount', String(columns.length), this.#autoIndex);
        indexed.add(table);
      }
    }
    for (const el of this.#indexed) {
      if (!indexed.has(el)) this.#sync(el, el.tagName === 'TABLE' ? 'aria-colcount' : 'aria-colindex', null, this.#autoIndex);
    }
    this.#indexed = indexed;
    if (this.#sortLabelled && this.#sortLabelled !== sortCell) this.#sync(this.#sortLabelled, 'data-sort-label', null, this.#autoSortLabel);
    if (sortCell) this.#sync(sortCell, 'data-sort-label', msg(this, 'table.sortBy'), this.#autoSortLabel);
    this.#sortLabelled = sortCell;
    this.#table = primary;
    this.#watchTable();
    this.#sortable = sortable;
    // Where a title or row checkbox is, the checkbox sits beside the title (CSS cannot ask a row what it holds cheaply).
    this.setHostAttribute('data-stack-title', title ? '' : null);
    this.setHostAttribute('data-stack-select', select ? '' : null);
    this.setHostAttribute('data-stack-toggle', toggle ? '' : null);
    // A long table lets the browser skip the rows that are out of view while it stacks.
    this.setHostAttribute('data-long', rowCount > LONG_TABLE ? '' : null);
  }

  /**
   * Names the native table: by its `<caption>` (the caption part), by a name the author wrote on it, or by the
   * host's own `aria-label` or `label`, which a generic element cannot carry to a screen reader, so it is copied
   * onto the table (the host keeps it too, as the name of its scroll region).
   */
  #syncName(table: HTMLTableElement): void {
    const host = this.getAttribute('aria-label');
    const own = host !== null && host !== this.#writtenLabel && host.trim() !== '' ? host : null;
    const hostLabel = own ?? (this.label?.trim() ? this.label : null);
    const current = table.getAttribute('aria-label');
    const mine = this.#tableLabels.get(table);
    const authored = (current !== null && current !== mine) || table.hasAttribute('aria-labelledby') || table.querySelector(':scope > caption') !== null;
    if (hostLabel === null || authored) {
      if (mine !== undefined && current === mine) table.removeAttribute('aria-label');
      this.#tableLabels.delete(table);
      return;
    }
    if (current !== hostLabel) table.setAttribute('aria-label', hostLabel);
    this.#tableLabels.set(table, hostLabel);
  }

  /**
   * Numbers the columns of a row that leaves a cell out on a phone: a cell that is not drawn is not in the
   * accessibility tree, and the ones after it would be read with the header before theirs.
   */
  #number(cells: Element[], indexed: Set<Element>): void {
    let column = 1;
    for (const cell of cells) {
      this.#sync(cell, 'aria-colindex', String(column), this.#autoIndex);
      indexed.add(cell);
      column += span(cell);
    }
  }

  /** Tells the theme what a cell holds (`data-cell`). A cell of several pieces keeps "below" until it is measured again. */
  #syncKind(cell: Element, kind: CellKind | 'span'): void {
    const line = !cell.hasAttribute('data-stack') && cell.getAttribute('data-label') !== '';
    let next: string | null = kind;
    if (kind === 'mixed' || kind === 'bar') {
      if (!line) next = null;
      else if (kind === 'mixed') {
        this.#mixed.push(cell);
        if (this.#autoCell.get(cell) === 'below') next = 'below';
      }
    }
    this.#sync(cell, 'data-cell', next, this.#autoCell);
  }

  /**
   * On a phone, puts a value of several pieces below its label when it does not fit beside it. CSS does that for a
   * value of one piece; several have no box around them that could move. Rows out of view in a long table are
   * measured when the browser draws them.
   */
  #fit(cells: Element[]): void {
    if (!cells.length || typeof this.getClientRects !== 'function') return;
    const rem = Number.parseFloat(getComputedStyle(this.ownerDocument.documentElement).fontSize) || 16;
    if (this.clientWidth >= LINES_BELOW * rem) return;
    const drawn = this.hasAttribute('data-long') ? cells.filter((c) => c.checkVisibility?.({ contentVisibilityAuto: true }) ?? true) : cells;
    for (const c of drawn) if (this.#autoCell.get(c) === 'below') this.#sync(c, 'data-cell', 'mixed', this.#autoCell);
    const long = drawn.filter(wraps);
    for (const c of long) this.#sync(c, 'data-cell', 'below', this.#autoCell);
  }

  /** Measures in the next frame: every value of several pieces, or those of one row. */
  #fitLater(row?: Element): void {
    if (row) this.#drawn.add(row);
    else this.#fitAll = true;
    cancelAnimationFrame(this.#fitFrame);
    this.#fitFrame = requestAnimationFrame(() => {
      const rows = this.#drawn;
      this.#fit(this.#fitAll ? this.#mixed : this.#mixed.filter((c) => c.parentElement !== null && rows.has(c.parentElement)));
      rows.clear();
      this.#fitAll = false;
    });
  }

  #onRowShown = (e: Event): void => {
    if (!(e as ContentVisibilityAutoStateChangeEvent).skipped && e.target instanceof Element && this.#mixed.length) this.#fitLater(e.target);
  };

  #headerRow(table: HTMLTableElement): HTMLTableRowElement | null {
    const headRows = table.querySelectorAll<HTMLTableRowElement>(':scope > thead > tr');
    if (headRows.length) return headRows[headRows.length - 1];
    const first = table.querySelector<HTMLTableRowElement>(':scope > tbody > tr, :scope > tr');
    return first && cellsOf(first).every((c) => c.tagName === 'TH') ? first : null;
  }

  /** Writes a value derived from the header cell unless the author wrote a different one on the cell. */
  #sync(cell: Element, name: string, value: string | null, written: WeakMap<Element, string>, emptyIsValue = false): void {
    const current = cell.getAttribute(name);
    const mine = written.get(cell);
    if (current !== null && current !== mine) return;
    const next = value === null || (!emptyIsValue && value === '') ? null : value;
    if (next === null) {
      if (current !== null) cell.removeAttribute(name);
      written.delete(cell);
    } else {
      if (current !== next) cell.setAttribute(name, next);
      written.set(cell, next);
    }
  }

  #setRole(el: Element, role = ROLES[el.tagName]): void {
    if (!role) return;
    if (!el.hasAttribute('role')) el.setAttribute('role', role);
  }

  // ── Sorting, filtering and selection ──────────────────────────────────────

  /**
   * Records what an outside change touched, so the next pass reads again only what it must: the rows' text
   * and values (markup), or the rows' selection and visibility (attributes a morph can reset).
   */
  #noticeMutations(records: MutationRecord[]): void {
    const live = this.#live;
    for (const r of records) {
      const t = r.target;
      if (live && (t === live || live.contains(t))) continue;
      if (r.type === 'attributes') {
        const n = r.attributeName;
        if (n === 'data-value' || n === 'data-sort-value' || n === 'data-key' || n === 'data-sort') this.#dirty = true;
        else if (n === 'hidden') this.#hiddenDirty = true;
        else if (n === 'checked' || n === 'disabled' || n === 'aria-selected') this.#selDirty = true;
      } else {
        this.#dirty = true;
      }
    }
    this.#schedule();
  }

  /** Puts a real button around the content of a sortable header, unless the author wrote a control there. */
  #ensureSortButton(th: Element): void {
    if (!th.firstChild || th.querySelector('button, a[href], input, select, textarea, [role="button"]')) return;
    const button = this.ownerDocument.createElement('button');
    button.type = 'button';
    button.setAttribute('data-sort-button', '');
    button.append(...Array.from(th.childNodes));
    th.append(button);
  }

  #headers(head: HTMLTableRowElement): Header[] {
    return cellsOf(head).map((th, i) => {
      const type = th.getAttribute('data-sort');
      const stack = th.getAttribute('data-stack');
      return {
        th,
        key: th.getAttribute('data-key') ?? String(i),
        type: type === null ? null : type === 'number' || type === 'date' ? type : 'text',
        skip: stack === 'select' || stack === 'toggle' || stack === 'actions' || stack === 'hide',
      };
    });
  }

  /** Whether a table is this element's own: not one in a cell of its table, whether a `<void-table>` or a plain one. */
  #ownTable(table: Element): boolean {
    if (!this.#owns(table)) return false;
    const outer = table.parentElement?.closest('table, void-table');
    return outer === this;
  }

  #owns(el: Element): boolean {
    return el.closest('void-table') === this;
  }

  /** One coalesced pass over what the sort, filter and selection need: nothing at all for a table that uses none of them. */
  #syncData(): void {
    const table = this.#table;
    const parts = Array.from(this.getElementsByTagName('void-table-filter')).filter((p) => this.#owns(p));
    const filtering = !!this.filter?.trim();
    if (!table || !(this.#sortable || filtering || this.selectable !== null || parts.length > 0 || this.#rows)) return;
    const head = this.#headerRow(table);
    this.#head = head;
    const cols = head ? this.#headers(head) : [];
    if (this.#dirty || !this.#rows || (this.#partial && !this.#parsing())) this.#rebuild(table, head, cols);
    const rows = this.#rows!;
    this.#ensureLive();

    if (!this.manual) this.#applySort(rows, cols);
    const { shown, total } = this.#applyFilter(rows, cols);
    this.#lastFilterShown = { shown, total };

    for (const c of cols) {
      if (c.type === null) continue;
      const want = this.sort === c.key ? (this.sortDirection === 'descending' ? 'descending' : 'ascending') : 'none';
      if (c.th.getAttribute('aria-sort') !== want) c.th.setAttribute('aria-sort', want);
    }
    if (this.#selDirty) this.#paint();

    if (!this.manual) {
      for (const p of this.getElementsByTagName('void-table-empty')) {
        if (this.#owns(p)) this.#setHidden(p, shown !== 0);
      }
    }
    if (filtering || parts.length > 0) {
      const message = filtering && !this.manual ? msg(this, 'table.rowsShown', { shown, total }) : msg(this, 'table.rows', { count: shown });
      if (this.#message === null) this.#message = message;
      else if (message !== this.#message) {
        this.#message = message;
        this.#say(message);
      }
    }
  }

  #setHidden(el: Element, hidden: boolean): void {
    if ((el as HTMLElement).hidden !== hidden) (el as HTMLElement).hidden = hidden;
  }

  /** Reads the body rows again: their values, their order as the server rendered it, and their checkboxes. */
  #rebuild(table: HTMLTableElement, head: HTMLTableRowElement | null, cols: Header[]): void {
    const els = Array.from(table.querySelectorAll<HTMLTableRowElement>(':scope > tbody > tr, :scope > tr')).filter((r) => r !== head);
    const prev = this.#byEl;
    // The same rows as before keep the position the server gave them, even while the table shows them sorted.
    // So do the rows read so far when the parser adds more after them.
    const partial = this.#partial;
    this.#partial = this.#parsing();
    const same = !this.manual && this.#rows !== null && (partial ? prev.size <= els.length : prev.size === els.length) && els.every((e, i) => prev.has(e) === i < prev.size);
    const selectCol = this.selectable === null ? -2 : cols.findIndex((c) => c.th.getAttribute('data-stack') === 'select');
    const byEl = new Map<Element, Row>();
    const rows = els.map((el, i) => {
      const orig = same ? (prev.get(el)?.orig ?? i) : i;
      let box: HTMLElement | null = null;
      if (selectCol !== -2) {
        // A table in an unfolded row has checkboxes of its own.
        for (const b of (selectCol >= 0 ? cellsOf(el)[selectCol] : el)?.querySelectorAll<HTMLElement>(BOX) ?? []) {
          if (b.closest('table') !== table) continue;
          box = b;
          break;
        }
      }
      const row: Row = { el, value: el.getAttribute('data-value') ?? String(orig), orig, cells: null, hay: null, haySig: '\0', key: null, keyCol: -1, box };
      byEl.set(el, row);
      return row;
    });
    this.#display = [...rows];
    if (same) rows.sort((a, b) => a.orig - b.orig);
    this.#byEl = byEl;
    this.#rows = rows;
    this.#dirty = false;
    this.#sortSig = '';
    this.#filterSig = '';
    this.#selDirty = true;
    this.#valueCache = null;

    if (!rows.length) return;
    let changed = false;
    // A table the server rendered with checked boxes starts with that selection (once per row, and only when `value` says nothing).
    if (this.selectable !== null) {
      this.#adopting ??= !this.#selected.size && !this.hasAttribute('value');
      if (this.#adopting) {
        for (const r of rows) {
          const box = r.box !== null && !this.#adopted.has(r.box) && boxChecked(r.box);
          const marked = !this.#adopted.has(r.el) && r.el.getAttribute('aria-selected') === 'true';
          this.#adopted.add(r.el);
          if (r.box) this.#adopted.add(r.box);
          if ((box || marked) && !this.#selected.has(r.value)) {
            this.#selected.add(r.value);
            changed = true;
          }
        }
        if (!this.#partial) this.#adopting = false;
      }
    }
    // Only a table that is all there can say which selected rows do not exist.
    if (!this.#partial) {
      // Rows that are gone (the server removed them) leave the selection, silently: nobody chose that.
      const known = new Set(rows.map((r) => r.value));
      for (const v of this.#selected) {
        if (!known.has(v)) {
          this.#selected.delete(v);
          changed = true;
        }
      }
      if (this.selectable === 'single' && this.#selected.size > 1) {
        const first = rows.find((r) => this.#selected.has(r.value))!;
        this.#selected = new Set([first.value]);
        changed = true;
      }
    }
    if (changed) {
      this.#valueCache = null;
      this.requestUpdate('value', undefined);
    }
  }

  /** What a cell is compared by: its `data-sort-value`, else its text; null when empty (empty cells sort last). */
  #sortKey(row: Row, col: number, type: SortType): number | string | null {
    const cell = cellsOf(row.el)[col];
    if (!cell) return null;
    const authored = cell.getAttribute('data-sort-value');
    const raw = (authored ?? cell.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (raw === '') return null;
    if (type === 'number') {
      // A data-sort-value is machine-readable (1234.5); the text of a cell is written for the reader's locale (1.234,5).
      const n = authored !== null && !Number.isNaN(Number(raw)) ? Number(raw) : parseNumber(raw, localeOf(this));
      return Number.isNaN(n) ? null : n;
    }
    if (type === 'date') {
      const t = Date.parse(raw);
      return Number.isNaN(t) ? null : t;
    }
    return raw;
  }

  #applySort(rows: Row[], cols: Header[]): void {
    const col = this.sort === null ? -1 : cols.findIndex((c) => c.key === this.sort);
    const dir: Direction = this.sortDirection === 'descending' ? 'descending' : 'ascending';
    const sig = col < 0 ? 'none' : `${col}|${dir}`;
    if (sig === this.#sortSig) return;
    this.#sortSig = sig;
    let order = rows;
    if (col >= 0) {
      const type = cols[col]!.type ?? 'text';
      const locale = localeOf(this);
      const coll = collator(locale);
      // Numbers are read for the locale, so a change of language reads them again.
      const relocale = this.#keyLocale !== locale;
      this.#keyLocale = locale;
      for (const r of rows) {
        if (relocale || r.keyCol !== col) {
          r.key = this.#sortKey(r, col, type);
          r.keyCol = col;
        }
      }
      const sign = dir === 'ascending' ? 1 : -1;
      order = [...rows].sort((a, b) => {
        const ka = a.key;
        const kb = b.key;
        if (ka === null || kb === null) return ka === kb ? 0 : ka === null ? 1 : -1;
        const c = type === 'text' ? coll.compare(ka as string, kb as string) : (ka as number) - (kb as number);
        return c * sign;
      });
    }
    this.#place(order);
  }

  /** Puts the rows in the given order: detached and reattached in one go, keeping focus where it was. */
  #place(order: Row[]): void {
    const cur = this.#display;
    if (order.length === cur.length && order.every((r, i) => r === cur[i])) return;
    const active = this.ownerDocument.activeElement;
    const focused = active && this.contains(active) ? (active as HTMLElement) : null;
    const groups = new Map<Node, Row[]>();
    for (const r of order) {
      const parent = r.el.parentNode;
      if (!parent) continue;
      const list = groups.get(parent);
      if (list) list.push(r);
      else groups.set(parent, [r]);
    }
    for (const [parent, list] of groups) {
      const mover = parent as unknown as { moveBefore?: (node: Node, child: Node | null) => void };
      let moved = false;
      if (typeof mover.moveBefore === 'function') {
        // Moves keep the state of the elements in the rows (an open menu, focus).
        try {
          for (const r of list) mover.moveBefore(r.el, null);
          moved = true;
        } catch {
          moved = false;
        }
      }
      if (!moved) {
        const fragment = this.ownerDocument.createDocumentFragment();
        for (const r of list) fragment.appendChild(r.el);
        parent.appendChild(fragment);
      }
    }
    this.#display = order;
    if (focused && focused.isConnected && this.ownerDocument.activeElement !== focused) focused.focus({ preventScroll: true });
  }

  /** Hides the rows that do not match the filter (never removes them) and counts what is shown. */
  #applyFilter(rows: Row[], cols: Header[]): { shown: number; total: number } {
    if (this.manual) return { shown: rows.length, total: rows.length };
    const terms = fold(this.filter ?? '').split(/\s+/).filter(Boolean);
    const keys = (this.filterColumns ?? '').split(/[\s,]+/).filter(Boolean);
    const idx = keys.map((k) => cols.findIndex((c) => c.key === k)).filter((i) => i >= 0);
    const colSig = idx.join(',');
    const sig = `${terms.join(' ')}|${colSig}`;
    if (sig === this.#filterSig && !this.#hiddenDirty) return this.#lastFilterShown;
    let shown = 0;
    let total = 0;
    for (const r of rows) {
      const el = r.el;
      // A row the author hid is not ours to show, and is not counted.
      if (el.hidden && !this.#ours.has(el)) continue;
      total++;
      let match = true;
      if (terms.length) {
        r.cells ??= cellsOf(el).map((c) => fold(c.textContent ?? ''));
        if (r.haySig !== colSig) {
          r.hay = (idx.length ? idx.map((i) => r.cells![i] ?? '') : r.cells.filter((_, i) => !cols[i]?.skip)).join(' ');
          r.haySig = colSig;
        }
        const hay = r.hay!;
        for (const t of terms) {
          if (!hay.includes(t)) {
            match = false;
            break;
          }
        }
      }
      if (match) shown++;
      if (el.hidden === match) el.hidden = !match;
      if (match) this.#ours.delete(el);
      else this.#ours.add(el);
    }
    if (sig !== this.#filterSig) this.#selDirty = true;
    this.#filterSig = sig;
    this.#hiddenDirty = false;
    return { shown, total };
  }

  // ── Selection ─────────────────────────────────────────────────────────────

  #disabledRow(r: Row): boolean {
    return r.el.hasAttribute('data-disabled') || (r.box !== null && boxDisabled(r.box));
  }

  /** The rows that select-all acts on: shown (not hidden by the filter or the server) and not disabled. */
  #shownRows(): Row[] {
    return this.#display.filter((r) => !r.el.hidden && !this.#disabledRow(r));
  }

  #headBox(): HTMLElement | null {
    return this.#head?.querySelector<HTMLElement>(BOX) ?? null;
  }

  /** Writes the selection into the rows, the header checkbox and the parts. Reads nothing back from them. */
  #paint(): void {
    this.#selDirty = false;
    const rows = this.#rows;
    if (!rows || this.selectable === null) return;
    const sel = this.#selected;
    for (const r of rows) {
      const on = sel.has(r.value);
      if (r.box) setBox(r.box, on);
      const as = on ? 'true' : 'false';
      if (r.el.getAttribute('aria-selected') !== as) r.el.setAttribute('aria-selected', as);
    }
    const shown = this.#shownRows();
    let count = 0;
    for (const r of shown) if (sel.has(r.value)) count++;
    const all = shown.length > 0 && count === shown.length;
    const headBox = this.selectable === 'single' ? null : this.#headBox();
    if (headBox) {
      setBox(headBox, all, !all && count > 0);
      const filtering = !!this.filter?.trim();
      const name = filtering ? msg(this, 'table.selectAllShown', { count: shown.length }) : msg(this, 'table.selectAll');
      const current = headBox.getAttribute('aria-label');
      const mine = this.#autoName.get(headBox);
      const authored = headBox.hasAttribute('aria-labelledby') || (current !== null && current !== mine);
      if (!authored) {
        if (current !== name) headBox.setAttribute('aria-label', name);
        this.#autoName.set(headBox, name);
      }
    }
    const total = this.value.length;
    const n = this.allSelected && this.totalRows !== null ? this.totalRows : total;
    const multiple = this.selectable !== 'single';
    const counted = formatCount(n, localeOf(this));
    for (const p of this.getElementsByTagName('void-table-selection')) {
      if (!this.#owns(p)) continue;
      this.#setHidden(p, n === 0);
      for (const c of p.querySelectorAll('[data-count]')) {
        if (c.textContent !== counted) c.textContent = counted;
      }
    }
    for (const p of this.getElementsByTagName('void-table-select-all')) {
      if (!this.#owns(p)) continue;
      this.#setHidden(p, !(multiple && this.totalRows !== null && this.totalRows > rows.length && all && !this.allSelected));
    }
  }

  /**
   * The selection changed because the user did something: paint, announce once, fire `void-change` once. When the
   * application refuses it, the selection is `before` again, and the result is false.
   */
  #commit(before: Set<string>, anchor: string | null): boolean {
    const wasAll = this.allSelected;
    const selected = this.#selected;
    const said = this.#live?.textContent ?? '';
    if (wasAll) this.allSelected = false;
    this.#valueCache = null;
    this.requestUpdate('value', undefined);
    this.#paint();
    const value = this.value;
    this.#say(value.length ? msg(this, 'table.selected', { count: value.length }) : msg(this, 'table.noneSelected'));
    this.#mutations?.takeRecords();
    if (this.dispatchEvent(new CustomEvent('void-change', { bubbles: true, composed: true, cancelable: true, detail: { value, all: false } }))) return true;
    // The listener may have written another selection: that one stays.
    if (this.#selected === selected) {
      this.#selected = before;
      this.#anchor = anchor;
      if (wasAll) this.allSelected = true;
    }
    this.#valueCache = null;
    this.requestUpdate('value', undefined);
    this.#takeBack(said);
    return false;
  }

  /** Draws the selection again after a refused change, and takes back what was announced. */
  #takeBack(said: string): void {
    this.#paint();
    if (this.#live) this.#live.textContent = said;
    this.#mutations?.takeRecords();
  }

  #setShown(on: boolean): boolean {
    const before = new Set(this.#selected);
    const anchor = this.#anchor;
    for (const r of this.#shownRows()) {
      if (on) this.#selected.add(r.value);
      else this.#selected.delete(r.value);
    }
    this.#anchor = null;
    return this.#commit(before, anchor);
  }

  /** A row checkbox or the select-all checkbox changed (`e`). Returns whether it was one of the table's. */
  #boxChanged(box: HTMLElement, e: Event): boolean {
    const tr = box.closest('tr');
    if (!tr || !this.#rows || tr.closest('table') !== this.#table || !this.#owns(tr)) return false;
    if (tr === this.#head) {
      if (this.#headBox() !== box) return false;
      if (this.selectable === 'single') {
        this.#selDirty = true;
        this.#paint();
        return true;
      }
      // Refused on the checkbox itself, which puts itself back; or refused as the table's change, and it follows.
      if (!e.defaultPrevented && !this.#setShown(boxChecked(box))) e.preventDefault();
      return true;
    }
    const row = this.#byEl.get(tr);
    if (!row || row.box !== box) return false;
    const on = boxChecked(box);
    const shift = this.#shift;
    this.#shift = false;
    if (e.defaultPrevented) return true;
    const before = new Set(this.#selected);
    const anchor = this.#anchor;
    if (this.selectable === 'single') {
      this.#selected = new Set(on ? [row.value] : []);
      if (this.#adopting) this.#adopting = false;
    } else {
      let targets = [row];
      if (shift && this.#anchor !== null && this.#anchor !== row.value) {
        const visible = this.#display.filter((r) => !r.el.hidden);
        const a = visible.findIndex((r) => r.value === this.#anchor);
        const b = visible.indexOf(row);
        if (a >= 0 && b >= 0) targets = visible.slice(Math.min(a, b), Math.max(a, b) + 1).filter((r) => r === row || !this.#disabledRow(r));
      }
      for (const r of targets) {
        if (on) this.#selected.add(r.value);
        else this.#selected.delete(r.value);
      }
    }
    this.#anchor = row.value;
    if (!this.#commit(before, anchor)) e.preventDefault();
    return true;
  }

  #selectAcrossPages(): void {
    if (this.allSelected || this.totalRows === null) return;
    const said = this.#live?.textContent ?? '';
    this.allSelected = true;
    this.#paint();
    this.#say(msg(this, 'table.allSelected', { count: this.totalRows }));
    this.#mutations?.takeRecords();
    if (this.dispatchEvent(new CustomEvent('void-change', { bubbles: true, composed: true, cancelable: true, detail: { value: this.value, all: true } }))) return;
    this.allSelected = false;
    this.#takeBack(said);
  }

  // ── Events ────────────────────────────────────────────────────────────────

  /** Shift is read on the press; the checkbox reports the change after it. */
  #onClickCapture = (e: MouseEvent): void => {
    this.#shift = e.shiftKey;
  };

  #onClick = (e: MouseEvent): void => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    const th = t.closest('th[data-sort]');
    if (th && t.closest('button') && this.#owns(th) && th.closest('table') === this.#table) {
      if (!this.#touch?.scrolled(e)) this.#activateSort(th);
      return;
    }
    const part = t.closest('void-table-select-all');
    if (part && t.closest('button, [role="button"], a') && this.#owns(part)) this.#selectAcrossPages();
  };

  #activateSort(th: Element): void {
    const row = th.parentElement;
    const key = th.getAttribute('data-key') ?? String(row ? cellsOf(row).indexOf(th) : 0);
    const current = this.sort === key ? (this.sortDirection === 'descending' ? 'descending' : 'ascending') : 'none';
    const next = current === 'none' ? 'ascending' : current === 'ascending' ? 'descending' : 'none';
    const event = new CustomEvent('void-sort', { bubbles: true, composed: true, cancelable: true, detail: { column: key, direction: next } });
    if (!this.dispatchEvent(event)) return;
    this.sort = next === 'none' ? null : key;
    this.sortDirection = next === 'none' ? null : next;
    const name = (th.getAttribute('data-label') ?? th.textContent ?? '').replace(/\s+/g, ' ').trim();
    this.#say(next === 'none' ? msg(this, 'table.sortCleared', { column: name }) : msg(this, next === 'ascending' ? 'table.sortedAscending' : 'table.sortedDescending', { column: name }));
  }

  #onChange = (e: Event): void => {
    if (this.selectable === null) return;
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || t.type !== 'checkbox' || t.closest('void-checkbox')) return;
    this.#boxChanged(t, e);
  };

  #onVoidChange = (e: Event): void => {
    const t = e.target;
    if (this.selectable === null || t === this || !(t instanceof HTMLElement) || t.tagName !== 'VOID-CHECKBOX') return;
    // A wired checkbox's change is the table's change, reported once below.
    if (this.#boxChanged(t, e)) e.stopImmediatePropagation();
  };

  #filterInput(): HTMLInputElement | null {
    const part = Array.from(this.getElementsByTagName('void-table-filter')).find((p) => this.#owns(p));
    return part?.querySelector('input') ?? null;
  }

  /** Typing in the filter part's field filters after a short pause. */
  #onInput = (e: Event): void => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement)) return;
    const part = t.closest('void-table-filter');
    if (!part || !this.#owns(part)) return;
    if (this.#debounce !== null) clearTimeout(this.#debounce);
    this.#debounce = setTimeout(() => {
      this.#debounce = null;
      const text = t.value.trim() === '' ? null : t.value;
      this.#typing = true;
      this.filter = text;
      void this.updateComplete.then(() => {
        this.#typing = false;
        this.#syncData();
        this.#mutations?.takeRecords();
        const { shown, total } = this.#lastFilterShown;
        this.dispatchEvent(new CustomEvent('void-filter', { bubbles: true, composed: true, detail: { filter: this.filter ?? '', shown, total } }));
      });
    }, FILTER_DEBOUNCE);
  };

  /**
   * The `selectAll` key action, which has no default key (an application binds one with `keys`): selects the rows
   * shown, only from the body, only when `selectable` allows many rows, never from a text field.
   */
  #onKeydown = (e: KeyboardEvent): void => {
    if (this.selectable === null || this.selectable === 'single') return;
    if (actionFor(this, e) !== 'selectAll') return;
    const t = e.target;
    if (!(t instanceof Element) || !t.closest('tbody') || t.closest('input:not([type="checkbox"]), textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
    e.preventDefault();
    this.#setShown(true);
  };

  // ── Live region ───────────────────────────────────────────────────────────

  /** A visually hidden polite live region that exists before it has anything to say (the theme hides it). */
  #ensureLive(): HTMLElement {
    let live = this.#live;
    if (!live || live.parentNode !== this) {
      live = this.ownerDocument.createElement('span');
      live.setAttribute('data-void-announcer', 'table');
      live.setAttribute('role', 'status');
      live.setAttribute('aria-live', 'polite');
      live.setAttribute('aria-atomic', 'true');
      this.append(live);
      this.#live = live;
    }
    return live;
  }

  #say(text: string): void {
    const live = this.#ensureLive();
    // The same sentence twice is still news: a no-break space makes it a change.
    live.textContent = live.textContent === text ? `${text} ` : text;
  }

  // ── Scroll region ─────────────────────────────────────────────────────────

  get #overflowing(): boolean {
    return this.scrollable && this.scrollWidth > this.clientWidth + 1;
  }

  #syncRegion(): void {
    const overflowing = this.#overflowing;
    this.setHostAttribute('data-overflowing', overflowing ? '' : null);
    if (!overflowing) {
      this.#clearRegionSemantics();
      this.setHostAttribute('data-overflow-start', null);
      this.setHostAttribute('data-overflow-end', null);
      return;
    }
    const authored = this.getAttribute('aria-label');
    const authorLabel = authored !== null && authored !== this.#writtenLabel;
    const name =
      this.label ||
      (authorLabel || this.hasAttribute('aria-labelledby')
        ? ''
        : (this.#table?.querySelector(':scope > caption')?.textContent ?? '').replace(/\s+/g, ' ').trim()) ||
      (authorLabel || this.hasAttribute('aria-labelledby') ? '' : msg(this, 'table.scrollRegion'));
    if (!this.hasAttribute('tabindex')) {
      this.setHostAttribute('tabindex', '0');
      this.#wroteTabindex = true;
    }
    if (!this.hasAttribute('role')) {
      this.setHostAttribute('role', 'region');
      this.#wroteRole = true;
    }
    if (name && !authorLabel) {
      this.setHostAttribute('aria-label', name);
      this.#writtenLabel = name;
    }
    this.#syncEdges();
  }

  /**
   * Two facts the theme draws from. `data-fits`: all of a scrollable table fits, so nothing has to be clipped.
   * `data-overlay-scrollbar`: the scrollbar lies over the last row, which leaves room for it.
   *
   * A table that no longer fits gets its scrollbar when `data-fits` goes, and room for the bar resizes it too. So once
   * the resize observer is at work both are written in the next frame: an observer around the table has been served by
   * then. Until that frame the theme keeps what hangs out of the table from widening the page. The first pass writes
   * them at once, before the first paint. A table that is not drawn does not count as one
   * that fits: it clips from the start when it is shown.
   */
  #syncBar(): void {
    cancelAnimationFrame(this.#barFrame);
    const overflowing = this.#overflowing;
    const unclipped = this.hasAttribute('data-fits');
    // Nothing overflows: clipping or not, the layout is the same.
    if (!overflowing) this.setHostAttribute('data-fits', this.scrollable && this.clientWidth > 0 ? '' : null);
    const covered = overflowing && !unclipped && scrollbarCovers(this);
    if (!(overflowing && unclipped) && covered === this.hasAttribute('data-overlay-scrollbar')) return;
    const write = (): void => {
      const over = this.#overflowing;
      if (over) this.setHostAttribute('data-fits', null);
      // Only a table that clips has a bar to measure.
      this.setHostAttribute('data-overlay-scrollbar', over && scrollbarCovers(this) ? '' : null);
    };
    if (this.#resized) this.#barFrame = requestAnimationFrame(write);
    else write();
  }

  #clearRegionSemantics(): void {
    if (this.#wroteTabindex) this.setHostAttribute('tabindex', null);
    this.#wroteTabindex = false;
    if (this.#wroteRole) this.setHostAttribute('role', null);
    this.#wroteRole = false;
    if (this.#writtenLabel !== null) {
      if (this.getAttribute('aria-label') === this.#writtenLabel) this.setHostAttribute('aria-label', null);
      this.#writtenLabel = null;
    }
  }

  /** Records whether there is more to scroll to on either side (read by the edge fades). */
  #syncEdges(): void {
    if (!this.#overflowing) return;
    const max = this.scrollWidth - this.clientWidth;
    const pos = Math.abs(this.scrollLeft);
    this.setHostAttribute('data-overflow-start', pos > 1 ? '' : null);
    this.setHostAttribute('data-overflow-end', pos < max - 1 ? '' : null);
  }
}

if (!customElements.get('void-table')) {
  customElements.define('void-table', VoidTable);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-table': VoidTable;
  }
}
