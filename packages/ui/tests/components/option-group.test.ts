// @vitest-environment happy-dom
// <void-option-group> in the pickers: a labelled role="group" inside the listbox. Options move,
// filter and choose across groups as if the groups were not there; no node is moved.
import { describe, it, expect, afterEach } from 'vitest';
import '../../src/components/combobox.js';
import '../../src/components/multiselect.js';
import { VoidElement } from '../../src/base.js';
import { VoidOptionGroup, type VoidOption } from '../../src/components/option.js';
import type { VoidCombobox } from '../../src/components/combobox.js';
import type { VoidMultiselect } from '../../src/components/multiselect.js';

const settle = async () => {
  for (let i = 0; i < 4; i++) {
    await Promise.resolve();
    await Promise.all(Array.from(document.querySelectorAll('*')).map((e) => (e as Partial<VoidElement>).updateComplete));
  }
};

async function mount<T extends Element>(html: string): Promise<T> {
  document.body.innerHTML = html;
  await settle();
  return document.body.firstElementChild as T;
}

const key = (target: Element, k: string) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

const type = async (el: VoidCombobox, text: string) => {
  const input = el.querySelector('input')!;
  input.value = text;
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  await settle();
};

const LIST =
  '<void-option value="none">No model</void-option>' +
  '<void-option-group id="g1"><void-option-group-label>Curated</void-option-group-label>' +
  '<void-option value="a">Alpha</void-option><void-option value="b" disabled>Beta</void-option></void-option-group>' +
  '<void-option-group id="g2"><void-option-group-label id="mine">Discovered</void-option-group-label>' +
  '<void-option value="c">Gamma</void-option><void-option value="d">Delta</void-option></void-option-group>';
const COMBO = `<void-combobox name="c"><void-combobox-content>${LIST}</void-combobox-content></void-combobox>`;
const MULTI = `<void-multiselect name="m"><void-multiselect-content>${LIST}</void-multiselect-content></void-multiselect>`;

const group = (id: string) => document.getElementById(id)!;
const activeValue = () => document.querySelector('void-option[active]')?.getAttribute('value') ?? null;

afterEach(() => {
  document.body.innerHTML = '';
});

describe('void-option-group', () => {
  it('is a registered VoidElement', () => {
    expect(customElements.get('void-option-group')).toBe(VoidOptionGroup);
    expect(Object.getPrototypeOf(VoidOptionGroup)).toBe(VoidElement);
  });

  for (const [name, html] of [['combobox', COMBO], ['multiselect', MULTI]] as const) {
    it(`${name}: is a role="group" named by its label; ids are generated only when missing`, async () => {
      await mount(html);
      const [first, second] = Array.from(document.querySelectorAll('void-option-group-label'));
      expect(group('g1').getAttribute('role')).toBe('group');
      expect(first!.id).not.toBe('');
      expect(group('g1').getAttribute('aria-labelledby')).toBe(first!.id);
      expect(second!.id).toBe('mine');
      expect(group('g2').getAttribute('aria-labelledby')).toBe('mine');
      expect(first!.hasAttribute('role')).toBe(false);
    });

    it(`${name}: moves no node and wires every option`, async () => {
      document.body.innerHTML = html;
      const authored = Array.from(document.querySelectorAll('void-option, void-option-group, void-option-group-label'));
      const where = authored.map((n) => [n, n.parentNode] as const);
      await settle();
      expect(Array.from(document.querySelectorAll('void-option, void-option-group, void-option-group-label'))).toEqual(authored);
      expect(where.every(([n, p]) => n.parentNode === p)).toBe(true);
      expect(Array.from(document.querySelectorAll('void-option')).every((o) => o.getAttribute('role') === 'option' && o.id)).toBe(true);
    });

    it(`${name}: wires groups and options that arrive late, move between groups or leave`, async () => {
      const el = await mount<VoidElement>(html);
      const content = el.querySelector(`void-${name}-content`)!;
      content.insertAdjacentHTML('beforeend', '<void-option-group id="g3"><void-option-group-label>Late</void-option-group-label></void-option-group>');
      await settle();
      const late = group('g3');
      expect(late.getAttribute('aria-labelledby')).toBe(late.firstElementChild!.id);
      // Nothing to show yet.
      expect(late.hidden).toBe(true);
      late.append(el.querySelector('void-option[value=d]')!);
      await settle();
      expect(late.hidden).toBe(false);
      content.prepend(late);
      await settle();
      expect(late.hidden).toBe(false);
      group('g2').querySelector('void-option')!.remove();
      await settle();
      expect(group('g2').hidden).toBe(true);
      const gone = group('g2');
      gone.remove();
      await settle();
      // What the picker wrote goes with it.
      expect(gone.hidden).toBe(false);
    });

    it(`${name}: a label added or replaced later names the group`, async () => {
      await mount(html);
      group('g2').querySelector('void-option-group-label')!.remove();
      await settle();
      expect(group('g2').hasAttribute('aria-labelledby')).toBe(false);
      group('g2').insertAdjacentHTML('afterbegin', '<void-option-group-label>Found</void-option-group-label>');
      await settle();
      expect(group('g2').getAttribute('aria-labelledby')).toBe(group('g2').firstElementChild!.id);
    });

    it(`${name}: carries what was written onto server markup before a morph`, async () => {
      const el = await mount<VoidElement>(html);
      const t = document.createElement('template');
      t.innerHTML = html;
      const incoming = t.content.firstElementChild!;
      el.voidBeforeMorph(incoming);
      expect(Array.from(incoming.querySelectorAll('void-option')).map((o) => o.id)).toEqual(
        Array.from(el.querySelectorAll('void-option')).map((o) => o.id),
      );
      const live = group('g1') as VoidElement;
      const next = incoming.querySelector('#g1')!;
      live.voidBeforeMorph(next);
      expect(next.getAttribute('role')).toBe('group');
      expect(next.getAttribute('aria-labelledby')).toBe(live.getAttribute('aria-labelledby'));
      expect(next.firstElementChild!.id).toBe(live.firstElementChild!.id);
    });
  }
});

describe('void-combobox with groups', () => {
  it('filters by option labels only, and hides a group with no match together with its label', async () => {
    const el = await mount<VoidCombobox>(COMBO);
    el.querySelector('input')!.dispatchEvent(new FocusEvent('focus'));
    await type(el, 'gam');
    expect(group('g1').hidden).toBe(true);
    expect(group('g2').hidden).toBe(false);
    // "Curated" is the label of a group, not an option.
    await type(el, 'curated');
    expect(group('g1').hidden).toBe(true);
    expect(el.querySelector('void-combobox-content')!.hasAttribute('empty')).toBe(true);
    await type(el, '');
    expect(group('g1').hidden || group('g2').hidden).toBe(false);
  });

  it('moves through options across groups in document order, wrapping', async () => {
    const el = await mount<VoidCombobox>(COMBO);
    const input = el.querySelector('input')!;
    input.dispatchEvent(new FocusEvent('focus'));
    const seen: (string | null)[] = [];
    for (let i = 0; i < 5; i++) {
      key(input, 'ArrowDown');
      await settle();
      seen.push(activeValue());
    }
    expect(seen).toEqual(['none', 'a', 'c', 'd', 'none']);
    key(input, 'ArrowUp');
    await settle();
    expect(activeValue()).toBe('d');
    key(input, 'Enter');
    await settle();
    expect(el.value).toBe('d');
  });

  it('does not choose or close on a press on a group label, and keeps focus in the field', async () => {
    const el = await mount<VoidCombobox>(COMBO);
    el.querySelector('input')!.dispatchEvent(new FocusEvent('focus'));
    await settle();
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    el.querySelector('void-option-group-label')!.dispatchEvent(down);
    await settle();
    expect(down.defaultPrevented).toBe(true);
    expect(el.value).toBe('');
    expect(el.open).toBe(true);
  });
});

describe('void-multiselect with groups', () => {
  it('moves across groups with arrows, Home, End and typing; a label is never highlighted', async () => {
    const el = await mount<VoidMultiselect>(MULTI);
    const trigger = el.querySelector('[role=combobox]')!;
    const press = async (k: string) => {
      key(trigger, k);
      await settle();
      return activeValue();
    };
    expect(await press('ArrowDown')).toBe('none');
    expect(await press('ArrowDown')).toBe('a');
    expect(await press('ArrowDown')).toBe('c');
    expect(await press('End')).toBe('d');
    expect(await press('Home')).toBe('none');
    expect(await press('g')).toBe('c');
    key(trigger, ' ');
    await settle();
    expect(el.value).toEqual(['c']);
  });

  it('ignores a click on a group label', async () => {
    const el = await mount<VoidMultiselect>(MULTI);
    el.open = true;
    await settle();
    el.querySelector('void-option-group-label')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await settle();
    expect(el.value).toEqual([]);
    expect(el.open).toBe(true);
  });

  it('submits and reports chosen options in document order, whatever their group', async () => {
    const el = await mount<VoidMultiselect>(MULTI);
    el.value = ['d', 'a'];
    await settle();
    expect(el.value).toEqual(['a', 'd']);
    expect(Array.from(el.querySelectorAll<VoidOption>('void-option')).filter((o) => o.selected).map((o) => o.value)).toEqual(['a', 'd']);
  });
});
