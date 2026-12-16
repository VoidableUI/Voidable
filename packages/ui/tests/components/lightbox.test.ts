// @vitest-environment happy-dom
// <void-lightbox>: its parts stay where they were written, the trigger's control is wired, the content is lent to the
// viewer while it is shown (with `active`) and comes back, and one gallery holds images and lightboxes. Behaviour in
// real browsers (keys, focus, the iframe kept alive, morphs) is in tests/browser/specs/lightbox.spec.ts.
import { describe, it, expect, afterEach } from 'vitest';
import '../../src/components/image.js';
import '../../src/components/lightbox.js';
import type { VoidLightbox } from '../../src/components/lightbox.js';
import { checkParts } from '../../src/dev/rules.js';
import { table } from '../../src/dev/table.generated.js';

afterEach(() => {
  document.body.innerHTML = '';
});

const page = `
  <void-image id="a" lightbox-group="g"><img src="/a.png" width="10" height="10" alt="A"></void-image>
  <void-lightbox id="doc" lightbox-group="g" label="Report">
    <void-lightbox-trigger><button type="button" id="open">Report</button></void-lightbox-trigger>
    <void-lightbox-header id="h">Ada, 10:42</void-lightbox-header>
    <void-lightbox-content id="c"><canvas id="canvas"></canvas></void-lightbox-content>
    <void-lightbox-caption id="cap">March</void-lightbox-caption>
  </void-lightbox>`;
const $ = <T extends Element = HTMLElement>(id: string): T => document.getElementById(id) as unknown as T;
const authored = (el: Element) => Array.from(el.children).filter((c) => !c.hasAttribute('data-void-chrome')).map((c) => c.id || c.localName);
const flush = async (...els: VoidLightbox[]) => {
  for (let i = 0; i < 3; i++) for (const el of els) await el.updateComplete;
};

describe('VoidLightbox', () => {
  it('leaves its parts where they were written, and gives the trigger\'s control aria-haspopup', async () => {
    document.body.innerHTML = page;
    const doc = $<VoidLightbox>('doc');
    await flush(doc);
    expect(authored(doc)).toEqual(['void-lightbox-trigger', 'h', 'c', 'cap']);
    expect($('open').getAttribute('aria-haspopup')).toBe('dialog');
    expect($('c').hasAttribute('active')).toBe(false);
    expect(doc.querySelector('.void-lightbox-viewer')).toBeNull();
  });

  it('lends its parts to its own lightbox while open, with active on the content, and takes them back', async () => {
    document.body.innerHTML = page;
    const doc = $<VoidLightbox>('doc');
    const canvas = $('canvas');
    const seen: string[] = [];
    for (const t of ['void-show', 'void-hide']) doc.addEventListener(t, (e) => seen.push(`${t} ${(e as CustomEvent).detail.reason}`));
    $('open').click();
    await flush(doc);
    const dialog = doc.querySelector('.void-lightbox-viewer')!;
    expect(dialog.querySelector('.void-lightbox-viewer-content > #c')).toBe($('c'));
    expect(dialog.querySelector('.void-lightbox-viewer-header > #h')).toBe($('h'));
    expect(dialog.querySelector('.void-lightbox-viewer-caption > #cap')).toBe($('cap'));
    expect($('c').firstElementChild).toBe(canvas);
    expect($('c').hasAttribute('active')).toBe(true);
    expect(dialog.getAttribute('aria-label')).toBe('Ada, 10:42');
    expect(dialog.querySelector('.void-lightbox-viewer-download')).toBeNull();
    doc.open = false;
    await flush(doc);
    await new Promise((r) => setTimeout(r, 0));
    expect(authored(doc)).toEqual(['void-lightbox-trigger', 'h', 'c', 'cap']);
    expect($('c').hasAttribute('active')).toBe(false);
    // A click from script has no pointer behind it: the keyboard, as Enter on the button.
    expect(seen).toEqual(['void-show keyboard', 'void-hide api']);
  });

  it('is named by label without a header, and has a Download link only with download-src', async () => {
    document.body.innerHTML = page;
    const doc = $<VoidLightbox>('doc');
    $('h').remove();
    doc.downloadSrc = '/r.pdf';
    doc.open = true;
    await flush(doc);
    const dialog = doc.querySelector('.void-lightbox-viewer')!;
    expect(dialog.getAttribute('aria-label')).toBe('Report');
    expect(dialog.querySelector('.void-lightbox-viewer-title')!.textContent).toBe('Report');
    const link = dialog.querySelector('.void-lightbox-viewer-download')!;
    expect([link.getAttribute('href'), link.getAttribute('aria-label'), link.hasAttribute('target')]).toEqual(['/r.pdf', 'Download', false]);
  });

  it('opens in one gallery with the images of its group: the content is lent to the image\'s lightbox', async () => {
    document.body.innerHTML = page;
    const a = $<VoidLightbox>('a');
    const doc = $<VoidLightbox>('doc');
    a.open = true;
    await flush(a, doc);
    const dialog = a.querySelector('.void-lightbox-viewer')!;
    expect(dialog.querySelector('.void-lightbox-viewer-count')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('1 / 2');
    expect(dialog.querySelector('.void-lightbox-viewer-next')!.getAttribute('aria-label')).toBe('Next');
    (dialog.querySelector('.void-lightbox-viewer-next') as HTMLElement).click();
    await flush(a, doc);
    expect(dialog.querySelector('.void-lightbox-viewer-content > #c')).toBe($('c'));
    expect(dialog.querySelector('.void-lightbox-viewer-stage > img')).toBeNull();
    expect($('c').hasAttribute('active')).toBe(true);
    expect(dialog.querySelector('.void-lightbox-viewer-status')!.textContent).toBe('2 of 2, Ada, 10:42');
    a.open = false;
    await flush(a, doc);
    expect(authored(doc)).toEqual(['void-lightbox-trigger', 'h', 'c', 'cap']);
    expect($('c').hasAttribute('active')).toBe(false);
  });

  it('fires a cancelable void-download on the element on show before the link is followed', async () => {
    document.body.innerHTML = page;
    const a = $<VoidLightbox>('a');
    const doc = $<VoidLightbox>('doc');
    doc.downloadSrc = '/files/report.pdf';
    const seen: string[] = [];
    let cancel = true;
    for (const el of [a, doc, document.body]) {
      el.addEventListener('void-download', (e) => {
        const ev = e as CustomEvent<{ href: string }>;
        seen.push(`${(el as HTMLElement).id || 'body'} ${new URL(ev.detail.href, location.href).pathname} ${ev.cancelable}`);
        if (cancel && el === doc) e.preventDefault();
      });
    }
    a.open = true;
    await flush(a, doc);
    const dialog = a.querySelector('.void-lightbox-viewer')!;
    const link = () => dialog.querySelector<HTMLAnchorElement>('.void-lightbox-viewer-download')!;
    // On the image: its src, not cancelled.
    const click = () => {
      const e = new MouseEvent('click', { bubbles: true, cancelable: true });
      link().dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(click()).toBe(false);
    (dialog.querySelector('.void-lightbox-viewer-next') as HTMLElement).click();
    await flush(a, doc);
    // Browsed to the document: it fires on the document, and cancelling it keeps the link from being followed.
    expect(click()).toBe(true);
    cancel = false;
    expect(click()).toBe(false);
    expect(seen).toEqual(['a /a.png true', 'doc /files/report.pdf true', 'doc /files/report.pdf true']);
  });
});

describe('void-lightbox in the development warnings', () => {
  it('knows its parts: trigger and content are required, one of each', () => {
    document.body.innerHTML = '<void-lightbox label="R"><void-lightbox-header>A</void-lightbox-header><void-lightbox-header>B</void-lightbox-header></void-lightbox>';
    const kinds = checkParts(table, document.body.firstElementChild!).map((w) => `${w.kind} ${w.subject}`);
    expect(kinds).toEqual(expect.arrayContaining([expect.stringMatching(/void-lightbox-trigger/), expect.stringMatching(/void-lightbox-content/), expect.stringMatching(/void-lightbox-header/)]));
  });
});
