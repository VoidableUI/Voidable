// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import '../../src/components/player.js';
import '../../src/components/image.js';
import type { VoidPlayer } from '../../src/components/player.js';

afterEach(() => {
  document.body.innerHTML = '';
});

async function mount(html: string): Promise<VoidPlayer> {
  document.body.innerHTML = html;
  const el = document.body.querySelector('void-player') as VoidPlayer;
  await el.updateComplete;
  return el;
}

const button = (el: Element) => el.querySelector<HTMLButtonElement>(':scope > .void-player-open');

describe('VoidPlayer lightbox', () => {
  it('has no expand button and writes no lightbox-group without a lightbox', async () => {
    const el = await mount('<void-player><video controls src="/a.webm" width="16" height="9"></video></void-player>');
    expect(button(el)).toBeNull();
    expect(el.hasAttribute('lightbox-group')).toBe(false);
    expect(el.style.getPropertyValue('--_void-player-ratio')).toBe(String(16 / 9));
  });

  it('gives a video with lightbox a named expand button that opens a dialog; an audio gets none', async () => {
    const el = await mount('<void-player lightbox label="Clip"><video controls src="/a.webm"></video></void-player>');
    expect(button(el)?.getAttribute('aria-haspopup')).toBe('dialog');
    expect(button(el)?.getAttribute('aria-label')).toBe('Expand video: Clip');
    const audio = await mount('<void-player lightbox><audio controls src="/a.ogg"></audio></void-player>');
    expect(button(audio)).toBeNull();
  });

  it('moves its video, header and caption into its lightbox while open, and back to their places', async () => {
    const el = await mount(
      '<void-player lightbox label="Clip" download-src="/a.webm?save"><video id="v" controls src="/a.webm"></video><void-player-header id="h">Ada</void-player-header><void-player-caption id="c">Text</void-player-caption></void-player>',
    );
    const order = () => Array.from(el.children, (c) => c.id || c.className);
    const before = order().filter(Boolean);
    el.open = true;
    await el.updateComplete;
    await el.updateComplete;
    const dialog = el.querySelector('.void-lightbox-viewer')!;
    expect(dialog.getAttribute('aria-label')).toBe('Video viewer');
    expect(dialog.querySelector('.void-lightbox-viewer-content > #v')).not.toBeNull();
    expect(dialog.querySelector('.void-lightbox-viewer-header > #h')).not.toBeNull();
    expect(dialog.querySelector('.void-lightbox-viewer-caption > #c')).not.toBeNull();
    const link = dialog.querySelector('.void-lightbox-viewer-download')!;
    expect([link.getAttribute('href'), link.getAttribute('aria-label')]).toEqual(['/a.webm?save', 'Download video']);
    el.open = false;
    await el.updateComplete;
    await el.updateComplete;
    expect(order().filter(Boolean).slice(0, 3)).toEqual(before.slice(0, 3));
  });

  it('joins a gallery of images by lightbox-group, but an audio player does not', async () => {
    document.body.innerHTML = `
      <void-image id="i" lightbox-group="g"><img src="/a.png" width="10" height="10" alt="A"></void-image>
      <void-player id="p" lightbox-group="g"><video controls src="/a.webm"></video></void-player>
      <void-player id="s" lightbox-group="g"><audio controls src="/a.ogg"></audio></void-player>`;
    const image = document.getElementById('i') as HTMLElement & { open: boolean; updateComplete: Promise<boolean> };
    await image.updateComplete;
    image.open = true;
    await image.updateComplete;
    expect(image.querySelector('.void-lightbox-viewer-count')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('1 / 2');
  });
});

// ── fullscreen="lightbox" ──

function stubCoarse(coarse: boolean): { set(v: boolean): void; restore(): void } {
  const listeners = new Set<() => void>();
  let matches = coarse;
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    get matches() {
      return query.includes('pointer: coarse') ? matches : false;
    },
    media: query,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  })) as unknown as typeof window.matchMedia;
  return {
    set(v) {
      matches = v;
      for (const fn of listeners) fn();
    },
    restore() {
      window.matchMedia = original;
    },
  };
}

describe('VoidPlayer fullscreen="lightbox"', () => {
  it('adds nofullscreen beside the author\'s tokens on a desktop, and takes back only its own', async () => {
    const mq = stubCoarse(false);
    try {
      const el = await mount('<void-player fullscreen="lightbox"><video controls controlslist="nodownload" src="/a.webm"></video></void-player>');
      const video = el.querySelector('video')!;
      expect(video.getAttribute('controlslist')).toBe('nodownload nofullscreen');
      el.fullscreen = 'native';
      await el.updateComplete;
      expect(video.getAttribute('controlslist')).toBe('nodownload');
      el.fullscreen = 'lightbox';
      await el.updateComplete;
      expect(video.getAttribute('controlslist')).toBe('nodownload nofullscreen');
      el.remove();
      expect(video.getAttribute('controlslist')).toBe('nodownload');
    } finally {
      mq.restore();
    }
  });

  it('never removes a nofullscreen the author wrote, and leaves an audio alone', async () => {
    const mq = stubCoarse(false);
    try {
      const el = await mount('<void-player fullscreen="lightbox"><video controls controlslist="nofullscreen" src="/a.webm"></video></void-player>');
      const video = el.querySelector('video')!;
      el.fullscreen = 'native';
      await el.updateComplete;
      expect(video.getAttribute('controlslist')).toBe('nofullscreen');
      const audio = await mount('<void-player fullscreen="lightbox"><audio controls src="/a.ogg"></audio></void-player>');
      expect(audio.querySelector('audio')!.hasAttribute('controlslist')).toBe(false);
    } finally {
      mq.restore();
    }
  });

  it('keeps the native full screen on a touch device without hover, and follows a change of input', async () => {
    const mq = stubCoarse(true);
    try {
      const el = await mount('<void-player fullscreen="lightbox"><video controls src="/a.webm"></video></void-player>');
      const video = el.querySelector('video')!;
      expect(video.hasAttribute('controlslist')).toBe(false);
      video.dispatchEvent(new Event('webkitbeginfullscreen'));
      expect(el.open).toBe(false);
      mq.set(false);
      expect(video.getAttribute('controlslist')).toBe('nofullscreen');
      mq.set(true);
      expect(video.hasAttribute('controlslist')).toBe(false);
    } finally {
      mq.restore();
    }
  });

  it('leaves a native full screen it enters anyway and opens the lightbox once, with void-open and void-show', async () => {
    const mq = stubCoarse(false);
    try {
      const el = await mount('<void-player fullscreen="lightbox" label="Clip"><video controls src="/a.webm"></video></void-player>');
      const video = el.querySelector('video')! as HTMLVideoElement & { webkitExitFullscreen?: () => void };
      let exits = 0;
      video.webkitExitFullscreen = () => exits++;
      const log: string[] = [];
      for (const type of ['void-open', 'void-show']) el.addEventListener(type, (e) => log.push(`${type}:${(e as CustomEvent).detail.reason}`));
      video.dispatchEvent(new Event('webkitbeginfullscreen'));
      video.dispatchEvent(new Event('webkitbeginfullscreen'));
      expect(exits).toBe(2);
      expect(el.open).toBe(true);
      await el.updateComplete;
      await new Promise((r) => setTimeout(r));
      expect(log.filter((l) => l.startsWith('void-open'))).toEqual(['void-open:trigger']);
      expect(log).toContain('void-show:trigger');
    } finally {
      mq.restore();
    }
  });

  it('does nothing with fullscreen="native"', async () => {
    const el = await mount('<void-player><video controls src="/a.webm"></video></void-player>');
    const video = el.querySelector('video')!;
    expect(el.fullscreen).toBe('native');
    video.dispatchEvent(new Event('webkitbeginfullscreen'));
    expect(el.open).toBe(false);
    expect(video.hasAttribute('controlslist')).toBe(false);
  });
});

// ── media-session ──

interface FakeSession {
  handlers: Record<string, (() => void) | null>;
  playbackState: string;
  metadata: { title: string } | null;
}

function stubSession(): { ms: FakeSession; restore(): void } {
  const ms: FakeSession = { handlers: {}, playbackState: 'none', metadata: null };
  const session = { ...ms, setActionHandler: (a: string, fn: (() => void) | null) => (ms.handlers[a] = fn) };
  Object.defineProperty(session, 'playbackState', { get: () => ms.playbackState, set: (v) => (ms.playbackState = v) });
  Object.defineProperty(session, 'metadata', { get: () => ms.metadata, set: (v) => (ms.metadata = v) });
  Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: session });
  const g = globalThis as { MediaMetadata?: unknown };
  const hadMeta = 'MediaMetadata' in g;
  if (!hadMeta) g.MediaMetadata = class { title: string; constructor(init: { title: string }) { this.title = init.title; } };
  return {
    ms,
    restore() {
      delete (navigator as { mediaSession?: unknown }).mediaSession;
      if (!hadMeta) delete g.MediaMetadata;
    },
  };
}

/** A media element whose playing the test drives: `play()` and `pause()` change `paused` and fire their events. */
function drive(media: HTMLMediaElement): void {
  let paused = true;
  let ended = false;
  Object.defineProperty(media, 'paused', { configurable: true, get: () => paused });
  Object.defineProperty(media, 'ended', { configurable: true, get: () => ended });
  media.play = () => {
    paused = false;
    ended = false;
    queueMicrotask(() => media.dispatchEvent(new Event('play')));
    return Promise.resolve();
  };
  media.pause = () => {
    if (paused) return;
    paused = true;
    queueMicrotask(() => media.dispatchEvent(new Event('pause')));
  };
  (media as HTMLMediaElement & { end(): void }).end = () => {
    paused = true;
    ended = true;
    media.dispatchEvent(new Event('pause'));
    media.dispatchEvent(new Event('ended'));
  };
}

const tick = () => new Promise((r) => setTimeout(r));

describe('VoidPlayer media-session', () => {
  let stub: ReturnType<typeof stubSession>;
  afterEach(() => {
    // Players leave the session while their stub is still the page's.
    document.body.innerHTML = '';
    stub.restore();
  });

  async function players(html: string): Promise<HTMLMediaElement[]> {
    stub = stubSession();
    document.body.innerHTML = html;
    const all = Array.from(document.querySelectorAll('void-player')) as VoidPlayer[];
    await Promise.all(all.map((p) => p.updateComplete));
    const media = all.map((p) => p.querySelector('audio, video') as HTMLMediaElement);
    media.forEach(drive);
    return media;
  }

  const released = (ms: FakeSession) => {
    expect(ms.playbackState).toBe('none');
    expect(ms.metadata).toBeNull();
    for (const a of ['play', 'pause', 'stop']) expect(ms.handlers[a]).toBeNull();
  };

  it('claims nothing until a player plays, and nothing without media-session', async () => {
    const [a, b] = await players('<void-player id="a" media-session label="Song"><audio controls src="/a.ogg"></audio></void-player><void-player id="b"><audio controls src="/b.ogg"></audio></void-player>');
    expect(stub.ms.playbackState).toBe('none');
    expect(stub.ms.handlers.play).toBeUndefined();
    await b.play();
    await tick();
    expect(stub.ms.handlers.play).toBeUndefined();
    await a.play();
    await tick();
    expect(stub.ms.playbackState).toBe('playing');
    expect(stub.ms.metadata?.title).toBe('Song');
    expect(typeof stub.ms.handlers.pause).toBe('function');
  });

  it('a new label updates the metadata while it plays', async () => {
    const [a] = await players('<void-player media-session label="Song"><audio controls src="/a.ogg"></audio></void-player>');
    await a.play();
    await tick();
    expect(stub.ms.metadata?.title).toBe('Song');
    const el = document.querySelector('void-player') as VoidPlayer;
    el.label = 'Next song';
    await el.updateComplete;
    expect(stub.ms.metadata?.title).toBe('Next song');
  });

  it('external pause makes it resumable, a second pause keeps that, external play resumes it', async () => {
    const [a] = await players('<void-player media-session label="Song"><audio controls src="/a.ogg"></audio></void-player>');
    await a.play();
    await tick();
    stub.ms.handlers.pause!();
    await tick();
    expect(a.paused).toBe(true);
    expect(stub.ms.playbackState).toBe('paused');
    stub.ms.handlers.pause!();
    await tick();
    expect(stub.ms.playbackState).toBe('paused');
    stub.ms.handlers.play!();
    await tick();
    expect(a.paused).toBe(false);
    expect(stub.ms.playbackState).toBe('playing');
  });

  it('a modifier key alone keeps the wait; another key, a press, seeking or ended end it and release the session', async () => {
    for (const end of ['key', 'press', 'seeking', 'ended'] as const) {
      const [a] = await players('<void-player media-session label="Song"><audio controls src="/a.ogg"></audio></void-player>');
      const host = document.querySelector('void-player')!;
      await a.play();
      await tick();
      stub.ms.handlers.pause!();
      await tick();
      for (const key of ['Shift', 'Control', 'Alt', 'Meta', 'AltGraph']) host.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      expect(stub.ms.playbackState).toBe('paused');
      if (end === 'key') a.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true }));
      else if (end === 'press') a.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      else if (end === 'seeking') a.dispatchEvent(new Event('seeking'));
      else (a as HTMLMediaElement & { end(): void }).end();
      await tick();
      released(stub.ms);
      stub.restore();
    }
    stub = stubSession();
  });

  it('a user pause, an external stop, removing media-session or disconnecting release the session', async () => {
    for (const end of ['pause', 'stop', 'attribute', 'disconnect'] as const) {
      const [a] = await players('<void-player media-session label="Song"><audio controls src="/a.ogg"></audio></void-player>');
      const host = document.querySelector('void-player') as VoidPlayer;
      await a.play();
      await tick();
      if (end === 'stop') {
        stub.ms.handlers.pause!();
        await tick();
      }
      if (end === 'pause') a.pause();
      else if (end === 'stop') stub.ms.handlers.stop!();
      else if (end === 'attribute') host.removeAttribute('media-session');
      else host.remove();
      await host.updateComplete;
      await tick();
      released(stub.ms);
      if (end === 'stop') {
        stub.ms.handlers.play = null;
      }
      stub.restore();
    }
    stub = stubSession();
  });

  it('hands over between players: the session stays while one still plays, and names the one playing', async () => {
    const [a, b] = await players(
      '<void-player media-session label="First"><audio controls src="/a.ogg"></audio></void-player><void-player media-session label="Second"><audio controls src="/b.ogg"></audio></void-player>',
    );
    await a.play();
    await tick();
    await b.play();
    await tick();
    a.pause();
    await tick();
    expect(stub.ms.playbackState).toBe('playing');
    expect(stub.ms.metadata?.title).toBe('Second');
    stub.ms.handlers.pause!();
    await tick();
    expect([a.paused, b.paused]).toEqual([true, true]);
    stub.ms.handlers.play!();
    await tick();
    // Only the one the session paused goes on.
    expect([a.paused, b.paused]).toEqual([true, false]);
    b.pause();
    await tick();
    released(stub.ms);
  });
});
