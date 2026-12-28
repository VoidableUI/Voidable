// Dropzone, attachment tray and file chip.
import { test, expect, load, settle, type Page } from '../helpers/test';

type Spec = { name: string; type: string; size?: number };

/** Records the zone events of every dropzone on the page, with the files as data. */
async function record(page: Page): Promise<void> {
  await page.evaluate(() => {
    const log: unknown[] = ((window as any).__log = []);
    for (const name of ['void-files', 'void-reject', 'void-remove', 'void-retry', 'void-expire']) {
      document.addEventListener(
        name,
        (e) => {
          const d = (e as CustomEvent).detail;
          log.push({
            on: (e.target as Element).id,
            type: name,
            ...d,
            ...(d.files ? { files: d.files.map((f: File) => f.name) } : {}),
            ...(d.rejected ? { rejected: d.rejected.map((r: any) => `${r.file.name}:${r.reason}`) } : {}),
          });
        },
        true,
      );
    }
  });
}

const log = (page: Page): Promise<any[]> => page.evaluate(() => (window as any).__log);

/** Fires a drag or paste event carrying files (and strings) on `selector`; returns whether the page took it. */
async function fire(page: Page, selector: string, type: string, files: Spec[], strings: Record<string, string> = {}): Promise<boolean> {
  return page.evaluate(
    ([selector, type, files, strings]) => {
      const data = new DataTransfer();
      for (const f of files) data.items.add(new File([new Uint8Array(f.size ?? 10)], f.name, { type: f.type }));
      for (const [k, v] of Object.entries(strings)) data.setData(k, v);
      const init = { bubbles: true, cancelable: true, composed: true };
      let e: Event;
      if (type === 'paste') {
        e = new ClipboardEvent('paste', { ...init, clipboardData: data });
        if (!(e as ClipboardEvent).clipboardData?.files.length) Object.defineProperty(e, 'clipboardData', { value: data });
      } else {
        e = new DragEvent(type, { ...init, dataTransfer: data });
      }
      return !document.querySelector(selector)!.dispatchEvent(e);
    },
    [selector, type, files, strings] as const,
  );
}

const PNG = { name: 'image.png', type: 'image/png' };

test.beforeEach(async ({ page }) => {
  await load(page, '/attachments');
  await record(page);
});

test('a drop hands over the accepted files and reports the refused ones with the reason', async ({ page }) => {
  const taken = await fire(page, '#inside', 'drop', [
    PNG,
    { name: 'virus.exe', type: 'application/x-msdownload' },
    { name: 'huge.png', type: 'image/png', size: 1_000_001 },
    { name: 'Report.PDF', type: '' },
    { name: 'voice.ogg', type: 'audio/ogg' },
    { name: 'fourth.png', type: 'image/png' },
  ]);
  expect(taken).toBe(true);
  expect(await log(page)).toEqual([
    { on: 'zone', type: 'void-reject', rejected: ['virus.exe:type', 'huge.png:size', 'fourth.png:count'] },
    { on: 'zone', type: 'void-files', files: ['image.png', 'Report.PDF', 'voice.ogg'], source: 'drop' },
  ]);
});

test('without multiple one file is taken and the rest are over the count', async ({ page }) => {
  await fire(page, '#single', 'drop', [PNG, { name: 'b.png', type: 'image/png' }]);
  expect(await log(page)).toEqual([
    { on: 'single', type: 'void-reject', rejected: ['b.png:count'] },
    { on: 'single', type: 'void-files', files: ['image.png'], source: 'drop' },
  ]);
});

test('dragging follows the drag across children and ends when it leaves', async ({ page }) => {
  const zone = page.locator('#zone');
  await fire(page, '#inside', 'dragenter', [PNG]);
  expect(await fire(page, '#inside', 'dragover', [PNG])).toBe(true);
  await expect(zone).toHaveAttribute('dragging', '');
  // Into another child: entered before the old one is left.
  await fire(page, '#tray', 'dragenter', [PNG]);
  await fire(page, '#inside', 'dragleave', [PNG]);
  await expect(zone).toHaveAttribute('dragging', '');
  await fire(page, '#tray', 'dragleave', [PNG]);
  await expect(zone).not.toHaveAttribute('dragging');
});

test('dragging text is not the zone\'s business', async ({ page }) => {
  expect(await fire(page, '#inside', 'dragover', [], { 'text/plain': 'hello' })).toBe(false);
  expect(await fire(page, '#inside', 'drop', [], { 'text/plain': 'hello' })).toBe(false);
  await expect(page.locator('#zone')).not.toHaveAttribute('dragging');
  expect(await log(page)).toEqual([]);
});

test('a disabled zone takes nothing, disables its button, and keeps the browser from opening the file', async ({ page }) => {
  await page.evaluate(() => document.getElementById('zone')!.setAttribute('disabled', ''));
  await settle(page);
  expect(await fire(page, '#inside', 'dragover', [PNG])).toBe(true);
  expect(await fire(page, '#inside', 'drop', [PNG])).toBe(true);
  expect(await fire(page, '#compose textarea', 'paste', [PNG])).toBe(false);
  expect(await log(page)).toEqual([]);
  await expect(page.locator('#attach')).toHaveAttribute('disabled', '');
  await page.evaluate(() => document.getElementById('zone')!.removeAttribute('disabled'));
  await settle(page);
  await expect(page.locator('#attach')).not.toHaveAttribute('disabled');
});

test('the inner of two nested zones takes the drop', async ({ page }) => {
  await fire(page, '#inner-text', 'dragenter', [PNG]);
  await fire(page, '#inner-text', 'dragover', [PNG]);
  await expect(page.locator('#inner')).toHaveAttribute('dragging', '');
  await expect(page.locator('#outer')).not.toHaveAttribute('dragging');
  await fire(page, '#inner-text', 'drop', [PNG]);
  expect((await log(page)).map((e) => e.on)).toEqual(['inner']);
});

test('a pasted screenshot arrives as a file; pasted text and cells are left to the field', async ({ page }) => {
  const field = '#compose textarea';
  expect(await fire(page, field, 'paste', [PNG])).toBe(true);
  expect(await log(page)).toEqual([{ on: 'zone', type: 'void-files', files: ['image.png'], source: 'paste' }]);
  expect(await fire(page, field, 'paste', [], { 'text/plain': 'just text' })).toBe(false);
  expect(await fire(page, field, 'paste', [PNG], { 'text/plain': 'A1\tB1', 'text/html': '<table></table>' })).toBe(false);
  expect(await log(page)).toHaveLength(1);
  // Opt-in: a zone without `paste` leaves every paste alone.
  expect(await fire(page, '#single p', 'paste', [PNG])).toBe(false);
  expect(await log(page)).toHaveLength(1);
});

test('a real paste of a copied picture, through the system clipboard', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium lets a page put a picture on the clipboard here');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(async () => {
    const picture = await (await fetch('/files/image.png?w=40&h=30')).blob();
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })]);
  });
  await page.locator('#compose textarea').focus();
  await page.keyboard.press('ControlOrMeta+V');
  await expect.poll(() => log(page)).toEqual([{ on: 'zone', type: 'void-files', files: ['image.png'], source: 'paste' }]);
  await page.evaluate(() => navigator.clipboard.writeText('words'));
  await page.keyboard.press('ControlOrMeta+V');
  await expect(page.locator('#compose textarea')).toHaveValue('words');
  expect(await log(page)).toHaveLength(1);
});

test('the trigger opens the file picker, from the keyboard too, with the zone\'s rules', async ({ page }) => {
  await page.locator('#attach').focus();
  const opened = page.waitForEvent('filechooser');
  await page.keyboard.press('Enter');
  const chooser = await opened;
  expect(chooser.isMultiple()).toBe(true);
  await chooser.setFiles([
    { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('a') },
    { name: 'b.txt', mimeType: 'text/plain', buffer: Buffer.from('b') },
  ]);
  await expect.poll(() => log(page)).toEqual([
    { on: 'zone', type: 'void-reject', rejected: ['b.txt:type'] },
    { on: 'zone', type: 'void-files', files: ['a.png'], source: 'browse' },
  ]);
  // A native button, and one file.
  const second = page.waitForEvent('filechooser');
  await page.locator('#single-attach').click();
  expect((await second).isMultiple()).toBe(false);
});

test('the tray is a list of chips, and an empty one is nothing', async ({ page }) => {
  await expect(page.getByRole('list', { name: 'Attachments' }).getByRole('listitem')).toHaveCount(3);
  await expect(page.locator('#empty')).not.toHaveAttribute('role');
  await expect(page.locator('#empty')).toBeHidden();
});

test('a chip shows progress, failure and readiness, and says how an upload ended', async ({ page }) => {
  const up = page.locator('#up');
  const bar = up.getByRole('progressbar', { name: /^Uploading screenshot/ });
  await expect(bar).toHaveAttribute('aria-valuenow', '62');
  await expect(up).toContainText('62%');
  await expect(up.getByRole('status')).toHaveText('');

  await page.evaluate(() => document.getElementById('up')!.setAttribute('progress', ''));
  await expect(bar).not.toHaveAttribute('aria-valuenow');
  await expect(up).toContainText('Uploading');

  await page.evaluate(() => document.getElementById('up')!.removeAttribute('progress'));
  await expect(bar).toHaveCount(0);
  await expect(up).toContainText('246 kB');
  await expect(up.getByRole('status')).toHaveText('screenshot-of-the-settings-page-2026.png uploaded');

  await page.evaluate(() => document.getElementById('up')!.setAttribute('error', 'Too large'));
  await expect(up.getByRole('button', { name: /^Retry/ })).toBeVisible();
  await expect(up.getByRole('status')).toHaveText('screenshot-of-the-settings-page-2026.png: Too large');
});

test('progress-text stands in for the percentage, on one line, and is the value of the progress bar', async ({ page }) => {
  const up = page.locator('#up');
  const bar = up.getByRole('progressbar', { name: /^Uploading screenshot/ });
  const before = await up.boundingBox();
  await page.evaluate(() => document.getElementById('up')!.setAttribute('progress-text', 'Finishing…'));
  await expect(up.locator('.void-file-chip-detail')).toHaveText('Finishing…');
  await expect(bar).toHaveAttribute('aria-valuenow', '62');
  await expect(bar).toHaveAttribute('aria-valuetext', 'Finishing…');
  await expect(up.getByRole('status')).toHaveText('');
  await page.evaluate(() => document.getElementById('up')!.setAttribute('progress-text', 'The server is storing the file and checking it, which takes a moment'));
  await settle(page);
  const after = await up.boundingBox();
  expect(after!.height).toBe(before!.height);
  expect(after!.width).toBeLessThanOrEqual(272.5);
  await page.evaluate(() => document.getElementById('up')!.removeAttribute('progress'));
  await expect(up).toContainText('246 kB');
  await expect(up.getByRole('status')).toHaveText('screenshot-of-the-settings-page-2026.png uploaded');
});

test('a long name keeps its extension, and the chip stays in its box', async ({ page }) => {
  const fit = await page.locator('#up').evaluate((el) => {
    const stem = el.querySelector('.void-file-chip-stem')!;
    const ext = el.querySelector('.void-file-chip-extension')!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    return { cut: stem.scrollWidth > stem.clientWidth, inside: ext.right <= box.right && ext.width > 0 };
  });
  expect(fit).toEqual({ cut: true, inside: true });
});

for (const width of [1280, 390]) {
  test(`a long error is readable whole at ${width}px: the chip grows in height, not in width`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const bad = page.locator('#bad');
    const neighbour = (await page.locator('#up').boundingBox())!.height;
    const measure = () =>
      bad.evaluate((el) => {
        const box = (s: string) => el.querySelector(s)!.getBoundingClientRect();
        const middle = (r: DOMRect) => r.top + r.height / 2;
        const host = el.getBoundingClientRect();
        const error = el.querySelector('.void-file-chip-error')!;
        const text = document.createRange();
        text.selectNodeContents(error);
        const ink = text.getBoundingClientRect();
        return {
          width: host.width,
          height: host.height,
          inside: ink.left >= host.left && ink.right <= box('.void-file-chip-retry').left + 0.5 && ink.top >= host.top && ink.bottom <= host.bottom,
          cut: error.scrollWidth > error.clientWidth || error.scrollHeight > error.clientHeight,
          off: ['.void-file-chip-media', '.void-file-chip-retry', '.void-file-chip-remove'].map((s) => Math.abs(middle(box(s)) - middle(host))),
        };
      });
    await page.evaluate(() => document.getElementById('bad')!.setAttribute('error', 'The file is larger than this conversation accepts, so it was left out.'));
    await settle(page);
    const long = await measure();
    // Two sentences more: no wider.
    await page.evaluate(() => document.getElementById('bad')!.setAttribute('error', `The file is larger than this conversation accepts, so it was left out. Compress it or send a link. ${'x'.repeat(120)}`));
    await settle(page);
    const longer = await measure();
    for (const m of [long, longer]) {
      expect(m, JSON.stringify(m)).toMatchObject({ inside: true, cut: false });
      expect(m.width).toBeLessThanOrEqual(272.5);
      for (const off of m.off) expect(off).toBeLessThanOrEqual(1);
    }
    expect(Math.abs(longer.width - long.width)).toBeLessThanOrEqual(0.5);
    expect(longer.height).toBeGreaterThan(long.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // Its neighbours keep their height, and their size and progress stay on one line.
    expect((await page.locator('#up').boundingBox())!.height).toBe(neighbour);
    expect(await page.locator('#up .void-file-chip-detail').evaluate((el) => getComputedStyle(el).whiteSpace)).toBe('nowrap');
  });
}

test('retry and remove report the value; focus stays on the chip, then moves to the next one', async ({ page }) => {
  await page.evaluate(() => {
    const tray = document.getElementById('tray')!;
    tray.addEventListener('void-retry', (e) => {
      const chip = e.target as HTMLElement;
      chip.removeAttribute('error');
      chip.setAttribute('progress', '0');
    });
    tray.addEventListener('void-remove', (e) => setTimeout(() => (e.target as HTMLElement).remove(), 30));
  });
  await page.locator('#bad').getByRole('button', { name: 'Retry build.log' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#bad').getByRole('button', { name: 'Remove build.log' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#bad')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Remove notes.pdf' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#third')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Remove screenshot/ })).toBeFocused();
  expect((await log(page)).map((e) => [e.type, e.value])).toEqual([
    ['void-retry', 'att_2'],
    ['void-remove', 'att_2'],
    ['void-remove', 'att_3'],
  ]);
});

test('a chip with an href is one download link; an SVG gets an icon, never its picture', async ({ page }) => {
  const link = page.locator('#sent').getByRole('link', { name: 'Download diagram.svg' });
  await expect(link).toHaveAttribute('download', 'diagram.svg');
  await expect(page.locator('#sent img')).toHaveCount(0);
  await expect(page.locator('#thumb img')).toBeVisible();
  // Pressed at the icon, far from the text: the whole chip is the link.
  const started = page.waitForEvent('download');
  await page.locator('#sent').click({ position: { x: 12, y: 20 } });
  expect((await started).suggestedFilename()).toBe('diagram.svg');
});

test('a thumbnail that cannot be loaded falls back to the icon', async ({ page, allowPageErrors }) => {
  allowPageErrors.value = true;
  await page.evaluate(() => document.getElementById('thumb')!.setAttribute('thumbnail', '/files/missing.png'));
  await expect(page.locator('#thumb [data-kind="image"]')).toBeVisible();
});

test('a chip asks for a fresh link once, half a minute before it expires, and takes it in place', async ({ page }) => {
  const iso = (ms: number): string => new Date(Date.now() + ms).toISOString();
  await page.evaluate((expires) => document.getElementById('sent')!.setAttribute('expires', expires), iso(30_800));
  await settle(page);
  expect(await log(page)).toEqual([]);
  await expect.poll(() => log(page)).toEqual([{ on: 'sent', type: 'void-expire', reason: 'expires', src: '/files/diagram.svg' }]);
  // The link first and its time second, as two writes: not asked again in between.
  await page.evaluate(() => document.getElementById('sent')!.setAttribute('href', '/files/diagram.svg?sig=2'));
  await settle(page);
  await page.evaluate((expires) => document.getElementById('sent')!.setAttribute('expires', expires), iso(3_600_000));
  await settle(page);
  await expect(page.locator('#sent a')).toHaveAttribute('href', '/files/diagram.svg?sig=2');
  expect(await log(page)).toHaveLength(1);
});

test.describe('the whole of a shortened name', () => {
  const NAME = 'quarterly-report-of-the-northern-region-with-all-appendices-final-version.pdf';
  const whole = (page: Page) => page.locator('.void-file-chip-whole-name');

  /** Chips in a column at the start of the page, after a key press: script focus then counts as keyboard focus. */
  async function chips(page: Page, markup: string): Promise<void> {
    await page.evaluate((markup) => {
      document.body.innerHTML = `<div id="chips" style="padding: 120px 16px; display: grid; justify-items: start; gap: 16px">${markup}</div>`;
    }, markup);
    await settle(page);
    await page.keyboard.press('Shift');
  }

  test('appears over the chip on keyboard focus, uncut and inside the screen, and goes with the focus', async ({ page }) => {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await chips(page, `<void-file-chip name="${NAME}" href="#f" removable></void-file-chip><button id="after">After</button>`);
      const chip = page.locator('void-file-chip');
      const before = await chip.boundingBox();
      await page.locator('a').focus();
      await expect(whole(page)).toHaveText(NAME);
      await expect(whole(page)).toHaveCSS('opacity', '1');
      // Clear of the edge of the screen and of the chip's focus ring.
      const box = (await whole(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width - 7);
      expect(box.y + box.height).toBeLessThanOrEqual(before!.y - 7);
      expect(await whole(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await chip.boundingBox()).toEqual(before);
      // One tooltip at a time: the browser's own is off meanwhile.
      await expect(page.locator('a')).not.toHaveAttribute('title');
      // On to the remove button of the same chip: it stays.
      await page.locator('.void-file-chip-remove').focus();
      await settle(page);
      await expect(whole(page)).toBeVisible();
      await page.locator('#after').focus();
      await expect(whole(page)).toHaveCount(0);
      await expect(page.locator('a')).toHaveAttribute('title', NAME);
    }
  });

  test('is shown for a chip that is uploading or has failed, from its buttons', async ({ page }) => {
    await chips(page, `<void-attachment-tray><void-file-chip id="up" name="${NAME}" progress="20" removable></void-file-chip>
      <void-file-chip id="bad" name="${NAME}" error="No" removable></void-file-chip></void-attachment-tray>`);
    await page.locator('#up button').focus();
    await expect(page.locator('#up .void-file-chip-whole-name')).toBeVisible();
    await page.locator('#bad .void-file-chip-retry').focus();
    await expect(page.locator('#bad .void-file-chip-whole-name')).toBeVisible();
    await expect(whole(page)).toHaveCount(1);
  });

  test('does not appear on a click', async ({ page }) => {
    await chips(page, `<void-file-chip name="${NAME}" progress="20" removable></void-file-chip>`);
    await page.locator('.void-file-chip-remove').click();
    await settle(page);
    await expect(whole(page)).toHaveCount(0);
  });

  test('goes when the focused link does', async ({ page }) => {
    await chips(page, `<void-file-chip name="${NAME}" href="#f"></void-file-chip>`);
    await page.locator('a').focus();
    await expect(whole(page)).toBeVisible();
    await page.evaluate(() => document.querySelector('void-file-chip')!.setAttribute('progress', '10'));
    await expect(whole(page)).toHaveCount(0);
  });

  test('Escape hides it before it closes the dialog around it, focus stays, and nothing is announced as opened', async ({ page }) => {
    await chips(page, `<button id="opener">Open</button><void-dialog aria-label="Files"><void-dialog-body><void-file-chip name="${NAME}" href="#f"></void-file-chip></void-dialog-body></void-dialog>`);
    await page.evaluate(() => {
      const seen: string[] = ((window as any).__seen = []);
      for (const type of ['void-open', 'void-close']) document.addEventListener(type, (e) => seen.push(`${(e.target as Element).localName} ${type}`), true);
      document.getElementById('opener')!.onclick = () => document.querySelector('void-dialog')!.setAttribute('open', '');
    });
    // Opened with a key: the dialog puts the focus on its first control, the link.
    await page.locator('#opener').focus();
    await page.keyboard.press('Enter');
    await expect(whole(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(whole(page)).toHaveCount(0);
    await expect(page.locator('a')).toBeFocused();
    await expect(page.locator('void-dialog')).toHaveAttribute('open', '');
    await page.keyboard.press('Escape');
    await expect(page.locator('void-dialog')).not.toHaveAttribute('open');
    expect(await page.evaluate(() => (window as any).__seen)).toEqual(['void-dialog void-open', 'void-dialog void-close']);
  });

  test('leaves the author\'s actions and their menu alone: gone on the way in, back on the way out, and Escape closes the menu', async ({ page }) => {
    await chips(page, `<void-file-chip name="${NAME}" href="#f" removable><void-file-chip-actions>
      <void-dropdown-menu align="end"><void-dropdown-menu-trigger><button id="options">Options</button></void-dropdown-menu-trigger>
        <void-dropdown-menu-content><void-dropdown-menu-item value="rename">Rename</void-dropdown-menu-item><void-dropdown-menu-item value="delete">Delete</void-dropdown-menu-item></void-dropdown-menu-content>
      </void-dropdown-menu></void-file-chip-actions></void-file-chip>`);
    const menu = page.locator('void-dropdown-menu');
    await page.locator('a').focus();
    await expect(whole(page)).toBeVisible();
    await page.locator('#options').focus();
    await expect(whole(page)).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(menu).toHaveAttribute('open', '');
    await expect(page.locator('void-dropdown-menu-item').first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('void-dropdown-menu-item').last()).toBeFocused();
    await settle(page);
    await expect(whole(page)).toHaveCount(0);
    await expect(menu).toHaveAttribute('open', '');
    await page.keyboard.press('Escape');
    await expect(menu).not.toHaveAttribute('open');
    await expect(page.locator('#options')).toBeFocused();
    await settle(page);
    await expect(whole(page)).toHaveCount(0);
    await page.locator('.void-file-chip-remove').focus();
    await expect(whole(page)).toBeVisible();
  });

  test('a menu opened while the name is shown closes first on Escape', async ({ page }) => {
    await chips(page, `<void-file-chip name="${NAME}" href="#f"><void-file-chip-actions>
      <void-dropdown-menu align="end"><void-dropdown-menu-trigger><button>Options</button></void-dropdown-menu-trigger>
        <void-dropdown-menu-content><void-dropdown-menu-item value="rename">Rename</void-dropdown-menu-item></void-dropdown-menu-content>
      </void-dropdown-menu></void-file-chip-actions></void-file-chip>`);
    const menu = page.locator('void-dropdown-menu');
    await page.locator('a').focus();
    await expect(whole(page)).toBeVisible();
    // By the application: focus stays on the link.
    await menu.evaluate((el) => el.setAttribute('open', ''));
    await expect(page.locator('void-dropdown-menu-content')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).not.toHaveAttribute('open');
  });

  test('follows the focus when Retry goes away', async ({ page }) => {
    await chips(page, `<void-file-chip name="${NAME}" error="No" removable></void-file-chip>`);
    await page.locator('.void-file-chip-retry').focus();
    await expect(whole(page)).toBeVisible();
    await page.locator('void-file-chip').evaluate((el) => {
      el.removeAttribute('error');
      el.setAttribute('progress', '0');
    });
    await expect(page.locator('.void-file-chip-remove')).toBeFocused();
    await settle(page);
    await expect(whole(page)).toBeVisible();
  });

  test('in a right-to-left page it appears whichever piece of the name is cut, in the direction of the name', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
    const names = {
      // The words at the end are shortened, and the name before them is not.
      tail: `תקציב ${'quarterly report of the region '.repeat(3)}final.pdf`,
      stem: `${'תקציב שנתי של האזור הצפוני '.repeat(4)}Q3.pdf`,
      latin: NAME,
    };
    await chips(page, Object.entries(names).map(([id, name]) => `<void-file-chip id="${id}" name="${name}" href="#f"></void-file-chip>`).join(''));
    expect(await page.locator('#tail .void-file-chip-stem').evaluateAll((els) => els.map((el) => el.scrollWidth > el.clientWidth))).toEqual([false, true]);
    for (const [id, name] of Object.entries(names)) {
      const chip = (await page.locator(`#${id}`).boundingBox())!;
      await page.locator(`#${id} a`).focus();
      await expect(whole(page)).toHaveCount(1);
      await expect(page.locator(`#${id} .void-file-chip-whole-name`)).toHaveText(name);
      await expect(whole(page).locator('span')).toHaveCSS('direction', id === 'latin' ? 'ltr' : 'rtl');
      // Over the chip, from its right edge, and clear of the left edge of the screen.
      const box = (await whole(page).boundingBox())!;
      expect(Math.abs(box.x + box.width - chip.x - chip.width)).toBeLessThanOrEqual(1);
      expect(box.x).toBeGreaterThanOrEqual(7);
      expect(box.y + box.height).toBeLessThanOrEqual(chip.y - 7);
    }
  });
});
