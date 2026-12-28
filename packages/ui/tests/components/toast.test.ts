// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidToast, VoidToastContainer } from '../../src/components/toast.js';

describe('VoidToast', () => {
  it('extends VoidElement', () => {
    expect(Object.getPrototypeOf(VoidToast)).toBe(VoidElement);
  });

  it('registers as void-toast custom element', () => {
    expect(customElements.get('void-toast')).toBe(VoidToast);
  });

  describe('default properties', () => {
    let el: VoidToast;
    beforeEach(() => { el = document.createElement('void-toast') as VoidToast; });
    it('defaults color to "default"', () => { expect(el.color).toBe('default'); });
    it('defaults duration to 5000', () => { expect(el.duration).toBe(5000); });
  });

  describe('accessible name', () => {
    const named = async (html: string, attrs: Record<string, string> = {}) => {
      const el = document.createElement('void-toast') as VoidToast;
      el.duration = 0;
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      el.innerHTML = html;
      document.body.appendChild(el);
      await el.updateComplete;
      await Promise.resolve();
      return el;
    };
    afterEach(() => document.querySelectorAll('void-toast').forEach(t => t.remove()));

    it('is named by its title, or by its message when it has no title', async () => {
      const a = await named('<void-toast-title>Saved</void-toast-title><void-toast-description>All done</void-toast-description>');
      expect(a.getAttribute('aria-labelledby')).toBe(a.querySelector('void-toast-title')!.id);
      const b = await named('<void-toast-description>Only a message</void-toast-description>');
      expect(b.getAttribute('aria-labelledby')).toBe(b.querySelector('void-toast-description')!.id);
    });

    it('keeps a name the author gave', async () => {
      const el = await named('<void-toast-title>Saved</void-toast-title>', { 'aria-label': 'Mine' });
      expect(el.hasAttribute('aria-labelledby')).toBe(false);
    });
  });

  describe('ARIA', () => {
    it('is a plain group, not a live region, when connected', () => {
      const el = document.createElement('void-toast') as VoidToast;
      document.body.appendChild(el);
      expect(el.getAttribute('role')).toBe('group');
      el.remove();
    });
  });

  describe('attribute reflection', () => {
    let el: VoidToast;
    beforeEach(async () => {
      el = document.createElement('void-toast') as VoidToast;
      el.duration = 0;
      document.body.appendChild(el);
    });
    afterEach(() => { el.remove(); });

    it('reflects color to attribute', async () => {
      el.color = 'error';
      await el.updateComplete;
      expect(el.getAttribute('color')).toBe('error');
    });
  });

  describe('close part', () => {
    function withClose(): VoidToast {
      const el = document.createElement('void-toast') as VoidToast;
      el.innerHTML =
        '<void-toast-description>Saved</void-toast-description><void-toast-close><button type="button" aria-label="Dismiss">x</button></void-toast-close>';
      document.body.appendChild(el);
      return el;
    }

    it('writes no close control of its own: without the part there is nothing to press', async () => {
      const el = document.createElement('void-toast') as VoidToast;
      el.innerHTML = '<void-toast-description>Saved</void-toast-description>';
      document.body.appendChild(el);
      await el.updateComplete;
      expect(el.querySelector('button')).toBeNull();
      expect(el.children.length).toBe(1);
      el.remove();
    });

    it('keeps the author\'s nodes where they are', async () => {
      const el = withClose();
      const before = Array.from(el.querySelectorAll('*'));
      await el.updateComplete;
      expect(Array.from(el.querySelectorAll('*'))).toEqual(before);
      el.remove();
    });

    it('dispatches void-close and removes itself when the control in the close part is pressed', async () => {
      const el = withClose();
      await el.updateComplete;
      const events: Event[] = [];
      el.addEventListener('void-close', (e) => events.push(e));
      (el.querySelector('void-toast-close button') as HTMLButtonElement).click();
      expect(events).toHaveLength(1);
      expect(events[0].bubbles).toBe(false);
      expect((events[0] as CustomEvent).detail).toEqual({ reason: 'close-button' });
      expect(document.body.contains(el)).toBe(false);
    });

    it('does not close from a click elsewhere in the toast', async () => {
      const el = withClose();
      await el.updateComplete;
      (el.querySelector('void-toast-description') as HTMLElement).click();
      expect(document.body.contains(el)).toBe(true);
      el.remove();
    });

    it('close() closes it too', async () => {
      const el = withClose();
      await el.updateComplete;
      el.close();
      expect(document.body.contains(el)).toBe(false);
    });

    it('moves focus to the next focusable element on the page when the closed toast held it', async () => {
      const before = document.createElement('button');
      document.body.prepend(before);
      const container = document.createElement('void-toast-container');
      document.body.append(container);
      const after = document.createElement('button');
      document.body.append(after);
      const el = document.createElement('void-toast') as VoidToast;
      el.innerHTML =
        '<void-toast-description>Saved</void-toast-description><void-toast-close><button type="button" aria-label="Dismiss">x</button></void-toast-close>';
      container.append(el);
      await el.updateComplete;
      const button = el.querySelector('button') as HTMLButtonElement;
      button.focus();
      button.click();
      expect(document.activeElement).toBe(after);
      before.remove();
      container.remove();
      after.remove();
    });

    it('moves focus to the next toast, then the one before, then back to the control the user came from', async () => {
      document.body.innerHTML =
        '<button id="from">Save</button><button id="last">Last</button><void-toast-container>' +
        ['a', 'b', 'c'].map(id => `<void-toast id="${id}" duration="0"><void-toast-description>x</void-toast-description><void-toast-close><button type="button">x</button></void-toast-close></void-toast>`).join('') +
        '</void-toast-container>';
      const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id} button`)!;
      const from = document.getElementById('from')!;
      from.focus();
      button('b').dispatchEvent(new Event('pointerdown', { bubbles: true }));
      const [a, b, c] = ['a', 'b', 'c'].map(button);
      b.focus();
      b.click();
      expect(document.activeElement).toBe(c);
      c.click();
      expect(document.activeElement).toBe(a);
      // Replaced meanwhile, as a morph does: the element with the same id takes its place.
      const again = from.cloneNode(true) as HTMLElement;
      from.replaceWith(again);
      a.click();
      expect(document.activeElement).toBe(again);
      document.body.innerHTML = '';
    });
  });

  describe('close-on-right-click', () => {
    const CLOSE = '<void-toast-close><button type="button" aria-label="Dismiss">x</button></void-toast-close>';
    const make = async (html = CLOSE, on = true) => {
      const el = document.createElement('void-toast') as VoidToast;
      el.duration = 0;
      el.closeOnRightClick = on;
      el.innerHTML = `<void-toast-description>Saved</void-toast-description>${html}`;
      document.body.append(el);
      await el.updateComplete;
      const reasons: string[] = [];
      el.addEventListener('void-close', e => reasons.push((e as CustomEvent).detail.reason));
      return { el, reasons };
    };
    const rightClick = (target: Element) => {
      const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, button: 2 });
      target.dispatchEvent(e);
      return e;
    };
    const press = (target: Element) => {
      const e = new MouseEvent('pointerdown', { bubbles: true, composed: true, button: 2 });
      target.dispatchEvent(e);
    };
    const select = (node: Node | null) => {
      const selection = { isCollapsed: !node, anchorNode: node, focusNode: node };
      vi.spyOn(document, 'getSelection').mockReturnValue(selection as unknown as Selection);
    };
    const text = (el: Element) => el.querySelector('void-toast-description')!;
    afterEach(() => {
      vi.restoreAllMocks();
      document.querySelectorAll('void-toast').forEach(t => t.remove());
    });

    it('is off by default, and reflects', async () => {
      const { el, reasons } = await make(CLOSE, false);
      expect(el.hasAttribute('close-on-right-click')).toBe(false);
      expect(rightClick(text(el)).defaultPrevented).toBe(false);
      expect(reasons).toEqual([]);
      expect(el.isConnected).toBe(true);
      el.closeOnRightClick = true;
      await el.updateComplete;
      expect(el.hasAttribute('close-on-right-click')).toBe(true);
    });

    it('closes with reason context-menu, on the text and on the close part, and prevents the menu', async () => {
      for (const target of ['void-toast-description', 'void-toast-close button']) {
        const { el, reasons } = await make();
        expect(rightClick(el.querySelector(target)!).defaultPrevented).toBe(true);
        expect(reasons).toEqual(['context-menu']);
        expect(el.isConnected).toBe(false);
      }
    });

    it('a cancelled close keeps the toast, and the menu stays shut', async () => {
      const { el } = await make();
      el.addEventListener('void-close', e => e.preventDefault());
      expect(rightClick(text(el)).defaultPrevented).toBe(true);
      expect(el.isConnected).toBe(true);
    });

    it('does nothing without a close part, or while its control is disabled', async () => {
      for (const html of ['', CLOSE.replace('<button', '<button disabled')]) {
        const { el, reasons } = await make(html);
        expect(rightClick(text(el)).defaultPrevented).toBe(false);
        expect(reasons).toEqual([]);
        expect(el.isConnected).toBe(true);
      }
    });

    it('does nothing for an event something else handled', async () => {
      const { el, reasons } = await make();
      text(el).addEventListener('contextmenu', e => e.preventDefault());
      rightClick(text(el));
      expect(reasons).toEqual([]);
    });

    it('leaves the menu of the other controls in the toast alone', async () => {
      const { el, reasons } = await make(`<void-toast-actions><a href="/x"><b>Open</b></a><button type="button">Undo</button><input></void-toast-actions>${CLOSE}`);
      for (const target of ['b', 'void-toast-actions button', 'input']) {
        expect(rightClick(el.querySelector(target)!).defaultPrevented).toBe(false);
      }
      expect(reasons).toEqual([]);
      rightClick(el.querySelector('void-toast-actions')!);
      expect(reasons).toEqual(['context-menu']);
    });

    it('leaves the menu alone while text of the toast is selected, not text elsewhere', async () => {
      const { el, reasons } = await make();
      select(text(el).firstChild);
      expect(rightClick(text(el)).defaultPrevented).toBe(false);
      expect(reasons).toEqual([]);
      select(document.body);
      rightClick(text(el));
      expect(reasons).toEqual(['context-menu']);
    });

    it('closes when only the press itself selected the word under it (macOS, Android)', async () => {
      const { el, reasons } = await make();
      select(null);
      press(text(el));
      select(text(el).firstChild);
      expect(rightClick(text(el)).defaultPrevented).toBe(true);
      expect(reasons).toEqual(['context-menu']);
    });

    it('is an option of toast()', () => {
      expect(VoidToastContainer.show({ description: 'a', duration: 0 }).closeOnRightClick).toBe(false);
      expect(VoidToastContainer.show({ description: 'a', duration: 0, closeOnRightClick: true }).closeOnRightClick).toBe(true);
      document.querySelector('void-toast-container')!.remove();
    });
  });

  describe('auto-dismiss', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it('removes itself after duration', async () => {
      const el = document.createElement('void-toast') as VoidToast;
      el.duration = 1000;
      document.body.appendChild(el);
      await el.updateComplete;
      expect(document.body.contains(el)).toBe(true);
      vi.advanceTimersByTime(1000);
      expect(document.body.contains(el)).toBe(false);
    });

    it('does not auto-dismiss when duration is 0', async () => {
      const el = document.createElement('void-toast') as VoidToast;
      el.duration = 0;
      document.body.appendChild(el);
      await el.updateComplete;
      expect(document.body.contains(el)).toBe(true);
      vi.advanceTimersByTime(10000);
      expect(document.body.contains(el)).toBe(true);
      el.remove();
    });
  });

  describe('Light DOM', () => {
    it('createRenderRoot returns the element itself', () => {
      const el = document.createElement('void-toast') as VoidToast;
      expect(el.createRenderRoot()).toBe(el);
    });
  });
});

describe('VoidToastContainer', () => {
  afterEach(() => {
    document.querySelectorAll('void-toast-container').forEach(el => el.remove());
  });

  it('extends VoidElement', () => {
    expect(Object.getPrototypeOf(VoidToastContainer)).toBe(VoidElement);
  });

  it('registers as void-toast-container custom element', () => {
    expect(customElements.get('void-toast-container')).toBe(VoidToastContainer);
  });

  describe('default properties', () => {
    let el: VoidToastContainer;
    beforeEach(() => { el = document.createElement('void-toast-container') as VoidToastContainer; });
    it('defaults placement to "bottom-right"', () => { expect(el.placement).toBe('bottom-right'); });
  });

  describe('attribute reflection', () => {
    it('reflects placement to attribute', async () => {
      const el = document.createElement('void-toast-container') as VoidToastContainer;
      document.body.appendChild(el);
      el.placement = 'top-left';
      await el.updateComplete;
      expect(el.getAttribute('placement')).toBe('top-left');
    });
  });

  describe('ARIA', () => {
    it('sets role="region" when connected', () => {
      const el = document.createElement('void-toast-container') as VoidToastContainer;
      document.body.appendChild(el);
      expect(el.getAttribute('role')).toBe('region');
    });

    it('sets aria-label="Notifications" when connected', () => {
      const el = document.createElement('void-toast-container') as VoidToastContainer;
      document.body.appendChild(el);
      expect(el.getAttribute('aria-label')).toBe('Notifications');
    });

    it('is not itself live, and holds a polite and an assertive announcer from connection', () => {
      const el = document.createElement('void-toast-container') as VoidToastContainer;
      document.body.appendChild(el);
      expect(el.hasAttribute('aria-live')).toBe(false);
      const polite = el.shadowRoot!.querySelector('[data-void-announcer=polite]')!;
      const assertive = el.shadowRoot!.querySelector('[data-void-announcer=assertive]')!;
      expect([polite.getAttribute('role'), polite.getAttribute('aria-live'), polite.getAttribute('aria-atomic')]).toEqual(['status', 'polite', 'false']);
      expect([assertive.getAttribute('role'), assertive.getAttribute('aria-live'), assertive.getAttribute('aria-atomic')]).toEqual(['alert', 'assertive', 'false']);
    });

    it('writes a toast into the matching announcer after a delay, title then description', async () => {
      vi.useFakeTimers();
      try {
        const el = document.createElement('void-toast-container') as VoidToastContainer;
        document.body.appendChild(el);
        const polite = el.shadowRoot!.querySelector('[data-void-announcer=polite]')!;
        const assertive = el.shadowRoot!.querySelector('[data-void-announcer=assertive]')!;
        const ok = document.createElement('void-toast') as VoidToast;
        ok.duration = 0;
        ok.innerHTML = '<void-toast-title>Saved</void-toast-title><void-toast-description>All done</void-toast-description>';
        el.appendChild(ok);
        await vi.advanceTimersByTimeAsync(0);
        expect(polite.textContent).toBe('');
        await vi.advanceTimersByTimeAsync(400);
        expect(polite.textContent).toBe('Saved. All done');
        expect(assertive.textContent).toBe('');
        const bad = document.createElement('void-toast') as VoidToast;
        bad.color = 'error';
        bad.duration = 0;
        bad.innerHTML = '<void-toast-description>Failed</void-toast-description>';
        el.appendChild(bad);
        await vi.advanceTimersByTimeAsync(400);
        expect(assertive.textContent).toBe('Failed');
      } finally {
        vi.useRealTimers();
        document.querySelectorAll('void-toast-container').forEach(c => c.remove());
      }
    });

    it('speaks every toast that is still there, in order, each as an element of its own that goes after a while', async () => {
      vi.useFakeTimers();
      try {
        const el = document.createElement('void-toast-container') as VoidToastContainer;
        document.body.appendChild(el);
        const polite = el.shadowRoot!.querySelector('[data-void-announcer=polite]')!;
        const texts = () => Array.from(polite.children, c => c.textContent);
        const add = (text: string) => {
          const t = document.createElement('void-toast') as VoidToast;
          t.duration = 0;
          t.innerHTML = `<void-toast-description>${text}</void-toast-description>`;
          el.appendChild(t);
          return t;
        };
        add('One');
        const gone = add('Gone');
        await vi.advanceTimersByTimeAsync(100);
        add('Two');
        gone.remove();
        await vi.advanceTimersByTimeAsync(100);
        expect(texts()).toEqual(['One', 'Two']);
        const first = polite.firstElementChild;
        add('Two');
        await vi.advanceTimersByTimeAsync(200);
        expect(texts()).toEqual(['One', 'Two', 'Two']);
        expect(polite.firstElementChild).toBe(first);
        await vi.advanceTimersByTimeAsync(5000);
        expect(texts()).toEqual([]);
        expect(polite.isConnected).toBe(true);
        add('Late');
        await vi.advanceTimersByTimeAsync(10);
        el.remove();
        await vi.advanceTimersByTimeAsync(400);
        expect(texts()).toEqual([]);
      } finally {
        vi.useRealTimers();
        document.querySelectorAll('void-toast-container').forEach(c => c.remove());
      }
    });
  });

  describe('VoidToastContainer.show()', () => {
    it('creates a toast and appends it to container', () => {
      const toast = VoidToastContainer.show({ description: 'Test message' });
      const container = document.querySelector('void-toast-container');
      expect(container).not.toBeNull();
      expect(container!.contains(toast)).toBe(true);
    });

    it('returns the VoidToast element', () => {
      const toast = VoidToastContainer.show({ description: 'Test' });
      expect(toast).toBeInstanceOf(VoidToast);
    });

    it('toast has correct message', () => {
      const toast = VoidToastContainer.show({ description: 'Hello World' });
      expect(toast.querySelector(':scope > void-toast-description')!.textContent).toBe('Hello World');
    });

    it('creates container if none exists in document', () => {
      expect(document.querySelector('void-toast-container')).toBeNull();
      VoidToastContainer.show({ description: 'Test' });
      expect(document.querySelector('void-toast-container')).not.toBeNull();
    });

    it('uses existing container if one exists', () => {
      const existing = document.createElement('void-toast-container') as VoidToastContainer;
      document.body.appendChild(existing);
      VoidToastContainer.show({ description: 'Test' });
      const containers = document.querySelectorAll('void-toast-container');
      expect(containers.length).toBe(1);
      expect(containers[0]).toBe(existing);
    });

    it('sets color on toast', () => {
      const toast = VoidToastContainer.show({ description: 'Test', color: 'error' });
      expect(toast.color).toBe('error');
    });

    it('writes a title part when provided', () => {
      const toast = VoidToastContainer.show({ description: 'Test', title: 'Error' });
      expect(toast.querySelector(':scope > void-toast-title')!.textContent).toBe('Error');
    });
  });
});

describe('VoidToast roles and timer pausing', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.querySelectorAll('void-toast').forEach(t => t.remove());
  });

  async function make(color: VoidToast['color'] = 'default', duration = 1000) {
    const el = document.createElement('void-toast') as VoidToast;
    el.color = color;
    el.duration = duration;
    el.innerHTML = '<void-toast-description>x</void-toast-description><void-toast-close><button type="button" aria-label="Dismiss">x</button></void-toast-close>';
    document.body.appendChild(el);
    await el.updateComplete;
    return el;
  }

  it.each(['error', 'warning', 'default', 'success', 'info'] as const)('color=%s is a plain group, never a live region', async (color) => {
    const el = await make(color, 0);
    expect(el.getAttribute('role')).toBe('group');
    el.color = color === 'error' ? 'success' : 'error';
    await el.updateComplete;
    expect(el.getAttribute('role')).toBe('group');
  });

  it('pauses the dismiss timer on hover and resumes with the remaining time on leave', async () => {
    vi.useFakeTimers();
    const el = await make();
    vi.advanceTimersByTime(600);
    el.dispatchEvent(new MouseEvent('mouseenter'));
    vi.advanceTimersByTime(10000);
    expect(el.isConnected).toBe(true);
    el.dispatchEvent(new MouseEvent('mouseleave'));
    vi.advanceTimersByTime(399);
    expect(el.isConnected).toBe(true);
    vi.advanceTimersByTime(1);
    expect(el.isConnected).toBe(false);
  });

  it('pauses on focus within and resumes on focus leaving', async () => {
    vi.useFakeTimers();
    const el = await make();
    const btn = el.querySelector('button') as HTMLButtonElement;
    btn.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    vi.advanceTimersByTime(10000);
    expect(el.isConnected).toBe(true);
    btn.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    vi.advanceTimersByTime(1000);
    expect(el.isConnected).toBe(false);
  });

  it('stays paused while still hovered after focus leaves', async () => {
    vi.useFakeTimers();
    const el = await make();
    el.dispatchEvent(new MouseEvent('mouseenter'));
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    vi.advanceTimersByTime(10000);
    expect(el.isConnected).toBe(true);
  });

  it('does not start a timer on hover leave when duration is 0', async () => {
    vi.useFakeTimers();
    const el = await make('default', 0);
    el.dispatchEvent(new MouseEvent('mouseenter'));
    el.dispatchEvent(new MouseEvent('mouseleave'));
    vi.advanceTimersByTime(100000);
    expect(el.isConnected).toBe(true);
  });
});

describe('toast() helper', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('shows a toast through the page container, creating one when missing', async () => {
    const { toast } = await import('../../src/components/toast.js');
    const t = toast({ description: 'Saved', color: 'caution', dismissable: false });
    expect(t).toBeInstanceOf(VoidToast);
    expect(t.parentElement?.tagName).toBe('VOID-TOAST-CONTAINER');
    expect(t.color).toBe('caution');
  });

  it('builds the parts an author would write, in order', async () => {
    const { toast } = await import('../../src/components/toast.js');
    const onClick = vi.fn();
    const t = toast({ title: 'Saved', description: 'Your changes were saved.', actions: [{ label: 'Undo', onClick }], duration: 0 });
    expect(Array.from(t.children).map(c => c.localName)).toEqual([
      'void-toast-title', 'void-toast-description', 'void-toast-actions', 'void-toast-close',
    ]);
    expect(t.querySelector('void-toast-title')!.textContent).toBe('Saved');
    expect(t.querySelector('void-toast-description')!.textContent).toBe('Your changes were saved.');
    const undo = t.querySelector('void-toast-actions > void-button') as HTMLElement;
    expect(undo.textContent).toBe('Undo');
    undo.click();
    expect(onClick).toHaveBeenCalledOnce();
    expect(onClick.mock.calls[0]![1]).toBe(t);
    expect(t.isConnected).toBe(true);
    const close = t.querySelector('void-toast-close > button') as HTMLButtonElement;
    expect(close.getAttribute('aria-label')).toBe('Dismiss');
    close.click();
    expect(t.isConnected).toBe(false);
  });

  it('writes text as text, never as markup', async () => {
    const { toast } = await import('../../src/components/toast.js');
    const t = toast({ title: '<b>x</b>', description: '<img src=x onerror=alert(1)>', duration: 0 });
    expect(t.querySelector('b, img')).toBeNull();
    expect(t.querySelector('void-toast-description')!.textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('leaves out the close part with dismissable: false and the title and actions when not given', async () => {
    const { toast } = await import('../../src/components/toast.js');
    const t = toast({ description: 'Hi', dismissable: false, duration: 0 });
    expect(Array.from(t.children).map(c => c.localName)).toEqual(['void-toast-description']);
  });

  it('accepts placement="inline" on the container', async () => {
    document.body.innerHTML = '<void-toast-container placement="inline"></void-toast-container>';
    const c = document.body.firstElementChild as VoidToastContainer;
    await c.updateComplete;
    expect(c.placement).toBe('inline');
  });
});
