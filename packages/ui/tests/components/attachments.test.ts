// @vitest-environment happy-dom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import '../../src/components/attachment-tray.js';
import '../../src/components/file-chip.js';
import '../../src/components/file-upload.js';
import { VoidElement } from '../../src/base.js';
import { VoidDropzone } from '../../src/components/dropzone.js';
import type { VoidAttachmentTray } from '../../src/components/attachment-tray.js';
import type { VoidFileChip } from '../../src/components/file-chip.js';
import type { VoidFileUpload } from '../../src/components/file-upload.js';

async function mount<T extends VoidElement>(markup: string): Promise<T> {
  document.body.innerHTML = markup;
  for (const el of Array.from(document.querySelectorAll<VoidElement>('*'))) await el.updateComplete;
  return document.body.firstElementChild as T;
}

const file = (name: string, type = 'image/png', size = 1): File => new File([new Uint8Array(size)], name, { type });

/** An event that carries files, as a drop or a paste does (happy-dom's DataTransfer takes no files). */
function carrying(type: string, files: File[], extra: object = {}): Event {
  const e = new Event(type, { bubbles: true, cancelable: true });
  const data = { files, types: files.length ? ['Files'] : ['text/plain'], items: [], dropEffect: 'none', ...extra };
  Object.defineProperty(e, type === 'paste' ? 'clipboardData' : 'dataTransfer', { value: data });
  return e;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('VoidDropzone', () => {
  it('extends VoidElement, renders nothing and leaves its content where it is', async () => {
    const zone = await mount<VoidDropzone>('<void-dropzone><p>One</p><void-dropzone-trigger><button>Attach</button></void-dropzone-trigger></void-dropzone>');
    expect(VoidDropzone.prototype).toBeInstanceOf(VoidElement);
    expect(zone.innerHTML).toBe('<p>One</p><void-dropzone-trigger><button>Attach</button></void-dropzone-trigger>');
  });

  it('refuses a dropped folder as a type', async () => {
    const zone = await mount<VoidDropzone>('<void-dropzone multiple></void-dropzone>');
    const seen: unknown[] = [];
    zone.addEventListener('void-files', (e) => seen.push((e as CustomEvent).detail.files.map((f: File) => f.name)));
    zone.addEventListener('void-reject', (e) => seen.push((e as CustomEvent).detail.rejected.map((r: { file: File; reason: string }) => [r.file.name, r.reason])));
    zone.dispatchEvent(
      carrying('drop', [file('holiday', ''), file('a.png')], { items: [{ kind: 'file', webkitGetAsEntry: () => ({ isDirectory: true, name: 'holiday' }) }] }),
    );
    expect(seen).toEqual([[['holiday', 'type']], ['a.png']]);
  });

  it('leaves an event something inside has taken', async () => {
    const zone = await mount<VoidDropzone>('<void-dropzone paste><p>In</p></void-dropzone>');
    const spy = vi.fn();
    zone.addEventListener('void-files', spy);
    zone.querySelector('p')!.addEventListener('drop', (e) => e.preventDefault());
    zone.querySelector('p')!.addEventListener('paste', (e) => e.preventDefault());
    zone.querySelector('p')!.dispatchEvent(carrying('drop', [file('a.png')]));
    zone.querySelector('p')!.dispatchEvent(carrying('paste', [file('a.png')]));
    expect(spy).not.toHaveBeenCalled();
  });

  it('keeps a button the author disabled disabled after the zone is enabled again', async () => {
    const zone = await mount<VoidDropzone>('<void-dropzone disabled><void-dropzone-trigger><button disabled>A</button></void-dropzone-trigger><void-dropzone-trigger><button id="b">B</button></void-dropzone-trigger></void-dropzone>');
    expect(document.getElementById('b')!.hasAttribute('disabled')).toBe(true);
    zone.disabled = false;
    await zone.updateComplete;
    expect(document.getElementById('b')!.hasAttribute('disabled')).toBe(false);
    expect(zone.querySelector('button')!.hasAttribute('disabled')).toBe(true);
  });
});

describe('VoidFileUpload max-files', () => {
  it('counts the files it already holds and says the limit', async () => {
    const el = await mount<VoidFileUpload>('<void-file-upload multiple max-files="2"></void-file-upload>');
    const rejected: string[] = [];
    el.addEventListener('void-reject', (e) => rejected.push(...(e as CustomEvent).detail.rejected.map((r: { file: File; reason: string }) => `${r.file.name}:${r.reason}`)));
    const add = (el as unknown as { _addFiles(f: File[]): void })._addFiles.bind(el);
    add([file('a.png')]);
    add([file('b.png'), file('c.png')]);
    expect(rejected).toEqual(['c.png:count']);
    expect(el.error).toBe('c.png was not added: at most 2 files can be chosen.');
  });
});

describe('VoidFileChip', () => {
  it('is a group named after the file, and an item in a tray', async () => {
    const chip = await mount<VoidFileChip>('<void-file-chip name="a.txt"></void-file-chip>');
    expect([chip.getAttribute('role'), chip.getAttribute('aria-label')]).toEqual(['group', 'a.txt']);
    const tray = await mount<VoidAttachmentTray>('<void-attachment-tray><void-file-chip name="a.txt"></void-file-chip></void-attachment-tray>');
    expect([tray.getAttribute('role'), tray.getAttribute('aria-label')]).toEqual(['list', 'Attachments']);
    expect([tray.firstElementChild!.getAttribute('role'), tray.firstElementChild!.getAttribute('aria-label')]).toEqual(['listitem', null]);
  });

  it('writes the name and the line under it in the direction of their own text, in pieces that add up to the name', async () => {
    const pieces: [string, string[]][] = [
      ['report.pdf', ['report', '.pdf']],
      ['README', ['README']],
      ['', ['']],
      ['תקציב.pdf', ['תקציב', '.pdf']],
      ['תקציב 2026.pdf', ['תקציב 2026', '.pdf']],
      // Latin words at the end are a piece of their own: the extension is read after them.
      ['תקציב Q3.pdf', ['תקציב ', 'Q3', '.pdf']],
      ['תקציב (Q3).pdf', ['תקציב (Q3)', '.pdf']],
      ['תקציב Q3', ['תקציב Q3']],
      ['report תקציב.pdf', ['report תקציב', '.pdf']],
      ['report תקציב Q3.pdf', ['report תקציב Q3', '.pdf']],
    ];
    for (const [text, expected] of pieces) {
      const chip = await mount<VoidFileChip>(`<void-file-chip name="${text}" bytes="10"></void-file-chip>`);
      const name = chip.querySelector('.void-file-chip-name')!;
      expect(name.getAttribute('dir')).toBe('auto');
      expect([...name.children].map((el) => el.textContent)).toEqual(expected);
      expect(chip.querySelector('.void-file-chip-detail')!.getAttribute('dir')).toBe('auto');
    }
  });

  it('draws a very long name of right-to-left digits without delay', async () => {
    // A pattern that backtracks takes minutes for these.
    for (const stem of ['\u0661'.repeat(20_000), `${'\u0661 '.repeat(10_000)}(`]) {
      const chip = await mount<VoidFileChip>(`<void-file-chip name="${stem}.pdf"></void-file-chip>`);
      expect([...chip.querySelector('.void-file-chip-name')!.children].map((el) => el.textContent)).toEqual([stem, '.pdf']);
    }
  });

  it('reads progress="" as unknown, and no attribute as no upload', async () => {
    const chip = await mount<VoidFileChip>('<void-file-chip name="a.txt" bytes="10" progress=""></void-file-chip>');
    expect(chip.progress).toBe('');
    expect(chip.querySelector('[role="progressbar"]')!.hasAttribute('aria-valuenow')).toBe(false);
    chip.progress = 150;
    await chip.updateComplete;
    expect(chip.getAttribute('progress')).toBe('150');
    expect(chip.querySelector('[role="progressbar"]')!.getAttribute('aria-valuenow')).toBe('100');
    chip.progress = null;
    await chip.updateComplete;
    expect(chip.hasAttribute('progress')).toBe(false);
    expect(chip.querySelector('[role="progressbar"]')).toBeNull();
  });

  it('shows progress-text only while uploading, and gives it to the progress bar', async () => {
    const tray = await mount<VoidAttachmentTray>('<void-attachment-tray><void-file-chip name="a.txt" bytes="10" progress="100" progress-text="Finishing…"></void-file-chip></void-attachment-tray>');
    const chip = tray.firstElementChild as VoidFileChip;
    const bar = () => chip.querySelector('[role="progressbar"]');
    const detail = () => chip.querySelector('.void-file-chip-detail')!.textContent;
    const said = () => chip.querySelector('[role="status"]')!.textContent;
    expect(detail()).toBe('Finishing…');
    expect(['aria-label', 'aria-valuenow', 'aria-valuetext'].map((a) => bar()!.getAttribute(a))).toEqual(['Uploading a.txt', '100', 'Finishing…']);
    chip.progressText = 'Scanning…';
    await chip.updateComplete;
    expect([chip.getAttribute('progress-text'), detail(), said()]).toEqual(['Scanning…', 'Scanning…', '']);
    chip.progress = '';
    await chip.updateComplete;
    expect([detail(), bar()!.getAttribute('aria-valuetext'), bar()!.hasAttribute('aria-valuenow')]).toEqual(['Scanning…', 'Scanning…', false]);
    chip.error = 'No';
    await chip.updateComplete;
    expect([detail(), bar()]).toEqual(['No', null]);
    chip.error = '';
    chip.progress = null;
    await chip.updateComplete;
    expect([detail(), bar()]).toEqual(['10 bytes', null]);
    expect(said()).toBe('a.txt uploaded');
    chip.progressText = '';
    chip.progress = 100;
    await chip.updateComplete;
    expect([detail(), bar()!.hasAttribute('aria-valuetext')]).toEqual(['100%', false]);
  });

  it('shows the whole of a cut name on focus, with no event, and only a cut one', async () => {
    const chip = await mount<VoidFileChip>('<void-file-chip name="a-long-name.txt" href="/a"></void-file-chip>');
    const seen: string[] = [];
    for (const type of ['void-open', 'void-close']) chip.addEventListener(type, () => seen.push(type));
    const link = chip.querySelector('a')!;
    const matches = link.matches.bind(link);
    link.matches = (s: string) => s === ':focus-visible' || matches(s);
    const whole = () => chip.querySelector('[role="tooltip"]');
    link.focus();
    await chip.updateComplete;
    expect([whole(), link.title]).toEqual([null, 'a-long-name.txt']);
    link.blur();
    Object.defineProperty(chip.querySelector('.void-file-chip-stem')!, 'scrollWidth', { value: 500 });
    link.focus();
    await chip.updateComplete;
    expect([whole()!.textContent, link.hasAttribute('title')]).toEqual(['a-long-name.txt', false]);
    link.blur();
    await chip.updateComplete;
    expect([whole(), link.title]).toEqual([null, 'a-long-name.txt']);
    expect(seen).toEqual([]);
  });

  it('holds the author\'s actions between Retry and remove, and keeps them through every state and a morph', async () => {
    const chip = await mount<VoidFileChip>(
      '<void-file-chip name="a.txt" href="/a" error="No" removable><void-file-chip-actions><button id="act">Options</button></void-file-chip-actions></void-file-chip>',
    );
    const act = document.getElementById('act')!;
    const order = () => Array.from(chip.querySelectorAll('a, button'), (el) => el.id || el.className);
    expect(order()).toEqual(['void-file-chip-retry', 'act', 'void-file-chip-remove']);
    act.focus();
    for (const change of [{ error: '', progress: 5 as const }, { progress: null }, { href: '/b' }, { removable: false }]) {
      Object.assign(chip, change);
      await chip.updateComplete;
      expect(document.getElementById('act')).toBe(act);
      expect(document.activeElement).toBe(act);
    }
    expect(order()).toEqual(['void-file-chip-name', 'act']);
    // What a server renders again is the chip with the part as its child.
    chip.voidBeforeMorph();
    expect(chip.innerHTML).toBe('<void-file-chip-actions><button id="act">Options</button></void-file-chip-actions>');
    await chip.updateComplete;
    await new Promise((r) => setTimeout(r));
    expect(order()).toEqual(['void-file-chip-name', 'act']);
    // Actions added late, and taken away.
    chip.querySelector('void-file-chip-actions')!.remove();
    chip.removable = true;
    await chip.updateComplete;
    expect(order()).toEqual(['void-file-chip-name', 'void-file-chip-remove']);
    chip.insertAdjacentHTML('beforeend', '<void-file-chip-actions><button id="late">Options</button></void-file-chip-actions>');
    await new Promise((r) => setTimeout(r));
    expect(order()).toEqual(['void-file-chip-name', 'late', 'void-file-chip-remove']);
  });

  it('gives focus to the actions when Retry goes away and the chip has no control of its own left', async () => {
    const chip = await mount<VoidFileChip>(
      '<void-file-chip name="a.txt" error="No"><void-file-chip-actions><button disabled>Off</button><button id="act">Options</button></void-file-chip-actions></void-file-chip>',
    );
    chip.querySelector<HTMLElement>('.void-file-chip-retry')!.focus();
    chip.error = '';
    chip.progress = 0;
    await chip.updateComplete;
    expect(document.activeElement?.id).toBe('act');
  });

  it('links only while ready, and hides Retry on request', async () => {
    const chip = await mount<VoidFileChip>('<void-file-chip name="a.txt" href="/a" progress="5"></void-file-chip>');
    expect(chip.querySelector('a')).toBeNull();
    chip.progress = null;
    await chip.updateComplete;
    expect(chip.querySelector('a')!.getAttribute('href')).toBe('/a');
    chip.error = 'No';
    await chip.updateComplete;
    expect(chip.querySelector('a')).toBeNull();
    expect(chip.querySelector('.void-file-chip-retry')!.textContent).toBe('Retry');
    chip.hideRetry = true;
    await chip.updateComplete;
    expect(chip.querySelector('.void-file-chip-retry')).toBeNull();
  });

  describe('expires', () => {
    beforeEach(() => {
      vi.useFakeTimers({ now: new Date('2026-12-14T09:00:00Z') });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    async function expiring(expires: string): Promise<{ chip: VoidFileChip; asked: string[] }> {
      const chip = await mount<VoidFileChip>(`<void-file-chip name="a.txt" href="/a?1" expires="${expires}"></void-file-chip>`);
      const asked: string[] = [];
      chip.addEventListener('void-expire', (e) => asked.push((e as CustomEvent).detail.src));
      return { chip, asked };
    }

    it('asks 30 seconds ahead, also when that is weeks away', async () => {
      const { asked } = await expiring('2027-03-14T10:00:00Z');
      const wait = Date.parse('2027-03-14T10:00:00Z') - Date.now() - 30_000;
      vi.advanceTimersByTime(wait - 1);
      expect(asked).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(asked).toEqual(['/a?1']);
    });

    it('asks once per link, and not again for the old time when only the link changed', async () => {
      const { chip, asked } = await expiring('2026-12-14T08:00:00Z');
      vi.advanceTimersByTime(1);
      expect(asked).toEqual(['/a?1']);
      chip.requestUpdate();
      await chip.updateComplete;
      chip.href = '/a?2';
      await chip.updateComplete;
      vi.advanceTimersByTime(60_000);
      expect(asked).toEqual(['/a?1']);
      chip.expires = '2026-12-14T11:00:00Z';
      await chip.updateComplete;
      vi.advanceTimersByTime(2 * 3_600_000);
      expect(asked).toEqual(['/a?1', '/a?2']);
    });

    it('ignores a time it cannot read, and stops when the chip goes away', async () => {
      const bad = await expiring('soon');
      vi.advanceTimersByTime(1e9);
      expect(bad.asked).toEqual([]);
      const gone = await expiring('2027-12-14T10:00:00Z');
      gone.chip.remove();
      vi.advanceTimersByTime(4e10);
      expect(gone.asked).toEqual([]);
    });
  });
});
