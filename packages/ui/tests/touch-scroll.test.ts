// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import '../src/components/button.js';
import '../src/components/combobox.js';
import '../src/components/dropdown-menu.js';
import '../src/components/list.js';
import '../src/components/menu.js';
import '../src/components/multiselect.js';
import '../src/components/option.js';
import '../src/components/table.js';
import '../src/components/tabs.js';
import '../src/components/tree.js';
import { TouchScroll } from '../src/touch-scroll.js';

/** The clock of the events: a test moves it on. */
let now = 0;
const at = <T extends Event>(e: T): T => {
  Object.defineProperty(e, 'timeStamp', { value: now });
  return e;
};
const wait = (ms: number): void => {
  now += ms;
};

const pointer = (el: Element, type: string, x: number, y: number, init: PointerEventInit = {}): void => {
  el.dispatchEvent(at(new PointerEvent(type, { bubbles: true, composed: true, isPrimary: true, pointerType: 'touch', clientX: x, clientY: y, ...init })));
};
/** The `touchmove` or `touchend` a browser goes on sending once `pointercancel` has ended the pointer events. */
const touch = (el: Element, type: 'touchmove' | 'touchend', x: number, y: number): void => {
  const point = { clientX: x, clientY: y };
  const e = at(new Event(type, { bubbles: true, composed: true }));
  Object.assign(e, { touches: type === 'touchend' ? [] : [point], changedTouches: [point] });
  el.dispatchEvent(e);
};
const click = (el: Element, init: MouseEventInit = {}): MouseEvent => {
  const e = at(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, detail: 1, ...init }));
  el.dispatchEvent(e);
  return e;
};
const tap = (el: Element, x = 50, y = 100): MouseEvent => {
  pointer(el, 'pointerdown', x, y);
  wait(40);
  pointer(el, 'pointerup', x, y);
  return click(el);
};
/** A box that can scroll (happy-dom lays nothing out). */
const scroller = (el: HTMLElement, range = 5000): HTMLElement => {
  for (const [name, value] of Object.entries({ clientHeight: 300, scrollHeight: 300 + range, clientWidth: 300, scrollWidth: 300 + range })) {
    Object.defineProperty(el, name, { value, configurable: true });
  }
  return el;
};
const scrollBy = (el: HTMLElement, dy: number, type = 'scroll'): void => {
  el.scrollTop += dy;
  el.dispatchEvent(at(new Event(type)));
};

/** Drags `box` with the finger, as Chromium reports it: `pointercancel`, then `touchmove` and scroll events. */
const drag = (box: HTMLElement, row: Element, frames = 6, step = 20): void => {
  pointer(row, 'pointerdown', 50, 300);
  wait(16);
  pointer(row, 'pointermove', 50, 300 - step);
  pointer(row, 'pointercancel', 0, 0);
  for (let i = 2; i <= frames; i++) {
    wait(16);
    touch(row, 'touchmove', 50, 300 - i * step);
    scrollBy(box, step);
  }
  touch(row, 'touchend', 50, 300 - frames * step);
};
/** Momentum: each frame a little slower. */
const momentum = (box: HTMLElement, frames = 20, step = 20): void => {
  for (let i = 0; i < frames; i++) {
    wait(16);
    scrollBy(box, Math.max(1, Math.round(step * (1 - i / frames))));
  }
};

let box: HTMLElement;
let row: HTMLElement;
let clicks: number;

beforeEach(async () => {
  now = 10_000;
  document.body.innerHTML = `<div id="outer"><div id="box"><void-list>
    <void-list-item interactive id="row"><a id="link" href="#x">Row</a></void-list-item>
    <void-list-item interactive id="other">Other</void-list-item>
  </void-list></div></div>`;
  box = scroller(document.getElementById('box')!);
  scroller(document.getElementById('outer')!);
  box.scrollTop = 1000;
  row = document.getElementById('row')!;
  await (row as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  clicks = 0;
  document.getElementById('box')!.addEventListener('void-click', () => clicks++);
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('a press that moved', () => {
  it('a tap activates the row', () => {
    expect(tap(row).defaultPrevented).toBe(false);
    expect(clicks).toBe(1);
  });

  for (const [px, expected] of [[5, 1], [10, 1], [11, 0], [14, 0]] as const) {
    it(`${px} px: ${expected ? 'a tap' : 'a drag'}`, () => {
      pointer(row, 'pointerdown', 50, 100);
      wait(30);
      pointer(row, 'pointermove', 50, 100 - px);
      wait(30);
      pointer(row, 'pointerup', 50, 100 - px);
      click(row);
      expect(clicks).toBe(expected);
    });
  }

  it('counts the way out when the finger comes back', () => {
    pointer(row, 'pointerdown', 50, 100);
    pointer(row, 'pointermove', 80, 100);
    pointer(row, 'pointerup', 50, 100);
    click(row);
    expect(clicks).toBe(0);
  });

  it('a pen counts too, a mouse never', () => {
    for (const [pointerType, expected] of [['pen', 0], ['mouse', 1]] as const) {
      clicks = 0;
      pointer(row, 'pointerdown', 50, 100, { pointerType });
      pointer(row, 'pointermove', 50, 60, { pointerType });
      pointer(row, 'pointerup', 50, 60, { pointerType });
      click(row);
      expect(clicks, pointerType).toBe(expected);
    }
  });

  it('a link in the row does not open', () => {
    pointer(row, 'pointerdown', 50, 100);
    pointer(row, 'pointerup', 50, 80);
    expect(click(document.getElementById('link')!).defaultPrevented).toBe(true);
  });
});

describe('a box that scrolled during the press', () => {
  /** A press that moves `move` px (within the slop) while `el` scrolls by `by`. */
  const press = (el: HTMLElement, move: number, by: number): void => {
    pointer(row, 'pointerdown', 50, 100);
    wait(30);
    pointer(row, 'pointermove', 50, 100 + move);
    scrollBy(el, by);
    wait(30);
    pointer(row, 'pointerup', 50, 100 + move);
    click(row);
  };

  it('with the finger: no tap, in any box around the row', () => {
    press(box, -8, 8);
    expect(clicks).toBe(0);
    wait(1000);
    press(document.getElementById('outer')!, -8, 6);
    expect(clicks).toBe(0);
  });

  it('by the page: a tap, under a still finger, a rolling one and against it', () => {
    press(box, 0, 40);
    press(box, -2, 2);
    press(box, -6, 40);
    press(box, 6, 6);
    expect(clicks).toBe(4);
  });

  it('after the browser took the press over: no tap, though the finger was not heard of again', () => {
    pointer(row, 'pointerdown', 50, 100);
    pointer(row, 'pointermove', 50, 92);
    pointer(row, 'pointercancel', 0, 0);
    scrollBy(box, 25);
    click(row);
    expect(clicks).toBe(0);
  });
});

describe('a press that stops a scroll', () => {
  it('of a touch before it: no tap, and the next one is', () => {
    drag(box, row);
    momentum(box);
    wait(50);
    tap(row);
    expect(clicks).toBe(0);
    wait(100);
    tap(row);
    expect(clicks).toBe(1);
  });

  it('that had settled: a tap', () => {
    drag(box, row);
    momentum(box);
    wait(301);
    tap(row);
    expect(clicks).toBe(1);
  });

  it('of a flick the page only hears of when the finger has gone', () => {
    pointer(row, 'pointerdown', 50, 300);
    wait(20);
    pointer(row, 'pointermove', 50, 250);
    pointer(row, 'pointerup', 50, 220);
    momentum(box, 20, 30);
    tap(row);
    expect(clicks).toBe(0);
  });

  it('of another box: a tap', () => {
    const elsewhere = scroller(document.createElement('div'));
    document.body.append(elsewhere);
    drag(elsewhere, elsewhere);
    momentum(elsewhere);
    tap(row);
    expect(clicks).toBe(1);
  });

  it('inside a shadow root', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<div><void-list-item interactive>Row</void-list-item></div>';
    const inner = scroller(root.firstElementChild as HTMLElement);
    inner.scrollTop = 1000;
    const item = inner.firstElementChild as HTMLElement & { updateComplete: Promise<unknown> };
    await item.updateComplete;
    let seen = 0;
    item.addEventListener('void-click', () => seen++);
    drag(inner, item);
    momentum(inner);
    tap(item);
    expect(seen).toBe(0);
    wait(1000);
    tap(item);
    expect(seen).toBe(1);
  });
});

describe('a scroll of the page itself', () => {
  it('never blocks a tap, however recent', () => {
    scrollBy(box, 500);
    tap(row);
    scrollBy(box, -500);
    wait(10);
    tap(row);
    expect(clicks).toBe(2);
  });

  const cases: [string, () => void][] = [
    ['a jump', () => scrollBy(box, 2000)],
    ['the other way', () => scrollBy(box, -20)],
    ['after a pause', () => { wait(150); scrollBy(box, 10); }],
    ['after scrollend', () => { scrollBy(box, 0, 'scrollend'); wait(16); scrollBy(box, 10); }],
  ];
  for (const [name, scroll] of cases) {
    it(`is no momentum of the touch scroll before it: ${name}`, () => {
      drag(box, row);
      momentum(box);
      scroll();
      // It goes on for a second, as streaming content does.
      for (let i = 0; i < 60; i++) {
        wait(16);
        scrollBy(box, 5);
      }
      tap(row);
      expect(clicks).toBe(1);
    });
  }

  it('is no momentum when it follows its content to the end', () => {
    scroller(box, 1500);
    drag(box, row);
    let end = 1500;
    for (let i = 0; i < 60; i++) {
      wait(16);
      scroller(box, (end += 5));
      box.scrollTop = end;
      scrollBy(box, 0);
    }
    tap(row);
    expect(clicks).toBe(1);
  });
});

describe('a click that is no tap', () => {
  const scrolledPress = (): void => {
    pointer(row, 'pointerdown', 50, 100);
    pointer(row, 'pointermove', 50, 60);
    pointer(row, 'pointerup', 50, 60);
  };

  it('a scripted click and one of assistive technology (detail 0) pass right after a scroll', () => {
    scrolledPress();
    row.click();
    click(row, { detail: 0 });
    expect(clicks).toBe(2);
  });

  it('a key passes, also where its click has a detail of 1', () => {
    scrolledPress();
    row.dispatchEvent(at(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    click(row);
    expect(clicks).toBe(1);
  });

  it('a mouse passes right after a scroll', () => {
    scrolledPress();
    pointer(row, 'pointerdown', 50, 60, { pointerType: 'mouse' });
    pointer(row, 'pointerup', 50, 60, { pointerType: 'mouse' });
    click(row);
    expect(clicks).toBe(1);
  });

  it('an old press says nothing about a later click', () => {
    scrolledPress();
    wait(501);
    click(row);
    expect(clicks).toBe(1);
  });

  it('a press has one click, and everyone who asks about it gets the same answer', () => {
    const touches = TouchScroll.watch(row);
    scrolledPress();
    const first = click(row);
    expect(touches.scrolled(first)).toBe(true);
    expect(clicks).toBe(0);
    click(row);
    expect(clicks).toBe(1);
    touches.release();
  });
});

describe('listeners', () => {
  it('one set per document, from the first component that needs it to the last', async () => {
    document.body.innerHTML = '';
    const added: string[] = [];
    const add = vi.spyOn(document, 'addEventListener').mockImplementation((type) => void added.push(type));
    const removed: string[] = [];
    const remove = vi.spyOn(document, 'removeEventListener').mockImplementation((type) => void removed.push(type));
    const ours = (types: string[]): number => types.filter((t) => t === 'pointerdown').length;
    const list = document.createElement('void-list');
    list.innerHTML = '<void-list-item>Static</void-list-item>'.repeat(3);
    document.body.append(list);
    const items = [...list.children] as (HTMLElement & { interactive: boolean; updateComplete: Promise<unknown> })[];
    await items[0].updateComplete;
    expect(ours(added)).toBe(0);
    for (const item of items) item.interactive = true;
    await items[2].updateComplete;
    expect(ours(added)).toBe(1);
    items[0].interactive = false;
    await items[0].updateComplete;
    items[1].remove();
    expect(ours(removed)).toBe(0);
    items[2].remove();
    expect(ours(removed)).toBe(1);
    expect(new Set(removed)).toEqual(new Set(added));
    add.mockRestore();
    remove.mockRestore();
  });
});

describe('every component whose rows scroll by touch', () => {
  /** [name, markup, what is pressed, the event that says it acted, the event it acts on] */
  const cases: [string, string, string, string, string?][] = [
    ['void-button', '<void-button>Go</void-button>', 'void-button', 'void-click'],
    ['void-tree', '<void-tree><void-tree-item value="a"><void-tree-item-label>A</void-tree-item-label></void-tree-item></void-tree>', 'void-tree-item-label', 'void-select'],
    ['void-menu', '<void-menu><void-menu-item value="a">A</void-menu-item></void-menu>', 'void-menu-item', 'void-select'],
    ['void-dropdown-menu', '<void-dropdown-menu open><void-dropdown-menu-trigger><button>M</button></void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item value="a">A</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>', 'void-dropdown-menu-item', 'void-select'],
    ['void-combobox', '<void-combobox open><void-combobox-content><void-option value="a">A</void-option></void-combobox-content></void-combobox>', 'void-option', 'void-change', 'mousedown'],
    ['void-multiselect', '<void-multiselect open><void-multiselect-content><void-option value="a">A</void-option></void-multiselect-content></void-multiselect>', 'void-option', 'void-change'],
    ['void-tabs', '<void-tabs value="a"><void-tabs-list><void-tabs-trigger value="a">A</void-tabs-trigger><void-tabs-trigger value="b">B</void-tabs-trigger></void-tabs-list></void-tabs>', 'void-tabs-trigger[value=b]', 'void-change'],
    ['void-table', '<void-table><table><thead><tr><th data-sort="text">Name</th></tr></thead><tbody><tr><td>x</td></tr></tbody></table></void-table>', 'th button', 'void-sort'],
  ];
  for (const [name, markup, selector, event, on = 'click'] of cases) {
    it(name, async () => {
      document.body.innerHTML = markup;
      for (const el of document.body.querySelectorAll('*')) await (el as HTMLElement & { updateComplete?: Promise<unknown> }).updateComplete;
      await new Promise((r) => setTimeout(r, 30));
      let seen = 0;
      document.body.addEventListener(event, () => seen++, { once: false });
      const press = (move: number): void => {
        const target = document.body.querySelector(selector)!;
        wait(1000);
        pointer(target, 'pointerdown', 50, 100);
        pointer(target, 'pointerup', 50, 100 + move);
        target.dispatchEvent(at(new MouseEvent(on, { bubbles: true, composed: true, cancelable: true, detail: 1 })));
      };
      press(14);
      expect(seen, 'a drag').toBe(0);
      press(2);
      expect(seen, 'a tap').toBe(1);
    });
  }

  it('void-button neither submits nor resets its form, nor opens its link', async () => {
    document.body.innerHTML = '<form><void-button type="submit">Send</void-button><void-button type="reset">Reset</void-button><void-button><a href="#x">Link</a></void-button></form>';
    const [send, reset, link] = [...document.querySelectorAll('void-button')];
    await link.updateComplete;
    const seen: string[] = [];
    const form = document.querySelector('form')!;
    form.requestSubmit = () => void seen.push('submit');
    form.reset = () => void seen.push('reset');
    const press = (el: Element, move: number): MouseEvent => {
      wait(1000);
      pointer(el, 'pointerdown', 50, 100);
      pointer(el, 'pointerup', 50 + move, 100);
      return click(el);
    };
    press(send, 12);
    press(reset, 12);
    expect(press(link.firstElementChild!, 12).defaultPrevented).toBe(true);
    expect(seen).toEqual([]);
    press(send, 0);
    press(reset, 0);
    expect(press(link.firstElementChild!, 0).defaultPrevented).toBe(false);
    expect(seen).toEqual(['submit', 'reset']);
  });
});
