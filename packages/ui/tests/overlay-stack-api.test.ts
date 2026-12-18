// SPDX-License-Identifier: MIT
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { openOverlayCount, dismissTopOverlay, onOverlayStackChange } from '../src/overlay.js';
import { attachSwipeDismiss } from '../src/swipe-dismiss.js';
import * as root from '../src/index.js';
import '../src/components/dialog.js';
import '../src/components/drawer.js';
import '../src/components/popover.js';
import '../src/components/tooltip.js';
import type { VoidDialog } from '../src/components/dialog.js';
import type { VoidDrawer } from '../src/components/drawer.js';
import type { VoidPopover } from '../src/components/popover.js';
import type { VoidTooltip } from '../src/components/tooltip.js';
import { cleanup, flush, press } from './helpers/overlay.js';

afterEach(cleanup);

const popover = (id: string, inner = '') =>
  `<void-popover id="${id}"><void-popover-trigger><button>t</button></void-popover-trigger><void-popover-content><p>x</p>${inner}</void-popover-content></void-popover>`;

describe('root entry exports', () => {
  it('exports the stack helpers and the swipe helper', () => {
    expect(root.openOverlayCount).toBe(openOverlayCount);
    expect(root.dismissTopOverlay).toBe(dismissTopOverlay);
    expect(root.onOverlayStackChange).toBe(onOverlayStackChange);
    expect(root.attachSwipeDismiss).toBe(attachSwipeDismiss);
  });
});

describe('overlay stack helpers', () => {
  it('count non-transient overlays, notify on change and dismiss top-down', async () => {
    document.body.innerHTML = `${popover('p', popover('q'))}<void-tooltip id="t"><void-tooltip-trigger><button>i</button></void-tooltip-trigger><void-tooltip-content>tip</void-tooltip-content></void-tooltip>`;
    const p = document.getElementById('p') as VoidPopover;
    const q = document.getElementById('q') as VoidPopover;
    const t = document.getElementById('t') as VoidTooltip;
    const counts: number[] = [];
    const stop = onOverlayStackChange(n => counts.push(n));
    expect(openOverlayCount()).toBe(0);
    expect(dismissTopOverlay()).toBe(false);
    p.open = true;
    await flush(p);
    q.open = true;
    await flush(q);
    t.open = true;
    await flush(t);
    expect(openOverlayCount()).toBe(2);
    const reasons: string[] = [];
    q.addEventListener('void-close', (e: Event) => reasons.push((e as CustomEvent).detail.reason));
    expect(dismissTopOverlay(document)).toBe(true);
    await flush(p, q, t);
    expect(q.open).toBe(false);
    expect(p.open).toBe(true);
    expect(t.open, 'a tooltip is skipped, not dismissed').toBe(true);
    expect(reasons).toEqual(['escape']);
    expect(dismissTopOverlay()).toBe(true);
    await flush(p, q, t);
    expect(p.open).toBe(false);
    expect(openOverlayCount()).toBe(0);
    expect(dismissTopOverlay()).toBe(false);
    expect(counts).toEqual([1, 2, 1, 0]);
    stop();
    p.open = true;
    await flush(p);
    expect(counts).toEqual([1, 2, 1, 0]);
  });

  it('returns true when the top overlay refuses (hide-close, cancelled void-close)', async () => {
    document.body.innerHTML = `<void-dialog id="d" hide-close><void-dialog-title>T</void-dialog-title></void-dialog>${popover('p')}`;
    const d = document.getElementById('d') as VoidDialog;
    d.open = true;
    await flush(d);
    expect(dismissTopOverlay()).toBe(true);
    await flush(d);
    expect(d.open).toBe(true);
    d.open = false;
    await flush(d);
    const p = document.getElementById('p') as VoidPopover;
    p.addEventListener('void-close', e => e.preventDefault());
    p.open = true;
    await flush(p);
    expect(dismissTopOverlay()).toBe(true);
    await flush(p);
    expect(p.open).toBe(true);
  });

  it('a listener may unsubscribe itself and others while being called', async () => {
    document.body.innerHTML = popover('p');
    const p = document.getElementById('p') as VoidPopover;
    const calls: string[] = [];
    const a = onOverlayStackChange(() => {
      calls.push('a');
      a();
      b();
    });
    const b = onOverlayStackChange(() => calls.push('b'));
    p.open = true;
    await flush(p);
    p.open = false;
    await flush(p);
    expect(calls).toEqual(['a']);
  });
});

/** A stand-in for the platform CloseWatcher: a test makes the close request Back would. */
class FakeWatcher extends EventTarget {
  static live: FakeWatcher[] = [];
  destroyed = false;
  constructor() {
    super();
    FakeWatcher.live.push(this);
  }
  /** What the browser does for Back: `cancel` (cancelable with user activation), then `close` unless cancelled. */
  requestClose(cancelable = true): void {
    const cancel = new Event('cancel', { cancelable });
    this.dispatchEvent(cancel);
    if (cancel.defaultPrevented) return;
    this._drop();
    this.dispatchEvent(new Event('close'));
  }
  destroy(): void {
    this.destroyed = true;
    this._drop();
  }
  private _drop(): void {
    const i = FakeWatcher.live.indexOf(this);
    if (i >= 0) FakeWatcher.live.splice(i, 1);
  }
}
const back = (cancelable = true) => FakeWatcher.live.at(-1)?.requestClose(cancelable);

describe('CloseWatcher on non-modal overlays', () => {
  beforeEach(() => {
    FakeWatcher.live = [];
    (window as unknown as { CloseWatcher?: unknown }).CloseWatcher = FakeWatcher;
  });
  afterEach(() => {
    delete (window as unknown as { CloseWatcher?: unknown }).CloseWatcher;
  });

  it('Back closes the topmost popover only, once', async () => {
    document.body.innerHTML = popover('p', popover('q'));
    const p = document.getElementById('p') as VoidPopover;
    const q = document.getElementById('q') as VoidPopover;
    const reasons: string[] = [];
    for (const el of [p, q]) el.addEventListener('void-close', (e: Event) => reasons.push(`${el.id}:${(e as CustomEvent).detail.reason}`));
    p.open = true;
    await flush(p);
    q.open = true;
    await flush(q);
    expect(FakeWatcher.live.length).toBe(2);
    back();
    await flush(p, q);
    expect(q.open).toBe(false);
    expect(p.open).toBe(true);
    // Not cancelable (no user activation): only close fires; still one void-close.
    back(false);
    await flush(p, q);
    expect(p.open).toBe(false);
    expect(reasons).toEqual(['q:escape', 'p:escape']);
    expect(FakeWatcher.live.length).toBe(0);
  });

  it('a refused close keeps the popover open and watched', async () => {
    document.body.innerHTML = popover('p');
    const p = document.getElementById('p') as VoidPopover;
    p.addEventListener('void-close', e => e.preventDefault());
    p.open = true;
    await flush(p);
    back();
    await flush(p);
    expect(p.open).toBe(true);
    expect(FakeWatcher.live.length).toBe(1);
    // The browser would not let cancel keep the watcher: a new one is made.
    back(false);
    await flush(p);
    expect(p.open).toBe(true);
    expect(FakeWatcher.live.length).toBe(1);
  });

  it('a refused Back without user activation fires void-close once and a once-only veto holds', async () => {
    document.body.innerHTML = popover('p');
    const p = document.getElementById('p') as VoidPopover;
    let closes = 0;
    p.addEventListener('void-close', () => closes++);
    p.addEventListener('void-close', e => e.preventDefault(), { once: true });
    p.open = true;
    await flush(p);
    back(false);
    await flush(p);
    expect(closes).toBe(1);
    expect(p.open).toBe(true);
    expect(FakeWatcher.live.length).toBe(1);
    // The veto was for one request: the next Back closes.
    back(false);
    await flush(p);
    expect(closes).toBe(2);
    expect(p.open).toBe(false);
  });

  it('a programmatic close destroys the watcher; modals and tooltips make none', async () => {
    document.body.innerHTML = `${popover('p')}<void-drawer id="d"><void-drawer-title>D</void-drawer-title></void-drawer><void-tooltip id="t"><void-tooltip-trigger><button>i</button></void-tooltip-trigger><void-tooltip-content>tip</void-tooltip-content></void-tooltip>`;
    const p = document.getElementById('p') as VoidPopover;
    const d = document.getElementById('d') as VoidDrawer;
    const t = document.getElementById('t') as VoidTooltip;
    p.open = true;
    await flush(p);
    const w = FakeWatcher.live[0];
    p.open = false;
    await flush(p);
    expect(w.destroyed).toBe(true);
    d.open = true;
    t.open = true;
    await flush(d, t);
    expect(FakeWatcher.live.length).toBe(0);
  });

  it('Escape with close unbound is default-prevented for a non-modal overlay too', async () => {
    document.body.innerHTML = `<void-popover id="p" keys='{"close":[]}'><void-popover-trigger><button>t</button></void-popover-trigger><void-popover-content><button id="in">x</button></void-popover-content></void-popover>`;
    const p = document.getElementById('p') as VoidPopover;
    p.open = true;
    await flush(p);
    const e = press('Escape', document.getElementById('in')!);
    expect(e.defaultPrevented).toBe(true);
    await flush(p);
    expect(p.open).toBe(true);
  });
});

/** Dispatches a touch event with the given touches (happy-dom's TouchEvent needs no Touch constructor this way). */
function touch(el: Element, type: string, points: Array<[number, number]>, timeStamp?: number): Event {
  const e = new Event(type, { bubbles: true, cancelable: true, composed: true });
  const list = points.map(([clientX, clientY], identifier) => ({ identifier, clientX, clientY, target: el }));
  Object.defineProperty(e, 'touches', { value: type === 'touchend' ? [] : list });
  Object.defineProperty(e, 'changedTouches', { value: list });
  if (timeStamp !== undefined) Object.defineProperty(e, 'timeStamp', { value: timeStamp });
  el.dispatchEvent(e);
  return e;
}

describe('attachSwipeDismiss', () => {
  const sheet = () => {
    document.body.innerHTML = '<div id="s" style="width: 300px; height: 200px"><p id="in">x</p><input id="r" type="range"></div>';
    const el = document.getElementById('s')!;
    el.getBoundingClientRect = () => ({ left: 0, top: 0, right: 300, bottom: 200, width: 300, height: 200, x: 0, y: 0, toJSON: () => ({}) });
    return el;
  };

  it('dismisses past the threshold toward the edge, reports progress and restores styles', () => {
    const el = sheet();
    el.style.setProperty('translate', '1px 2px');
    let dismissed = 0;
    const progress: Array<[number | null, number]> = [];
    const detach = attachSwipeDismiss(el, { side: 'bottom', onDismiss: () => dismissed++, onProgress: (p, o) => progress.push([p, o]) });
    touch(el, 'touchstart', [[50, 50]], 0);
    touch(el, 'touchmove', [[50, 70]], 1000);
    expect(el.style.getPropertyValue('translate')).toBe('0px 20px');
    touch(el, 'touchmove', [[50, 130]], 2000);
    touch(el, 'touchend', [[50, 130]], 3000);
    expect(dismissed).toBe(1);
    expect(progress[0]).toEqual([0.1, 20]);
    expect(progress.at(-1)).toEqual([null, 0]);
    expect(el.style.getPropertyValue('translate')).toBe('1px 2px');
    detach();
  });

  it('snaps back below the threshold, ignores the wrong way, the cross axis and range inputs', () => {
    const el = sheet();
    let dismissed = 0;
    attachSwipeDismiss(el, { side: 'bottom', onDismiss: () => dismissed++, translate: false });
    const run = (target: Element, to: [number, number]) => {
      touch(target, 'touchstart', [[50, 50]], 0);
      touch(target, 'touchmove', [to], 1000);
      touch(target, 'touchend', [to], 2000);
    };
    run(el, [50, 90]);
    run(el, [50, -100]);
    run(el, [250, 120]);
    run(document.getElementById('r')!, [50, 190]);
    expect(dismissed).toBe(0);
    expect(el.style.getPropertyValue('translate')).toBe('');
  });

  it('a flick dismisses after a short distance; a pause before lifting does not', () => {
    const el = sheet();
    let dismissed = 0;
    attachSwipeDismiss(el, { side: 'right', onDismiss: () => dismissed++ });
    touch(el, 'touchstart', [[50, 50]], 0);
    touch(el, 'touchmove', [[70, 50]], 16);
    touch(el, 'touchmove', [[90, 50]], 32);
    touch(el, 'touchend', [[90, 50]], 40);
    expect(dismissed).toBe(1);
    touch(el, 'touchstart', [[50, 50]], 100);
    touch(el, 'touchmove', [[70, 50]], 116);
    touch(el, 'touchmove', [[90, 50]], 132);
    touch(el, 'touchend', [[90, 50]], 600);
    expect(dismissed).toBe(1);
  });

  it('a fast flick of a single move dismisses; a single move after a pause does not', () => {
    const el = sheet();
    let dismissed = 0;
    attachSwipeDismiss(el, { side: 'right', onDismiss: () => dismissed++ });
    // One frame at 60 Hz between touch-down and the only move.
    touch(el, 'touchstart', [[50, 50]], 0);
    touch(el, 'touchmove', [[80, 50]], 16);
    touch(el, 'touchend', [[80, 50]], 20);
    expect(dismissed).toBe(1);
    // The finger rested longer than the velocity window before its one move: no flick.
    touch(el, 'touchstart', [[50, 50]], 1000);
    touch(el, 'touchmove', [[80, 50]], 1200);
    touch(el, 'touchend', [[80, 50]], 1204);
    expect(dismissed).toBe(1);
  });

  it('honours enabled, a dynamic side, multi-touch and the disposer', () => {
    const el = sheet();
    let side: 'left' | 'top' = 'left';
    let enabled = false;
    let dismissed = 0;
    const detach = attachSwipeDismiss(el, { side: () => side, enabled: () => enabled, onDismiss: () => dismissed++ });
    const run = (to: [number, number], fingers = 1) => {
      touch(el, 'touchstart', Array.from({ length: fingers }, () => [150, 150] as [number, number]), 0);
      touch(el, 'touchmove', [to], 1000);
      touch(el, 'touchend', [to], 2000);
    };
    run([0, 150]);
    expect(dismissed).toBe(0);
    enabled = true;
    run([0, 150]);
    expect(dismissed).toBe(1);
    side = 'top';
    run([0, 150]);
    expect(dismissed).toBe(1);
    run([150, 0]);
    expect(dismissed).toBe(2);
    run([150, 0], 2);
    expect(dismissed).toBe(2);
    detach();
    run([150, 0]);
    expect(dismissed).toBe(2);
  });
});
