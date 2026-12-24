// SPDX-License-Identifier: MIT
//
// void-log-view in a real browser: appending, following, search, ANSI colours, selection and copying, on
// pages/log-view.html. Only the lines in view are in the DOM, so most of this can only be seen with real layout.
import { createRequire } from 'node:module';
import { test, expect, load, settle, type Page } from '../helpers/test';

const BODY = '#log void-log-view-body';
const LATEST = '#log void-log-view-latest > button';

const numbered = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `line ${from + i}`);

/**
 * Waits until #log has drawn what it was given. It draws in an animation frame, and `settle` stops waiting for one
 * after 250 ms: an engine that has just started may take longer, and until then the log has no height to scroll.
 */
async function drawn(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => (document.getElementById('log') as any)._frame), { message: 'the log has no drawing left to do' }).toBe(0);
}

/** Appends to #log and waits for the drawing. */
async function append(page: Page, ...chunks: unknown[]): Promise<void> {
  await page.evaluate((items) => {
    for (const item of items) (document.getElementById('log') as any).append(item);
  }, chunks);
  await settle(page);
  await drawn(page);
}

const get = <T>(page: Page, property: string) => page.evaluate((p) => (document.getElementById('log') as any)[p] as T, property);

const place = (page: Page) =>
  page.locator(BODY).evaluate((b) => ({ top: b.scrollTop, fromEnd: b.scrollHeight - b.scrollTop - b.clientHeight }));

const fromEnd = async (page: Page) => (await place(page)).fromEnd;

/** Waits until the log has stopped scrolling. */
async function atRest(page: Page): Promise<void> {
  let last = -1;
  await expect.poll(async () => { const { top } = await place(page); const still = top === last; last = top; return still; }, { intervals: [100] }).toBe(true);
}

/** The text of the first line that is wholly in view. */
const firstInView = (page: Page) =>
  page.locator(BODY).evaluate((b) => {
    const edge = b.getBoundingClientRect().top;
    const row = [...b.querySelectorAll('[data-void-log-line]')].find((r) => r.getBoundingClientRect().top >= edge - 1);
    return row?.querySelector('[data-void-log-text]')?.textContent;
  });

/** The height of a line. */
const lineHeight = (page: Page) => page.locator(BODY).evaluate((b) => parseFloat(getComputedStyle(b).lineHeight));

/** Scrolls a log of `numbered` lines to its middle, waits until the lines there are drawn and returns the first one in view. */
async function scrollToMiddle(page: Page): Promise<string> {
  const line = await page.locator(BODY).evaluate((b) => {
    b.scrollTop = b.scrollHeight / 2;
    const { paddingTop, lineHeight } = getComputedStyle(b);
    return `line ${Math.ceil((b.scrollTop - parseFloat(paddingTop) - 1) / parseFloat(lineHeight))}`;
  });
  expect(line, 'the log scrolled away from its first line').not.toMatch(/^line -?0$/);
  await expect.poll(() => firstInView(page)).toBe(line);
  return line;
}

/** The text a copy of the current selection puts on the clipboard. */
const copied = (page: Page) =>
  page.evaluate(() => {
    let text = '';
    const read = (e: ClipboardEvent) => (text = e.clipboardData!.getData('text/plain'));
    document.addEventListener('copy', read, { once: true });
    document.execCommand('copy');
    return text;
  });

test.beforeEach(async ({ page }) => {
  await load(page, '/log-view');
  await page.evaluate(() => {
    const log = document.getElementById('log')!;
    (window as any).__events = [];
    for (const type of ['void-follow', 'void-unfollow']) log.addEventListener(type, (e) => (window as any).__events.push(`${type}:${(e as CustomEvent).detail.reason}`));
  });
});

const events = (page: Page) => page.evaluate(() => (window as any).__events as string[]);

test.describe('appending', () => {
  test('draws only the lines in view, each where it belongs', async ({ page }) => {
    await append(page, numbered(10_000));
    expect(await get(page, 'lineCount')).toBe(10_000);
    expect(await page.locator('#log [data-void-log-line]').count()).toBeLessThan(80);
    await scrollToMiddle(page);
    expect(await page.locator('#log [data-void-log-line]').count()).toBeLessThan(80);
  });

  test('a chunk without a newline stays open, per stream, and colours carry over', async ({ page }) => {
    await append(page, 'down', { text: 'oops\n', stream: 'stderr' }, 'loaded \x1b[3', '1mred\nstill red\x1b[0m plain\n');
    expect(await get(page, 'text')).toBe('downloaded red\noops\nstill red plain');
    await expect(page.locator('#log [data-ink="red"]')).toHaveText(['red', 'still red']);
  });

  test('markup in a line is text', async ({ page }) => {
    await append(page, ['<img src=x onerror="window.__xss = 1"><b>bold</b> &amp;']);
    await expect(page.locator('#log [data-void-log-text]')).toHaveText('<img src=x onerror="window.__xss = 1"><b>bold</b> &amp;');
    expect(await page.locator('#log img, #log b').count()).toBe(0);
    expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
  });

  test('max-lines drops the oldest and keeps the reader in place', async ({ page }) => {
    await page.evaluate(() => ((document.getElementById('log') as any).maxLines = 500));
    await append(page, numbered(500));
    const before = await scrollToMiddle(page);
    const { top } = await place(page);
    await append(page, numbered(50, 500));
    expect(await get(page, 'lineCount')).toBe(500);
    // The lines are taken out of the drawing once the reader has been still for a moment, and the log scrolls by as much.
    const shorter = top - 50 * (await lineHeight(page));
    await expect.poll(async () => Math.abs((await place(page)).top - shorter)).toBeLessThanOrEqual(1);
    expect(await firstInView(page)).toBe(before);
    expect(await get<string>(page, 'text')).toMatch(/^line 50\n/);
  });

  test('text the server wrote in the body becomes the first lines', async ({ page }) => {
    expect(await page.evaluate(() => (document.getElementById('server') as any).text)).toBe('first <line>\n  indented\nlast');
    await expect(page.locator('#server [data-void-log-line]')).toHaveCount(3);
  });
});

test.describe('following', () => {
  test('stays at the end; the wheel pauses it; the button resumes it', async ({ page }) => {
    await page.evaluate(() => ((document.getElementById('log') as any).follow = true));
    await append(page, numbered(500));
    expect(await fromEnd(page)).toBeLessThanOrEqual(1);
    await append(page, numbered(500, 500));
    expect(await fromEnd(page)).toBeLessThanOrEqual(1);
    await expect(page.locator(LATEST)).toBeHidden();

    await page.locator(BODY).hover();
    await page.mouse.wheel(0, -300);
    await expect(page.locator('#log')).not.toHaveAttribute('follow');
    await expect(page.locator(LATEST)).toBeVisible();
    // The wheel may scroll smoothly: wait until it is still.
    let last = -1;
    await expect.poll(async () => { const { top } = await place(page); const still = top === last; last = top; return still; }).toBe(true);
    const before = await firstInView(page);
    await append(page, numbered(200, 1000));
    expect(await firstInView(page)).toBe(before);

    await page.locator(LATEST).click();
    await expect(page.locator('#log')).toHaveAttribute('follow', '');
    await expect.poll(() => fromEnd(page)).toBeLessThanOrEqual(1);
    await append(page, numbered(100, 1200));
    expect(await fromEnd(page)).toBeLessThanOrEqual(1);
    expect(await events(page)).toEqual(['void-follow:api', 'void-unfollow:scroll', 'void-follow:trigger']);
  });

  test('scrolling up holds while lines keep arriving every frame', async ({ page }) => {
    await page.evaluate(() => {
      const log = document.getElementById('log') as any;
      log.follow = true;
      log.append(Array.from({ length: 1000 }, (_, i) => `line ${i}`));
      const more = () => { log.append(['more']); (window as any).__feed = requestAnimationFrame(more); };
      more();
    });
    await settle(page);
    await expect(page.locator('#log [data-void-log-line]').last()).toBeInViewport();
    await page.locator(BODY).hover();
    await page.mouse.wheel(0, -200);
    await expect(page.locator('#log')).not.toHaveAttribute('follow');
    await expect.poll(() => fromEnd(page)).toBeGreaterThan(150);
    await page.evaluate(() => cancelAnimationFrame((window as any).__feed));
  });

  test('a full log can be scrolled while it drops a line for every new one', async ({ page }) => {
    await page.evaluate(() => {
      const log = document.getElementById('log') as any;
      log.maxLines = 5000;
      log.follow = true;
      let n = 0;
      log.append(Array.from({ length: 5000 }, () => `line ${n++}`));
      const more = () => { log.append([`line ${n++}`]); (window as any).__feed = requestAnimationFrame(more); };
      more();
    });
    await settle(page);
    await expect(page.locator('#log [data-void-log-line]').last()).toBeInViewport();
    const lineNumber = async () => Number((await firstInView(page))!.slice(5));
    await page.locator(BODY).hover();
    await page.mouse.wheel(0, -200);
    await expect(page.locator('#log')).not.toHaveAttribute('follow');
    const before = await lineNumber();
    await page.mouse.wheel(0, -2000);
    await expect.poll(lineNumber).toBeLessThan(before - 60);
    // At rest the reader keeps the line they are on.
    let last = -1;
    await expect.poll(async () => { const now = await lineNumber(); const still = now === last; last = now; return still; }, { intervals: [250] }).toBe(true);
    await page.evaluate(() => cancelAnimationFrame((window as any).__feed));
    expect(await get(page, 'lineCount')).toBe(5000);
  });

  test('the keyboard pauses and resumes it, and focus is not lost with the button', async ({ page }) => {
    await page.evaluate(() => ((document.getElementById('log') as any).follow = true));
    await append(page, numbered(500));
    await page.locator(BODY).focus();
    await page.keyboard.press('PageUp');
    await expect(page.locator('#log')).not.toHaveAttribute('follow');
    // WebKit drops a key that is pressed while the scroll of the last one is under way, in any scrolling box.
    await atRest(page);
    await page.keyboard.press('End');
    await expect(page.locator('#log')).toHaveAttribute('follow', '');
    await atRest(page);
    await page.keyboard.press('Home');
    await expect(page.locator('#log')).not.toHaveAttribute('follow');
    await page.locator(LATEST).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator(BODY)).toBeFocused();
    await expect.poll(() => fromEnd(page)).toBeLessThanOrEqual(1);
  });

  test('reaching the end does not start it in a log that never followed', async ({ page }) => {
    await append(page, numbered(500));
    await page.locator(BODY).evaluate((b) => (b.scrollTop = b.scrollHeight));
    await settle(page);
    await expect(page.locator('#log')).not.toHaveAttribute('follow');
    expect(await events(page)).toEqual([]);
  });

  test('stays at the end when it is resized, and when it was hidden', async ({ page }) => {
    await page.evaluate(() => ((document.getElementById('log') as any).follow = true));
    await append(page, numbered(500));
    await page.locator(BODY).evaluate((b) => (b.style.flexBasis = '120px'));
    await settle(page);
    expect(await fromEnd(page)).toBeLessThanOrEqual(1);
    await page.locator('#log').evaluate((l: HTMLElement) => (l.hidden = true));
    await append(page, numbered(500, 500));
    await page.locator('#log').evaluate((l: HTMLElement) => (l.hidden = false));
    await settle(page);
    await expect(page.locator('#log')).toHaveAttribute('follow', '');
    await expect.poll(() => fromEnd(page)).toBeLessThanOrEqual(1);
    await expect(page.locator('#log [data-void-log-line]').last()).toHaveText('line 999');
  });
});

test.describe('search', () => {
  const input = (page: Page) => page.getByRole('searchbox', { name: 'Search the log' });
  const count = (page: Page) => page.locator('#log void-log-view-count');
  const current = (page: Page) => page.locator('#log mark[aria-current="true"]');

  test('counts, moves, wraps around and scrolls to the match', async ({ page }) => {
    await append(page, numbered(3000).map((l, i) => (i % 1000 === 500 ? `${l} Needle.*` : l)));
    await input(page).fill('needle.*');
    await expect(count(page)).toHaveText('1 of 3');
    await expect(current(page)).toBeInViewport();
    await expect(page.locator('#log [data-void-log-line]:has(mark)')).toHaveText('line 500 Needle.*');
    await page.keyboard.press('Enter');
    await expect(count(page)).toHaveText('2 of 3');
    await expect(page.locator('#log [data-void-log-line]:has(mark)')).toHaveText('line 1500 Needle.*');
    await page.getByRole('button', { name: 'Next match' }).click();
    await page.getByRole('button', { name: 'Next match' }).click();
    await expect(count(page)).toHaveText('1 of 3');
    await page.getByRole('button', { name: 'Previous match' }).click();
    await expect(count(page)).toHaveText('3 of 3');
    await expect(page.locator('#log [role="status"]')).toHaveText('3 of 3');
    await input(page).fill('nothing like it');
    await expect(count(page)).toHaveText('No matches');
    await page.keyboard.press('Escape');
    await expect(input(page)).toHaveValue('');
    await expect(count(page)).toHaveText('');
    await expect(page.locator('#log mark')).toHaveCount(0);
  });

  test('stops following, and finds lines that arrive later', async ({ page }) => {
    await page.evaluate(() => ((document.getElementById('log') as any).follow = true));
    await append(page, numbered(500));
    await input(page).fill('line 7');
    await expect(page.locator('#log')).not.toHaveAttribute('follow');
    expect(await events(page)).toEqual(['void-follow:api', 'void-unfollow:find']);
    const before = await get<number>(page, 'matchCount');
    await append(page, ['line 7 again']);
    expect(await get(page, 'matchCount')).toBe(before + 1);
  });

  test('a match across a colour change is one match, and a far one is scrolled to sideways', async ({ page }) => {
    await append(page, [`${'x'.repeat(400)} \x1b[31mfoo\x1b[0mbar`]);
    await input(page).fill('foobar');
    await expect(count(page)).toHaveText('1 of 1');
    await expect(current(page)).toHaveText(['foo', 'bar']);
    await expect(current(page).first()).toBeInViewport();
  });

  test('Control + F is the browser\'s until the application binds it', async ({ page }) => {
    await append(page, numbered(5));
    const press = () =>
      page.locator(BODY).evaluate((b) => {
        const e = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true });
        b.dispatchEvent(e);
        return e.defaultPrevented;
      });
    expect(await press()).toBe(false);
    await page.locator('#log').evaluate((l) => l.setAttribute('keys', '{"search":["Control+f"]}'));
    expect(await press()).toBe(true);
    await expect(input(page)).toBeFocused();
  });
});

test.describe('colours, time and stream', () => {
  const token = (page: Page, name: string) =>
    page.evaluate((n) => {
      const probe = document.createElement('i');
      probe.style.color = `var(${n})`;
      document.getElementById('log')!.appendChild(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    }, name);

  test('ANSI colours are the theme\'s tokens', async ({ page }) => {
    await append(page, ['\x1b[31ma\x1b[0m \x1b[92mb\x1b[0m \x1b[38;5;33mc\x1b[0m \x1b[38;2;200;0;200md\x1b[0m \x1b[1me\x1b[0m \x1b[2mf\x1b[0m \x1b[42mg\x1b[0m \x1b]0;title\x07\x1b[2Kh']);
    await expect(page.locator('#log [data-void-log-text]')).toHaveText('a b c d e f g h');
    const css = (sel: string, prop: 'color' | 'fontWeight' | 'backgroundColor') => page.locator(`#log ${sel}`).evaluate((el, p) => getComputedStyle(el)[p as 'color'], prop);
    expect(await css('[data-ink="red"]', 'color')).toBe(await token(page, '--void-color-error'));
    expect(await css('[data-ink="green"]', 'color')).toBe(await token(page, '--void-color-success'));
    expect(await css('[data-ink="blue"]', 'color')).toBe(await token(page, '--void-color-info'));
    expect(await css('[data-ink="magenta"]', 'color')).toBe(await token(page, '--void-color-notice'));
    expect(await css('[data-dim]', 'color')).toBe(await token(page, '--void-color-text-muted'));
    expect(await css('[data-fill="green"]', 'backgroundColor')).toBe(await token(page, '--void-color-success-subtle'));
    expect(Number(await css('[data-bold]', 'fontWeight'))).toBeGreaterThanOrEqual(600);
  });

  test('show-time draws local times in a column of one width, and leaves a missing one empty', async ({ page }) => {
    await page.locator('#log').evaluate((l) => l.setAttribute('show-time', ''));
    await append(page, [{ text: 'one', time: '2026-01-02T03:04:05.678Z' }, { text: 'two' }, { text: 'three', time: Date.UTC(2026, 0, 2, 15, 4, 5) }]);
    const shown = await page.evaluate(() => new Date('2026-01-02T03:04:05.678Z').toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3 } as any));
    await expect(page.locator('#log time').first()).toHaveText(shown);
    await expect(page.locator('#log time').first()).toHaveAttribute('datetime', '2026-01-02T03:04:05.678Z');
    await expect(page.locator('#log time')).toHaveCount(2);
    const layout = await page.locator('#log [data-void-log-line]').evaluateAll((rows) =>
      rows.map((r) => ({ text: Math.round(r.querySelector('[data-void-log-text]')!.getBoundingClientRect().left), time: Math.round(r.querySelector('time')?.getBoundingClientRect().right ?? 0) })));
    expect(new Set(layout.map((l) => l.text)).size, 'the text starts at one edge').toBe(1);
    for (const l of layout) expect(l.time).toBeLessThan(l.text);
  });

  test('a line from stderr has a bar and says so', async ({ page }) => {
    await append(page, [{ text: 'fine', stream: 'stdout' }, { text: 'bad', stream: 'stderr' }]);
    await expect(page.locator('#log').getByRole('img', { name: 'Error output' })).toHaveCount(1);
    const bar = await page.locator('#log [data-void-log-stream]').evaluate((m) => ({ width: m.getBoundingClientRect().width, height: m.getBoundingClientRect().height }));
    expect(bar.width).toBeGreaterThanOrEqual(3);
    expect(bar.height).toBeGreaterThan(10);
  });
});

test.describe('copying', () => {
  test('the button copies the whole log, not only what is drawn', async ({ page, context, browserName }) => {
    if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await append(page, numbered(2000));
    const value = page.evaluate(() => new Promise<string>((r) => document.getElementById('log')!.addEventListener('void-copy', (e) => {
      // Read at once: the part is marked for two seconds only, which a busy machine may miss.
      (window as any).__marked = document.querySelector('#log void-log-view-copy')!.hasAttribute('copied');
      r((e as CustomEvent).detail.value);
    }, { once: true })));
    await page.getByRole('button', { name: 'Copy log' }).click();
    expect(await value).toBe(numbered(2000).join('\n'));
    expect(await page.evaluate(() => (window as any).__marked)).toBe(true);
    await expect(page.locator('#log [role="status"]')).toHaveText('Copied');
    if (browserName === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(numbered(2000).join('\n'));
  });

  test('a copy the browser refuses is said and shown, then cleared', async ({ page }) => {
    await append(page, ['one']);
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new DOMException('no', 'NotAllowedError')) } });
      document.execCommand = () => false;
    });
    await page.getByRole('button', { name: 'Copy log' }).click();
    await expect(page.locator('#log [role="status"]')).toHaveText('Could not copy');
    const part = page.locator('#log void-log-view-copy');
    await expect(part).not.toHaveAttribute('copied');
    await expect(part).not.toHaveAttribute('failed', { timeout: 6000 });
  });

  test('a selection made with the mouse survives scrolling and copies the lines between, without times', async ({ page }) => {
    await page.locator('#log').evaluate((l) => l.setAttribute('show-time', ''));
    await append(page, numbered(1000).map((text) => ({ text, time: 0, stream: 'stderr' })));
    const at = async (text: string) => (await page.locator('#log [data-void-log-text]').getByText(text, { exact: true }).boundingBox())!;
    const from = await at('line 2');
    await page.mouse.move(from.x + 1, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + 5, from.y + from.height / 2);
    // Far enough that line 2 would not be drawn if it held no end of the selection. In WebKit a turn of the wheel is
    // cut short while a button is held, in any scrolling box, so it is turned until the log is there.
    await expect.poll(async () => { await page.mouse.wheel(0, 4000); return (await place(page)).top; }, { intervals: [50] }).toBeGreaterThan(1000);
    await atRest(page);
    await settle(page);
    const last = (await firstInView(page))!;
    const n = Number(last.slice(5)) + 3;
    const to = await at(`line ${n}`);
    await page.mouse.move(to.x + to.width + 40, to.y + to.height / 2, { steps: 4 });
    await page.mouse.up();
    expect(await copied(page)).toBe(numbered(n - 1, 2).join('\n'));
    await page.locator('#log').evaluate((l) => l.setAttribute('copy-time', ''));
    expect(await copied(page)).toContain('\n1970-01-01T00:00:00.000Z line 4\n');
  });

  test('part of one line copies that part', async ({ page }) => {
    await append(page, ['plain \x1b[31mred\x1b[0m end']);
    await page.locator('#log [data-ink="red"]').evaluate((el) => {
      const range = document.createRange();
      range.setStart(el.previousSibling!, 3);
      range.setEnd(el.firstChild!, 2);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(range);
    });
    expect(await copied(page)).toBe('in re');
  });
});

test('passes axe with every ink, in dark and light', async ({ page }) => {
  await append(page, [...[30, 31, 32, 33, 34, 35, 36, 37, 90].flatMap((c) => [`\x1b[${c}mink ${c}\x1b[0m`, `\x1b[${c};${c + 10}mfill ${c}\x1b[0m`]), '\x1b[2mdim\x1b[0m', '\x1b[38;5;208morange\x1b[0m \x1b[38;5;205mpink\x1b[0m']);
  await append(page, [{ text: '\x1b[31mred\x1b[0m \x1b[34mblue\x1b[0m \x1b[2mdim\x1b[0m plain', stream: 'stderr', time: 0 }]);
  await page.locator('#log').evaluate((l) => { l.setAttribute('show-time', ''); (l as any).search('ink'); });
  await page.locator(BODY).evaluate((b) => (b.style.flexBasis = '600px'));
  await page.addScriptTag({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') });
  for (const scheme of ['dark', 'light']) {
    await page.evaluate((s) => document.documentElement.setAttribute('data-theme', s), scheme);
    await settle(page);
    const found = await page.evaluate(async () => ((await (window as any).axe.run('#log')).violations as any[]).map((v) => `${v.id}: ${v.nodes.map((n: any) => `${n.html} ${n.any[0]?.message ?? ''}`).join(' | ')}`));
    expect(found, scheme).toEqual([]);
  }
});
