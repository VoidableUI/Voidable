// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidAvatar } from '../../src/components/avatar.js';
import { registerMessages } from '../../src/messages.js';
import '../../src/messages/ar.js';
import '../../src/messages/fr.js';

describe('VoidAvatar', () => {
  it('extends VoidElement', () => {
    expect(Object.getPrototypeOf(VoidAvatar)).toBe(VoidElement);
  });

  describe('default property values', () => {
    let el: VoidAvatar;

    beforeEach(() => {
      el = document.createElement('void-avatar') as VoidAvatar;
    });

    it('defaults src to empty string', () => {
      expect(el.src).toBe('');
    });

    it('defaults alt to empty string', () => {
      expect(el.alt).toBe('');
    });

    it('defaults initials to empty string', () => {
      expect(el.initials).toBe('');
    });

    it('has no size of its own, so the element it is in can give it one', async () => {
      document.body.appendChild(el);
      await el.updateComplete;
      expect(el.size).toBeUndefined();
      expect(el.hasAttribute('size')).toBe(false);
    });

    it('reflects a size that is set, md included', async () => {
      document.body.appendChild(el);
      el.size = 'md';
      await el.updateComplete;
      expect(el.getAttribute('size')).toBe('md');
    });
  });

  describe('ARIA', () => {
    it('sets role="img" when connected', () => {
      const el = document.createElement('void-avatar') as VoidAvatar;
      document.body.appendChild(el);
      expect(el.getAttribute('role')).toBe('img');
    });

    it('sets aria-label from alt when connected', () => {
      const el = document.createElement('void-avatar') as VoidAvatar;
      el.alt = 'Profile photo';
      document.body.appendChild(el);
      expect(el.getAttribute('aria-label')).toBe('Profile photo');
    });

    it('falls back to initials for aria-label when alt is empty', () => {
      const el = document.createElement('void-avatar') as VoidAvatar;
      el.initials = 'KW';
      document.body.appendChild(el);
      expect(el.getAttribute('aria-label')).toBe('KW');
    });

    it('updates aria-label when alt changes', async () => {
      const el = document.createElement('void-avatar') as VoidAvatar;
      document.body.appendChild(el);
      el.alt = 'New label';
      await el.updateComplete;
      expect(el.getAttribute('aria-label')).toBe('New label');
    });

    it('updates aria-label when initials changes', async () => {
      const el = document.createElement('void-avatar') as VoidAvatar;
      document.body.appendChild(el);
      el.initials = 'JD';
      await el.updateComplete;
      expect(el.getAttribute('aria-label')).toBe('JD');
    });
  });

  describe('status', () => {
    const mount = (html: string, lang = '') => {
      const host = document.createElement('div');
      if (lang) host.lang = lang;
      host.innerHTML = html;
      document.body.append(host);
      return host.firstElementChild as VoidAvatar;
    };

    it('says the state after the name, and follows a change', async () => {
      const el = mount('<void-avatar alt="Sam Rivera" initials="SR" status="online"></void-avatar>');
      expect(el.getAttribute('aria-label')).toBe('Sam Rivera, online');
      for (const status of ['away', 'offline'] as const) {
        el.status = status;
        await el.updateComplete;
        expect(el.getAttribute('aria-label')).toBe(`Sam Rivera, ${status}`);
        expect(el.getAttribute('status')).toBe(status);
      }
      el.alt = '';
      await el.updateComplete;
      expect(el.getAttribute('aria-label')).toBe('SR, offline');
      el.status = undefined;
      await el.updateComplete;
      expect(el.getAttribute('aria-label')).toBe('SR');
      expect(el.hasAttribute('status')).toBe(false);
    });

    it('is not a live region, so a change is not announced', () => {
      const el = mount('<void-avatar alt="Sam Rivera" status="online"></void-avatar>');
      expect(el.getAttribute('role')).toBe('img');
      expect(el.hasAttribute('aria-live')).toBe(false);
    });

    it.each(['busy', 'toString', ''])('says nothing for %j, which is not a state', (status) => {
      expect(mount(`<void-avatar alt="Sam Rivera" status="${status}"></void-avatar>`).getAttribute('aria-label')).toBe('Sam Rivera');
    });

    it('stays unnamed without a name', () => {
      expect(mount('<void-avatar status="online"></void-avatar>').getAttribute('aria-label')).toBe('');
    });

    it('says status-label in place of the built-in word, and follows a change', async () => {
      const el = mount('<void-avatar alt="Survey helper" status="online" status-label="working"></void-avatar>');
      expect(el.getAttribute('aria-label')).toBe('Survey helper, working');
      el.status = 'away';
      el.statusLabel = ' idle ';
      await el.updateComplete;
      expect(el.getAttribute('aria-label')).toBe('Survey helper, idle');
      expect(el.getAttribute('status')).toBe('away');
      for (const empty of ['', '  ', undefined, null as unknown as undefined]) {
        el.statusLabel = 'idle';
        await el.updateComplete;
        el.statusLabel = empty;
        await el.updateComplete;
        expect(el.getAttribute('aria-label')).toBe('Survey helper, away');
      }
      el.setAttribute('status-label', 'idle');
      el.removeAttribute('status-label');
      await el.updateComplete;
      expect(el.getAttribute('aria-label')).toBe('Survey helper, away');
    });

    it('puts status-label in the order of the language', () => {
      expect(mount('<void-avatar alt="مساعد" status="online" status-label="يعمل"></void-avatar>', 'ar').getAttribute('aria-label')).toBe('مساعد، يعمل');
      registerMessages('x-turned', { 'avatar.status': ({ name, status }) => `${status}: ${name}` });
      expect(mount('<void-avatar alt="Survey helper" status="online" status-label="working"></void-avatar>', 'x-turned').getAttribute('aria-label')).toBe('working: Survey helper');
    });

    it('keeps an avatar without a status-label as it was', () => {
      expect(mount('<void-avatar alt="Sam Rivera" status="online"></void-avatar>').hasAttribute('status-label')).toBe(false);
    });

    it('does nothing with a status-label without a status, and says so once', async () => {
      const KEY = Symbol.for('voidable.dev');
      const dev = globalThis as Record<symbol, unknown>;
      const before = dev[KEY];
      const report = vi.fn();
      dev[KEY] = { report };
      try {
        const el = mount('<void-avatar alt="Survey helper" status-label="working"></void-avatar>');
        await el.updateComplete;
        expect(el.getAttribute('aria-label')).toBe('Survey helper');
        expect(report.mock.calls.map(([w]) => [w.kind, w.subject])).toEqual([['attribute-conflict', 'status-label']]);
        el.status = 'online';
        await el.updateComplete;
        expect(el.getAttribute('aria-label')).toBe('Survey helper, working');
        await mount('<void-avatar alt="Survey helper" status-label=""></void-avatar>').updateComplete;
        expect(mount('<void-avatar status="online" status-label="working"></void-avatar>').getAttribute('aria-label')).toBe('');
        expect(report).toHaveBeenCalledTimes(1);
      } finally {
        dev[KEY] = before;
      }
    });

    it('is said in the language of the page, also when that changes', async () => {
      const el = mount('<void-avatar alt="Sam Rivera" status="online"></void-avatar>', 'fr');
      expect(el.getAttribute('aria-label')).toBe('Sam Rivera, en ligne');
      el.parentElement!.lang = 'en';
      await new Promise((r) => setTimeout(r));
      await el.updateComplete;
      expect(el.getAttribute('aria-label')).toBe('Sam Rivera, online');
    });
  });

  describe('initials are not accessible text', () => {
    it.each([
      ['initials only', '★王', '', '★王'],
      ['alt and initials', '王', '王小明', '王小明'],
    ])('hides the initials span and keeps the name on the host (%s)', async (_case, initials, alt, name) => {
      const el = document.createElement('void-avatar') as VoidAvatar;
      el.initials = initials;
      el.alt = alt;
      document.body.appendChild(el);
      await el.updateComplete;
      const span = el.querySelector('.void-avatar-initials');
      expect(span?.textContent).toBe(initials);
      expect(span?.getAttribute('aria-hidden')).toBe('true');
      expect(el.getAttribute('role')).toBe('img');
      expect(el.getAttribute('aria-label')).toBe(name);
      expect(el.hasAttribute('aria-hidden')).toBe(false);
    });
  });

  describe('render', () => {
    it('renders initials span when no src', async () => {
      const el = document.createElement('void-avatar') as VoidAvatar;
      el.initials = 'KW';
      document.body.appendChild(el);
      await el.updateComplete;
      const span = el.querySelector('.void-avatar-initials');
      expect(span).not.toBeNull();
      expect(span?.textContent).toBe('KW');
    });

    it('renders img element when src is provided', async () => {
      const el = document.createElement('void-avatar') as VoidAvatar;
      el.src = 'https://example.com/avatar.png';
      el.alt = 'User avatar';
      document.body.appendChild(el);
      await el.updateComplete;
      const img = el.querySelector('img');
      expect(img).not.toBeNull();
      expect(img?.getAttribute('src')).toBe('https://example.com/avatar.png');
      expect(img?.getAttribute('alt')).toBe('User avatar');
    });

    it('renders nothing when src and initials are both empty', async () => {
      const el = document.createElement('void-avatar') as VoidAvatar;
      document.body.appendChild(el);
      await el.updateComplete;
      expect(el.querySelector('img')).toBeNull();
      expect(el.querySelector('.void-avatar-initials')).toBeNull();
    });
  });

  describe('color="auto"', () => {
    const mount = (attrs: Record<string, string>) => {
      const el = document.createElement('void-avatar') as VoidAvatar;
      for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
      document.body.appendChild(el);
      return el;
    };
    const colorOf = (attrs: Record<string, string>) => mount({ color: 'auto', ...attrs }).getAttribute('data-void-color');

    // Never change these numbers: a change gives everybody another colour, in every application.
    it.each([
      ['Eva Silva', '1'],
      ['Noah Ito', '2'],
      ['Mei Chen', '3'],
      ['Bo Lind', '4'],
      ['Leo Hart', '5'],
      ['Ada Okafor', '6'],
      ['Runa Kvist', '7'],
      ['Olga Mori', '8'],
      ['José Núñez', '4'],
      ['Zoë Åström', '2'],
      ['İpek Işık', '1'],
      ['Марина Иванова', '5'],
      ['王小明', '4'],
      ['👩‍🚀 Mae', '6'],
      ['user-42', '4'],
      ['', null],
      ['  \n', null],
    ])('SameNameSameColour: %j is colour %s', (alt, color) => {
      expect(colorOf({ alt })).toBe(color);
      expect(colorOf({ initials: alt })).toBe(color);
      expect(colorOf({ 'color-key': alt })).toBe(color);
    });

    it('SameNameSameColour: spaces around it, the case and the Unicode form make no difference', () => {
      for (const alt of ['José Núñez', '  José Núñez\n', 'JOSÉ NÚÑEZ', 'José Núñez'.normalize('NFD')]) expect(colorOf({ alt })).toBe('4');
      for (const alt of ['Марина Иванова', 'МАРИНА ИВАНОВА']) expect(colorOf({ alt })).toBe('5');
    });

    it('picks from alt, and from initials when alt is empty', () => {
      expect(colorOf({ alt: 'Ada Okafor', initials: 'SR' })).toBe('6');
      expect(colorOf({ alt: ' ', initials: 'SR' })).toBe('1');
    });

    it('ColourKeyWins: two people with one name differ, and a new name keeps the colour', async () => {
      expect(colorOf({ alt: 'Ada Okafor', 'color-key': 'user-42' })).toBe('4');
      expect(colorOf({ alt: 'Ada Okafor', 'color-key': 'a' })).toBe('5');
      const el = mount({ color: 'auto', alt: 'Ada Okafor', 'color-key': 'user-42' });
      el.alt = 'Ada Silva';
      await el.updateComplete;
      expect(el.getAttribute('data-void-color')).toBe('4');
      el.colorKey = '';
      el.alt = 'Runa Kvist';
      await el.updateComplete;
      expect(el.getAttribute('data-void-color')).toBe('7');
    });

    it('NoColourWithoutTheAttribute', async () => {
      const el = mount({ alt: 'Ada Okafor', 'color-key': 'user-42' });
      expect(el.hasAttribute('data-void-color')).toBe(false);
      expect(mount({ alt: 'Ada Okafor', color: 'error' }).hasAttribute('data-void-color')).toBe(false);
      el.color = 'auto';
      await el.updateComplete;
      expect(el.getAttribute('data-void-color')).toBe('4');
      el.color = undefined;
      await el.updateComplete;
      expect(el.hasAttribute('data-void-color')).toBe(false);
    });

    it('ImageHidesTheColour, until the image fails', async () => {
      const el = mount({ color: 'auto', alt: 'Ada Okafor', initials: 'AO', src: '/ada.png' });
      expect(el.hasAttribute('data-void-color')).toBe(false);
      await el.updateComplete;
      expect(el.hasAttribute('data-void-color')).toBe(false);
      el.querySelector('img')!.dispatchEvent(new Event('error'));
      await el.updateComplete;
      expect(el.getAttribute('data-void-color')).toBe('6');
      expect(el.querySelector('.void-avatar-initials')?.textContent).toBe('AO');
    });
  });
});
