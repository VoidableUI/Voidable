// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidDiff } from '../../src/components/diff.js';
import '../../src/messages/fr.js';
import '../../src/messages/ar.js';

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

async function mount(html: string, lang?: string): Promise<VoidDiff> {
  const wrap = document.createElement('div');
  if (lang) wrap.lang = lang;
  wrap.innerHTML = html;
  document.body.append(wrap);
  const el = wrap.querySelector('void-diff') as VoidDiff;
  await el.updateComplete;
  await tick();
  return el;
}

/** Makes the diff report a content width, then lets the watcher measure (happy-dom lays nothing out). */
function resize(el: VoidDiff, scrollWidth: number, clientWidth: number): void {
  Object.defineProperty(el, 'scrollWidth', { configurable: true, value: scrollWidth });
  Object.defineProperty(el, 'clientWidth', { configurable: true, value: clientWidth });
  (el as unknown as { _overflow: { measure(): void } })._overflow.measure();
}

const HUNK =
  '<void-diff-hunk><void-diff-header>@@ -1,2 +1,2 @@</void-diff-header>' +
  '<void-diff-line old="1" new="1">const a = 1;</void-diff-line>' +
  '<void-diff-line kind="del" old="2">const b = <del>2</del>;</void-diff-line>' +
  '<void-diff-line kind="add" new="2">const b = <ins>3</ins>;</void-diff-line></void-diff-hunk>';
const FULL = `<void-diff line-numbers><void-diff-title>src/app.js</void-diff-title>${HUNK}</void-diff>`;

afterEach(() => {
  document.body.innerHTML = '';
});

describe('VoidDiff', () => {
  it('extends VoidElement and registers as void-diff', () => {
    expect(Object.getPrototypeOf(VoidDiff)).toBe(VoidElement);
    expect(customElements.get('void-diff')).toBe(VoidDiff);
  });

  it('keeps the lines of changed words by default, and reflects hide-underline', async () => {
    const el = await mount(`<void-diff>${HUNK}</void-diff>`);
    expect(el.hideUnderline).toBe(false);
    el.hideUnderline = true;
    await el.updateComplete;
    expect(el.hasAttribute('hide-underline')).toBe(true);
  });

  it('defaults to no line numbers and no wrapping, and reflects both', async () => {
    const el = await mount(`<void-diff>${HUNK}</void-diff>`);
    expect(el.lineNumbers).toBe(false);
    expect(el.wrap).toBe(false);
    el.lineNumbers = true;
    el.wrap = true;
    await el.updateComplete;
    expect(el.hasAttribute('line-numbers')).toBe(true);
    expect(el.hasAttribute('wrap')).toBe(true);
  });

  describe('structure', () => {
    it('renders nothing, moves nothing and writes nothing on a hunk or a line', async () => {
      const wrap = document.createElement('div');
      wrap.innerHTML = `<void-diff>${HUNK}</void-diff>`;
      const html = wrap.firstElementChild!.innerHTML;
      const nodes = Array.from(wrap.firstElementChild!.childNodes);
      document.body.append(wrap);
      const el = wrap.firstElementChild as VoidDiff;
      await el.updateComplete;
      await tick();
      expect(Array.from(el.childNodes)).toEqual(nodes);
      expect(el.innerHTML).toBe(html);
    });

    it('writes nothing on any line of a large diff', async () => {
      const lines = Array.from({ length: 2000 }, (_, i) => `<void-diff-line kind="${i % 3 === 0 ? 'add' : 'context'}" new="${i + 1}">line ${i}</void-diff-line>`).join('');
      const el = await mount(`<void-diff line-numbers><void-diff-hunk>${lines}</void-diff-hunk></void-diff>`);
      resize(el, 2000, 400);
      const all = el.querySelectorAll('void-diff-line');
      expect(all.length).toBe(2000);
      for (const line of Array.from(all)) expect(line.attributes.length).toBe(2);
    });
  });

  describe('text alternatives of the markers', () => {
    it('hands the theme "added" and "removed" as CSS strings', async () => {
      const el = await mount(FULL);
      expect(el.style.getPropertyValue('--_void-diff-added')).toBe('"added"');
      expect(el.style.getPropertyValue('--_void-diff-removed')).toBe('"removed"');
    });

    it('in the language of the page, following a change of language', async () => {
      const el = await mount(FULL, 'fr');
      expect(el.style.getPropertyValue('--_void-diff-added')).toBe('"ajout"');
      expect(el.style.getPropertyValue('--_void-diff-removed')).toBe('"suppression"');
      el.parentElement!.lang = 'ar';
      await tick();
      await el.updateComplete;
      expect(el.style.getPropertyValue('--_void-diff-added')).toBe('"إضافة"');
      expect(el.style.getPropertyValue('--_void-diff-removed')).toBe('"حذف"');
    });
  });

  describe('name', () => {
    it('is a group named by its title, with an id generated only when the title has none', async () => {
      const el = await mount(FULL);
      const title = el.querySelector('void-diff-title')!;
      expect(title.id).toMatch(/^void-diff-title-/);
      expect(el.getAttribute('role')).toBe('group');
      expect(el.getAttribute('aria-labelledby')).toBe(title.id);
      const own = await mount(`<void-diff><void-diff-title id="file">a.rb</void-diff-title>${HUNK}</void-diff>`);
      expect(own.getAttribute('aria-labelledby')).toBe('file');
    });

    it('has no role without a title or a name, and takes a title that arrives later', async () => {
      const el = await mount(`<void-diff>${HUNK}</void-diff>`);
      expect(el.hasAttribute('role')).toBe(false);
      const title = document.createElement('void-diff-title');
      title.textContent = 'late.js';
      el.prepend(title);
      await tick();
      expect(el.getAttribute('role')).toBe('group');
      expect(el.getAttribute('aria-labelledby')).toBe(title.id);
      title.remove();
      await tick();
      expect(el.hasAttribute('role')).toBe(false);
      expect(el.hasAttribute('aria-labelledby')).toBe(false);
    });

    it('keeps a name the author wrote', async () => {
      const el = await mount(`<void-diff aria-label="Changes to the invoice"><void-diff-title>a.js</void-diff-title>${HUNK}</void-diff>`);
      expect(el.getAttribute('aria-label')).toBe('Changes to the invoice');
      expect(el.hasAttribute('aria-labelledby')).toBe(false);
      expect(el.getAttribute('role')).toBe('group');
    });
  });

  describe('keyboard scrolling', () => {
    it('is in the tab order only while a line is wider than it', async () => {
      const el = await mount(FULL);
      expect(el.hasAttribute('tabindex')).toBe(false);
      resize(el, 900, 400);
      expect(el.getAttribute('tabindex')).toBe('0');
      resize(el, 400, 400);
      expect(el.hasAttribute('tabindex')).toBe(false);
    });

    it('keeps a tabindex the author wrote', async () => {
      const el = await mount(`<void-diff tabindex="-1">${HUNK}</void-diff>`);
      resize(el, 900, 400);
      expect(el.getAttribute('tabindex')).toBe('-1');
    });
  });

  describe('morphs', () => {
    it('carries what it wrote onto the server\'s markup, so a morph keeps it', async () => {
      const el = await mount(FULL);
      resize(el, 900, 400);
      const incoming = document.createElement('div');
      incoming.innerHTML = FULL;
      const server = incoming.firstElementChild as HTMLElement;
      el.voidBeforeMorph(server);
      expect(server.getAttribute('tabindex')).toBe('0');
      expect(server.getAttribute('role')).toBe('group');
      expect(server.querySelector('void-diff-title')!.id).toBe(el.querySelector('void-diff-title')!.id);
      expect(server.getAttribute('aria-labelledby')).toBe(el.getAttribute('aria-labelledby'));
      expect(server.style.getPropertyValue('--_void-diff-added')).toBe('"added"');
    });
  });

  describe('commentable', () => {
    it('writes on one line only, even in a large diff: the first that can take a comment', async () => {
      const lines = '<void-diff-line>no number</void-diff-line>' + Array.from({ length: 2000 }, (_, i) => `<void-diff-line new="${i + 1}">line ${i}</void-diff-line>`).join('');
      const el = await mount(`<void-diff commentable line-numbers><void-diff-hunk>${lines}</void-diff-hunk></void-diff>`);
      const written = Array.from(el.querySelectorAll('void-diff-line')).filter(l => l.attributes.length > 1);
      expect(written.length).toBe(1);
      expect(written[0].getAttribute('new')).toBe('1');
      expect(written[0].getAttribute('tabindex')).toBe('0');
      expect(written[0].getAttribute('aria-description')).toBe('Press Enter to comment on this line');
    });

    it('takes the stop off when commentable goes, and finds a new one when its line is removed', async () => {
      const el = await mount(`<void-diff commentable>${HUNK}</void-diff>`);
      const first = el.querySelector('void-diff-line')!;
      expect(first.getAttribute('tabindex')).toBe('0');
      first.remove();
      await tick();
      expect(el.querySelector('void-diff-line[kind="del"]')!.getAttribute('tabindex')).toBe('0');
      el.commentable = false;
      await el.updateComplete;
      expect(el.querySelectorAll('[tabindex]').length).toBe(0);
    });

    it('Enter on the stop fires void-diff-comment with the side and line; keydown events from a thread are ignored', async () => {
      const el = await mount(`<void-diff commentable><void-diff-hunk><void-diff-line kind="del" old="7">a</void-diff-line><void-diff-thread><input></void-diff-thread></void-diff-hunk></void-diff>`);
      const seen: unknown[] = [];
      el.addEventListener('void-diff-comment', e => seen.push((e as CustomEvent).detail));
      const line = el.querySelector('void-diff-line')!;
      line.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      el.querySelector('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      expect(seen).toEqual([{ side: 'left', line: 7 }]);
    });

    it('a morph keeps the stop on the matching line', async () => {
      const markup = `<void-diff commentable>${HUNK}</void-diff>`;
      const el = await mount(markup);
      const incoming = document.createElement('div');
      incoming.innerHTML = markup;
      el.voidBeforeMorph(incoming.firstElementChild as HTMLElement);
      expect(incoming.querySelector('void-diff-line')!.getAttribute('tabindex')).toBe('0');
    });
  });

  describe('split', () => {
    it('a cell takes a comment for its side and line, a spacer none', async () => {
      const el = await mount(
        '<void-diff layout="split" commentable><void-diff-hunk><void-diff-row><void-diff-cell side="left" kind="empty"></void-diff-cell><void-diff-cell side="right" kind="add" line="4">a</void-diff-cell></void-diff-row></void-diff-hunk></void-diff>',
      );
      expect(el.getAttribute('layout')).toBe('split');
      const right = el.querySelector('void-diff-cell[side="right"]')!;
      expect(right.getAttribute('tabindex')).toBe('0');
      expect(el.querySelector('[kind="empty"]')!.hasAttribute('tabindex')).toBe(false);
      const seen: unknown[] = [];
      el.addEventListener('void-diff-comment', e => seen.push((e as CustomEvent).detail));
      right.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }));
      expect(seen).toEqual([{ side: 'right', line: 4 }]);
    });
  });

  describe('collapsible', () => {
    it('makes the title a button that controls the body, and toggles open from it', async () => {
      const el = await mount(`<void-diff collapsible><void-diff-title>a.js</void-diff-title><void-diff-body>${HUNK}</void-diff-body></void-diff>`);
      const title = el.querySelector('void-diff-title')!;
      const body = el.querySelector('void-diff-body')!;
      expect(title.getAttribute('role')).toBe('button');
      expect(title.getAttribute('aria-expanded')).toBe('false');
      expect(title.getAttribute('aria-controls')).toBe(body.id);
      const seen: string[] = [];
      el.addEventListener('void-open', e => seen.push(`open:${(e as CustomEvent).detail.reason}`));
      el.addEventListener('void-close', e => seen.push(`close:${(e as CustomEvent).detail.reason}`));
      title.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      await el.updateComplete;
      expect(el.open).toBe(true);
      expect(title.getAttribute('aria-expanded')).toBe('true');
      title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await el.updateComplete;
      expect(el.open).toBe(false);
      expect(seen).toEqual(['open:trigger', 'close:keyboard']);
    });

    describe('a click that selects text in the title', () => {
      const setup = async () => {
        const el = await mount(`<void-diff collapsible><void-diff-title>src/a.js</void-diff-title>${HUNK}</void-diff>`);
        const title = el.querySelector('void-diff-title')!;
        getSelection()!.removeAllRanges();
        const down = (x = 0, pointerType = 'mouse') => title.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, pointerType }));
        const click = (detail = 1, x = 0) => title.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail, clientX: x }));
        const select = (from: number, to: number) => getSelection()!.setBaseAndExtent(title.firstChild!, from, title.firstChild!, to);
        return { el, down, click, select };
      };

      it('does not toggle when the press left a selection in the title', async () => {
        const { el, down, click, select } = await setup();
        down();
        select(0, 5);
        click();
        expect(el.open).toBe(false);
      });

      it('does not toggle after a mouse drag of more than a few px, but does after a small drift or a drifting tap', async () => {
        const { el, down, click } = await setup();
        down();
        click(1, 30);
        expect(el.open).toBe(false);
        down();
        click(1, 3);
        expect(el.open).toBe(true);
        down(0, 'touch');
        click(1, 10);
        expect(el.open).toBe(false);
      });

      it('toggles when the selection was there before the press, or is elsewhere', async () => {
        const { el, down, click, select } = await setup();
        select(0, 5);
        down();
        click();
        expect(el.open).toBe(true);
        down();
        const line = el.querySelector('void-diff-line')!;
        getSelection()!.selectAllChildren(line);
        click();
        expect(el.open).toBe(false);
      });

      it('toggles on a click with no pointer whatever is selected', async () => {
        const { el, click, select } = await setup();
        select(0, 5);
        click(0);
        expect(el.open).toBe(true);
      });

      it('ends a double-click and a triple-click as it began', async () => {
        const { el, down, click, select } = await setup();
        for (const start of [false, true]) {
          el.open = start;
          getSelection()!.removeAllRanges();
          down();
          click(1);
          expect(el.open).toBe(!start);
          down();
          select(0, 3);
          click(2);
          expect(el.open).toBe(start);
          down();
          select(0, 8);
          click(3);
          expect(el.open).toBe(start);
        }
      });

      it('does not toggle on a second click when the first changed nothing', async () => {
        const { el, down, click } = await setup();
        el.open = true;
        el.addEventListener('void-close', e => e.preventDefault(), { once: true });
        down();
        click(1);
        down();
        click(2);
        expect(el.open).toBe(true);
      });
    });

    it('a control in the title or the actions does not toggle', async () => {
      const el = await mount(`<void-diff collapsible><void-diff-title>a.js <a href="#x">open</a></void-diff-title><void-diff-actions><button>Viewed</button></void-diff-actions>${HUNK}</void-diff>`);
      el.querySelector('a')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      el.querySelector('button')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      await el.updateComplete;
      expect(el.open).toBe(false);
    });

    it('writes nothing on the title without collapsible', async () => {
      const el = await mount(FULL);
      const title = el.querySelector('void-diff-title')!;
      expect(Array.from(title.attributes).map(a => a.name)).toEqual(['id']);
    });
  });

  describe('body', () => {
    it('makes the body the tab stop while it overflows, not the element', async () => {
      const el = await mount(`<void-diff><void-diff-title>a.js</void-diff-title><void-diff-body>${HUNK}</void-diff-body></void-diff>`);
      const body = el.querySelector('void-diff-body') as HTMLElement;
      Object.defineProperty(body, 'scrollWidth', { configurable: true, value: 900 });
      Object.defineProperty(body, 'clientWidth', { configurable: true, value: 400 });
      (el as unknown as { _overflow: { measure(): void } })._overflow.measure();
      expect(body.getAttribute('tabindex')).toBe('0');
      expect(el.hasAttribute('tabindex')).toBe(false);
    });
  });

  describe('expand', () => {
    it('a bare bar is a named button and fires void-diff-expand; a bar with buttons is not', async () => {
      const el = await mount(
        `<void-diff><void-diff-expand id="a" direction="down" start="5" end="9" hunk="h"></void-diff-expand>${HUNK}<void-diff-expand id="b" start="20"><button value="up">Up</button></void-diff-expand></void-diff>`,
      );
      const a = el.querySelector('#a')!;
      const b = el.querySelector('#b')!;
      expect(a.getAttribute('role')).toBe('button');
      expect(a.getAttribute('aria-label')).toBe('Show lines below');
      expect(b.hasAttribute('role')).toBe(false);
      const seen: unknown[] = [];
      el.addEventListener('void-diff-expand', e => seen.push((e as CustomEvent).detail));
      a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      b.querySelector('button')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      expect(seen).toEqual([
        { direction: 'down', start: 5, end: 9, hunk: 'h' },
        { direction: 'up', start: 20, end: null, hunk: null },
      ]);
    });
  });
});
