/**
 * The page's Media Session (`navigator.mediaSession`: the play and pause keys of the keyboard, headsets, the
 * operating system's media controls), shared by every `<void-player media-session>` of the window.
 *
 * The session is claimed only while a participating player plays, or waits to go on after a pause that came from the
 * session itself (`resumable`), and handed back (handlers removed, metadata cleared, `playbackState = 'none'`) as soon as
 * none does, so the session goes back to whatever else in the page or the operating system wants it.
 *
 * Module Federation: the coordinator lives on `globalThis` under a registered symbol, so two copies of the library in
 * one page share it; the module itself keeps no state.
 */

/** What the coordinator needs of a player. */
export interface MediaSessionParticipant {
  /** The media element, wherever it is now (it may be lent to a lightbox). */
  sessionMedia(): HTMLMediaElement | null;
  /** The title the operating system shows; empty for none. */
  sessionTitle(): string;
  /** Paused by the session's `pause`: the session's `play` resumes it. */
  resumable: boolean;
}

const KEY = Symbol.for('@voidable/ui:media-session');

type Action = 'play' | 'pause' | 'stop';
const ACTIONS: readonly Action[] = ['play', 'pause', 'stop'];

function session(): MediaSession | null {
  try {
    return typeof navigator !== 'undefined' && navigator.mediaSession ? navigator.mediaSession : null;
  } catch {
    return null;
  }
}

const playing = (media: HTMLMediaElement | null): media is HTMLMediaElement => !!media && media.isConnected && !media.paused && !media.ended;

class MediaSessionCoordinator {
  private readonly _participants = new Set<MediaSessionParticipant>();
  private _claimed = false;
  private _title: string | null = null;
  /** A batch of the session's own actions is pausing or playing elements: their events wait for its end. */
  private _batch = false;

  get busy(): boolean {
    return this._batch;
  }

  join(p: MediaSessionParticipant): void {
    this._participants.add(p);
    this.sync();
  }

  leave(p: MediaSessionParticipant): void {
    p.resumable = false;
    if (!this._participants.delete(p)) return;
    this.sync();
  }

  /** Claims, updates or hands back the session for what the participants do now. */
  sync(): void {
    if (this._batch) return;
    const all = Array.from(this._participants);
    const active = all.filter((p) => playing(p.sessionMedia()));
    const waiting = all.filter((p) => p.resumable && !playing(p.sessionMedia()));
    if (!active.length && !waiting.length) {
      this._release();
      return;
    }
    const ms = session();
    if (!ms) return;
    if (!this._claimed) {
      this._claimed = true;
      for (const action of ACTIONS) {
        try {
          ms.setActionHandler(action, this._handlers[action]);
        } catch {
          // An action the browser does not know.
        }
      }
    }
    try {
      ms.playbackState = active.length ? 'playing' : 'paused';
    } catch {
      // Read-only or missing in this browser.
    }
    const title = (active[0] ?? waiting[0]).sessionTitle().trim();
    if (title === (this._title ?? '')) return;
    try {
      if (title && typeof MediaMetadata !== 'undefined') {
        ms.metadata = new MediaMetadata({ title });
        this._title = title;
      } else if (this._title !== null) {
        ms.metadata = null;
        this._title = null;
      }
    } catch {
      // No metadata in this browser.
    }
  }

  private _release(): void {
    if (!this._claimed) return;
    this._claimed = false;
    const ms = session();
    if (!ms) return;
    for (const action of ACTIONS) {
      try {
        ms.setActionHandler(action, null);
      } catch {
        // An action the browser does not know.
      }
    }
    if (this._title !== null) {
      this._title = null;
      try {
        ms.metadata = null;
      } catch {
        // No metadata in this browser.
      }
    }
    try {
      ms.playbackState = 'none';
    } catch {
      // Read-only or missing in this browser.
    }
  }

  /** Runs `fn` with the elements' own events held back, then syncs once. */
  private _run(fn: () => void): void {
    this._batch = true;
    try {
      fn();
    } finally {
      this._batch = false;
    }
    this.sync();
  }

  private readonly _handlers: Record<Action, () => void> = {
    pause: () =>
      this._run(() => {
        for (const p of this._participants) {
          const media = p.sessionMedia();
          if (!playing(media)) continue;
          p.resumable = true;
          media.pause();
        }
      }),
    stop: () =>
      this._run(() => {
        for (const p of this._participants) {
          const media = p.sessionMedia();
          if (!playing(media) && !p.resumable) continue;
          p.resumable = false;
          media?.pause();
        }
      }),
    play: () =>
      this._run(() => {
        for (const p of this._participants) {
          const media = p.sessionMedia();
          if (!p.resumable || !media || !media.isConnected || !media.paused || media.ended) continue;
          // Refused (the page may not play by itself): the session shows what is true then.
          media.play()?.catch(() => this.sync());
        }
      }),
  };
}

/** The window's coordinator, created on first use. */
export function mediaSessionCoordinator(): MediaSessionCoordinator {
  const g = globalThis as { [KEY]?: MediaSessionCoordinator };
  return (g[KEY] ??= new MediaSessionCoordinator());
}

export type { MediaSessionCoordinator };
