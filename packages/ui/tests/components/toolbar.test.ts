// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidToolbar } from '../../src/components/toolbar.js';
import '../../src/components/button.js';
import '../../src/components/toggle.js';
import '../../src/components/toggle-group.js';
import type { VoidToggleGroup } from '../../src/components/toggle-group.js';
import { configureKeys } from '../../src/keys.js';

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

async function mount(html: string): Promise<VoidToolbar> {
  document.body.innerHTML = html;
  const el = document.querySelector('void-toolbar') as VoidToolbar;
  await el.updateComplete;
  await tick();
  return el;
}

function press(target: Element, key: string): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  target.dispatchEvent(e);
  return e;
}

const tabindexes = (el: VoidToolbar) => el._items.map((i) => i.getAttribute('tabindex'));

afterEach(() => {
  document.body.innerHTML = '';
  configureKeys('void-toolbar', null);
});

describe('VoidToolbar', () => {
  it('extends VoidElement and is registered', () => {
    expect(VoidToolbar.prototype).toBeInstanceOf(VoidElement);
    expect(customElements.get('void-toolbar')).toBe(VoidToolbar);
  });

  it('writes role, orientation and the label', async () => {
    const el = await mount('<void-toolbar label="Formatting"><void-button>A</void-button></void-toolbar>');
    expect(el.getAttribute('role')).toBe('toolbar');
    expect(el.getAttribute('aria-orientation')).toBe('horizontal');
    expect(el.getAttribute('aria-label')).toBe('Formatting');
    el.orientation = 'vertical';
    await el.updateComplete;
    expect(el.getAttribute('aria-orientation')).toBe('vertical');
  });

  it('leaves an author aria-label or aria-labelledby alone', async () => {
    const el = await mount('<void-toolbar label="Formatting" aria-label="Text style"><void-button>A</void-button></void-toolbar>');
    expect(el.getAttribute('aria-label')).toBe('Text style');
    const other = await mount('<span id="t">Mine</span><void-toolbar label="Formatting" aria-labelledby="t"><void-button>A</void-button></void-toolbar>');
    expect(other.hasAttribute('aria-label')).toBe(false);
  });

  it('makes the first enabled control the one tab stop', async () => {
    const el = await mount(`<void-toolbar>
      <void-button disabled>Cut</void-button>
      <void-button>Copy</void-button>
      <void-toggle>Bold</void-toggle>
      <button>Paste</button>
      <a href="#x">Help</a>
    </void-toolbar>`);
    expect(el._items.map((i) => i.textContent)).toEqual(['Copy', 'Bold', 'Paste', 'Help']);
    expect(tabindexes(el)).toEqual(['0', '-1', '-1', '-1']);
  });

  it('targets the inner control of a link button and controls inside wrappers', async () => {
    const el = await mount(`<void-toolbar>
      <void-button><a href="#a">Docs</a></void-button>
      <void-popover-trigger><void-button>More</void-button></void-popover-trigger>
    </void-toolbar>`);
    const link = el.querySelector('a')!;
    expect(el._items[0]).toBe(link);
    expect(el._items[1].localName).toBe('void-button');
    expect(link.getAttribute('tabindex')).toBe('0');
  });

  it('skips fields, hidden controls and controls inside popups or other components', async () => {
    const el = await mount(`<void-toolbar>
      <input aria-label="Search">
      <void-button hidden>Gone</void-button>
      <void-button aria-disabled="true">Soft</void-button>
      <void-popover-content popover><void-button>Inside</void-button></void-popover-content>
      <void-select><button>Native</button></void-select>
      <void-button>Kept</void-button>
    </void-toolbar>`);
    expect(el._items.map((i) => i.textContent)).toEqual(['Kept']);
    expect(el.querySelector('input')!.hasAttribute('tabindex')).toBe(false);
  });

  it('moves with the arrow keys, Home and End, wrapping', async () => {
    const el = await mount('<void-toolbar><void-button>A</void-button><void-button>B</void-button><void-button>C</void-button></void-toolbar>');
    const [a, b, c] = el._items;
    a.focus();
    expect(press(a, 'ArrowRight').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(b);
    expect(tabindexes(el)).toEqual(['-1', '0', '-1']);
    press(b, 'End');
    expect(document.activeElement).toBe(c);
    press(c, 'ArrowRight');
    expect(document.activeElement).toBe(a);
    press(a, 'ArrowLeft');
    expect(document.activeElement).toBe(c);
    press(c, 'Home');
    expect(document.activeElement).toBe(a);
    expect(press(a, 'ArrowDown').defaultPrevented).toBe(false);
  });

  it('moves across a toggle group and on to the controls beside it, one tab stop in all', async () => {
    const el = await mount(`<void-toolbar>
      <void-toggle-group value="left">
        <void-toggle value="left">L</void-toggle><void-toggle value="center">C</void-toggle><void-toggle value="right">R</void-toggle>
      </void-toggle-group>
      <void-button>Clear</void-button>
    </void-toolbar>`);
    const group = el.querySelector('void-toggle-group') as VoidToggleGroup;
    await group.updateComplete;
    const [left, center, right, clear] = el._items;
    expect(el._items.length).toBe(4);
    expect(tabindexes(el)).toEqual(['0', '-1', '-1', '-1']);
    left.focus();
    press(left, 'ArrowRight');
    expect(document.activeElement).toBe(center);
    press(center, 'ArrowRight');
    expect(document.activeElement).toBe(right);
    expect(press(right, 'ArrowRight').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(clear);
    expect(tabindexes(el)).toEqual(['-1', '-1', '-1', '0']);
    press(clear, 'ArrowRight');
    expect(document.activeElement).toBe(left);
    press(left, 'ArrowLeft');
    expect(document.activeElement).toBe(clear);
    press(clear, 'ArrowLeft');
    expect(document.activeElement).toBe(right);
    // The group still selects.
    (center as HTMLElement).click();
    await group.updateComplete;
    expect(group.value).toBe('center');
  });

  it('leaves a toggle group outside a toolbar its own arrow keys', async () => {
    document.body.innerHTML = '<void-toggle-group><void-toggle value="a">A</void-toggle><void-toggle value="b">B</void-toggle></void-toggle-group>';
    const group = document.querySelector('void-toggle-group') as VoidToggleGroup;
    await group.updateComplete;
    const [a, b] = Array.from(group.querySelectorAll('void-toggle')) as HTMLElement[];
    a.focus();
    expect(press(a, 'ArrowRight').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(b);
    press(b, 'ArrowRight');
    expect(document.activeElement).toBe(a);
  });

  it('moves with ArrowDown and ArrowUp when vertical', async () => {
    const el = await mount('<void-toolbar orientation="vertical"><void-button>A</void-button><void-button>B</void-button></void-toolbar>');
    const [a, b] = el._items;
    a.focus();
    expect(press(a, 'ArrowRight').defaultPrevented).toBe(false);
    press(a, 'ArrowDown');
    expect(document.activeElement).toBe(b);
    press(b, 'ArrowUp');
    expect(document.activeElement).toBe(a);
  });

  it('honours defaultPrevented, the keys attribute and configureKeys', async () => {
    const el = await mount(`<void-toolbar keys='{"next":["l"],"previous":[]}'><void-button>A</void-button><void-button>B</void-button></void-toolbar>`);
    const [a, b] = el._items;
    a.focus();
    press(a, 'ArrowRight');
    expect(document.activeElement).toBe(a);
    press(a, 'l');
    expect(document.activeElement).toBe(b);
    press(b, 'ArrowLeft');
    expect(document.activeElement).toBe(b);

    el.removeAttribute('keys');
    el.keys = null;
    configureKeys('void-toolbar', { next: ['j'] });
    press(b, 'j');
    expect(document.activeElement).toBe(a);

    const stop = (e: Event) => e.preventDefault();
    a.addEventListener('keydown', stop);
    press(a, 'Home');
    a.removeEventListener('keydown', stop);
    expect(document.activeElement).toBe(a);
  });

  it('does not take arrow keys from a field inside it', async () => {
    const el = await mount('<void-toolbar><void-button>A</void-button><input aria-label="Search"><void-button>B</void-button></void-toolbar>');
    const input = el.querySelector('input')!;
    input.focus();
    expect(press(input, 'ArrowRight').defaultPrevented).toBe(false);
    expect(press(input, 'Home').defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(input);
  });

  it('follows focus, and controls that arrive, leave or are disabled', async () => {
    const el = await mount('<void-toolbar><button>A</button><button>B</button></void-toolbar>');
    const [a, b] = el._items;
    b.focus();
    expect(tabindexes(el)).toEqual(['-1', '0']);

    const c = document.createElement('button');
    c.textContent = 'C';
    el.append(c);
    await tick();
    expect(c.getAttribute('tabindex')).toBe('-1');

    b.setAttribute('disabled', '');
    await tick();
    expect(el._items).toEqual([a, c]);
    expect(a.getAttribute('tabindex')).toBe('0');

    c.remove();
    await tick();
    expect(c.hasAttribute('tabindex')).toBe(false);
  });

  it('gives the controls back their tab stops when it disconnects', async () => {
    const el = await mount('<div id="wrap"><void-toolbar><button>A</button><button tabindex="2">B</button><void-button>C</void-button></void-toolbar></div>');
    const [a, b, c] = el._items;
    el.remove();
    expect(a.hasAttribute('tabindex')).toBe(false);
    expect(b.getAttribute('tabindex')).toBe('2');
    expect(c.getAttribute('tabindex')).toBe('0');
  });

  it('leaves the controls of a nested toolbar to it', async () => {
    const el = await mount('<void-toolbar><button>A</button><void-toolbar id="inner"><button>B</button></void-toolbar></void-toolbar>');
    expect(el._items.map((i) => i.textContent)).toEqual(['A']);
    const inner = el.querySelector('#inner') as VoidToolbar;
    expect(inner._items.map((i) => i.textContent)).toEqual(['B']);
  });
});
