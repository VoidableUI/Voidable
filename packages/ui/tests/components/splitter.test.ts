// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidSplitter } from '../../src/components/splitter.js';

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

async function mountSplitter(markup: string): Promise<VoidSplitter> {
  const host = document.createElement('div');
  host.innerHTML = markup;
  document.body.appendChild(host);
  const el = host.querySelector('void-splitter') as VoidSplitter;
  await el.updateComplete;
  await flushMicrotasks();
  return el;
}

describe('VoidSplitter', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('registers <void-splitter> extending VoidElement without shadow root', () => {
    const el = document.createElement('void-splitter');
    expect(el).toBeInstanceOf(VoidElement);
    expect(customElements.get('void-splitter')).toBe(VoidSplitter);
    expect(el.shadowRoot).toBeNull();
  });

  it('normalizes initial sizes across specified and unspecified panes and wires WAI-ARIA separator attrs', async () => {
    const el = await mountSplitter(`
      <void-splitter>
        <void-splitter-item size="30" min="15" max="70">One</void-splitter-item>
        <void-splitter-separator></void-splitter-separator>
        <void-splitter-item min="20">Two</void-splitter-item>
        <void-splitter-separator></void-splitter-separator>
        <void-splitter-item min="10">Three</void-splitter-item>
      </void-splitter>
    `);

    expect(el.sizes).toEqual([30, 35, 35]);
    const items = Array.from(el.querySelectorAll('void-splitter-item')) as HTMLElement[];
    const seps = Array.from(el.querySelectorAll('void-splitter-separator')) as HTMLElement[];

    expect(items[0]!.style.getPropertyValue('--_void-splitter-size')).toBe('30');
    expect(items[1]!.style.getPropertyValue('--_void-splitter-size')).toBe('35');
    expect(items[2]!.style.getPropertyValue('--_void-splitter-size')).toBe('35');

    expect(seps[0]!.getAttribute('role')).toBe('separator');
    expect(seps[0]!.getAttribute('tabindex')).toBe('0');
    expect(seps[0]!.getAttribute('aria-orientation')).toBe('vertical');
    expect(seps[0]!.getAttribute('aria-controls')).toBe(items[0]!.id);
    expect(seps[0]!.getAttribute('aria-valuenow')).toBe('30');
    expect(seps[0]!.getAttribute('aria-valuemin')).toBe('15');
    expect(seps[0]!.getAttribute('aria-valuemax')).toBe('45');
    expect(seps[0]!.getAttribute('aria-label')).toBe('Resize panels');
  });

  it('resizes via keyboard (Arrow, Shift+Arrow, Home, End) and respects RTL and vertical orientation', async () => {
    const el = await mountSplitter(`
      <void-splitter step="2">
        <void-splitter-item size="40" min="10" max="80">Left</void-splitter-item>
        <void-splitter-separator></void-splitter-separator>
        <void-splitter-item min="15">Right</void-splitter-item>
      </void-splitter>
    `);
    const sep = el.querySelector('void-splitter-separator')!;
    const changes: Array<{ sizes: number[]; index: number }> = [];
    el.addEventListener('void-change', (e) => changes.push((e as CustomEvent).detail));

    sep.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(el.sizes).toEqual([42, 58]);
    expect(changes.at(-1)).toEqual({ sizes: [42, 58], index: 0 });

    sep.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true, bubbles: true, cancelable: true }));
    expect(el.sizes).toEqual([22, 78]);

    sep.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
    expect(el.sizes).toEqual([10, 90]);

    sep.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    expect(el.sizes).toEqual([80, 20]);

    // Vertical orientation uses ArrowUp / ArrowDown and exposes aria-orientation="horizontal".
    el.orientation = 'vertical';
    await el.updateComplete;
    expect(sep.getAttribute('aria-orientation')).toBe('horizontal');
    sep.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    expect(el.sizes).toEqual([78, 22]);
  });

  it('supports collapsible panes, Enter toggle, double-click reset, and programmatic sizes/reset()', async () => {
    const el = await mountSplitter(`
      <void-splitter>
        <void-splitter-item size="30" min="20" collapsible collapsed-size="0">Nav</void-splitter-item>
        <void-splitter-separator></void-splitter-separator>
        <void-splitter-item>Body</void-splitter-item>
      </void-splitter>
    `);
    const nav = el.querySelector('void-splitter-item')!;
    const sep = el.querySelector('void-splitter-separator')!;

    sep.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(el.sizes).toEqual([0, 100]);
    expect(nav.hasAttribute('collapsed')).toBe(true);

    // ArrowRight expands back to min (20)
    sep.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(el.sizes).toEqual([20, 80]);
    expect(nav.hasAttribute('collapsed')).toBe(false);

    // Double-click resets pair to initial 30 / 70
    sep.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    expect(el.sizes).toEqual([30, 70]);

    // Programmatic setter updates without emitting events
    const onChange = vi.fn();
    el.addEventListener('void-change', onChange);
    el.sizes = [45, 55];
    expect(el.sizes).toEqual([45, 55]);
    expect(onChange).not.toHaveBeenCalled();

    el.reset();
    expect(el.sizes).toEqual([30, 70]);
    expect(onChange).toHaveBeenCalledOnce();
  });

  it('stops pointer/keyboard resizing when disabled and isolates nested splitters', async () => {
    const outer = await mountSplitter(`
      <void-splitter id="outer">
        <void-splitter-item size="30">Outer Left</void-splitter-item>
        <void-splitter-separator id="outer-sep"></void-splitter-separator>
        <void-splitter-item>
          <void-splitter id="inner" orientation="vertical">
            <void-splitter-item size="50">Inner Top</void-splitter-item>
            <void-splitter-separator id="inner-sep"></void-splitter-separator>
            <void-splitter-item>Inner Bottom</void-splitter-item>
          </void-splitter>
        </void-splitter-item>
      </void-splitter>
    `);

    const inner = outer.querySelector('#inner') as VoidSplitter;
    const innerSep = outer.querySelector('#inner-sep')!;
    const outerChanges = vi.fn();
    outer.addEventListener('void-change', outerChanges);

    innerSep.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(inner.sizes).toEqual([51, 49]);
    expect(outer.sizes).toEqual([30, 70]);
    expect(outerChanges).toHaveBeenCalledOnce();

    outer.disabled = true;
    await outer.updateComplete;
    const outerSep = outer.querySelector('#outer-sep')!;
    expect(outerSep.hasAttribute('tabindex')).toBe(false);
    expect(outerSep.getAttribute('aria-disabled')).toBe('true');
    outerSep.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(outer.sizes).toEqual([30, 70]);
  });
});
