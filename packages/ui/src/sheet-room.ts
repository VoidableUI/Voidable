/**
 * What a sheet at the bottom of the screen does about its height while it is open. Two watchers for the surface of
 * `<void-drawer side="bottom">`; the theme draws from what they write.
 */

/** A field whose focus brings up the keyboard can leave the two viewports this far apart (px) through rounding. */
const ROUNDING = 1;

/**
 * Keeps a sheet above the on-screen keyboard.
 *
 * Safari on iOS, and Chrome on Android unless the page asks for `interactive-widget=resizes-content`, lay the keyboard
 * over the page: only the visual viewport gets shorter, while `dvh` and the box that fixed elements are placed in stay
 * as they were, so a sheet at the bottom is behind the keyboard. Both may also move the visual viewport down to show
 * the focused field. What is covered is written on the surface, where no framework that morphs the host removes it:
 *
 * - `--_void-drawer-keyboard`: the height (px) the sheet cannot have, and
 * - `--_void-drawer-keyboard-inset`: how far (px) its end is above the end of the page's own viewport.
 *
 * Where the page itself is resized nothing is covered and nothing is written. Nor does a page that was zoomed in count
 * as covered: the height is compared as it is without the zoom.
 */
export class KeyboardRoom {
  private _view: VisualViewport | null = null;
  private _covered = 0;
  private _inset = 0;

  /** `onChange` runs after each change of the two properties. */
  constructor(private readonly _surface: HTMLElement, private readonly _onChange: () => void) {}

  /** Starts with the surface shown. Cheap to call again. */
  start(): void {
    const view = this._surface.ownerDocument.defaultView?.visualViewport ?? null;
    if (!view || this._view) return;
    this._view = view;
    view.addEventListener('resize', this._measure);
    view.addEventListener('scroll', this._measure);
    this._measure();
  }

  /** Stops, and leaves the sheet where it is, for its way out. */
  stop(): void {
    this._view?.removeEventListener('resize', this._measure);
    this._view?.removeEventListener('scroll', this._measure);
    this._view = null;
  }

  /** Stops and gives all the room back. */
  reset(): void {
    this.stop();
    this._write(0, 0);
  }

  private _measure = (): void => {
    const view = this._view;
    const surface = this._surface;
    if (!view || !surface.offsetHeight) return;
    // Where the surface would end without an inset. Offsets leave out `translate`, so a sheet sliding in, or under a
    // finger, gives the same answer.
    const end = surface.offsetTop + surface.offsetHeight + this._inset;
    const covered = end - view.height * view.scale;
    if (covered <= ROUNDING) {
      this._write(0, 0);
      return;
    }
    // Zoomed in, the offset is where the user looks, not what the browser did to show the field.
    const offset = view.scale > 1.01 ? 0 : view.offsetTop;
    this._write(covered, Math.max(0, covered - offset));
  };

  private _write(covered: number, inset: number): void {
    if (covered === this._covered && inset === this._inset) return;
    this._covered = covered;
    this._inset = inset;
    const set = (name: string, value: number): void => {
      if (value) this._surface.style.setProperty(name, `${value}px`);
      else this._surface.style.removeProperty(name);
    };
    set('--_void-drawer-keyboard', covered);
    set('--_void-drawer-keyboard-inset', inset);
    this._onChange();
  }
}

/**
 * Moves the top edge of a sheet that is as tall as its content, when the content changes while it is open, instead of
 * letting it jump. Duration and easing are those the theme gives the surface's transition: none without a theme or
 * with reduced motion, and then nothing is animated.
 *
 * A sheet that grew has its new height at once and slides up by the difference, so nothing in it is cut off or
 * measured on the way. The slide is added to any other movement (the way in, a finger). One that shrank keeps its end
 * on the screen's edge, so its height is animated.
 */
export class HeightGlide {
  private _observer: ResizeObserver | null = null;
  private _height = 0;
  private _shrink: Animation | null = null;

  constructor(private readonly _surface: HTMLElement) {}

  /** Starts with the surface shown. Cheap to call again. */
  start(): void {
    if (this._observer || typeof ResizeObserver === 'undefined') return;
    this._height = 0;
    this._observer = new ResizeObserver(this._onResize);
    this._observer.observe(this._surface);
  }

  stop(): void {
    this._observer?.disconnect();
    this._observer = null;
    this._shrink?.cancel();
    this._shrink = null;
  }

  /** The height changed for another reason than the content: it stays as it is now. */
  settle(): void {
    if (!this._observer) return;
    this._shrink?.cancel();
    this._height = this._surface.offsetHeight;
  }

  private _onResize = (): void => {
    const surface = this._surface;
    const from = this._height;
    const to = surface.offsetHeight;
    this._height = to;
    if (!from || !to || Math.abs(to - from) < 1 || typeof surface.animate !== 'function') return;
    const { transitionDuration, transitionTimingFunction } = getComputedStyle(surface);
    const duration = Math.max(0, ...transitionDuration.split(',').map(d => parseFloat(d) * (d.trim().endsWith('ms') ? 1 : 1000) || 0));
    if (!duration) return;
    const easing = /^[a-z-]+(\([^)]*\))?/.exec(transitionTimingFunction)?.[0] ?? 'ease';
    if (to > from) {
      surface.animate({ translate: [`0px ${to - from}px`, '0px 0px'] }, { duration, easing, composite: 'add' });
      return;
    }
    // The observer would report every step, and the first one in this very pass.
    const observer = this._observer!;
    observer.unobserve(surface);
    const shrink = (this._shrink = surface.animate({ height: [`${from}px`, `${to}px`] }, { duration, easing }));
    const done = (): void => {
      if (this._shrink === shrink) this._shrink = null;
      // Content that changed meanwhile is reported now, and glides on from here.
      if (this._observer === observer) observer.observe(surface);
    };
    shrink.onfinish = done;
    shrink.oncancel = done;
  };
}
