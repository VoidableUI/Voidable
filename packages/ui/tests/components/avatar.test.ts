// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidAvatar } from '../../src/components/avatar.js';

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
});
