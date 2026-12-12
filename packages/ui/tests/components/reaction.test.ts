// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidReaction } from '../../src/components/reaction.js';

const TAG = 'void-reaction';

async function mount(htmlStr: string): Promise<VoidReaction> {
  const wrap = document.createElement('div');
  wrap.innerHTML = htmlStr;
  const el = wrap.firstElementChild as VoidReaction;
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('VoidReaction', () => {
  it('extends VoidElement and registers void-reaction', () => {
    expect(VoidReaction.prototype).toBeInstanceOf(VoidElement);
    expect(customElements.get(TAG)).toBe(VoidReaction);
  });

  it('keeps child content untouched and writes tooltip-safe host attributes', async () => {
    const el = await mount('<void-reaction value="👍" count="3"><span>👍</span></void-reaction>');
    expect(el.firstElementChild?.tagName).toBe('SPAN');
    expect(el.getAttribute('role')).toBe('button');
    expect(el.getAttribute('tabindex')).toBe('0');
    expect(el.getAttribute('aria-pressed')).toBe('false');
    expect(el.getAttribute('aria-label')).toBe('👍, 3 reactions');
    expect(el.hasAttribute('aria-describedby')).toBe(false);
    expect(el.hasAttribute('title')).toBe(false);
  });

  it('flips pressed, steps count, and fires void-change with { value, pressed, count }', async () => {
    const el = await mount('<void-reaction value="👍" count="3">👍</void-reaction>');
    const events: Array<{ value: string; pressed: boolean; count: number | null }> = [];
    el.addEventListener('void-change', (e) => events.push((e as CustomEvent).detail));

    el.click();
    await el.updateComplete;
    expect(el.pressed).toBe(true);
    expect(el.count).toBe(4);
    expect(el.getAttribute('aria-pressed')).toBe('true');
    expect(el.getAttribute('count')).toBe('4');
    expect(events[0]).toEqual({ value: '👍', pressed: true, count: 4 });

    el.click();
    await el.updateComplete;
    expect(el.pressed).toBe(false);
    expect(el.count).toBe(3);
    expect(events[1]).toEqual({ value: '👍', pressed: false, count: 3 });
  });

  it('supports cancelable void-change via preventDefault()', async () => {
    const el = await mount('<void-reaction value="🎉" count="1">🎉</void-reaction>');
    el.addEventListener('void-change', (e) => e.preventDefault());

    el.click();
    await el.updateComplete;
    expect(el.pressed).toBe(false);
    expect(el.count).toBe(1);
    expect(el.getAttribute('aria-pressed')).toBe('false');
    expect(el.getAttribute('count')).toBe('1');
  });

  it('respects disabled and fieldset[disabled]', async () => {
    const fs = document.createElement('fieldset');
    fs.disabled = true;
    const el = document.createElement(TAG) as VoidReaction;
    el.value = '👍';
    el.textContent = '👍';
    fs.appendChild(el);
    document.body.appendChild(fs);
    await el.updateComplete;

    expect(el.getAttribute('aria-disabled')).toBe('true');
    expect(el.getAttribute('tabindex')).toBe('-1');
    let fired = false;
    el.addEventListener('void-change', () => { fired = true; });
    el.click();
    expect(fired).toBe(false);
  });
});
