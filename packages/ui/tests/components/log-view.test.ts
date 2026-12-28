// @vitest-environment happy-dom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import type { VoidLogView } from '../../src/components/log-view.js';
import '../../src/components/log-view.js';
import '../../src/messages/fr.js';

const PARTS =
  '<void-log-view-header><void-log-view-title>api</void-log-view-title><void-log-view-search><input type="search"></void-log-view-search><void-log-view-count></void-log-view-count>' +
  '<void-log-view-previous><button type="button"></button></void-log-view-previous><void-log-view-next><button type="button">Down</button></void-log-view-next><void-log-view-copy><button type="button"></button></void-log-view-copy></void-log-view-header>' +
  '<void-log-view-body></void-log-view-body><void-log-view-latest><button type="button"></button></void-log-view-latest>';

/** happy-dom lays nothing out: give the body a height, so the first lines are drawn. */
async function settle(el: VoidLogView): Promise<void> {
  const body = el.querySelector('void-log-view-body');
  if (body) Object.defineProperty(body, 'clientHeight', { configurable: true, value: 200 });
  await el.updateComplete;
  await new Promise((r) => setTimeout(r, 0));
  (el as unknown as { _draw(): void })._draw();
}

async function mount(html = `<void-log-view>${PARTS}</void-log-view>`, lang = 'en'): Promise<VoidLogView> {
  const wrap = document.createElement('div');
  wrap.lang = lang;
  wrap.innerHTML = html;
  document.body.append(wrap);
  const el = wrap.querySelector('void-log-view') as VoidLogView;
  await settle(el);
  return el;
}

const shown = (el: Element) => Array.from(el.querySelectorAll('[data-void-log-text]'), (t) => t.textContent);

let written: string[] = [];
beforeEach(() => {
  written = [];
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (text: string) => (written.push(text), Promise.resolve()) } });
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('VoidLogView: append', () => {
  it('takes an array as complete lines, and a string or an entry as a chunk', async () => {
    const el = await mount();
    el.append(['a', 'b\n', { text: 'c\nd' }]);
    expect(el.text).toBe('a\nb\nc\nd');
    el.append('e');
    el.append('f\ng');
    el.append({ text: 'h' });
    expect(el.text).toBe('a\nb\nc\nd\nef\ngh');
    el.append(['i']);
    expect(el.text).toBe('a\nb\nc\nd\nef\ngh\ni');
    expect(el.lineCount).toBe(7);
  });

  it('keeps an open line per stream, with the time of its first chunk', async () => {
    const el = await mount('<void-log-view copy-time><void-log-view-body></void-log-view-body></void-log-view>');
    el.append({ text: 'a', time: 1000, stream: 'stdout' });
    el.append({ text: 'x\n', stream: 'stderr' });
    el.append({ text: 'b\n', time: 2000, stream: 'stdout' });
    expect(el.text).toBe('1970-01-01T00:00:01.000Z ab\nx');
  });

  it('opens no line for a chunk that only resets a colour, keeps empty lines and reads CRLF', async () => {
    const el = await mount();
    el.append('a\r\n\r\nb\r');
    el.append('\n\x1b[0m');
    expect(el.text).toBe('a\n\nb');
    el.append('10%');
    el.append('\r20%');
    expect(el.text).toBe('a\n\nb\n20%');
  });

  it('ignores a time that is not one', async () => {
    const el = await mount('<void-log-view copy-time show-time><void-log-view-body></void-log-view-body></void-log-view>');
    el.append(['nonsense', NaN, 1e20, null, new Date(NaN)].map((time) => ({ text: 'x', time: time as string })));
    await settle(el);
    expect(el.text).toBe('x\nx\nx\nx\nx');
    expect(el.querySelector('time')).toBeNull();
  });

  it('still appends a node as a child', async () => {
    const el = await mount();
    const p = document.createElement('p');
    el.append(p);
    expect(p.parentElement).toBe(el);
    expect(el.lineCount).toBe(0);
  });

  it('holds lines added before it is in the page', async () => {
    const el = document.createElement('void-log-view') as VoidLogView;
    el.append(['early']);
    el.innerHTML = PARTS;
    document.body.appendChild(el);
    await settle(el);
    expect(shown(el)).toEqual(['early']);
  });

  it('keeps max-lines lines, also when it is lowered, and clear() empties it', async () => {
    const el = await mount();
    el.append('open');
    el.maxLines = 2;
    el.append(['a', 'b', 'c']);
    expect(el.text).toBe('b\nc');
    el.maxLines = 1;
    await settle(el);
    expect(el.text).toBe('c');
    el.clear();
    expect([el.text, el.lineCount]).toEqual(['', 0]);
    el.append(['new']);
    await settle(el);
    expect(shown(el)).toEqual(['new']);
  });
});

describe('VoidLogView: parts', () => {
  it('names the body and the empty controls, and leaves names of the author', async () => {
    const el = await mount(undefined, 'fr');
    const body = el.querySelector('void-log-view-body')!;
    expect([body.getAttribute('role'), body.getAttribute('aria-live'), body.getAttribute('tabindex')]).toEqual(['log', 'off', '0']);
    expect(body.getAttribute('aria-labelledby')).toBe(el.querySelector('void-log-view-title')!.id);
    expect(el.querySelector('input')!.getAttribute('aria-label')).toBe('Rechercher dans le journal');
    expect(Array.from(el.querySelectorAll('button'), (b) => b.getAttribute('aria-label'))).toEqual(['Résultat précédent', null, 'Copier le journal', 'Aller à la fin']);
  });

  it('is named by aria-label over its title, and "Log" without either', async () => {
    const labelled = await mount(`<void-log-view aria-label="Build log">${PARTS}</void-log-view>`);
    const body = labelled.querySelector('void-log-view-body')!;
    expect([body.getAttribute('aria-label'), body.hasAttribute('aria-labelledby')]).toEqual(['Build log', false]);
    const bare = await mount('<void-log-view><void-log-view-body></void-log-view-body></void-log-view>');
    expect(bare.querySelector('void-log-view-body')!.getAttribute('aria-label')).toBe('Log');
  });

  it('draws again in a body that is replaced, and after its content is removed', async () => {
    const el = await mount();
    el.append(['a']);
    await settle(el);
    el.querySelector('void-log-view-body')!.replaceWith(document.createElement('void-log-view-body'));
    await settle(el);
    expect(shown(el)).toEqual(['a']);
    el.querySelector('void-log-view-body')!.innerHTML = '';
    await settle(el);
    expect(shown(el)).toEqual(['a']);
  });

  it('keeps the element the theme sizes marked through every pass', async () => {
    const el = await mount();
    el.requestUpdate();
    await settle(el);
    el.showTime = true;
    await settle(el);
    expect(el.querySelectorAll('void-log-view-body > [data-void-log]')).toHaveLength(1);
  });

  it('a restored snapshot has the server\'s lines, once, and leaves a script\'s lines to the script', async () => {
    const server = Array.from({ length: 300 }, (_, i) => `\x1b[31mline ${i}\x1b[0m`).join('\n');
    const el = await mount(`<void-log-view>${PARTS.replace('<void-log-view-body>', `<void-log-view-body>\n${server}\n`)}</void-log-view>`);
    el.append(['added']);
    await settle(el);
    expect(el.lineCount).toBe(301);
    expect(shown(el).length).toBeLessThan(100);
    for (const copy of [el.cloneNode(true) as VoidLogView, null]) {
      const again = await mount(copy ? '<void-log-view></void-log-view>' : el.outerHTML);
      const restored = copy ?? again;
      if (copy) again.replaceWith(copy);
      await settle(restored);
      expect(restored.text).toBe(Array.from({ length: 300 }, (_, i) => `line ${i}`).join('\n'));
      expect(restored.querySelectorAll('[data-void-log]')).toHaveLength(1);
      expect(restored.querySelector('[data-ink="red"]')!.textContent).toBe('line 0');
    }
    el.clear();
    const cleared = await mount(el.outerHTML);
    expect(cleared.lineCount).toBe(0);
  });

  it('gives the server\'s markup its lines before a morph', async () => {
    const el = await mount();
    el.append(['a', 'b']);
    el.search('b');
    await settle(el);
    const incoming = document.createElement('void-log-view');
    incoming.innerHTML = PARTS;
    el.voidBeforeMorph(incoming);
    expect(shown(incoming)).toEqual(['a', 'b']);
    expect(incoming.querySelector('void-log-view-count')!.textContent).toBe('1 of 1');
    expect(incoming.querySelectorAll('[data-void-announcer]')).toHaveLength(1);
  });
});

describe('VoidLogView: search', () => {
  it('keeps the current match while lines arrive, grow and are dropped', async () => {
    const el = await mount();
    el.append(['x1', 'x2', 'x3']);
    expect(el.search('X')).toBe(3);
    el.findNext();
    expect(el.matchIndex).toBe(1);
    el.append('x');
    el.append('x');
    expect([el.matchCount, el.matchIndex]).toEqual([5, 1]);
    el.append({ text: 'y\n', stream: 'stderr' });
    el.append('x');
    expect([el.matchCount, el.matchIndex]).toEqual([6, 1]);
    el.append('\rnone');
    expect([el.matchCount, el.matchIndex]).toEqual([3, 1]);
    el.maxLines = 4;
    el.append([]);
    expect([el.matchCount, el.matchIndex]).toEqual([2, 0]);
    el.maxLines = 1;
    el.append(['z']);
    expect([el.matchCount, el.matchIndex]).toEqual([0, -1]);
    expect(el.search('')).toBe(0);
  });

  it('takes the term literally and does not split a character', async () => {
    const el = await mount();
    el.append(['a.b [x] (y) \\ / - İstanbul 👍']);
    for (const term of ['a.b', '[x]', '(y)', '\\', '/', '-', '👍', 'İ']) expect(el.search(term), term).toBe(1);
    expect(el.search('a-b')).toBe(0);
    expect(el.search('.*')).toBe(0);
  });

  it('announces the matches once typing pauses', async () => {
    const el = await mount();
    el.append(['one', 'two']);
    vi.useFakeTimers();
    const input = el.querySelector('input')!;
    input.value = 'o';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const live = el.querySelector('[role="status"]')!;
    expect(live.textContent).toBe('');
    vi.advanceTimersByTime(600);
    expect(live.textContent).toBe('1 of 2');
  });
});

describe('VoidLogView: copy and events', () => {
  it('copies the whole log and says so', async () => {
    const el = await mount();
    el.append(Array.from({ length: 1000 }, (_, i) => `\x1b[31m${i}\x1b[0m`));
    const heard: string[] = [];
    document.addEventListener('void-copy', (e) => heard.push((e as CustomEvent).detail.value), { once: true });
    expect(await el.copy()).toBe(true);
    expect(written[0]!.split('\n')).toHaveLength(1000);
    expect(heard).toEqual(written);
    expect(el.querySelector('void-log-view-copy')!.hasAttribute('copied')).toBe(true);
  });

  it('shows and announces a copy the browser refused, and fires no event', async () => {
    const el = await mount();
    el.append(['a']);
    const heard = vi.fn();
    el.addEventListener('void-copy', heard);
    const refuse = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    expect(await el.copy()).toBe(false);
    refuse.mockRestore();
    expect(heard).not.toHaveBeenCalled();
    const part = el.querySelector('void-log-view-copy')!;
    expect(part.hasAttribute('copied')).toBe(false);
    expect(part.hasAttribute('failed')).toBe(true);
    expect(el.querySelector('[data-void-announcer]')!.textContent).toBe('Could not copy');
  });

  it('fires void-follow and void-unfollow on change only, without bubbling', async () => {
    const heard: string[] = [];
    const listen = (e: Event) => heard.push(`${e.type}:${(e as CustomEvent).detail.reason}:${e.bubbles}`);
    document.addEventListener('void-unfollow', listen, true);
    document.addEventListener('void-follow', listen, true);
    const el = await mount(`<void-log-view follow>${PARTS}</void-log-view>`);
    expect(heard).toEqual([]);
    el.follow = false;
    await settle(el);
    el.querySelector<HTMLElement>('void-log-view-latest button')!.click();
    await settle(el);
    expect(heard).toEqual(['void-unfollow:api:false', 'void-follow:trigger:false']);
    document.removeEventListener('void-unfollow', listen, true);
    document.removeEventListener('void-follow', listen, true);
  });
});
