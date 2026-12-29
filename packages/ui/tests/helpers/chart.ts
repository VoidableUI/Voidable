import type { LitElement } from 'lit';
import { onTestFinished, vi } from 'vitest';

/**
 * Chart elements animate via requestAnimationFrame and read
 * `--void-anim-scale` from computed style. Setting it to 0 makes the
 * element jump straight to its final state, so tests can assert on the
 * resting SVG instead of an in-flight animation frame.
 */
export function noAnimation(el: HTMLElement): void {
  el.style.setProperty('--void-anim-scale', '0');
}

/** Wait for Lit updates plus the rAF queued by connectedCallback / data setters. */
export async function settle(el: LitElement): Promise<void> {
  await el.updateComplete;
  await new Promise<void>((r) => requestAnimationFrame(() => r()));
  await new Promise<void>((r) => setTimeout(r, 0));
  await el.updateComplete;
}

/** Create, configure (no animation), attach and settle a chart element. */
export async function mount<T extends LitElement>(
  tag: string,
  props: Record<string, unknown> = {},
): Promise<T> {
  const el = document.createElement(tag) as T;
  noAnimation(el);
  Object.assign(el, props);
  document.body.appendChild(el);
  await settle(el);
  return el;
}

/**
 * Put animation frames and `performance.now()` on a clock that only `advance()` moves, for the rest of the
 * test. How far an animation has got then depends on the milliseconds asked for, not on how busy the machine is.
 * Lit updates are microtasks and still run by themselves; `settle()` waits for a frame, so it hangs on this clock.
 */
export function controlFrames(): void {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

/** Run the animation frames of the next `ms` milliseconds of the `controlFrames()` clock, then render. */
export async function advance(el: LitElement, ms: number): Promise<void> {
  await el.updateComplete;
  vi.advanceTimersByTime(ms);
  await el.updateComplete;
}
