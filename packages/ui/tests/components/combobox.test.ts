// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidCombobox } from '../../src/components/combobox.js';
import { VoidOption } from '../../src/components/option.js';

if (!customElements.get('void-option')) {
  customElements.define('void-option', VoidOption);
}
if (!customElements.get('void-combobox')) {
  customElements.define('void-combobox', VoidCombobox);
}

function createWithOptions(opts: Array<{ value: string; label: string }>): VoidCombobox {
  const el = document.createElement('void-combobox') as VoidCombobox;
  const content = document.createElement('void-combobox-content');
  for (const opt of opts) {
    const o = document.createElement('void-option') as VoidOption;
    o.value = opt.value;
    o.textContent = opt.label;
    content.appendChild(o);
  }
  el.appendChild(content);
  return el;
}

describe('VoidCombobox', () => {
  describe('class', () => {
    it('extends VoidElement', () => {
      expect(VoidCombobox.prototype).toBeInstanceOf(VoidElement);
    });

    it('is registered as void-combobox', () => {
      expect(customElements.get('void-combobox')).toBe(VoidCombobox);
    });
  });

  describe('default property values', () => {
    let el: VoidCombobox;

    beforeEach(async () => {
      el = document.createElement('void-combobox') as VoidCombobox;
      document.body.appendChild(el);
      await el.updateComplete;
    });

    afterEach(() => {
      el.remove();
    });

    it('placeholder defaults to "Search..."', () => {
      expect(el.placeholder).toBe('');
    });

    it('value defaults to empty string', () => {
      expect(el.value).toBe('');
    });

    it('disabled defaults to false', () => {
      expect(el.disabled).toBe(false);
    });

    it('size defaults to "md"', () => {
      expect(el.size).toBe('md');
    });

    it('error defaults to empty string', () => {
      expect(el.error).toBe('');
    });

    it('name defaults to empty string', () => {
      expect(el.name).toBe('');
    });
  });

  describe('ARIA attributes', () => {
    let el: VoidCombobox;

    beforeEach(async () => {
      el = document.createElement('void-combobox') as VoidCombobox;
      document.body.appendChild(el);
      await el.updateComplete;
    });

    afterEach(() => {
      el.remove();
    });

    const input = () => el.querySelector('input')!;

    it('puts role="combobox" on the native input, not on the host', () => {
      expect(el.hasAttribute('role')).toBe(false);
      expect(input().getAttribute('role')).toBe('combobox');
    });

    it('sets aria-autocomplete="list" and aria-haspopup="listbox" on the input', () => {
      expect(input().getAttribute('aria-autocomplete')).toBe('list');
      expect(input().getAttribute('aria-haspopup')).toBe('listbox');
    });

    it('sets aria-expanded="false" on the input initially, and none on the host', () => {
      expect(input().getAttribute('aria-expanded')).toBe('false');
      expect(el.hasAttribute('aria-expanded')).toBe(false);
    });
  });

  describe('opening and closing', () => {
    let el: VoidCombobox;

    beforeEach(async () => {
      el = createWithOptions([
        { value: 'react', label: 'React' },
        { value: 'vue', label: 'Vue' },
      ]);
      document.body.appendChild(el);
      await el.updateComplete;
    });

    afterEach(() => {
      el.remove();
    });

    it('opens dropdown on input focus', async () => {
      const input = el.querySelector('.void-combobox-input') as HTMLInputElement;
      input.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      await el.updateComplete;
      expect(el.open).toBe(true);
    });

    it('closes dropdown on Escape key', async () => {
      const input = el.querySelector('.void-combobox-input') as HTMLInputElement;
      input.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      await el.updateComplete;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await el.updateComplete;
      expect(el.open).toBe(false);
    });

    it('closes dropdown when clicking outside', async () => {
      const input = el.querySelector('.void-combobox-input') as HTMLInputElement;
      input.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      await el.updateComplete;
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
      await el.updateComplete;
      await el.updateComplete;
      expect(el.open).toBe(false);
    });

    it('aria-expanded becomes true when open', async () => {
      const input = el.querySelector('.void-combobox-input') as HTMLInputElement;
      input.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      await el.updateComplete;
      expect(el.querySelector('input')!.getAttribute('aria-expanded')).toBe('true');
      expect(el.hasAttribute('open')).toBe(true);
    });
  });

  describe('filtering', () => {
    let el: VoidCombobox;

    beforeEach(async () => {
      el = createWithOptions([
        { value: 'react', label: 'React' },
        { value: 'vue', label: 'Vue' },
        { value: 'svelte', label: 'Svelte' },
      ]);
      document.body.appendChild(el);
      await el.updateComplete;
    });

    afterEach(() => {
      el.remove();
    });

    it('shows all options when query is empty', async () => {
      const input = el.querySelector('.void-combobox-input') as HTMLInputElement;
      input.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      await el.updateComplete;
      const options = el.querySelectorAll('void-option:not([hidden])');
      expect(options.length).toBe(3);
    });

    it('filters options based on query', async () => {
      const input = el.querySelector('.void-combobox-input') as HTMLInputElement;
      input.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      await el.updateComplete;
      input.value = 'vue';
      input.dispatchEvent(new InputEvent('input', { bubbles: true }));
      await el.updateComplete;
      const options = el.querySelectorAll('void-option:not([hidden])');
      expect(options.length).toBe(1);
      expect(options[0].textContent?.trim()).toBe('Vue');
    });

    it('shows empty state when no match', async () => {
      const input = el.querySelector('.void-combobox-input') as HTMLInputElement;
      input.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      await el.updateComplete;
      input.value = 'zzz';
      input.dispatchEvent(new InputEvent('input', { bubbles: true }));
      await el.updateComplete;
      expect(el.querySelector('void-combobox-content')!.hasAttribute('empty')).toBe(true);
      expect(el.querySelectorAll('void-option:not([hidden])').length).toBe(0);
    });

    it('filtering is case-insensitive', async () => {
      const input = el.querySelector('.void-combobox-input') as HTMLInputElement;
      input.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      await el.updateComplete;
      input.value = 'REACT';
      input.dispatchEvent(new InputEvent('input', { bubbles: true }));
      await el.updateComplete;
      const options = el.querySelectorAll('void-option:not([hidden])');
      expect(options.length).toBe(1);
      expect(options[0].textContent?.trim()).toBe('React');
    });
  });

  describe('selecting options', () => {
    let el: VoidCombobox;

    beforeEach(async () => {
      el = createWithOptions([
        { value: 'react', label: 'React' },
        { value: 'vue', label: 'Vue' },
        { value: 'svelte', label: 'Svelte' },
      ]);
      document.body.appendChild(el);
      await el.updateComplete;
      const input = el.querySelector('.void-combobox-input') as HTMLInputElement;
      input.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      await el.updateComplete;
    });

    afterEach(() => {
      el.remove();
    });

    it('clicking option sets value', async () => {
      const option = el.querySelector('void-option:not([hidden])') as HTMLElement;
      option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await el.updateComplete;
      expect(el.value).toBe('react');
    });

    it('clicking option closes dropdown', async () => {
      const option = el.querySelector('void-option:not([hidden])') as HTMLElement;
      option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await el.updateComplete;
      expect(el.open).toBe(false);
    });

    it('clicking option sets input display value', async () => {
      const option = el.querySelector('void-option:not([hidden])') as HTMLElement;
      option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await el.updateComplete;
      const input = el.querySelector('.void-combobox-input') as HTMLInputElement;
      expect(input.value).toBe('React');
    });

    it('dispatches void-change with correct value detail', async () => {
      let detail: { value: string } | null = null;
      el.addEventListener('void-change', (e) => { detail = (e as CustomEvent).detail; });
      const option = el.querySelector('void-option:not([hidden])') as HTMLElement;
      option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await el.updateComplete;
      expect(detail?.value).toBe('react');
    });
  });

  describe('void-change event', () => {
    let el: VoidCombobox;

    beforeEach(async () => {
      el = createWithOptions([
        { value: 'react', label: 'React' },
        { value: 'vue', label: 'Vue' },
      ]);
      document.body.appendChild(el);
      await el.updateComplete;
      const input = el.querySelector('.void-combobox-input') as HTMLInputElement;
      input.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      await el.updateComplete;
    });

    afterEach(() => {
      el.remove();
    });

    it('void-change bubbles', async () => {
      let firedOnParent = false;
      document.body.addEventListener('void-change', () => { firedOnParent = true; }, { once: true });
      const option = el.querySelector('void-option:not([hidden])') as HTMLElement;
      option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await el.updateComplete;
      expect(firedOnParent).toBe(true);
    });

    it('void-change detail has value property', async () => {
      let detail: unknown = null;
      el.addEventListener('void-change', (e) => { detail = (e as CustomEvent).detail; });
      const option = el.querySelector('void-option:not([hidden])') as HTMLElement;
      option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await el.updateComplete;
      expect(detail).toHaveProperty('value');
    });
  });

  describe('disabled', () => {
    let el: VoidCombobox;

    beforeEach(async () => {
      el = createWithOptions([
        { value: 'react', label: 'React' },
        { value: 'vue', label: 'Vue' },
      ]);
      el.disabled = true;
      document.body.appendChild(el);
      await el.updateComplete;
    });

    afterEach(() => {
      el.remove();
    });

    it('does not open dropdown on input focus when disabled', async () => {
      const input = el.querySelector('.void-combobox-input') as HTMLInputElement;
      input.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      await el.updateComplete;
      expect(el.open).toBe(false);
    });
  });

  describe('error state', () => {
    let el: VoidCombobox;

    beforeEach(async () => {
      el = document.createElement('void-combobox') as VoidCombobox;
      document.body.appendChild(el);
      el.error = 'Required';
      await el.updateComplete;
    });

    afterEach(() => {
      el.remove();
    });

    it('renders .void-combobox-error with error text', () => {
      const errorEl = el.querySelector('.void-combobox-error');
      expect(errorEl).not.toBeNull();
      expect(errorEl!.textContent).toBe('Required');
    });

    it('sets aria-invalid="true" on input', () => {
      const input = el.querySelector('.void-combobox-input') as HTMLInputElement;
      expect(input.getAttribute('aria-invalid')).toBe('true');
    });
  });

  describe('allow-custom (free-text values)', () => {
    let el: VoidCombobox;
    let input: HTMLInputElement;
    const changes: string[] = [];
    const inputs: string[] = [];

    async function make(attrs = 'allow-custom'): Promise<void> {
      document.body.innerHTML = `<form><void-combobox name="model" ${attrs}><void-combobox-content>
        <void-option value="m-large">Large model</void-option>
        <void-option value="m-small">Small model</void-option>
      </void-combobox-content></void-combobox></form>`;
      el = document.querySelector('void-combobox') as VoidCombobox;
      await el.updateComplete;
      await el.updateComplete;
      input = el.querySelector('input[role=combobox]') as HTMLInputElement;
      changes.length = 0;
      inputs.length = 0;
      el.addEventListener('void-change', (e) => changes.push((e as CustomEvent).detail.value));
      el.addEventListener('void-input', (e) => inputs.push((e as CustomEvent).detail.value));
    }

    async function type(text: string): Promise<void> {
      input.dispatchEvent(new FocusEvent('focus'));
      await el.updateComplete;
      input.value = text;
      input.dispatchEvent(new InputEvent('input', { bubbles: true }));
      await el.updateComplete;
    }

    function key(k: string): KeyboardEvent {
      const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
      input.dispatchEvent(e);
      return e;
    }

    afterEach(() => {
      document.body.innerHTML = '';
    });

    it('defaults to off and reflects as allow-custom', async () => {
      await make('');
      expect(el.allowCustom).toBe(false);
      el.allowCustom = true;
      await el.updateComplete;
      expect(el.hasAttribute('allow-custom')).toBe(true);
    });

    it('commits typed text on Enter, fires void-input per edit and void-change once, and lets the form see it', async () => {
      await make();
      await type('my-own-model');
      expect(inputs).toEqual(['my-own-model']);
      const e = key('Enter');
      // The key goes on to the form (implicit submission), which already sees the value.
      expect(e.defaultPrevented).toBe(false);
      expect(el.value).toBe('my-own-model');
      expect(changes).toEqual(['my-own-model']);
      await el.updateComplete;
      expect(el.getAttribute('value')).toBe('my-own-model');
      expect(el.open).toBe(false);
      expect(input.value).toBe('my-own-model');
      // No option is selected for a value none of them has.
      expect(el.querySelectorAll('void-option[aria-selected]')).toHaveLength(0);
    });

    it('commits typed text on blur, synchronously', async () => {
      await make();
      await type('other');
      input.dispatchEvent(new FocusEvent('blur'));
      expect(el.value).toBe('other');
      expect(changes).toEqual(['other']);
    });

    it('chooses the option whose label is the typed text', async () => {
      await make();
      await type('small MODEL');
      key('Enter');
      expect(el.value).toBe('m-small');
      await el.updateComplete;
      expect(input.value).toBe('Small model');
      expect(el.querySelector('void-option[value="m-small"]')!.getAttribute('aria-selected')).toBe('true');
    });

    it('a highlighted option still wins over the typed text', async () => {
      await make();
      await type('model');
      key('ArrowDown');
      await el.updateComplete;
      key('Enter');
      expect(el.value).toBe('m-large');
    });

    it('opens with the current text in the field and every option shown', async () => {
      await make('allow-custom value="custom-x"');
      expect(input.value).toBe('custom-x');
      input.dispatchEvent(new FocusEvent('focus'));
      await el.updateComplete;
      await el.updateComplete;
      expect(input.value).toBe('custom-x');
      expect(el.querySelectorAll('void-option[hidden]')).toHaveLength(0);
      // Blur without an edit changes nothing.
      input.dispatchEvent(new FocusEvent('blur'));
      expect(changes).toEqual([]);
      expect(el.value).toBe('custom-x');
    });

    it('Escape puts the committed value back', async () => {
      await make('allow-custom value="keep"');
      await type('discard');
      key('Escape');
      await el.updateComplete;
      expect(el.value).toBe('keep');
      expect(input.value).toBe('keep');
      expect(changes).toEqual([]);
    });

    it('shows no list while nothing matches', async () => {
      await make();
      await type('zzz');
      expect(input.getAttribute('aria-expanded')).toBe('false');
      expect(input.hasAttribute('aria-controls')).toBe(false);
      await type('large');
      expect(input.getAttribute('aria-expanded')).toBe('true');
    });

    it('form reset restores an initial free-text value', async () => {
      await make('allow-custom value="initial-id"');
      await type('changed');
      key('Enter');
      expect(el.value).toBe('changed');
      el.formResetCallback();
      await el.updateComplete;
      expect(el.value).toBe('initial-id');
      expect(input.value).toBe('initial-id');
    });

    it('keeps a committed free-text value across a morph from the server', async () => {
      await make('allow-custom value="server"');
      await type('typed-by-user');
      key('Enter');
      await el.updateComplete;
      const incoming = el.cloneNode(false) as Element;
      incoming.setAttribute('value', 'server');
      el.voidBeforeMorph(incoming);
      expect(incoming.getAttribute('value')).toBe('typed-by-user');
    });

    describe('resolving typed text', () => {
      const options = `
        <void-option value="GPT-5">GPT-5</void-option>
        <void-option value="de">Germany</void-option>
        <void-option value="Mixed">mixed</void-option>
        <void-option value="beta">Alpha</void-option>
        <void-option value="other">beta</void-option>
        <void-option value="SAME">same</void-option>
        <void-option value="s-2">Same</void-option>
        <void-option value="off" disabled>Disabled one</void-option>`;

      async function commit(text: string, attrs = 'allow-custom', list = options): Promise<void> {
        await make(attrs);
        el.querySelector('void-combobox-content')!.innerHTML = list;
        await el.updateComplete;
        await el.updateComplete;
        await type(text);
        key('Enter');
        await el.updateComplete;
      }

      it.each([
        ['an exact label', 'Germany', 'de', 'Germany'],
        ['an exact label before an exact value', 'beta', 'other', 'beta'],
        ['an exact value', 'de', 'de', 'Germany'],
        ['an exact value that differs from its label by case', 'Mixed', 'Mixed', 'mixed'],
        ['a label ignoring case, when the value is another word', 'germany', 'de', 'Germany'],
        ['a later label, when an earlier one differs from its value only by case', 'sAME', 's-2', 'Same'],
      ])('chooses the option for %s', async (_name, text, value, shown) => {
        await commit(text);
        expect(el.value).toBe(value);
        expect(changes).toEqual([value]);
        expect(input.value).toBe(shown);
        const selected = [...el.querySelectorAll('void-option[aria-selected]')];
        expect(selected.map((o) => o.getAttribute('value'))).toEqual([value]);
      });

      it.each([
        ['differs from an option only by case', 'gpt-5'],
        ['differs from both label and value only by case', 'MIXED'],
        ['is a value in another case', 'DE'],
        ['names a disabled option', 'disabled one'],
        ['matches nothing', ' my Model '],
      ])('keeps text that %s exactly as typed', async (_name, text) => {
        await commit(text);
        expect(el.value).toBe(text);
        expect(changes).toEqual([text]);
        expect(input.value).toBe(text);
        expect(el.querySelectorAll('void-option[aria-selected]')).toHaveLength(0);
      });

      it.each([
        ['an exact label in a group', 'Large model', 'm-l', 'm-l'],
        ['a label in a group ignoring case', 'large model', 'm-l', 'm-l'],
        ['an exact value in a group', 'm-l', 'm-l', 'm-l'],
        ['an ungrouped option after a group', 'germany', 'de', 'de'],
        ['text that differs from a grouped option only by case', 'gpt-5', 'gpt-5', null],
        ['a disabled option in a group', 'disabled one', 'disabled one', null],
        ['the label of a group', 'Curated', 'Curated', null],
      ])('resolves %s', async (_name, text, value, selected) => {
        await commit(text, 'allow-custom', `
          <void-option-group>
            <void-option-group-label>Curated</void-option-group-label>
            <void-option value="GPT-5">GPT-5</void-option>
            <void-option value="off" disabled>Disabled one</void-option>
          </void-option-group>
          <void-option-group>
            <void-option-group-label>Discovered</void-option-group-label>
            <void-option value="m-l">Large model</void-option>
          </void-option-group>
          <void-option value="de">Germany</void-option>`);
        expect(el.value).toBe(value);
        expect(changes).toEqual([value]);
        const chosen = [...el.querySelectorAll('void-option[aria-selected]')].map((o) => o.getAttribute('value'));
        expect(chosen).toEqual(selected ? [selected] : []);
      });

      it('corrects the case of a chosen option by typing, on blur too', async () => {
        await commit('GPT-5');
        expect(el.value).toBe('GPT-5');
        await type('gpt-5');
        // Filtering still ignores case.
        expect(el.querySelector('void-option[value="GPT-5"]')!.hasAttribute('hidden')).toBe(false);
        input.dispatchEvent(new FocusEvent('blur'));
        expect(el.value).toBe('gpt-5');
        expect(changes).toEqual(['GPT-5', 'gpt-5']);
      });

      it('without allow-custom, typed text in any case chooses nothing', async () => {
        await commit('germany', '');
        expect(el.value).toBe('');
        expect(changes).toEqual([]);
      });
    });

    it('without allow-custom, typed text is never the value and no void-input fires', async () => {
      await make('');
      await type('nothing-like-it');
      key('Enter');
      input.dispatchEvent(new FocusEvent('blur'));
      expect(el.value).toBe('');
      expect(changes).toEqual([]);
      expect(inputs).toEqual([]);
    });
  });

  describe('blur delay', () => {
    let el: VoidCombobox;
    let input: HTMLInputElement;

    beforeEach(async () => {
      el = createWithOptions([{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }]);
      document.body.append(el);
      await el.updateComplete;
      input = el.querySelector('input')!;
      el.open = true;
      await el.updateComplete;
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    });

    afterEach(() => {
      vi.useRealTimers();
      el.remove();
    });

    it('closes the list after the delay', () => {
      input.dispatchEvent(new FocusEvent('blur'));
      expect(el.open).toBe(true);
      vi.advanceTimersByTime(150);
      expect(el.open).toBe(false);
    });

    it('leaves no timer behind when the element is removed during the delay', async () => {
      input.dispatchEvent(new FocusEvent('blur'));
      expect(vi.getTimerCount()).toBe(1);
      el.remove();
      await Promise.resolve();
      expect(vi.getTimerCount()).toBe(0);
      // The close is not lost: put back later, the list is closed.
      expect(el.open).toBe(false);
    });

    it('keeps one timer when the field blurs again during the delay', () => {
      input.dispatchEvent(new FocusEvent('blur'));
      input.dispatchEvent(new FocusEvent('blur'));
      expect(vi.getTimerCount()).toBe(1);
    });

    it('still closes when the element is only moved during the delay', async () => {
      input.dispatchEvent(new FocusEvent('blur'));
      const box = document.createElement('div');
      document.body.append(box);
      box.append(el);
      await Promise.resolve();
      expect(el.open).toBe(true);
      vi.advanceTimersByTime(150);
      expect(el.open).toBe(false);
      box.remove();
    });
  });

  describe('manual', () => {
    let el: VoidCombobox;
    let input: HTMLInputElement;
    const settle = async () => {
      for (let i = 0; i < 4; i++) {
        await new Promise(r => setTimeout(r));
        await el.updateComplete;
      }
    };
    const type = async (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
    };
    const answer = async (...labels: string[]) => {
      el.querySelector('void-combobox-content')!.replaceChildren(...labels.map(l => {
        const o = document.createElement('void-option');
        o.setAttribute('value', l.toLowerCase());
        o.textContent = l;
        return o;
      }));
      await settle();
    };
    const status = () => el.querySelector('[role=status]')!.textContent;

    beforeEach(async () => {
      el = createWithOptions([{ value: 'ada', label: 'Ada' }]);
      el.manual = true;
      el.value = 'ada';
      document.body.append(el);
      await settle();
      input = el.querySelector('input')!;
    });
    afterEach(() => el.remove());

    it('lists nothing on focus, on an arrow key or by `open` before the user types', async () => {
      input.dispatchEvent(new FocusEvent('focus'));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
      el.open = true;
      await settle();
      expect(el.open).toBe(false);
      expect(input.value).toBe('Ada');
      expect(input.getAttribute('aria-expanded')).toBe('false');
    });

    it('fires void-input per edit and lists the answer unfiltered', async () => {
      const seen: string[] = [];
      el.addEventListener('void-input', e => seen.push((e as CustomEvent).detail.value));
      await type('x');
      await answer('Grace', 'Alan');
      expect(seen).toEqual(['x']);
      expect(el.open).toBe(true);
      expect(el.querySelectorAll('void-option:not([hidden])').length).toBe(2);
      expect(status()).toBe('2 options available');
      await type('');
      expect(seen).toEqual(['x', '']);
      expect(el.open).toBe(false);
      expect(input.value).toBe('');
      expect(status()).toBe('');
    });

    it('hides stale options and leaves Enter alone while loading', async () => {
      await type('x');
      el.loading = true;
      await settle();
      const content = el.querySelector('void-combobox-content')!;
      expect(content.getAttribute('aria-busy')).toBe('true');
      expect(content.hasAttribute('empty')).toBe(false);
      expect(el.querySelectorAll('void-option:not([hidden])').length).toBe(0);
      expect(status()).toBe('Searching...');
      const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      input.dispatchEvent(enter);
      expect(enter.defaultPrevented).toBe(true);
      expect(el.open).toBe(true);
      el.loading = false;
      await answer();
      expect(content.hasAttribute('empty')).toBe(true);
      expect(status()).toBe('No options found');
    });

    it('keeps the label of a chosen option the results no longer hold', async () => {
      await type('g');
      await answer('Grace');
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await answer();
      expect(el.value).toBe('grace');
      expect(input.value).toBe('Grace');
      el.value = 'ada';
      await settle();
      expect(input.value).toBe('Ada');
    });

    it('renders no status and ignores `loading` without manual', async () => {
      const plain = createWithOptions([{ value: 'a', label: 'A' }]);
      plain.loading = true;
      document.body.append(plain);
      await plain.updateComplete;
      plain.open = true;
      await plain.updateComplete;
      expect(plain.querySelector('[role=status]')).toBeNull();
      expect(plain.querySelector('void-option')!.hasAttribute('hidden')).toBe(false);
      plain.remove();
    });
  });

  describe('the parts beside the text, clearable and select-only', () => {
    const DEV_KEY = Symbol.for('voidable.dev');
    const mount = async (html: string): Promise<VoidCombobox> => {
      const box = document.createElement('div');
      box.innerHTML = html;
      document.body.append(box);
      const el = box.querySelector('void-combobox') as VoidCombobox;
      await el.updateComplete;
      return el;
    };
    const OPTIONS = '<void-combobox-content><void-option value="a"><void-option-start>1</void-option-start> Alpha <void-option-description>first</void-option-description></void-option><void-combobox-separator></void-combobox-separator><void-option value="b">Beta</void-option></void-combobox-content>';

    afterEach(() => document.body.replaceChildren());

    it('puts the field behind the start part, which stays the same node in its place', async () => {
      const el = await mount(`<void-combobox aria-label="A"><void-combobox-start><button id="s">x</button></void-combobox-start>${OPTIONS}</void-combobox>`);
      const names = [...el.children].map((c) => c.localName);
      expect(names[0]).toBe('void-combobox-start');
      expect(names.indexOf('input')).toBeLessThan(names.indexOf('void-combobox-content'));
      expect(el.querySelector('.void-combobox-arrow')).not.toBeNull();
    });

    it('renders only the input when nothing of this is used', async () => {
      const el = await mount(`<void-combobox aria-label="A">${OPTIONS}</void-combobox>`);
      expect([...el.children].map((c) => c.localName)).toEqual(['input', 'void-combobox-content']);
    });

    it('shows and filters the label of an option without its icon and description', async () => {
      const el = await mount(`<void-combobox aria-label="A" value="a">${OPTIONS}</void-combobox>`);
      expect((el.querySelector('input') as HTMLInputElement).value).toBe('Alpha');
      expect(el.querySelector('void-option-start')!.getAttribute('aria-hidden')).toBe('true');
      expect(el.querySelector('void-combobox-separator')!.getAttribute('aria-hidden')).toBe('true');
    });

    it('the X fires one void-change, and a value set in its listener stays', async () => {
      const el = await mount(`<void-combobox aria-label="A" clearable value="a">${OPTIONS}</void-combobox>`);
      const seen: string[] = [];
      el.addEventListener('void-change', (e) => {
        seen.push((e as CustomEvent<{ value: string }>).detail.value);
        el.value = 'b';
      });
      (el.querySelector('.void-combobox-clear') as HTMLElement).click();
      await el.updateComplete;
      expect(seen).toEqual(['']);
      expect(el.value).toBe('b');
      expect((el.querySelector('input') as HTMLInputElement).value).toBe('Beta');
      expect(el.open).toBe(false);
    });

    it('has no X for an empty value, also when a framework sets null or undefined', async () => {
      for (const empty of ['', null, undefined]) {
        const el = await mount(`<void-combobox aria-label="A" clearable value="a">${OPTIONS}</void-combobox>`);
        expect(el.querySelector('.void-combobox-clear')).not.toBeNull();
        (el as { value: unknown }).value = empty;
        await el.updateComplete;
        expect((el.querySelector('input') as HTMLInputElement).value).toBe('');
        expect(el.querySelector('.void-combobox-clear'), String(empty)).toBeNull();
      }
    });

    it('select-only renders no input and ignores allow-custom and manual, with a warning for each', async () => {
      const dev = globalThis as Record<symbol, unknown>;
      const report = vi.fn();
      dev[DEV_KEY] = { report };
      try {
        const el = await mount(`<void-combobox aria-label="A" select-only allow-custom manual value="a">${OPTIONS}</void-combobox>`);
        expect(el.querySelector('input')).toBeNull();
        const field = el.querySelector('[role=combobox]') as HTMLElement;
        expect(field.textContent!.trim()).toBe('Alpha');
        field.click();
        await el.updateComplete;
        expect(el.open).toBe(true);
        expect(field.getAttribute('aria-expanded')).toBe('true');
        expect(report.mock.calls.map((c) => [c[0].kind, c[0].subject])).toEqual([['attribute-conflict', 'allow-custom'], ['attribute-conflict', 'manual']]);
      } finally {
        delete dev[DEV_KEY];
      }
    });
  });
});
