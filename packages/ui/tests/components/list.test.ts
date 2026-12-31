// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidList, VoidListItem } from '../../src/components/list.js';

if (!customElements.get('void-list')) {
  customElements.define('void-list', VoidList);
}
if (!customElements.get('void-list-item')) {
  customElements.define('void-list-item', VoidListItem);
}

describe('VoidList', () => {
  it('extends VoidElement', () => {
    expect(Object.getPrototypeOf(VoidList)).toBe(VoidElement);
  });

  it('is registered as void-list', () => {
    expect(customElements.get('void-list')).toBe(VoidList);
  });

  it('dividers defaults to false', () => {
    const el = document.createElement('void-list') as VoidList;
    expect(el.dividers).toBe(false);
  });

  it('sets role="list" when connected', async () => {
    const el = document.createElement('void-list') as VoidList;
    document.body.appendChild(el);
    await el.updateComplete;
    expect(el.getAttribute('role')).toBe('list');
    document.body.removeChild(el);
  });

  it('reflects dividers property to attribute', async () => {
    const el = document.createElement('void-list') as VoidList;
    document.body.appendChild(el);
    el.dividers = true;
    await el.updateComplete;
    expect(el.hasAttribute('dividers')).toBe(true);
    document.body.removeChild(el);
  });

  it('removes dividers attribute when set to false', async () => {
    const el = document.createElement('void-list') as VoidList;
    document.body.appendChild(el);
    el.dividers = true;
    await el.updateComplete;
    el.dividers = false;
    await el.updateComplete;
    expect(el.hasAttribute('dividers')).toBe(false);
    document.body.removeChild(el);
  });

  it('createRenderRoot returns the element itself', () => {
    const el = document.createElement('void-list') as VoidList;
    expect(el.createRenderRoot()).toBe(el);
  });
});

describe('VoidListItem', () => {
  let container: HTMLElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  it('extends VoidElement', () => {
    expect(Object.getPrototypeOf(VoidListItem)).toBe(VoidElement);
  });

  it('is registered as void-list-item', () => {
    expect(customElements.get('void-list-item')).toBe(VoidListItem);
  });

  describe('default properties', () => {
    it('selected defaults to false', () => {
      const el = document.createElement('void-list-item') as VoidListItem;
      expect(el.selected).toBe(false);
    });

    it('disabled defaults to false', () => {
      const el = document.createElement('void-list-item') as VoidListItem;
      expect(el.disabled).toBe(false);
    });

    it('interactive defaults to false', () => {
      const el = document.createElement('void-list-item') as VoidListItem;
      expect(el.interactive).toBe(false);
    });
  });

  describe('role', () => {
    it('sets role="listitem" when connected', async () => {
      const el = document.createElement('void-list-item') as VoidListItem;
      container.appendChild(el);
      await el.updateComplete;
      expect(el.getAttribute('role')).toBe('listitem');
    });
  });

  describe('attribute reflection', () => {
    it('reflects selected to attribute', async () => {
      const el = document.createElement('void-list-item') as VoidListItem;
      container.appendChild(el);
      el.selected = true;
      await el.updateComplete;
      expect(el.hasAttribute('selected')).toBe(true);
    });

    it('reflects disabled to attribute', async () => {
      const el = document.createElement('void-list-item') as VoidListItem;
      container.appendChild(el);
      el.disabled = true;
      await el.updateComplete;
      expect(el.hasAttribute('disabled')).toBe(true);
    });

    it('reflects interactive to attribute', async () => {
      const el = document.createElement('void-list-item') as VoidListItem;
      container.appendChild(el);
      el.interactive = true;
      await el.updateComplete;
      expect(el.hasAttribute('interactive')).toBe(true);
    });
  });

  describe('void-click event', () => {
    it('dispatches void-click when interactive and clicked', async () => {
      const el = document.createElement('void-list-item') as VoidListItem;
      el.interactive = true;
      container.appendChild(el);
      await el.updateComplete;
      let fired = false;
      el.addEventListener('void-click', () => { fired = true; });
      el.click();
      expect(fired).toBe(true);
    });

    it('does not dispatch void-click when not interactive', async () => {
      const el = document.createElement('void-list-item') as VoidListItem;
      container.appendChild(el);
      await el.updateComplete;
      let fired = false;
      el.addEventListener('void-click', () => { fired = true; });
      el.click();
      expect(fired).toBe(false);
    });

    it('does not dispatch void-click when disabled', async () => {
      const el = document.createElement('void-list-item') as VoidListItem;
      el.interactive = true;
      el.disabled = true;
      container.appendChild(el);
      await el.updateComplete;
      let fired = false;
      el.addEventListener('void-click', () => { fired = true; });
      el.click();
      expect(fired).toBe(false);
    });

    it('void-click bubbles', async () => {
      const el = document.createElement('void-list-item') as VoidListItem;
      el.interactive = true;
      container.appendChild(el);
      await el.updateComplete;
      let firedOnParent = false;
      container.addEventListener('void-click', () => { firedOnParent = true; }, { once: true });
      el.click();
      expect(firedOnParent).toBe(true);
    });
  });

  describe('semantics', () => {
    const settle = async () => {
      for (let i = 0; i < 3; i++) {
        await Promise.all([...container.querySelectorAll<VoidListItem>('void-list, void-list-item')].map(el => el.updateComplete));
        await new Promise(r => setTimeout(r));
      }
    };
    const show = async (html: string) => {
      container.innerHTML = html;
      await settle();
      return { list: container.querySelector('void-list') as VoidList, rows: [...container.querySelectorAll<VoidListItem>('void-list-item')] };
    };
    const attrs = (el: Element) => ['role', 'tabindex', 'aria-disabled', 'aria-current'].map(name => el.getAttribute(name));

    it('an interactive row is a button with a tab stop, in a group', async () => {
      const { list, rows } = await show('<void-list><void-list-item interactive>A</void-list-item><void-list-item interactive disabled>B</void-list-item></void-list>');
      expect(attrs(rows[0]!)).toEqual(['button', '0', null, null]);
      expect(attrs(rows[1]!)).toEqual(['button', '-1', 'true', null]);
      expect(list.getAttribute('role')).toBe('group');
    });

    it('a static row beside a button has no role, and gets it back when the last button goes', async () => {
      const { list, rows } = await show('<void-list><void-list-item>A</void-list-item><void-list-item interactive>B</void-list-item></void-list>');
      expect(rows.map(r => r.getAttribute('role'))).toEqual([null, 'button']);
      rows[1]!.interactive = false;
      await settle();
      expect(rows.map(attrs)).toEqual([['listitem', null, null, null], ['listitem', null, null, null]]);
      expect(list.getAttribute('role')).toBe('list');
      rows[1]!.interactive = true;
      await settle();
      expect(list.getAttribute('role')).toBe('group');
      rows[1]!.remove();
      expect([list.getAttribute('role'), rows[0]!.getAttribute('role')]).toEqual(['list', 'listitem']);
    });

    it.each(['<a href="#x">Open</a>', '<button>Open</button>', '<span><input type="checkbox"></span>', '<b role="button" tabindex="-1">Open</b>'])(
      'a row that holds %s is a list item with no tab stop', async (control) => {
        const { list, rows } = await show(`<void-list><void-list-item interactive>${control}</void-list-item></void-list>`);
        expect(attrs(rows[0]!)).toEqual(['listitem', null, null, null]);
        expect(list.getAttribute('role')).toBe('list');
      });

    it('follows a control that arrives in the row and leaves it', async () => {
      const { rows } = await show('<void-list><void-list-item interactive>A</void-list-item></void-list>');
      const link = document.createElement('a');
      link.href = '#x';
      rows[0]!.append(link);
      await settle();
      expect(attrs(rows[0]!)).toEqual(['listitem', null, null, null]);
      link.remove();
      await settle();
      expect(attrs(rows[0]!)).toEqual(['button', '0', null, null]);
    });

    it('exposes selected as aria-current and keeps a value the author wrote', async () => {
      const { rows } = await show('<void-list><void-list-item selected>A</void-list-item><void-list-item selected aria-current="page">B</void-list-item></void-list>');
      expect(rows.map(r => r.getAttribute('aria-current'))).toEqual(['true', 'page']);
      for (const r of rows) r.selected = false;
      await settle();
      expect(rows.map(r => r.getAttribute('aria-current'))).toEqual([null, 'page']);
    });

    it('takes aria-current off a copy of a selected row', async () => {
      const { rows } = await show('<void-list><void-list-item interactive selected>A</void-list-item></void-list>');
      const copy = (await show(rows[0]!.outerHTML)).rows[0]!;
      copy.selected = false;
      await settle();
      expect(copy.hasAttribute('aria-current')).toBe(false);
    });

    it("keeps the author's tabindex on a static row", async () => {
      const { rows } = await show('<void-list><void-list-item tabindex="-1">A</void-list-item></void-list>');
      expect(rows[0]!.getAttribute('tabindex')).toBe('-1');
    });

    it('Enter presses on key down and Space on release; a disabled or static row does nothing', async () => {
      const { rows } = await show('<void-list><void-list-item interactive>A</void-list-item><void-list-item interactive disabled>B</void-list-item><void-list-item>C</void-list-item></void-list>');
      const press = (el: Element) => {
        let n = 0;
        const count = () => n++;
        el.addEventListener('void-click', count);
        const out: number[] = [];
        for (const [type, key] of [['keydown', 'Enter'], ['keyup', 'Enter'], ['keydown', ' '], ['keyup', ' ']] as const) {
          el.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true }));
          out.push(n);
        }
        el.removeEventListener('void-click', count);
        return out;
      };
      expect(rows.map(press)).toEqual([[1, 1, 1, 2], [0, 0, 0, 0], [0, 0, 0, 0]]);
      rows[0]!.keys = { activate: [] };
      expect(press(rows[0]!)).toEqual([0, 0, 0, 0]);
    });
  });

  describe('Light DOM', () => {
    it('createRenderRoot returns the element itself', () => {
      const el = document.createElement('void-list-item') as VoidListItem;
      expect(el.createRenderRoot()).toBe(el);
    });
  });
});

describe('selecting several rows', () => {
  let host: HTMLElement;
  const row = (id: string, checked = '') => `<void-list-item interactive><void-checkbox value="${id}" ${checked} aria-label="Select ${id}"><void-avatar initials="A"></void-avatar></void-checkbox><a href="#${id}">${id}</a></void-list-item>`;
  const settle = async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r)); };
  const mount = async (rows: string, attrs = '') => {
    host.innerHTML = `<div id="search"></div><div id="bar" data-replaces="search" hidden><button data-clear-selection>x</button><void-checkbox data-select-all></void-checkbox><b data-count></b></div><void-list selection-bar="bar" ${attrs}>${rows}</void-list>`;
    await settle();
    const list = host.querySelector('void-list') as VoidList;
    const heard: unknown[] = [];
    list.addEventListener('void-change', (e) => heard.push((e as CustomEvent).detail));
    return { list, heard, bar: host.querySelector('#bar') as HTMLElement, box: (id: string) => host.querySelector(`[value="${id}"]`) as HTMLElement & { checked: boolean } };
  };

  beforeEach(async () => {
    await import('../../src/components/checkbox.js');
    await import('../../src/components/avatar.js');
    host = document.body.appendChild(document.createElement('div'));
  });
  afterEach(() => host.remove());

  it('starts with the first checked row, reports once, and ends with the last', async () => {
    const { list, heard, bar, box } = await mount(row('a') + row('b'));
    box('a').click();
    expect(heard).toEqual([{ value: ['a'], all: false, selecting: true }]);
    expect(list.selecting).toBe(true);
    expect(bar.hidden).toBe(false);
    expect((host.querySelector('#search') as HTMLElement).hidden).toBe(true);
    expect(bar.querySelector('[data-count]')!.textContent).toBe('1');
    box('a').click();
    expect(heard.at(-1)).toEqual({ value: [], all: false, selecting: false });
    expect(bar.hidden).toBe(true);
  });

  it('a checked row in the markup is selected and fires nothing', async () => {
    const { list, heard, bar } = await mount(row('a', 'checked') + row('b'));
    expect(list.selecting).toBe(true);
    expect(bar.querySelector('[data-select-all]')!.getAttribute('aria-checked')).toBe('mixed');
    expect(heard).toEqual([]);
  });

  it('with total-rows, "Select all" means rows that are not in the list too', async () => {
    const { list, heard, bar, box } = await mount(row('a') + row('b'), 'total-rows="50"');
    box('a').click();
    (bar.querySelector('[data-select-all]') as HTMLElement).click();
    expect(heard.at(-1)).toEqual({ value: ['a', 'b'], all: true, selecting: true });
    expect(bar.querySelector('[data-count]')!.textContent).toBe('50');
    list.insertAdjacentHTML('beforeend', row('c'));
    await settle();
    expect(box('c').checked).toBe(true);
    expect(list.allSelected).toBe(true);
  });

  it('leaves a checkbox without an avatar to the application', async () => {
    const { list, heard } = await mount('<void-list-item><void-checkbox value="x">Done</void-checkbox></void-list-item>');
    (list.querySelector('void-checkbox') as HTMLElement).click();
    expect(list.selecting).toBe(false);
    expect(heard).toEqual([{ value: 'x', checked: true }]);
  });
});
