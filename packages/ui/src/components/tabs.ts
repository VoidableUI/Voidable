import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { actionFor, edgeEnabled, stepEnabled } from '../keyboard.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { tabsKeys } from '../keymaps/tabs.js';
import { PartsController } from '../parts.js';
import { TouchScroll } from '../touch-scroll.js';

const LIST = 'void-tabs-list';
const TRIGGER = 'void-tabs-trigger';
const CONTENT = 'void-tabs-content';

/** Whether the theme can fade the ends of the row from its scroll position alone, with no script. */
const hasScrollTimeline = (): boolean =>
  typeof CSS !== 'undefined' && !!CSS.supports?.('animation-timeline: scroll()');

/**
 * Tabbed section navigation for settings pages, detail views, and parallel content categories.
 *
 * Three parts, all written by the author and never moved: `<void-tabs-list>` holding one `<void-tabs-trigger>`
 * per tab (its `value` names the tab, its text is the label, `disabled` disables it), and one
 * `<void-tabs-content>` per panel, matched to its trigger by `value`. Follows the WAI-ARIA tabs pattern: the list is the
 * `tablist`, triggers are `tab`s and contents `tabpanel`s, wired with `aria-selected`, `aria-controls` and
 * `aria-labelledby` (ids are generated only where the author gave none), and a roving tabindex (the selected tab,
 * or the first enabled tab while none is selected, is the single tab stop; the visible panel is a tab stop too).
 * Keyboard: ArrowRight and ArrowLeft move focus to the next and previous tab (wrapping, skipping disabled tabs),
 * Home and End to the first and last, Enter or Space select the focused tab; with `activation="auto"` moving focus
 * selects the tab. The selected trigger and the visible content carry `active` (for the theme and for server
 * markup that must look right before the script loads). A row with more tabs than fit scrolls sideways, and the
 * selected tab is scrolled into view when the tabs first show and whenever the selection changes; only the row
 * scrolls, never the page.
 *
 * @fires {CustomEvent<{ value: string }>} void-change - The user selected a tab. `preventDefault()` puts the selection back to what it was; the focus stays where the user moved it.
 */
export class VoidTabs extends VoidElement {
  /** Key bindings for this element's actions, as JSON (`{"next":["ArrowRight","l"]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = tabsKeys;

  /**
   * The `value` of the selected tab. As an attribute it is the initial tab; selecting a tab updates it (it
   * reflects) and fires `void-change`.
   */
  @property({ type: String, reflect: true }) value = '';
  /**
   * How the row of tabs is drawn. The same parts, roles and keys in every variant.
   * - `folder` (default): one line runs along the panel and up around the selected tab, which has a level bar along its
   *   top and opens into the panel below; the other tabs are lower, filled shapes standing on that line.
   * - `strip`: the tabs sit in a recessed tray, with hairlines between them; the selected tab is cut out of the tray,
   *   capped along its top edge.
   * - `enclosed`: the tray and the open tab of `strip`, joined to a framed panel (the content gets a border and padding).
   * - `underline`: a light fill and a bar under the selected tab, on one baseline.
   * - `segmented`: drawn like `<void-segmented-control>`, still a tablist with tab panels. Use it to switch panels; use
   *   the segmented control to pick a value.
   * Server-rendered markup without the attribute is drawn as `folder` before the script loads.
   */
  @property({ type: String, reflect: true }) variant: 'folder' | 'strip' | 'enclosed' | 'underline' | 'segmented' = 'folder';
  /** Size step of the tabs: `sm`, `md` (default) or `lg`. */
  @property({ type: String, reflect: true }) size: 'sm' | 'md' | 'lg' = 'md';
  /**
   * `manual` (default): arrow keys move focus and Enter or Space select the focused tab.
   * `auto`: focusing a tab with the arrow keys selects it.
   */
  @property({ type: String, reflect: true }) activation: 'manual' | 'auto' = 'manual';

  protected readonly _parts = new PartsController(this, {
    tags: [LIST, TRIGGER, CONTENT],
    onChange: () => this._wire(),
  });

  /** The value last seen on a trigger, to tell a removed selection from a value whose tab has not arrived yet. */
  private _matchedValue: string | null = null;

  /** Reports the row once it has been laid out with a size; it watches only while a reveal is pending. */
  private _rowObserver: ResizeObserver | null = null;
  /** The row a selected tab has been revealed in: in another one the first reveal jumps. */
  private _revealedRow: HTMLElement | null = null;
  /** The selection already revealed (or pending), so a re-render never pulls back a row the user scrolled. */
  private _revealedValue: string | null = null;
  /** Where the smooth scroll under way is heading; null once the row has stopped, there or where the user took it. */
  private _scrollGoal: number | null = null;
  private _onScrollEnd = (): void => {
    this._scrollGoal = null;
  };
  /** Without scroll-driven animations: the row whose edges are reported, and what watches it and its tabs for size. */
  private _edgeRow: HTMLElement | null = null;
  private _edgeObserver: ResizeObserver | null = null;

  /** Tells a tap from a touch that was scrolling; there while connected. */
  private _touch: TouchScroll | null = null;

  connectedCallback(): void {
    super.connectedCallback();
    this._touch ??= TouchScroll.watch(this);
    this.addEventListener('click', this._onClick);
    this.addEventListener('keydown', this._onKeydown);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('click', this._onClick);
    this._touch?.release();
    this._touch = null;
    this.removeEventListener('keydown', this._onKeydown);
    // A row taken out of the document loses its scroll position, so reconnecting starts over.
    this._rowObserver?.disconnect();
    this._revealedRow = this._revealedValue = this._scrollGoal = null;
    this._watchEdges(null, []);
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    if (changed.has('value')) this._wire();
  }

  private _triggers(): HTMLElement[] {
    return this._parts.within(this._parts.one(LIST), TRIGGER);
  }

  private _disabled(trigger: Element): boolean {
    return trigger.hasAttribute('disabled');
  }

  private _valueOf(el: Element): string {
    return el.getAttribute('value') ?? '';
  }

  /**
   * When the tab the value points at has been removed (by the server, a
   * framework), select the tab the `value` attribute names, else the first
   * enabled tab, so a tab stays selected and a panel visible. A value that
   * never had a tab (tabs still arriving) is left alone. Programmatic, so no
   * void-change is dispatched.
   */
  private _reconcileRemovedSelection(triggers: HTMLElement[]): void {
    if (triggers.some(t => this._valueOf(t) === this.value)) {
      this._matchedValue = this.value;
      return;
    }
    if (this._matchedValue === null || this._matchedValue !== this.value || !triggers.length) return;
    const next = triggers.find(t => !this._disabled(t));
    this._matchedValue = null;
    if (next) {
      this.value = this._valueOf(next);
      this._matchedValue = this.value;
    }
  }

  /** Writes roles, ids, selection, the roving tab stop and the panel links onto the parts. */
  private _wire(): void {
    const list = this._parts.one(LIST);
    const triggers = this._triggers();
    const contents = this._parts.all(CONTENT);
    this._reconcileRemovedSelection(triggers);
    if (list) this._parts.set(list, 'role', 'tablist');
    const disabled = triggers.map(t => this._disabled(t));
    let stop = triggers.findIndex((t, i) => this._valueOf(t) === this.value && !disabled[i]);
    if (stop < 0) stop = edgeEnabled(disabled, 1);
    const byValue = new Map<string, HTMLElement>();
    for (const c of contents) if (!byValue.has(this._valueOf(c))) byValue.set(this._valueOf(c), c);
    const triggerIds = new Map<string, string>();
    triggers.forEach((t, i) => {
      const value = this._valueOf(t);
      const selected = value === this.value;
      const id = this._parts.id(t, 'void-tabs-trigger');
      if (!triggerIds.has(value)) triggerIds.set(value, id);
      const panel = byValue.get(value);
      this._parts.set(t, 'role', 'tab');
      this._parts.set(t, 'aria-selected', selected ? 'true' : 'false');
      this._parts.set(t, 'active', selected);
      this._parts.set(t, 'tabindex', i === stop ? '0' : '-1');
      this._parts.set(t, 'aria-disabled', disabled[i] ? 'true' : null);
      this._parts.set(t, 'aria-controls', panel ? this._parts.id(panel, 'void-tabs-content') : null);
    });
    for (const c of contents) {
      const value = this._valueOf(c);
      const active = value === this.value;
      this._parts.id(c, 'void-tabs-content');
      this._parts.set(c, 'role', 'tabpanel');
      this._parts.set(c, 'active', active);
      // The visible panel is a tab stop (APG: so keyboard users can reach content that has no focusable element).
      this._parts.set(c, 'tabindex', active ? '0' : null);
      this._parts.set(c, 'aria-labelledby', triggerIds.get(value) ?? null);
    }
    if (!list || !triggerIds.has(this.value)) this._revealedValue = null;
    else if (list !== this._revealedRow || this.value !== this._revealedValue) this._requestReveal(list);
    this._watchEdges(list, triggers);
  }

  /**
   * Where the browser has no scroll-driven animations, keeps `data-overflow-start` and `data-overflow-end` on the
   * row (as `<void-table>` does), from which the theme draws the fade. Elsewhere it does nothing at all.
   */
  private _watchEdges(list: HTMLElement | null, triggers: HTMLElement[]): void {
    this._edgeObserver?.disconnect();
    if (list !== this._edgeRow) {
      this._edgeRow?.removeEventListener('scroll', this._syncEdges);
      this._edgeRow = null;
    }
    if (!list || typeof ResizeObserver === 'undefined' || hasScrollTimeline()) return;
    if (!this._edgeRow) list.addEventListener('scroll', this._syncEdges, { passive: true });
    this._edgeRow = list;
    // It reports every element once when it starts to watch it, after layout: that is the first measurement.
    this._edgeObserver ??= new ResizeObserver(() => this._syncEdges());
    for (const el of [list, ...triggers]) this._edgeObserver.observe(el);
  }

  private _syncEdges = (): void => {
    const list = this._edgeRow;
    if (!list) return;
    const max = list.scrollWidth - list.clientWidth;
    const position = Math.abs(list.scrollLeft);
    this._parts.set(list, 'data-overflow-start', max > 1 && position > 1);
    this._parts.set(list, 'data-overflow-end', position < max - 1);
  };

  /**
   * Reveals the selected tab after the next layout. A ResizeObserver reports there, before the paint, so measuring
   * forces no layout; a row with no size (a closed panel, a hidden ancestor) is reported when it gets one.
   */
  private _requestReveal(list: HTMLElement): void {
    this._revealedValue = this.value;
    if (typeof ResizeObserver === 'undefined') return;
    this._rowObserver ??= new ResizeObserver(() => this._reveal());
    this._rowObserver.disconnect();
    this._rowObserver.observe(list);
  }

  /**
   * Scrolls the row, and nothing else (`scrollIntoView` would scroll the page too), when the selected tab is not
   * fully in view. The tab goes to the start of the row, inside the row's `scroll-padding` (the theme's, as wide as
   * its fade): that is the tab's own snap position, so scroll snapping leaves it there.
   */
  private _reveal(): void {
    const list = this._parts.one(LIST);
    if (!list?.clientWidth) return;
    this._rowObserver!.disconnect();
    const first = list !== this._revealedRow;
    this._revealedRow = list;
    const max = list.scrollWidth - list.clientWidth;
    const tab = max > 1 && this._triggers().find(t => this._valueOf(t) === this.value);
    if (!tab) return;

    const style = getComputedStyle(list);
    const rtl = style.direction === 'rtl';
    const pad = parseFloat(style.scrollPaddingInlineStart) || 0;
    const row = list.getBoundingClientRect();
    const box = tab.getBoundingClientRect();
    // An ancestor may be scaled (a dialog opening): rects are scaled with it, scroll offsets are not.
    const scale = row.width / list.offsetWidth || 1;
    const position = Math.abs(list.scrollLeft);
    const border = rtl ? list.offsetWidth - list.clientWidth - list.clientLeft : list.clientLeft;
    const start = (rtl ? row.right - box.right : box.left - row.left) / scale - border + position;
    const end = start + box.width / scale;
    // At either end of the row nothing lies beyond the edge, so nothing fades there.
    const inView = (at: number): boolean =>
      start >= at + (at > 1 ? pad : 0) - 1 && end <= at + list.clientWidth - (at < max - 1 ? pad : 0) + 1;
    // A smooth scroll still under way could carry a tab that is in view now out of it.
    if (inView(position) && inView(this._scrollGoal ?? position)) return;

    const target = Math.min(max, Math.max(0, start - pad));
    // Nobody sees a row that is off the screen move, and Firefox holds a smooth scroll there until the row is shown.
    // Without `scrollend` nothing says when a smooth scroll is over, so the row jumps.
    const still =
      first ||
      !('onscrollend' in list) ||
      row.bottom < 0 ||
      row.top > innerHeight ||
      parseFloat(style.getPropertyValue('--void-anim-scale')) === 0 ||
      matchMedia('(prefers-reduced-motion: reduce)').matches;
    // A scroll to where the row already is never ends, because it never starts.
    this._scrollGoal = still || Math.abs(target - position) < 1 ? null : target;
    if (this._scrollGoal !== null) list.addEventListener('scrollend', this._onScrollEnd, { once: true });
    list.scrollTo({ left: rtl ? -target : target, behavior: still ? 'instant' : 'smooth' });
  }

  private _select(trigger: HTMLElement): void {
    if (this._disabled(trigger)) return;
    const value = this._valueOf(trigger);
    const before = this.value;
    const revealed = this._revealedValue;
    this.value = value;
    // The user pressed this tab: reveal it even when it was selected already.
    this._revealedValue = null;
    this._wire();
    if (this.dispatchEvent(new CustomEvent('void-change', { bubbles: true, composed: true, cancelable: true, detail: { value } }))) return;
    // The listener may have written another value: that one stays.
    if (this.value === value) {
      this.value = before;
      // The row stays where the user scrolled it.
      this._rowObserver?.disconnect();
      this._revealedValue = revealed;
    }
    this._wire();
  }

  private _triggerOf(target: EventTarget | null): HTMLElement | null {
    const trigger = target instanceof Element ? target.closest<HTMLElement>(TRIGGER) : null;
    return trigger && this._parts.owns(trigger) ? trigger : null;
  }

  private _onClick = (e: MouseEvent): void => {
    const trigger = this._triggerOf(e.target);
    if (trigger && !this._touch?.scrolled(e)) this._select(trigger);
  };

  private _onKeydown = (e: KeyboardEvent): void => {
    const action = actionFor(this, e);
    if (!action) return;
    const trigger = this._triggerOf(e.target);
    if (!trigger) return;
    if (action === 'activate') {
      e.preventDefault();
      this._select(trigger);
      return;
    }
    const triggers = this._triggers();
    const index = triggers.indexOf(trigger);
    const disabled = triggers.map(t => this._disabled(t));
    let next = -1;
    if (action === 'next') next = stepEnabled(disabled, index, 1);
    else if (action === 'previous') next = stepEnabled(disabled, index, -1);
    else if (action === 'first') next = edgeEnabled(disabled, 1);
    else if (action === 'last') next = edgeEnabled(disabled, -1);
    else return;
    e.preventDefault();
    if (next < 0) return;
    triggers[next]!.focus();
    if (this.activation === 'auto') this._select(triggers[next]!);
  };
}

if (!customElements.get('void-tabs')) {
  customElements.define('void-tabs', VoidTabs);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-tabs': VoidTabs;
  }
}
