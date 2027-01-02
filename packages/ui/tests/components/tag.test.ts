// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { registerMessages } from '../../src/messages.js';
import { VoidTag } from '../../src/components/tag.js';

const TAG = 'void-tag';

function createElement(): VoidTag {
  return document.createElement(TAG) as VoidTag;
}

describe('VoidTag', () => {
  describe('class', () => {
    it('extends VoidElement', () => {
      expect(Object.getPrototypeOf(VoidTag)).toBe(VoidElement);
    });

    it('is registered as void-tag', () => {
      expect(customElements.get(TAG)).toBe(VoidTag);
    });
  });

  describe('default property values', () => {
    let el: VoidTag;

    beforeEach(() => {
      el = createElement();
    });

    it('color defaults to "default"', () => {
      expect(el.color).toBe('default');
    });

    it('removable defaults to false', () => {
      expect(el.removable).toBe(false);
    });

    it('size defaults to "md"', () => {
      expect(el.size).toBe('md');
    });
  });

  describe('ARIA', () => {
    it('has no role outside a list', () => {
      const el = createElement();
      document.body.appendChild(el);
      expect(el.hasAttribute('role')).toBe(false);
    });

    it('is a listitem inside role="list" and inside void-list, and drops it when moved out', () => {
      const list = document.createElement('div');
      list.setAttribute('role', 'list');
      document.body.appendChild(list);
      const el = createElement();
      list.appendChild(el);
      expect(el.getAttribute('role')).toBe('listitem');
      document.body.appendChild(el);
      expect(el.hasAttribute('role')).toBe(false);
      const vlist = document.createElement('void-list');
      document.body.appendChild(vlist);
      vlist.appendChild(el);
      expect(el.getAttribute('role')).toBe('listitem');
    });
  });

  describe('name of the remove button', () => {
    const mount = async (markup: string) => {
      const box = document.createElement('div');
      box.innerHTML = markup;
      document.body.appendChild(box);
      const el = box.firstElementChild as VoidTag;
      await el.updateComplete;
      return el;
    };
    const name = (el: VoidTag) => el.querySelector('.void-tag-close')!.getAttribute('aria-label');
    const settle = async (el: VoidTag) => {
      await new Promise((r) => setTimeout(r));
      await el.updateComplete;
    };

    it('includes the text of the tag, on one line', async () => {
      expect(name(await mount('<void-tag removable>\n  Design <b>team</b>\n</void-tag>'))).toBe('Remove Design team');
    });

    it('is "Remove" when the tag has no text', async () => {
      expect(name(await mount('<void-tag removable></void-tag>'))).toBe('Remove');
    });

    it('reads the name of an icon and skips what is hidden', async () => {
      expect(name(await mount('<void-tag removable><i aria-hidden="true">x</i><svg aria-label="Starred"></svg></void-tag>'))).toBe('Remove Starred');
    });

    it('follows the text when it is edited in place, replaced, or changed out of the page', async () => {
      const el = await mount('<void-tag removable>Design</void-tag>');
      const text = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE) as Text;
      text.data = 'Research';
      await settle(el);
      expect(name(el)).toBe('Remove Research');
      el.textContent = 'Sales';
      await settle(el);
      expect(name(el)).toBe('Remove Sales');
      const parent = el.parentElement!;
      el.remove();
      el.textContent = 'Legal';
      parent.appendChild(el);
      await settle(el);
      expect(name(el)).toBe('Remove Legal');
    });

    it('is right when removable is set later', async () => {
      const el = await mount('<void-tag>Design</void-tag>');
      el.textContent = 'Research';
      el.removable = true;
      await el.updateComplete;
      expect(name(el)).toBe('Remove Research');
    });

    it('follows the language', async () => {
      registerMessages('xx-tag', { removeItem: ({ name }) => `${name} weg` });
      expect(name(await mount('<void-tag lang="xx-tag" removable>Design</void-tag>'))).toBe('Design weg');
    });
  });

  describe('void-remove event', () => {
    let el: VoidTag;

    beforeEach(() => {
      el = createElement();
      el.removable = true;
      document.body.appendChild(el);
    });

    it('dispatches void-remove when close button is clicked', async () => {
      await el.updateComplete;
      let fired = false;
      document.body.addEventListener('void-remove', () => { fired = true; }, { once: true });
      const btn = el.querySelector('.void-tag-close') as HTMLButtonElement;
      btn.click();
      expect(fired).toBe(true);
    });

    it('removes itself from the DOM after close click', async () => {
      await el.updateComplete;
      const btn = el.querySelector('.void-tag-close') as HTMLButtonElement;
      btn.click();
      expect(document.body.contains(el)).toBe(false);
    });

    it('fires a cancelable void-remove; preventDefault() keeps the tag connected', async () => {
      await el.updateComplete;
      let event: Event | undefined;
      el.addEventListener('void-remove', (e) => { event = e; e.preventDefault(); }, { once: true });
      (el.querySelector('.void-tag-close') as HTMLButtonElement).click();
      expect(event?.cancelable).toBe(true);
      expect(event?.bubbles).toBe(true);
      expect(el.isConnected).toBe(true);
      expect(el.querySelector('.void-tag-close')).not.toBeNull();
    });
  });

  describe('color="auto"', () => {
    const mount = (attrs: Record<string, string>, text = '') => {
      const el = createElement();
      for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
      el.textContent = text;
      document.body.appendChild(el);
      return el;
    };
    const number = (el: VoidTag) => el.getAttribute('data-void-color');
    const settle = async (el: VoidTag) => {
      await new Promise((r) => setTimeout(r));
      await el.updateComplete;
    };

    // Never change these numbers: a change gives every tag another colour, in every application.
    it.each([
      ['payload', '1'],
      ['weather', '2'],
      ['tag-42', '3'],
      ['orbit', '4'],
      ['antenna', '5'],
      ['Été', '1'],
      ['Überprüfung', '2'],
      ['Погода', '3'],
      ['天気', '3'],
      ['👩‍🚀 crew', '5'],
      ['', null],
      ['  ', null],
    ])('SameTextSameColour: %j is colour %s', (text, color) => {
      expect(number(mount({ color: 'auto' }, text))).toBe(color);
      expect(number(mount({ color: 'auto', 'color-key': text }))).toBe(color);
    });

    it('reads the text without regard to case, Unicode form and white space', () => {
      for (const text of ['Überprüfung', 'ÜBERPRÜFUNG', ' \n Überprüfung ', 'Überprüfung'.normalize('NFD')]) expect(number(mount({ color: 'auto' }, text))).toBe('2');
      expect(number(mount({ color: 'auto' }, 'ground \n  station'))).toBe(number(mount({ color: 'auto' }, 'ground station')));
    });

    it('takes color-key before the text, unless it is empty', () => {
      expect(number(mount({ color: 'auto', 'color-key': 'antenna' }, 'payload'))).toBe('5');
      expect(number(mount({ color: 'auto', 'color-key': ' ' }, 'payload'))).toBe('1');
    });

    it('follows the text, the key and the colour', async () => {
      const el = mount({ color: 'auto', removable: '' }, 'payload');
      await el.updateComplete;
      expect(number(el)).toBe('1');
      [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE)!.textContent = 'orbit';
      await settle(el);
      expect(number(el)).toBe('4');
      el.colorKey = 'weather';
      await settle(el);
      expect(number(el)).toBe('2');
      el.color = 'neutral';
      await settle(el);
      expect(number(el)).toBe(null);
    });

    it('gives no number to any other colour', async () => {
      for (const color of ['default', 'neutral', 'info']) {
        const el = mount({ color, 'color-key': 'orbit' }, 'payload');
        await el.updateComplete;
        expect(number(el)).toBe(null);
      }
    });

    it('keeps the number a server wrote until the text is there, then uses its own', async () => {
      const el = mount({ color: 'auto', 'data-void-color': '4' });
      expect(number(el)).toBe('4');
      el.textContent = 'antenna';
      await settle(el);
      expect(number(el)).toBe('5');
    });
  });
});
