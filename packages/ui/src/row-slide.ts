import { attachSwipeDismiss, type SwipeDismissEdge } from './swipe-dismiss.js';

/** The part of a row that wraps one action: a button that a slide presses. */
export const ROW_ACTION = 'void-list-item-action';

type Side = 'start' | 'end';

/** The part of the row's width a slide must cover, and the most px, for a wide row. */
const THRESHOLD = 0.35;
const DISTANCE = 140;
/** A touch that lands this close (px) to the side of the screen is the system's own back gesture. */
const SCREEN_EDGE = 24;
/** How long after a slide (ms) a browser may still send a click for its touch. */
const CLICK = 300;

/** The control of an action: the author's button, also inside a form or a `<void-button>`. */
const controlOf = (action: Element): HTMLElement | null =>
  action.querySelector<HTMLElement>('button, a[href]') ?? action.querySelector<HTMLElement>('void-button');

const isDisabled = (control: HTMLElement): boolean =>
  control.matches(':disabled, [disabled], [aria-disabled="true"]') || !!control.closest('void-button[disabled], void-button[aria-disabled="true"]');

/**
 * One touch on a row of a list that has actions: the row slides with the finger, and let go far enough it clicks the
 * author's button of the side it uncovered. The list makes one when a finger lands (`start`) and ends it with the next
 * touch or when the row leaves, so a row nobody touched has no listener.
 *
 * All state is on the row and the list, never on the author's parts, which a framework may replace during the slide:
 * the row has `data-void-swiping` (the side of the action it uncovers), `data-void-armed` while letting go does it,
 * `data-void-settling` while it goes back, `--_void-slide-x` (px, signed) and `--_void-slide-size` (px); the list has
 * `data-void-swiping`, and `data-void-by-touch` from a touch until a mouse is used. The theme draws it.
 */
export class RowSlide {
  /** The slide for a finger that has just landed on `row`; `null` when the row has no action, rows are being selected or the touch is not for it. */
  static start(list: HTMLElement, row: HTMLElement, touch: Touch): RowSlide | null {
    if (!row.querySelector(ROW_ACTION)) return null;
    RowSlide._touched(list);
    // While rows are being selected a row stays where it is: a press on it selects, wherever it lands.
    if (list.hasAttribute('selecting')) return null;
    const width = row.ownerDocument.documentElement.clientWidth;
    if (touch.clientX < SCREEN_EDGE || touch.clientX > width - SCREEN_EDGE) return null;
    return new RowSlide(list, row);
  }

  /** A tap leaves `:hover` on the row, which must not show the buttons; the mouse of the same laptop shows them again. */
  private static _touched(list: HTMLElement): void {
    if (list.hasAttribute('data-void-by-touch')) return;
    list.setAttribute('data-void-by-touch', '');
    const onPointer = (e: PointerEvent): void => {
      if (e.pointerType !== 'mouse') return;
      list.removeAttribute('data-void-by-touch');
      for (const type of ['pointerover', 'pointermove'] as const) list.removeEventListener(type, onPointer);
    };
    for (const type of ['pointerover', 'pointermove'] as const) list.addEventListener(type, onPointer);
  }

  private readonly _detach: () => void;
  private _frame = 0;
  private _clickTimer: ReturnType<typeof setTimeout> | undefined;
  private _ended = false;

  private constructor(private readonly _list: HTMLElement, readonly row: HTMLElement) {
    this._detach = attachSwipeDismiss(row, {
      side: 'horizontal',
      translate: false,
      threshold: THRESHOLD,
      maxDistance: DISTANCE,
      enabled: () => !row.hasAttribute('disabled'),
      accepts: edge => !!this._control(this._side(edge)),
      onProgress: (progress, offset) => (progress === null ? this._release() : this._move(progress, offset)),
      onDismiss: edge => this._control(this._side(edge))?.click(),
    });
  }

  /** Undoes the slide at once. */
  end(): void {
    if (this._ended) return;
    this._ended = true;
    this._detach();
    this._letClicks();
    cancelAnimationFrame(this._frame);
    this._clear();
  }

  /** The side whose action a row uncovers when it goes toward `edge`. */
  private _side(edge: SwipeDismissEdge): Side {
    const rtl = getComputedStyle(this.row).direction === 'rtl';
    return (edge === 'right') !== rtl ? 'start' : 'end';
  }

  /** The working control of the row's action on `side`. Looked up each time: a framework may have drawn the row again. */
  private _control(side: Side): HTMLElement | null {
    for (const action of Array.from(this.row.querySelectorAll(ROW_ACTION))) {
      if (action.closest('void-list-item') !== this.row || (action.getAttribute('side') === 'start') !== (side === 'start')) continue;
      const control = controlOf(action);
      return control && !isDisabled(control) ? control : null;
    }
    return null;
  }

  private _move(progress: number, offset: number): void {
    const { row, _list: list } = this;
    // At 0 the finger is back where it started; the side is still the one it went for.
    if (offset) row.setAttribute('data-void-swiping', this._side(offset > 0 ? 'right' : 'left'));
    row.toggleAttribute('data-void-armed', progress >= THRESHOLD || Math.abs(offset) >= DISTANCE);
    this._place(offset);
    list.setAttribute('data-void-swiping', '');
  }

  private _place(offset: number): void {
    this.row.style.setProperty('--_void-slide-x', `${offset}px`);
    this.row.style.setProperty('--_void-slide-size', `${Math.abs(offset)}px`);
  }

  /** The finger is up, or the touch was cancelled. In the next frame the row, if it is still there, goes back. */
  private _release(): void {
    if (this._ended) return;
    this.row.addEventListener('click', this._swallow, true);
    this._clickTimer = setTimeout(this._letClicks, CLICK);
    this._frame = requestAnimationFrame(() => {
      this.row.setAttribute('data-void-settling', '');
      this._place(0);
      // What the theme animates; nothing with reduced motion, or without a theme.
      const moving = (this.row.getAnimations?.() ?? []).filter(a => (a as CSSTransition).transitionProperty === 'translate');
      if (!moving.length) this._clear();
      else void Promise.allSettled(moving.map(a => a.finished)).then(() => { if (!this._ended) this._clear(); });
    });
  }

  private _clear(): void {
    const { row, _list: list } = this;
    for (const name of ['data-void-swiping', 'data-void-armed', 'data-void-settling']) row.removeAttribute(name);
    row.style.removeProperty('--_void-slide-x');
    row.style.removeProperty('--_void-slide-size');
    if (!row.getAttribute('style')) row.removeAttribute('style');
    list.removeAttribute('data-void-swiping');
  }

  /** The browser's own click for the touch that slid the row: nothing in the row opens. */
  private _swallow = (e: Event): void => {
    if (!e.isTrusted) return;
    e.preventDefault();
    e.stopPropagation();
  };

  private _letClicks = (): void => {
    clearTimeout(this._clickTimer);
    this.row.removeEventListener('click', this._swallow, true);
  };
}
