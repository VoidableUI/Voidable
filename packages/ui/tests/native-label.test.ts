// @vitest-environment happy-dom
// A native <label> for a host, or around it, names the control inside (native-label.ts).
import { afterEach, describe, expect, it } from 'vitest';
import '../src/components/number-input.js';
import '../src/components/combobox.js';
import '../src/components/field.js';
import '../src/components/pin-input.js';
import '../src/components/radio-group.js';

const settle = () => new Promise((r) => setTimeout(r, 20));

async function mount(html: string): Promise<void> {
  document.body.innerHTML = html;
  await settle();
}
const name = (selector: string) => document.querySelector(selector)!.getAttribute('aria-label');

afterEach(() => { document.body.innerHTML = ''; });

describe('native labels', () => {
  it('name the control and the stepper buttons, wherever the label is', async () => {
    await mount('<void-number-input id="a"></void-number-input><p><label for="a">Seats</label></p>');
    expect(name('[role=spinbutton]')).toBe('Seats');
    expect(name('.void-number-input-btn-inc')).toBe('Increase Seats');
  });

  it('around the control leave out what the control itself shows', async () => {
    await mount('<label>Seats <void-number-input unit="pcs"></void-number-input> in all</label>');
    expect(name('[role=spinbutton]')).toBe('Seats in all');
  });

  it('give the control its own default name back when they go', async () => {
    await mount('<label for="a">City</label><void-combobox id="a"></void-combobox>');
    expect(name('input')).toBe('City');
    document.querySelector('label')!.remove();
    await settle();
    expect(name('input')).toBe('Search...');
  });

  it('name a host that has the role itself, and give its default name back', async () => {
    await mount('<label for="a">Code</label><void-pin-input id="a"></void-pin-input>');
    expect(name('void-pin-input')).toBe('Code');
    document.querySelector('label')!.remove();
    await settle();
    expect(name('void-pin-input')).toBe('PIN input');
  });

  it('keep naming a group whose label attribute changes', async () => {
    await mount('<label for="a">Plan</label><void-radio-group id="a" label="One"></void-radio-group>');
    document.querySelector('void-radio-group')!.setAttribute('label', 'Two');
    await settle();
    expect(name('void-radio-group')).toBe('Plan');
    document.querySelector('label')!.remove();
    await settle();
    expect(name('void-radio-group')).toBe('Two');
  });

  it('do not replace a name the author wrote', async () => {
    await mount('<label for="a">Label</label><void-number-input id="a" aria-label="Own"></void-number-input><label for="b">Label</label><void-pin-input id="b" aria-label="Own"></void-pin-input>');
    expect(name('[role=spinbutton]')).toBe('Own');
    expect(name('void-pin-input')).toBe('Own');
  });

  it('work in a shadow root', async () => {
    await mount('<div></div>');
    const root = document.querySelector('div')!.attachShadow({ mode: 'open' });
    root.innerHTML = '<label for="a">Seats</label><void-number-input id="a"></void-number-input>';
    await settle();
    expect(root.querySelector('[role=spinbutton]')!.getAttribute('aria-label')).toBe('Seats');
  });
});
