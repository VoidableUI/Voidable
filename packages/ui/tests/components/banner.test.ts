// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidBanner } from '../../src/components/banner.js';

describe('VoidBanner', () => {
  it('extends VoidElement', () => {
    expect(Object.getPrototypeOf(VoidBanner)).toBe(VoidElement);
  });

  it('registers as void-banner custom element', () => {
    expect(customElements.get('void-banner')).toBe(VoidBanner);
  });

  describe('default properties', () => {
    let el: VoidBanner;

    beforeEach(() => {
      el = document.createElement('void-banner') as VoidBanner;
    });

    it('defaults color to "default"', () => {
      expect(el.color).toBe('default');
    });

    it('defaults variant to "subtle"', () => {
      expect(el.variant).toBe('subtle');
    });
  });

  describe('ARIA', () => {
    it('is never role=banner: alert for error and warning, status otherwise, and keeps one the author wrote', async () => {
      const el = document.createElement('void-banner') as VoidBanner;
      document.body.appendChild(el);
      expect(el.getAttribute('role')).toBe('status');
      el.color = 'error';
      await el.updateComplete;
      expect(el.getAttribute('role')).toBe('alert');
      el.color = 'info';
      await el.updateComplete;
      expect(el.getAttribute('role')).toBe('status');
      el.remove();
      const own = document.createElement('void-banner') as VoidBanner;
      own.setAttribute('role', 'region');
      own.color = 'error';
      document.body.appendChild(own);
      await own.updateComplete;
      expect(own.getAttribute('role')).toBe('region');
      own.remove();
    });
  });

  describe('close part', () => {
    let el: VoidBanner;

    beforeEach(async () => {
      el = document.createElement('void-banner') as VoidBanner;
      el.innerHTML =
        '<void-banner-description>Maintenance</void-banner-description><void-banner-close><button type="button" aria-label="Dismiss">x</button></void-banner-close>';
      document.body.appendChild(el);
      await el.updateComplete;
    });

    afterEach(() => {
      el.remove();
    });

    it('writes nothing of its own; the author\'s two parts are the only children', () => {
      expect(Array.from(el.children).map(c => c.localName)).toEqual(['void-banner-description', 'void-banner-close']);
      expect(el.querySelectorAll('button').length).toBe(1);
    });

    it('dispatches void-close when the control in the close part is pressed', async () => {
      const events: Event[] = [];
      el.addEventListener('void-close', (e) => events.push(e));
      (el.querySelector('void-banner-close button') as HTMLButtonElement).click();
      expect(events).toHaveLength(1);
      expect(events[0].bubbles).toBe(false);
      expect((events[0] as CustomEvent).detail).toEqual({ reason: 'close-button' });
    });

    it('stays when a listener cancels void-close', async () => {
      el.addEventListener('void-close', (e) => e.preventDefault(), { once: true });
      (el.querySelector('void-banner-close button') as HTMLButtonElement).click();
      expect(el.isConnected).toBe(true);
    });

    it('removes itself from the DOM when closed', async () => {
      (el.querySelector('void-banner-close button') as HTMLButtonElement).click();
      expect(document.body.contains(el)).toBe(false);
    });

    it('moves focus to the next focusable element when the closed banner held it', () => {
      const after = document.createElement('button');
      document.body.append(after);
      const button = el.querySelector('button') as HTMLButtonElement;
      button.focus();
      button.click();
      expect(document.activeElement).toBe(after);
      after.remove();
    });

    it('is not dismissed by a click elsewhere', () => {
      (el.querySelector('void-banner-description') as HTMLElement).click();
      expect(document.body.contains(el)).toBe(true);
    });

    it('has no way to dismiss it without a close part', async () => {
      const plain = document.createElement('void-banner') as VoidBanner;
      plain.innerHTML = '<void-banner-description>Hi</void-banner-description>';
      document.body.appendChild(plain);
      await plain.updateComplete;
      expect(plain.querySelector('button')).toBeNull();
      plain.click();
      expect(document.body.contains(plain)).toBe(true);
      plain.remove();
    });

    it('a close part added later works', async () => {
      const late = document.createElement('void-banner') as VoidBanner;
      late.innerHTML = '<void-banner-description>Hi</void-banner-description>';
      document.body.appendChild(late);
      await late.updateComplete;
      late.insertAdjacentHTML('beforeend', '<void-banner-close><button type="button" aria-label="Dismiss">x</button></void-banner-close>');
      (late.querySelector('button') as HTMLButtonElement).click();
      expect(late.isConnected).toBe(false);
    });
  });

  describe('close-on-right-click', () => {
    const CLOSE = '<void-banner-close><button type="button" aria-label="Dismiss">x</button></void-banner-close>';
    const make = async (html = CLOSE, on = true) => {
      const el = document.createElement('void-banner') as VoidBanner;
      el.closeOnRightClick = on;
      el.innerHTML = `<void-banner-description>Saved</void-banner-description>${html}`;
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
    const text = (el: Element) => el.querySelector('void-banner-description')!;
    afterEach(() => {
      vi.restoreAllMocks();
      document.querySelectorAll('void-banner').forEach(n => n.remove());
    });

    it('is off by default, and reflects', async () => {
      expect((document.createElement('void-banner') as VoidBanner).closeOnRightClick).toBe(false);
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
      for (const target of ['void-banner-description', 'void-banner-close button']) {
        const { el, events } = await make();
        expect(rightClick(el.querySelector(target)!).defaultPrevented).toBe(true);
        expect(events.map(e => e.detail)).toEqual([{ reason: 'context-menu' }]);
        expect(events[0].bubbles).toBe(false);
        expect(events[0].cancelable).toBe(true);
        expect(el.isConnected).toBe(false);
      }
    });

    it('a cancelled void-close keeps the banner, and the menu stays shut', async () => {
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

    it('leaves the menu of a link, button or field in the banner alone', async () => {
      const { el, events } = await make(`<void-banner-actions><a href="/x"><b>Open</b></a><button type="button">Undo</button><input></void-banner-actions>${CLOSE}`);
      for (const target of ['b', 'void-banner-actions button', 'input']) {
        expect(rightClick(el.querySelector(target)!).defaultPrevented).toBe(false);
      }
      expect(events).toEqual([]);
      expect(el.isConnected).toBe(true);
    });

    it('leaves the menu alone while text of the banner is selected, not text elsewhere', async () => {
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

    it('moves focus on when the banner held it', async () => {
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
      const el = document.createElement('void-banner') as VoidBanner;
      expect(el.createRenderRoot()).toBe(el);
    });
  });
});
