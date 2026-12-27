// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import '../../src/components/image.js';
import type { VoidImage } from '../../src/components/image.js';

afterEach(() => {
  document.body.innerHTML = '';
});

const link = (el: Element): HTMLAnchorElement => el.querySelector<HTMLAnchorElement>('.void-lightbox-viewer-download')!;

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
      class: 'void-lightbox-viewer-download',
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

describe('VoidImage header and caption', () => {
  const page = `
    <void-image id="a" lightbox-group="g">
      <img src="/a.png" width="10" height="10" alt="A">
      <void-image-header>Ada</void-image-header>
      <void-image-caption>First</void-image-caption>
    </void-image>
    <void-image id="b" lightbox-group="g">
      <void-image-caption>Second</void-image-caption>
      <img src="/b.png" width="10" height="10" alt="B">
    </void-image>`;
  const $ = (id: string): VoidImage => document.getElementById(id) as VoidImage;
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 3; i++) for (const id of ['a', 'b']) await $(id)?.updateComplete;
  };
  const press = async (name: string): Promise<void> => {
    $('a').querySelector<HTMLElement>(`.void-lightbox-viewer-${name}`)!.click();
    await settle();
  };
  /** What the open lightbox shows: header, text of the bar, caption. */
  const shown = (): (string | null)[] => {
    const part = (name: string) => {
      const slot = $('a').querySelector<HTMLElement>(`.void-lightbox-viewer-${name}`)!;
      return slot.hidden ? null : slot.textContent!.trim();
    };
    return [part('header'), part('title'), part('caption')];
  };
  const written = (id: string): string =>
    Array.from($(id).children).filter((c) => !c.hasAttribute('data-void-chrome')).map((c) => c.localName).join(' ');

  async function open(): Promise<void> {
    document.body.innerHTML = page;
    await settle();
    expect(written('a')).toBe('img void-image-header void-image-caption');
    $('a').open = true;
    await settle();
  }

  it('are moved into the lightbox while it shows their image, and back to their place', async () => {
    await open();
    const nodes = Array.from(document.querySelectorAll('void-image-header, void-image-caption'));
    expect(shown()).toEqual(['Ada', null, 'First']);
    await press('next');
    expect(shown()).toEqual([null, 'B', 'Second']);
    expect(written('a')).toBe('img void-image-header void-image-caption');
    await press('previous');
    expect(shown()).toEqual(['Ada', null, 'First']);
    $('a').open = false;
    await settle();
    expect([written('a'), written('b')]).toEqual(['img void-image-header void-image-caption', 'void-image-caption img']);
    expect(nodes.every((n) => n.isConnected)).toBe(true);
  });

  it('are found among images of their own: an <img> in a part is not the picture', async () => {
    document.body.innerHTML = '<void-image id="a" lightbox><void-image-header><img src="/face.png" alt="Face"></void-image-header><img src="/a.png" alt="A"></void-image>';
    $('a').open = true;
    await settle();
    expect($('a').querySelector('.void-lightbox-viewer-stage > img')!.getAttribute('src')).toBe('/a.png');
  });

  it('a morph finds them where the server wrote them', async () => {
    await open();
    await press('next');
    for (const id of ['a', 'b']) $(id).voidBeforeMorph();
    expect([written('a'), written('b')]).toEqual(['img void-image-header void-image-caption', 'void-image-caption img']);
    await settle();
    expect(shown()).toEqual([null, 'B', 'Second']);
  });

  it('a morph without the hook that drops the dialog loses neither image its parts', async () => {
    await open();
    await press('next');
    $('a').querySelector('.void-lightbox-viewer')!.remove();
    await new Promise((r) => setTimeout(r));
    await settle();
    expect(shown()).toEqual([null, 'B', 'Second']);
    expect(written('a')).toBe('img void-image-header void-image-caption');
  });

  it('a serialised copy of an open lightbox does not take the parts of another image', async () => {
    await open();
    await press('next');
    const html = $('a').outerHTML;
    document.body.innerHTML = html;
    await $('a').updateComplete;
    expect(document.querySelectorAll('void-image-caption')).toHaveLength(1);
    expect(document.querySelector('void-image-caption')!.textContent).toBe('First');
  });

  it('the parts of an image come back when the one it was opened from leaves the page', async () => {
    await open();
    await press('next');
    $('a').remove();
    await Promise.resolve();
    await settle();
    expect(written('b')).toBe('void-image-caption img');
  });
});

describe('VoidImage zoom', () => {
  const names = (el: Element) => Array.from(el.querySelectorAll('.void-lightbox-viewer-zoom > button'), (b) => [b.getAttribute('aria-label'), b.getAttribute('aria-disabled')]);
  /** happy-dom lays nothing out: the picture gets a size, and the stage a larger one. */
  function sized(el: Element): HTMLImageElement {
    const rect = (width: number, height: number) => () => new DOMRect(0, 0, width, height);
    const stage = el.querySelector('.void-lightbox-viewer-stage')!;
    const img = stage.querySelector('img')!;
    img.getBoundingClientRect = rect(100, 600);
    stage.getBoundingClientRect = rect(390, 600);
    return img;
  }
  const press = async (el: VoidImage, key: string) => {
    const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, composed: true });
    el.querySelector('.void-lightbox-viewer-close')!.dispatchEvent(e);
    await el.updateComplete;
    return e.defaultPrevented;
  };

  it('has three buttons, off while the picture is fitted, and writes only private properties on the picture', async () => {
    const el = await mount();
    const img = sized(el);
    expect(names(el)).toEqual([['Zoom out', 'true'], ['Fit to window', 'true'], ['Zoom in', null]]);
    el.querySelector<HTMLElement>('.void-lightbox-viewer-zoom-in')!.click();
    await el.updateComplete;
    expect(names(el)).toEqual([['Zoom out', null], ['Fit to window', null], ['Zoom in', null]]);
    expect(el.querySelector('.void-lightbox-viewer-status')!.textContent).toBe('Zoom 150%');
    expect(Array.from(img.style).every((name) => name.startsWith('--_void-zoom'))).toBe(true);
    expect(img.style.getPropertyValue('--_void-zoom')).toBe('1.5');
    el.querySelector<HTMLElement>('.void-lightbox-viewer-fit')!.click();
    await el.updateComplete;
    expect(img.style.length).toBe(0);
    expect(el.querySelector('.void-lightbox-viewer')!.hasAttribute('data-void-enlarged')).toBe(false);
  });

  it('takes the arrows only while enlarged, and starts over when it is opened again', async () => {
    const el = await mount();
    const img = sized(el);
    expect(await press(el, 'ArrowDown')).toBe(false);
    expect(await press(el, '+')).toBe(true);
    expect(await press(el, 'ArrowDown')).toBe(true);
    expect(img.style.getPropertyValue('--_void-zoom-translate')).toBe('0px -120px');
    el.open = false;
    await el.updateComplete;
    el.open = true;
    await el.updateComplete;
    expect(names(el)[1]).toEqual(['Fit to window', 'true']);
    expect(el.querySelector('.void-lightbox-viewer-status')!.textContent).toBe('');
    expect(await press(el, 'ArrowDown')).toBe(false);
  });
});
