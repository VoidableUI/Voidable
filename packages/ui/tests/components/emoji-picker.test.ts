// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidEmojiPicker } from '../../src/components/emoji-picker.js';
import type { VoidPopover } from '../../src/components/popover.js';
import '../../src/components/popover.js';
import { registerEmojiLocale } from '../../src/emoji-data.js';
import '../../src/components/button.js';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('VoidEmojiPicker', () => {
  it('extends VoidElement and registers void-emoji-picker', () => {
    expect(VoidEmojiPicker.prototype).toBeInstanceOf(VoidElement);
    expect(customElements.get('void-emoji-picker')).toBe(VoidEmojiPicker);
  });

  it('loads the lazy catalog, renders quick strip, filters by search, and fires void-select', async () => {
    const el = document.createElement('void-emoji-picker') as VoidEmojiPicker;
    el.setAttribute('quick', '["👍","🎉"]');
    document.body.appendChild(el);
    await el.ready;
    await el.updateComplete;

    const quickBtns = el.querySelectorAll('.void-emoji-picker-quick-btn');
    expect(quickBtns.length).toBe(2);

    const selected: Array<{ value: string; label: string }> = [];
    el.addEventListener('void-select', (e) => {
      const d = (e as CustomEvent).detail;
      selected.push({ value: d.value, label: d.label });
    });

    (quickBtns[0] as HTMLButtonElement).click();
    expect(selected[0]).toEqual({ value: '👍', label: 'Thumbs up' });

    const search = el.querySelector('.void-emoji-picker-search') as HTMLInputElement;
    search.value = 'rocket';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    const cells = el.querySelectorAll('.void-emoji-picker-cell');
    expect(cells.length).toBe(1);
    expect(cells[0].textContent).toBe('🚀');
  });

  it('does not throw on invalid quick JSON and reports via voidable.dev hook', async () => {
    const warnings: Array<{ kind: string; subject: string }> = [];
    const key = Symbol.for('voidable.dev');
    const prev = (globalThis as Record<symbol, unknown>)[key];
    (globalThis as Record<symbol, unknown>)[key] = {
      report: (w: { kind: string; subject: string }) => warnings.push(w),
    };
    try {
      const el = document.createElement('void-emoji-picker') as VoidEmojiPicker;
      el.setAttribute('quick', '{not-json');
      document.body.appendChild(el);
      await el.ready;
      await el.updateComplete;
      expect(el.quick).toEqual([]);
      expect(warnings.some((w) => w.subject === 'quick')).toBe(true);
    } finally {
      (globalThis as Record<symbol, unknown>)[key] = prev;
    }
  });

  it('navigates 2D grid with arrow keys and selects on Enter', async () => {
    const el = document.createElement('void-emoji-picker') as VoidEmojiPicker;
    el.columns = 4;
    el.hideSearch = true;
    document.body.appendChild(el);
    await el.ready;
    await el.updateComplete;

    const grid = el.querySelector('.void-emoji-picker-grid') as HTMLElement;
    const cells = Array.from(el.querySelectorAll<HTMLButtonElement>('.void-emoji-picker-cell'));
    cells[0].focus();
    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(cells[1]);
    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(cells[5]);

    let picked = '';
    el.addEventListener('void-select', (e) => { picked = (e as CustomEvent).detail.value; });
    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(picked).toBe(cells[5].textContent);
  });

  it('supports registerEmojiLocale for localized labels', async () => {
    registerEmojiLocale('fr', { '👍': 'Pouce levé' });
    const wrap = document.createElement('div');
    wrap.setAttribute('lang', 'fr');
    const el = document.createElement('void-emoji-picker') as VoidEmojiPicker;
    el.quick = ['👍'];
    wrap.appendChild(el);
    document.body.appendChild(wrap);
    await el.ready;
    await el.updateComplete;

    const quickBtn = el.querySelector('.void-emoji-picker-quick-btn') as HTMLButtonElement;
    expect(quickBtn.getAttribute('aria-label')).toBe('Pouce levé');
  });
});

describe('VoidPopover close-on-select', () => {
  it('closes with reason "select" when void-select bubbles from content', async () => {
    const pop = document.createElement('void-popover') as VoidPopover;
    pop.closeOnSelect = true;
    const trig = document.createElement('void-popover-trigger');
    const btn = document.createElement('button');
    btn.textContent = 'Pick';
    trig.appendChild(btn);
    const content = document.createElement('void-popover-content');
    const picker = document.createElement('void-emoji-picker') as VoidEmojiPicker;
    picker.quick = ['👍'];
    content.appendChild(picker);
    pop.append(trig, content);
    document.body.appendChild(pop);
    await picker.ready;
    await pop.updateComplete;
    await picker.updateComplete;

    const reasons: string[] = [];
    pop.addEventListener('void-close', (e) => reasons.push((e as CustomEvent).detail.reason));
    pop.open = true;
    await pop.updateComplete;
    expect(pop.open).toBe(true);

    (picker.querySelector('.void-emoji-picker-quick-btn') as HTMLButtonElement).click();
    await pop.updateComplete;
    expect(pop.open).toBe(false);
    expect(reasons).toEqual(['select']);
  });
});
