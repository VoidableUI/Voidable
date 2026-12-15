// @vitest-environment happy-dom
// The names of the stepper buttons: what they do, plus the field's accessible name when it has one.
import { afterEach, describe, expect, it } from 'vitest';
import '../../src/components/number-input.js';
import '../../src/components/field.js';
import type { VoidNumberInput } from '../../src/components/number-input.js';
import { englishMessages, registerMessages } from '../../src/messages.js';

const settle = () => new Promise((r) => setTimeout(r, 20));

async function mount(html: string): Promise<VoidNumberInput> {
  document.body.innerHTML = html;
  await settle();
  return document.querySelector('void-number-input') as VoidNumberInput;
}

/** [increase, decrease] */
const names = (el: Element) =>
  ['inc', 'dec'].map((d) => el.querySelector(`.void-number-input-btn-${d}`)?.getAttribute('aria-label'));

afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('lang');
  registerMessages('en', {
    'numberInput.increment': englishMessages['numberInput.increment'],
    'numberInput.decrement': englishMessages['numberInput.decrement'],
  });
});

describe('VoidNumberInput stepper names', () => {
  it('say only what they do when the field has no name', async () => {
    expect(names(await mount('<void-number-input></void-number-input>'))).toEqual(['Increase', 'Decrease']);
  });

  it.each([
    ['a void-field label', '<void-field label="Text size"><void-number-input></void-number-input></void-field>'],
    ['a required void-field label, without its asterisk', '<void-field label="Text size" required><void-number-input></void-number-input></void-field>'],
    ['the label attribute', '<void-number-input label="Text size"></void-number-input>'],
    ['aria-label', '<void-number-input aria-label="Text size"></void-number-input>'],
    ['aria-labelledby', '<b id="l">Text\n  size</b><void-number-input aria-labelledby="l"></void-number-input>'],
    ['aria-labelledby with two ids', '<b id="l">Text</b><b id="m" aria-label="size">x</b><void-number-input aria-labelledby="l m"></void-number-input>'],
    ['aria-labelledby over aria-label', '<b id="l">Text size</b><void-number-input aria-label="No" aria-labelledby="l"></void-number-input>'],
    ['aria-label when aria-labelledby points at nothing', '<void-number-input aria-label="Text size" aria-labelledby="gone"></void-number-input>'],
    ['stacked controls', '<void-number-input controls="right" aria-label="Text size"></void-number-input>'],
  ])('carry the name given by %s', async (_what, html) => {
    expect(names(await mount(html))).toEqual(['Increase Text size', 'Decrease Text size']);
  });

  it('follow a changed aria-label and label attribute', async () => {
    const el = await mount('<void-number-input label="One"></void-number-input>');
    el.label = 'Two';
    await settle();
    expect(names(el)).toEqual(['Increase Two', 'Decrease Two']);
    el.setAttribute('aria-label', 'Three');
    await settle();
    expect(names(el)).toEqual(['Increase Three', 'Decrease Three']);
  });

  it('follow a void-field label that changes, goes and comes back', async () => {
    const el = await mount('<void-field label="One"><void-number-input></void-number-input></void-field>');
    const field = document.querySelector('void-field')!;
    for (const [label, want] of [['Two', 'Increase Two'], ['', 'Increase'], ['Three', 'Increase Three']] as const) {
      field.setAttribute('label', label);
      await settle();
      expect(names(el)[0]).toBe(want);
    }
  });

  it('follow the text of an aria-labelledby element, also one that is replaced or arrives late', async () => {
    const el = await mount('<div id="box"></div><void-number-input aria-labelledby="l"></void-number-input>');
    expect(names(el)[0]).toBe('Increase');
    const box = document.getElementById('box')!;
    box.innerHTML = '<b id="l">One</b>';
    await settle();
    expect(names(el)[0]).toBe('Increase One');
    document.getElementById('l')!.textContent = 'Two';
    await settle();
    expect(names(el)[0]).toBe('Increase Two');
    box.innerHTML = '<b id="l">Three</b>';
    await settle();
    expect(names(el)[0]).toBe('Increase Three');
  });

  it('keep following after the element is moved', async () => {
    const el = await mount('<b id="l">One</b><void-number-input aria-labelledby="l"></void-number-input><section></section>');
    document.querySelector('section')!.append(el);
    document.getElementById('l')!.textContent = 'Two';
    await settle();
    expect(names(el)[0]).toBe('Increase Two');
  });

  it('leave the field itself out of a label that wraps it', async () => {
    const el = await mount('<div id="l">Weight <void-number-input aria-labelledby="l" unit="kg"></void-number-input></div>');
    expect(names(el)).toEqual(['Increase Weight', 'Decrease Weight']);
  });

  it('come from the catalogue: a locale or a plain string can replace them', async () => {
    registerMessages('en', { 'numberInput.increment': 'More' });
    registerMessages('de', { 'numberInput.increment': ({ name }) => (name ? `${name} erhöhen` : 'Erhöhen') });
    const el = await mount('<void-number-input aria-label="Breite"></void-number-input>');
    expect(names(el)).toEqual(['More', 'Decrease Breite']);
    document.documentElement.lang = 'de';
    await settle();
    expect(names(el)[0]).toBe('Breite erhöhen');
  });
});
