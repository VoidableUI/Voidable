import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { OverlayController } from '../overlay.js';
import { PartsController, triggerControl } from '../parts.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { spokenText } from '../native-label.js';
import { overlayKeys } from '../keymaps/overlay.js';

/** Milliseconds the pointer may be on neither part before the tooltip closes: the way from the trigger to the content. */
const GRACE = 200;

/** What can change whether the content repeats the control's name. */
const NAMING = ['aria-label', 'aria-labelledby', 'aria-hidden', 'alt', 'title'];

/** Text to compare: names that differ only in case or spacing sound the same. */
const said = (text: string): string => text.replace(/\s+/g, '').toLowerCase();

/**
 * Hover hint for icon buttons and truncated text that need a label without cluttering the visible interface.
 *
 * Two parts: `<void-tooltip-trigger>` around the described element (one element: a `<void-button>`, a link), and
 * `<void-tooltip-content>` with the hint text. The parts are the final DOM. Follows the WAI-ARIA tooltip pattern:
 * the trigger's element is described by the content with `aria-describedby` (its own descriptions are kept), also
 * when either part arrives after the tooltip upgraded. Content that only repeats the element's accessible name (the
 * label of an icon button) does not describe it, so it is not read twice. The content appears after `delay` on
 * pointer hover and at once on keyboard focus, stays while the pointer is on the trigger or on the content itself,
 * never takes focus, and Escape hides it. It is shown in the top layer and placed with CSS anchor positioning,
 * flipping at viewport edges.
 *
 * @fires {CustomEvent<{ reason: 'hover' | 'focus' | 'api' }>} void-open - The tooltip appeared.
 * @fires {CustomEvent<{ reason: 'hover' | 'blur' | 'escape' | 'parent' | 'api' }>} void-close - The tooltip is hiding.
 */
export class VoidTooltip extends VoidElement {
  /** Key bindings for this element's actions, as JSON (`{"close":["Escape"]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = overlayKeys;

  /** Side of the trigger the tooltip appears on; it flips to the opposite side when there is no room. */
  @property({ type: String, reflect: true }) side: 'top' | 'bottom' | 'left' | 'right' = 'top';
  /** Alignment with the trigger along that side. */
  @property({ type: String, reflect: true }) align: 'start' | 'center' | 'end' = 'center';
  /** Milliseconds the pointer rests on the trigger before the content appears (keyboard focus shows it at once). Defaults to 200. */
  @property({ type: Number }) delay = 200;
  /** Whether the tooltip is shown. It opens and closes itself from hover, focus and Escape; set it to drive it from script. */
  @property({ type: Boolean, reflect: true }) open = false;

  private _openTimerId: ReturnType<typeof setTimeout> | undefined;
  private _closeTimerId: ReturnType<typeof setTimeout> | undefined;
  /** Text and names inside the tooltip, which the parts controller does not watch. */
  private _naming: MutationObserver | undefined;

  protected readonly _parts = new PartsController(this, {
    tags: ['void-tooltip-trigger', 'void-tooltip-content'],
    onChange: () => {
      this._wire();
      this.requestUpdate();
    },
  });

  protected readonly _overlay: OverlayController = new OverlayController(this, {
    kind: 'tooltip',
    surface: () => this._parts.one('void-tooltip-content'),
    isOpen: () => this.open,
    setOpen: open => {
      this.open = open;
    },
    trigger: () => this._control(),
    anchor: (): Element => this._control() ?? this,
    placement: () => ({ side: this.side, align: this.align }),
    attr: (el, name, value) => this._parts.set(el, name, value),
    style: (el, p, v) => this._parts.style(el, p, v),
  });

  private _control(): HTMLElement | null {
    return triggerControl(this._parts.one('void-tooltip-trigger'));
  }

  /** The content is the trigger's description, unless it says no more than the trigger's name. */
  private _wire(): void {
    const content = this._parts.one('void-tooltip-content');
    const control = this._control();
    if (!content) return;
    this._parts.set(content, 'popover', 'manual');
    this._parts.set(content, 'role', 'tooltip');
    const id = this._parts.id(content, 'void-tooltip-content');
    // Not claimed in this pass, a token written by an earlier one is taken off again.
    if (control && !this._repeatsName(control, content)) this._parts.token(control, 'aria-describedby', id);
  }

  /** Whether the content is the accessible name of `control` over again. */
  private _repeatsName(control: HTMLElement, content: HTMLElement): boolean {
    const hint = said(spokenText(content, control));
    if (!hint) return false;
    const root = control.getRootNode() as Document | ShadowRoot;
    const labels = (control.getAttribute('aria-labelledby') ?? '')
      .split(/\s+/)
      .map(id => (id && root.getElementById?.(id)) || null)
      .map(el => (el ? spokenText(el, content) : ''))
      .join('');
    return hint === said(labels || spokenText(control, content) || control.title);
  }

  connectedCallback(): void {
    super.connectedCallback();
    this._naming ??= new MutationObserver(() => this._parts.requestSync());
    this._naming.observe(this, { subtree: true, childList: true, characterData: true, attributeFilter: NAMING });
    this.addEventListener('mouseover', this._onOver);
    this.addEventListener('mouseout', this._onOut);
    this.addEventListener('focusin', this._onFocusIn);
    this.addEventListener('focusout', this._onFocusOut);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._naming?.disconnect();
    clearTimeout(this._openTimerId);
    clearTimeout(this._closeTimerId);
    this.removeEventListener('mouseover', this._onOver);
    this.removeEventListener('mouseout', this._onOut);
    this.removeEventListener('focusin', this._onFocusIn);
    this.removeEventListener('focusout', this._onFocusOut);
  }

  /** Which part `node` is in: the trigger, the content, or neither. */
  private _zone(node: EventTarget | null): 'trigger' | 'content' | null {
    if (!(node instanceof Node)) return null;
    if (this._parts.one('void-tooltip-trigger')?.contains(node)) return 'trigger';
    if (this._parts.one('void-tooltip-content')?.contains(node)) return 'content';
    return null;
  }

  /** The pointer moved onto the trigger or the content. */
  private _onOver = (e: MouseEvent): void => {
    const to = this._zone(e.target);
    if (!to || to === this._zone(e.relatedTarget)) return;
    clearTimeout(this._closeTimerId);
    // The content keeps an open tooltip open; it never opens one.
    if (to === 'content' || this.open) return;
    clearTimeout(this._openTimerId);
    this._openTimerId = setTimeout(() => this._overlay.requestOpen('hover'), this.delay);
  };

  /** The pointer left the trigger or the content: it has the grace period to reach the other one. */
  private _onOut = (e: MouseEvent): void => {
    if (!this._zone(e.target) || this._zone(e.relatedTarget)) return;
    clearTimeout(this._openTimerId);
    clearTimeout(this._closeTimerId);
    this._closeTimerId = setTimeout(() => {
      // Keyboard focus on the trigger keeps it open without the pointer.
      if (this.contains(this.ownerDocument.activeElement) && this._focusVisible()) return;
      this._overlay.requestClose('hover');
    }, GRACE);
  };

  private _onFocusIn = (): void => {
    clearTimeout(this._openTimerId);
    // Keyboard focus only: a click that focuses the trigger is not a request for the hint.
    if (!this._focusVisible()) return;
    clearTimeout(this._closeTimerId);
    this._overlay.requestOpen('focus');
  };

  private _onFocusOut = (): void => {
    clearTimeout(this._openTimerId);
    // A press on the content (to select its text) takes the focus off the trigger; the pointer still holds it open.
    if (this._parts.one('void-tooltip-content')?.matches(':hover')) return;
    clearTimeout(this._closeTimerId);
    this._overlay.requestClose('blur');
  };

  private _focusVisible(): boolean {
    const active = this.ownerDocument.activeElement;
    if (!active) return false;
    try {
      return active.matches(':focus-visible');
    } catch {
      return true;
    }
  }
}

if (!customElements.get('void-tooltip')) {
  customElements.define('void-tooltip', VoidTooltip);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-tooltip': VoidTooltip;
  }
}
