import { html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { ExpiryController, type ExpireReason } from '../expiry.js';
import { holdPause } from '../hold-pause.js';
import { actionFor, isBound } from '../keys.js';
import { playerKeys } from '../keymaps/player.js';
import { LightboxElement, type LightboxPart } from '../lightbox.js';
import { mediaSessionCoordinator, type MediaSessionParticipant } from '../media-session.js';
import { msg } from '../messages.js';
import { useProjection } from '../projection.js';

// The shared base lends the parts to the viewer with a ProjectionController of its own.
useProjection();

/** Where media and text of the lightbox are not the player's own. */
const NOT_OWN = '.void-lightbox-viewer, void-player-header, void-player-caption';

/** A touch device without hover: its browser's own full screen is kept. */
const COARSE = '(hover: none) and (pointer: coarse)';

/** Keys pressed alone or held for a chord (push-to-talk, a hotkey): they do not take back a pause of the Media Session. */
const MODIFIERS = new Set(['Alt', 'AltGraph', 'Control', 'Shift', 'Meta', 'OS', 'Super', 'Hyper', 'Fn']);

/** Full-screen changes, heard on the video and its document; `webkitbeginfullscreen` only on the video (older WebKit). */
const FULLSCREEN_EVENTS = ['fullscreenchange', 'webkitfullscreenchange'] as const;

/**
 * Frame around a native `<audio controls>` or `<video controls>` that keeps the place when its link is replaced, and
 * that can show a video large in a lightbox.
 *
 * Write the media element inside, with its own `src`, `controls`, `preload` and, for a video, `width`, `height`,
 * `poster` and `<track>`s. The controls are the browser's. When `src` changes, the new link goes on from the same
 * position, playing if it was playing and paused if it was not: that is what a signed link that expires needs. For a
 * different recording, write a new element (in a keyed list, give it a new key).
 *
 * Left Arrow and Right Arrow seek back and forward by `seek-step` seconds (5 by default) in every browser, in place of
 * each browser's own step, while the focus is on the media element or anything else inside the player but a text field.
 * A press on the native controls (play, the timeline, mute) leaves the focus on the media element, so the arrows go on
 * seeking afterwards; the focus Tab or Shift+Tab moves onto one of those controls stays there.
 *
 * With `lightbox` (or a `lightbox-group`), a `<video>` written directly inside gets a button at its top end that shows
 * it large over the page; a press on the video itself still plays it where it is. The video is moved into the lightbox
 * and back with `Element.moveBefore` where the browser has it, so it goes on playing from the same place. Players
 * with the same `lightbox-group` open as one gallery, with any `<void-image>` and `<void-lightbox>` of that group; a
 * video pauses when the lightbox browses away from it or closes. While the focus is on the video the arrows seek;
 * on the buttons of the lightbox they browse. An `<audio>` never opens a lightbox.
 *
 * `<void-player-header>` and `<void-player-caption>` hold what the lightbox shows above and below the video. On the
 * page they are never shown.
 *
 * With `fullscreen="lightbox"`, the browser's full screen of a `<video>` becomes the lightbox, on devices with hover (a
 * desktop browser, a desktop WebView): `nofullscreen` is added to the video's `controlslist` (the other tokens the
 * author wrote stay), and where an engine ignores it (older WebKit, WebKitGTK, a double-click) the full screen it enters
 * is left at once and the lightbox opens instead, as from its button (`void-open` with reason `trigger`, the gallery of
 * a `lightbox-group`). On a touch device without hover (`(hover: none) and (pointer: coarse)`) the native full screen is
 * kept. An `<audio>` is unaffected.
 *
 * With `media-session`, the player takes part in the page's Media Session (the media keys of a keyboard or headset, the
 * operating system's media controls): while it plays, the session's play, pause and stop act on it, and its `label`
 * (or the `aria-label` or `title` of the media element) is the title shown. The session is claimed only while a
 * participating player plays or waits to go on after the session paused it, and handed back as soon as none does, so
 * several players, or several copies of the library in one page, share it without fighting over it. A pause from the
 * session is taken back by the session's play; anything the user does on the player (a press, a key other than a
 * modifier alone, seeking, playing it, a change of speed) ends that wait. Off by default.
 *
 * @fires {CustomEvent<{ reason: 'error' | 'expires'; src: string }>} void-expire - The link needs replacing: it failed to load (`error`; a browser does not say whether it had expired) or is about to expire (`expires`, 30 seconds before the time in `expires`). Set a fresh `src` on the media element. At most once per `src`. Does not bubble.
 * @fires {CustomEvent<{ reason: 'trigger' | 'keyboard' | 'api' }>} void-open - The lightbox opened. Does not bubble.
 * @fires {CustomEvent<{ reason: 'escape' | 'outside' | 'close-button' | 'parent' | 'api' }>} void-close - The lightbox is closing. Cancelable when the user caused it (`escape`, `close-button`, or `outside`, a press beside the video). Does not bubble.
 * @fires {CustomEvent<{ reason: 'trigger' | 'keyboard' | 'api' | 'browse' }>} void-show - A lightbox shows this video now: it opened on it (the reason of its `void-open`), or the user browsed to it in a gallery (`browse`). Fires on the player shown, whichever element the lightbox was opened from. Does not bubble.
 * @fires {CustomEvent<{ reason: 'escape' | 'outside' | 'close-button' | 'parent' | 'api' | 'browse' }>} void-hide - The lightbox no longer shows this video (it is paused): the user browsed to another element (`browse`), or the lightbox closed (the reason of its `void-close`). Does not bubble.
 * @fires {CustomEvent<{ href: string }>} void-download - The Download link of the lightbox was pressed while it shows this video, before the browser follows it. `detail.href` is the link. Cancelable: cancel it to keep the browser from following the link and start the download yourself. Fires on the player shown, whichever element the lightbox was opened from. Does not bubble.
 */
export class VoidPlayer extends LightboxElement {
  /** @internal */
  static override lightboxParts: readonly LightboxPart[] = ['header', 'caption', 'content'];

  /** When the link in the media element's `src` stops working, as an ISO 8601 date-time with a zone (`2026-12-14T10:00:00Z`). */
  @property({ type: String, reflect: true }) expires = '';

  /** Seconds that Left Arrow and Right Arrow seek back and forward. Zero, a negative number or anything that is not a number turns the keys off (the browser's own seeking applies). */
  @property({ type: Number, attribute: 'seek-step' }) seekStep = 5;

  /** Show the video large over the page from a button at its top end. Not for `<audio>`. */
  @property({ type: Boolean, reflect: true }) lightbox = false;

  /** Name of the video: the expand button and the lightbox announce it. Without it, the `aria-label` or `title` of the `<video>`. */
  @property({ type: String, reflect: true }) label = '';

  /** What the browser's full screen of a `<video>` does: `native` (the browser's own), or `lightbox` (the lightbox opens instead, on devices with hover; touch devices keep the native one). */
  @property({ type: String, reflect: true }) fullscreen: 'native' | 'lightbox' = 'native';

  /** Take part in the page's Media Session (media keys, the operating system's media controls) while playing. */
  @property({ type: Boolean, reflect: true, attribute: 'media-session' }) mediaSession = false;

  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = playerKeys;

  private _media: HTMLMediaElement | null = null;
  /** The media element the listeners and the observer are on. */
  private _bound: HTMLMediaElement | null = null;
  // Where the listener is. Kept from the media events: once `src` changes, the element itself is back at 0 and paused.
  private _time = 0;
  private _playing = false;
  private _rate = 1;
  /** The new link has not reported its length yet: until then the element's own position means nothing. */
  private _restoring = false;
  /** A Tab key is being handled: a focus move in the same task is the keyboard's. */
  private _tabbing = false;
  /** The keyboard put the focus on the native controls: it stays there. */
  private _keyboardFocus = false;
  /** The document whose Tab keys are watched. */
  private _boundDoc: Document | null = null;
  /** The frame that waits for a press on the native controls to end before the focus is moved. */
  private _releaseFrame = 0;
  /** The task that moves the focus back once the press is over. */
  private _reclaimTimer: ReturnType<typeof setTimeout> | 0 = 0;
  /** The task that ends a Tab key's focus move. */
  private _tabTimer: ReturnType<typeof setTimeout> | 0 = 0;
  /** New media elements written inside. */
  private _observer: MutationObserver | null = null;
  /** Changed links and sizes of the media element, wherever it is (it may be lent to another element's lightbox). */
  private _mediaObserver: MutationObserver | null = null;
  /** The video whose full screen is redirected to the lightbox, and its document. */
  private _fsVideo: HTMLVideoElement | null = null;
  private _fsDoc: Document | null = null;
  /** `nofullscreen` in the video's `controlslist` was written by this player (not by the author). */
  private _addedNoFullscreen = false;
  /** The touch-device query, listened to while a full screen is redirected. */
  private _coarse: MediaQueryList | null = null;
  /** A redirect to the lightbox is being made. */
  private _redirecting = false;
  /** This player in the Media Session, while it takes part. */
  private _participant: MediaSessionParticipant | null = null;

  protected readonly _expiry = new ExpiryController(this, {
    src: () => this._src,
    expires: () => this.expires,
    fire: (reason: ExpireReason, src: string) => {
      this.dispatchEvent(new CustomEvent('void-expire', { bubbles: false, detail: { reason, src } }));
    },
  });

  private get _src(): string {
    const media = this._media;
    return media?.getAttribute('src') || media?.querySelector('source')?.getAttribute('src') || '';
  }

  private get _opens(): boolean {
    return this.lightbox || !!this.lightboxGroup;
  }

  /** A `<video>` written directly inside (or lent to a lightbox now): the one kind of media a lightbox shows. */
  private get _video(): HTMLVideoElement | null {
    const media = this._media;
    if (!(media instanceof HTMLVideoElement)) return null;
    return media.parentElement === this || this._projection.nodes('content').includes(media) ? media : null;
  }

  // ── What the lightbox needs ──

  protected override _isPart(name: LightboxPart, el: Element): boolean {
    return name === 'content' ? el.localName === 'video' : super._isPart(name, el);
  }

  protected override _trigger(): HTMLElement | null {
    return this.querySelector<HTMLElement>(':scope > .void-player-open');
  }

  protected override _showable(): boolean {
    return !!this._video;
  }

  protected override _name(): string {
    const media = this._media;
    return this.label.trim() || media?.getAttribute('aria-label')?.trim() || media?.getAttribute('title')?.trim() || '';
  }

  protected override _viewerName(): string {
    return msg(this, 'player.viewer');
  }

  /** A link to `src` gets a new tab, as the browser may play it instead of saving it. `download-src` is always saved. */
  protected override _download(): { href: string; saved: boolean } | null {
    const href = this.downloadSrc || this._src || this._media?.currentSrc || '';
    return href ? { href, saved: !!this.downloadSrc } : null;
  }

  protected override _downloadLabel(): string {
    return msg(this, 'player.download');
  }

  /**
   * Off the show (browsed away from, or the lightbox closed): nothing goes on playing where it cannot be seen. Paused
   * before the video is moved back: WebKit has no `Element.moveBefore`, and a video moved while it plays starts again
   * a moment after the move, also when it was paused in between. Held, as WebKit also undoes a pause made during a seek.
   */
  protected override _onLeave(): void {
    if (this._media) holdPause(this._media);
  }

  // ── The author's media element ──

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('keydown', this._onHostKeyDown, true);
    this.addEventListener('keydown', this._onSessionKey, true);
    this.addEventListener('pointerdown', this._onSessionPress, true);
    this._observer ??= new MutationObserver(() => this._adopt());
    this._observer.observe(this, { childList: true, subtree: true });
    this._adopt();
    this._bind();
    this._syncSession();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('keydown', this._onHostKeyDown, true);
    this.removeEventListener('keydown', this._onSessionKey, true);
    this.removeEventListener('pointerdown', this._onSessionPress, true);
    this._observer?.disconnect();
    this._unbind();
    this._syncSession();
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    if (changed.has('fullscreen')) this._syncFullscreen();
    if (changed.has('mediaSession')) this._syncSession();
    // A new label is the title the system's media controls show.
    else if (changed.has('label') && this._participant) mediaSessionCoordinator().sync();
  }

  private _findMedia(): HTMLMediaElement | null {
    const current = this._media;
    // Lent to a lightbox, or on show in this one: still this player's.
    if (current && this._projection.nodes('content').includes(current)) return current;
    return Array.from(this.querySelectorAll<HTMLMediaElement>('audio, video')).find((el) => !this._withinOwn(el, NOT_OWN)) ?? null;
  }

  /** Takes up the media element written inside, which may be playing (or have failed) already. */
  private _adopt(): void {
    const media = this._findMedia();
    if (media === this._media) return;
    this._media = media;
    if (this._participant) this._participant.resumable = false;
    this._restoring = false;
    this._time = media?.currentTime ?? 0;
    this._playing = !!media && !media.paused;
    this._rate = media?.playbackRate ?? 1;
    if (media?.error) this._expiry.failed();
    else if (media && !media.hasAttribute('src')) this._checkSources(media);
    this._expiry.schedule();
    if (this.isConnected) this._bind();
    this._ratio();
    if (this._participant) mediaSessionCoordinator().sync();
    this.requestUpdate();
  }

  // Media events do not bubble, and the element may be in another element's lightbox: they are heard on it.
  private static readonly _events = ['timeupdate', 'seeking', 'play', 'pause', 'ratechange', 'emptied', 'loadedmetadata', 'error', 'ended'] as const;
  // What a press on the native controls changes: after one, the focus goes back to the media element.
  private static readonly _controlEvents = ['play', 'pause', 'seeked', 'volumechange', 'ratechange'] as const;

  /** Listens to the media element itself, wherever it is. */
  private _bind(): void {
    const media = this._media;
    if (media === this._bound) return;
    this._unbind();
    if (!media) return;
    this._bound = media;
    // Capture: an error of a <source> is seen on the way down, and a key before the native controls.
    for (const type of VoidPlayer._events) media.addEventListener(type, this._onMedia, true);
    media.addEventListener('keydown', this._onMediaKeyDown, true);
    for (const type of VoidPlayer._controlEvents) media.addEventListener(type, this._onControl);
    media.addEventListener('focusin', this._onMediaFocusIn);
    media.addEventListener('focusout', this._onMediaFocusOut);
    this._boundDoc = media.ownerDocument;
    this._boundDoc.addEventListener('keydown', this._onDocumentKeyDown, true);
    this._mediaObserver ??= new MutationObserver(this._onMediaMutations);
    this._mediaObserver.observe(media, { subtree: true, attributes: true, attributeFilter: ['src', 'width', 'height'] });
    this._syncFullscreen();
  }

  private _unbind(): void {
    const media = this._bound;
    this._bound = null;
    this._mediaObserver?.disconnect();
    if (!media) return;
    for (const type of VoidPlayer._events) media.removeEventListener(type, this._onMedia, true);
    media.removeEventListener('keydown', this._onMediaKeyDown, true);
    for (const type of VoidPlayer._controlEvents) media.removeEventListener(type, this._onControl);
    media.removeEventListener('focusin', this._onMediaFocusIn);
    media.removeEventListener('focusout', this._onMediaFocusOut);
    this._boundDoc?.removeEventListener('keydown', this._onDocumentKeyDown, true);
    this._boundDoc = null;
    this._cancelReclaim();
    clearTimeout(this._tabTimer);
    this._tabTimer = 0;
    this._tabbing = false;
    this._keyboardFocus = false;
    this._syncFullscreen();
  }

  // ── Full screen as the lightbox ──

  /** Whether the browser's full screen of the video is to become the lightbox now. */
  private _redirects(): boolean {
    if (this.fullscreen !== 'lightbox' || !this._bound || this._bound !== this._video) return false;
    try {
      return !this.ownerDocument.defaultView?.matchMedia?.(COARSE).matches;
    } catch {
      return true;
    }
  }

  /** Puts the listeners and `nofullscreen` on the video while the full screen is redirected, and takes them off after. */
  private _syncFullscreen(): void {
    const video = this.fullscreen === 'lightbox' && this._bound instanceof HTMLVideoElement && this.isConnected ? this._bound : null;
    if (video !== this._fsVideo) {
      const last = this._fsVideo;
      if (last) {
        this._noFullscreen(last, false);
        for (const type of [...FULLSCREEN_EVENTS, 'webkitbeginfullscreen']) last.removeEventListener(type, this._onFullscreen);
        for (const type of FULLSCREEN_EVENTS) this._fsDoc?.removeEventListener(type, this._onFullscreen);
        this._coarse?.removeEventListener?.('change', this._onCoarse);
        this._coarse = null;
        this._fsDoc = null;
      }
      this._fsVideo = video;
      if (video) {
        for (const type of [...FULLSCREEN_EVENTS, 'webkitbeginfullscreen']) video.addEventListener(type, this._onFullscreen);
        this._fsDoc = video.ownerDocument;
        for (const type of FULLSCREEN_EVENTS) this._fsDoc.addEventListener(type, this._onFullscreen);
        try {
          this._coarse = this.ownerDocument.defaultView?.matchMedia?.(COARSE) ?? null;
        } catch {
          this._coarse = null;
        }
        this._coarse?.addEventListener?.('change', this._onCoarse);
      }
    }
    if (video) this._noFullscreen(video, this._redirects());
  }

  /** Adds or removes `nofullscreen` in `controlslist`, never touching a token the author wrote. */
  private _noFullscreen(video: HTMLVideoElement, on: boolean): void {
    const tokens = (video.getAttribute('controlslist') ?? '').split(/\s+/).filter(Boolean);
    const has = tokens.some((t) => t.toLowerCase() === 'nofullscreen');
    if (on && !has) {
      video.setAttribute('controlslist', [...tokens, 'nofullscreen'].join(' '));
      this._addedNoFullscreen = true;
    } else if (!on && this._addedNoFullscreen) {
      this._addedNoFullscreen = false;
      const rest = tokens.filter((t) => t.toLowerCase() !== 'nofullscreen');
      if (rest.length) video.setAttribute('controlslist', rest.join(' '));
      else video.removeAttribute('controlslist');
    }
  }

  private _onCoarse = (): void => {
    this._syncFullscreen();
  };

  /** The video entered the browser's full screen (an engine that ignores `nofullscreen`): left at once, and the lightbox opens. */
  private _onFullscreen = (e: Event): void => {
    const video = this._fsVideo;
    if (!video || !this._redirects()) return;
    const doc = video.ownerDocument as Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
    const element = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
    const entering =
      e.type === 'webkitbeginfullscreen' ||
      (!!element && (element === video || element.contains(video))) ||
      Boolean((video as HTMLVideoElement & { webkitDisplayingFullscreen?: boolean }).webkitDisplayingFullscreen);
    if (!entering) return;
    if (doc.fullscreenElement) doc.exitFullscreen?.()?.catch(() => {});
    try {
      doc.webkitExitFullscreen?.();
    } catch {
      // Not in this engine.
    }
    try {
      (video as HTMLVideoElement & { webkitExitFullscreen?: () => void }).webkitExitFullscreen?.();
    } catch {
      // Not in this engine.
    }
    if (this.open || this._redirecting) return;
    this._redirecting = true;
    try {
      this._overlay.requestOpen('trigger');
    } finally {
      queueMicrotask(() => (this._redirecting = false));
    }
  };

  // ── The Media Session ──

  /** Joins or leaves the page's Media Session as `media-session` and the connection say. */
  private _syncSession(): void {
    const on = this.mediaSession && this.isConnected;
    if (on && !this._participant) {
      this._participant = {
        sessionMedia: () => this._media,
        sessionTitle: () => this._name(),
        resumable: false,
      };
      mediaSessionCoordinator().join(this._participant);
    } else if (!on && this._participant) {
      const participant = this._participant;
      this._participant = null;
      mediaSessionCoordinator().leave(participant);
    }
  }

  /** What the media element did, for the session: anything the user does there ends a wait for the session's play. */
  private _sessionEvent(type: string): void {
    const participant = this._participant;
    if (!participant) return;
    const coordinator = mediaSessionCoordinator();
    if (coordinator.busy) return;
    const waited = participant.resumable;
    if (type === 'play' || type === 'seeking' || type === 'ended' || type === 'ratechange' || type === 'emptied') participant.resumable = false;
    if (waited !== participant.resumable || type === 'play' || type === 'pause' || type === 'ended') coordinator.sync();
  }

  private _endWait(): void {
    const participant = this._participant;
    if (!participant?.resumable) return;
    participant.resumable = false;
    mediaSessionCoordinator().sync();
  }

  private _onSessionKey = (e: KeyboardEvent): void => {
    if (!MODIFIERS.has(e.key)) this._endWait();
  };

  private _onSessionPress = (): void => {
    this._endWait();
  };

  // ── Focus on the native controls ──
  //
  // Chromium keeps the focus on the control pressed, inside the media element's own (closed) controls, and keeps
  // every key there to itself: not even a listener on the window hears it, so the arrows would no longer seek. A press
  // there is not seen either; what is seen is the focus arriving (`focusin`) and what the control changed (`play`,
  // `seeked`, ...). Tab and Shift+Tab are seen on the element they leave, in the same task as the focus moves.
  //
  // The focus is never moved while a press is still going on: the focus arrives on `mousedown`, before the control has
  // had its `mouseup` and `click`, and taking it away then can cost the control the click or the drag. A press is
  // known by `:active` on the media element, the one sign every engine gives (Chromium reports no pointer events from
  // its controls, or a `pointerdown` without its `pointerup`); the focus moves in the task after the press has ended.

  /** The focus is on one of the native controls, not on the media element itself. */
  private static _inControls(media: HTMLMediaElement): boolean {
    return media.matches(':focus-within') && !media.matches(':focus');
  }

  /** Whether the arrows seek at all: with `seek-step="0"` or both actions unbound, the browser's own keys apply. */
  private _seeks(): boolean {
    const step = Number(this.seekStep);
    return Number.isFinite(step) && step > 0 && isBound(this, ['seekBack', 'seekForward'], playerKeys);
  }

  /** Moves the focus from a native control the pointer pressed back to the media element. */
  private _reclaim(): void {
    const media = this._media;
    if (!media || this._tabbing || this._keyboardFocus || !VoidPlayer._inControls(media) || !this._seeks()) return;
    media.focus({ preventScroll: true });
  }

  /** A press is still going on on the media element or its controls. */
  private static _pressHeld(media: HTMLMediaElement): boolean {
    return media.matches(':active');
  }

  /** Moves the focus back once no press is going on any more, in a later task than the press's `click`. */
  private _scheduleReclaim(): void {
    const media = this._media;
    if (!media || this._releaseFrame || this._reclaimTimer) return;
    if (VoidPlayer._pressHeld(media)) {
      this._releaseFrame = requestAnimationFrame(() => {
        this._releaseFrame = 0;
        this._scheduleReclaim();
      });
      return;
    }
    this._reclaimTimer = setTimeout(() => {
      this._reclaimTimer = 0;
      const media = this._media;
      if (media && VoidPlayer._pressHeld(media)) this._scheduleReclaim();
      else this._reclaim();
    });
  }

  private _cancelReclaim(): void {
    cancelAnimationFrame(this._releaseFrame);
    clearTimeout(this._reclaimTimer);
    this._releaseFrame = 0;
    this._reclaimTimer = 0;
  }

  private _onDocumentKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'Tab') return;
    this._tabbing = true;
    // The focus has moved by the next task: if it is on the native controls now, the keyboard put it there.
    clearTimeout(this._tabTimer);
    this._tabTimer = setTimeout(() => {
      this._tabTimer = 0;
      this._tabbing = false;
      const media = this._media;
      if (media && VoidPlayer._inControls(media)) this._keyboardFocus = true;
    });
  };

  private _onMediaFocusIn = (): void => {
    if (this._tabbing) return;
    this._keyboardFocus = false;
    this._scheduleReclaim();
  };

  private _onMediaFocusOut = (e: FocusEvent): void => {
    const media = this._media;
    if (!media || !(e.relatedTarget instanceof Node) || !media.contains(e.relatedTarget)) this._keyboardFocus = false;
  };

  /** A control was used: the second press of one (pause after play) moves the focus inside without a `focusin`. */
  private _onControl = (e: Event): void => {
    if (e.target === this._media) this._scheduleReclaim();
  };

  /** The proportions of a video, for the room it takes on the page while the lightbox has it. */
  private _ratio(): void {
    const video = this._media instanceof HTMLVideoElement ? this._media : null;
    const width = Number(video?.getAttribute('width')) || video?.videoWidth || 0;
    const height = Number(video?.getAttribute('height')) || video?.videoHeight || 0;
    this.setHostStyle('--_void-player-ratio', width && height ? String(width / height) : null);
  }

  /**
   * Whether every `<source>` had failed before this element existed. That leaves no `error` on the media element, only
   * NETWORK_NO_SOURCE, which is also what it says for a moment while it chooses a source: so it is asked a moment later.
   */
  private _checkSources(media: HTMLMediaElement): void {
    const src = this._src;
    if (!src) return;
    setTimeout(() => {
      if (this.isConnected && this._media === media && this._src === src && media.networkState === 3) this._expiry.failed(src);
    }, 1000);
  }

  private _onMediaMutations = (records: MutationRecord[]): void => {
    const media = this._media;
    if (!media) return;
    const sources = records.filter((r) => r.attributeName === 'src').map((r) => r.target as Element);
    if (records.some((r) => r.target === media && r.attributeName !== 'src')) this._ratio();
    if (sources.includes(media)) {
      this._begin();
    } else if (!media.hasAttribute('src') && sources.some((el) => el.localName === 'source' && el.parentElement === media)) {
      // A browser does not look at a changed <source> until it is told to load again.
      this._begin();
      media.load();
    }
  };

  /** A new link is loading: hold the place until its length is known. */
  private _begin(): void {
    const media = this._media;
    if (!media) return;
    this._restoring = true;
    this._expiry.schedule();
    // With preload="none" nothing loads, and no length arrives, until something plays.
    if (this._playing && media.preload === 'none') this._play();
  }

  private _play(): void {
    // Refused when the page may not play by itself; the native controls then show it paused.
    this._media?.play()?.catch(() => {});
  }

  private _onMedia = (e: Event): void => {
    const media = this._media;
    if (!media) return;
    if (e.type === 'error') {
      // With <source>s each one that fails says so; the last one means nothing is left to try.
      const sources = media.querySelectorAll('source');
      if (e.target === media || e.target === sources[sources.length - 1]) this._expiry.failed();
      return;
    }
    if (e.target !== media) return;
    this._sessionEvent(e.type);
    switch (e.type) {
      case 'ended':
        break;
      case 'emptied':
        this._begin();
        break;
      case 'loadedmetadata':
        this._ratio();
        this._resume();
        break;
      case 'play':
        this._playing = true;
        break;
      case 'pause':
        this._playing = false;
        break;
      case 'ratechange':
        if (!this._restoring) this._rate = media.playbackRate;
        break;
      default:
        if (!this._restoring) this._time = media.currentTime;
    }
  };

  /** A key on the media element, wherever it is (on the page, or in a lightbox). */
  private _onMediaKeyDown = (e: KeyboardEvent): void => {
    if (e.target !== this._media) return;
    // A key that reaches the element is pressed on the element itself, not on its controls.
    if (e.key !== 'Tab' && e.key !== 'Shift') this._keyboardFocus = false;
    this._seek(e);
  };

  /**
   * A key on anything else inside the player. The buttons of its own lightbox are not the player's: there the arrows browse,
   * and a media element shown there has a listener of its own.
   */
  private _onHostKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (!target || target === this._media || this._withinOwn(target, '.void-lightbox-viewer')) return;
    if (target.isContentEditable || /^(input|textarea|select)$/i.test(target.localName)) return;
    this._seek(e);
  };

  /**
   * Seen on the way down, before the native controls: they would seek by their own step (it differs per browser), so the
   * key is cancelled. Propagation goes on: listeners further down and on the way up still see the key.
   */
  private _seek(e: KeyboardEvent): void {
    const media = this._media;
    if (!media) return;
    const action = actionFor(this, e, { seekBack: playerKeys.seekBack, seekForward: playerKeys.seekForward });
    if (action !== 'seekBack' && action !== 'seekForward') return;
    const step = Number(this.seekStep);
    if (!Number.isFinite(step) || step <= 0) return;
    e.preventDefault();
    // While a new link loads the element's own position means nothing: the place kept is the one to move.
    const from = this._restoring ? this._time : media.currentTime;
    let to = Math.max(0, from + (action === 'seekForward' ? step : -step));
    if (Number.isFinite(media.duration)) to = Math.min(to, media.duration);
    this._time = to;
    if (!this._restoring) media.currentTime = to;
  }

  private _resume(): void {
    const media = this._media;
    if (!media || !this._restoring) return;
    this._restoring = false;
    if (media.playbackRate !== this._rate) media.playbackRate = this._rate;
    if (this._time > 0) media.currentTime = Number.isFinite(media.duration) ? Math.min(this._time, media.duration) : this._time;
    if (this._playing) this._play();
  }

  /** About to lend the video to a lightbox: the frame keeps the room it takes now, so the page behind does not move. */
  protected override willUpdate(changed: Map<string, unknown>): void {
    super.willUpdate(changed);
    const video = this._video;
    if (!video || video.parentElement !== this || !this._onShow) return;
    const { width, height } = this.getBoundingClientRect();
    this.setHostStyle('--_void-player-lent-inline', width ? `${width}px` : null);
    this.setHostStyle('--_void-player-lent-block', height ? `${height}px` : null);
  }

  render() {
    return html`
      ${this._opens && this._video
        ? html`<button type="button" class="void-player-open" data-void-surface="media" aria-haspopup="dialog" aria-label=${msg(this, 'player.open', { label: this._name() })} @click=${this._press}></button>`
        : nothing}
      ${this._renderViewer()}
    `;
  }
}

if (!customElements.get('void-player')) {
  customElements.define('void-player', VoidPlayer);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-player': VoidPlayer;
  }
}
