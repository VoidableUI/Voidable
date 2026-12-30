// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidField } from '../../src/components/field.js';
import '../../src/components/input.js';

if (!customElements.get('void-field')) {
  customElements.define('void-field', VoidField);
}

describe('VoidField', () => {
  let el: VoidField;

  beforeEach(() => {
    el = document.createElement('void-field') as VoidField;
    document.body.appendChild(el);
  });

  it('extends VoidElement', () => {
    expect(el).toBeInstanceOf(VoidElement);
  });

  it('default property values', () => {
    expect(el.label).toBe('');
    expect(el.error).toBe('');
    expect(el.helper).toBe('');
    expect(el.required).toBe(false);
  });

  it('renders label when set', async () => {
    el.label = 'Email';
    await el.updateComplete;
    const label = el.querySelector('.void-field-label');
    expect(label?.textContent?.trim()).toContain('Email');
  });

  it('renders required asterisk when required is true', async () => {
    el.label = 'Email';
    el.required = true;
    await el.updateComplete;
    const required = el.querySelector('.void-field-required');
    expect(required).not.toBeNull();
    expect(required?.textContent).toContain('*');
  });

  it('renders helper text when set', async () => {
    el.helper = 'We will never share your email.';
    await el.updateComplete;
    const helper = el.querySelector('.void-field-helper');
    expect(helper?.textContent).toBe('We will never share your email.');
  });

  it('renders error and error takes precedence over helper', async () => {
    el.helper = 'Some helper';
    el.error = 'This field is required';
    await el.updateComplete;
    const error = el.querySelector('.void-field-error');
    const helper = el.querySelector('.void-field-helper');
    expect(error?.textContent).toBe('This field is required');
    expect(helper).toBeNull();
  });

  it('renders control container', async () => {
    await el.updateComplete;
    const control = el.querySelector('.void-field-control');
    expect(control).not.toBeNull();
  });
});

describe('VoidField accessibility wiring', () => {
  async function make(inner: string, props: Partial<Pick<VoidField, 'label' | 'error' | 'helper'>> = {}) {
    const f = document.createElement('void-field') as VoidField;
    f.innerHTML = inner;
    Object.assign(f, { label: 'Email', ...props });
    document.body.appendChild(f);
    await f.updateComplete;
    await Promise.resolve();
    return f;
  }

  it('associates the label with a native input, generating an id', async () => {
    const f = await make('<input type="text">');
    const input = f.querySelector('input')!;
    const label = f.querySelector('label')!;
    expect(input.id).not.toBe('');
    expect(label.getAttribute('for')).toBe(input.id);
    expect(input.getAttribute('aria-labelledby')).toBe(label.id);
    f.remove();
  });

  it('keeps an existing control id', async () => {
    const f = await make('<input id="mine">');
    expect(f.querySelector('input')!.id).toBe('mine');
    expect(f.querySelector('label')!.getAttribute('for')).toBe('mine');
    f.remove();
  });

  it('labels the inner native control of a wrapper component, overriding its aria-label', async () => {
    const f = await make('<div class="wrapper"><input aria-label="Number input"></div>');
    const input = f.querySelector('input')!;
    expect(input.getAttribute('aria-labelledby')).toBe(f.querySelector('label')!.id);
    f.remove();
  });

  it('generates distinct ids per field', async () => {
    const a = await make('<input>');
    const b = await make('<input>');
    expect(a.querySelector('input')!.id).not.toBe(b.querySelector('input')!.id);
    a.remove();
    b.remove();
  });

  it('links error text with aria-describedby and sets aria-invalid', async () => {
    const f = await make('<input>', { error: 'Required' });
    const input = f.querySelector('input')!;
    const err = f.querySelector('.void-field-error')!;
    expect(input.getAttribute('aria-describedby')).toBe(err.id);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    f.remove();
  });

  it('links helper text and clears aria-invalid when the error goes away', async () => {
    const f = await make('<input>', { error: 'Required', helper: 'Hint' });
    f.error = '';
    await f.updateComplete;
    const input = f.querySelector('input')!;
    expect(input.getAttribute('aria-describedby')).toBe(f.querySelector('.void-field-helper')!.id);
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    f.remove();
  });

  it('has one polite live region before there is a message, and puts only the error in it', async () => {
    const f = await make('<input>', { helper: 'Hint' });
    const region = f.querySelector('[aria-live="polite"]')!;
    expect(f.querySelectorAll('[aria-live]')).toHaveLength(1);
    expect(region.textContent).toBe('');
    // The theme takes it out of the flow with :empty, which white space would defeat.
    expect(region.matches(':empty')).toBe(true);
    f.error = 'Required';
    await f.updateComplete;
    expect(f.querySelector('[aria-live]')).toBe(region);
    expect(region.textContent).toBe('Required');
    expect(f.querySelector('.void-field-helper')).toBeNull();
    f.error = '';
    await f.updateComplete;
    expect(region.matches(':empty')).toBe(true);
    expect(f.querySelector('.void-field-helper')!.closest('[aria-live]')).toBeNull();
    f.remove();
  });

  it('keeps its live region across a morph', async () => {
    const f = await make('<input>');
    const region = f.querySelector('[aria-live]')!;
    f.voidBeforeMorph();
    f.setAttribute('error', 'Required');
    await f.updateComplete;
    await new Promise((r) => setTimeout(r));
    expect(f.querySelectorAll('[aria-live]')).toHaveLength(1);
    expect(f.querySelector('[aria-live]')).toBe(region);
    expect(region.textContent).toBe('Required');
    f.remove();
  });

  it('preserves consumer aria-describedby tokens', async () => {
    const f = await make('<input aria-describedby="extra">', { helper: 'Hint' });
    const tokens = f.querySelector('input')!.getAttribute('aria-describedby')!.split(' ');
    expect(tokens).toContain('extra');
    expect(tokens).toContain(f.querySelector('.void-field-helper')!.id);
    f.remove();
  });

  it('removes aria-describedby when there is no message', async () => {
    const f = await make('<input>');
    expect(f.querySelector('input')!.hasAttribute('aria-describedby')).toBe(false);
    f.remove();
  });
});

describe('VoidField helper part', () => {
  const settled = async (f: VoidField) => {
    await f.updateComplete;
    await new Promise((r) => setTimeout(r));
    await f.updateComplete;
  };
  async function make(inner: string, attrs = '') {
    document.body.innerHTML = `<void-field label="Host" ${attrs}>${inner}</void-field>`;
    const f = document.querySelector('void-field') as VoidField;
    await settled(f);
    return f;
  }
  const part = (f: VoidField) => f.querySelector('void-field-helper') as HTMLElement;
  const describedBy = (f: VoidField) => f.querySelector('input')!.getAttribute('aria-describedby');
  const RICH = '<void-field-helper>Such as <code>web-1</code>. <a href="#names">Rules</a></void-field-helper>';

  it('describes the control, and stays out of the control container with its content untouched', async () => {
    const f = await make(`<input>${RICH}`);
    expect(part(f).id).not.toBe('');
    expect(describedBy(f)).toBe(part(f).id);
    expect(part(f).parentElement).toBe(f);
    expect(f.querySelector('.void-field-control')!.contains(part(f))).toBe(false);
    expect(part(f).outerHTML).toContain('Such as <code>web-1</code>. <a href="#names">Rules</a>');
    expect(customElements.get('void-field-helper')).toBeUndefined();
  });

  it('keeps an id of the author', async () => {
    const f = await make('<input><void-field-helper id="mine">A</void-field-helper>');
    expect(part(f).id).toBe('mine');
    expect(describedBy(f)).toBe('mine');
  });

  it('is after the control and is not taken for it when it is written first, also with a control in it', async () => {
    const f = await make('<void-field-helper>Preview: <input id="preview"></void-field-helper><input id="real">');
    const real = f.querySelector('#real')!;
    expect(real.getAttribute('aria-labelledby')).toBe(f.querySelector('label')!.id);
    expect(f.querySelector('#preview')!.hasAttribute('aria-labelledby')).toBe(false);
    expect(real.compareDocumentPosition(part(f)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('is found inside an element of the author, and what it holds is not the control', async () => {
    const f = await make('<div><void-field-helper><input id="preview"></void-field-helper><input id="real"></div>');
    expect(f.querySelector('#real')!.getAttribute('aria-describedby')).toBe(part(f).id);
    expect(f.querySelector('#preview')!.hasAttribute('aria-describedby')).toBe(false);
  });

  it('gives way to an error and comes back', async () => {
    const f = await make(`<input>${RICH}`, 'error="Taken"');
    const error = () => f.querySelector('.void-field-error')!;
    expect(part(f).hidden).toBe(true);
    expect(describedBy(f)).toBe(error().id);
    f.error = '';
    await settled(f);
    expect(part(f).hidden).toBe(false);
    expect(describedBy(f)).toBe(part(f).id);
    f.error = 'Taken';
    await settled(f);
    expect(part(f).hidden).toBe(true);
    expect(describedBy(f)).toBe(error().id);
  });

  it('leaves a hidden of the author alone', async () => {
    const f = await make('<input><void-field-helper hidden>A</void-field-helper>', 'error="Taken"');
    f.error = '';
    await settled(f);
    expect(part(f).hidden).toBe(true);
  });

  it('keeps an aria-describedby of the author, also one that names the part', async () => {
    const f = await make(`<input aria-describedby="extra">${RICH}`);
    expect(describedBy(f)).toBe(`extra ${part(f).id}`);
    f.error = 'Taken';
    await settled(f);
    expect(describedBy(f)).toBe(`extra ${f.querySelector('.void-field-error')!.id}`);

    const g = await make('<input aria-describedby="mine"><void-field-helper id="mine">A</void-field-helper>');
    expect(describedBy(g)).toBe('mine');
    g.error = 'Taken';
    await settled(g);
    expect(describedBy(g)!.split(' ')).toContain('mine');
  });

  it('wins over the helper attribute, which comes back when the part goes', async () => {
    const f = await make(`<input>${RICH}`, 'helper="Plain"');
    expect(f.querySelector('.void-field-helper')).toBeNull();
    expect(describedBy(f)).toBe(part(f).id);
    part(f).remove();
    await settled(f);
    expect(f.querySelector('.void-field-helper')!.textContent).toBe('Plain');
    expect(describedBy(f)).toBe(f.querySelector('.void-field-helper')!.id);
    f.insertAdjacentHTML('beforeend', RICH);
    await settled(f);
    expect(f.querySelector('.void-field-helper')).toBeNull();
    expect(describedBy(f)).toBe(part(f).id);
  });

  it('is wired when it arrives late and unwired when it is removed', async () => {
    const f = await make('<input>');
    expect(describedBy(f)).toBeNull();
    f.append(Object.assign(document.createElement('void-field-helper'), { textContent: 'Late' }));
    await settled(f);
    expect(part(f).parentElement).toBe(f);
    expect(describedBy(f)).toBe(part(f).id);
    const gone = part(f);
    gone.remove();
    await settled(f);
    expect(describedBy(f)).toBeNull();
    expect(gone.id).toBe('');
  });

  it('describes a control that replaces the first one', async () => {
    const f = await make(`<input id="a">${RICH}`);
    const old = f.querySelector('#a')!;
    old.replaceWith(Object.assign(document.createElement('input'), { id: 'b' }));
    await settled(f);
    expect(f.querySelector('#b')!.getAttribute('aria-describedby')).toBe(part(f).id);
    expect(old.hasAttribute('aria-describedby')).toBe(false);
  });

  it('describes the input a Void control renders', async () => {
    const f = await make(`<void-input name="host"></void-input>${RICH}`);
    expect(describedBy(f)).toBe(part(f).id);
  });

  it('carries its id and its hidden state through a morph', async () => {
    const f = await make(`<input>${RICH}`, 'error="Taken"');
    const { id } = part(f);
    const incoming = document.createElement('template');
    incoming.innerHTML = `<void-field label="Host" error="Taken"><input>${RICH}</void-field>`;
    const next = incoming.content.firstElementChild!;
    f.voidBeforeMorph(next);
    expect(next.querySelector('void-field-helper')!.id).toBe(id);
    expect(next.querySelector('void-field-helper')!.hasAttribute('hidden')).toBe(true);
    expect(Array.from(f.children).map((c) => c.localName)).toEqual(['input', 'void-field-helper']);
    // What a morph to that markup does to the control.
    f.querySelector('input')!.removeAttribute('aria-describedby');
    await settled(f);
    expect(describedBy(f)).toBe(f.querySelector('.void-field-error')!.id);
    f.error = '';
    await settled(f);
    expect(part(f).id).toBe(id);
    expect(part(f).parentElement).toBe(f);
    expect(part(f).hidden).toBe(false);
    expect(describedBy(f)).toBe(id);
  });
});
