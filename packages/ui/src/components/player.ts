import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { ExpiryController, type ExpireReason } from '../expiry.js';
import { actionFor, keysConverter, type KeyOverrides } from '../keys.js';
import { playerKeys } from '../keymaps/player.js';

/**
 * Frame around a native `<audio controls>` or `<video controls>` that keeps the place when its link is replaced.
 *
 * Write the media element inside, with its own `src`, `controls`, `preload` and, for a video, `width`, `height`,
 * `poster` and `<track>`s. The controls are the browser's. When `src` changes, the new link goes on from the same
 * position, playing if it was playing and paused if it was not: that is what a signed link that expires needs. For a
 * different recording, write a new element (in a keyed list, give it a new key).
 *
 * Left Arrow and Right Arrow seek back and forward by `seek-step` seconds (5 by default) in every browser, in place of
 * each browser's own step, while the focus is on the media element or anything else inside the player but a text field.
 *
 * @fires {CustomEvent<{ reason: 'error' | 'expires'; src: string }>} void-expire - The link needs replacing: it failed to load (`error`; a browser does not say whether it had expired) or is about to expire (`expires`, 30 seconds before the time in `expires`). Set a fresh `src` on the media element. At most once per `src`. Does not bubble.
 */
export class VoidPlayer extends VoidElement {
  /** When the link in the media element's `src` stops working, as an ISO 8601 date-time with a zone (`2026-12-14T10:00:00Z`). */
  @property({ type: String, reflect: true }) expires = '';

  /** Seconds that Left Arrow and Right Arrow seek back and forward. Zero, a negative number or anything that is not a number turns the keys off (the browser's own seeking applies). */
  @property({ type: Number, attribute: 'seek-step' }) seekStep = 5;

  /** Rebind or unbind key actions: JSON mapping an action to a key, a list of keys, or null. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = playerKeys;

  private _media: HTMLMediaElement | null = null;
  // Where the listener is. Kept from the media events: once `src` changes, the element itself is back at 0 and paused.
  private _time = 0;
  private _playing = false;
  private _rate = 1;
  /** The new link has not reported its length yet: until then the element's own position means nothing. */
  private _restoring = false;
  private _observer: MutationObserver | null = null;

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

  // Media events do not bubble; they are seen on the way down.
  private static readonly _events = ['timeupdate', 'seeking', 'play', 'pause', 'ratechange', 'emptied', 'loadedmetadata', 'error'] as const;

  override connectedCallback(): void {
    super.connectedCallback();
    for (const type of VoidPlayer._events) this.addEventListener(type, this._onMedia, true);
    this.addEventListener('keydown', this._onKeyDown, true);
    this._observer ??= new MutationObserver(this._onMutations);
    this._observer.observe(this, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
    this._adopt();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    for (const type of VoidPlayer._events) this.removeEventListener(type, this._onMedia, true);
    this.removeEventListener('keydown', this._onKeyDown, true);
    this._observer?.disconnect();
  }

  /** Takes up the media element written inside, which may be playing (or have failed) already. */
  private _adopt(): void {
    const media = this.querySelector<HTMLMediaElement>('audio, video');
    if (media === this._media) return;
    this._media = media;
    this._restoring = false;
    this._time = media?.currentTime ?? 0;
    this._playing = !!media && !media.paused;
    this._rate = media?.playbackRate ?? 1;
    if (media?.error) this._expiry.failed();
    else if (media && !media.hasAttribute('src')) this._checkSources(media);
    this._expiry.schedule();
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

  private _onMutations = (records: MutationRecord[]): void => {
    this._adopt();
    const media = this._media;
    if (!media) return;
    const changed = records.filter((r) => r.type === 'attributes').map((r) => r.target as Element);
    if (changed.includes(media)) {
      this._begin();
    } else if (!media.hasAttribute('src') && changed.some((el) => el.localName === 'source' && el.parentElement === media)) {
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
    switch (e.type) {
      case 'emptied':
        this._begin();
        break;
      case 'loadedmetadata':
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

  /**
   * Seen on the way down, before the native controls: they would seek by their own step (it differs per browser), so the
   * key is cancelled. Propagation goes on: listeners further down and on the way up still see the key.
   */
  private _onKeyDown = (e: KeyboardEvent): void => {
    const media = this._media;
    if (!media) return;
    const target = e.target as HTMLElement | null;
    if (target && target !== media && (target.isContentEditable || /^(input|textarea|select)$/i.test(target.localName))) return;
    const action = actionFor(this, e, playerKeys);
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
  };

  private _resume(): void {
    const media = this._media;
    if (!media || !this._restoring) return;
    this._restoring = false;
    if (media.playbackRate !== this._rate) media.playbackRate = this._rate;
    if (this._time > 0) media.currentTime = Number.isFinite(media.duration) ? Math.min(this._time, media.duration) : this._time;
    if (this._playing) this._play();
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
