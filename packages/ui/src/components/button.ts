import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { KeyboardActivation } from '../keyboard-activation.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { activateKeys } from '../keymaps/activation.js';
import { isInDisabledFieldset, watchDisabledAncestors } from '../form-control.js';
import { TouchScroll } from '../touch-scroll.js';
import { isLeftOut, wordHolders } from '../shown-word.js';

/** What the button follows in its content and on itself. */
const FOLLOWED = ['href', 'aria-disabled', 'aria-describedby', 'tabindex', 'disabled'];
/** What can show or hide a word without a change of the content: followed only where a word could be hidden. */
const LOOKS = ['hidden', 'class', 'style'];
/** Where the theme lays out the element around a button by what the button shows. */
const BARS = 'void-dialog-actions, void-drawer-actions, void-page-head > void-actions';

/**
 * Tells ghost buttons whose words may be hidden that a size changed: a label that a media query shows or hides. It
 * also answers once for each new target, after layout and before paint, so the styles are read when they are ready.
 */
let sizes: ResizeObserver | null = null;
const watchSizes = (): ResizeObserver | null => {
  if (typeof ResizeObserver === 'undefined') return null;
  return (sizes ??= new ResizeObserver((entries) => {
    const buttons = new Set(entries.map((e) => e.target.closest<VoidButton>('void-button')));
    // All reads, then all writes: one style pass however many buttons there are.
    const read = [...buttons].map((b) => [b, b?.showsWord()] as const);
    for (const [b, shown] of read) if (shown !== undefined) b!.writeSymbolOnly(!shown);
  }));
};

/**
 * Action trigger for forms, dialogs, and toolbars; supports semantic color variants.
 *
 * Holding a link or a native button (`<void-button><a href="/docs">Docs</a></void-button>`) makes it a link
 * button: the inner element is then the one control, so the host is presentational (no role, no tab stop, no key
 * handling) and the theme draws the button's focus ring when the inner element has focus. `disabled` on a link
 * button sets `aria-disabled="true"` and `tabindex="-1"` on the link and stops it navigating (a link cannot be
 * disabled); on an inner `<button>` it disables that button.
 *
 * `aria-disabled="true"` on the host (written by the author, not by `disabled`) makes a button that is disabled but
 * keeps focus: it stays in the tab order, announces itself as disabled, and does nothing on click, Enter, Space,
 * form submission or link navigation. Its `aria-describedby` is announced when it has focus (a link button passes
 * it on to the inner control), so the page can say why the action is unavailable. Removing it restores everything.
 *
 * The `icon-only` host attribute is state the button writes, not an option: it is there while the only content is one
 * icon (`<svg>` or `<i>`) and no text. The theme draws such a button square when it has an `aria-label`.
 *
 * `symbol-only` is state too, on a `ghost` button only: it is there while the content is not one icon but shows no word
 * either (an icon with a count, a wrapped icon, `×`, `B`). A word is two letters in a row, or one letter of a script
 * without case; hidden text and the `aria-label` do not count. The theme draws a ghost button with either attribute
 * without a border, and any other as the outline button.
 */
export class VoidButton extends VoidElement {
  /** Key bindings for this element's actions, as JSON (`{"activate":["Enter"]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = activateKeys;

  /*
   * Not form-associated. Its form is the one it sits in; `type="submit"` calls
   * form.requestSubmit() (which runs validation and fires `submit`),
   * `type="reset"` calls form.reset(), `type="button"` does nothing to the
   * form, and like a native button it contributes no value. A
   * `<fieldset disabled>` ancestor is observed. A form-associated host would
   * be what holds focus after a click, and LiveView never patches the
   * children of a focused form control, so the label of a clicked button
   * (`Count {@count}`, `Saving…`) would not update while it has focus.
   */

  /**
   * Visual weight. `outline` (default) is a bordered button, for row actions,
   * Cancel and every other secondary action; `filled` is the primary action.
   * `inverse` is solid in the text colour, for the button that closes or
   * dismisses something, never the main action; `color` has no effect on it.
   * `ghost` is for a button that shows an icon or a symbol: it draws no border
   * or fill until hovered. With a word on it, it looks like `outline`.
   */
  @property({ type: String, reflect: true }) variant: 'outline' | 'filled' | 'inverse' | 'ghost' = 'outline';
  /**
   * Colour: `default`, `error`, `warning`, `caution`, `success`, `info`, `notice`, `highlight` or `accent`. Use `error`
   * for a destructive action such as Delete. `accent` is the main colour of the theme: an outline button in it has its
   * word, its edge and a faint fill in that colour, as an `error` one has in red. A `filled` button has it already.
   */
  @property({ type: String, reflect: true }) color: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight' | 'accent' = 'default';
  /**
   * Stop the button reacting: clicks and Enter or Space do nothing and it leaves the tab order. A button
   * inside a `<fieldset disabled>` is disabled too.
   */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /**
   * What it does to the surrounding form: `button` (default) nothing, `submit` submits the form (running
   * validation), `reset` resets it. Set `submit` on the primary action of a form.
   */
  @property({ type: String, reflect: true }) type: 'button' | 'submit' | 'reset' = 'button';
  /** Size step: `sm`, `md` (default) or `lg`. Controls of the same step share one height. */
  @property({ type: String, reflect: true }) size: 'sm' | 'md' | 'lg' = 'md';

  /** Watches every ancestor's `disabled` attribute (a `<fieldset disabled>`). */
  private _unwatch: (() => void) | null = null;

  /**
   * The control of a link button: a direct child `<a href>` or `<button>` (`<void-button><a href>…</a></void-button>`).
   * While there is one it is the only interactive element and the host is presentational.
   */
  private get _control(): HTMLAnchorElement | HTMLButtonElement | null {
    return this.querySelector(':scope > a[href], :scope > button');
  }

  /** What the button wrote on the control while disabled, to take back off when it is enabled or replaced. */
  private _inert: { el: HTMLAnchorElement | HTMLButtonElement; aria: boolean; tabindex: boolean; disabled: boolean; describedby: boolean } | null = null;
  /** True while the host's `aria-disabled="true"` is the button's own (written for `disabled`), not the author's. */
  private _wroteAria = false;
  private _observer: MutationObserver | null = null;
  private _syncQueued = false;
  /** The elements whose size is followed while a word in this ghost button may be hidden. */
  private _sized: Element[] = [];
  /** True when this ghost button already held a word, shown or not, the last time it looked. */
  private _heldWord = false;

  /**
   * Keyboard activation is a real `click`, as on a native button: Enter on keydown, Space on keyup. A link button
   * has no keyboard handling of its own: the inner link or button takes the keys (Enter follows the link, Space
   * does nothing on a link), as it does when the key's target is not the host.
   */
  protected readonly _activation = new KeyboardActivation(this, {
    disabled: () => this.formDisabled,
    when: () => !this._control,
  });

  /** The form the button sits in. */
  private get _form(): HTMLFormElement | null {
    return this.closest('form');
  }

  /** Tells a tap from a touch that was scrolling; there while connected. */
  private _touch: TouchScroll | null = null;

  connectedCallback(): void {
    super.connectedCallback();
    this._touch ??= TouchScroll.watch(this);
    this.addEventListener('click', this._handleClick);
    this.addEventListener('click', this._blockDisabledControl, true);
    this._syncDisabledState(this.formDisabled);
    this._syncIconOnly();
    this._unwatch = watchDisabledAncestors(this, () => this._syncDisabledState(this.formDisabled));
    // A link or button arriving, leaving or changing after first render (a framework render, a morph).
    // The host's own `aria-disabled` and `aria-describedby` are the author's to change, and are followed.
    this._observer ??= new MutationObserver((records) => {
      // Its own text too: a framework fills or empties the text node beside an icon in place.
      if (records.some((r) => r.type === 'childList' || (r.type === 'characterData' && r.target.parentNode === this))) this._syncIconOnly();
      if (this.variant === 'ghost' && records.some((r) => r.type !== 'attributes' || LOOKS.includes(r.attributeName!))) this._syncSymbolOnly();
      if (records.some((r) => r.type === 'childList' || (r.type === 'attributes' && r.target !== this && !LOOKS.includes(r.attributeName!)) || r.attributeName === 'aria-disabled' || r.attributeName === 'aria-describedby')) this._requestSync();
    });
    this._observe(FOLLOWED);
    this._syncSymbolOnly();
    this._syncWordlessInBar();
  }

  /** Follows the content and these attributes; replaces what was followed before. */
  private _observe(attributeFilter: string[]): void {
    this._observer?.observe(this, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter });
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('click', this._handleClick);
    this._touch?.release();
    this._touch = null;
    this.removeEventListener('click', this._blockDisabledControl, true);
    this._unwatch?.();
    this._unwatch = null;
    this._observer?.disconnect();
    this._followSizes([]);
  }

  updated(changed: Map<string, unknown>): void {
    if (changed.has('disabled')) {
      this._syncDisabledState(this.formDisabled);
    }
    if (changed.has('variant') && this.isConnected) this._syncSymbolOnly();
    if ((changed.has('variant') || changed.has('color')) && this.variant === 'inverse' && this.color && this.color !== 'default') {
      this.reportDev('attribute-conflict', 'color', `color="${this.color}" has no effect with variant="inverse": it is always the text colour. Remove color, or use variant="filled".`);
    }
  }

  /** True when disabled directly or via an ancestor `<fieldset disabled>`. */
  get formDisabled(): boolean {
    return this.disabled || isInDisabledFieldset(this);
  }

  private _requestSync(): void {
    if (this._syncQueued) return;
    this._syncQueued = true;
    queueMicrotask(() => {
      this._syncQueued = false;
      if (this.isConnected) this._syncDisabledState(this.formDisabled);
    });
  }

  /** `icon-only` while the content is one icon and no text: CSS cannot see a text node beside the icon. */
  private _syncIconOnly(): void {
    const icon = this.childElementCount === 1 && ['svg', 'i'].includes(this.firstElementChild!.localName);
    this.setHostAttribute('icon-only', icon && ![...this.childNodes].some((n) => n instanceof Text && n.data.trim()));
    this._syncWordlessInBar();
  }

  /**
   * `symbol-only` while a ghost button shows no word and is not `icon-only`. A word that sits in the button, or in its
   * link, is shown; one deeper down may be hidden, which is read when the styles are ready (see `watchSizes`).
   */
  private _syncSymbolOnly(): void {
    if (this.variant !== 'ghost') {
      this._heldWord = false;
      this._followSizes([]);
      this.writeSymbolOnly(false);
      return;
    }
    const holders = this.hasAttribute('icon-only') ? [] : wordHolders(this);
    const control = this._control;
    const sure = holders.length === 0 || holders.some((el) => el === this || el === control);
    const sized = new Set<Element>();
    if (!sure) {
      for (const holder of holders) for (let el: Element | null = holder; el && el !== this; el = el.parentElement) sized.add(el);
      // Last, and always: an element that is not drawn has no size to report.
      sized.add(this);
    }
    this._followSizes([...sized]);
    if (sure) this.writeSymbolOnly(holders.length === 0);
    // Until the styles are read: as it was, or for its first word by the `hidden` attribute alone.
    else if (!this._heldWord) this.writeSymbolOnly(holders.every((el) => el.closest('[hidden], void-button')?.localName !== 'void-button'));
    this._heldWord = holders.length > 0;
  }

  /** @internal Whether the button shows a word, read from its styles; `undefined` when that is not in question. */
  showsWord(): boolean | undefined {
    if (!this.isConnected || !this._sized.length) return undefined;
    return wordHolders(this).some((el) => !isLeftOut(el, this));
  }

  /** @internal Writes the host state `symbol-only`; an icon by itself has `icon-only` instead. */
  writeSymbolOnly(on: boolean): void {
    this.setHostAttribute('symbol-only', on && !this.hasAttribute('icon-only'));
    this._syncWordlessInBar();
  }

  /**
   * `data-void-wordless` while a button in one of the `BARS` is `icon-only` or `symbol-only`, for the theme's `:has()`.
   * Every button of a page writes those two, and WebKit checks the whole document again on each write of an attribute
   * that a `:has()` names, so the theme asks for this one, which a button in a list or a table never gets.
   */
  private _syncWordlessInBar(): void {
    const wordless = this.hasAttribute('icon-only') || this.hasAttribute('symbol-only');
    this.setHostAttribute('data-void-wordless', wordless && this.closest(BARS) !== null);
  }

  /** Follows the size of these elements, and what else can hide them, instead of those before. */
  private _followSizes(next: Element[]): void {
    const before = this._sized;
    if (!before.length && !next.length) return;
    for (const el of before) sizes?.unobserve(el);
    for (const el of next) watchSizes()?.observe(el);
    this._sized = next;
    if (this.isConnected && !before.length !== !next.length) this._observe(next.length ? [...FOLLOWED, ...LOOKS] : FOLLOWED);
  }

  /** Writes the host's button semantics, or, for a link button, none and the disabled state of its control. */
  private _syncDisabledState(disabled: boolean): void {
    const control = this._control;
    const soft = !disabled && this._authorDisabled;
    if (control) {
      // The inner element is the one control: the host is presentational.
      this.setHostAttribute('role', null);
      this.setHostAttribute('tabindex', null);
      this._dropOwnAria();
      if ((!disabled && !soft) || (this._inert && this._inert.el !== control)) this._release();
      if (disabled || soft) this._disableControl(control, disabled);
      return;
    }
    this._release();
    this.setHostAttribute('role', 'button');
    // Absent when enabled, as on every other control. An `aria-disabled` the author wrote stays: the button is
    // then disabled but focusable, so it can say why (`aria-describedby`).
    if (disabled) {
      if (this._wroteAria || this.getAttribute('aria-disabled') !== 'true') {
        this.setHostAttribute('aria-disabled', 'true');
        this._wroteAria = true;
      }
    } else {
      this._dropOwnAria();
    }
    // Truly disabled leaves the tab order; `aria-disabled` alone stays in it.
    this.setHostAttribute('tabindex', disabled ? '-1' : '0');
  }

  /** The author set `aria-disabled="true"` on the host: not disabled, but it does nothing and says it is disabled. */
  private get _authorDisabled(): boolean {
    return !this._wroteAria && this.getAttribute('aria-disabled') === 'true';
  }

  /** True when the button does nothing: `disabled` (also from a fieldset) or an author's `aria-disabled="true"`. */
  private get _blocked(): boolean {
    return this.formDisabled || this._authorDisabled;
  }

  /** Takes back the host `aria-disabled` the button wrote itself (never one the author wrote). */
  private _dropOwnAria(): void {
    if (!this._wroteAria) return;
    this._wroteAria = false;
    this.setHostAttribute('aria-disabled', null);
  }

  /**
   * A link cannot be disabled: it is announced as disabled (`aria-disabled`), leaves the tab order, and
   * `_handleClick` stops it navigating. A native button is disabled for real. With only `aria-disabled` on the
   * host (`hard` false) the control stays in the tab order and is only announced as disabled, and the host's
   * `aria-describedby` is passed on to it, so a reason can be read when it has focus. Only what is not already
   * there is written, and remembered so enabling takes back exactly that.
   */
  private _disableControl(control: HTMLAnchorElement | HTMLButtonElement, hard: boolean): void {
    const mine = this._inert?.el === control ? this._inert : { el: control, aria: false, tabindex: false, disabled: false, describedby: false };
    if (!control.hasAttribute('aria-disabled')) {
      control.setAttribute('aria-disabled', 'true');
      mine.aria = true;
    }
    if (hard) {
      if (control instanceof HTMLButtonElement) {
        if (!control.disabled) {
          control.disabled = true;
          mine.disabled = true;
        }
      } else if (!control.hasAttribute('tabindex')) {
        control.setAttribute('tabindex', '-1');
        mine.tabindex = true;
      }
    } else {
      if (mine.disabled) control.removeAttribute('disabled');
      if (mine.tabindex) control.removeAttribute('tabindex');
      mine.disabled = false;
      mine.tabindex = false;
    }
    const reason = this.getAttribute('aria-describedby');
    if (reason && (!control.hasAttribute('aria-describedby') || mine.describedby)) {
      if (control.getAttribute('aria-describedby') !== reason) control.setAttribute('aria-describedby', reason);
      mine.describedby = true;
    } else if (!reason && mine.describedby) {
      control.removeAttribute('aria-describedby');
      mine.describedby = false;
    }
    this._inert = mine;
  }

  /** Takes back what a disabled state wrote on a control that is enabled now (or no longer the control). */
  private _release(): void {
    const mine = this._inert;
    if (!mine) return;
    this._inert = null;
    if (mine.el instanceof HTMLButtonElement) {
      if (mine.disabled) mine.el.disabled = false;
    } else if (mine.tabindex) {
      mine.el.removeAttribute('tabindex');
    }
    if (mine.aria) mine.el.removeAttribute('aria-disabled');
    if (mine.describedby) mine.el.removeAttribute('aria-describedby');
  }

  /** A click on a disabled button, or on the link or button inside it, goes nowhere: not to its own listeners, not to the page. */
  private _blockDisabledControl = (e: Event): void => {
    if (!this._blocked) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  private _handleClick = (e: MouseEvent): void => {
    if (this._blocked) {
      // Also stops a disabled link button's link from navigating.
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (this._touch?.scrolled(e)) {
      // Nor does the link or button inside it act.
      e.preventDefault();
      return;
    }
    if (this.type === 'submit') {
      this._form?.requestSubmit();
    } else if (this.type === 'reset') {
      this._form?.reset();
    }
    this.dispatchEvent(new CustomEvent('void-click', { bubbles: true, composed: true }));
  };
}

if (!customElements.get('void-button')) {
  customElements.define('void-button', VoidButton);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-button': VoidButton;
  }
}
