/**
 * Zoom for the picture of a lightbox: pinch, double tap, drag, Ctrl + wheel, and the steps its buttons and keys take.
 *
 * It only says where the picture is. While it is enlarged the viewer has `data-void-enlarged`, and the picture and its
 * stage four private custom properties (the fitted size, `--_void-zoom` and `--_void-zoom-translate`) that the theme
 * draws the picture and the line around it with.
 * `data-void-zoom-animate` is there while a change should be animated; how long that takes is the theme's.
 */

interface Point {
  x: number;
  y: number;
}
/** How much larger than fitted the picture is, and how far its middle is from the middle of the stage, in pixels. */
interface View extends Point {
  scale: number;
}
interface Size {
  width: number;
  height: number;
}

export interface LightboxZoomHost {
  dialog(): HTMLElement | null;
  /** The picture on show; null while something else is shown, or nothing. */
  picture(): HTMLImageElement | null;
  /**
   * The zoom changed for good (not on every step of a pinch): `scale` is 1 when the picture is fitted. `say` is false
   * when only the room around the picture changed.
   */
  zoomed(scale: number, say: boolean): void;
}

const ENLARGED = 'data-void-enlarged';
const ANIMATE = 'data-void-zoom-animate';
const DRAGGING = 'data-void-dragging';
const PAGE_ZOOMED = 'data-void-page-zoomed';
const PROPERTIES = ['--_void-zoom', '--_void-zoom-translate', '--_void-zoom-width', '--_void-zoom-height'];

/** One press of a button or a key. */
const STEP = 1.5;
/** One press of an arrow key moves by this part of the view. */
const PAN_STEP = 0.2;
/** A gesture that ends closer to fitted than this is fitted. */
const NEARLY_FITTED = 1.05;
/** The range goes at least this far, whatever the size of the file. */
const MIN_RANGE = 4;
/** The width, in pixels, at which a screenshot of a narrow page can be read. */
const READABLE = 480;
/** Two taps are a double tap within this time (ms) and distance (px). */
const DOUBLE_TAP = 350;
const TAP_APART = 40;
/** A pointer that stays down longer is no tap. */
const TAP_TIME = 500;
/** How long (ms) a released picture goes on at the speed it had. */
const GLIDE = 160;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const middle = (r: DOMRect): Point => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
const at = (e: { clientX: number; clientY: number }): Point => ({ x: e.clientX, y: e.clientY });

export class LightboxZoom {
  /** The picture is larger than fitted. */
  enlarged = false;

  private readonly _host: LightboxZoomHost;
  private _attached: HTMLElement | null = null;
  private _img: HTMLImageElement | null = null;
  private _view: View = { scale: 1, x: 0, y: 0 };
  private _fitted: Size = { width: 0, height: 0 };
  private _stage: Size & Point = { width: 0, height: 0, x: 0, y: 0 };
  /** The sizes `_fitted` and `_stage` were measured at. */
  private _measured = '';
  private _resizes: ResizeObserver | null = null;

  private readonly _pointers = new Map<number, Point>();
  private _start: Point = { x: 0, y: 0 };
  private _startTime = 0;
  /** This press moved, pinched or stopped a moving picture: it is no tap and no click. */
  private _gesture = false;
  /** One of the pointers that are down was put down on the stage. */
  private _staged = false;
  /** Where two fingers were put down, and once they move the picture as it was then and its point between them. */
  private _pinch: { fingers: Point[]; from?: View; point?: Point } | null = null;
  private _trail: (Point & { time: number })[] = [];
  private _pointerType = '';
  private _lastTap: (Point & { time: number }) | null = null;
  private _tapTimer: ReturnType<typeof setTimeout> | undefined;
  private _wheelTimer: ReturnType<typeof setTimeout> | undefined;
  private _gestureScale = 1;
  /** What the host heard last. */
  private _told = 1;
  private _watchesPage = false;

  constructor(host: LightboxZoomHost) {
    this._host = host;
  }

  /** The picture cannot be enlarged further. */
  get atMost(): boolean {
    return this.enlarged && this._view.scale >= this._most() - 0.001;
  }

  /** The last press was a drag or a pinch: the click that follows it means nothing. */
  get gesture(): boolean {
    return this._gesture;
  }

  /** After a render: listens on a new dialog, and puts the zoom on a picture that was built anew. */
  update(): void {
    const dialog = this._host.dialog();
    if (dialog && dialog !== this._attached) this._listen(dialog);
    if (!this.enlarged) return;
    const img = this._host.picture();
    if (!img) this.reset();
    else if (img !== this._img || !img.style.getPropertyValue(PROPERTIES[0]) || !dialog?.hasAttribute(ENLARGED)) this._remeasure();
  }

  /** Fitted, at once and without a word: another picture is shown, or none. */
  reset(): void {
    this._told = 1;
    this._drop();
  }

  private _drop(): void {
    clearTimeout(this._tapTimer);
    clearTimeout(this._wheelTimer);
    this._pointers.clear();
    this._pinch = null;
    this._lastTap = null;
    this._resizes?.disconnect();
    this.enlarged = false;
    this._view = { scale: 1, x: 0, y: 0 };
    const dialog = this._host.dialog() ?? this._attached;
    for (const name of [ENLARGED, ANIMATE, DRAGGING]) dialog?.removeAttribute(name);
    this._clear(this._img);
    this._img = null;
  }

  /** One step in (1) or out (-1), around the middle of the view. */
  step(by: 1 | -1): void {
    this._zoomTo(this._view.scale * (by > 0 ? STEP : 1 / STEP), null, true);
    this._said();
  }

  /** The whole picture in the window again. */
  fit(): void {
    if (!this.enlarged) return;
    this._fit(true);
    this._said();
  }

  /** Shows what is further right (`x` 1) or down (`y` 1): one press of an arrow key. */
  pan(x: number, y: number): void {
    if (!this.enlarged) return;
    this._moveBy(-x * PAN_STEP * this._stage.width, -y * PAN_STEP * this._stage.height, true);
  }

  // ── Where the picture is ──

  private get _stageElement(): HTMLElement | null {
    return this._host.dialog()?.querySelector<HTMLElement>(':scope > .void-lightbox-viewer-body > .void-lightbox-viewer-stage') ?? null;
  }

  private _clear(img: HTMLElement | null): void {
    for (const el of [img, this._stageElement]) for (const name of PROPERTIES) el?.style.removeProperty(name);
  }

  /** The size of the file: what the browser read, or what the author wrote (a `srcset` hides the largest one). */
  private _natural(): Size {
    const img = this._img;
    return {
      width: Math.max(img?.naturalWidth ?? 0, Number(img?.getAttribute('width')) || 0),
      height: Math.max(img?.naturalHeight ?? 0, Number(img?.getAttribute('height')) || 0),
    };
  }

  /** The end of the range: twice the size of the file or twice the width of the window, whichever is more. */
  private _most(): number {
    const { width } = this._fitted;
    return width ? Math.max(MIN_RANGE, (2 * Math.max(this._natural().width, this._stage.width)) / width) : MIN_RANGE;
  }

  /**
   * What a double tap enlarges to: twice the fitted size, or more for a picture that is much taller or wider than the
   * window. Such a one fills the window the other way, as far as its own size goes, or to a width that can be read.
   */
  private _comfortable(): number {
    const { width, height } = this._fitted;
    const natural = this._natural();
    return clamp(Math.max(2, Math.min(this._stage.width, Math.max(natural.width, READABLE)) / width, Math.min(this._stage.height, natural.height) / height), 1, this._most());
  }

  /** Measures the picture fitted (and says where it is then) and the stage of the enlarged one. */
  private _measure(img: HTMLImageElement): Point | null {
    const dialog = this._host.dialog();
    const stage = this._stageElement;
    if (!dialog || !stage) return null;
    this._stop(img);
    dialog.removeAttribute(ENLARGED);
    this._clear(img);
    const fitted = img.getBoundingClientRect();
    if (!fitted.width || !fitted.height) return null;
    dialog.setAttribute(ENLARGED, '');
    const r = stage.getBoundingClientRect();
    this._img = img;
    this._fitted = { width: fitted.width, height: fitted.height };
    this._stage = { width: r.width, height: r.height, ...middle(r) };
    this._measured = this._sizes();
    return middle(fitted);
  }

  /** Enlarges the picture by nothing yet: the same place and size, ready to change. False when it has no size. */
  private _enter(): boolean {
    if (this.enlarged) return true;
    const img = this._host.picture();
    const from = img && this._measure(img);
    if (!from) return false;
    this.enlarged = true;
    this._draw({ scale: 1, x: from.x - this._stage.x, y: from.y - this._stage.y }, false);
    this._watch();
    return true;
  }

  private _draw(view: View, animate: boolean): void {
    const img = this._img;
    const dialog = this._host.dialog();
    if (!img || !dialog) return;
    // Where it is now is where the animation starts.
    if (animate) img.getBoundingClientRect();
    else this._stop(img);
    this._view = view;
    if (animate) dialog.setAttribute(ANIMATE, '');
    const values = [String(view.scale), `${view.x}px ${view.y}px`, `${this._fitted.width}px`, `${this._fitted.height}px`];
    for (const el of [img, this._stageElement]) PROPERTIES.forEach((name, i) => el?.style.setProperty(name, values[i]));
  }

  /** How far the middle of the picture may be from the middle of the stage. */
  private _limits(scale: number): Point {
    return {
      x: Math.max(0, (this._fitted.width * scale - this._stage.width) / 2),
      y: Math.max(0, (this._fitted.height * scale - this._stage.height) / 2),
    };
  }

  private _inBounds(view: View): View {
    const { x, y } = this._limits(view.scale);
    return { scale: view.scale, x: clamp(view.x, -x, x), y: clamp(view.y, -y, y) };
  }

  /** The point of the picture (from its middle, fitted) that is at `p` of the window. */
  private _pointOf(p: Point, view: View): Point {
    const { width, height } = this._fitted;
    return {
      x: clamp((p.x - this._stage.x - view.x) / view.scale, -width / 2, width / 2),
      y: clamp((p.y - this._stage.y - view.y) / view.scale, -height / 2, height / 2),
    };
  }

  /** Enlarges to `scale` around `p` (the middle of the view without one). */
  private _zoomTo(scale: number, p: Point | null, animate: boolean): void {
    if (scale <= 1.001) {
      if (this.enlarged) this._fit(true);
      return;
    }
    if (!this._enter()) return;
    const next = Math.min(scale, this._most());
    const around = p ?? this._stage;
    const point = this._pointOf(around, this._view);
    this._draw(this._inBounds({ scale: next, x: around.x - this._stage.x - point.x * next, y: around.y - this._stage.y - point.y * next }), animate);
  }

  /** Moves the picture up to its edges. One that is past them (after a pinch) comes back and never goes further. */
  private _moveBy(x: number, y: number, animate: boolean): void {
    const view = this._view;
    const limit = this._limits(view.scale);
    this._draw(
      {
        scale: view.scale,
        x: clamp(view.x + x, Math.min(-limit.x, view.x), Math.max(limit.x, view.x)),
        y: clamp(view.y + y, Math.min(-limit.y, view.y), Math.max(limit.y, view.y)),
      },
      animate,
    );
  }

  private _fit(animate: boolean): void {
    const img = this._img;
    const dialog = this._host.dialog();
    const from = animate && img ? img.getBoundingClientRect() : null;
    this._drop();
    if (!from || !img || !dialog) return;
    // From where it was, drawn in the fitted layout, to where it is without any zoom.
    const to = img.getBoundingClientRect();
    if (!to.width) return;
    const a = middle(from);
    const b = middle(to);
    img.style.setProperty(PROPERTIES[0], String(from.width / to.width));
    img.style.setProperty(PROPERTIES[1], `${a.x - b.x}px ${a.y - b.y}px`);
    img.getBoundingClientRect();
    dialog.setAttribute(ANIMATE, '');
    this._clear(img);
    if (!this._moving(img)) dialog.removeAttribute(ANIMATE);
  }

  /** No animation, and none that still runs: it would be measured, and would play on over what is drawn next. */
  private _stop(img: Element): void {
    this._host.dialog()?.removeAttribute(ANIMATE);
    for (const a of img.getAnimations?.() ?? []) a.cancel();
  }

  private _moving(img: Element): boolean {
    return (img.getAnimations?.() ?? []).some((a) => a.playState === 'running');
  }

  // ── Sizes that change while it is enlarged ──

  private _watch(): void {
    if (typeof ResizeObserver === 'undefined') return;
    // In a frame of its own: measuring changes the sizes that are observed.
    this._resizes ??= new ResizeObserver(() => {
      if (this._sizes() === this._measured) return;
      requestAnimationFrame(() => {
        if (this.enlarged && this._sizes() !== this._measured) this._remeasure();
      });
    });
    this._resizes.disconnect();
    for (const el of this._watched()) this._resizes.observe(el);
  }

  /** What the room of the picture depends on, and what the zoom itself leaves alone. */
  private _watched(): Element[] {
    const body = this._stageElement?.parentElement;
    return body ? [body, ...body.querySelectorAll(':scope > .void-lightbox-viewer-foot')] : [];
  }

  private _sizes(): string {
    return this._watched().map((el) => `${el.clientWidth} ${el.clientHeight}`).join();
  }

  /** The window was turned, the caption grew, the file was replaced: the same size on the screen and the same point. */
  private _remeasure(): void {
    const img = this._host.picture();
    const { scale, x, y } = this._view;
    const width = this._fitted.width * scale;
    const height = this._fitted.height * scale;
    if (!img || !this._measure(img)) return this.reset();
    // Fingers that are still down go on from here.
    if (this._pinch) this._pinch = { fingers: [...this._pointers.values()] };
    const next = clamp(width / this._fitted.width, 1, this._most());
    if (next < NEARLY_FITTED) this._fit(false);
    else {
      this._draw(this._inBounds({ scale: next, x: (x / width) * this._fitted.width * next, y: (y / height) * this._fitted.height * next }), false);
      this._watch();
    }
    this._told = this._view.scale;
    if (next !== scale) this._host.zoomed(this._told, false);
  }

  // ── Gestures ──

  private _listen(dialog: HTMLElement): void {
    this._attached = dialog;
    dialog.addEventListener('pointerdown', this._onDown);
    dialog.addEventListener('pointermove', this._onMove);
    dialog.addEventListener('pointerup', this._onUp);
    dialog.addEventListener('pointercancel', this._onUp);
    dialog.addEventListener('lostpointercapture', this._onUp);
    dialog.addEventListener('dblclick', this._onDoubleClick);
    dialog.addEventListener('dragstart', this._onDragStart);
    dialog.addEventListener('transitionend', this._onTransitionEnd);
    dialog.addEventListener('load', this._onLoad, true);
    dialog.addEventListener('wheel', this._onWheel, { passive: false });
    dialog.addEventListener('touchstart', this._onTouchStart, { passive: false });
    // The trackpad pinch of Safari on a Mac.
    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) dialog.addEventListener(type, this._onGesture, { passive: false });
  }

  /** Whether an event is the picture's: on it, or on the empty room around it. Not on the bar, a button or the caption. */
  private _own(e: Event): boolean {
    const target = e.target as Element;
    const stage = this._stageElement;
    return !!stage && !!this._host.picture() && (stage.contains(target) || target === stage.parentElement);
  }

  /** The stage has `touch-action: none` (in the theme), which tells an application's own pinch to leave it alone. */
  private _onStage(target: EventTarget | null): boolean {
    return !!this._stageElement?.contains(target as Node);
  }

  /** The page itself is zoomed: fingers move and zoom the page, so that there is a way back. */
  private _pageZoomed(): boolean {
    const zoomed = (window.visualViewport?.scale ?? 1) > 1.01;
    this._attached?.toggleAttribute(PAGE_ZOOMED, zoomed);
    return zoomed;
  }

  /** Checks for a zoomed page before the first finger is down, when the browser decides whose gesture it is. */
  watchPage(on: boolean): void {
    if (on === this._watchesPage) return;
    this._watchesPage = on;
    if (on) {
      window.visualViewport?.addEventListener('resize', this._onPageZoom);
      this._pageZoomed();
    } else window.visualViewport?.removeEventListener('resize', this._onPageZoom);
  }

  private _onPageZoom = (): void => {
    this._pageZoomed();
  };

  /** Keeps the browser from zooming the page with two fingers of which only one is on the picture's stage. */
  private _onTouchStart = (e: TouchEvent): void => {
    if (e.touches.length > 1 && e.cancelable && this._own(e) && Array.from(e.touches).some((t) => this._onStage(t.target)) && !this._pageZoomed()) e.preventDefault();
  };

  private _onDown = (e: PointerEvent): void => {
    // The first of its kind: nothing else is down, whatever was heard of it.
    if (e.isPrimary) {
      this._pointers.clear();
      this._pinch = null;
      this._gesture = false;
    }
    if (!this._own(e) || this._pointers.size > 1 || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (e.pointerType === 'touch' && this._pageZoomed()) return;
    clearTimeout(this._tapTimer);
    this._pointerType = e.pointerType;
    this._pointers.set(e.pointerId, at(e));
    this._staged = this._onStage(e.target) || (this._pointers.size > 1 && this._staged);
    if (this.enlarged) {
      try {
        (e.target as Element).setPointerCapture(e.pointerId);
      } catch {
        // The pointer is gone already, or was made up by a script.
      }
    }
    if (this._pointers.size === 1) {
      this._start = at(e);
      this._startTime = e.timeStamp;
      this._trail = [];
    } else {
      this._gesture = true;
      this._pinch = { fingers: [...this._pointers.values()] };
    }
    this._catch();
  };

  /** A finger on a moving picture stops it where it is. */
  private _catch(): void {
    const img = this._img;
    if (!this.enlarged || !img || !this._moving(img)) return;
    const r = img.getBoundingClientRect();
    const now = middle(r);
    this._gesture = true;
    this._draw({ scale: r.width / this._fitted.width, x: now.x - this._stage.x, y: now.y - this._stage.y }, false);
  }

  private _onMove = (e: PointerEvent): void => {
    const last = this._pointers.get(e.pointerId);
    if (!last) return;
    const now = at(e);
    if (this._pointers.size > 1) {
      this._pointers.set(e.pointerId, now);
      this._pinched();
      return;
    }
    if (!this._gesture) {
      if (apart(now, this._start) < (e.pointerType === 'mouse' ? 4 : 10)) return;
      // From here on it is a drag; it starts at the pointer, without a jump.
      this._gesture = true;
      this._pointers.set(e.pointerId, now);
      return;
    }
    this._pointers.set(e.pointerId, now);
    if (!this.enlarged) return;
    this._attached?.setAttribute(DRAGGING, '');
    this._trail = [...this._trail.filter((p) => e.timeStamp - p.time < 100), { ...now, time: e.timeStamp }];
    this._moveBy(now.x - last.x, now.y - last.y, false);
  };

  private _pinched(): void {
    const pinch = this._pinch;
    // Two fingers beside the stage are the page's, or the application's.
    if (!pinch || !this._staged || !this._enter()) return;
    const between = ([a, b]: Point[]): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const { fingers } = pinch;
    const from = (pinch.from ??= this._view);
    const point = (pinch.point ??= this._pointOf(between(fingers), from));
    const now = [...this._pointers.values()];
    const scale = clamp((from.scale * apart(now[0], now[1])) / Math.max(1, apart(fingers[0], fingers[1])), 1, this._most());
    // The point between the fingers stays between them. The edges count again when they are lifted.
    const { x, y } = between(now);
    this._draw({ scale, x: x - this._stage.x - point.x * scale, y: y - this._stage.y - point.y * scale }, false);
  }

  private _onUp = (e: PointerEvent): void => {
    if (!this._pointers.delete(e.pointerId)) return;
    this._pinch = null;
    if (this._pointers.size) return;
    this._attached?.removeAttribute(DRAGGING);
    if (this._gesture) this._settle(e.type === 'pointerup' ? this._speed(e.timeStamp) : null);
    else if (e.type === 'pointerup' && e.timeStamp - this._startTime < TAP_TIME && (e.target as Element).localName === 'img') this._tapped(at(e), e);
  };

  /** Pixels per millisecond of the last moment of a drag. */
  private _speed(time: number): Point | null {
    const trail = this._trail.filter((p) => time - p.time < 100);
    const first = trail[0];
    const last = trail.at(-1);
    if (!first || !last || last.time - first.time < 10) return null;
    const ms = last.time - first.time;
    return { x: (last.x - first.x) / ms, y: (last.y - first.y) / ms };
  }

  /** A gesture is over: back inside the edges, or fitted, or on for a bit at the speed it had. */
  private _settle(speed: Point | null): void {
    if (!this.enlarged) return this._said();
    if (this._view.scale < NEARLY_FITTED) this._fit(true);
    else {
      const inside = this._inBounds(this._view);
      if (speed && this._animates()) this._draw(this._inBounds({ ...inside, x: inside.x + speed.x * GLIDE, y: inside.y + speed.y * GLIDE }), true);
      else if (inside.x !== this._view.x || inside.y !== this._view.y) this._draw(inside, true);
    }
    this._said();
  }

  /** Whether the theme animates the picture: not with reduced motion, nor with `--void-anim-scale: 0`. */
  private _animates(): boolean {
    const img = this._img;
    if (!img || !this._attached) return false;
    this._attached.setAttribute(ANIMATE, '');
    return parseFloat(getComputedStyle(img).transitionDuration) > 0;
  }

  /** One tap on an enlarged picture brings that point to the middle: a way to move it without dragging. Two switch. */
  private _tapped(p: Point, e: PointerEvent): void {
    const last = this._lastTap;
    this._lastTap = null;
    if (e.pointerType !== 'mouse') {
      if (last && e.timeStamp - last.time < DOUBLE_TAP && apart(last, p) < TAP_APART) return this._switch(p);
      this._lastTap = { ...p, time: e.timeStamp };
    }
    if (this.enlarged) this._tapTimer = setTimeout(() => this.enlarged && this._moveBy(this._stage.x - p.x, this._stage.y - p.y, true), DOUBLE_TAP);
  }

  private _switch(p: Point): void {
    clearTimeout(this._tapTimer);
    if (this.enlarged) return this.fit();
    if (!this._enter()) return;
    this._zoomTo(this._comfortable(), p, true);
    this._said();
  }

  /** The mouse only, at the speed its user has set: fingers and pens are counted in `_tapped`. */
  private _onDoubleClick = (e: MouseEvent): void => {
    if (this._pointerType === 'mouse' && !this._gesture && this._own(e) && (e.target as Element).localName === 'img') this._switch(at(e));
  };

  /** The browser would drag the file away instead of moving the picture. */
  private _onDragStart = (e: Event): void => {
    if (this.enlarged && this._own(e)) e.preventDefault();
  };

  private _onTransitionEnd = (e: Event): void => {
    if (e.target === this._host.picture() && !this.enlarged) this._attached?.removeAttribute(ANIMATE);
  };

  /** A file with other proportions took the place of the last one. */
  private _onLoad = (e: Event): void => {
    const img = this._img;
    if (!this.enlarged || !img || e.target !== img || !img.naturalHeight) return;
    const ratio = img.naturalWidth / img.naturalHeight / (this._fitted.width / this._fitted.height);
    if (Math.abs(ratio - 1) > 0.02) this._remeasure();
  };

  private _onWheel = (e: WheelEvent): void => {
    if (!this._own(e)) return;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this._stage.height : 1;
    if (e.ctrlKey) {
      // A trackpad pinch comes in small steps, a mouse wheel in large ones.
      e.preventDefault();
      const by = Math.exp(-clamp(e.deltaY * unit, -30, 30) * 0.01);
      if (this.enlarged || by > 1) this._zoomTo(this._view.scale * by, at(e), false);
      this._rest();
    } else if (this.enlarged) {
      e.preventDefault();
      this._moveBy(-e.deltaX * unit, -e.deltaY * unit, false);
    }
  };

  /** A wheel has no end of its own. */
  private _rest(): void {
    clearTimeout(this._wheelTimer);
    this._wheelTimer = setTimeout(() => this._settle(null), 200);
  }

  private _onGesture = (event: Event): void => {
    const e = event as MouseEvent & { scale: number };
    if (!this._own(e) || this._pageZoomed()) return;
    e.preventDefault();
    // Fingers on a screen are pointers already.
    if (this._pointers.size) return;
    if (e.type === 'gesturestart') this._gestureScale = this._view.scale;
    else if (e.type === 'gesturechange') this._zoomTo(this._gestureScale * e.scale, at(e), false);
    else this._settle(null);
  };

  /** Tells the host, and asks for a file large enough for the size on the screen. */
  private _said(): void {
    const img = this._img;
    if (img?.srcset) {
      const width = Math.ceil(this._fitted.width * this._view.scale);
      if (width > Math.max(window.innerWidth, parseFloat(img.sizes) * (img.sizes.endsWith('px') ? 1 : 0) || 0)) img.sizes = `${width}px`;
    }
    if (this._told === this._view.scale) return;
    this._told = this._view.scale;
    this._host.zoomed(this._told, true);
  }
}
