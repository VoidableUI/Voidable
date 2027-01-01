// SPDX-License-Identifier: MIT
//
// void-save-bar, the bar for unsaved changes: at the bottom of the window while the page scrolls and in its own place
// at the end, edge to edge, never over a control that gets focus, with the author's labels, and read out by a status
// that was on the page before its text.
import { test, expect, load, settle, type Page } from '../helpers/test';
import { axTree } from '../screen-readers/trace';

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

async function open(page: Page, viewport: { width: number; height: number }, { query = '', changes = 3, dir = 'ltr' } = {}) {
  await page.setViewportSize(viewport);
  await load(page, `/save-bar${query}`);
  await page.evaluate(({ changes, dir }) => { document.documentElement.dir = dir; (window as any).showChanges(changes); }, { changes, dir });
  await settle(page);
}

const measure = (page: Page) =>
  page.evaluate(() => {
    const at = (id: string) => { const r = document.getElementById(id)!.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
    const rows = document.getElementById('rows')!.getBoundingClientRect();
    // The page's edges are its head's: rows with a control at their end stop at a readable width.
    const head = document.querySelector('void-page-head')!.getBoundingClientRect();
    const words = document.createRange();
    words.selectNodeContents(document.getElementById('text')!);
    const text = words.getBoundingClientRect();
    return {
      bar: at('bar'), main: at('main'), rows: { l: head.left, r: head.right, b: rows.bottom },
      text: { l: text.left, r: text.right, t: text.top, b: text.bottom },
      discard: document.getElementById('discard') ? at('discard') : null, save: at('save'),
      window: { w: document.documentElement.clientWidth, h: document.documentElement.clientHeight },
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

// Focus is polled below: WebKit scrolls to it a moment after the key press.
const scrollTo = (page: Page, y: number) => page.evaluate((y) => window.scrollTo(0, y), y);

for (const [name, viewport] of [['1440', DESKTOP], ['390', PHONE]] as const) {
  test(`${name}px: the bar stays at the bottom of the window while the page scrolls, and covers nothing at the end`, async ({ page }) => {
    await open(page, viewport);
    for (const y of [0, 300, 900]) {
      await scrollTo(page, y);
      const m = await measure(page);
      expect(m.bar.b).toBeCloseTo(m.window.h, 0);
      expect(m.rows.b, 'the page goes on under the bar').toBeGreaterThan(m.bar.t);
    }
    await scrollTo(page, 1e6);
    const end = await measure(page);
    expect(end.bar.b).toBeCloseTo(end.window.h, 0);
    expect(end.rows.b).toBeLessThanOrEqual(end.bar.t);
  });

  for (const dir of ['ltr', 'rtl']) {
    test(`${name}px, ${dir}: the bar is as wide as the page area and lines up with the page`, async ({ page }) => {
      await open(page, viewport, { dir });
      const m = await measure(page);
      expect(m.bar.l).toBeCloseTo(0, 0);
      expect(m.bar.r).toBeCloseTo(m.window.w, 0);
      expect(m.overflow).toBe(0);
      const [textEdge, rowsStart, saveEdge, rowsEnd] = dir === 'ltr' ? [m.text.l, m.rows.l, m.save.r, m.rows.r] : [m.text.r, m.rows.r, m.save.l, m.rows.l];
      expect(Math.abs(textEdge - rowsStart)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(saveEdge - rowsEnd)).toBeLessThanOrEqual(1);
    });
  }

  test(`${name}px: a control that gets focus with Tab, forwards or backwards, is never under the bar`, async ({ page }) => {
    await open(page, viewport);
    const under = () => page.evaluate(() => {
      const el = document.activeElement!;
      const bar = document.getElementById('bar')!.getBoundingClientRect();
      return el.classList.contains('control') ? { name: el.textContent, covered: el.getBoundingClientRect().bottom > bar.top - 4 } : null;
    });
    const seen = new Set<string>();
    await page.locator('.control').first().focus();
    for (let i = 0; i < 39; i++) {
      await expect.poll(under, `stop ${i + 1}`).toMatchObject({ covered: false });
      seen.add((await under())!.name!);
      await page.keyboard.press('Tab');
    }
    expect(seen.size).toBe(39);
    // Backwards, from a place where the controls before it are under the bar or below the window.
    await page.locator('.control').nth(30).evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
    await scrollTo(page, 0);
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Shift+Tab');
      await expect.poll(under, `stop ${i + 1} back`).toMatchObject({ covered: false });
    }
  });

  test(`${name}px: focus on the bar's own buttons does not scroll the page`, async ({ page }) => {
    await open(page, viewport);
    await scrollTo(page, 300);
    for (const id of ['discard', 'save']) {
      await page.locator(`#${id}`).evaluate((el: HTMLElement) => ((el.querySelector('button, a') as HTMLElement | null) ?? el).focus());
      await settle(page);
      expect(await page.evaluate(() => Math.round(window.scrollY)), id).toBe(300);
    }
  });

  test(`${name}px: hidden, the bar takes no space and the page keeps no room for it`, async ({ page }) => {
    await open(page, viewport, { changes: 0 });
    const state = () => page.evaluate(() => ({
      bar: document.getElementById('bar')?.getBoundingClientRect().height ?? 0,
      height: document.documentElement.scrollHeight,
      room: getComputedStyle(document.documentElement).scrollPaddingBottom,
    }));
    const hidden = await state();
    expect(hidden.bar).toBe(0);
    expect(hidden.room).toBe('auto');
    await page.evaluate(() => (window as any).showChanges(2));
    const shown = await state();
    expect(shown.height - hidden.height).toBeCloseTo(shown.bar, 0);
    await page.evaluate(() => { document.getElementById('bar')!.remove(); document.getElementById('status')!.remove(); });
    expect((await state()).height, 'as tall as a page without a bar').toBe(hidden.height);
  });
}

for (const [name, viewport] of [['1440', DESKTOP], ['390', PHONE]] as const) {
  // Whether the two buttons fit on one line of a phone depends on the font, so the taller bar is asked for.
  for (const [size, stacked] of [['100%', false], ['150%', false], ...(name === '390' ? [['100%', true], ['150%', true]] as const : [])] as const) {
    test(`${name}px, text at ${size}${stacked ? ', a button on each line' : ''}: a text field, a textarea and a select stop above the bar with Tab, Shift+Tab and focus(), in a form around the page and the bar`, async ({ page }) => {
      await open(page, viewport);
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = size;
        document.getElementById('rows')!.outerHTML = Array.from({ length: 16 }, (_, i) => {
          const control = [
            `<void-input name="f${i}" value="Value ${i + 1}"></void-input>`,
            `<void-textarea name="f${i}" rows="3" value="Value ${i + 1}"></void-textarea>`,
            `<void-select><select name="f${i}"><option>One</option><option>Two</option></select></void-select>`,
          ][i % 3];
          return `<void-field label="Field ${i + 1}" helper="Shown to everyone on the station.">${control}</void-field>`;
        }).join('');
        const form = document.createElement('form');
        document.getElementById('main')!.append(form);
        form.append(...['page', 'status', 'bar'].map((id) => document.getElementById(id)!));
      }, size);
      if (stacked) await page.addStyleTag({ content: '#bar void-button { min-width: 60% }' });
      await settle(page);
      if (stacked) {
        const between = await page.evaluate(() => document.getElementById('save')!.getBoundingClientRect().top - document.getElementById('discard')!.getBoundingClientRect().bottom);
        expect(between, 'the buttons are on two lines').toBeGreaterThanOrEqual(0);
      }
      const fields = page.locator('#page :is(input, textarea, select)');
      await expect(fields).toHaveCount(16);
      const clear = () => page.evaluate(() => document.getElementById('bar')!.getBoundingClientRect().top - document.activeElement!.getBoundingClientRect().bottom);
      await fields.first().focus();
      for (let i = 1; i < 16; i++) {
        await page.keyboard.press('Tab');
        await expect(fields.nth(i)).toBeFocused();
        await expect.poll(clear, `field ${i + 1}`).toBeGreaterThan(4);
      }
      // One of each kind, from the top of the page.
      for (const to of [10, 11, 12]) {
        for (const way of ['Shift+Tab', 'focus()']) {
          await page.evaluate(() => (document.activeElement as HTMLElement).blur());
          await fields.nth(to + 1).evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
          await scrollTo(page, 0);
          if (way === 'Shift+Tab') await page.keyboard.press(way);
          else await fields.nth(to).evaluate((el: HTMLElement) => el.focus());
          await expect(fields.nth(to)).toBeFocused();
          await expect.poll(clear, `field ${to + 1} with ${way}`).toBeGreaterThan(4);
        }
      }
    });
  }
}

test('the room follows data-void-save-bar on <html>, and a scroll-padding of the application wins', async ({ page }) => {
  await open(page, DESKTOP);
  const room = () => page.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingBottom);
  expect(await room()).toBe('136px');
  await page.evaluate(() => document.documentElement.style.setProperty('--void-save-bar-room', '200px'));
  expect(await room()).toBe('200px');
  await page.addStyleTag({ content: ':root { scroll-padding-block-end: 50px }' });
  expect(await room()).toBe('50px');
  await page.evaluate(() => { document.head.lastElementChild!.remove(); document.documentElement.removeAttribute('data-void-save-bar'); });
  expect(await room(), 'without the attribute, though the bar is shown').toBe('auto');
});

for (const [name, viewport] of [['1440', DESKTOP], ['390', PHONE]] as const) {
  test(`${name}px: in a shadow root, with the attribute on the <html> of the page, fields stop above the bar and the bar's buttons do not scroll the page`, async ({ page }) => {
    await open(page, viewport);
    await page.evaluate(() => {
      const shell = document.getElementById('shell')!;
      document.getElementById('rows')!.innerHTML = Array.from({ length: 16 }, (_, i) =>
        `<void-field label="Field ${i + 1}">${i % 2 ? `<void-textarea name="f${i}" rows="3"></void-textarea>` : `<void-input name="f${i}"></void-input>`}</void-field>`).join('');
      // The theme styles only its own tree, so an application in a shadow root brings it along.
      const css = [...document.styleSheets].map((s) => [...s.cssRules].map((r) => r.cssText).join('\n')).join('\n');
      const host = document.createElement('div');
      host.id = 'host';
      shell.replaceWith(host);
      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>${css}</style>`;
      root.append(shell);
    });
    await settle(page);
    const fields = page.locator('#page :is(input, textarea)');
    await expect(fields).toHaveCount(16);
    const clear = () => page.evaluate(() => {
      const root = document.getElementById('host')!.shadowRoot!;
      return root.getElementById('bar')!.getBoundingClientRect().top - root.activeElement!.getBoundingClientRect().bottom;
    });
    await fields.first().focus();
    for (let i = 1; i < 16; i++) {
      await page.keyboard.press('Tab');
      await expect(fields.nth(i)).toBeFocused();
      await expect.poll(clear, `field ${i + 1}`).toBeGreaterThan(4);
    }
    await scrollTo(page, 300);
    await page.locator('#save').evaluate((el: HTMLElement) => ((el.querySelector('button, a') as HTMLElement | null) ?? el).focus());
    await settle(page);
    expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(300);
  });
}

test('beside a sidebar the bar is as wide as the page area, not the window', async ({ page }) => {
  await open(page, DESKTOP, { query: '?side' });
  await scrollTo(page, 300);
  const m = await measure(page);
  expect(m.main.l).toBeGreaterThan(100);
  expect(m.bar.l).toBeCloseTo(m.main.l, 0);
  expect(m.bar.r).toBeCloseTo(m.window.w, 0);
  expect(m.bar.b).toBeCloseTo(m.window.h, 0);
  expect(m.text.l).toBeCloseTo(m.rows.l, 0);
});

test('on a page shorter than the window the bar is still at the bottom, also in a form around the page', async ({ page }) => {
  await open(page, DESKTOP, { query: '?short' });
  let m = await measure(page);
  expect(m.bar.b).toBeCloseTo(m.window.h, 0);
  await page.evaluate(() => { const main = document.getElementById('main')!; const form = document.createElement('form'); form.append(...main.children); main.append(form); });
  m = await measure(page);
  expect(m.bar.b).toBeCloseTo(m.window.h, 0);
  expect(m.bar.w).toBeCloseTo(m.window.w, 0);
});

for (const width of ['narrow', 'wide', 'full']) {
  test(`the bar lines up with a page of width="${width}"`, async ({ page }) => {
    await open(page, { width: 1900, height: 900 });
    await page.evaluate((width) => document.getElementById('page')!.setAttribute('width', width), width);
    const m = await measure(page);
    expect(Math.abs(m.text.l - m.rows.l)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(m.save.r - m.rows.r)).toBeLessThanOrEqual(1);
    expect(m.bar.w).toBeCloseTo(m.window.w, 0);
  });
}

test('on a phone the text has its own line and the two buttons share the one below it', async ({ page }) => {
  await open(page, PHONE);
  const m = await measure(page);
  expect(m.discard!.t).toBeGreaterThanOrEqual(m.text.b);
  expect(m.discard!.t).toBeCloseTo(m.save.t, 0);
  expect(m.discard!.w).toBeCloseTo(m.save.w, 0);
  expect(m.discard!.l).toBeCloseTo(m.rows.l, 0);
});

for (const size of ['100%', '200%']) {
  for (const label of ['Save changes', 'Review and publish all changes', 'Review the changes and publish them to every station in the network']) {
    for (const discard of [true, false]) {
      test(`390px, text at ${size}: "${label}" ${discard ? 'beside Discard' : 'without Discard'} fits, and focus stays clear of the bar`, async ({ page }) => {
        await open(page, PHONE);
        await page.evaluate(({ size, label, discard }) => {
          document.documentElement.style.fontSize = size;
          document.getElementById('save')!.textContent = label;
          if (!discard) document.getElementById('discard')!.remove();
          // The docs: for labels that wrap to more rows, the room comes from the bar's height.
          const bar = document.getElementById('bar')!;
          if (label.length > 40) new ResizeObserver(() => document.documentElement.style.setProperty('--void-save-bar-room', `${bar.offsetHeight + 16}px`)).observe(bar);
        }, { size, label, discard });
        await settle(page);
        const m = await measure(page);
        expect(m.overflow).toBeLessThanOrEqual(0);
        const inside = await page.evaluate(() => [...document.querySelectorAll('#bar void-button')].every((b) => {
          const words = document.createRange(); words.selectNodeContents(b);
          const t = words.getBoundingClientRect(), r = b.getBoundingClientRect(), bar = document.getElementById('bar')!.getBoundingClientRect();
          return t.left >= r.left && t.right <= r.right && t.top >= r.top - 1 && t.bottom <= r.bottom + 1 && r.left >= bar.left && r.right <= bar.right && r.bottom <= bar.bottom;
        }));
        expect(inside, 'every label is inside its button, and every button inside the bar').toBe(true);
        if (!discard) expect(m.save.w).toBeCloseTo(m.rows.r - m.rows.l, 0);
        await page.locator('.control').first().focus();
        for (let i = 0; i < 15; i++) {
          await page.keyboard.press('Tab');
          await expect.poll(() => page.evaluate(() => document.activeElement!.getBoundingClientRect().bottom <= document.getElementById('bar')!.getBoundingClientRect().top), `stop ${i + 2}`).toBe(true);
        }
      });
    }
  }
}

test('the status is in the accessibility tree before its text, and has the count when the bar appears and when it changes', async ({ page, browserName }) => {
  await open(page, DESKTOP, { changes: 0 });
  const status = page.getByRole('status');
  // The same element all along: a live region is read when the text of one that was already there changes.
  await expect(status).toHaveCount(1);
  await expect(status).toHaveText('');
  const before = await status.elementHandle();
  const changes = await page.evaluate(() => {
    const seen: string[] = ((window as any).__said = []);
    const el = document.getElementById('status')!;
    new MutationObserver(() => seen.push(el.textContent!)).observe(el, { childList: true, characterData: true, subtree: true });
    return getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility === 'visible';
  });
  expect(changes, 'rendered, so exposed, while the bar is hidden').toBe(true);

  for (const [count, text] of [[1, '1 unsaved change'], [2, '2 unsaved changes']] as const) {
    await page.evaluate((n) => (window as any).showChanges(n), count);
    await expect(status).toHaveCount(1);
    await expect(status).toHaveText(text);
    expect(await status.evaluate((el, old) => el === old, before)).toBe(true);
    expect(await page.locator('#main').ariaSnapshot()).toContain(`- status: ${text}`);
  }
  await page.evaluate(() => (window as any).showChanges(0));
  await expect(status).toHaveText('');
  expect(await page.evaluate(() => (window as any).__said)).toEqual(['1 unsaved change', '2 unsaved changes', '']);
  // Not drawn, and no part of the bar's layout.
  expect(await page.locator('#status').evaluate((el) => el.getBoundingClientRect().width)).toBeLessThanOrEqual(1);
  // Chromium's own tree has the empty status too.
  if (browserName === 'chromium') expect(await axTree(page)).toContain('status');
});
