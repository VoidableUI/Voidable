import type { ReactiveController, ReactiveControllerHost } from 'lit';

/** Why a link needs replacing: it failed to load, or the time in `expires` is near. */
export type ExpireReason = 'error' | 'expires';

/** How long before `expires` the host is asked for a new link. */
const LEAD_MS = 30_000;
/** The longest delay `setTimeout` takes; a later time is reached in steps. */
const MAX_DELAY = 2 ** 31 - 1;

export interface ExpiryOptions {
  /** The link in use now, or an empty string for none. */
  src: () => string;
  /** The `expires` attribute: a date-time, or an empty string. */
  expires: () => string;
  /** Asks the application for a new link. */
  fire: (reason: ExpireReason, src: string) => void;
}

/**
 * When to ask for a fresh signed link (`void-expire`): once per link, whichever comes first of a failed load
 * ({@link failed}) and half a minute before `expires`. A value of `expires` asks once too, so an application that
 * replaces the link before (or without) its `expires` is not asked again at once for the link it has just set.
 */
export class ExpiryController implements ReactiveController {
  private _timer: ReturnType<typeof setTimeout> | null = null;
  private _askedSrc: string | null = null;
  private _askedExpires: string | null = null;

  constructor(
    private readonly _host: ReactiveControllerHost & HTMLElement,
    private readonly _o: ExpiryOptions,
  ) {
    _host.addController(this);
  }

  hostConnected(): void {
    this.schedule();
  }

  hostUpdated(): void {
    this.schedule();
  }

  hostDisconnected(): void {
    this._stop();
  }

  private _stop(): void {
    if (this._timer !== null) clearTimeout(this._timer);
    this._timer = null;
  }

  /** The link in use failed to load. */
  failed(src = this._o.src()): void {
    if (!src || src === this._askedSrc) return;
    this._askedSrc = src;
    this._stop();
    this._o.fire('error', src);
  }

  /** Sets the timer for the link and time in force now. */
  schedule(): void {
    this._stop();
    const src = this._o.src();
    const expires = this._o.expires();
    if (!src || !expires || src === this._askedSrc || expires === this._askedExpires || !this._host.isConnected) return;
    const at = Date.parse(expires);
    if (Number.isNaN(at)) return;
    const wait = Math.max(0, at - LEAD_MS - Date.now());
    this._timer = setTimeout(() => {
      this._timer = null;
      if (wait > MAX_DELAY) return this.schedule();
      this._askedSrc = src;
      this._askedExpires = expires;
      this._o.fire('expires', src);
    }, Math.min(wait, MAX_DELAY));
  }
}
