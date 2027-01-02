// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidButton } from '../../src/components/button.js';

// VoidButton self-registers with a guard; ensure it's defined before tests run.
const TAG = 'void-button';

function createElement(): VoidButton {
  return document.createElement(TAG) as VoidButton;
}

describe('VoidButton', () => {
  describe('class', () => {
    it('extends VoidElement', () => {
      expect(Object.getPrototypeOf(VoidButton)).toBe(VoidElement);
    });

    it('is registered as void-button', () => {
      expect(customElements.get(TAG)).toBe(VoidButton);
    });
  });

  describe('default property values', () => {
    let el: VoidButton;

    beforeEach(() => {
      el = createElement();
    });

    it('variant defaults to outline', () => {
      expect(el.variant).toBe('outline');
    });

    it('color defaults to default', () => {
      expect(el.color).toBe('default');
    });

    it('disabled defaults to false', () => {
      expect(el.disabled).toBe(false);
    });

    it('type defaults to button', () => {
      expect(el.type).toBe('button');
    });

    it('size defaults to md', () => {
      expect(el.size).toBe('md');
    });
  });

  describe('attribute reflection', () => {
    let el: VoidButton;

    beforeEach(() => {
      el = createElement();
      document.body.appendChild(el);
    });

    it('reflects variant to attribute', async () => {
      el.variant = 'filled';
      await el.updateComplete;
      expect(el.getAttribute('variant')).toBe('filled');
    });

    it('reflects color to attribute', async () => {
      el.color = 'error';
      await el.updateComplete;
      expect(el.getAttribute('color')).toBe('error');
    });

    it('reflects disabled to attribute', async () => {
      el.disabled = true;
      await el.updateComplete;
      expect(el.hasAttribute('disabled')).toBe(true);
    });

    it('removes disabled attribute when set to false', async () => {
      el.disabled = true;
      await el.updateComplete;
      el.disabled = false;
      await el.updateComplete;
      expect(el.hasAttribute('disabled')).toBe(false);
    });

    it('reflects size to attribute', async () => {
      el.size = 'lg';
      await el.updateComplete;
      expect(el.getAttribute('size')).toBe('lg');
    });
  });

  describe('inverse', () => {
    const DEV_KEY = Symbol.for('voidable.dev');

    it('warns that a color has no effect, and only then', async () => {
      const dev = globalThis as Record<symbol, unknown>;
      const report = vi.fn();
      dev[DEV_KEY] = { report };
      const make = async (attrs: Record<string, string>): Promise<VoidButton> => {
        const el = createElement();
        for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
        document.body.appendChild(el);
        await el.updateComplete;
        return el;
      };
      try {
        const el = await make({ variant: 'inverse', color: 'error' });
        expect(report).toHaveBeenCalledTimes(1);
        expect(report.mock.calls[0]![0]).toMatchObject({ kind: 'attribute-conflict', tag: TAG, subject: 'color' });
        report.mockClear();
        el.remove();
        const others = [await make({ variant: 'inverse' }), await make({ variant: 'inverse', color: 'default' }), await make({ variant: 'filled', color: 'error' })];
        expect(report).not.toHaveBeenCalled();
        others[2]!.variant = 'inverse';
        await others[2]!.updateComplete;
        expect(report).toHaveBeenCalledTimes(1);
        for (const other of others) other.remove();
      } finally {
        delete dev[DEV_KEY];
      }
    });
  });

  describe('ARIA and accessibility', () => {
    let el: VoidButton;

    beforeEach(() => {
      el = createElement();
      document.body.appendChild(el);
    });

    it('sets role="button" on connect', () => {
      expect(el.getAttribute('role')).toBe('button');
    });

    it('sets tabindex="0" on connect', () => {
      expect(el.getAttribute('tabindex')).toBe('0');
    });

    it('has no aria-disabled while enabled', () => {
      expect(el.hasAttribute('aria-disabled')).toBe(false);
    });

    it('removes aria-disabled again when re-enabled, rather than leaving "false"', async () => {
      el.disabled = true;
      await el.updateComplete;
      el.disabled = false;
      await el.updateComplete;
      expect(el.hasAttribute('aria-disabled')).toBe(false);
    });

    it('follows a <fieldset disabled> ancestor without being form-associated', async () => {
      const fs = document.createElement('fieldset');
      document.body.append(fs);
      fs.append(el);
      await el.updateComplete;
      expect((el.constructor as { formAssociated?: boolean }).formAssociated).toBeFalsy();
      fs.disabled = true;
      await new Promise((r) => setTimeout(r, 0));
      expect(el.getAttribute('tabindex')).toBe('-1');
      expect(el.getAttribute('aria-disabled')).toBe('true');
      fs.disabled = false;
      await new Promise((r) => setTimeout(r, 0));
      expect(el.getAttribute('tabindex')).toBe('0');
      expect(el.hasAttribute('aria-disabled')).toBe(false);
      fs.remove();
    });

    it('updates aria-disabled when disabled changes', async () => {
      el.disabled = true;
      await el.updateComplete;
      expect(el.getAttribute('aria-disabled')).toBe('true');
    });

    it('sets tabindex="-1" when disabled', async () => {
      el.disabled = true;
      await el.updateComplete;
      expect(el.getAttribute('tabindex')).toBe('-1');
    });

    it('restores tabindex="0" when re-enabled', async () => {
      el.disabled = true;
      await el.updateComplete;
      el.disabled = false;
      await el.updateComplete;
      expect(el.getAttribute('tabindex')).toBe('0');
    });
  });

  describe('icon-only (written while the only content is one icon)', () => {
    const ICON = '<svg viewBox="0 0 16 16"></svg>';
    const mount = (html: string): VoidButton => {
      document.body.innerHTML = `<void-button aria-label="Reply">${html}</void-button>`;
      return document.body.firstElementChild as VoidButton;
    };
    const settle = () => new Promise((r) => setTimeout(r, 0));

    it.each([
      ['an svg', ICON, true],
      ['an <i>', '<i></i>', true],
      ['an svg with whitespace and a comment around it', `\n  ${ICON}<!-- x -->\n`, true],
      ['an svg and bare text', `${ICON}Reply`, false],
      ['bare text and an svg', `Reply ${ICON}`, false],
      ['an svg and an element', `${ICON}<span>Reply</span>`, false],
      ['text', 'Reply', false],
      ['nothing', '', false],
      ['a link', '<a href="#x">Reply</a>', false],
    ])('%s', async (_name, html, expected) => {
      const el = mount(html);
      await settle(); // a parser may connect the host before its children
      expect(el.hasAttribute('icon-only')).toBe(expected);
    });

    it('follows text added, changed in place and removed', async () => {
      const el = mount(ICON);
      const text = document.createTextNode('Reply');
      el.append(text);
      await settle();
      expect(el.hasAttribute('icon-only')).toBe(false);
      text.data = '';
      await settle();
      expect(el.hasAttribute('icon-only')).toBe(true);
      text.data = 'Reply';
      await settle();
      expect(el.hasAttribute('icon-only')).toBe(false);
      text.remove();
      await settle();
      expect(el.hasAttribute('icon-only')).toBe(true);
    });

    it('survives a morph whose server markup does not carry it', async () => {
      const el = mount(ICON);
      await settle();
      el.removeAttribute('icon-only');
      await settle();
      expect(el.hasAttribute('icon-only')).toBe(true);
    });
  });

  describe('symbol-only (written while a ghost button shows no word and is not one icon)', () => {
    const ICON = '<svg viewBox="0 0 16 16"><title>Bell</title></svg>';
    const mount = (html: string, attrs = 'variant="ghost"'): VoidButton => {
      document.body.innerHTML = `<void-button aria-label="Notifications" ${attrs}>${html}</void-button>`;
      return document.body.firstElementChild as VoidButton;
    };
    const settle = () => new Promise((r) => setTimeout(r, 0));

    it.each([
      ['an icon and a count', `${ICON}<span>99+</span>`, true],
      ['an icon and a badge', `${ICON}<void-badge>12%</void-badge>`, true],
      ['a wrapped icon', `<span>${ICON}</span>`, true],
      ['two icons', `${ICON}${ICON}`, true],
      ['a sign', '\u00d7', true],
      ['an emoji', '\u{1f44d}\u{1f3fd}', true],
      ['one letter', '<span>B</span>', true],
      ['an ordinal sign', '5\u00ba', true],
      ['hidden text', '<span hidden>Save</span>\u00d7', true],
      ['one icon, which is icon-only', ICON, false],
      ['a word', 'Copy', false],
      ['a word of two letters', 'Go', false],
      ['a word in a link', '<a href="#x">Open</a>', false],
      ['a word deep down', '<span><b>Copy</b></span>', false],
      ['a word in two text nodes', 'O<!-- -->k', false],
      ['letters with combining marks', 'e\u0301a\u0300', false],
      ['a Han character', '\u958b', false],
      ['a Cyrillic word', '\u0414\u0430', false],
    ])('%s', async (_name, html, expected) => {
      const el = mount(html);
      await settle();
      expect(el.hasAttribute('symbol-only')).toBe(expected);
    });

    it('is not written on another variant, and follows the variant', async () => {
      const el = mount('\u00d7', '');
      await settle();
      expect(el.hasAttribute('symbol-only')).toBe(false);
      el.variant = 'ghost';
      await el.updateComplete;
      expect(el.hasAttribute('symbol-only')).toBe(true);
      el.variant = 'filled';
      await el.updateComplete;
      expect(el.hasAttribute('symbol-only')).toBe(false);
    });

    it('follows text at any depth', async () => {
      const el = mount('<a href="#x"><span>\u00d7</span> </a>');
      await settle();
      expect(el.hasAttribute('symbol-only')).toBe(true);
      el.querySelector('a')!.lastChild!.nodeValue = 'Close';
      await settle();
      expect(el.hasAttribute('symbol-only')).toBe(false);
      el.querySelector('a')!.lastChild!.nodeValue = '';
      await settle();
      expect(el.hasAttribute('symbol-only')).toBe(true);
    });
  });

  describe('data-void-wordless (icon-only or symbol-only in a bar the theme lays out)', () => {
    const ICON = '<svg viewBox="0 0 16 16"></svg>';
    const inside = async (html: string) => {
      document.body.innerHTML = html;
      const el = document.querySelector(TAG) as VoidButton;
      await el.updateComplete;
      return el;
    };
    const menu = (button: string) => `<void-dropdown-menu><void-dropdown-menu-trigger>${button}</void-dropdown-menu-trigger></void-dropdown-menu>`;
    const icon = `<void-button aria-label="More">${ICON}</void-button>`;
    const symbol = '<void-button variant="ghost" aria-label="More">⋯</void-button>';

    for (const [name, html, expected] of [
      ['a dialog', `<void-dialog-actions>${icon}</void-dialog-actions>`, true],
      ['a form in a dialog', `<void-dialog-actions><form>${icon}</form></void-dialog-actions>`, true],
      ['a menu in a drawer', `<void-drawer-actions>${menu(symbol)}</void-drawer-actions>`, true],
      ['a menu in a page head', `<void-page-head><void-actions>${menu(symbol)}</void-actions></void-page-head>`, true],
      ['a dialog, with a word', '<void-dialog-actions><void-button>Save</void-button></void-dialog-actions>', false],
      ['a list', `<void-list><void-list-item>${menu(icon)}</void-list-item></void-list>`, false],
      ['other actions', `<void-actions>${symbol}</void-actions>`, false],
    ] as [string, string, boolean][]) {
      it(`${expected ? 'written' : 'absent'} in ${name}`, async () => {
        expect((await inside(html)).hasAttribute('data-void-wordless')).toBe(expected);
      });
    }

    it('follows the content, and the place', async () => {
      const el = await inside(`<void-dialog-actions>${icon}</void-dialog-actions><p></p>`);
      el.textContent = 'More';
      await new Promise((r) => setTimeout(r));
      expect(el.hasAttribute('data-void-wordless')).toBe(false);
      el.innerHTML = ICON;
      await new Promise((r) => setTimeout(r));
      expect(el.hasAttribute('data-void-wordless')).toBe(true);
      document.querySelector('p')!.append(el);
      expect(el.hasAttribute('data-void-wordless')).toBe(false);
      document.querySelector('void-dialog-actions')!.append(el);
      expect(el.hasAttribute('data-void-wordless')).toBe(true);
    });

    it('survives a morph whose markup does not have it', async () => {
      const el = await inside(`<void-dialog-actions>${icon}</void-dialog-actions>`);
      const incoming = document.createElement('div');
      incoming.innerHTML = icon;
      el.voidBeforeMorph(incoming.firstElementChild!);
      expect(incoming.firstElementChild!.hasAttribute('data-void-wordless')).toBe(true);
    });
  });

  describe('void-click event', () => {
    let el: VoidButton;

    beforeEach(() => {
      el = createElement();
      document.body.appendChild(el);
    });

    it('dispatches void-click on click', () => {
      let fired = false;
      el.addEventListener('void-click', () => { fired = true; });
      el.click();
      expect(fired).toBe(true);
    });

    it('does not dispatch void-click when disabled', async () => {
      el.disabled = true;
      await el.updateComplete;

      let fired = false;
      el.addEventListener('void-click', () => { fired = true; });
      el.click();
      expect(fired).toBe(false);
    });

    it('void-click bubbles', () => {
      let firedOnParent = false;
      document.body.addEventListener('void-click', () => { firedOnParent = true; }, { once: true });
      el.click();
      expect(firedOnParent).toBe(true);
    });
  });

  describe('keyboard handling', () => {
    let el: VoidButton;

    beforeEach(() => {
      el = createElement();
      document.body.appendChild(el);
    });

    it('Enter key dispatches void-click', () => {
      let fired = false;
      el.addEventListener('void-click', () => { fired = true; });
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(fired).toBe(true);
    });

    it('Space key dispatches void-click', () => {
      let fired = false;
      el.addEventListener('void-click', () => { fired = true; });
      el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
      expect(fired).toBe(true);
    });

    it('Enter key does not dispatch void-click when disabled', async () => {
      el.disabled = true;
      await el.updateComplete;

      let fired = false;
      el.addEventListener('void-click', () => { fired = true; });
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(fired).toBe(false);
    });

    it('Space key does not dispatch void-click when disabled', async () => {
      el.disabled = true;
      await el.updateComplete;

      let fired = false;
      el.addEventListener('void-click', () => { fired = true; });
      el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
      expect(fired).toBe(false);
    });

    it('Enter and Space produce one real click and one void-click each', () => {
      const seen: string[] = [];
      el.addEventListener('click', () => seen.push('click'));
      el.addEventListener('void-click', () => seen.push('void-click'));
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      expect(seen.sort()).toEqual(['click', 'void-click']);
      seen.length = 0;
      el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
      expect(seen).toEqual([]);
      el.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true, cancelable: true }));
      expect(seen.sort()).toEqual(['click', 'void-click']);
    });

    it('a held Enter does not click again on repeat', () => {
      let clicks = 0;
      el.addEventListener('click', () => clicks++);
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, repeat: true }));
      expect(clicks).toBe(1);
    });

    it('a Space keyup without its keydown on the button does nothing', () => {
      let clicks = 0;
      el.addEventListener('click', () => clicks++);
      el.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
      expect(clicks).toBe(0);
    });

    it('aria-disabled stops the keyboard', () => {
      el.setAttribute('aria-disabled', 'true');
      let clicks = 0;
      el.addEventListener('click', () => clicks++);
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
      expect(clicks).toBe(0);
    });

    it('a key that lands inside the button (a native control) is left to it', () => {
      const inner = document.createElement('input');
      el.appendChild(inner);
      let clicks = 0;
      el.addEventListener('click', () => clicks++);
      inner.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(clicks).toBe(0);
    });

    it('a link button has no keyboard handling of its own: the link takes the keys', () => {
      const a = document.createElement('a');
      a.href = '#x';
      a.addEventListener('click', (e) => e.preventDefault());
      el.appendChild(a);
      const seen: string[] = [];
      el.addEventListener('click', () => seen.push('click'));
      el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(seen).toEqual([]);
    });

    it('other keys do not dispatch void-click', () => {
      let fired = false;
      el.addEventListener('void-click', () => { fired = true; });
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      expect(fired).toBe(false);
    });
  });

  describe('link button (a link or a native button as the content)', () => {
    const settle = () => new Promise<void>((r) => setTimeout(r));
    let el: VoidButton;

    function linkButton(inner = '<a href="#docs">Docs</a>'): VoidButton {
      el = createElement();
      el.innerHTML = inner;
      document.body.appendChild(el);
      return el;
    }
    const link = () => el.querySelector('a, button') as HTMLElement;

    it('is presentational: no role, no tabindex, no aria-disabled on the host', async () => {
      linkButton();
      await el.updateComplete;
      for (const a of ['role', 'tabindex', 'aria-disabled', 'aria-pressed']) expect(el.hasAttribute(a)).toBe(false);
    });

    it('leaves the link as it is while enabled', async () => {
      linkButton();
      await el.updateComplete;
      expect(link().getAttribute('href')).toBe('#docs');
      expect(link().hasAttribute('aria-disabled')).toBe(false);
      expect(link().hasAttribute('tabindex')).toBe(false);
    });

    it('treats a native button as the one control too', async () => {
      linkButton('<button type="button">Go</button>');
      await el.updateComplete;
      expect(el.hasAttribute('role')).toBe(false);
      expect(el.hasAttribute('tabindex')).toBe(false);
    });

    it('is a normal button for text, and an <a> without href is not a link', async () => {
      linkButton('<a>Not a link</a>');
      await el.updateComplete;
      expect(el.getAttribute('role')).toBe('button');
      expect(el.getAttribute('tabindex')).toBe('0');
    });

    it('becomes a link button when the link arrives after first render, and a button again when it leaves', async () => {
      el = createElement();
      el.textContent = 'Docs';
      document.body.appendChild(el);
      await el.updateComplete;
      expect(el.getAttribute('role')).toBe('button');
      el.textContent = '';
      const a = document.createElement('a');
      a.href = '#d';
      a.textContent = 'Docs';
      el.appendChild(a);
      await settle();
      expect(el.hasAttribute('role')).toBe(false);
      expect(el.hasAttribute('tabindex')).toBe(false);
      a.remove();
      await settle();
      expect(el.getAttribute('role')).toBe('button');
      expect(el.getAttribute('tabindex')).toBe('0');
    });

    it('follows an href added to a bare <a> later', async () => {
      linkButton('<a>Docs</a>');
      await el.updateComplete;
      link().setAttribute('href', '#d');
      await settle();
      expect(el.hasAttribute('role')).toBe(false);
    });

    it('disabled: the link is aria-disabled and out of the tab order, the host stays presentational', async () => {
      linkButton();
      el.disabled = true;
      await el.updateComplete;
      expect(link().getAttribute('aria-disabled')).toBe('true');
      expect(link().getAttribute('tabindex')).toBe('-1');
      for (const a of ['role', 'tabindex', 'aria-disabled']) expect(el.hasAttribute(a)).toBe(false);
    });

    it('disabled: a click on the link does not navigate or reach listeners', async () => {
      linkButton();
      el.disabled = true;
      await el.updateComplete;
      let reached = 0;
      document.addEventListener('click', () => reached++, { once: true });
      const click = new MouseEvent('click', { bubbles: true, cancelable: true });
      link().dispatchEvent(click);
      expect(click.defaultPrevented).toBe(true);
      expect(reached).toBe(0);
    });

    it('enabling again takes back exactly what disabling wrote', async () => {
      linkButton();
      el.disabled = true;
      await el.updateComplete;
      el.disabled = false;
      await el.updateComplete;
      expect(link().hasAttribute('aria-disabled')).toBe(false);
      expect(link().hasAttribute('tabindex')).toBe(false);
    });

    it('disabled leaves an aria-disabled or tabindex the author wrote alone when enabling', async () => {
      linkButton('<a href="#d" tabindex="0" aria-disabled="false">Docs</a>');
      el.disabled = true;
      await el.updateComplete;
      el.disabled = false;
      await el.updateComplete;
      expect(link().getAttribute('tabindex')).toBe('0');
      expect(link().getAttribute('aria-disabled')).toBe('false');
    });

    it('disabled disables a native button inside, and enabling restores it', async () => {
      linkButton('<button type="button">Go</button>');
      el.disabled = true;
      await el.updateComplete;
      expect((link() as HTMLButtonElement).disabled).toBe(true);
      el.disabled = false;
      await el.updateComplete;
      expect((link() as HTMLButtonElement).disabled).toBe(false);
    });

    it('a <fieldset disabled> disables the link too', async () => {
      const fs = document.createElement('fieldset');
      document.body.append(fs);
      el = createElement();
      el.innerHTML = '<a href="#d">Docs</a>';
      fs.append(el);
      fs.setAttribute('disabled', '');
      await settle();
      expect(link().getAttribute('aria-disabled')).toBe('true');
      fs.removeAttribute('disabled');
      await settle();
      expect(link().hasAttribute('aria-disabled')).toBe(false);
      fs.remove();
    });

    it('disabling a replaced link leaves nothing on the old one', async () => {
      linkButton();
      el.disabled = true;
      await el.updateComplete;
      const old = link();
      const next = document.createElement('a');
      next.href = '#n';
      old.replaceWith(next);
      await settle();
      expect(old.hasAttribute('aria-disabled')).toBe(false);
      expect(next.getAttribute('aria-disabled')).toBe('true');
    });
  });

  describe('author aria-disabled (disabled but focusable, with a reason)', () => {
    const settle = () => new Promise<void>((r) => setTimeout(r));
    let el: VoidButton;

    function mount(attrs: string, inner = 'Save', wrap?: HTMLElement): VoidButton {
      const host = document.createElement('div');
      host.innerHTML = `<void-button ${attrs}>${inner}</void-button>`;
      el = host.firstElementChild as VoidButton;
      (wrap ?? document.body).append(host);
      return el;
    }

    it('keeps the attribute, role and the tab stop', async () => {
      mount('aria-disabled="true" aria-describedby="why"');
      await el.updateComplete;
      expect(el.getAttribute('aria-disabled')).toBe('true');
      expect(el.getAttribute('role')).toBe('button');
      expect(el.getAttribute('tabindex')).toBe('0');
      expect(el.getAttribute('aria-describedby')).toBe('why');
    });

    it('does nothing on click, Enter or Space', async () => {
      mount('aria-disabled="true"');
      await el.updateComplete;
      let clicks = 0;
      let voidClicks = 0;
      document.addEventListener('click', () => clicks++);
      el.addEventListener('void-click', () => voidClicks++);
      el.click();
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
      expect(clicks).toBe(0);
      expect(voidClicks).toBe(0);
    });

    it('does not submit or reset a form', async () => {
      const form = document.createElement('form');
      document.body.append(form);
      let submits = 0;
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        submits++;
      });
      const input = document.createElement('input');
      input.defaultValue = 'a';
      form.append(input);
      mount('type="submit" aria-disabled="true"', 'Send', form);
      const reset = mount('type="reset" aria-disabled="true"', 'Reset', form);
      await reset.updateComplete;
      input.value = 'b';
      form.querySelectorAll('void-button').forEach((b) => (b as HTMLElement).click());
      expect(submits).toBe(0);
      expect(input.value).toBe('b');
    });

    it('works again when aria-disabled is removed, and the button never wrote or removed it itself', async () => {
      mount('aria-disabled="true"');
      await el.updateComplete;
      el.removeAttribute('aria-disabled');
      await settle();
      expect(el.hasAttribute('aria-disabled')).toBe(false);
      let voidClicks = 0;
      el.addEventListener('void-click', () => voidClicks++);
      el.click();
      expect(voidClicks).toBe(1);
    });

    it('is blocked when aria-disabled is added later', async () => {
      mount('');
      await el.updateComplete;
      el.setAttribute('aria-disabled', 'true');
      await settle();
      let voidClicks = 0;
      el.addEventListener('void-click', () => voidClicks++);
      el.click();
      expect(voidClicks).toBe(0);
      expect(el.getAttribute('tabindex')).toBe('0');
    });

    it('real disabled keeps its meaning (leaves the tab order) and leaves the author attribute in place when enabled', async () => {
      mount('aria-disabled="true"');
      await el.updateComplete;
      el.disabled = true;
      await el.updateComplete;
      expect(el.getAttribute('tabindex')).toBe('-1');
      expect(el.getAttribute('aria-disabled')).toBe('true');
      el.disabled = false;
      await el.updateComplete;
      expect(el.getAttribute('tabindex')).toBe('0');
      expect(el.getAttribute('aria-disabled')).toBe('true');
    });

    it('real disabled still writes and then removes its own aria-disabled', async () => {
      mount('');
      el.disabled = true;
      await el.updateComplete;
      expect(el.getAttribute('aria-disabled')).toBe('true');
      el.disabled = false;
      await el.updateComplete;
      expect(el.hasAttribute('aria-disabled')).toBe(false);
    });

    describe('link button', () => {
      const link = () => el.querySelector('a, button') as HTMLElement;

      it('keeps the link in the tab order, marks it aria-disabled and blocks navigation', async () => {
        mount('aria-disabled="true"', '<a href="#docs">Docs</a>');
        await el.updateComplete;
        await settle();
        expect(link().getAttribute('aria-disabled')).toBe('true');
        expect(link().hasAttribute('tabindex')).toBe(false);
        expect(el.hasAttribute('role')).toBe(false);
        expect(el.hasAttribute('tabindex')).toBe(false);
        let reached = 0;
        document.addEventListener('click', () => reached++, { once: true });
        const click = new MouseEvent('click', { bubbles: true, cancelable: true });
        link().dispatchEvent(click);
        expect(click.defaultPrevented).toBe(true);
        expect(reached).toBe(0);
      });

      it('passes aria-describedby on to the control, and takes everything back when removed', async () => {
        mount('aria-disabled="true" aria-describedby="why"', '<a href="#docs">Docs</a>');
        await el.updateComplete;
        await settle();
        expect(link().getAttribute('aria-describedby')).toBe('why');
        el.setAttribute('aria-describedby', 'other');
        await settle();
        expect(link().getAttribute('aria-describedby')).toBe('other');
        el.removeAttribute('aria-disabled');
        await settle();
        expect(link().hasAttribute('aria-disabled')).toBe(false);
        expect(link().hasAttribute('aria-describedby')).toBe(false);
      });

      it('a native button inside stays enabled (focusable) but aria-disabled, and does not submit', async () => {
        const form = document.createElement('form');
        document.body.append(form);
        let submits = 0;
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          submits++;
        });
        mount('aria-disabled="true"', '<button type="submit">Send</button>', form);
        await el.updateComplete;
        await settle();
        const button = link() as HTMLButtonElement;
        expect(button.disabled).toBe(false);
        expect(button.getAttribute('aria-disabled')).toBe('true');
        button.click();
        expect(submits).toBe(0);
        el.removeAttribute('aria-disabled');
        await settle();
        button.click();
        expect(submits).toBe(1);
      });

      it('real disabled on top of aria-disabled disables the control, and going back keeps it aria-disabled', async () => {
        mount('aria-disabled="true"', '<button>Go</button>');
        await el.updateComplete;
        await settle();
        el.disabled = true;
        await el.updateComplete;
        expect((link() as HTMLButtonElement).disabled).toBe(true);
        el.disabled = false;
        await el.updateComplete;
        expect((link() as HTMLButtonElement).disabled).toBe(false);
        expect(link().getAttribute('aria-disabled')).toBe('true');
      });
    });
  });

  describe('form association', () => {
    it('resets the form when type="reset" and clicked', () => {
      const form = document.createElement('form');
      const input = document.createElement('input');
      input.name = 'field';
      input.defaultValue = 'initial';
      form.appendChild(input);

      const el = createElement();
      el.type = 'reset';
      form.appendChild(el);
      document.body.appendChild(form);

      input.value = 'changed';
      el.click();
      // After reset, value returns to the element's defaultValue.
      expect(input.value).toBe('initial');
    });
  });
});
