// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidSidebar } from '../../src/components/sidebar.js';

const TAG = 'void-sidebar';

async function mount(props: Partial<VoidSidebar> = {}): Promise<VoidSidebar> {
  const el = document.createElement(TAG) as VoidSidebar;
  Object.assign(el, props);
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

const widthVar = (el: HTMLElement) => el.style.getPropertyValue('--_void-sidebar-width');

afterEach(() => {
  document.body.innerHTML = '';
});

describe('VoidSidebar', () => {
  describe('class', () => {
    it('extends VoidElement', () => {
      expect(VoidSidebar.prototype).toBeInstanceOf(VoidElement);
    });

    it('is registered as void-sidebar', () => {
      expect(customElements.get(TAG)).toBe(VoidSidebar);
    });
  });

  describe('default property values', () => {
    const el = document.createElement(TAG) as VoidSidebar;
    it('collapsed defaults to false', () => expect(el.collapsed).toBe(false));
    it('width is unset, so the token decides', () => expect(el.width).toBeNull());
    it('collapsedWidth is unset, so the collapsed token decides', () =>
      expect(el.collapsedWidth).toBeNull());
    it('side defaults to "start"', () => expect(el.side).toBe('start'));
  });

  describe('attribute reflection', () => {
    it('reflects collapsed, width, collapsedWidth and side', async () => {
      const el = await mount({ collapsed: true, width: '300px', collapsedWidth: '48px', side: 'end' });
      expect(el.hasAttribute('collapsed')).toBe(true);
      expect(el.getAttribute('width')).toBe('300px');
      expect(el.getAttribute('collapsed-width')).toBe('48px');
      expect(el.getAttribute('side')).toBe('end');
    });

    it('reads the collapsed attribute', async () => {
      const el = await mount();
      el.setAttribute('collapsed', '');
      await el.updateComplete;
      expect(el.collapsed).toBe(true);
    });
  });

  describe('ARIA', () => {
    it('is a navigation landmark with an accessible name', async () => {
      const el = await mount();
      expect(el.getAttribute('role')).toBe('navigation');
      expect(el.getAttribute('aria-label')).toBe('Sidebar navigation');
    });
  });

  describe('width variable', () => {
    it('sets the width override to the expanded width when open', async () => {
      const el = await mount({ width: '280px', collapsedWidth: '56px' });
      expect(widthVar(el)).toBe('280px');
    });

    it('sets the width override to the collapsed width when collapsed', async () => {
      const el = await mount({ width: '280px', collapsedWidth: '56px', collapsed: true });
      expect(widthVar(el)).toBe('56px');
    });

    it('updates when collapsed toggles', async () => {
      const el = await mount({ width: '280px', collapsedWidth: '56px' });
      el.collapsed = true;
      await el.updateComplete;
      expect(widthVar(el)).toBe('56px');
      el.collapsed = false;
      await el.updateComplete;
      expect(widthVar(el)).toBe('280px');
    });

    it('updates when width changes while expanded', async () => {
      const el = await mount({ width: '280px' });
      el.width = '320px';
      await el.updateComplete;
      expect(widthVar(el)).toBe('320px');
    });

    it('updates when collapsedWidth changes while collapsed', async () => {
      const el = await mount({ collapsed: true, collapsedWidth: '56px' });
      el.collapsedWidth = '64px';
      await el.updateComplete;
      expect(widthVar(el)).toBe('64px');
    });

    it('does not apply the collapsed width while expanded', async () => {
      const el = await mount({ width: '280px', collapsedWidth: '56px' });
      el.collapsedWidth = '10px';
      await el.updateComplete;
      expect(widthVar(el)).toBe('280px');
    });

    it('writes nothing by default, so the theme tokens decide and no self-reference exists (#122)', async () => {
      const el = await mount();
      expect(widthVar(el)).toBe('');
      expect(el.style.getPropertyValue('--void-sidebar-width')).toBe('');
      el.collapsed = true;
      await el.updateComplete;
      expect(widthVar(el)).toBe('');
    });

    it('leaves a --void-sidebar-width the author set on the element alone', async () => {
      const el = await mount();
      el.style.setProperty('--void-sidebar-width', '287px');
      el.collapsed = true;
      await el.updateComplete;
      expect(el.style.getPropertyValue('--void-sidebar-width')).toBe('287px');
    });

    it('removing the width attribute clears the override', async () => {
      const el = await mount({ width: '280px' });
      el.removeAttribute('width');
      await el.updateComplete;
      expect(widthVar(el)).toBe('');
    });
  });

  describe('void-collapse and void-expand events', () => {
    it('is dispatched by toggle() with the new collapsed state', async () => {
      const el = await mount();
      const details: unknown[] = [];
      el.addEventListener('void-collapse', (e) => details.push(['collapse', (e as CustomEvent).detail]));
      el.addEventListener('void-expand', (e) => details.push(['expand', (e as CustomEvent).detail]));
      el.toggle();
      await el.updateComplete;
      el.toggle(false);
      el.toggle(false);
      await el.updateComplete;
      expect(details).toEqual([['collapse', { reason: 'api' }], ['expand', { reason: 'api' }]]);
      expect(el.collapsed).toBe(false);
    });

    it('is not dispatched when collapsed is set in code or by the server', async () => {
      const el = await mount();
      let count = 0;
      for (const name of ['void-collapse', 'void-expand']) el.addEventListener(name, () => count++);
      el.collapsed = true;
      await el.updateComplete;
      el.removeAttribute('collapsed');
      await el.updateComplete;
      expect(count).toBe(0);
      expect(el.collapsed).toBe(false);
    });

    it('does not bubble, like void-open and void-close', async () => {
      const el = await mount();
      let ev: CustomEvent | null = null;
      el.addEventListener('void-collapse', (e) => { ev = e as CustomEvent; }, { once: true });
      el.toggle();
      await el.updateComplete;
      expect(ev!.bubbles).toBe(false);
    });

    it('is not dispatched for width changes', async () => {
      const el = await mount();
      let count = 0;
      for (const name of ['void-collapse', 'void-expand']) el.addEventListener(name, () => count++);
      el.width = '1px';
      await el.updateComplete;
      expect(count).toBe(0);
    });

    it('is not dispatched on initial render', async () => {
      const el = document.createElement(TAG) as VoidSidebar;
      let count = 0;
      for (const name of ['void-collapse', 'void-expand']) el.addEventListener(name, () => count++);
      document.body.appendChild(el);
      await el.updateComplete;
      expect(count).toBe(0);
    });
  });

  describe('resizing', () => {
    const SEP = 'void-sidebar-separator';

    async function settle(): Promise<void> {
      for (let i = 0; i < 3; i++) {
        await new Promise(r => setTimeout(r, 0));
        await Promise.all(Array.from(document.querySelectorAll(TAG)).map(e => (e as VoidSidebar).updateComplete));
      }
    }

    async function mountHtml(html: string): Promise<VoidSidebar> {
      const wrap = document.createElement('div');
      wrap.innerHTML = html.trim();
      document.body.appendChild(wrap);
      await settle();
      return wrap.querySelector(TAG) as VoidSidebar;
    }

    const resizable = (attrs = '', inner = `<a href="/">Home</a><${SEP}></${SEP}>`) =>
      mountHtml(`<void-sidebar resizable width="240px" min-width="180px" max-width="480px" ${attrs}>${inner}</void-sidebar>`);

    const sepOf = (el: Element) => el.querySelector(SEP) as HTMLElement;

    function record(el: VoidSidebar): Array<{ width: string; bubbles: boolean }> {
      const out: Array<{ width: string; bubbles: boolean }> = [];
      el.addEventListener('void-resize', e => out.push({ ...(e as CustomEvent).detail, bubbles: e.bubbles }));
      return out;
    }

    function key(target: Element, k: string, init: KeyboardEventInit = {}): KeyboardEvent {
      const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });
      target.dispatchEvent(e);
      return e;
    }

    function pointer(target: Element, type: string, clientX: number, pointerId = 1): void {
      target.dispatchEvent(new PointerEvent(type, { clientX, pointerId, pointerType: 'mouse', button: 0, bubbles: true, cancelable: true }));
    }

    it('reflects resizable, min-width and max-width', async () => {
      const el = await mount({ resizable: true, minWidth: '180px', maxWidth: '30rem' });
      expect(el.hasAttribute('resizable')).toBe(true);
      expect(el.getAttribute('min-width')).toBe('180px');
      expect(el.getAttribute('max-width')).toBe('30rem');
    });

    it('makes the separator a named, focusable vertical separator with its value in pixels', async () => {
      const el = await resizable();
      const sep = sepOf(el);
      expect(sep.getAttribute('role')).toBe('separator');
      expect(sep.getAttribute('aria-orientation')).toBe('vertical');
      expect(sep.getAttribute('tabindex')).toBe('0');
      expect(sep.getAttribute('aria-label')).toBe('Resize sidebar');
      expect(sep.getAttribute('aria-valuenow')).toBe('240');
      expect(sep.getAttribute('aria-valuemin')).toBe('180');
      expect(sep.getAttribute('aria-valuemax')).toBe('480');
      expect(el.id).not.toBe('');
      expect(sep.getAttribute('aria-controls')).toBe(el.id);
      expect(sep.hasAttribute('aria-disabled')).toBe(false);
    });

    it('keeps an author id on the sidebar and an author name on the separator', async () => {
      const el = await resizable('id="nav"', `<${SEP} aria-label="Width of the navigation"></${SEP}>`);
      expect(el.id).toBe('nav');
      expect(sepOf(el).getAttribute('aria-controls')).toBe('nav');
      expect(sepOf(el).getAttribute('aria-label')).toBe('Width of the navigation');
    });

    it('leaves the separator inert without resizable, and takes its wiring off when resizable goes', async () => {
      const plain = await mountHtml(`<void-sidebar width="240px"><${SEP}></${SEP}></void-sidebar>`);
      for (const name of ['role', 'tabindex', 'aria-valuenow', 'aria-label']) expect(sepOf(plain).hasAttribute(name)).toBe(false);
      const el = await resizable();
      el.resizable = false;
      await settle();
      for (const name of ['role', 'tabindex', 'aria-valuenow', 'aria-controls', 'aria-label']) expect(sepOf(el).hasAttribute(name)).toBe(false);
      const events = record(el);
      key(sepOf(el), 'ArrowRight');
      expect(events).toEqual([]);
      expect(widthVar(el)).toBe('240px');
    });

    it('turns resizing off while collapsed', async () => {
      const el = await resizable();
      el.collapsed = true;
      await settle();
      const sep = sepOf(el);
      expect(sep.hasAttribute('tabindex')).toBe(false);
      expect(sep.getAttribute('aria-disabled')).toBe('true');
      const events = record(el);
      key(sep, 'ArrowRight');
      pointer(sep, 'pointerdown', 100);
      pointer(sep, 'pointermove', 200);
      pointer(sep, 'pointerup', 200);
      expect(events).toEqual([]);
      el.collapsed = false;
      await settle();
      expect(sep.getAttribute('tabindex')).toBe('0');
      expect(widthVar(el)).toBe('240px');
    });

    it('does not change the width on upgrade', async () => {
      const el = await resizable();
      expect(widthVar(el)).toBe('240px');
    });

    describe('keys', () => {
      it('arrows step by 10px, Shift + arrows by 50px, one void-resize per press', async () => {
        const el = await resizable();
        const events = record(el);
        key(sepOf(el), 'ArrowRight');
        expect(widthVar(el)).toBe('250px');
        key(sepOf(el), 'ArrowRight', { shiftKey: true });
        expect(widthVar(el)).toBe('300px');
        key(sepOf(el), 'ArrowLeft');
        expect(widthVar(el)).toBe('290px');
        key(sepOf(el), 'ArrowLeft', { shiftKey: true });
        expect(widthVar(el)).toBe('240px');
        expect(events).toEqual([
          { width: '250px', bubbles: false },
          { width: '300px', bubbles: false },
          { width: '290px', bubbles: false },
          { width: '240px', bubbles: false },
        ]);
        expect(sepOf(el).getAttribute('aria-valuenow')).toBe('240');
      });

      it('Home and End go to min-width and max-width, and the width is clamped', async () => {
        const el = await resizable();
        const events = record(el);
        key(sepOf(el), 'End');
        expect(widthVar(el)).toBe('480px');
        key(sepOf(el), 'ArrowRight');
        expect(widthVar(el)).toBe('480px');
        key(sepOf(el), 'Home');
        expect(widthVar(el)).toBe('180px');
        key(sepOf(el), 'ArrowLeft', { shiftKey: true });
        expect(widthVar(el)).toBe('180px');
        expect(events.map(e => e.width)).toEqual(['480px', '180px']);
        expect(sepOf(el).getAttribute('aria-valuenow')).toBe('180');
      });

      it('resolves rem lengths for the bounds', async () => {
        const el = await mountHtml(`<void-sidebar resizable width="240px" min-width="10rem" max-width="20rem"><${SEP}></${SEP}></void-sidebar>`);
        const root = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
        expect(sepOf(el).getAttribute('aria-valuemin')).toBe(String(Math.round(10 * root)));
        expect(sepOf(el).getAttribute('aria-valuemax')).toBe(String(Math.round(20 * root)));
      });

      it('swaps the arrows for side="end", so the separator follows the arrow', async () => {
        const el = await resizable('side="end"');
        key(sepOf(el), 'ArrowLeft');
        expect(widthVar(el)).toBe('250px');
        key(sepOf(el), 'ArrowRight', { shiftKey: true });
        expect(widthVar(el)).toBe('200px');
      });

      it('Enter restores the authored width', async () => {
        const el = await resizable();
        key(sepOf(el), 'End');
        const events = record(el);
        key(sepOf(el), 'Enter');
        expect(widthVar(el)).toBe('240px');
        expect(events.map(e => e.width)).toEqual(['240px']);
        key(sepOf(el), 'Enter');
        expect(events).toHaveLength(1);
      });

      it('does nothing for an event already defaultPrevented, and follows the keys attribute', async () => {
        const el = await resizable(`keys='{"increment":["+"],"reset":[]}'`);
        sepOf(el).addEventListener('keydown', e => { if (e.key === 'Home') e.preventDefault(); });
        key(sepOf(el), 'Home');
        expect(widthVar(el)).toBe('240px');
        key(sepOf(el), 'ArrowRight');
        expect(widthVar(el)).toBe('240px');
        key(sepOf(el), '+');
        expect(widthVar(el)).toBe('250px');
        key(sepOf(el), 'Enter');
        expect(widthVar(el)).toBe('250px');
      });

      it('ignores keys from elsewhere in the sidebar', async () => {
        const el = await resizable();
        key(el.querySelector('a')!, 'End');
        expect(widthVar(el)).toBe('240px');
      });

      it('binds no modifier chord by default', () => {
        for (const bindings of Object.values(VoidSidebar.keyMap)) {
          for (const b of bindings) expect(b).not.toMatch(/(Control|Ctrl|Alt|Meta)\+/);
        }
      });
    });

    describe('pointer', () => {
      it('follows the pointer and fires void-resize once, at the end of the drag', async () => {
        const el = await resizable();
        const events = record(el);
        const sep = sepOf(el);
        pointer(sep, 'pointerdown', 240);
        expect(el.hasAttribute('dragging')).toBe(true);
        pointer(sep, 'pointermove', 260);
        expect(widthVar(el)).toBe('260px');
        pointer(sep, 'pointermove', 300);
        expect(widthVar(el)).toBe('300px');
        expect(events).toEqual([]);
        pointer(sep, 'pointerup', 300);
        expect(el.hasAttribute('dragging')).toBe(false);
        expect(events).toEqual([{ width: '300px', bubbles: false }]);
        expect(sep.getAttribute('aria-valuenow')).toBe('300');
      });

      it('clamps to min-width and max-width while dragging', async () => {
        const el = await resizable();
        const events = record(el);
        const sep = sepOf(el);
        pointer(sep, 'pointerdown', 240);
        pointer(sep, 'pointermove', 1000);
        expect(widthVar(el)).toBe('480px');
        pointer(sep, 'pointermove', -1000);
        expect(widthVar(el)).toBe('180px');
        pointer(sep, 'pointerup', -1000);
        expect(events.map(e => e.width)).toEqual(['180px']);
      });

      it('flips the direction for side="end"', async () => {
        const el = await resizable('side="end"');
        const sep = sepOf(el);
        pointer(sep, 'pointerdown', 500);
        pointer(sep, 'pointermove', 450);
        pointer(sep, 'pointerup', 450);
        expect(widthVar(el)).toBe('290px');
      });

      it('fires nothing for a press without movement, or for another pointer', async () => {
        const el = await resizable();
        const events = record(el);
        const sep = sepOf(el);
        pointer(sep, 'pointerdown', 240);
        pointer(sep, 'pointermove', 300, 2);
        pointer(sep, 'pointerup', 300, 2);
        expect(widthVar(el)).toBe('240px');
        pointer(sep, 'pointerup', 240);
        expect(events).toEqual([]);
      });

      it('a double-click restores the authored width', async () => {
        const el = await resizable();
        const sep = sepOf(el);
        pointer(sep, 'pointerdown', 240);
        pointer(sep, 'pointermove', 340);
        pointer(sep, 'pointerup', 340);
        const events = record(el);
        sep.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
        expect(widthVar(el)).toBe('240px');
        expect(events.map(e => e.width)).toEqual(['240px']);
      });

      it('collapsing during a drag ends it without an event', async () => {
        const el = await resizable();
        const events = record(el);
        const sep = sepOf(el);
        pointer(sep, 'pointerdown', 240);
        pointer(sep, 'pointermove', 300);
        el.collapsed = true;
        await settle();
        pointer(sep, 'pointerup', 300);
        expect(el.hasAttribute('dragging')).toBe(false);
        expect(events).toEqual([]);
      });
    });

    it('a new width attribute replaces the dragged width', async () => {
      const el = await resizable();
      key(sepOf(el), 'End');
      el.width = '300px';
      await settle();
      expect(widthVar(el)).toBe('300px');
      expect(sepOf(el).getAttribute('aria-valuenow')).toBe('300');
    });

    it('wires a separator added late, and takes its wiring off when it is removed', async () => {
      const el = await resizable('', '<a href="/">Home</a>');
      const sep = document.createElement(SEP);
      el.append(sep);
      await settle();
      expect(sep.getAttribute('role')).toBe('separator');
      expect(sep.getAttribute('tabindex')).toBe('0');
      sep.remove();
      await settle();
      expect(sep.hasAttribute('role')).toBe(false);
      expect(sep.hasAttribute('tabindex')).toBe(false);
    });

    it('hands the theme the visible box while there is a separator to place, and takes it back after', async () => {
      const el = await resizable();
      const measured = ['--_void-sidebar-view', '--_void-sidebar-padding-top', '--_void-sidebar-padding-edge', '--_void-sidebar-gap'];
      for (const name of measured) expect(el.style.getPropertyValue(name)).toMatch(/px$/);
      el.resizable = false;
      await settle();
      for (const name of measured) expect(el.style.getPropertyValue(name)).toBe('');
      expect(widthVar(el)).toBe('240px');
    });

    it('only the direct-child separator is wired', async () => {
      const el = await resizable('', `<div><${SEP}></${SEP}></div>`);
      expect(sepOf(el).hasAttribute('role')).toBe(false);
    });

    it('keeps the dragged width and the separator wiring through a server morph', async () => {
      const el = await resizable('id="nav"');
      key(sepOf(el), 'End');
      const tpl = document.createElement('template');
      tpl.innerHTML = `<void-sidebar id="nav" resizable width="240px" min-width="180px" max-width="480px"><a href="/">Home</a><${SEP}></${SEP}></void-sidebar>`;
      const incoming = tpl.content.firstElementChild as HTMLElement;
      el.voidBeforeMorph(incoming);
      expect(incoming.style.getPropertyValue('--_void-sidebar-width')).toBe('480px');
      const inSep = incoming.querySelector(SEP)!;
      expect(inSep.getAttribute('role')).toBe('separator');
      expect(inSep.getAttribute('aria-valuenow')).toBe('480');
      expect(inSep.getAttribute('tabindex')).toBe('0');
    });
  });

  describe('a count of 0 in the rail', () => {
    const link = (count: string, id = 'n') => `<a href="#${id}"><svg aria-hidden="true"></svg><span>Inbox</span><void-spacer></void-spacer><span id="${id}">${count}</span></a>`;
    const nav = async (links: string, collapsed = true) => {
      const el = await mount({ collapsed });
      el.innerHTML = `<void-nav-links>${links}</void-nav-links>`;
      await tick();
      return el;
    };
    const tick = () => new Promise((r) => setTimeout(r, 0));
    const zero = (id = 'n') => document.getElementById(id)!.hasAttribute('data-void-zero');

    it('is marked, with white space around it too, and no other number is', async () => {
      await nav(link('0', 'a') + link(' \n 0 ', 'b') + link('1', 'c') + link('10', 'd') + link('', 'e') + '<a href="#f">F<void-badge id="f">0</void-badge></a>');
      expect(['a', 'b', 'c', 'd', 'e', 'f'].map(zero)).toEqual([true, true, false, false, false, true]);
    });

    it('is marked when the markup is there before the sidebar connects', async () => {
      document.body.innerHTML = `<void-sidebar collapsed><void-nav-links>${link('0')}</void-nav-links></void-sidebar>`;
      await tick();
      expect(zero()).toBe(true);
    });

    it('follows the text in both directions, replaced or edited in place', async () => {
      await nav(link('1'));
      const count = document.getElementById('n')!;
      // More often than an attribute of a part is repaired: these are changes, not repairs.
      for (let i = 0; i < 30; i++) {
        count.textContent = '0';
        await tick();
        expect(zero()).toBe(true);
        (count.firstChild as Text).data = '2';
        await tick();
        expect(zero()).toBe(false);
      }
    });

    it('is marked on a link added later', async () => {
      const el = await nav(link('3'));
      el.querySelector('void-nav-links')!.insertAdjacentHTML('beforeend', link('0', 'late'));
      await tick();
      expect([zero(), zero('late')]).toEqual([false, true]);
    });

    it('is marked only while the sidebar is collapsed', async () => {
      const el = await nav(link('0'), false);
      expect(zero()).toBe(false);
      el.collapsed = true;
      await el.updateComplete;
      expect(zero()).toBe(true);
      el.collapsed = false;
      await el.updateComplete;
      expect(zero()).toBe(false);
      document.getElementById('n')!.textContent = ' 0';
      await tick();
      expect(zero()).toBe(false);
    });

    it('is followed again after the sidebar moved in the document', async () => {
      const el = await nav(link('1'));
      el.remove();
      el.querySelector('#n')!.textContent = '0';
      document.body.append(el);
      await tick();
      expect(zero()).toBe(true);
      document.getElementById('n')!.textContent = '4';
      await tick();
      expect(zero()).toBe(false);
    });

    it('keeps its mark through a morph, and a mark that lands on another number goes', async () => {
      const el = await nav(link('0'));
      const server = (links: string) => {
        const tpl = document.createElement('template');
        tpl.innerHTML = `<void-sidebar collapsed><void-nav-links>${links}</void-nav-links></void-sidebar>`;
        const incoming = tpl.content.firstElementChild as HTMLElement;
        el.voidBeforeMorph(incoming);
        return incoming;
      };
      expect(server(link('0')).querySelector('#n')!.hasAttribute('data-void-zero')).toBe(true);

      // A morph that drops what the server did not send.
      document.getElementById('n')!.removeAttribute('data-void-zero');
      await tick();
      expect(zero()).toBe(true);

      // The server puts a link without ids first: the mark is paired by position, with a count of 5.
      document.getElementById('n')!.removeAttribute('id');
      const incoming = server(link('5', 'new') + link('0', 'old'));
      expect(incoming.querySelector('#new')!.hasAttribute('data-void-zero')).toBe(true);
      el.replaceChildren(...incoming.childNodes);
      await tick();
      expect([zero('new'), zero('old')]).toEqual([false, true]);
    });
  });

  describe('the name of an item of the rail', () => {
    const rail = async (flag: string): Promise<VoidSidebar> => {
      const el = await mount({ collapsed: true });
      el.style.setProperty('--_void-rail', flag);
      el.innerHTML = '<void-nav-links><a href="#i"><svg aria-hidden="true"></svg><span>Inbox</span><void-spacer></void-spacer><span>12</span></a></void-nav-links>';
      return el;
    };
    const hover = async (el: VoidSidebar) => {
      el.querySelector('a')!.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
      await new Promise((r) => setTimeout(r, 250));
      await el.updateComplete;
      return el.querySelector('.void-sidebar-name');
    };

    it('holds the words of the link, hidden from assistive technology, and leaves the markup when it closes', async () => {
      const el = await rail('1');
      const name = await hover(el);
      expect(name?.textContent).toBe('Inbox 12');
      expect(name?.getAttribute('aria-hidden')).toBe('true');
      el.toggle(false);
      await el.updateComplete;
      await el.updateComplete;
      expect(el.querySelector('.void-sidebar-name')).toBeNull();
    });

    it('is not shown where the theme draws no rail (no theme, or the narrow layout of the shell)', async () => {
      expect(await hover(await rail(''))).toBeNull();
    });
  });
});
