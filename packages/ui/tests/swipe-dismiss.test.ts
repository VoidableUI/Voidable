// The release decision of attachSwipeDismiss, with explicit event timestamps: frame times decide what a flick is, and
// a real browser's frames cannot be chosen. The gesture in real engines is tests/browser/specs/swipe-dismiss.spec.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attachSwipeDismiss, type SwipeDismissSide } from '../src/swipe-dismiss.js';

/** Extent of the surface in px: the distance threshold (0.35) is at 140. */
const EXTENT = 400;

let el: HTMLElement;
let detach: (() => void) | undefined;

beforeEach(() => {
  el = document.createElement('div');
  document.body.append(el);
  el.getBoundingClientRect = () => new DOMRect(0, 0, EXTENT, EXTENT);
});

afterEach(() => {
  detach?.();
  detach = undefined;
  el.remove();
});

function send(type: string, t: number, x: number, y: number, target: Element = el) {
  const touch = { identifier: 1, target, clientX: x, clientY: y };
  const e = new Event(type, { bubbles: true, cancelable: true, composed: true });
  Object.defineProperties(e, {
    timeStamp: { value: t },
    touches: { value: type === 'touchend' ? [] : [touch] },
    changedTouches: { value: [touch] },
  });
  target.dispatchEvent(e);
}

/** Plays `[time, offset toward the edge]` moves after a touch-down at time 0, lifts at `lift`; true when dismissed. */
function dismissed(moves: Array<[number, number]>, lift: number, side: SwipeDismissSide = 'right'): boolean {
  const onDismiss = vi.fn();
  detach?.();
  detach = attachSwipeDismiss(el, { side, onDismiss });
  const at = (d: number): [number, number] =>
    side === 'right' ? [500 + d, 500] : side === 'left' ? [500 - d, 500] : side === 'bottom' ? [500, 500 + d] : [500, 500 - d];
  send('touchstart', 0, ...at(0));
  for (const [t, d] of moves) send('touchmove', t, ...at(d));
  send('touchend', lift, ...at(moves[moves.length - 1][1]));
  return onDismiss.mock.calls.length > 0;
}

/** The offsets one frame of `ms` apart, lifted one frame after the last. */
const frames = (ms: number, offsets: number[], side?: SwipeDismissSide) =>
  dismissed(offsets.map((d, i) => [(i + 1) * ms, d]), (offsets.length + 1) * ms, side);

describe('attachSwipeDismiss release', () => {
  const BACK = [15, 30, 45, 60, 70, 40];

  for (const ms of [8, 14, 17]) {
    it(`stays open when the finger comes back before lifting (${ms} ms frames)`, () => {
      expect(frames(ms, BACK)).toBe(false);
    });
  }

  for (const side of ['left', 'top', 'bottom'] as const) {
    it(`stays open when the finger comes back before lifting (side ${side})`, () => {
      expect(frames(8, BACK, side)).toBe(false);
      expect(frames(8, [20, 40, 60], side), 'a flick the same way dismisses').toBe(true);
    });
  }

  it('stays open when the finger comes back in catch-up frames after a stall', () => {
    const start = 150;
    expect(dismissed(BACK.map((d, i) => [start + i * 4, d]), start + BACK.length * 4)).toBe(false);
  });

  it('stays open when the finger comes back slowly, a pixel or two per move', () => {
    expect(frames(8, [30, 60, 90, 88, 86, 84, 82])).toBe(false);
  });

  it('dismisses a flick', () => {
    expect(frames(16, [20, 40, 60])).toBe(true);
  });

  it('dismisses a flick of one move between start and end', () => {
    expect(dismissed([[30, 60]], 40)).toBe(true);
  });

  it('dismisses a flick whose end jitters back a pixel or two', () => {
    expect(frames(16, [20, 40, 60, 59])).toBe(true);
    expect(frames(16, [20, 40, 60, 59, 58])).toBe(true);
  });

  it('dismisses a flick that follows a return', () => {
    expect(frames(16, [40, 20, 50, 90])).toBe(true);
  });

  it('stays open when the finger stops before lifting', () => {
    expect(dismissed([[16, 20], [32, 40], [48, 60]], 250)).toBe(false);
  });

  it('stays open when a finger that stopped twitches as it lifts', () => {
    expect(dismissed([[16, 20], [32, 40], [48, 60], [246, 60], [250, 63]], 252)).toBe(false);
  });

  it('dismisses past the distance threshold even when the finger came back a little', () => {
    expect(frames(16, [100, 200, 180])).toBe(true);
    expect(frames(16, [100, 200, 130]), 'back below the threshold').toBe(false);
  });
});

describe('attachSwipeDismiss to either side', () => {
  const drag = (moves: number[], options: { maxDistance?: number } = {}, hold = 300) => {
    const onDismiss = vi.fn();
    const offsets: number[] = [];
    detach?.();
    detach = attachSwipeDismiss(el, { side: 'horizontal', onDismiss, onProgress: (p, o) => p !== null && offsets.push(o), ...options });
    send('touchstart', 0, 500, 500);
    moves.forEach((d, i) => send('touchmove', (i + 1) * 16, 500 + d, 500));
    send('touchend', moves.length * 16 + hold, 500 + moves[moves.length - 1], 500);
    return { dismissed: onDismiss.mock.calls.length, offsets };
  };

  it('goes the way the drag starts, with a signed offset', () => {
    expect(drag([50, 150])).toEqual({ dismissed: 1, offsets: [50, 150] });
    expect(drag([-50, -150])).toEqual({ dismissed: 1, offsets: [-50, -150] });
  });

  it('does not turn round: back past the start is no travel', () => {
    expect(drag([50, -200])).toEqual({ dismissed: 0, offsets: [50, expect.closeTo(0)] });
  });

  it('maxDistance caps the distance threshold, and only lowers it', () => {
    expect(drag([50, 80]).dismissed).toBe(0);
    expect(drag([50, 80], { maxDistance: 72 }).dismissed).toBe(1);
    expect(drag([50, 71], { maxDistance: 72 }).dismissed).toBe(0);
    expect(drag([50, 150], { maxDistance: 1000 }).dismissed).toBe(1);
  });

  it('leaves the drag to an element inside it that takes it', () => {
    const outer = vi.fn();
    const detachOuter = attachSwipeDismiss(document.body, { side: 'right', onDismiss: outer, maxDistance: 72 });
    try {
      expect(drag([50, 150]).dismissed).toBe(1);
      expect(outer).not.toHaveBeenCalled();
      detach?.();
      detach = undefined;
      send('touchstart', 0, 500, 500);
      send('touchmove', 16, 650, 500);
      send('touchend', 32, 650, 500);
      expect(outer).toHaveBeenCalledTimes(1);
    } finally {
      detachOuter();
    }
  });
});

describe('attachSwipeDismiss edges', () => {
  const drag = (from: Element, dx: number) => {
    send('touchstart', 0, 500, 500, from);
    for (let i = 1; i <= 5; i++) send('touchmove', i * 100, 500 + (dx * i) / 5, 500, from);
    send('touchend', 700, 500 + dx, 500, from);
  };

  it('says which edge it went to, and leaves an edge that is not accepted alone', () => {
    const onDismiss = vi.fn();
    const onProgress = vi.fn();
    detach = attachSwipeDismiss(el, { side: 'horizontal', onDismiss, onProgress, accepts: edge => edge === 'left' });
    drag(el, 200);
    expect(onProgress).not.toHaveBeenCalled();
    drag(el, -200);
    expect(onDismiss.mock.calls).toEqual([['left']]);
  });

  it('goes on when the node under the finger is taken out of the element, and hears each event once', () => {
    const inner = el.appendChild(document.createElement('span'));
    const onDismiss = vi.fn();
    const onProgress = vi.fn();
    detach = attachSwipeDismiss(el, { side: 'right', onDismiss, onProgress });
    send('touchstart', 0, 500, 500, inner);
    send('touchmove', 100, 560, 500, inner);
    expect(onProgress).toHaveBeenCalledTimes(1);
    inner.remove();
    send('touchmove', 300, 700, 500, inner);
    expect(onProgress).toHaveBeenLastCalledWith(0.5, 200);
    send('touchend', 600, 700, 500, inner);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    send('touchmove', 700, 800, 500, inner);
    expect(onProgress).toHaveBeenCalledTimes(3);
  });
});
