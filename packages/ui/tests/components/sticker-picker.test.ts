// @vitest-environment happy-dom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidStickerPicker } from '../../src/components/sticker-picker.js';

/** An IntersectionObserver the test drives: `show` reports a target as in sight or not. */
class Sight {
  static all: Sight[] = [];
  targets = new Set<Element>();
  root: Element | null;
  constructor(private callback: (records: { target: Element; isIntersecting: boolean }[]) => void, options: { root?: Element } = {}) {
    this.root = options.root ?? null;
    Sight.all.push(this);
  }
  observe(el: Element) { this.targets.add(el); }
  unobserve(el: Element) { this.targets.delete(el); }
  disconnect() { this.targets.clear(); }
  static show(target: Element, isIntersecting = true) {
    for (const o of Sight.all) if (o.targets.has(target)) o.callback([{ target, isIntersecting }]);
  }
}

beforeEach(() => {
  Sight.all = [];
  vi.stubGlobal('IntersectionObserver', Sight);
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

const entry = (n: number, more: object = {}) => ({ value: `id-${n}`, label: `Name ${n}`, src: `/s/${n}.gif`, ...more });
async function mount(set: (el: VoidStickerPicker) => void = () => {}): Promise<VoidStickerPicker> {
  const el = document.createElement('void-sticker-picker') as VoidStickerPicker;
  set(el);
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}
const cells = (el: Element) => Array.from(el.querySelectorAll<HTMLButtonElement>('.void-sticker-picker-cell'));
const names = (el: Element) => cells(el).map((c) => c.getAttribute('aria-label'));
const tabs = (el: Element) => Array.from(el.querySelectorAll<HTMLButtonElement>('.void-sticker-picker-tab'));
const note = (el: Element) => el.querySelector('.void-sticker-picker-note')?.textContent ?? null;
const part = (el: Element) => el.querySelector<HTMLElement>('void-sticker-picker-empty')!;
const type = async (el: VoidStickerPicker, text: string) => {
  const input = el.querySelector('input')!;
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
};

describe('VoidStickerPicker', () => {
  it('extends VoidElement and registers void-sticker-picker', () => {
    expect(VoidStickerPicker.prototype).toBeInstanceOf(VoidElement);
    expect(customElements.get('void-sticker-picker')).toBe(VoidStickerPicker);
  });

  it('draws the stickers of the JSON attribute in rows of three and selects by value', async () => {
    const el = await mount((p) => p.setAttribute('stickers', JSON.stringify([1, 2, 3, 4].map((n) => entry(n)))));
    expect(el.getAttribute('role')).toBe('region');
    expect(el.getAttribute('aria-label')).toBe('Sticker picker');
    expect(Array.from(el.querySelectorAll('[role="row"]')).map((r) => r.children.length)).toEqual([3, 1]);
    expect(names(el)).toEqual(['Name 1', 'Name 2', 'Name 3', 'Name 4']);
    const seen: unknown[] = [];
    el.addEventListener('void-select', (e) => seen.push((e as CustomEvent).detail));
    cells(el)[3].click();
    expect(seen).toEqual([{ value: 'id-4', label: 'Name 4', item: cells(el)[3] }]);
  });

  it('gives a picture its address once it is in sight, and hides it when it is not', async () => {
    const el = await mount((p) => (p.stickers = [entry(1), entry(2)]));
    const imgs = () => Array.from(el.querySelectorAll('img'));
    expect(imgs().map((i) => i.getAttribute('src'))).toEqual([null, null]);
    Sight.show(cells(el)[0]);
    expect(imgs().map((i) => i.getAttribute('src'))).toEqual(['/s/1.gif', null]);
    const box = cells(el)[0].querySelector('.void-sticker-picker-picture')!;
    Sight.show(cells(el)[0], false);
    expect(box.hasAttribute('data-away')).toBe(true);
    // Out of sight, a new address waits.
    el.stickers = [entry(1, { src: '/new.gif' }), entry(2)];
    await el.updateComplete;
    expect(imgs()[0].getAttribute('src')).toBe('/s/1.gif');
    Sight.show(cells(el)[0]);
    expect(box.hasAttribute('data-away')).toBe(false);
    expect(imgs()[0].getAttribute('src')).toBe('/new.gif');
  });

  it('does not write the address again on a re-render, which would start an animation over', async () => {
    const el = await mount((p) => (p.stickers = [entry(1)]));
    Sight.show(cells(el)[0]);
    const write = vi.spyOn(el.querySelector('img')!, 'setAttribute');
    el.requestUpdate();
    await el.updateComplete;
    expect(write.mock.calls.filter(([name]) => name === 'src')).toEqual([]);
  });

  it('watches again after it was moved in the document', async () => {
    const el = await mount((p) => (p.stickers = [entry(1)]));
    const box = document.createElement('div');
    document.body.appendChild(box);
    box.appendChild(el);
    await el.updateComplete;
    Sight.show(cells(el)[0]);
    expect(el.querySelector('img')!.getAttribute('src')).toBe('/s/1.gif');
  });

  it('loads every picture where there is no IntersectionObserver', async () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const el = await mount((p) => (p.stickers = [entry(1), entry(2)]));
    expect(Array.from(el.querySelectorAll('img')).map((i) => i.getAttribute('src'))).toEqual(['/s/1.gif', '/s/2.gif']);
  });

  it('has a tab per category after All, even for one called "all", and none without categories', async () => {
    const el = await mount((p) => (p.stickers = [entry(1, { category: 'all' }), entry(2, { category: 'Cats' }), entry(3)]));
    expect(tabs(el).map((t) => t.textContent)).toEqual(['All', 'all', 'Cats']);
    expect(tabs(el).map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
    expect(cells(el)).toHaveLength(3);
    tabs(el)[1].click();
    await el.updateComplete;
    expect(names(el)).toEqual(['Name 1']);
    el.stickers = [entry(3)];
    await el.updateComplete;
    expect(tabs(el)).toEqual([]);
    expect(names(el)).toEqual(['Name 3']);
  });

  it('clamps columns to 2–8, and moves by row with them', async () => {
    const el = await mount((p) => { p.columns = 1; p.stickers = [1, 2, 3, 4, 5].map((n) => entry(n)); });
    expect(el.style.getPropertyValue('--_void-sticker-columns')).toBe('2');
    cells(el)[0].focus();
    el.querySelector('[role="grid"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(cells(el)[2]);
    el.columns = 20;
    await el.updateComplete;
    expect(el.style.getPropertyValue('--_void-sticker-columns')).toBe('8');
  });

  it('leaves out and reports entries without value, label or src', async () => {
    const warnings: string[] = [];
    const key = Symbol.for('voidable.dev');
    (globalThis as Record<symbol, unknown>)[key] = { report: (w: { subject: string }) => warnings.push(w.subject) };
    try {
      const el = await mount((p) => { p.stickers = [entry(1), { value: 'x', label: 'No picture' } as never]; });
      expect(names(el)).toEqual(['Name 1']);
      expect(warnings).toEqual(['stickers']);
      el.setAttribute('stickers', '{nope');
      await el.updateComplete;
      expect(el.stickers).toEqual([]);
      expect(warnings).toEqual(['stickers', 'stickers']);
    } finally {
      delete (globalThis as Record<symbol, unknown>)[key];
    }
  });
});

describe('VoidStickerPicker without stickers', () => {
  it('shows the author part, unmoved, and hides it once there are stickers', async () => {
    document.body.innerHTML = '<void-sticker-picker><void-sticker-picker-empty>None <button>Upload</button></void-sticker-picker-empty></void-sticker-picker>';
    const el = document.querySelector('void-sticker-picker') as VoidStickerPicker;
    const empty = part(el);
    await el.updateComplete;
    expect(empty.hidden).toBe(false);
    expect(note(el)).toBeNull();
    expect(el.querySelector('input')).toBeNull();
    el.stickers = [entry(1)];
    await el.updateComplete;
    expect(part(el)).toBe(empty);
    expect(empty.parentElement).toBe(el);
    expect(empty.hidden).toBe(true);
    expect(el.querySelector('input')).not.toBeNull();
    await type(el, 'zzz');
    expect(empty.hidden).toBe(true);
    expect(note(el)).toBe('No stickers found');
  });

  it('says so itself without the part, and follows a part that arrives late or goes', async () => {
    const el = await mount();
    expect(note(el)).toBe('No stickers yet');
    const empty = document.createElement('void-sticker-picker-empty');
    el.appendChild(empty);
    await vi.waitFor(() => expect(note(el)).toBeNull());
    empty.remove();
    await vi.waitFor(() => expect(note(el)).toBe('No stickers yet'));
  });

  it('under manual waits for the first answer, and keeps the search box once there were stickers', async () => {
    document.body.innerHTML = '<void-sticker-picker manual><void-sticker-picker-empty>None</void-sticker-picker-empty></void-sticker-picker>';
    const el = document.querySelector('void-sticker-picker') as VoidStickerPicker;
    await el.updateComplete;
    expect([part(el).hidden, note(el)]).toEqual([true, null]);
    el.stickers = [];
    await el.updateComplete;
    expect(part(el).hidden).toBe(false);
    el.stickers = [entry(1)];
    await el.updateComplete;
    const asked: string[] = [];
    el.addEventListener('void-input', (e) => asked.push((e as CustomEvent).detail.value));
    await type(el, 'zzz');
    expect(names(el)).toEqual(['Name 1']); // unfiltered until the application answers
    el.stickers = [];
    await el.updateComplete;
    expect([part(el).hidden, note(el)]).toEqual([true, 'No stickers found']);
    await type(el, '');
    expect(asked).toEqual(['zzz', '']);
    expect(part(el).hidden).toBe(true); // the answer is on its way
    el.stickers = [];
    await el.updateComplete;
    expect(part(el).hidden).toBe(false);
    expect(el.querySelector('input')).not.toBeNull();
  });

  it('carries what it wrote on the part into the markup of a server morph', async () => {
    const el = await mount((p) => {
      p.innerHTML = '<void-sticker-picker-empty>None</void-sticker-picker-empty>';
      p.stickers = [entry(1)];
    });
    const incoming = document.createElement('div');
    incoming.innerHTML = '<void-sticker-picker><void-sticker-picker-empty>None</void-sticker-picker-empty></void-sticker-picker>';
    el.voidBeforeMorph(incoming.firstElementChild!);
    expect(incoming.querySelector('void-sticker-picker-empty')!.hasAttribute('hidden')).toBe(true);
  });
});
