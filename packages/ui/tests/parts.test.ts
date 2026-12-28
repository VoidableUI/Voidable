// @vitest-environment happy-dom
// PartsController (#52): lookup, owned attributes (set / provide / token),
// release, the per-sync sweep and the morph handover, on a minimal host.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { VoidElement } from '../src/base.js';
import { PartsController, triggerControl } from '../src/parts.js';

class TestHost extends VoidElement {
  wires = 0;
  role2 = 'listbox';
  readonly parts = new PartsController(this, {
    tags: ['x-host-trigger', 'x-host-content', 'x-host-item'],
    onChange: () => this.wire(),
  });

  wire(): void {
    this.wires++;
    const content = this.parts.one('x-host-content');
    const control = triggerControl(this.parts.one('x-host-trigger'));
    for (const item of this.parts.all('x-host-item')) this.parts.set(item, 'role', 'option');
    if (!content) return;
    this.parts.set(content, 'role', this.role2);
    const id = this.parts.id(content, 'x-host');
    if (control) {
      this.parts.set(control, 'aria-controls', id);
      this.parts.token(control, 'aria-describedby', id);
    }
  }
}
customElements.define('x-host', TestHost);

/** A second parent that wants another role on the same element. Its limit is its own; 200 stops a broken one. */
class OtherHost extends VoidElement {
  wires = 0;
  readonly parts = new PartsController(this, {
    tags: ['x-host-content'],
    onChange: () => {
      const content = this.parts.one('x-host-content');
      if (content && this.wires++ < 200) this.parts.set(content, 'role', 'tree');
    },
  });
}
customElements.define('y-host', OtherHost);

const tick = () => new Promise((r) => setTimeout(r, 0));

async function mount(html: string): Promise<TestHost> {
  document.body.innerHTML = html;
  const el = document.querySelector('x-host') as TestHost;
  await el.updateComplete;
  await tick();
  return el;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('PartsController', () => {
  it('finds its own parts and not those of a nested host of the same tag', async () => {
    const el = await mount('<x-host><x-host-item id="a"></x-host-item><x-host><x-host-item id="b"></x-host-item></x-host></x-host>');
    expect(el.parts.all('x-host-item').map((i) => i.id)).toEqual(['a']);
    expect(el.querySelector('#b')!.getAttribute('role')).toBe('option');
  });

  it('generates an id only when there is none, and never replaces a server id', async () => {
    const el = await mount('<x-host><x-host-trigger><button></button></x-host-trigger><x-host-content></x-host-content></x-host>');
    const content = el.querySelector('x-host-content')!;
    expect(content.id).toMatch(/^x-host-/);
    const generated = content.id;
    el.parts.sync();
    expect(content.id).toBe(generated);
    const other = await mount('<x-host><x-host-trigger><button></button></x-host-trigger><x-host-content id="srv"></x-host-content></x-host>');
    expect(other.querySelector('x-host-content')!.id).toBe('srv');
    expect(other.querySelector('button')!.getAttribute('aria-controls')).toBe('srv');
  });

  it('adds its token to a list attribute, keeping the others', async () => {
    const el = await mount('<x-host><x-host-trigger><button aria-describedby="help"></button></x-host-trigger><x-host-content id="c"></x-host-content></x-host>');
    expect(el.querySelector('button')!.getAttribute('aria-describedby')).toBe('help c');
  });

  it('releases what it wrote on an element that stops being its part', async () => {
    const el = await mount('<x-host><x-host-item></x-host-item><x-host-content></x-host-content></x-host>');
    const item = el.querySelector('x-host-item')!;
    const content = el.querySelector('x-host-content')!;
    document.body.append(item, content);
    await tick();
    expect(item.hasAttribute('role')).toBe(false);
    expect(content.hasAttribute('role')).toBe(false);
    expect(content.hasAttribute('id')).toBe(false);
  });

  it('sweeps what an earlier sync wired and this one did not (a control swapped inside the trigger)', async () => {
    const el = await mount('<x-host><x-host-trigger><button id="one"></button></x-host-trigger><x-host-content id="c"></x-host-content></x-host>');
    const one = el.querySelector('#one')!;
    const two = document.createElement('button');
    one.before(two);
    await tick();
    expect(two.getAttribute('aria-controls')).toBe('c');
    expect(one.hasAttribute('aria-controls')).toBe(false);
    expect(one.hasAttribute('aria-describedby')).toBe(false);
  });

  it('puts back an owned attribute someone else changed', async () => {
    const el = await mount('<x-host><x-host-content></x-host-content></x-host>');
    const content = el.querySelector('x-host-content')!;
    content.setAttribute('role', 'presentation');
    await tick();
    expect(content.getAttribute('role')).toBe('listbox');
  });

  it('settles: its own writes do not make it sync again', async () => {
    const el = await mount('<x-host><x-host-trigger><button></button></x-host-trigger><x-host-content></x-host-content></x-host>');
    const before = el.wires;
    await tick();
    await tick();
    expect(el.wires).toBe(before);
  });

  it('copies what it owns onto the server markup before a morph, matched by place', async () => {
    const el = await mount('<x-host><x-host-trigger><button></button></x-host-trigger><x-host-content></x-host-content></x-host>');
    const content = el.querySelector('x-host-content')!;
    const incoming = document.createElement('x-host');
    incoming.innerHTML = '<x-host-trigger><button aria-describedby="new"></button></x-host-trigger><x-host-content></x-host-content>';
    el.voidBeforeMorph(incoming);
    const next = incoming.querySelector('x-host-content')!;
    expect(next.id).toBe(content.id);
    expect(next.getAttribute('role')).toBe('listbox');
    expect(incoming.querySelector('button')!.getAttribute('aria-describedby')).toBe(`new ${content.id}`);
  });

  describe('repairs of an owned attribute are bounded', () => {
    const DEV = Symbol.for('voidable.dev');
    const MARKUP = '<x-host><x-host-trigger><button></button></x-host-trigger><x-host-content></x-host-content></x-host>';
    const observers: MutationObserver[] = [];

    /** A script that gives `name` on `el` the value `mine` (null: removes it) whenever it changes; returns how often it did. Stops after 200, so a broken limit fails instead of hanging. */
    const fight = (el: Element, name: string, mine: string | null) => {
      const count = { undone: 0 };
      const undo = () => (mine === null ? el.removeAttribute(name) : el.setAttribute(name, mine));
      const observer = new MutationObserver(() => {
        // Writing the value it already has would be a record of its own.
        if (el.getAttribute(name) === mine || count.undone >= 200) return;
        count.undone++;
        undo();
      });
      observer.observe(el, { attributes: true, attributeFilter: [name] });
      observers.push(observer);
      undo();
      return count;
    };
    const quiet = async () => {
      for (let i = 0; i < 20; i++) await tick();
    };

    afterEach(() => {
      for (const o of observers.splice(0)) o.disconnect();
      delete (globalThis as Record<symbol, unknown>)[DEV];
    });

    it('puts back an attribute that is removed or changed once, whatever its mode', async () => {
      const el = await mount(MARKUP);
      const button = el.querySelector('button')!;
      const content = el.querySelector('x-host-content')!;
      content.setAttribute('role', 'menu');
      button.removeAttribute('aria-describedby');
      await tick();
      expect(content.getAttribute('role')).toBe('listbox');
      expect(button.getAttribute('aria-describedby')).toBe(content.id);
      content.removeAttribute('id');
      await tick();
      expect(content.id).toMatch(/^x-host-/);
      expect(button.getAttribute('aria-controls')).toBe(content.id);
    });

    it('lets the other writer win a controlled attribute, and reports it once', async () => {
      const report = vi.fn();
      (globalThis as Record<symbol, unknown>)[DEV] = { report };
      const el = await mount(MARKUP);
      const content = el.querySelector('x-host-content')!;
      const count = fight(content, 'role', 'mine');
      await quiet();
      expect(count.undone).toBe(10);
      expect(content.getAttribute('role')).toBe('mine');
      expect(report).toHaveBeenCalledTimes(1);
      expect(report.mock.calls[0]![0]).toMatchObject({ kind: 'attribute-fight', tag: 'x-host-content', subject: 'role', element: content });
      expect(report.mock.calls[0]![0].message).toContain('<x-host> manages');
      // Another sync of the parent leaves it alone, and so does a morph.
      el.parts.sync();
      expect(content.getAttribute('role')).toBe('mine');
      const incoming = document.createElement('x-host');
      incoming.innerHTML = '<x-host-trigger><button></button></x-host-trigger><x-host-content role="server"></x-host-content>';
      el.voidBeforeMorph(incoming);
      expect(incoming.querySelector('x-host-content')!.getAttribute('role')).toBe('server');
      // Its other attributes are still repaired.
      const button = el.querySelector('button')!;
      button.removeAttribute('aria-controls');
      await tick();
      expect(button.getAttribute('aria-controls')).toBe(content.id);
    });

    it('writes a new value of its own, and defends it again, after giving up', async () => {
      const el = await mount(MARKUP);
      const content = el.querySelector('x-host-content')!;
      for (let i = 0; i < 20; i++) {
        content.setAttribute('role', 'mine');
        await tick();
      }
      expect(content.getAttribute('role')).toBe('mine');
      el.role2 = 'tree';
      el.parts.sync();
      expect(content.getAttribute('role')).toBe('tree');
      content.setAttribute('role', 'mine');
      await tick();
      expect(content.getAttribute('role')).toBe('tree');
    });

    it('ends for a generated id, which differs every time, and what refers to it', async () => {
      const el = await mount(MARKUP);
      const content = el.querySelector('x-host-content')!;
      const button = el.querySelector('button')!;
      const ids = fight(content, 'id', null);
      const refs = fight(button, 'aria-controls', null);
      await quiet();
      expect(ids.undone).toBe(10);
      expect(refs.undone).toBeLessThan(40);
      expect(content.hasAttribute('id')).toBe(false);
      const wires = el.wires;
      await quiet();
      expect(el.wires).toBe(wires);
    });

    it('ends for a token of a list attribute', async () => {
      const el = await mount(MARKUP);
      const button = el.querySelector('button')!;
      const count = fight(button, 'aria-describedby', 'mine');
      await quiet();
      expect(count.undone).toBe(10);
      expect(button.getAttribute('aria-describedby')).toBe('mine');
    });

    it('ends when two parents own the same attribute of one element', async () => {
      const el = await mount('<y-host><x-host><x-host-content></x-host-content></x-host></y-host>');
      const content = el.querySelector('x-host-content')!;
      const other = document.querySelector('y-host') as OtherHost;
      await quiet();
      const wires = [el.wires, other.wires];
      expect(Math.max(...wires)).toBeLessThan(40);
      expect(['listbox', 'tree']).toContain(content.getAttribute('role'));
      await quiet();
      expect([el.wires, other.wires]).toEqual(wires);
    });

    it('keeps repairing changes that are spread out in time', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        const el = await mount(MARKUP);
        const content = el.querySelector('x-host-content')!;
        for (let i = 0; i < 30; i++) {
          vi.setSystemTime(Date.now() + 200);
          content.removeAttribute('role');
          await tick();
        }
        expect(content.getAttribute('role')).toBe('listbox');
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it('triggerControl is the first element child of the trigger part', () => {
    const t = document.createElement('x-host-trigger');
    expect(triggerControl(t)).toBeNull();
    t.innerHTML = 'text <a></a><b></b>';
    expect(triggerControl(t)!.localName).toBe('a');
    expect(triggerControl(null)).toBeNull();
  });

  it('triggerControl is the inner link or button of a link button, and the button itself otherwise', () => {
    const t = document.createElement('x-host-trigger');
    t.innerHTML = '<void-button>Plain</void-button>';
    expect(triggerControl(t)!.localName).toBe('void-button');
    t.innerHTML = '<void-button><a href="#">Link</a></void-button>';
    expect(triggerControl(t)!.localName).toBe('a');
    t.innerHTML = '<void-button><button>Inner</button></void-button>';
    expect(triggerControl(t)!.localName).toBe('button');
    t.innerHTML = '<void-button><a>No href</a></void-button>';
    expect(triggerControl(t)!.localName).toBe('void-button');
  });
});
