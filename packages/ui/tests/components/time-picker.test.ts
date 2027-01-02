import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { VoidTimePicker } from '../../src/components/time-picker.js';
import '../../src/components/time-picker.js';

describe('VoidTimePicker', () => {
  let el: VoidTimePicker;
  let seen: string[];

  const field = () => el.querySelector<HTMLInputElement>('.void-time-picker-input')!;
  const times = () => [...el.querySelectorAll<HTMLElement>('.void-time-picker-option')].map((o) => o.dataset.time);
  const type = async (text: string) => {
    field().value = text;
    field().dispatchEvent(new InputEvent('input', { bubbles: true }));
    await el.updateComplete;
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await el.updateComplete;
  };

  beforeEach(async () => {
    seen = [];
    el = document.createElement('void-time-picker') as VoidTimePicker;
    el.hourCycle = 'h12';
    el.addEventListener('void-change', (e) => seen.push((e as CustomEvent<{ value: string }>).detail.value));
    document.body.appendChild(el);
    await el.updateComplete;
  });

  afterEach(() => el.remove());

  it('is empty, closed and a named combobox to begin with', () => {
    expect([el.value, el.open, el.step, el.size, el.color]).toEqual(['', false, 30, 'md', 'default']);
    expect(field().getAttribute('role')).toBe('combobox');
    expect(field().getAttribute('aria-haspopup')).toBe('listbox');
    expect(field().getAttribute('aria-expanded')).toBe('false');
    expect(field().getAttribute('aria-label')).toBe('Select time');
  });

  it('shows the value with the clock asked for, and a change of the clock leaves the value alone', async () => {
    el.value = '20:45';
    await el.updateComplete;
    expect(field().value).toBe('8:45 PM');
    el.hourCycle = 'h23';
    await el.updateComplete;
    expect(field().value).toBe('20:45');
    expect(el.value).toBe('20:45');
    expect(seen).toEqual([]);
  });

  it('reads typed text on Enter, whatever step says, and reports each change once', async () => {
    await type('8:47 pm');
    expect(el.value).toBe('20:47');
    expect(field().value).toBe('8:47 PM');
    await type('2047');
    expect(seen).toEqual(['20:47']);
    await type('');
    expect(seen).toEqual(['20:47', '']);
  });

  it('leaves the keys of a text field to the field', async () => {
    for (const key of [' ', 'Home', 'End', 'PageUp', 'PageDown', 'p']) {
      const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      field().dispatchEvent(e);
      await el.updateComplete;
      expect([key, e.defaultPrevented, el.open]).toEqual([key, false, false]);
    }
  });

  it('refuses what is not a time, and says so in the clock of the field', async () => {
    await type('soon');
    expect(el.value).toBe('');
    expect(field().value).toBe('soon');
    expect(el.error).toBe('Enter a time such as 8:45 PM.');
    el.hourCycle = 'h23';
    await el.updateComplete;
    expect(el.error).toBe('Enter a time such as 20:45.');
    await type('9:00');
    expect([el.value, el.error]).toEqual(['09:00', '']);
  });

  it('lists the times between min and max, and refuses the others', async () => {
    Object.assign(el, { min: '09:00', max: '10:00', open: true });
    await el.updateComplete;
    expect(times()).toEqual(['09:00', '09:30', '10:00']);
    await type('8:59');
    expect(el.error).toBe('Choose 9:00 AM or a later time.');
    await type('10:01');
    expect(el.error).toBe('Choose 10:00 AM or an earlier time.');
    expect(seen).toEqual([]);
  });

  it('does not open when min and max leave no time', async () => {
    Object.assign(el, { min: '22:00', max: '06:00', open: true });
    await el.updateComplete;
    expect(el.open).toBe(false);
  });

  it('chooses a time from the list and closes it', async () => {
    el.open = true;
    await el.updateComplete;
    el.querySelector<HTMLElement>('[data-time="13:30"]')!.click();
    await el.updateComplete;
    expect([el.value, el.open]).toEqual(['13:30', false]);
    expect(seen).toEqual(['13:30']);
  });
});
