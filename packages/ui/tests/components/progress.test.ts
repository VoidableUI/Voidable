// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidProgress } from '../../src/components/progress.js';

describe('VoidProgress', () => {
  it('extends VoidElement', () => {
    expect(Object.getPrototypeOf(VoidProgress)).toBe(VoidElement);
  });

  it('registers as void-progress custom element', () => {
    expect(customElements.get('void-progress')).toBe(VoidProgress);
  });

  describe('default properties', () => {
    let el: VoidProgress;

    beforeEach(() => {
      el = document.createElement('void-progress') as VoidProgress;
    });

    it('defaults value to 0', () => {
      expect(el.value).toBe(0);
    });

    it('defaults max to 100', () => {
      expect(el.max).toBe(100);
    });

    it('defaults color to "default"', () => {
      expect(el.color).toBe('default');
    });

    it('defaults size to "md"', () => {
      expect(el.size).toBe('md');
    });

    it('defaults indeterminate to false', () => {
      expect(el.indeterminate).toBe(false);
    });
  });

  describe('ARIA', () => {
    let el: VoidProgress;

    beforeEach(() => {
      el = document.createElement('void-progress') as VoidProgress;
      document.body.appendChild(el);
    });

    it('sets role="progressbar" on connect', () => {
      expect(el.getAttribute('role')).toBe('progressbar');
    });

    it('sets aria-valuemin="0" on connect', () => {
      expect(el.getAttribute('aria-valuemin')).toBe('0');
    });

    it('sets aria-valuemax from max on connect', () => {
      expect(el.getAttribute('aria-valuemax')).toBe('100');
    });

    it('sets aria-valuenow from value on connect', () => {
      expect(el.getAttribute('aria-valuenow')).toBe('0');
    });

    it('updates aria-valuenow when value changes', async () => {
      el.value = 50;
      await el.updateComplete;
      expect(el.getAttribute('aria-valuenow')).toBe('50');
    });

    it('updates aria-valuemax when max changes', async () => {
      el.max = 200;
      await el.updateComplete;
      expect(el.getAttribute('aria-valuemax')).toBe('200');
    });
  });

  describe('indeterminate', () => {
    it('removes aria-valuenow when indeterminate is set', async () => {
      const el = document.createElement('void-progress') as VoidProgress;
      document.body.appendChild(el);
      el.value = 40;
      await el.updateComplete;
      el.indeterminate = true;
      await el.updateComplete;
      expect(el.getAttribute('aria-valuenow')).toBeNull();
    });

    it('restores aria-valuenow when indeterminate is cleared', async () => {
      const el = document.createElement('void-progress') as VoidProgress;
      el.indeterminate = true;
      document.body.appendChild(el);
      el.indeterminate = false;
      el.value = 75;
      await el.updateComplete;
      expect(el.getAttribute('aria-valuenow')).toBe('75');
    });
  });

  describe('value clamping', () => {
    let el: VoidProgress;

    beforeEach(async () => {
      el = document.createElement('void-progress') as VoidProgress;
      document.body.appendChild(el);
      await el.updateComplete;
    });

    it('clamps fill width to 100% when value exceeds max', async () => {
      el.value = 150;
      await el.updateComplete;
      const fill = el.querySelector('.void-progress-fill') as HTMLElement;
      expect(fill.style.getPropertyValue('--void-progress-fill')).toBe('100%');
    });

    it('clamps fill width to 0% when value is negative', async () => {
      el.value = -10;
      await el.updateComplete;
      const fill = el.querySelector('.void-progress-fill') as HTMLElement;
      expect(fill.style.getPropertyValue('--void-progress-fill')).toBe('0%');
    });

    it('sets fill width to 50% when value is half of max', async () => {
      el.value = 50;
      await el.updateComplete;
      const fill = el.querySelector('.void-progress-fill') as HTMLElement;
      expect(fill.style.getPropertyValue('--void-progress-fill')).toBe('50%');
    });
  });
  describe('target', () => {
    let el: VoidProgress;
    const marker = () => el.querySelector('.void-progress-target') as HTMLElement | null;

    beforeEach(async () => {
      el = document.createElement('void-progress') as VoidProgress;
      document.body.appendChild(el);
      await el.updateComplete;
    });

    it('defaults to undefined and renders no marker', () => {
      expect(el.target).toBeUndefined();
      expect(marker()).toBeNull();
      expect(el.hasAttribute('target')).toBe(false);
    });

    it.each([
      ['undefined', undefined],
      ['null', null],
      ['NaN', Number.NaN],
      ['Infinity', Number.POSITIVE_INFINITY],
    ])('renders no marker and no attribute for %s', async (_name, value) => {
      el.target = 40;
      await el.updateComplete;
      el.target = value as unknown as number;
      await el.updateComplete;
      expect(marker()).toBeNull();
      expect(el.hasAttribute('target')).toBe(false);
    });

    it.each([[''], ['  ']])('reads target="%s" as no target', async (attr) => {
      el.setAttribute('target', attr);
      await el.updateComplete;
      expect(el.target).toBeUndefined();
      expect(marker()).toBeNull();
    });

    it('removes the marker when the attribute is removed', async () => {
      el.setAttribute('target', '40');
      await el.updateComplete;
      expect(marker()).not.toBeNull();
      el.removeAttribute('target');
      await el.updateComplete;
      expect(el.target).toBeUndefined();
      expect(marker()).toBeNull();
    });

    it('renders no marker while indeterminate', async () => {
      el.target = 40;
      el.indeterminate = true;
      await el.updateComplete;
      expect(marker()).toBeNull();
      el.indeterminate = false;
      await el.updateComplete;
      expect(marker()).not.toBeNull();
    });

    it('renders no marker when max is not positive', async () => {
      el.target = 40;
      el.max = 0;
      await el.updateComplete;
      expect(marker()).toBeNull();
      expect(el.querySelector('.void-progress-fill')).not.toBeNull();
    });

    it.each([
      ['0', '0%'],
      ['100', '100%'],
      ['45', '45%'],
      ['-20', '0%'],
      ['250', '100%'],
    ])('places target="%s" at %s', async (attr, percent) => {
      el.setAttribute('target', attr);
      await el.updateComplete;
      expect(marker()!.style.getPropertyValue('--_void-progress-target')).toBe(percent);
    });

    it('scales to a custom max', async () => {
      el.setAttribute('max', '200');
      el.setAttribute('target', '50');
      await el.updateComplete;
      expect(marker()!.style.getPropertyValue('--_void-progress-target')).toBe('25%');
    });

    it('is aria-hidden, a sibling of the track and leaves the ARIA values alone', async () => {
      el.value = 62;
      el.target = 45;
      await el.updateComplete;
      const m = marker()!;
      expect(m.getAttribute('aria-hidden')).toBe('true');
      expect(m.parentElement).toBe(el);
      expect(m.previousElementSibling?.classList.contains('void-progress-track')).toBe(true);
      expect(el.getAttribute('aria-valuenow')).toBe('62');
      expect(el.getAttribute('aria-valuemax')).toBe('100');
    });

    it('reflects finite numbers, including 0', async () => {
      el.target = 0;
      await el.updateComplete;
      expect(el.getAttribute('target')).toBe('0');
      el.target = 37.5;
      await el.updateComplete;
      expect(el.getAttribute('target')).toBe('37.5');
    });
  });
});
