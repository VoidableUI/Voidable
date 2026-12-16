// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import '../../src/components/image.js';
import type { VoidImage } from '../../src/components/image.js';

afterEach(() => {
  document.body.innerHTML = '';
});

const link = (el: Element): HTMLAnchorElement => el.querySelector<HTMLAnchorElement>('.void-image-viewer-download')!;

async function mount(attributes = ''): Promise<VoidImage> {
  document.body.innerHTML = `<void-image lightbox ${attributes}><img src="/a.png" width="10" height="10" alt="A"></void-image>`;
  const el = document.body.firstElementChild as VoidImage;
  el.open = true;
  await el.updateComplete;
  return el;
}

describe('VoidImage download link', () => {
  it('is the src of the image, in a new tab', async () => {
    const el = await mount();
    expect(el.downloadSrc).toBe('');
    expect(Object.fromEntries(Array.from(link(el).attributes, (a) => [a.name, a.value]))).toEqual({
      class: 'void-image-viewer-download',
      href: '/a.png',
      download: '',
      target: '_blank',
      rel: 'noopener',
      'aria-label': 'Download image',
    });
  });

  it('is download-src when set, without a new tab, and goes back when it is removed', async () => {
    const el = await mount('download-src="/a.png?save"');
    const a = link(el);
    expect([a.getAttribute('href'), a.hasAttribute('download'), a.hasAttribute('target')]).toEqual(['/a.png?save', true, false]);
    el.downloadSrc = '/a.png?save=2';
    await el.updateComplete;
    expect(el.getAttribute('download-src')).toBe('/a.png?save=2');
    expect(link(el).getAttribute('href')).toBe('/a.png?save=2');
    el.removeAttribute('download-src');
    await el.updateComplete;
    expect(link(el)).toBe(a);
    expect([a.getAttribute('href'), a.getAttribute('target')]).toEqual(['/a.png', '_blank']);
  });
});
