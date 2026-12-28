// @vitest-environment happy-dom
// One rule (#67): a control's `value` is reflected to the `value` attribute whenever it changes (the user,
// a property set), setting the attribute sets the property, and the form reset target stays what the
// control started with. A password field and a masked PIN input keep their text out of the attribute.
import { describe, it, expect, beforeEach } from 'vitest';
import { VoidInput } from '../src/components/input.js';
import { VoidTextarea } from '../src/components/textarea.js';
import { VoidActionInput } from '../src/components/action-input.js';
import { VoidButton } from '../src/components/button.js';
import { VoidComposeInput } from '../src/components/compose-input.js';
import { VoidSlider } from '../src/components/slider.js';
import { VoidGauge } from '../src/components/gauge.js';
import { VoidPinInput } from '../src/components/pin-input.js';
import { VoidRadioGroup } from '../src/components/radio-group.js';
import { VoidRadio } from '../src/components/radio.js';
import { VoidSelect } from '../src/components/select.js';
import { VoidCombobox } from '../src/components/combobox.js';
import { VoidMultiselect } from '../src/components/multiselect.js';
import { VoidOption } from '../src/components/option.js';
import { VoidCheckboxGroup } from '../src/components/checkbox-group.js';
import { VoidCheckbox } from '../src/components/checkbox.js';
import { VoidTagsInput } from '../src/components/tags-input.js';
import { VoidToggle } from '../src/components/toggle.js';

const defs: Array<[string, CustomElementConstructor]> = [
  ['void-input', VoidInput], ['void-textarea', VoidTextarea], ['void-action-input', VoidActionInput],
  ['void-button', VoidButton],
  ['void-compose-input', VoidComposeInput], ['void-slider', VoidSlider], ['void-gauge', VoidGauge],
  ['void-pin-input', VoidPinInput], ['void-radio-group', VoidRadioGroup], ['void-radio', VoidRadio],
  ['void-select', VoidSelect], ['void-combobox', VoidCombobox], ['void-multiselect', VoidMultiselect],
  ['void-option', VoidOption], ['void-checkbox-group', VoidCheckboxGroup], ['void-checkbox', VoidCheckbox],
  ['void-tags-input', VoidTagsInput], ['void-toggle', VoidToggle],
];
for (const [tag, ctor] of defs) if (!customElements.get(tag)) customElements.define(tag, ctor);

const settle = (el: Element & { updateComplete: Promise<boolean> }) => el.updateComplete.then(() => el.updateComplete);

async function mount<T extends HTMLElement & { updateComplete: Promise<boolean> }>(html: string, tag: string): Promise<T> {
  document.body.innerHTML = html;
  const el = document.querySelector(tag) as T;
  await settle(el);
  return el;
}

/** What the user does to a native text control: type, which fires `input`. */
function type(control: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  control.value = text;
  control.dispatchEvent(new Event('input', { bubbles: true }));
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe.each([
  ['void-input', 'input'],
  ['void-textarea', 'textarea'],
  ['void-action-input', 'input'],
] as const)('%s', (tag, inner) => {
  it('reflects what the user types, and a property set', async () => {
    const el = await mount<VoidInput>(`<${tag} name="n"></${tag}>`, tag);
    type(el.querySelector(inner)!, 'typed');
    await settle(el);
    expect(el.getAttribute('value')).toBe('typed');
    el.value = 'set';
    await settle(el);
    expect(el.getAttribute('value')).toBe('set');
    expect(el.querySelector(inner)!.value).toBe('set');
  });

  it('sets the property from the attribute', async () => {
    const el = await mount<VoidInput>(`<${tag} value="seed"></${tag}>`, tag);
    expect(el.value).toBe('seed');
    el.setAttribute('value', 'next');
    await settle(el);
    expect(el.value).toBe('next');
    expect(el.querySelector(inner)!.value).toBe('next');
  });

  it('keeps the value the control started with as the form reset target', async () => {
    document.body.innerHTML = `<form><${tag} name="n" value="start"></${tag}></form>`;
    const el = document.querySelector(tag) as VoidInput;
    await settle(el);
    type(el.querySelector(inner)!, 'edited');
    await settle(el);
    expect(el.getAttribute('value')).toBe('edited');
    el.closest('form')!.reset();
    await new Promise((r) => setTimeout(r, 10));
    await settle(el);
    expect(el.value).toBe('start');
    expect(el.getAttribute('value')).toBe('start');
  });

  it('does not touch the native control while the user types (caret and composition stay)', async () => {
    const el = await mount<VoidInput>(`<${tag}></${tag}>`, tag);
    const control = el.querySelector(inner)!;
    let writes = 0;
    const proto = Object.getPrototypeOf(control);
    const desc = Object.getOwnPropertyDescriptor(proto, 'value')!;
    Object.defineProperty(control, 'value', {
      configurable: true,
      get: () => desc.get!.call(control),
      set: (v) => { writes++; desc.set!.call(control, v); },
    });
    type(control, 'a');
    await settle(el);
    type(control, 'ab');
    await settle(el);
    // The test's own two writes are the only ones: reflecting to the host does not write back.
    expect(writes).toBe(2);
    expect(el.getAttribute('value')).toBe('ab');
  });
});

describe('secrets stay out of the attribute', () => {
  it('a password void-input does not reflect what is typed', async () => {
    const el = await mount<VoidInput>('<void-input type="password"></void-input>', 'void-input');
    type(el.querySelector('input')!, 'hunter2');
    await settle(el);
    expect(el.value).toBe('hunter2');
    el.value = 'swordfish';
    await settle(el);
    expect(el.getAttribute('value') ?? '').not.toContain('hunter2');
    expect(el.getAttribute('value') ?? '').not.toContain('swordfish');
  });

  it('a field switched to password takes back the text it reflected', async () => {
    const el = await mount<VoidInput>('<void-input></void-input>', 'void-input');
    el.value = 'visible';
    await settle(el);
    expect(el.getAttribute('value')).toBe('visible');
    el.type = 'password';
    await settle(el);
    await settle(el);
    expect(el.hasAttribute('value')).toBe(false);
    expect(el.value).toBe('visible');
  });

  it('a password action input does not reflect', async () => {
    const el = await mount<VoidActionInput>('<void-action-input type="password"></void-action-input>', 'void-action-input');
    type(el.querySelector('input')!, 'hunter2');
    await settle(el);
    expect(el.getAttribute('value') ?? '').not.toContain('hunter2');
  });

  it('a masked pin input does not reflect, an unmasked one does', async () => {
    const masked = await mount<VoidPinInput>('<void-pin-input mask length="4"></void-pin-input>', 'void-pin-input');
    masked.value = '1234';
    await settle(masked);
    expect(masked.getAttribute('value') ?? '').not.toContain('1234');
    const open = await mount<VoidPinInput>('<void-pin-input length="4"></void-pin-input>', 'void-pin-input');
    open.value = '1234';
    await settle(open);
    expect(open.getAttribute('value')).toBe('1234');
  });
});

/** Every attribute of the element and of what is inside it, as `tag[name]=value`. */
const attributes = (el: Element): string[] =>
  [el, ...el.querySelectorAll('*')].flatMap((n) => Array.from(n.attributes, (a) => `${n.localName}[${a.name}]=${a.value}`));

/** Records every value an attribute in the page ever had while `run` ran, also one that was removed again. */
async function attributesDuring(run: () => Promise<void>): Promise<string[]> {
  const seen: string[] = [];
  const original = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name: string, value: string) {
    seen.push(`${this.localName}[${name}]=${value}`);
    original.call(this, name, value);
  };
  try {
    await run();
  } finally {
    Element.prototype.setAttribute = original;
  }
  return seen;
}

describe.each([
  ['void-input', { type: 'password' }, { type: 'text' }],
  ['void-action-input', { type: 'password' }, { type: 'text' }],
  ['void-pin-input', { mask: true }, { mask: false }],
] as const)('a secret in %s is in no attribute of the host or anything inside it', (tag, hide, show) => {
  const SECRET = '918273';
  const expectClean = (el: Element, seen: string[] = []) => {
    expect([...attributes(el), ...seen].filter((a) => a.includes(SECRET))).toEqual([]);
    expect(el.outerHTML).not.toContain(SECRET);
  };
  const shown = (el: Element) => Array.from(el.querySelectorAll('input'), (i) => i.value).join('');
  const make = () => document.createElement(tag) as VoidInput;

  it.each([
    ['the value set before the type', [{ value: SECRET }, hide]],
    ['the type set before the value', [hide, { value: SECRET }]],
  ] as const)('%s, before the first render', async (_, steps) => {
    const el = make();
    const seen = await attributesDuring(async () => {
      for (const step of steps) Object.assign(el, step);
      document.body.append(el);
      await settle(el);
    });
    expectClean(el, seen);
    expect(shown(el)).toBe(SECRET);
  });

  it('set after the first render, alone or with the type', async () => {
    const el = make();
    Object.assign(el, hide);
    document.body.append(el);
    await settle(el);
    const other = make();
    document.body.append(other);
    await settle(other);
    const seen = await attributesDuring(async () => {
      el.value = SECRET;
      Object.assign(other, { value: SECRET }, hide);
      await settle(el);
      await settle(other);
    });
    for (const e of [el, other]) {
      expectClean(e, seen);
      expect(shown(e)).toBe(SECRET);
    }
  });

  it('switched to hidden after it was shown', async () => {
    const el = make();
    el.value = SECRET;
    document.body.append(el);
    await settle(el);
    expect(el.getAttribute('value')).toBe(SECRET);
    Object.assign(el, hide);
    await settle(el);
    expectClean(el);
    expect(el.value).toBe(SECRET);
    expect(shown(el)).toBe(SECRET);
  });

  it('a form reset returns to it', async () => {
    const form = document.createElement('form');
    const el = make();
    Object.assign(el, { value: SECRET, name: 'secret' }, hide);
    form.append(el);
    document.body.append(form);
    await settle(el);
    const reset = async () => {
      form.reset();
      await new Promise((r) => setTimeout(r, 10));
      await settle(el);
      expect(el.value).toBe(SECRET);
      expect(shown(el)).toBe(SECRET);
      expectClean(el);
    };
    el.value = '000000';
    await settle(el);
    await reset();
    // Again with nothing changed: the native control was emptied, the host was not.
    await reset();
  });

  it('a value attribute from the markup stays on the host only', async () => {
    const attr = 'mask' in hide ? 'mask' : 'type="password"';
    const el = await mount<VoidInput>(`<${tag} ${attr} value="${SECRET}"></${tag}>`, tag);
    expect(attributes(el).filter((a) => a.includes(SECRET))).toEqual([`${tag}[value]=${SECRET}`]);
    expect(shown(el)).toBe(SECRET);
  });

  it('reflects again once it is shown and changed', async () => {
    const el = make();
    Object.assign(el, { value: SECRET }, hide);
    document.body.append(el);
    await settle(el);
    Object.assign(el, show);
    await settle(el);
    expectClean(el);
    el.value = '555555';
    await settle(el);
    expect(el.getAttribute('value')).toBe('555555');
  });
});

describe.each(['void-input', 'void-action-input'] as const)('the reset target of a password %s', (tag) => {
  async function inForm(): Promise<{ el: VoidInput; reset: () => Promise<void> }> {
    const form = document.createElement('form');
    const el = document.createElement(tag) as VoidInput;
    Object.assign(el, { value: 'hunter2', type: 'password', name: 'pw' });
    form.append(el);
    document.body.append(form);
    await settle(el);
    const reset = async () => {
      form.reset();
      await new Promise((r) => setTimeout(r, 10));
      await settle(el);
    };
    return { el, reset };
  }

  it('survives the native input being rebuilt', async () => {
    const { el, reset } = await inForm();
    const before = el.querySelector('input');
    el.innerHTML = '';
    el.requestUpdate();
    await settle(el);
    expect(el.querySelector('input')).not.toBeNull();
    expect(el.querySelector('input')).not.toBe(before);
    expect(el.outerHTML).not.toContain('hunter2');
    el.value = 'edited';
    await settle(el);
    await reset();
    expect(el.value).toBe('hunter2');
    expect(el.querySelector('input')!.value).toBe('hunter2');
    expect(el.outerHTML).not.toContain('hunter2');
  });

  it('stays in memory while the password is revealed', async () => {
    const { el, reset } = await inForm();
    el.type = 'text';
    await settle(el);
    expect(el.outerHTML).not.toContain('hunter2');
    el.value = 'edited';
    await settle(el);
    expect(el.querySelector('input')!.hasAttribute('value')).toBe(false);
    await reset();
    expect(el.value).toBe('hunter2');
  });

  it('is cleared from the native input without emptying it after a reset as text', async () => {
    document.body.innerHTML = `<form><${tag} name="pw" value="start"></${tag}></form>`;
    const el = document.querySelector(tag) as VoidInput;
    await settle(el);
    el.closest('form')!.reset();
    await new Promise((r) => setTimeout(r, 10));
    await settle(el);
    el.type = 'password';
    await settle(el);
    expect(el.outerHTML).not.toContain('start');
    expect(el.querySelector('input')!.value).toBe('start');
    expect(el.value).toBe('start');
  });
});

describe('void-compose-input', () => {
  it('reflects the draft and clears the attribute value after a send', async () => {
    const el = await mount<VoidComposeInput>(
      '<void-compose-input aria-label="Message"><void-compose-input-actions><void-button type="submit">Send</void-button></void-compose-input-actions></void-compose-input>',
      'void-compose-input',
    );
    type(el.querySelector('textarea')!, 'hello');
    await settle(el);
    expect(el.getAttribute('value')).toBe('hello');
    el.querySelector<HTMLElement>('void-button[type="submit"]')!.click();
    await settle(el);
    expect(el.getAttribute('value')).toBe('');
  });
});

describe('numbers and strings', () => {
  it('slider reflects the position and follows the attribute', async () => {
    const el = await mount<VoidSlider>('<void-slider></void-slider>', 'void-slider');
    expect(el.getAttribute('value')).toBe('50');
    const range = el.querySelector('input')!;
    range.value = '70';
    range.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(el);
    expect(el.getAttribute('value')).toBe('70');
    el.setAttribute('value', '20');
    await settle(el);
    expect(el.value).toBe(20);
    expect(range.value).toBe('20');
  });

  it('gauge reflects a property set', async () => {
    const el = await mount<VoidGauge>('<void-gauge value="10"></void-gauge>', 'void-gauge');
    el.value = 64;
    await settle(el);
    expect(el.getAttribute('value')).toBe('64');
  });

  it('pin input reflects what the cells hold', async () => {
    const el = await mount<VoidPinInput>('<void-pin-input length="4"></void-pin-input>', 'void-pin-input');
    const cells = el.querySelectorAll<HTMLInputElement>('.void-pin-cell');
    cells[0]!.value = '1';
    cells[0]!.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(el);
    expect(el.getAttribute('value')).toBe('1');
  });

  it('toggle reflects the value it stands for', async () => {
    const el = await mount<VoidToggle>('<void-toggle>Bold</void-toggle>', 'void-toggle');
    el.value = 'bold';
    await settle(el);
    expect(el.getAttribute('value')).toBe('bold');
  });

  it('radio group reflects the chosen radio and follows the attribute', async () => {
    const el = await mount<VoidRadioGroup>(
      '<void-radio-group name="s" value="s"><void-radio value="s">S</void-radio><void-radio value="l">L</void-radio></void-radio-group>',
      'void-radio-group',
    );
    expect(el.getAttribute('value')).toBe('s');
    el.querySelector<VoidRadio>('void-radio[value="l"]')!.click();
    await settle(el);
    expect(el.getAttribute('value')).toBe('l');
    el.setAttribute('value', 's');
    await settle(el);
    expect(el.value).toBe('s');
  });

  it('tags input reflects the tags as a JSON array and parses it back', async () => {
    const el = await mount<VoidTagsInput>('<void-tags-input></void-tags-input>', 'void-tags-input');
    el.value = ['a', 'b'];
    await settle(el);
    expect(el.getAttribute('value')).toBe('["a","b"]');
    el.setAttribute('value', '["c"]');
    await settle(el);
    expect(el.value).toEqual(['c']);
  });

  it('tags input never holds null when its reflected attribute is removed or invalid', async () => {
    const el = await mount<VoidTagsInput>('<void-tags-input></void-tags-input>', 'void-tags-input');
    el.value = ['a'];
    await settle(el);
    el.removeAttribute('value');
    await settle(el);
    expect(Array.isArray(el.value)).toBe(true);
    el.setAttribute('value', 'not json');
    await settle(el);
    expect(Array.isArray(el.value)).toBe(true);
  });
});

describe('void-select', () => {
  const html = '<void-select><select name="s"><option value="a">A</option><option value="b">B</option></select></void-select>';

  it('reflects the user choice and a property set', async () => {
    const el = await mount<VoidSelect>(html, 'void-select');
    expect(el.getAttribute('value')).toBe('a');
    const select = el.querySelector('select')!;
    select.value = 'b';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await settle(el);
    expect(el.getAttribute('value')).toBe('b');
    el.value = 'a';
    await settle(el);
    expect(el.getAttribute('value')).toBe('a');
    expect(select.value).toBe('a');
  });

  it('sets the choice from the attribute', async () => {
    const el = await mount<VoidSelect>(html, 'void-select');
    el.setAttribute('value', 'b');
    await settle(el);
    expect(el.querySelector('select')!.value).toBe('b');
  });

  it('a form reset returns to the attribute the markup wrote, not the reflected choice', async () => {
    document.body.innerHTML = `<form>${html.replace('<void-select>', '<void-select value="b">')}</form>`;
    const el = document.querySelector('void-select') as VoidSelect;
    await settle(el);
    expect(el.value).toBe('b');
    el.value = 'a';
    await settle(el);
    expect(el.getAttribute('value')).toBe('a');
    el.closest('form')!.reset();
    await new Promise((r) => setTimeout(r, 10));
    await settle(el);
    expect(el.value).toBe('b');
    expect(el.getAttribute('value')).toBe('b');
  });
});

describe('void-combobox', () => {
  const html = '<void-combobox name="f"><void-combobox-content><void-option value="a">Apple</void-option><void-option value="b">Banana</void-option></void-combobox-content></void-combobox>';

  it('reflects the choice and follows the attribute', async () => {
    const el = await mount<VoidCombobox>(html, 'void-combobox');
    el.value = 'b';
    await settle(el);
    expect(el.getAttribute('value')).toBe('b');
    el.setAttribute('value', 'a');
    await settle(el);
    expect(el.value).toBe('a');
  });

  it('still adopts an option marked selected when the markup has no value attribute', async () => {
    const el = await mount<VoidCombobox>(html.replace('value="b"', 'value="b" selected'), 'void-combobox');
    await settle(el);
    expect(el.value).toBe('b');
    expect(el.getAttribute('value')).toBe('b');
  });
});

describe('list values are a JSON array', () => {
  it('multiselect reflects its chosen options and chooses the ones the attribute lists', async () => {
    const el = await mount<VoidMultiselect>(
      '<void-multiselect><void-multiselect-content><void-option value="a">A</void-option><void-option value="b">B</void-option><void-option value="c">C</void-option></void-multiselect-content></void-multiselect>',
      'void-multiselect',
    );
    expect(el.getAttribute('value')).toBe('[]');
    el.querySelector<VoidOption>('void-option[value="b"]')!.selected = true;
    await settle(el);
    expect(el.getAttribute('value')).toBe('["b"]');
    el.value = ['a', 'c'];
    await settle(el);
    expect(el.getAttribute('value')).toBe('["a","c"]');
    el.setAttribute('value', '["b"]');
    await settle(el);
    expect(el.value).toEqual(['b']);
    expect(el.querySelector<VoidOption>('void-option[value="a"]')!.selected).toBe(false);
  });

  it('multiselect keeps a value written in markup, whichever is parsed first', async () => {
    const el = await mount<VoidMultiselect>(
      '<void-multiselect value=\'["c"]\'><void-multiselect-content><void-option value="a">A</void-option><void-option value="c">C</void-option></void-multiselect-content></void-multiselect>',
      'void-multiselect',
    );
    await settle(el);
    expect(el.value).toEqual(['c']);
    expect(el.getAttribute('value')).toBe('["c"]');
  });

  it('checkbox group reflects the checked boxes and checks the ones the attribute lists', async () => {
    const el = await mount<VoidCheckboxGroup>(
      '<void-checkbox-group name="p"><void-checkbox value="r">R</void-checkbox><void-checkbox value="w">W</void-checkbox></void-checkbox-group>',
      'void-checkbox-group',
    );
    expect(el.getAttribute('value')).toBe('[]');
    el.querySelector<VoidCheckbox>('void-checkbox[value="w"]')!.click();
    await settle(el);
    expect(el.getAttribute('value')).toBe('["w"]');
    el.setAttribute('value', '["r","w"]');
    await settle(el);
    expect(el.querySelector<VoidCheckbox>('void-checkbox[value="r"]')!.checked).toBe(true);
    expect(el.value).toEqual(['r', 'w']);
  });
});
