import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { actionFor } from '../keyboard.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { navMenuKeys, navMenuVerticalKeys } from '../keymaps/nav-menu.js';
import { OverlayController, type OverlayAlign, type OverlayCloseReason, type OverlaySide } from '../overlay.js';
import { PartsController, triggerControl } from '../parts.js';

/**
 * Horizontal navigation bar with dropdown sub-menus for site headers, application nav bars, and mega-menu layouts.
 *
 * A row of `<void-nav-menu-item>`s: links, and buttons that show and hide a panel of links (disclosure navigation,
 * not an application menu, so a link in it is announced as a link). Tab reaches every entry, arrow keys move between
 * them too, and Escape closes an open panel and returns focus to its trigger.
 *
 * The menu is a `navigation` landmark. Inside a `<nav>`, an element with `role="navigation"` or a `<void-nav-bar>`
 * that is the landmark it is a `group`, so landmarks never nest; a role you write on it is kept. Name it with
 * `aria-label` when the page has more than one navigation landmark.
 */
export class VoidNavMenu extends VoidElement {
  /** Key bindings for this element's actions, as JSON (`{"close":[]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys (horizontal; a vertical menu starts with ArrowDown and ArrowUp). */
  static readonly keyMap = navMenuKeys;

  /**
   * `horizontal` (default) lays the items out in a row with Left and Right arrow keys; `vertical` stacks
   * them.
   */
  @property({ type: String, reflect: true }) orientation: 'horizontal' | 'vertical' = 'horizontal';
  /** CSS width of the menu, such as `100%` or `40rem`. By default it is as wide as its items. */
  @property({ type: String, reflect: true }) width: string = '';

  connectedCallback(): void {
    super.connectedCallback();
    this._syncRole();
    this.addEventListener('keydown', this._handleKeydown);
    // void-open does not bubble: the menu hears its items' in the capture phase.
    this.addEventListener('void-open', this._handleItemOpen as EventListener, true);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('keydown', this._handleKeydown);
    this.removeEventListener('void-open', this._handleItemOpen as EventListener, true);
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    if (changed.has('width')) {
      if (this.width) {
        this.setHostStyle('--void-nav-menu-width', this.width); // style-ok
      } else {
        this.setHostStyle('--void-nav-menu-width', null);
      }
    }
  }

  /** `navigation`, or `group` where a landmark already encloses the menu; a role the author wrote is kept. */
  private _syncRole(): void {
    const current = this.getAttribute('role');
    if (current !== null && current !== this._writtenRole) return;
    this._writtenRole = this.parentElement?.closest('nav, [role="navigation"]') ? 'group' : 'navigation';
    this.setHostAttribute('role', this._writtenRole);
  }

  private _writtenRole: string | null = null;

  private _handleItemOpen = (e: CustomEvent<{ reason: string }>): void => {
    const target = e.target as VoidNavMenuItem;
    if (!(target instanceof VoidNavMenuItem)) return;
    // Opening another item by hovering it moved the pointer away from this one; a press on it was outside.
    const reason = e.detail?.reason === 'hover' ? 'hover' : 'outside';
    for (const item of this._getItems()) {
      // An item of a menu nested in a panel opens inside that panel, which stays.
      if (!item.contains(target)) item._close(reason);
    }
  };

  private _handleKeydown = (e: KeyboardEvent): void => {
    const items = this._getItems();
    if (!items.length) return;

    const action = actionFor(this, e, this.orientation === 'horizontal' ? navMenuKeys : navMenuVerticalKeys);

    // `close` is handled by the overlay stack, so that Escape closes only what is topmost.
    if (action !== 'next' && action !== 'previous') return;
    const triggers = items.map(item => item._control()).filter((c): c is HTMLElement => !!c);
    const idx = triggers.indexOf(document.activeElement as HTMLElement);
    // Only from a trigger: arrow keys inside an open panel are the panel's own.
    if (idx < 0) return;
    e.preventDefault();
    if (action === 'next') {
      (triggers[idx + 1] ?? triggers[0])?.focus();
    } else {
      (triggers[idx - 1] ?? triggers[triggers.length - 1])?.focus();
    }
  };

  /**
   * The items of this menu (not of a menu nested inside one of its panels). An item that is open in the markup opens
   * while it is upgraded, before the items after it are: those are left out until they are upgraded too.
   */
  private _getItems(): VoidNavMenuItem[] {
    return Array.from(this.querySelectorAll('void-nav-menu-item')).filter(
      (item): item is VoidNavMenuItem => item instanceof VoidNavMenuItem && item.closest('void-nav-menu') === this,
    );
  }
}

if (!customElements.get('void-nav-menu')) {
  customElements.define('void-nav-menu', VoidNavMenu);
}

/**
 * One entry of a `<void-nav-menu>`: a `<void-nav-menu-trigger>` around one control (a `<button>` for an entry that
 * opens a panel, an `<a href>` for one that navigates) and, for a panel, a `<void-nav-menu-content>` after it.
 *
 * Hovering the item opens its panel after a short delay; a click, Enter or Space on a button trigger opens it
 * too (the browser turns Enter and Space on a button into one `click`, so each key activates exactly once). A
 * link trigger always navigates. The panel closes when the pointer leaves (unless focus is in it), on Escape, on a
 * press outside or when focus leaves the item. Opening it does not move focus: Tab goes from the trigger into it.
 *
 * The panel is shown in the top layer and placed with CSS anchor positioning: under its entry, or beside it in a
 * vertical menu, on the opposite side or edge where there is no room. The trigger's control gets `aria-expanded` and
 * `aria-controls`.
 *
 * @fires {CustomEvent<{ reason: 'hover' | 'trigger' | 'api' }>} void-open - The panel opened. Does not bubble.
 * @fires {CustomEvent<{ reason: 'hover' | 'trigger' | 'escape' | 'outside' | 'blur' | 'parent' | 'api' }>} void-close -
 * The panel is closing. Cancelable when the user caused it (every reason but `parent` and `api`). Does not bubble.
 */
export class VoidNavMenuItem extends VoidElement {
  /**
   * Whether the item's panel is showing. A click or Enter on the trigger toggles it, firing `void-open` or
   * `void-close`; set it to drive the panel from script.
   */
  @property({ type: Boolean, reflect: true }) open = false;
  /** Dim the item and stop it opening or navigating. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /**
   * Mark the item as the current section: it is drawn with an underline, and a link trigger gets
   * `aria-current="page"`. Set it on the item that matches the page.
   */
  @property({ type: Boolean, reflect: true }) current = false;

  private _openTimerId: ReturnType<typeof setTimeout> | undefined;
  private _closeTimerId: ReturnType<typeof setTimeout> | undefined;
  /** The panel was opened by hovering, so a click keeps it open instead of closing it. */
  private _openedByHover = false;

  protected readonly _parts = new PartsController(this, {
    tags: ['void-nav-menu-trigger', 'void-nav-menu-content'],
    onChange: () => {
      this._wire();
      this.requestUpdate();
    },
  });

  protected readonly _overlay = new OverlayController(this, {
    kind: 'dialog',
    surface: () => this._content(),
    isOpen: () => this.open,
    setOpen: open => {
      this.open = open;
    },
    trigger: () => this._control(),
    anchor: () => this,
    hostStyle: (p, v) => this.setHostStyle(p, v),
    placement: () => this._placement(),
    // A disclosure: the panel follows its trigger in the tab order, and focus stays where it is.
    initialFocus: () => false,
    keyHost: () => this._menu(),
    attr: (el, name, value) => this._parts.set(el, name, value),
    style: (el, p, v) => this._parts.style(el, p, v),
  });

  /** The control inside the trigger part. @internal */
  _control(): HTMLElement | null {
    return triggerControl(this._parts.one('void-nav-menu-trigger'));
  }

  private _content(): HTMLElement | null {
    return this._parts.one('void-nav-menu-content');
  }

  private _menu(): VoidNavMenu | null {
    return this.closest<VoidNavMenu>('void-nav-menu');
  }

  /** Under the entry; in a vertical menu beside it, or under it where neither side has room for the panel. */
  private _placement(): { side: OverlaySide; align: OverlayAlign } {
    if (this._menu()?.orientation !== 'vertical') return { side: 'bottom', align: 'start' };
    const entry = this.getBoundingClientRect();
    const room = Math.max(entry.left, this.ownerDocument.documentElement.clientWidth - entry.right);
    return { side: (this._content()?.offsetWidth ?? 0) <= room ? 'right' : 'bottom', align: 'start' };
  }

  private get _hasContent(): boolean {
    return !!this._content();
  }

  /** A link navigates; it never toggles the panel. */
  private _isLink(control: Element | null): boolean {
    return !!control?.matches('a[href]');
  }

  /** Writes the disclosure ARIA on the control and links it to the panel. Idempotent. */
  private _wire(): void {
    const control = this._control();
    const content = this._content();
    if (control) {
      if (content) {
        this._parts.set(control, 'aria-expanded', String(this.open));
        this._parts.set(control, 'aria-controls', this._parts.id(content, 'void-nav-menu-content'));
      }
      if (this.current && this._isLink(control)) this._parts.set(control, 'aria-current', 'page');
      if (this.disabled) {
        this._parts.set(control, 'aria-disabled', 'true');
        if (control.matches('button, void-button, input')) this._parts.set(control, 'disabled', true);
        else this._parts.set(control, 'tabindex', '-1');
      }
    }
    if (content) {
      this._parts.set(content, 'popover', 'manual');
      this._parts.id(content, 'void-nav-menu-content');
    }
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('mouseenter', this._onMouseEnter);
    this.addEventListener('mouseleave', this._onMouseLeave);
    this.addEventListener('click', this._onClick);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this._openTimerId);
    clearTimeout(this._closeTimerId);
    this.removeEventListener('mouseenter', this._onMouseEnter);
    this.removeEventListener('mouseleave', this._onMouseLeave);
    this.removeEventListener('click', this._onClick);
  }

  /** Before the overlay shows or hides the panel, so that its state and the control's ARIA change together. */
  protected override willUpdate(changed: Map<string, unknown>): void {
    super.willUpdate(changed);
    if (changed.has('open') || changed.has('disabled') || changed.has('current')) this._parts.sync();
  }

  /** A click (or the click Enter and Space make on a button) on the trigger toggles the panel. */
  private _onClick = (e: Event): void => {
    const trigger = this._parts.one('void-nav-menu-trigger');
    if (!trigger || !trigger.contains(e.target as Node)) return;
    const control = this._control();
    if (this.disabled || !this._hasContent || this._isLink(control)) return;
    clearTimeout(this._openTimerId);
    if (!this.open) {
      this._openedByHover = false;
      this._overlay.requestOpen('trigger');
    } else if (this._openedByHover) {
      // The hover already opened it: the click pins it open.
      this._openedByHover = false;
    } else {
      this._overlay.requestClose('trigger');
    }
  };

  private _onMouseEnter = (): void => {
    if (this.disabled || !this._hasContent) return;
    clearTimeout(this._closeTimerId);
    clearTimeout(this._openTimerId);
    this._openTimerId = setTimeout(() => {
      if (this.open) return;
      this._openedByHover = true;
      this._overlay.requestOpen('hover');
    }, 150);
  };

  private _onMouseLeave = (): void => {
    if (!this._hasContent) return;
    clearTimeout(this._openTimerId);
    clearTimeout(this._closeTimerId);
    this._closeTimerId = setTimeout(() => {
      // The pointer left, the keyboard did not: closing would drop the focus inside.
      if (this._overlay.inSurface(this.ownerDocument.activeElement)) return;
      this._overlay.requestClose('hover');
    }, 300);
  };

  /** @internal Closes the panel for `reason` (the menu calls it when another item opens). */
  _close(reason: OverlayCloseReason): void {
    this._overlay.requestClose(reason);
  }
}

if (!customElements.get('void-nav-menu-item')) {
  customElements.define('void-nav-menu-item', VoidNavMenuItem);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-nav-menu': VoidNavMenu;
    'void-nav-menu-item': VoidNavMenuItem;
  }
}
