import { afterEach, describe, expect, it, vi } from 'vitest';
import { BodyOverflow, OverflowWatcher, scrollbarCovers } from '../src/overflow.js';

const frame = () => new Promise((done) => requestAnimationFrame(done));

/** happy-dom lays nothing out, so the sizes are given. */
function box(sizes: { scroll: number; client: number; offsetHeight: number; clientHeight: number }, style = ''): HTMLElement {
  const el = document.createElement('div');
  el.style.cssText = style;
  document.body.append(el);
  const give = (name: string, value: number) => Object.defineProperty(el, name, { configurable: true, value });
  give('scrollWidth', sizes.scroll);
  give('clientWidth', sizes.client);
  give('offsetHeight', sizes.offsetHeight);
  give('clientHeight', sizes.clientHeight);
  return el;
}

afterEach(() => document.body.replaceChildren());

describe('scrollbarCovers', () => {
  it('is true when the box is no taller than its content and borders', () => {
    expect(scrollbarCovers(box({ scroll: 900, client: 300, offsetHeight: 50, clientHeight: 50 }))).toBe(true);
    expect(scrollbarCovers(box({ scroll: 900, client: 300, offsetHeight: 56, clientHeight: 50 }, 'border: 3px solid'))).toBe(true);
  });

  it('is false when the bar has room of its own', () => {
    expect(scrollbarCovers(box({ scroll: 900, client: 300, offsetHeight: 58, clientHeight: 50 }))).toBe(false);
  });
});

describe('OverflowWatcher.covered', () => {
  it('is reported in the frame after the measuring, once', async () => {
    const changed = vi.fn();
    const watcher = new OverflowWatcher(changed);
    watcher.watch(box({ scroll: 900, client: 300, offsetHeight: 50, clientHeight: 50 }), null);
    watcher.measure();
    expect(watcher.overflowing).toBe(true);
    expect(watcher.covered).toBe(false);
    changed.mockClear();
    watcher.measure();
    await frame();
    expect(watcher.covered).toBe(true);
    expect(changed).toHaveBeenCalledTimes(1);
    watcher.stop();
  });

  it('stays false for a box that fits, for a classic bar and for one that scrolls downwards', async () => {
    const fits = box({ scroll: 300, client: 300, offsetHeight: 50, clientHeight: 50 });
    const classic = box({ scroll: 900, client: 300, offsetHeight: 65, clientHeight: 50 });
    const tall = box({ scroll: 900, client: 300, offsetHeight: 50, clientHeight: 50 });
    const watchers = [new OverflowWatcher(() => {}), new OverflowWatcher(() => {}), new OverflowWatcher(() => {}, 'y')];
    [fits, classic, tall].forEach((el, i) => watchers[i]!.watch(el, null));
    for (const watcher of watchers) watcher.measure();
    await frame();
    expect(watchers.map((w) => w.covered)).toEqual([false, false, false]);
    for (const watcher of watchers) watcher.stop();
  });
});

describe('BodyOverflow', () => {
  const observed: Element[] = [];
  let report = () => {};

  class FakeResizeObserver {
    constructor(callback: () => void) {
      report = callback;
    }
    observe(el: Element) {
      if (!observed.includes(el)) observed.push(el);
    }
    unobserve(el: Element) {
      observed.splice(observed.indexOf(el), 1);
    }
    disconnect() {
      observed.length = 0;
    }
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    observed.length = 0;
  });

  function body(scrollHeight: number): HTMLElement {
    const el = document.createElement('div');
    document.body.append(el);
    Object.defineProperty(el, 'scrollHeight', { configurable: true, value: scrollHeight });
    Object.defineProperty(el, 'clientHeight', { configurable: true, value: 100 });
    return el;
  }

  it('watches the body, everything directly in it and what is beside it, also what is added later', async () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const el = body(100);
    const wrapper = document.createElement('div');
    wrapper.style.display = 'contents';
    const [first, inside, beside, late] = Array.from({ length: 4 }, () => document.createElement('p')) as [Element, Element, Element, Element];
    wrapper.append(inside);
    el.append(first, wrapper);
    const overflow = new BodyOverflow(() => {});
    overflow.watch(el, beside, null);
    expect(observed).toEqual([el, first, inside, beside]);
    el.append(late);
    await Promise.resolve();
    expect(observed).toContain(late);
    overflow.watch(null);
    expect(observed).toEqual([]);
  });

  it('measures in the next frame when the observer reports nothing', async () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const overflow = new BodyOverflow(() => {});
    overflow.watch(body(300));
    expect(overflow.overflowing).toBe(false);
    await frame();
    expect(overflow.overflowing).toBe(true);
    overflow.watch(null);
  });

  it('reports a change once, and nothing more after it stopped', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const changed = vi.fn();
    const overflow = new BodyOverflow(changed);
    overflow.watch(body(300));
    report();
    report();
    expect(overflow.overflowing).toBe(true);
    expect(changed).toHaveBeenCalledTimes(1);
    overflow.watch(null);
    expect(overflow.overflowing).toBe(false);
    report();
    expect(overflow.overflowing).toBe(false);
  });
});
