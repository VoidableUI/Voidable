// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NativeFormControl } from '../../src/form-control.js';
import { VoidElement } from '../../src/base.js';
import { VoidComposeInput } from '../../src/components/compose-input.js';
import '../../src/components/button.js';
import '../../src/components/field.js';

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
      expect(el.rows).toBe(1);
      expect(el.maxRows).toBe(6);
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
        <void-field label="Reply" helper="Visible to the channel">
          <void-compose-input>
            <void-compose-input-description>Enter to send</void-compose-input-description>
            <void-compose-input-actions>
              <void-button type="submit">Send</void-button>
            </void-compose-input-actions>
          </void-compose-input>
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
      const fieldHelper = field.querySelector('.void-field-helper')!;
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
      expect(onInput.mock.calls[0]![0].detail).toEqual({ value: 'Draft' });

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
});
