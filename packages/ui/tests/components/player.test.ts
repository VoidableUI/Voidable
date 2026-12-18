// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import '../../src/components/player.js';
import '../../src/components/image.js';
import type { VoidPlayer } from '../../src/components/player.js';

afterEach(() => {
  document.body.innerHTML = '';
});

async function mount(html: string): Promise<VoidPlayer> {
  document.body.innerHTML = html;
  const el = document.body.querySelector('void-player') as VoidPlayer;
  await el.updateComplete;
  return el;
}

const button = (el: Element) => el.querySelector<HTMLButtonElement>(':scope > .void-player-open');

describe('VoidPlayer lightbox', () => {
  it('has no expand button and writes no lightbox-group without a lightbox', async () => {
    const el = await mount('<void-player><video controls src="/a.webm" width="16" height="9"></video></void-player>');
    expect(button(el)).toBeNull();
    expect(el.hasAttribute('lightbox-group')).toBe(false);
    expect(el.style.getPropertyValue('--_void-player-ratio')).toBe(String(16 / 9));
  });

  it('gives a video with lightbox a named expand button that opens a dialog; an audio gets none', async () => {
    const el = await mount('<void-player lightbox label="Clip"><video controls src="/a.webm"></video></void-player>');
    expect(button(el)?.getAttribute('aria-haspopup')).toBe('dialog');
    expect(button(el)?.getAttribute('aria-label')).toBe('Expand video: Clip');
    const audio = await mount('<void-player lightbox><audio controls src="/a.ogg"></audio></void-player>');
    expect(button(audio)).toBeNull();
  });

  it('moves its video, header and caption into its lightbox while open, and back to their places', async () => {
    const el = await mount(
      '<void-player lightbox label="Clip" download-src="/a.webm?save"><video id="v" controls src="/a.webm"></video><void-player-header id="h">Ada</void-player-header><void-player-caption id="c">Text</void-player-caption></void-player>',
    );
    const order = () => Array.from(el.children, (c) => c.id || c.className);
    const before = order().filter(Boolean);
    el.open = true;
    await el.updateComplete;
    await el.updateComplete;
    const dialog = el.querySelector('.void-lightbox-viewer')!;
    expect(dialog.getAttribute('aria-label')).toBe('Video viewer');
    expect(dialog.querySelector('.void-lightbox-viewer-content > #v')).not.toBeNull();
    expect(dialog.querySelector('.void-lightbox-viewer-header > #h')).not.toBeNull();
    expect(dialog.querySelector('.void-lightbox-viewer-caption > #c')).not.toBeNull();
    const link = dialog.querySelector('.void-lightbox-viewer-download')!;
    expect([link.getAttribute('href'), link.getAttribute('aria-label')]).toEqual(['/a.webm?save', 'Download video']);
    el.open = false;
    await el.updateComplete;
    await el.updateComplete;
    expect(order().filter(Boolean).slice(0, 3)).toEqual(before.slice(0, 3));
  });

  it('joins a gallery of images by lightbox-group, but an audio player does not', async () => {
    document.body.innerHTML = `
      <void-image id="i" lightbox-group="g"><img src="/a.png" width="10" height="10" alt="A"></void-image>
      <void-player id="p" lightbox-group="g"><video controls src="/a.webm"></video></void-player>
      <void-player id="s" lightbox-group="g"><audio controls src="/a.ogg"></audio></void-player>`;
    const image = document.getElementById('i') as HTMLElement & { open: boolean; updateComplete: Promise<boolean> };
    await image.updateComplete;
    image.open = true;
    await image.updateComplete;
    expect(image.querySelector('.void-lightbox-viewer-count')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('1 / 2');
  });
});
