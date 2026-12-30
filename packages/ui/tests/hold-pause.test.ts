// @vitest-environment happy-dom
// holdPause(): a pause that lasts when the engine takes it back, and ends as soon as someone really plays the element.
// In real browsers: tests/browser/specs/lightbox-pause.spec.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { holdPause } from '../src/hold-pause.js';

/** A playing video whose state the test drives. `engine()` starts it as WebKit does: past the element's `play()`. */
function video() {
  const el = document.createElement('video');
  const state = { paused: false, seeking: false };
  Object.defineProperty(el, 'paused', { get: () => state.paused });
  Object.defineProperty(el, 'seeking', { get: () => state.seeking });
  el.pause = vi.fn(() => void (state.paused = true));
  const engine = () => {
    state.paused = false;
    el.dispatchEvent(new Event('play'));
  };
  const played = vi.fn(async () => engine());
  el.play = played;
  document.body.append(el);
  return { el, state, engine, played };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('holdPause', () => {
  it('pauses, and pauses again each time the engine starts the element', () => {
    const { el, state, engine } = video();
    holdPause(el);
    expect(state.paused).toBe(true);
    engine();
    expect(state.paused).toBe(true);
    engine();
    expect(state.paused).toBe(true);
  });

  it('lasts as long as the seek takes, and a second more', () => {
    const { el, state, engine } = video();
    state.seeking = true;
    holdPause(el);
    vi.advanceTimersByTime(60_000);
    engine();
    expect(state.paused).toBe(true);
    state.seeking = false;
    el.dispatchEvent(new Event('seeked'));
    vi.advanceTimersByTime(999);
    engine();
    expect(state.paused).toBe(true);
    vi.advanceTimersByTime(1000);
    engine();
    expect(state.paused).toBe(false);
  });

  it('ends at a call of play(), and puts back the play() the element had', () => {
    const { el, state, played } = video();
    holdPause(el);
    holdPause(el);
    void el.play();
    expect(state.paused).toBe(false);
    expect(played).toHaveBeenCalledTimes(1);
    expect(el.play).toBe(played);
  });

  it.each(['pointerdown', 'keydown', 'emptied'])('ends at a %s on the element', (type) => {
    const { el, state, engine, played } = video();
    holdPause(el);
    el.dispatchEvent(new Event(type));
    engine();
    expect(state.paused).toBe(false);
    expect(el.play).toBe(played);
  });

  it('leaves a play started on the focused native controls alone', () => {
    const { el, state, engine } = video();
    holdPause(el);
    // happy-dom does not match these pseudo-classes; the browser spec has the real focus.
    el.matches = (selector: string) => selector.includes(':focus-within');
    engine();
    expect(state.paused).toBe(false);
  });

  it('watches nothing when the element was paused and did not seek', () => {
    const { el, state, engine, played } = video();
    state.paused = true;
    holdPause(el);
    expect(el.play).toBe(played);
    engine();
    expect(state.paused).toBe(false);
  });
});
