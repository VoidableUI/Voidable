// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidAlert } from '../../src/components/alert.js';

describe('VoidAlert', () => {
  it('extends VoidElement', () => {
    expect(Object.getPrototypeOf(VoidAlert)).toBe(VoidElement);
  });

  it('registers as void-alert custom element', () => {
    expect(customElements.get('void-alert')).toBe(VoidAlert);
  });

  describe('default properties', () => {
    let el: VoidAlert;

    beforeEach(() => {
      el = document.createElement('void-alert') as VoidAlert;
    });

    it('defaults color to "default"', () => {
      expect(el.color).toBe('default');
    });

    it('has no dismissible property any more: the close part says so', () => {
      expect('dismissible' in el).toBe(false);
    });

    it('defaults variant to "subtle"', () => {
      expect(el.variant).toBe('subtle');
    });
  });

  describe('ARIA', () => {
    it('is role="status" for a non-urgent colour', () => {
      const el = document.createElement('void-alert') as VoidAlert;
      document.body.appendChild(el);
      expect(el.getAttribute('role')).toBe('status');
    });

    it('is role="alert" for error and warning, following the colour', async () => {
      const el = document.createElement('void-alert') as VoidAlert;
      el.color = 'error';
      document.body.appendChild(el);
      await el.updateComplete;
      expect(el.getAttribute('role')).toBe('alert');
      el.color = 'success';
      await el.updateComplete;
      expect(el.getAttribute('role')).toBe('status');
      el.color = 'warning';
      await el.updateComplete;
      expect(el.getAttribute('role')).toBe('alert');
    });

    it('keeps a role the author wrote', async () => {
      const el = document.createElement('void-alert') as VoidAlert;
      el.setAttribute('role', 'alert');
      el.color = 'info';
      document.body.appendChild(el);
      await el.updateComplete;
      expect(el.getAttribute('role')).toBe('alert');
    });
  });

  describe('close part', () => {
    let el: VoidAlert;
    const BUTTON = '<button type="button" aria-label="Dismiss">x</button>';

    beforeEach(async () => {
      el = document.createElement('void-alert') as VoidAlert;
      el.innerHTML = `<void-alert-description>Saved</void-alert-description><void-alert-close>${BUTTON}</void-alert-close>`;
      document.body.appendChild(el);
      await el.updateComplete;
    });

    afterEach(() => {
      el.remove();
    });

    it('has no shadow root and writes nothing of its own: the author\'s two parts are the only children', () => {
      expect(el.shadowRoot).toBeNull();
      expect(Array.from(el.children).map(c => c.localName)).toEqual(['void-alert-description', 'void-alert-close']);
      expect(el.querySelectorAll('button').length).toBe(1);
    });

    it('dispatches exactly one void-close on itself when the control in the close part is pressed (#23)', () => {
      const events: Event[] = [];
      const onDocument: Event[] = [];
      el.addEventListener('void-close', (e) => events.push(e));
      const hear = (e: Event) => onDocument.push(e);
      document.addEventListener('void-close', hear);
      (el.querySelector('void-alert-close button') as HTMLButtonElement).click();
      document.removeEventListener('void-close', hear);
      expect(events).toHaveLength(1);
      expect(onDocument).toHaveLength(0);
      expect(events[0].bubbles).toBe(false);
      expect(events[0].cancelable).toBe(true);
      expect((events[0] as CustomEvent).detail).toEqual({ reason: 'close-button' });
    });

    it('stays when void-close is cancelled', () => {
      el.addEventListener('void-close', (e) => e.preventDefault(), { once: true });
      (el.querySelector('void-alert-close button') as HTMLButtonElement).click();
      expect(document.body.contains(el)).toBe(true);
    });

    it('does not fire the old void-dismiss', () => {
      const events: Event[] = [];
      document.addEventListener('void-dismiss', (e) => events.push(e));
      (el.querySelector('button') as HTMLButtonElement).click();
      expect(events).toHaveLength(0);
    });

    it('removes itself from the DOM when closed', () => {
      expect(document.body.contains(el)).toBe(true);
      (el.querySelector('button') as HTMLButtonElement).click();
      expect(document.body.contains(el)).toBe(false);
    });

    it('is not dismissed by a click elsewhere', () => {
      (el.querySelector('void-alert-description') as HTMLElement).click();
      expect(document.body.contains(el)).toBe(true);
    });

    it('ignores a disabled control', () => {
      (el.querySelector('button') as HTMLButtonElement).disabled = true;
      (el.querySelector('void-alert-close') as HTMLElement).click();
      expect(document.body.contains(el)).toBe(true);
    });

    it('has no way to dismiss it without a close part', async () => {
      const plain = document.createElement('void-alert') as VoidAlert;
      plain.innerHTML = '<void-alert-description>Hi</void-alert-description>';
      document.body.appendChild(plain);
      await plain.updateComplete;
      expect(plain.querySelector('button')).toBeNull();
      plain.click();
      expect(document.body.contains(plain)).toBe(true);
      plain.remove();
    });

    it('a close part added later works', async () => {
      const late = document.createElement('void-alert') as VoidAlert;
      late.innerHTML = '<void-alert-description>Hi</void-alert-description>';
      document.body.appendChild(late);
      await late.updateComplete;
      late.insertAdjacentHTML('beforeend', `<void-alert-close>${BUTTON}</void-alert-close>`);
      (late.querySelector('button') as HTMLButtonElement).click();
      expect(late.isConnected).toBe(false);
    });

    it('moves focus to the next focusable element when the dismissed alert held it', () => {
      const before = document.createElement('button');
      const after = document.createElement('button');
      before.textContent = 'before';
      after.textContent = 'after';
      document.body.prepend(before);
      document.body.append(after);
      const button = el.querySelector('button') as HTMLButtonElement;
      button.focus();
      expect(document.activeElement).toBe(button);
      button.click();
      expect(document.activeElement).toBe(after);
      before.remove();
      after.remove();
    });

    it('falls back to the focusable element before it, and leaves focus alone when it was elsewhere', () => {
      const before = document.createElement('button');
      document.body.prepend(before);
      const button = el.querySelector('button') as HTMLButtonElement;
      button.focus();
      button.click();
      expect(document.activeElement).toBe(before);
      const other = document.createElement('button');
      document.body.append(other);
      other.focus();
      const second = document.createElement('void-alert') as VoidAlert;
      second.innerHTML = `<void-alert-description>x</void-alert-description><void-alert-close>${BUTTON}</void-alert-close>`;
      document.body.append(second);
      (second.querySelector('button') as HTMLButtonElement).click();
      expect(document.activeElement).toBe(other);
      before.remove();
      other.remove();
    });
  });

  describe('explicit parts (#52)', () => {
    it('leaves the title and description parts where they are and adds no light-DOM nodes', async () => {
      const el = document.createElement('void-alert') as VoidAlert;
      el.innerHTML = '<void-alert-title>Saved</void-alert-title><void-alert-description>All changes are stored.</void-alert-description>';
      const before = [...el.childNodes];
      document.body.appendChild(el);
      await el.updateComplete;
      expect([...el.childNodes]).toEqual(before);
      expect(el.shadowRoot).toBeNull();
      el.remove();
    });
  });

  describe('actions part (#117)', () => {
    it('is a CSS-only part: never defined, and the parts are not moved', async () => {
      const el = document.createElement('void-alert') as VoidAlert;
      el.innerHTML = '<void-alert-title>T</void-alert-title><void-alert-description>d</void-alert-description><void-alert-actions><button type="button">Retry</button></void-alert-actions><void-alert-close><button type="button" aria-label="Dismiss">x</button></void-alert-close>';
      const before = [...el.children];
      document.body.appendChild(el);
      await el.updateComplete;
      expect(customElements.get('void-alert-actions')).toBeUndefined();
      expect([...el.children]).toEqual(before);
      el.remove();
    });

    it('a click on an action does not dismiss the alert', async () => {
      const el = document.createElement('void-alert') as VoidAlert;
      el.innerHTML = '<void-alert-description>d</void-alert-description><void-alert-actions><button type="button">Retry</button></void-alert-actions><void-alert-close><button type="button" aria-label="Dismiss">x</button></void-alert-close>';
      document.body.appendChild(el);
      await el.updateComplete;
      (el.querySelector('void-alert-actions button') as HTMLButtonElement).click();
      expect(document.body.contains(el)).toBe(true);
      el.remove();
    });
  });

  describe('close-on-right-click', () => {
    const CLOSE = '<void-alert-close><button type="button" aria-label="Dismiss">x</button></void-alert-close>';
    const make = async (html = CLOSE, on = true) => {
      const el = document.createElement('void-alert') as VoidAlert;
      el.closeOnRightClick = on;
      el.innerHTML = `<void-alert-description>Saved</void-alert-description>${html}`;
      document.body.append(el);
      await el.updateComplete;
      const events: CustomEvent[] = [];
      el.addEventListener('void-close', e => events.push(e as CustomEvent));
      return { el, events };
    };
    const rightClick = (target: Element) => {
      const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, button: 2 });
      target.dispatchEvent(e);
      return e;
    };
    const select = (node: Node | null) => {
      const selection = { isCollapsed: !node, anchorNode: node, focusNode: node };
      vi.spyOn(document, 'getSelection').mockReturnValue(selection as unknown as Selection);
    };
    const text = (el: Element) => el.querySelector('void-alert-description')!;
    afterEach(() => {
      vi.restoreAllMocks();
      document.querySelectorAll('void-alert').forEach(n => n.remove());
    });

    it('is off by default, and reflects', async () => {
      expect((document.createElement('void-alert') as VoidAlert).closeOnRightClick).toBe(false);
      const { el, events } = await make(CLOSE, false);
      expect(el.hasAttribute('close-on-right-click')).toBe(false);
      expect(rightClick(text(el)).defaultPrevented).toBe(false);
      expect(events).toEqual([]);
      expect(el.isConnected).toBe(true);
      el.closeOnRightClick = true;
      await el.updateComplete;
      expect(el.hasAttribute('close-on-right-click')).toBe(true);
    });

    it('closes with reason context-menu, on the text and on the close part, and prevents the menu', async () => {
      for (const target of ['void-alert-description', 'void-alert-close button']) {
        const { el, events } = await make();
        expect(rightClick(el.querySelector(target)!).defaultPrevented).toBe(true);
        expect(events.map(e => e.detail)).toEqual([{ reason: 'context-menu' }]);
        expect(events[0].bubbles).toBe(false);
        expect(events[0].cancelable).toBe(true);
        expect(el.isConnected).toBe(false);
      }
    });

    it('a cancelled void-close keeps the alert, and the menu stays shut', async () => {
      const { el } = await make();
      el.addEventListener('void-close', e => e.preventDefault());
      expect(rightClick(text(el)).defaultPrevented).toBe(true);
      expect(el.isConnected).toBe(true);
    });

    it('does nothing without a close part, or while its control is disabled', async () => {
      for (const html of ['', CLOSE.replace('<button', '<button disabled')]) {
        const { el, events } = await make(html);
        expect(rightClick(text(el)).defaultPrevented).toBe(false);
        expect(events).toEqual([]);
        expect(el.isConnected).toBe(true);
      }
    });

    it('does nothing for an event something else handled', async () => {
      const { el, events } = await make();
      text(el).addEventListener('contextmenu', e => e.preventDefault());
      rightClick(text(el));
      expect(events).toEqual([]);
      expect(el.isConnected).toBe(true);
    });

    it('leaves the menu of a link, button or field in the alert alone', async () => {
      const { el, events } = await make(`<void-alert-actions><a href="/x"><b>Open</b></a><button type="button">Undo</button><input></void-alert-actions>${CLOSE}`);
      for (const target of ['b', 'void-alert-actions button', 'input']) {
        expect(rightClick(el.querySelector(target)!).defaultPrevented).toBe(false);
      }
      expect(events).toEqual([]);
      expect(el.isConnected).toBe(true);
    });

    it('leaves the menu alone while text of the alert is selected, not text elsewhere', async () => {
      const { el, events } = await make();
      select(text(el).firstChild);
      expect(rightClick(text(el)).defaultPrevented).toBe(false);
      expect(events).toEqual([]);
      select(document.body);
      rightClick(text(el));
      expect(events).toHaveLength(1);
    });

    it('closes when only the press itself selected the word under it (macOS, Android)', async () => {
      const { el, events } = await make();
      select(null);
      text(el).dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, composed: true, button: 2 }));
      select(text(el).firstChild);
      expect(rightClick(text(el)).defaultPrevented).toBe(true);
      expect(events).toHaveLength(1);
    });

    it('moves focus on when the alert held it', async () => {
      const { el } = await make();
      const after = document.createElement('button');
      document.body.append(after);
      el.querySelector('button')!.focus();
      rightClick(text(el));
      expect(document.activeElement).toBe(after);
      after.remove();
    });

    it('stops listening while it is off the page, and works again when put back', async () => {
      const { el, events } = await make();
      el.remove();
      rightClick(text(el));
      expect(events).toEqual([]);
      document.body.append(el);
      rightClick(text(el));
      expect(events).toHaveLength(1);
    });
  });

  describe('Light DOM', () => {
    it('createRenderRoot returns the element itself', () => {
      const el = document.createElement('void-alert') as VoidAlert;
      expect(el.createRenderRoot()).toBe(el);
    });
  });
});
