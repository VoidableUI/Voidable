import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { actionFor } from '../keyboard.js';
import { KeyboardActivation } from '../keyboard-activation.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { activateKeys } from '../keymaps/activation.js';
import { carouselKeys, carouselVerticalKeys } from '../keymaps/carousel.js';
import { PartsController, triggerControl } from '../parts.js';
import { msg } from '../messages.js';
import { closeControlPressed } from '../dismiss.js';

/** What uses the arrow keys itself: the caret of a text field, the value of a control, the position of a player. */
const TAKES_ARROWS =
  'input, textarea, select, audio, video, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"], [role="listbox"], [role="slider"], [role="spinbutton"]';

/** Frames without movement after which a glide has been dropped; one that starts late has moved by then. */
const GLIDE_STALLED = 10;

/** Keys a browser scrolls with when the focused element has no use for them. */
const SCROLL_KEYS = /^(Arrow|Home$|End$|Page)/;

/**
 * Previous-slide control of a `<void-carousel>`: a button the theme draws as an arrow over the slides. Write it
 * as an empty element with an `aria-label` ("Previous slide"); any content you put inside replaces the arrow.
 * It is aria-disabled on the first slide unless the carousel has `loop`.
 */
export class VoidCarouselPrevious extends VoidElement {
  /** Key bindings for this element's actions, as JSON (`{"activate":["Enter"]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = activateKeys;

  /** Enter and Space fire a real `click`, as on a native button. */
  protected readonly _activation = new KeyboardActivation(this, {
    disabled: () => this.getAttribute('aria-disabled') === 'true',
  });

  connectedCallback(): void {
    super.connectedCallback();
    this.setHostAttribute('role', 'button');
    this.setHostAttribute('tabindex', '0');
  }
}

if (!customElements.get('void-carousel-previous')) {
  customElements.define('void-carousel-previous', VoidCarouselPrevious);
}

/**
 * Next-slide control of a `<void-carousel>`: a button the theme draws as an arrow over the slides. Write it as an
 * empty element with an `aria-label` ("Next slide"); any content you put inside replaces the arrow. It is
 * aria-disabled on the last slide unless the carousel has `loop`.
 */
export class VoidCarouselNext extends VoidElement {
  /** Key bindings for this element's actions, as JSON (`{"activate":["Enter"]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = activateKeys;

  /** Enter and Space fire a real `click`, as on a native button. */
  protected readonly _activation = new KeyboardActivation(this, {
    disabled: () => this.getAttribute('aria-disabled') === 'true',
  });

  connectedCallback(): void {
    super.connectedCallback();
    this.setHostAttribute('role', 'button');
    this.setHostAttribute('tabindex', '0');
  }
}

if (!customElements.get('void-carousel-next')) {
  customElements.define('void-carousel-next', VoidCarouselNext);
}

/**
 * Scrollable content gallery for product photo viewers, onboarding flows, and featured content sliders.
 *
 * Its regions are parts, in this order: a `<void-carousel-pause>` around your own button when it has `autoplay`,
 * the `<void-carousel-content>` holding the `<void-carousel-item>`s (the slides), then the optional controls: `<void-carousel-previous>` and `<void-carousel-next>` (arrows) and
 * `<void-carousel-indicators>` (a row of dots). A control is shown when you write it and absent when you do not.
 * The component moves no node: the content and the items are CSS-only parts. It creates only the dots, inside your
 * empty `<void-carousel-indicators>`, and a visually hidden status that says "Slide 2 of 5" to a screen reader when
 * the slide changes. The status is empty on load and stays silent while `autoplay` moves the slides. Arrow keys
 * pressed in a field or a media player on a slide are left to it.
 *
 * `autoplay` needs the pause part, or people who use a keyboard, a touch screen or a screen reader cannot stop the
 * slides. The carousel switches its button between pause and play. Leave the button empty for the theme's icon and
 * the names "Pause slides" and "Play slides"; a name of your own stays as it is, and `aria-pressed` says whether
 * the slides are paused. With `prefers-reduced-motion` a carousel that has the part starts paused.
 *
 * The theme makes the content a scroller that snaps to a slide, so slides can be swiped, scrolled with a wheel or
 * trackpad, and reached without the script. `index` follows the scroll position and `void-change` fires as a new
 * slide takes over the window; the arrows, dots and keys scroll it. Scrolling stops at both ends, also with `loop`.
 *
 * @fires {CustomEvent<{ value: number; index: number; previous: number }>} void-change - The shown slide changed;
 * `value` and `index` are both the new slide's index.
 */
export class VoidCarousel extends VoidElement {
  /** Key bindings for this element's actions, as JSON (`{"next":["ArrowRight"]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys (horizontal; a vertical carousel starts with ArrowDown and ArrowUp). */
  static readonly keyMap = carouselKeys;

  /**
   * Zero-based index of the slide being shown. Set it to jump to a slide; the arrows, indicators and
   * arrow keys, and scrolling or swiping the slides, update it and fire `void-change`.
   */
  @property({ type: Number, reflect: true }) index = 0;
  /**
   * Wrap around: Next on the last slide goes to the first, and Previous on the first goes to the last.
   * Without it the arrows stop at the ends. A swipe always stops at the ends.
   */
  @property({ type: Boolean, reflect: true }) loop = false;
  /**
   * Advance to the next slide every `interval` milliseconds. It waits while the pointer is over the
   * carousel, focus is inside it or a finger is on it. Write a `<void-carousel-pause>` with it, so that
   * everyone can stop it.
   */
  @property({ type: Boolean, reflect: true }) autoplay = false;
  /**
   * Autoplay is paused, until the user presses play. The button in `<void-carousel-pause>` sets and removes it;
   * set it yourself to start paused.
   */
  @property({ type: Boolean, reflect: true }) paused = false;
  /** Milliseconds between slides when `autoplay` is on. Defaults to 5000. */
  @property({ type: Number }) interval = 5000;
  /** Size step of the carousel: `sm`, `md` (default) or `lg`. */
  @property({ type: String, reflect: true }) size: 'sm' | 'md' | 'lg' = 'md';
  /**
   * Direction slides advance: `horizontal` (default, Left and Right arrow keys) or `vertical` (Up and
   * Down).
   */
  @property({ type: String, reflect: true }) orientation: 'horizontal' | 'vertical' = 'horizontal';

  private _autoplayTimer: ReturnType<typeof setInterval> | null = null;
  private readonly _labels = new WeakMap<Element, string>();
  /** Watches the dots, which the parts controller does not know: a morph that empties the indicators gets them back. */
  private _dots: MutationObserver | null = null;

  protected readonly _parts = new PartsController(this, {
    tags: [
      'void-carousel-pause',
      'void-carousel-content',
      'void-carousel-item',
      'void-carousel-previous',
      'void-carousel-next',
      'void-carousel-indicators',
    ],
    onChange: () => this._wire(),
  });

  /** The names this wrote on the content and the indicators, so one the author wrote is told apart from it. */
  private readonly _names = new WeakMap<Element, string>();

  /** Reports the size of the content, first when it is laid out: the slide is put in place there, before the paint. */
  private _resize: ResizeObserver | null = null;
  /** The content the observer watches. */
  private _track: HTMLElement | null = null;
  /** Length of the window along the slides when they were last put in place; 0 before that. */
  private _length = 0;
  /** The slides last put in place, to tell a slide added, removed or moved. */
  private _placed: HTMLElement[] = [];
  /** The slide the content shows or is on its way to; an `index` that differs was set by the application. */
  private _shown = 0;
  /** A smooth scroll to `index` is under way, so the slides it passes are not the current one. */
  private _gliding = false;
  private _glideFrame = 0;
  /** The content was last seen between two slides: someone is scrolling it. */
  private _moving = false;
  /** The content cannot be scrolled just now: a field on a slide is handling a key. */
  private _held = false;

  /** The visually hidden status that says which slide is shown. */
  private _live: HTMLElement | null = null;
  /** The slide change under way was made by `autoplay`, not by the user or the application. */
  private _rotating = false;

  /** What autoplay waits for: the pointer over the carousel, focus inside it, a finger on it. */
  private _hovered = false;
  private _focused = false;
  private _touched = false;
  /** The user pressed play, which outranks a preference for reduced motion. */
  private _played = false;
  /** The user pressed play and is still on the button: focus there does not hold the slides they asked for. */
  private _resumed = false;
  private _motion: MediaQueryList | null = null;

  /** The slides, in document order. */
  private get _slides(): HTMLElement[] {
    return this._parts.all('void-carousel-item');
  }

  /** Wires the slides, the arrows and the dots to the current slide. Idempotent. */
  private _wire(): void {
    const slides = this._slides;
    const count = slides.length;
    this._ensureLive();
    // The last slide was removed while it was shown: the browser is at the new last one.
    if (count && count < this._placed.length && this.index >= count) this.index = count - 1;
    const content = this._parts.one('void-carousel-content');
    if (content) {
      // A scroller is a tab stop, so the slides can be reached from the keyboard also without arrows and dots.
      // Browsers differ in whether they make it one by themselves.
      this._parts.provide(content, 'tabindex', '0');
      this._parts.provide(content, 'role', 'group');
      this._name(content, msg(this, 'carousel.slides'));
    }
    slides.forEach((slide, i) => {
      this._parts.provide(slide, 'role', 'group');
      this._parts.provide(slide, 'aria-roledescription', 'slide');
      // The numbering follows the slides as they come and go; a label the author wrote is never replaced.
      const label = msg(this, 'carousel.slide', { index: i + 1, count });
      const current = slide.getAttribute('aria-label');
      if (current === null || current === this._labels.get(slide)) {
        this._parts.set(slide, 'aria-label', label);
        this._labels.set(slide, label);
      }
      this._parts.set(slide, 'active', i === this.index);
    });
    const atStart = !this.loop && this.index === 0;
    const atEnd = !this.loop && this.index === count - 1;
    const prev = this._parts.one('void-carousel-previous');
    const next = this._parts.one('void-carousel-next');
    if (prev) {
      this._parts.set(prev, 'aria-disabled', atStart ? 'true' : null);
    }
    if (next) {
      this._parts.set(next, 'aria-disabled', atEnd ? 'true' : null);
    }
    this._syncDots(count);
    this._syncPause();
    this._rotate();
    this._watch(content);
    if (slides.length !== this._placed.length || slides.some((slide, i) => slide !== this._placed[i])) {
      // The browser keeps the slide it was at in view; `index` is what counts.
      this._placed = slides;
      this._scrollToIndex(false);
    }
  }

  /** Names a part, unless the author did. */
  private _name(part: HTMLElement, name: string): void {
    const current = part.getAttribute('aria-label');
    if (part.hasAttribute('aria-labelledby') || (current !== null && current !== this._names.get(part))) return;
    this._parts.set(part, 'aria-label', name);
    this._names.set(part, name);
  }

  /** Paused by the user or the application, or not started because of reduced motion (only where play can start it). */
  private get _stopped(): boolean {
    return this.paused || (!this._played && !!this._motion?.matches && !!this._parts.one('void-carousel-pause'));
  }

  /** Makes the author's button say what a press does now. */
  private _syncPause(): void {
    const part = this._parts.one('void-carousel-pause');
    if (!part) return;
    // Nothing to pause.
    this._parts.set(part, 'hidden', !this.autoplay);
    this._parts.set(part, 'paused', this._stopped);
    const control = triggerControl(part);
    if (!control) return;
    const label = control.getAttribute('aria-label');
    const own =
      !!control.textContent?.trim() ||
      control.hasAttribute('aria-labelledby') ||
      control.hasAttribute('title') ||
      (label !== null && label !== this._names.get(control));
    // Either the name changes or the pressed state does; both together would say the opposite.
    if (!own) this._name(control, msg(this, this._stopped ? 'carousel.play' : 'carousel.pause'));
    this._parts.set(control, 'aria-pressed', own ? String(this._stopped) : null);
  }

  /** One dot (`<button role="tab">`) per slide inside the author's empty indicators part. */
  private _syncDots(count: number): void {
    const indicators = this._parts.one('void-carousel-indicators');
    if (!indicators) return;
    this._parts.provide(indicators, 'role', 'tablist');
    this._name(indicators, msg(this, 'carousel.indicators'));
    const dots = Array.from(indicators.children).filter((c): c is HTMLButtonElement => c.localName === 'button');
    while (dots.length > count) dots.pop()!.remove();
    while (dots.length < count) {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.setAttribute('role', 'tab');
      indicators.appendChild(dot);
      dots.push(dot);
    }
    dots.forEach((dot, i) => {
      const selected = i === this.index;
      if (dot.getAttribute('aria-selected') !== String(selected)) dot.setAttribute('aria-selected', String(selected));
      if (dot.hasAttribute('active') !== selected) dot.toggleAttribute('active', selected);
      const label = msg(this, 'carousel.goTo', { index: i + 1, count });
      if (dot.getAttribute('aria-label') !== label) dot.setAttribute('aria-label', label);
    });
  }

  private _watch(content: HTMLElement | null): void {
    if (content === this._track || typeof ResizeObserver === 'undefined') return;
    this._resize ??= new ResizeObserver(() => {
      const length = this._lengthOf(this._track);
      if (length === this._length) return;
      this._length = length;
      this._scrollToIndex(false);
    });
    this._resize.disconnect();
    this._track = content;
    this._length = 0;
    if (content) this._resize.observe(content);
  }

  private _lengthOf(content: HTMLElement | null): number {
    return (this.orientation === 'vertical' ? content?.clientHeight : content?.clientWidth) ?? 0;
  }

  /** Where the content is scrolled to, and where it has to be for each slide. */
  private _measure(content: HTMLElement): { at: number; stops: number[]; rtl: boolean } {
    const vertical = this.orientation === 'vertical';
    const rtl = !vertical && getComputedStyle(content).direction === 'rtl';
    const at = Math.abs(vertical ? content.scrollTop : content.scrollLeft);
    const max = vertical ? content.scrollHeight - content.clientHeight : content.scrollWidth - content.clientWidth;
    const box = content.getBoundingClientRect();
    // An ancestor may be scaled (a dialog opening): rects are scaled with it, scroll offsets are not.
    const scale = (vertical ? box.height / content.offsetHeight : box.width / content.offsetWidth) || 1;
    const stops = this._slides.map(slide => {
      const r = slide.getBoundingClientRect();
      const start = vertical ? r.top - box.top : rtl ? box.right - r.right : r.left - box.left;
      return Math.max(0, Math.min(max, start / scale + at));
    });
    return { at, stops, rtl };
  }

  /** Scrolls the content, and nothing else (`scrollIntoView` would scroll the page too), to the slide at `index`. */
  private _scrollToIndex(smooth: boolean): void {
    this._shown = this.index;
    this._gliding = this._moving = false;
    const content = this._track;
    // Not laid out yet, or hidden: the observer puts the slide in place when it is.
    if (!content || !this._length) return;
    const { at, stops, rtl } = this._measure(content);
    const stop = stops[this.index];
    if (stop === undefined) return;
    const still =
      !smooth ||
      parseFloat(getComputedStyle(content).getPropertyValue('--void-anim-scale')) === 0 ||
      matchMedia('(prefers-reduced-motion: reduce)').matches;
    this._gliding = !still && Math.abs(stop - at) > 1;
    // Also when it is there already: that ends a glide to another slide that has not moved yet.
    const behavior = still ? 'instant' : 'smooth';
    content.scrollTo(this.orientation === 'vertical' ? { top: stop, behavior } : { left: rtl ? -stop : stop, behavior });
    if (this._gliding) this._watchGlide(content);
  }

  /**
   * Sees a glide through to its slide. A browser drops one, and often fires no event for it, when it brings the caret
   * into view: someone types in a field on the slide being left. Runs only while a glide does.
   */
  private _watchGlide(content: HTMLElement): void {
    cancelAnimationFrame(this._glideFrame);
    let last = NaN;
    let still = 0;
    let resumed = false;
    const check = (): void => {
      if (!this._gliding || content !== this._track) return;
      const at = content.scrollLeft + content.scrollTop;
      still = at === last ? still + 1 : 0;
      last = at;
      if (still === GLIDE_STALLED) {
        // Dropped a second time: go there at once.
        if (resumed) return this._scrollToIndex(false);
        resumed = true;
        still = 0;
        this._scrollToIndex(true);
        // That started a watch of its own; this one knows that it was resumed.
        cancelAnimationFrame(this._glideFrame);
      }
      this._glideFrame = requestAnimationFrame(check);
    };
    this._glideFrame = requestAnimationFrame(check);
  }

  /** The content was scrolled, by the user, the browser (focus moved to a link on another slide) or a glide. */
  private _onScroll = (e: Event): void => {
    const content = this._track;
    // After a resize the position belongs to the old size; the observer puts the slide back in place.
    if (!content || e.target !== content || !this._length || this._lengthOf(content) !== this._length) return;
    // An index the application has just set, and not yet scrolled to, stands.
    if (this.index !== this._shown) return;
    const { at, stops } = this._measure(content);
    this._moving = Math.abs(at - (stops[this.index] ?? NaN)) > 1;
    if (!this._moving) {
      this._gliding = false;
      return;
    }
    if (this._gliding || !stops.length) return;
    let nearest = 0;
    // At the end several narrow slides can share the last stop: the last of them is the one reached.
    stops.forEach((stop, i) => {
      if (Math.abs(stop - at) <= Math.abs(stops[nearest]! - at)) nearest = i;
    });
    if (nearest === this.index) return;
    this._shown = nearest;
    // One step can end on the slide, with no other `scroll` to say so.
    this._moving = Math.abs(at - stops[nearest]!) > 1;
    this._change(nearest);
    // The next slide gets its whole interval.
    this._rotate(true);
  };

  /**
   * A window that shrinks and grows back between two frames takes the content to the first slide, and the observer,
   * which sees the size it knew, says nothing. `resize` comes before the `scroll` of that move, which would pass for
   * the user's: put the slide back here. A scroll that is under way is left alone (a phone's address bar resizes the
   * window during one).
   */
  private _onWindowResize = (): void => {
    if (this._moving || this._gliding || this._touched || this.index !== this._shown) return;
    if (this._lengthOf(this._track) === this._length) this._scrollToIndex(false);
  };

  /** The user takes over from a glide: from here on the slide in the window is the current one. */
  private _takeOver = (e: Event): void => {
    if (!this._track?.contains(e.target as Node)) return;
    if (e.type === 'wheel') {
      const { deltaX, deltaY, shiftKey } = e as WheelEvent;
      const sideways = shiftKey || Math.abs(deltaX) > Math.abs(deltaY);
      // A wheel turned the other way scrolls the page.
      if (sideways === (this.orientation === 'vertical')) return;
    }
    this._gliding = false;
  };

  private _onTouchStart = (e: Event): void => {
    this._takeOver(e);
    // Never move a slide away under a finger. A finger does not hover, but an earlier tap can have left that behind.
    this._touched = true;
    this._hovered = false;
    this._rotate();
  };

  private _onTouchEnd = (e: Event): void => {
    this._touched = !!(e as TouchEvent).touches?.length;
    this._rotate();
  };

  /** The status exists before it has anything to say, or its first words would not be announced (the theme hides it). */
  private _ensureLive(): HTMLElement {
    let live = this._live;
    if (live?.parentNode !== this) {
      // Markup restored from a snapshot already has one: adopt it, without what it said then.
      live = Array.from(this.children).find(c => c.getAttribute('data-void-announcer') === 'carousel') as HTMLElement | undefined ?? null;
      if (live) {
        live.textContent = '';
      } else {
        live = this.ownerDocument.createElement('span');
        live.setAttribute('data-void-announcer', 'carousel');
        live.setAttribute('role', 'status');
        live.setAttribute('aria-live', 'polite');
        live.setAttribute('aria-atomic', 'true');
        this.append(live);
      }
      this._live = live;
    }
    return live!;
  }

  /** Says which slide is shown now. APG: nothing while the slides rotate on their own, or every change is read out unasked. */
  private _announce(): void {
    const count = this._slides.length;
    const shown = !this._rotating && this.index >= 0 && this.index < count;
    this._ensureLive().textContent = shown ? msg(this, 'carousel.status', { index: this.index + 1, count }) : '';
  }

  /** The server's markup has no status: give it this one's, so a morph keeps the element (and what it said). */
  override voidBeforeMorph(incoming?: Element | null): boolean {
    const live = this._live;
    if (incoming && incoming !== this && live?.parentNode === this) {
      const has = Array.from(incoming.children).some(c => c.getAttribute('data-void-announcer') === 'carousel');
      if (!has) incoming.append(live.cloneNode(true));
    }
    return super.voidBeforeMorph(incoming);
  }

  /** Focus is inside, as the document (or the shadow root this is in) has it. */
  private _hasFocus(): boolean {
    return this.contains((this.getRootNode() as Document | ShadowRoot).activeElement ?? null);
  }

  connectedCallback(): void {
    this._focused = this._hasFocus();
    this._motion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    this._motion?.addEventListener?.('change', this._onMotion);
    super.connectedCallback();
    this.setHostAttribute('role', 'region');
    this.setHostAttribute('aria-roledescription', 'carousel');
    this.addEventListener('mouseenter', this._onMouseEnter);
    this.addEventListener('mouseover', this._onMouseOver);
    this.addEventListener('mouseleave', this._onMouseLeave);
    this.addEventListener('keydown', this._onKeydown);
    this.addEventListener('click', this._onClick);
    // `scroll` does not bubble.
    this.addEventListener('scroll', this._onScroll, { capture: true, passive: true });
    this.addEventListener('wheel', this._takeOver, { passive: true });
    window.addEventListener('resize', this._onWindowResize);
    this.addEventListener('focusin', this._onFocusIn);
    this.addEventListener('focusout', this._onFocusOut);
    this.addEventListener('touchstart', this._onTouchStart, { passive: true });
    this.addEventListener('touchend', this._onTouchEnd);
    this.addEventListener('touchcancel', this._onTouchEnd);
    this._dots ??= new MutationObserver(records => {
      // The parts controller knows neither the dots nor a button that comes late or changes its text.
      if (records.some(r => (r.target as Element).closest?.('void-carousel-indicators, void-carousel-pause'))) this._parts.requestSync();
      // A focused element that is removed does not always say that it lost focus.
      if (this._focused && !this._hasFocus()) {
        this._focused = false;
        this._rotate();
      }
    });
    this._dots.observe(this, { childList: true, subtree: true });
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._stopAutoplay();
    this._hovered = this._focused = this._touched = this._resumed = false;
    this.removeEventListener('mouseenter', this._onMouseEnter);
    this.removeEventListener('mouseover', this._onMouseOver);
    this.removeEventListener('mouseleave', this._onMouseLeave);
    this.removeEventListener('keydown', this._onKeydown);
    this.removeEventListener('click', this._onClick);
    this.removeEventListener('scroll', this._onScroll, true);
    this.removeEventListener('wheel', this._takeOver);
    window.removeEventListener('resize', this._onWindowResize);
    this.removeEventListener('focusin', this._onFocusIn);
    this.removeEventListener('focusout', this._onFocusOut);
    this._motion?.removeEventListener?.('change', this._onMotion);
    this.removeEventListener('touchstart', this._onTouchStart);
    this.removeEventListener('touchend', this._onTouchEnd);
    this.removeEventListener('touchcancel', this._onTouchEnd);
    // Content taken out of the document loses its scroll position, so reconnecting starts over.
    this._watch(null);
    this._placed = [];
    this._gliding = this._moving = false;
    this._dots?.disconnect();
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    this._parts.sync();
    if (changed.has('orientation')) {
      this._length = this._lengthOf(this._track);
      this._scrollToIndex(false);
    } else if (this.index !== this._shown) {
      this._scrollToIndex(true);
    }

    // The slide it starts on is no change: the status is empty on load.
    if (changed.get('index') !== undefined) this._announce();
    this._rotating = false;

    if (changed.has('interval')) this._rotate(true);
  }

  private _goTo(index: number): void {
    const count = this._slides.length;
    if (count === 0) return;

    if (this.loop) {
      index = ((index % count) + count) % count;
    } else {
      index = Math.max(0, Math.min(index, count - 1));
    }

    if (index !== this.index) this._change(index);
  }

  /** Makes a slide the current one and says so. */
  private _change(index: number): void {
    const previous = this.index;
    this.index = index;
    this._parts.sync();

    this.dispatchEvent(new CustomEvent('void-change', {
      bubbles: true,
      composed: true,
      detail: { value: this.index, index: this.index, previous },
    }));
  }

  private _prev = (): void => {
    this._goTo(this.index - 1);
  };

  private _next = (): void => {
    this._goTo(this.index + 1);
  };

  /** Clicks on this carousel's arrows and dots (delegated, so replaced controls keep working). */
  private _onClick = (e: Event): void => {
    const target = e.target as Element;
    if (closeControlPressed(this._parts.one('void-carousel-pause'), e)) return this._togglePaused();
    const control = target.closest('void-carousel-previous, void-carousel-next, void-carousel-indicators > button');
    if (!control || !this._parts.owns(control)) return;
    if (control.getAttribute('aria-disabled') === 'true') return;
    if (control.localName === 'void-carousel-previous') this._prev();
    else if (control.localName === 'void-carousel-next') this._next();
    else this._goTo(Array.from(control.parentElement!.children).indexOf(control));
  };

  private _startAutoplay(): void {
    if (this._autoplayTimer) return;
    this._autoplayTimer = setInterval(() => {
      this._rotating = true;
      this._next();
      // Already at the last slide: nothing changed, so no update comes to clear it.
      if (!this.isUpdatePending) this._rotating = false;
    }, this.interval);
  }

  private _stopAutoplay(): void {
    if (this._autoplayTimer) {
      clearInterval(this._autoplayTimer);
      this._autoplayTimer = null;
    }
  }

  /** Runs autoplay when nothing holds it, and stops it otherwise. `restart`: the slide gets its whole interval again. */
  private _rotate(restart = false): void {
    const run = this.isConnected && this.autoplay && !this._stopped && !this._hovered && !this._focused && !this._touched;
    if (restart || !run) this._stopAutoplay();
    if (run) this._startAutoplay();
  }

  /** The user pressed the pause button. */
  private _togglePaused(): void {
    if (this._stopped) {
      this.paused = false;
      this._played = this._resumed = true;
      // Pressing play leaves the pointer and focus on the button; the slides move all the same.
      this._hovered = this._focused = false;
    } else {
      this.paused = true;
      this._resumed = false;
    }
    this._parts.sync();
  }

  private _onMotion = (): void => {
    this._parts.sync();
  };

  private _onMouseEnter = (): void => {
    this._hovered = true;
    this._rotate();
  };

  /** From the pause button, where play was pressed, onto the slides. */
  private _onMouseOver = (e: Event): void => {
    if (this._hovered || this._touched || this._parts.one('void-carousel-pause')?.contains(e.target as Node)) return;
    this._hovered = true;
    this._rotate();
  };

  private _onMouseLeave = (): void => {
    this._hovered = false;
    this._rotate();
  };

  private _onFocusIn = (e: Event): void => {
    this._takeOver(e);
    // The window got focus back, and with it the button play was pressed on.
    if (this._resumed && this._parts.one('void-carousel-pause')?.contains(e.target as Node)) return;
    this._resumed = false;
    this._focused = true;
    this._rotate();
  };

  private _onFocusOut = (e: FocusEvent): void => {
    // Still inside: focus moved to another element here, or the whole window lost it.
    if (this.contains(e.relatedTarget as Node | null) || this._hasFocus()) return;
    this._focused = this._resumed = false;
    this._rotate();
  };

  /**
   * Keeps the slides where they are while a field handles a key: at the end of its text WebKit scrolls with an arrow
   * key instead. The key itself is not cancelled, because only the browser knows whether the field has a use for it.
   */
  private _holdStill(content: HTMLElement): void {
    if (this._held) return;
    this._held = true;
    // The theme reads it as the `overflow` of the content.
    content.style.setProperty('--_void-carousel-overflow', 'hidden');
    // The browser acts on the key as soon as its listeners have run, before any timer.
    setTimeout(() => {
      this._held = false;
      content.style.removeProperty('--_void-carousel-overflow');
      if (!content.getAttribute('style')) content.removeAttribute('style');
    });
  }

  private _onKeydown = (e: KeyboardEvent): void => {
    const field = (e.composedPath()[0] as Element).closest(TAKES_ARROWS);
    if (field && this.contains(field)) {
      if (!e.defaultPrevented && SCROLL_KEYS.test(e.key) && this._track?.contains(field)) this._holdStill(this._track);
      return;
    }
    const action = actionFor(this, e, this.orientation === 'horizontal' ? carouselKeys : carouselVerticalKeys);

    if (action === 'previous') {
      e.preventDefault();
      this._prev();
    } else if (action === 'next') {
      e.preventDefault();
      this._next();
    } else if (e.target === this._track) {
      // A key the browser scrolls with (Page Down).
      this._gliding = false;
    }
  };
}

if (!customElements.get('void-carousel')) {
  customElements.define('void-carousel', VoidCarousel);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-carousel': VoidCarousel;
    'void-carousel-previous': VoidCarouselPrevious;
    'void-carousel-next': VoidCarouselNext;
  }
}
