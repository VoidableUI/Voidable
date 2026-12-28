// @vitest-environment happy-dom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidEmojiPicker } from '../../src/components/emoji-picker.js';
import type { VoidPopover } from '../../src/components/popover.js';
import '../../src/components/popover.js';
import {
  applySkinTone,
  EMOJI_CATALOG,
  EMOJI_CATEGORIES,
  EMOJI_SKIN_TONES,
  EMOJI_VERSION,
  registerEmojiLocale,
  type EmojiSkinTone,
} from '../../src/emoji-data.js';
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
    search.value = 'unicorn';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    const cells = el.querySelectorAll('.void-emoji-picker-cell');
    expect(cells.length).toBe(1);
    expect(cells[0].textContent).toBe('🦄');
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

  it('defaults to the Smileys tab, and a search covers the whole catalog whatever the tab', async () => {
    const el = document.createElement('void-emoji-picker') as VoidEmojiPicker;
    document.body.appendChild(el);
    await el.ready;
    await el.updateComplete;

    const tabs = Array.from(el.querySelectorAll<HTMLButtonElement>('.void-emoji-picker-tab'));
    expect(tabs.map((t) => t.textContent)).toEqual([
      'All', 'Smileys', 'People', 'Animals & nature', 'Food & drink', 'Travel & places', 'Activities', 'Objects',
      'Symbols', 'Flags',
    ]);
    expect(el.querySelector('[aria-selected="true"]')?.textContent).toBe('Smileys');
    const smileys = EMOJI_CATALOG.filter((e) => e.category === 'smileys').length;
    expect(el.querySelectorAll('.void-emoji-picker-cell').length).toBe(smileys);

    tabs.at(-1)!.click(); // Flags
    await el.updateComplete;
    expect(el.querySelectorAll('.void-emoji-picker-cell').length).toBe(
      EMOJI_CATALOG.filter((e) => e.category === 'flags').length,
    );

    const search = el.querySelector('.void-emoji-picker-search') as HTMLInputElement;
    search.value = 'middle finger';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const cells = Array.from(el.querySelectorAll<HTMLButtonElement>('.void-emoji-picker-cell'));
    expect(cells.map((c) => c.textContent)).toEqual(['🖕']);
    expect(cells[0].getAttribute('aria-label')).toBe('Middle finger');
  });

  it('applies the skin tone to toneable emojis and carries it in void-select', async () => {
    const el = document.createElement('void-emoji-picker') as VoidEmojiPicker;
    document.body.appendChild(el);
    await el.ready;
    await el.updateComplete;

    const group = el.querySelector('.void-emoji-picker-tones')!;
    expect(group.getAttribute('role')).toBe('radiogroup');
    expect(group.getAttribute('aria-label')).toBe('Skin tone');
    const radios = Array.from(group.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
    expect(radios.map((r) => r.dataset.tone)).toEqual([...EMOJI_SKIN_TONES]);
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false', 'false', 'false', 'false']);

    const changes: string[] = [];
    el.addEventListener('void-skin-tone-change', (e) => changes.push((e as CustomEvent).detail.value));
    radios[4].click(); // medium-dark
    await el.updateComplete;
    expect(el.skinTone).toBe('medium-dark');
    expect(el.getAttribute('skin-tone')).toBe('medium-dark');
    expect(changes).toEqual(['medium-dark']);
    expect(group.querySelector('[aria-checked="true"]')?.getAttribute('data-tone')).toBe('medium-dark');

    const search = el.querySelector('.void-emoji-picker-search') as HTMLInputElement;
    const picked: string[] = [];
    el.addEventListener('void-select', (e) => picked.push((e as CustomEvent).detail.value));
    for (const q of ['middle finger', 'unicorn']) {
      search.value = q;
      search.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;
      el.querySelector<HTMLButtonElement>('.void-emoji-picker-cell')!.click();
    }
    expect(picked).toEqual(['🖕🏾', '🦄']);

    // Arrow keys move the choice, as in a radio group.
    radios[4].focus();
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(el.skinTone).toBe('dark');
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(el.skinTone).toBe('default');
  });

  it('hides the skin-tone choice with hide-skin-tone and for a custom list without tones', async () => {
    const el = document.createElement('void-emoji-picker') as VoidEmojiPicker;
    el.hideSkinTone = true;
    el.skinTone = 'light';
    document.body.appendChild(el);
    await el.ready;
    await el.updateComplete;
    expect(el.querySelector('.void-emoji-picker-tones')).toBeNull();
    search(el, 'waving hand');
    await el.updateComplete;
    expect(el.querySelector('.void-emoji-picker-cell')?.textContent).toBe('👋🏻');

    const custom = document.createElement('void-emoji-picker') as VoidEmojiPicker;
    custom.emojis = [{ emoji: '🦄', label: 'Unicorn', category: 'mythical' }];
    document.body.appendChild(custom);
    await custom.updateComplete;
    expect(custom.querySelector('.void-emoji-picker-tones')).toBeNull();
    // A custom list opens on All, and tabs without entries are left out.
    expect(Array.from(custom.querySelectorAll('.void-emoji-picker-tab')).map((t) => t.textContent)).toEqual(['All']);
    expect(custom.querySelector('.void-emoji-picker-cell')?.textContent).toBe('🦄');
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

describe('VoidEmojiPicker pictures', () => {
  const entry = (n: number, more: object = {}) => ({ value: `id-${n}`, label: `:name-${n}:`, src: `/e/${n}.png`, ...more });
  async function mount(set: (el: VoidEmojiPicker) => void): Promise<VoidEmojiPicker> {
    const el = document.createElement('void-emoji-picker') as VoidEmojiPicker;
    set(el);
    document.body.appendChild(el);
    await el.ready;
    await el.updateComplete;
    return el;
  }
  const tabs = (el: VoidEmojiPicker) => Array.from(el.querySelectorAll<HTMLButtonElement>('.void-emoji-picker-tab'));
  const cells = (el: VoidEmojiPicker) => Array.from(el.querySelectorAll<HTMLButtonElement>('.void-emoji-picker-cell'));

  it('adds custom entries, given as JSON, after the catalog in a Custom tab', async () => {
    const el = await mount((p) => p.setAttribute('custom', JSON.stringify([entry(1), entry(2)])));
    expect(tabs(el)).toHaveLength(11);
    expect(tabs(el).at(-1)!.textContent).toBe('Custom');
    expect(el.querySelector('[aria-selected="true"]')?.textContent).toBe('Smileys');
    tabs(el).at(-1)!.click();
    await el.updateComplete;
    expect(cells(el).map((c) => c.getAttribute('aria-label'))).toEqual([':name-1:', ':name-2:']);
    const img = cells(el)[0].querySelector('img')!;
    expect([img.getAttribute('src'), img.getAttribute('alt'), img.getAttribute('loading'), img.getAttribute('decoding')]).toEqual([
      '/e/1.png', '', 'lazy', 'async',
    ]);
    const picked: string[] = [];
    el.addEventListener('void-select', (e) => picked.push((e as CustomEvent).detail.value));
    cells(el)[1].click();
    expect(picked).toEqual(['id-2']);
    tabs(el)[0].click();
    await el.updateComplete;
    expect(cells(el)).toHaveLength(EMOJI_CATALOG.length + 2);
  });

  it('gives each category a tab, puts a built-in category in its tab, and returns to the default tab when one goes', async () => {
    const el = await mount((p) => (p.custom = [entry(1, { category: 'Team' }), entry(2, { category: 'flags' }), entry(3)]));
    expect(tabs(el).slice(-3).map((t) => t.textContent)).toEqual(['Flags', 'Team', 'Custom']);
    tabs(el).at(-2)!.click();
    await el.updateComplete;
    expect(cells(el)).toHaveLength(1);
    el.custom = [entry(3)];
    await el.updateComplete;
    expect(tabs(el)).toHaveLength(11);
    expect(el.querySelector('[aria-selected="true"]')?.textContent).toBe('Smileys');
  });

  it('draws src in an emojis list, with emoji as the value', async () => {
    const el = await mount((p) => {
      p.emojis = [{ emoji: ':party:', label: 'Party', category: 'x', src: '/p.png' }, { emoji: '🦄', label: 'Unicorn', category: 'x' }];
      p.quick = [':party:'];
    });
    expect(tabs(el).map((t) => t.textContent)).toEqual(['All']);
    expect(el.querySelectorAll('img')).toHaveLength(2);
    expect(cells(el)[1].textContent).toBe('🦄');
    let value = '';
    el.addEventListener('void-select', (e) => { value = (e as CustomEvent).detail.value; });
    cells(el)[0].click();
    expect(value).toBe(':party:');
  });

  it('shows the label once a picture failed, and tries a new address', async () => {
    const el = await mount((p) => { p.emojis = []; p.custom = [entry(1)]; });
    cells(el)[0].querySelector('img')!.dispatchEvent(new Event('error'));
    await vi.waitFor(() => expect(cells(el)[0].textContent).toBe(':name-1:'));
    expect(el.querySelector('img')).toBeNull();
    el.custom = [entry(1, { src: '/new.png' })];
    await el.updateComplete;
    expect(el.querySelector('img')!.getAttribute('src')).toBe('/new.png');
  });

  it('leaves out and reports entries without value, label or src', async () => {
    const warnings: string[] = [];
    const key = Symbol.for('voidable.dev');
    const prev = (globalThis as Record<symbol, unknown>)[key];
    (globalThis as Record<symbol, unknown>)[key] = { report: (w: { subject: string }) => warnings.push(w.subject) };
    try {
      const el = await mount((p) => { p.custom = [entry(1), { value: 'x', label: 'No picture' } as never]; });
      expect(el.custom).toEqual([entry(1)]);
      expect(warnings).toEqual(['custom']);
    } finally {
      (globalThis as Record<symbol, unknown>)[key] = prev;
    }
  });

  it('keeps focus on its entry when others are added before it, and moves it on when the entry goes', async () => {
    const el = await mount((p) => { p.emojis = []; p.custom = [entry(1), entry(2), entry(3)]; });
    cells(el)[1].focus();
    await el.updateComplete;
    el.custom = [entry(8), entry(9), entry(1), entry(2), entry(3)];
    await el.updateComplete;
    expect(document.activeElement).toBe(cells(el)[3]);
    expect(cells(el)[3].getAttribute('aria-label')).toBe(':name-2:');
    el.custom = [entry(8)];
    await el.updateComplete;
    expect(document.activeElement).toBe(cells(el)[0]);
    el.custom = [];
    await el.updateComplete;
    expect(document.activeElement).toBe(el.querySelector('.void-emoji-picker-search'));
  });

  it('under manual fires void-input, filters no custom entry and remembers quick ones', async () => {
    const el = await mount((p) => { p.manual = true; p.quick = ['id-1']; p.custom = [entry(1), entry(2)]; });
    const typed: string[] = [];
    el.addEventListener('void-input', (e) => typed.push((e as CustomEvent).detail.value));
    search(el, 'unicorn');
    await el.updateComplete;
    expect(typed).toEqual(['unicorn']);
    expect(cells(el).map((c) => c.getAttribute('aria-label'))).toEqual(['Unicorn', ':name-1:', ':name-2:']);
    el.custom = [entry(7)];
    await el.updateComplete;
    expect(cells(el).map((c) => c.getAttribute('aria-label'))).toEqual(['Unicorn', ':name-7:']);
    expect(el.querySelector('.void-emoji-picker-quick-btn')!.getAttribute('aria-label')).toBe(':name-1:');
  });

  it('takes null for the optional keys, as a server writes them', async () => {
    const el = await mount((p) => p.setAttribute('custom', JSON.stringify([entry(1, { still: null, keywords: null, category: null })])));
    expect(tabs(el).at(-1)!.textContent).toBe('Custom');
    search(el, 'name-1');
    await el.updateComplete;
    expect(cells(el)).toHaveLength(1);
  });

  it('fires no void-input without manual', async () => {
    const el = await mount((p) => { p.custom = [entry(1)]; });
    let count = 0;
    el.addEventListener('void-input', () => count++);
    search(el, 'name-1');
    await el.updateComplete;
    expect(count).toBe(0);
    expect(cells(el)).toHaveLength(1);
  });
});

function search(el: VoidEmojiPicker, q: string): void {
  const input = el.querySelector('.void-emoji-picker-search') as HTMLInputElement;
  input.value = q;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('emoji catalog', () => {
  it('holds every fully-qualified Unicode emoji of the nine groups', () => {
    expect(EMOJI_VERSION).toBe('18.0');
    expect(EMOJI_CATALOG.length).toBeGreaterThanOrEqual(1900);
    expect(new Set(EMOJI_CATALOG.map((e) => e.emoji)).size).toBe(EMOJI_CATALOG.length);
    for (const cat of EMOJI_CATEGORIES) {
      expect(EMOJI_CATALOG.filter((e) => e.category === cat).length, cat).toBeGreaterThan(50);
    }
    const finger = EMOJI_CATALOG.find((e) => e.emoji === '🖕');
    expect(finger).toMatchObject({ label: 'Middle finger', category: 'people' });
    for (const emoji of ['😀', '🏳️‍🌈', '🏳️‍⚧️', '🇺🇦', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', '🍆', '🍑', '💩', '🔫', '🚬', '#️⃣']) {
      expect(EMOJI_CATALOG.some((e) => e.emoji === emoji), emoji).toBe(true);
    }
    expect(EMOJI_CATALOG.every((e) => !/[\u{1F3FB}-\u{1F3FF}]/u.test(e.emoji))).toBe(true);
  });

  it('applies skin tones: single code point, U+FE0F replaced, ZWJ and multi-person sequences', () => {
    const entry = (emoji: string) => EMOJI_CATALOG.find((e) => e.emoji === emoji)!;
    const tones = (emoji: string) => EMOJI_SKIN_TONES.map((t) => applySkinTone(entry(emoji), t as EmojiSkinTone));
    expect(tones('👋')).toEqual(['👋', '👋🏻', '👋🏼', '👋🏽', '👋🏾', '👋🏿']);
    expect(applySkinTone(entry('🖕'), 'dark')).toBe('🖕🏿');
    expect(applySkinTone(entry('🕵️'), 'light')).toBe('\u{1F575}\u{1F3FB}');
    expect(applySkinTone(entry('🕵️‍♀️'), 'medium')).toBe('\u{1F575}\u{1F3FD}\u200D\u2640\uFE0F');
    expect(applySkinTone(entry('🧑‍🤝‍🧑'), 'dark')).toBe('🧑🏿‍🤝‍🧑🏿');
    expect(applySkinTone(entry('👩‍❤️‍💋‍👨'), 'light')).toBe('👩🏻‍❤️‍💋‍👨🏻');
    // No tones: unchanged.
    expect(tones('🚀')).toEqual(Array(6).fill('🚀'));
    expect(applySkinTone(entry('👋'), 'purple')).toBe('👋');
    const toneable = EMOJI_CATALOG.filter((e) => e.tones);
    expect(toneable.length).toBeGreaterThan(300);
    expect(toneable.every((e) => e.category === 'people' || e.category === 'activities' || e.category === 'smileys')).toBe(true);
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
