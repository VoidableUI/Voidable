// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NativeFormControl } from '../../src/form-control.js';
import { VoidElement } from '../../src/base.js';
import { VoidComposeInput } from '../../src/components/compose-input.js';
import '../../src/components/button.js';
import '../../src/components/field.js';
import { VoidOption } from '../../src/components/option.js';

const TAG = 'void-compose-input';
const DEV_KEY = Symbol.for('voidable.dev');

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

async function mountComposer(markup: string): Promise<VoidComposeInput> {
  const host = document.createElement('div');
  host.innerHTML = markup;
  document.body.appendChild(host);
  const el = host.querySelector(TAG) as VoidComposeInput;
  await el.updateComplete;
  await flushMicrotasks();
  return el;
}

describe('VoidComposeInput', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    delete (globalThis as Record<symbol, unknown>)[DEV_KEY];
  });

  describe('class and defaults', () => {
    it('extends VoidElement (via NativeFormControl)', () => {
      const el = document.createElement(TAG);
      expect(el).toBeInstanceOf(VoidElement);
      expect(customElements.get(TAG)).toBe(VoidComposeInput);
      expect((VoidComposeInput as { formAssociated?: boolean }).formAssociated).toBeUndefined();
      expect(NativeFormControl).toBeTypeOf('function');
    });

    it('has expected property defaults', () => {
      const el = document.createElement(TAG) as VoidComposeInput;
      expect(el.value).toBe('');
      expect(el.placeholder).toBe('');
      expect(el.disabled).toBe(false);
      expect(el.readonly).toBe(false);
      expect(el.required).toBe(false);
      expect(el.name).toBe('');
      expect(el.sending).toBe(false);
      expect(el.open).toBe(false);
      expect(el.rows).toBe(1);
      expect(el.maxRows).toBe(6);
      expect(el.inline).toBe(false);
      expect(el.maxlength).toBeUndefined();
    });
  });

  describe('explicit parts and rendering', () => {
    it('renders the native textarea first and keeps author parts unmoved', async () => {
      const el = await mountComposer(`
        <void-compose-input aria-label="Message">
          <void-compose-input-description>Enter to send</void-compose-input-description>
          <void-compose-input-actions>
            <void-button type="submit">Send</void-button>
          </void-compose-input-actions>
        </void-compose-input>
      `);
      const ta = el.querySelector(':scope > textarea.void-compose-input-textarea');
      const desc = el.querySelector(':scope > void-compose-input-description');
      const actions = el.querySelector(':scope > void-compose-input-actions');
      expect(ta).not.toBeNull();
      expect(desc).not.toBeNull();
      expect(actions).not.toBeNull();
      expect(el.querySelector('.void-compose-input-wrapper')).toBeNull();
      expect(el.querySelector('.void-compose-input-send')).toBeNull();
      expect(el.firstElementChild).toBe(ta);
      expect(el.getAttribute('empty')).toBe('');
      expect(el.querySelector('void-button')!.getAttribute('aria-disabled')).toBe('true');
    });

    it('reflects the inline attribute and keeps parts unmoved', async () => {
      const el = await mountComposer(`
        <void-compose-input inline aria-label="Message">
          <void-compose-input-actions>
            <void-button type="submit">Send</void-button>
          </void-compose-input-actions>
        </void-compose-input>
      `);
      expect(el.inline).toBe(true);
      expect(el.hasAttribute('inline')).toBe(true);
      expect(el.firstElementChild).toBe(el.querySelector(':scope > textarea.void-compose-input-textarea'));

      el.inline = false;
      await el.updateComplete;
      expect(el.hasAttribute('inline')).toBe(false);
    });

    it('clears the host empty attribute and host-owned aria-disabled when value becomes non-empty', async () => {
      const el = await mountComposer(`
        <void-compose-input aria-label="Message">
          <void-compose-input-actions>
            <void-button type="submit">Send</void-button>
          </void-compose-input-actions>
        </void-compose-input>
      `);
      const btn = el.querySelector('void-button')!;
      expect(btn.getAttribute('aria-disabled')).toBe('true');

      el.value = 'Hello';
      await el.updateComplete;
      expect(el.hasAttribute('empty')).toBe(false);
      expect(btn.hasAttribute('aria-disabled')).toBe(false);

      el.value = '';
      await el.updateComplete;
      expect(el.hasAttribute('empty')).toBe(true);
      expect(btn.getAttribute('aria-disabled')).toBe('true');
    });

    it('preserves author-set aria-disabled="true" and aria-describedby (#105) even when value is typed', async () => {
      const el = await mountComposer(`
        <void-compose-input aria-label="Message">
          <void-compose-input-description id="why">Offline mode</void-compose-input-description>
          <void-compose-input-actions>
            <void-button type="submit" aria-disabled="true" aria-describedby="why">Send</void-button>
          </void-compose-input-actions>
        </void-compose-input>
      `);
      const btn = el.querySelector('void-button')!;
      el.value = 'Ready';
      await el.updateComplete;
      expect(btn.getAttribute('aria-disabled')).toBe('true');
      expect(btn.getAttribute('aria-describedby')).toBe('why');
    });

    it('links description via aria-describedby while keeping void-field label, error, and helper tokens', async () => {
      const wrap = document.createElement('div');
      wrap.innerHTML = `
        <void-field label="Reply">
          <void-compose-input>
            <void-compose-input-description>Enter to send</void-compose-input-description>
            <void-compose-input-actions>
              <void-button type="submit">Send</void-button>
            </void-compose-input-actions>
          </void-compose-input>
          <void-field-helper>Visible to the channel</void-field-helper>
        </void-field>
      `;
      document.body.appendChild(wrap);
      const field = wrap.querySelector('void-field') as VoidElement & { error: string; updateComplete: Promise<boolean> };
      const el = wrap.querySelector(TAG) as VoidComposeInput;
      await field.updateComplete;
      await el.updateComplete;
      await flushMicrotasks();

      const ta = el.querySelector('textarea')!;
      const label = field.querySelector('label.void-field-label')!;
      const fieldHelper = field.querySelector('void-field-helper')!;
      const desc = el.querySelector('void-compose-input-description')!;
      expect(label.getAttribute('for')).toBe(ta.id);
      expect(ta.getAttribute('aria-labelledby')).toBe(label.id);
      const tokens = (ta.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
      expect(tokens).toContain(desc.id);
      expect(tokens).toContain(fieldHelper.id);

      field.error = 'Too long';
      await field.updateComplete;
      await flushMicrotasks();
      expect(ta.getAttribute('aria-invalid')).toBe('true');
      const errTokens = (ta.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
      expect(errTokens).toContain(desc.id);
      expect(errTokens).toContain(field.querySelector('.void-field-error')!.id);
    });
  });

  describe('sending, input, and submit events', () => {
    it('dispatches void-input and void-change on textarea edits and commits', async () => {
      const el = await mountComposer(`<void-compose-input aria-label="Message"><void-compose-input-actions><void-button type="submit">Send</void-button></void-compose-input-actions></void-compose-input>`);
      const onInput = vi.fn();
      const onChange = vi.fn();
      el.addEventListener('void-input', onInput);
      el.addEventListener('void-change', onChange);

      const ta = el.querySelector('textarea')!;
      ta.value = 'Draft';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      expect(el.value).toBe('Draft');
      expect(onInput).toHaveBeenCalledOnce();
      expect(onInput.mock.calls[0]![0].detail).toEqual({ value: 'Draft', composing: false });

      ta.dispatchEvent(new Event('change', { bubbles: true }));
      expect(onChange).toHaveBeenCalledOnce();
      expect(onChange.mock.calls[0]![0].detail).toEqual({ value: 'Draft' });
    });

    it('keeps el.value populated inside void-submit handlers and clears afterwards by default', async () => {
      const el = await mountComposer(`
        <void-compose-input value="hello world" aria-label="Message">
          <void-compose-input-actions>
            <void-button type="submit">Send</void-button>
          </void-compose-input-actions>
        </void-compose-input>
      `);
      let valueDuringHandler = '';
      el.addEventListener('void-submit', (e) => {
        valueDuringHandler = (e.currentTarget as VoidComposeInput).value;
      });
      el.querySelector('void-button')!.click();
      expect(valueDuringHandler).toBe('hello world');
      expect(el.value).toBe('');
      expect(el.querySelector('textarea')!.value).toBe('');
    });

    it('does not clear draft when void-submit listener calls preventDefault(); clear() empties it', async () => {
      const el = await mountComposer(`
        <void-compose-input value="async send" aria-label="Message">
          <void-compose-input-actions>
            <void-button type="submit">Send</void-button>
          </void-compose-input-actions>
        </void-compose-input>
      `);
      el.addEventListener('void-submit', (e) => e.preventDefault());
      el.querySelector('void-button')!.click();
      expect(el.value).toBe('async send');

      el.clear();
      await el.updateComplete;
      expect(el.value).toBe('');
      expect(el.querySelector('textarea')!.value).toBe('');
      expect(el.hasAttribute('empty')).toBe(true);
    });

    it('sending suppresses Enter and submit clicks while keeping textarea editable and secondary actions active', async () => {
      const el = await mountComposer(`
        <void-compose-input sending value="Next prompt" aria-label="Message">
          <void-compose-input-actions>
            <button type="button" id="stop">Stop</button>
            <void-button type="submit">Sending…</void-button>
          </void-compose-input-actions>
        </void-compose-input>
      `);
      const submitSpy = vi.fn();
      const stopSpy = vi.fn();
      el.addEventListener('void-submit', submitSpy);
      el.querySelector('#stop')!.addEventListener('click', stopSpy);

      const ta = el.querySelector('textarea')!;
      expect(ta.disabled).toBe(false);
      ta.value = 'Next prompt edited';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      expect(el.value).toBe('Next prompt edited');

      ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      el.querySelector('void-button')!.click();
      expect(submitSpy).not.toHaveBeenCalled();

      (el.querySelector('#stop') as HTMLButtonElement).click();
      expect(stopSpy).toHaveBeenCalledOnce();
    });

    it('suppresses Enter when the submit button is disabled or aria-disabled="true" (#105)', async () => {
      const el = await mountComposer(`
        <void-compose-input value="hello" aria-label="Message">
          <void-compose-input-actions>
            <void-button type="submit" aria-disabled="true" aria-describedby="r">Send</void-button>
          </void-compose-input-actions>
        </void-compose-input>
      `);
      const spy = vi.fn();
      el.addEventListener('void-submit', spy);

      const ta = el.querySelector('textarea')!;
      ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      el.querySelector('void-button')!.click();
      expect(spy).not.toHaveBeenCalled();
    });

    describe('allow-empty', () => {
      const markup = (attrs = '') => `
        <void-compose-input aria-label="Message" allow-empty ${attrs}>
          <void-compose-input-actions>
            <void-button type="submit">Send</void-button>
          </void-compose-input-actions>
        </void-compose-input>
      `;

      it('defaults to false and reflects to allow-empty', async () => {
        const el = document.createElement(TAG) as VoidComposeInput;
        expect(el.allowEmpty).toBe(false);
        document.body.appendChild(el);
        el.allowEmpty = true;
        await el.updateComplete;
        expect(el.getAttribute('allow-empty')).toBe('');
      });

      it('sends an empty value by Enter and by click, keeping the empty host attribute', async () => {
        const el = await mountComposer(markup());
        const btn = el.querySelector('void-button')!;
        expect(el.hasAttribute('empty')).toBe(true);
        expect(btn.hasAttribute('aria-disabled')).toBe(false);
        const spy = vi.fn();
        el.addEventListener('void-submit', spy);

        el.querySelector('textarea')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        btn.click();
        expect(spy).toHaveBeenCalledTimes(2);
        expect(spy.mock.calls.map(c => c[0].detail)).toEqual([{ value: '' }, { value: '' }]);
      });

      it('re-enables and disables the submit control when toggled at runtime', async () => {
        const el = await mountComposer(`
          <void-compose-input aria-label="Message">
            <void-compose-input-actions><void-button type="submit">Send</void-button></void-compose-input-actions>
          </void-compose-input>
        `);
        const btn = el.querySelector('void-button')!;
        const spy = vi.fn();
        el.addEventListener('void-submit', spy);
        expect(btn.getAttribute('aria-disabled')).toBe('true');

        el.toggleAttribute('allow-empty', true);
        await el.updateComplete;
        expect(btn.hasAttribute('aria-disabled')).toBe(false);
        btn.click();
        expect(spy).toHaveBeenCalledOnce();

        el.allowEmpty = false;
        await el.updateComplete;
        expect(btn.getAttribute('aria-disabled')).toBe('true');
        btn.click();
        expect(spy).toHaveBeenCalledOnce();
      });

      it.each(['disabled', 'sending', 'required'])('still blocks an empty send while %s', async (attr) => {
        const el = await mountComposer(markup(attr));
        const spy = vi.fn();
        el.addEventListener('void-submit', spy);
        expect(el.querySelector('void-button')!.getAttribute('aria-disabled')).toBe('true');
        el.querySelector('textarea')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        el.querySelector('void-button')!.click();
        expect(spy).not.toHaveBeenCalled();
      });

      it('still blocks when the submit control is disabled', async () => {
        const el = await mountComposer(`
          <void-compose-input aria-label="Message" allow-empty>
            <void-compose-input-actions><button type="submit" disabled>Send</button></void-compose-input-actions>
          </void-compose-input>
        `);
        const spy = vi.fn();
        el.addEventListener('void-submit', spy);
        el.querySelector('textarea')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        expect(spy).not.toHaveBeenCalled();
      });
    });

    it('Shift+Enter does not submit', async () => {
      const el = await mountComposer(`<void-compose-input value="line 1" aria-label="Message"><void-compose-input-actions><void-button type="submit">Send</void-button></void-compose-input-actions></void-compose-input>`);
      const spy = vi.fn();
      el.addEventListener('void-submit', spy);
      el.querySelector('textarea')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }));
      expect(spy).not.toHaveBeenCalled();
    });
  });

  describe('native form participation and morph clearing', () => {
    it('submits through an enclosing <form> on Enter with draft in FormData and clears afterwards', async () => {
      const form = document.createElement('form');
      form.innerHTML = `
        <void-compose-input name="msg" value="Hi team" aria-label="Message">
          <void-compose-input-actions>
            <void-button type="submit">Send</void-button>
          </void-compose-input-actions>
        </void-compose-input>
      `;
      document.body.appendChild(form);
      const el = form.querySelector(TAG) as VoidComposeInput;
      await el.updateComplete;

      let submittedDraft: FormDataEntryValue | null = null;
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        submittedDraft = new FormData(form).get('msg');
      });

      el.querySelector('textarea')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      expect(submittedDraft).toBe('Hi team');
      expect(el.value).toBe('');
    });

    it('submits draft through an enclosing <form> when clicking void-button[type="submit"] or button[type="submit"]', async () => {
      const form = document.createElement('form');
      form.innerHTML = `
        <void-field label="Reply">
          <void-compose-input name="reply" value="Via void-button">
            <void-compose-input-actions>
              <void-button type="submit">Send</void-button>
            </void-compose-input-actions>
          </void-compose-input>
        </void-field>
      `;
      document.body.appendChild(form);
      const el = form.querySelector(TAG) as VoidComposeInput;
      await el.updateComplete;
      await flushMicrotasks();

      const seen: Array<FormDataEntryValue | null> = [];
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        seen.push(new FormData(form).get('reply'));
      });

      el.querySelector<HTMLElement>('void-button[type="submit"]')!.click();
      expect(seen).toEqual(['Via void-button']);
      expect(el.value).toBe('');

      el.value = 'Via native button';
      el.querySelector('void-compose-input-actions')!.innerHTML = '<button type="submit">Send</button>';
      await el.updateComplete;
      await flushMicrotasks();
      el.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
      expect(seen).toEqual(['Via void-button', 'Via native button']);
      expect(el.value).toBe('');
    });

    it('clears an async draft after morph turns sending off while focus stays in textarea, unless user typed meanwhile', async () => {
      const el = await mountComposer(`
        <void-compose-input sending value="Async draft" aria-label="Message">
          <void-compose-input-actions>
            <void-button type="submit">Sending…</void-button>
          </void-compose-input-actions>
        </void-compose-input>
      `);
      const ta = el.querySelector('textarea')!;
      ta.focus();

      // Case 1: server turns `sending` off and sends empty value without user editing.
      const done = document.createElement('void-compose-input');
      done.setAttribute('aria-label', 'Message');
      el.voidBeforeMorph(done);
      // Simulate morph copying attributes onto `el`.
      el.removeAttribute('sending');
      await flushMicrotasks();
      await el.updateComplete;
      expect(el.value).toBe('');

      // Case 2: user typed a follow-up draft while sending; server finishing send must not wipe it.
      el.sending = true;
      await el.updateComplete;
      ta.value = 'Second draft';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      const done2 = document.createElement('void-compose-input');
      done2.setAttribute('aria-label', 'Message');
      el.voidBeforeMorph(done2);
      el.removeAttribute('sending');
      await flushMicrotasks();
      await el.updateComplete;
      expect(el.value).toBe('Second draft');
    });

    it('reports a dev warning when actions part has no submit control and not sending', async () => {
      const report = vi.fn();
      (globalThis as Record<symbol, unknown>)[DEV_KEY] = { report };
      await mountComposer(`
        <void-compose-input aria-label="Message">
          <void-compose-input-actions>
            <void-button type="button">Attach</void-button>
          </void-compose-input-actions>
        </void-compose-input>
      `);
      expect(report).toHaveBeenCalledOnce();
      expect(report.mock.calls[0]![0]).toMatchObject({
        kind: 'missing-child',
        tag: 'void-compose-input',
        subject: 'void-compose-input-actions',
      });
    });
  });

  describe('autocomplete suggestions and selection API', () => {
    it('wires suggestions ARIA without role="combobox" or aria-expanded and exposes selection properties', async () => {
      const el = await mountComposer(`
        <void-compose-input value="Hi @a" aria-label="Message">
          <void-compose-input-actions>
            <void-button type="submit">Send</void-button>
          </void-compose-input-actions>
          <void-compose-input-suggestions>
            <void-option value="ada" tabindex="0">Ada</void-option>
            <void-option value="alan">Alan</void-option>
            <void-option value="grace" disabled>Grace</void-option>
          </void-compose-input-suggestions>
        </void-compose-input>
      `);
      const ta = el.querySelector('textarea')!;
      const suggestions = el.querySelector('void-compose-input-suggestions')!;
      const opts = Array.from(suggestions.querySelectorAll('void-option'));

      expect(ta.hasAttribute('role')).toBe(false);
      expect(ta.hasAttribute('aria-expanded')).toBe(false);
      expect(ta.getAttribute('aria-autocomplete')).toBe('list');
      expect(ta.hasAttribute('aria-controls')).toBe(false);
      expect(ta.hasAttribute('aria-activedescendant')).toBe(false);
      expect(suggestions.getAttribute('role')).toBe('listbox');
      expect(suggestions.getAttribute('popover')).toBe('manual');
      expect(suggestions.getAttribute('tabindex')).toBe('-1');
      expect(opts.map(o => o.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);

      el.open = true;
      await el.updateComplete;
      await flushMicrotasks();

      expect(ta.hasAttribute('role')).toBe(false);
      expect(ta.hasAttribute('aria-expanded')).toBe(false);
      expect(ta.getAttribute('aria-controls')).toBe(suggestions.id);
      expect(opts[0]!.hasAttribute('active')).toBe(true);
      expect(ta.getAttribute('aria-activedescendant')).toBe(opts[0]!.id);
      expect(el.getCaretRect()).not.toBeNull();
    });

    it('navigates suggestions with ArrowDown/ArrowUp, selects on Enter/Tab/mousedown, and closes on Escape', async () => {
      const el = await mountComposer(`
        <void-compose-input open value="@" aria-label="Message">
          <void-compose-input-actions>
            <void-button type="submit">Send</void-button>
          </void-compose-input-actions>
          <void-compose-input-suggestions>
            <void-option value="ada">Ada</void-option>
            <void-option value="bob" disabled>Bob</void-option>
            <void-option value="carol">Carol</void-option>
          </void-compose-input-suggestions>
        </void-compose-input>
      `);
      const ta = el.querySelector('textarea')!;
      const opts = Array.from(el.querySelectorAll('void-option'));
      const onSubmit = vi.fn();
      const onSelect = vi.fn();
      const onClose = vi.fn();
      el.addEventListener('void-submit', onSubmit);
      el.addEventListener('void-select', onSelect);
      el.addEventListener('void-close', onClose);

      expect(opts[0]!.hasAttribute('active')).toBe(true);
      ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
      expect(opts[2]!.hasAttribute('active')).toBe(true);
      expect(ta.getAttribute('aria-activedescendant')).toBe(opts[2]!.id);

      ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
      expect(opts[0]!.hasAttribute('active')).toBe(true);

      ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      expect(onSubmit).not.toHaveBeenCalled();
      expect(onSelect).toHaveBeenCalledOnce();
      expect(onSelect.mock.calls[0]![0].detail).toEqual({ value: 'ada', item: opts[0] });
      expect(el.open).toBe(false);
      expect(onClose).toHaveBeenCalledOnce();
      expect(onClose.mock.calls[0]![0].detail).toEqual({ reason: 'select' });

      // Reopen and pick with Tab
      el.open = true;
      await el.updateComplete;
      await flushMicrotasks();
      ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
      expect(onSelect).toHaveBeenCalledTimes(2);
      expect(el.open).toBe(false);

      // Reopen and dismiss with Escape (stopPropagation prevents ancestor handlers)
      el.open = true;
      await el.updateComplete;
      await flushMicrotasks();
      const parentEsc = vi.fn();
      document.body.addEventListener('keydown', parentEsc, { once: true });
      ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      expect(el.open).toBe(false);
      expect(parentEsc).not.toHaveBeenCalled();

      // Reopen and click via mousedown (prevents blur so focus stays in textarea)
      el.open = true;
      await el.updateComplete;
      await flushMicrotasks();
      const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      opts[2]!.dispatchEvent(down);
      expect(down.defaultPrevented).toBe(true);
      expect(onSelect).toHaveBeenCalledTimes(3);
      expect(onSelect.mock.calls[2]![0].detail).toEqual({ value: 'carol', item: opts[2] });
    });

    it('blocks Enter-to-send while suggestions are loading even before options exist', async () => {
      const el = await mountComposer(`
        <void-compose-input open value="Hey @al" aria-label="Message">
          <void-compose-input-actions>
            <void-button type="submit">Send</void-button>
          </void-compose-input-actions>
          <void-compose-input-suggestions loading></void-compose-input-suggestions>
        </void-compose-input>
      `);
      const onSubmit = vi.fn();
      el.addEventListener('void-submit', onSubmit);

      const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      el.querySelector('textarea')!.dispatchEvent(enter);
      expect(enter.defaultPrevented).toBe(true);
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('supports setSelectionRange, replaceRange (single void-input), void-selection-change, and IME composing', async () => {
      const el = await mountComposer(`
        <void-compose-input value="Hello @al world" aria-label="Message">
          <void-compose-input-actions>
            <void-button type="submit">Send</void-button>
          </void-compose-input-actions>
        </void-compose-input>
      `);
      const ta = el.querySelector('textarea')!;
      const inputs: Array<{ value: string; composing: boolean }> = [];
      const selections: Array<{ selectionStart: number; selectionEnd: number }> = [];
      el.addEventListener('void-input', (e) => inputs.push((e as CustomEvent).detail));
      el.addEventListener('void-selection-change', (e) => selections.push((e as CustomEvent).detail));

      el.setSelectionRange(6, 9);
      expect(el.selectionStart).toBe(6);
      expect(el.selectionEnd).toBe(9);
      expect(selections).toEqual([{ selectionStart: 6, selectionEnd: 9 }]);

      el.replaceRange(6, 9, '@alice ');
      expect(el.value).toBe('Hello @alice  world');
      expect(ta.value).toBe('Hello @alice  world');
      expect(el.selectionStart).toBe(13);
      expect(el.selectionEnd).toBe(13);
      expect(inputs).toEqual([{ value: 'Hello @alice  world', composing: false }]);
      expect(selections.at(-1)).toEqual({ selectionStart: 13, selectionEnd: 13 });

      // IME composing blocks Enter send and sets composing: true on void-input.
      const onSubmit = vi.fn();
      el.addEventListener('void-submit', onSubmit);
      ta.dispatchEvent(new Event('compositionstart', { bubbles: true }));
      ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true }));
      expect(onSubmit).not.toHaveBeenCalled();
      ta.value = 'Hello @alice あ';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      expect(inputs.at(-1)).toEqual({ value: 'Hello @alice あ', composing: true });
      ta.dispatchEvent(new Event('compositionend', { bubbles: true }));
    });

    it('replaceRange takes focus back from a toolbar button, but not when disabled or read-only', async () => {
      const el = await mountComposer(`
        <void-compose-input value="make bold" aria-label="Message">
          <void-compose-input-toolbar><button type="button">B</button></void-compose-input-toolbar>
          <void-compose-input-actions>
            <void-button type="submit">Send</void-button>
          </void-compose-input-actions>
        </void-compose-input>
      `);
      const ta = el.querySelector('textarea')!;
      const button = el.querySelector('void-compose-input-toolbar > button') as HTMLButtonElement;
      // The textarea is still the first child: the toolbar part is never moved ahead of it.
      expect(el.firstElementChild).toBe(ta);
      const inputs: string[] = [];
      el.addEventListener('void-input', (e) => inputs.push((e as CustomEvent).detail.value));
      button.focus();
      expect(document.activeElement).toBe(button);
      el.replaceRange(5, 9, '**bold**', 'select');
      expect(document.activeElement).toBe(ta);
      expect(el.value).toBe('make **bold**');
      expect([el.selectionStart, el.selectionEnd]).toEqual([5, 13]);
      expect(inputs).toEqual(['make **bold**']);

      button.focus();
      el.readonly = true;
      await el.updateComplete;
      el.replaceRange(0, 4, 'take');
      expect(document.activeElement).toBe(button);
      expect(el.value).toBe('take **bold**');
    });

    it('replacing the text while focused falls back to assignment when the browser cannot edit natively', async () => {
      const el = await mountComposer('<void-compose-input value="first" aria-label="Message"></void-compose-input>');
      const ta = el.querySelector('textarea')!;
      const onInput = vi.fn();
      el.addEventListener('void-input', onInput);
      ta.focus();
      const doc = document as unknown as { execCommand?: unknown };
      const own = Object.getOwnPropertyDescriptor(document, 'execCommand');
      const setExec = (value: unknown) => Object.defineProperty(document, 'execCommand', { value, configurable: true, writable: true });
      const refuses = vi.fn(() => false);
      const throws = vi.fn(() => { throw new Error('refused'); });
      try {
        for (const exec of [undefined, refuses, throws]) {
          setExec(exec);
          el.value = 'draft\n';
          expect(ta.value).toBe('draft\n');
          expect([ta.selectionStart, ta.selectionEnd]).toEqual([6, 6]);
          el.clear();
          expect(ta.value).toBe('');
          expect(el.value).toBe('');
        }
      } finally {
        if (own) Object.defineProperty(document, 'execCommand', own);
        else delete doc.execCommand;
      }
      expect(refuses.mock.calls).toEqual([['insertText', false, 'draft\n'], ['delete']]);
      expect(throws).toHaveBeenCalledTimes(2);
      expect(onInput).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(ta);
    });

    it('syncs dynamically replaced options before immediate Tab and fires void-select before void-close', async () => {
      const el = await mountComposer(`
        <void-compose-input open value="@" aria-label="Message">
          <void-compose-input-actions>
            <void-button type="submit">Send</void-button>
          </void-compose-input-actions>
          <void-compose-input-suggestions>
            <void-option value="stale">Stale</void-option>
          </void-compose-input-suggestions>
        </void-compose-input>
      `);
      const ta = el.querySelector('textarea')!;
      const suggestions = el.querySelector('void-compose-input-suggestions')!;
      const events: string[] = [];
      let selectedValue = '';
      el.addEventListener('void-select', (e) => {
        selectedValue = (e as CustomEvent<{ value: string }>).detail.value;
        events.push(`select:${selectedValue}`);
      });
      el.addEventListener('void-close', (e) => {
        events.push(`close:${(e as CustomEvent<{ reason: string }>).detail.reason}`);
      });

      // Replace options dynamically and press Tab immediately; also cover attribute-only value fallback.
      suggestions.innerHTML = '';
      const fresh = document.createElement('void-option');
      fresh.setAttribute('value', 'fresh-item');
      fresh.textContent = 'Fresh Item';
      suggestions.appendChild(fresh);

      const valueSpy = vi.spyOn(VoidOption.prototype, 'value', 'get').mockReturnValue('');
      try {
        ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
      } finally {
        valueSpy.mockRestore();
      }
      expect(selectedValue).toBe('fresh-item');
      expect(events).toEqual(['select:fresh-item', 'close:select']);
      expect(el.open).toBe(false);
    });
  });
});
