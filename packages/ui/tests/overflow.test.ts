import { afterEach, describe, expect, it, vi } from 'vitest';
import { OverflowWatcher, scrollbarCovers } from '../src/overflow.js';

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
