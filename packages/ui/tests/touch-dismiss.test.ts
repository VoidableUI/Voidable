// Closing a toast, an alert and a banner with a swipe or a two-finger tap: what counts as the gesture, with explicit
// event timestamps. The gestures in real engines are tests/browser/specs/notice-gestures.spec.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../src/components/alert.js';
import '../src/components/banner.js';
import { toast, type VoidToast } from '../src/components/toast.js';

type Notice = HTMLElement & { closeOnSwipe: boolean; closeOnTwoFingerTap: boolean; updateComplete: Promise<unknown> };
type Finger = { id?: number; x?: number; y?: number; target?: Element };

/** Dispatches a touch event at `t` ms: `changed` are its own fingers, `others` those that stay down besides. */
function send(target: Element, type: string, t: number, changed: Finger[], others: Finger[] = []) {
  const touch = ({ id = 1, x = 200, y = 20, target: on = target }: Finger) => ({ identifier: id, target: on, clientX: x, clientY: y });
  const lifted = type === 'touchend' || type === 'touchcancel';
  const e = new Event(type, { bubbles: true, cancelable: type !== 'touchcancel', composed: true });
  Object.defineProperties(e, {
    timeStamp: { value: t },
    touches: { value: [...others, ...(lifted ? [] : changed)].map(touch) },
    changedTouches: { value: changed.map(touch) },
  });
  target.dispatchEvent(e);
  return e;
}

const contextmenu = (target: Element, pointerType?: string) => {
  const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true });
  if (pointerType) Object.defineProperty(e, 'pointerType', { value: pointerType });
  target.dispatchEvent(e);
  return e;
};

const A = { id: 1, x: 100 };
const B = { id: 2, x: 180 };

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe.each(['toast', 'alert', 'banner'])('void-%s touch gestures', name => {
  const CLOSE = `<void-${name}-close><button type="button" aria-label="Dismiss">x</button></void-${name}-close>`;
  const make = async (attributes: string, close = CLOSE) => {
    const holder = document.createElement('div');
    holder.innerHTML = `<void-${name} ${name === 'toast' ? 'duration="0"' : ''} ${attributes}><void-${name}-description>Saved</void-${name}-description>${close}</void-${name}>`;
    document.body.append(holder);
    const el = holder.firstElementChild as Notice;
    el.getBoundingClientRect = () => new DOMRect(0, 0, 1200, 40);
    await el.updateComplete;
    const events: CustomEvent[] = [];
    el.addEventListener('void-close', e => events.push(e as CustomEvent));
    return { el, text: el.querySelector(`void-${name}-description`)!, events, reasons: () => events.map(e => e.detail.reason) };
  };
  /** A slow swipe by `dx`, so that only the distance decides. */
  const swipe = (target: Element, dx: number) => {
    send(target, 'touchstart', 0, [{ x: 500 }]);
    send(target, 'touchmove', 100, [{ x: 500 + dx / 2 }]);
    send(target, 'touchmove', 200, [{ x: 500 + dx }]);
    return send(target, 'touchend', 500, [{ x: 500 + dx }]);
  };
  const tap = (target: Element, up = 120) => {
    send(target, 'touchstart', 0, [A]);
    send(target, 'touchstart', 20, [B], [A]);
    send(target, 'touchend', up - 10, [A], [B]);
    return send(target, 'touchend', up, [B]);
  };

  it('are off by default, and reflect', async () => {
    const { el, text, events } = await make('');
    expect([el.closeOnSwipe, el.closeOnTwoFingerTap]).toEqual([false, false]);
    swipe(text, 300);
    tap(text);
    expect(events).toEqual([]);
    el.closeOnSwipe = true;
    el.closeOnTwoFingerTap = true;
    await el.updateComplete;
    expect(el.hasAttribute('close-on-swipe')).toBe(true);
    expect(el.hasAttribute('close-on-two-finger-tap')).toBe(true);
    el.closeOnSwipe = false;
    el.closeOnTwoFingerTap = false;
    await el.updateComplete;
    swipe(text, 300);
    tap(text);
    expect(events).toEqual([]);
  });

  it.each([80, -80])('a swipe of %i px closes it with reason swipe', async dx => {
    const { el, text, events } = await make('close-on-swipe');
    swipe(text, dx);
    expect(events.map(e => [e.detail, e.cancelable, e.bubbles])).toEqual([[{ reason: 'swipe' }, true, false]]);
    expect(el.isConnected).toBe(false);
  });

  it('a short swipe leaves it, back at its place', async () => {
    const { el, text, events } = await make('close-on-swipe');
    send(text, 'touchstart', 0, [{ x: 500 }]);
    send(text, 'touchmove', 100, [{ x: 536 }]);
    expect(el.hasAttribute('data-void-swiping')).toBe(true);
    expect(el.style.getPropertyValue('--_void-swipe-x')).toBe('36px');
    expect(el.style.getPropertyValue('--_void-swipe-progress')).toBe('0.5');
    send(text, 'touchend', 500, [{ x: 536 }]);
    expect(events).toEqual([]);
    expect(el.hasAttribute('data-void-swiping')).toBe(false);
    expect(el.style.length).toBe(0);
  });

  it('a vertical drag is not a swipe', async () => {
    const { text, events } = await make('close-on-swipe');
    send(text, 'touchstart', 0, [{ x: 500, y: 0 }]);
    expect(send(text, 'touchmove', 100, [{ x: 520, y: 100 }]).defaultPrevented).toBe(false);
    send(text, 'touchmove', 200, [{ x: 700, y: 100 }]);
    send(text, 'touchend', 300, [{ x: 700, y: 100 }]);
    expect(events).toEqual([]);
  });

  it('a two-finger tap closes it with reason two-finger-tap', async () => {
    const { el, text, events } = await make('close-on-two-finger-tap');
    expect(tap(text).defaultPrevented).toBe(true);
    expect(events.map(e => [e.detail, e.cancelable, e.bubbles])).toEqual([[{ reason: 'two-finger-tap' }, true, false]]);
    expect(el.isConnected).toBe(false);
  });

  it('counts two fingers that land and lift in one event', async () => {
    const { text, reasons } = await make('close-on-two-finger-tap');
    send(text, 'touchstart', 0, [A, B]);
    send(text, 'touchend', 100, [A, B]);
    expect(reasons()).toEqual(['two-finger-tap']);
  });

  it('one finger, three fingers, a long press and a finger elsewhere are not a two-finger tap', async () => {
    const { text, events } = await make('close-on-two-finger-tap');
    send(text, 'touchstart', 0, [A]);
    expect(send(text, 'touchend', 50, [A]).defaultPrevented).toBe(false);
    send(text, 'touchstart', 100, [B]);
    send(text, 'touchend', 150, [B]);
    send(text, 'touchstart', 1000, [A, B, { id: 3 }]);
    send(text, 'touchend', 1100, [A, B, { id: 3 }]);
    tap(text, 400);
    const outside = { id: 9, target: document.body };
    send(text, 'touchstart', 2000, [A, B], [outside]);
    send(text, 'touchend', 2100, [A, B], [outside]);
    expect(events).toEqual([]);
  });

  it('a pinch and a two-finger drag do nothing, with both gestures on', async () => {
    const { el, text, events } = await make('close-on-swipe close-on-two-finger-tap');
    for (const [a, b] of [[60, 220], [200, 280]]) {
      send(text, 'touchstart', 0, [A]);
      send(text, 'touchstart', 10, [B], [A]);
      send(text, 'touchmove', 50, [{ id: 1, x: a }, { id: 2, x: b }]);
      send(text, 'touchend', 100, [{ id: 1, x: a }], [B]);
      send(text, 'touchend', 110, [{ id: 2, x: b }]);
    }
    expect(events).toEqual([]);
    expect(el.hasAttribute('data-void-swiping')).toBe(false);
  });

  it('a cancelled touch closes nothing, and the next tap works', async () => {
    const { text, reasons } = await make('close-on-two-finger-tap');
    send(text, 'touchstart', 0, [A, B]);
    send(text, 'touchcancel', 50, [A, B]);
    expect(reasons()).toEqual([]);
    tap(text);
    expect(reasons()).toEqual(['two-finger-tap']);
  });

  it('a cancelled void-close keeps it, at its place, and the next gesture works', async () => {
    const { el, text, reasons } = await make('close-on-swipe close-on-two-finger-tap');
    el.addEventListener('void-close', e => e.preventDefault());
    swipe(text, 300);
    tap(text);
    swipe(text, -300);
    expect(reasons()).toEqual(['swipe', 'two-finger-tap', 'swipe']);
    expect(el.isConnected).toBe(true);
    expect(el.hasAttribute('data-void-swiping')).toBe(false);
    expect(el.style.length).toBe(0);
  });

  it('do nothing without a close part, or while its control is disabled', async () => {
    for (const close of ['', CLOSE.replace('<button', '<button disabled')]) {
      const { el, text, events } = await make('close-on-swipe close-on-two-finger-tap', close);
      swipe(text, 300);
      tap(text);
      expect(events).toEqual([]);
      expect(el.isConnected).toBe(true);
    }
  });

  it('move focus on when it held it', async () => {
    for (const gesture of [swipe, tap]) {
      const { el, text } = await make('close-on-swipe close-on-two-finger-tap');
      const after = document.createElement('button');
      document.body.append(after);
      el.querySelector('button')!.focus();
      gesture(text, 100);
      expect(document.activeElement).toBe(after);
      after.remove();
    }
  });

  it('work again after it was taken off the page and put back', async () => {
    const { el, text, reasons } = await make('close-on-swipe close-on-two-finger-tap');
    const home = el.parentElement!;
    el.remove();
    swipe(text, 300);
    tap(text);
    expect(reasons()).toEqual([]);
    home.append(el);
    tap(text);
    home.append(el);
    swipe(text, 300);
    expect(reasons()).toEqual(['two-finger-tap', 'swipe']);
  });

  describe('with close-on-right-click, where the browser sends contextmenu for the tap', () => {
    const ALL = 'close-on-right-click close-on-swipe close-on-two-finger-tap';

    it('between the two fingers lifting: one close', async () => {
      const { el, text, reasons } = await make(ALL);
      el.addEventListener('void-close', e => e.preventDefault());
      send(text, 'touchstart', 0, [A]);
      send(text, 'touchstart', 20, [B], [A]);
      send(text, 'touchend', 100, [A], [B]);
      const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      Object.defineProperty(e, 'timeStamp', { value: 105 });
      text.dispatchEvent(e);
      expect(e.defaultPrevented).toBe(true);
      send(text, 'touchend', 110, [B]);
      expect(reasons()).toEqual(['two-finger-tap']);
    });

    it('after both: one close, also when it was cancelled, and the notice in its place stays', async () => {
      const kept = await make(ALL);
      kept.el.addEventListener('void-close', e => e.preventDefault(), { once: true });
      tap(kept.text);
      expect(contextmenu(kept.text).defaultPrevented).toBe(true);
      expect(kept.reasons()).toEqual(['two-finger-tap']);

      const next = await make(ALL);
      tap(kept.text);
      expect(kept.el.isConnected).toBe(false);
      expect(contextmenu(next.text, 'touch').defaultPrevented).toBe(true);
      expect(next.reasons()).toEqual([]);
      // That was the one of the tap: the next is a right-click of its own.
      contextmenu(next.text);
      expect(next.reasons()).toEqual(['context-menu']);
    });

    it('a mouse right-click right after a tap still closes', async () => {
      const first = await make(ALL);
      const next = await make(ALL);
      tap(first.text);
      contextmenu(next.text, 'mouse');
      expect(next.reasons()).toEqual(['context-menu']);
    });
  });
});

describe('toast touch gestures', () => {
  beforeEach(() => vi.useFakeTimers());

  const show = (options: object = {}) => {
    const el = toast({ description: 'Saved', duration: 1000, closeOnSwipe: true, ...options }) as VoidToast;
    el.getBoundingClientRect = () => new DOMRect(0, 0, 320, 40);
    const reasons: string[] = [];
    el.addEventListener('void-close', e => reasons.push((e as CustomEvent).detail.reason));
    return { el, reasons };
  };

  it('are options of toast()', () => {
    const plain = toast({ description: 'a', duration: 0 });
    expect([plain.closeOnSwipe, plain.closeOnTwoFingerTap]).toEqual([false, false]);
    const both = toast({ description: 'a', duration: 0, closeOnSwipe: true, closeOnTwoFingerTap: true });
    expect([both.closeOnSwipe, both.closeOnTwoFingerTap]).toEqual([true, true]);
  });

  it('the timer waits during the gesture and goes on when it snaps back', async () => {
    const { el, reasons } = show();
    await vi.advanceTimersByTimeAsync(600);
    send(el, 'touchstart', 0, [{ x: 100 }]);
    send(el, 'touchmove', 100, [{ x: 130 }]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(el.isConnected).toBe(true);
    send(el, 'touchend', 5000, [{ x: 130 }]);
    await vi.advanceTimersByTimeAsync(350);
    expect(reasons).toEqual([]);
    await vi.advanceTimersByTimeAsync(100);
    expect(reasons).toEqual(['timeout']);
  });

  it('the timer goes on after a touch the browser took over, and does not wait without a gesture', async () => {
    const { el, reasons } = show();
    send(el, 'touchstart', 0, [{}]);
    await vi.advanceTimersByTimeAsync(2000);
    send(el, 'touchcancel', 2000, [{}]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(reasons).toEqual(['timeout']);
    const off = show({ closeOnSwipe: false });
    send(off.el, 'touchstart', 0, [{}]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(off.reasons).toEqual(['timeout']);
  });
});
