// SPDX-License-Identifier: MIT
//
// void-file-chip-actions: a CSS-only part for the author's own controls, inside the chip after the download
// arrow and before the remove button. They lie over the chip's stretched link, so pressing them never downloads
// the file; the name gives way to them; and the component keeps the author's nodes through every state and a
// morph, with focus and an open menu. Touch targets are in touch-targets.spec.ts.
import { test, expect, load, settle, type Page } from '../helpers/test';

const CHIPS = ['ready', 'long', 'full', 'up', 'bad', 'plain', 'rtl', 'rtl-bad'];

test.beforeEach(async ({ page }) => {
  await load(page, '/file-chip-actions');
  // What the link would do, without leaving the page: each press of it is counted.
  await page.evaluate(() => {
    const w = window as any;
    w.__downloads = [];
    w.__selected = [];
    document.addEventListener('click', (e) => {
      const link = (e.target as Element).closest('a[download]');
      if (!link) return;
      e.preventDefault();
      w.__downloads.push(link.closest('void-file-chip')!.id);
    });
    document.addEventListener('void-select', (e) => w.__selected.push((e as CustomEvent).detail.value), true);
  });
});

const downloads = (page: Page) => page.evaluate(() => (window as any).__downloads as string[]);
const selected = (page: Page) => page.evaluate(() => (window as any).__selected as string[]);

for (const width of [1280, 390]) {
  test(`the actions are inside the chip at ${width}px, in every state, and nothing overlaps them`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await settle(page);
    for (const id of CHIPS) {
      const m = await page.locator(`#${id}`).evaluate((chip) => {
        const rtl = getComputedStyle(chip).direction === 'rtl';
        const edge = parseFloat(getComputedStyle(chip).borderLeftWidth);
        // Mirrored for right to left, so that "left" is the start everywhere.
        const box = (el: Element | null) => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { left: rtl ? -r.right : r.left, right: rtl ? -r.left : r.right, top: r.top, bottom: r.bottom };
        };
        const part = chip.querySelector('void-file-chip-actions')!;
        const text = chip.querySelector('.void-file-chip-text')!;
        const stem = chip.querySelector('.void-file-chip-stem')!;
        const link = !!chip.querySelector('a.void-file-chip-name');
        return {
          edge,
          chip: box(chip)!,
          part: box(part)!,
          text: box(text)!,
          extension: box(chip.querySelector('.void-file-chip-extension'))!,
          retry: box(chip.querySelector('.void-file-chip-retry')),
          remove: box(chip.querySelector('.void-file-chip-remove')),
          controls: [...part.querySelectorAll('void-button')].map((b) => ({ ...box(b)!, width: b.getBoundingClientRect().width })),
          small: parseFloat(getComputedStyle(chip.querySelector('.void-file-chip-remove') ?? part).height),
          arrow: link ? parseFloat(getComputedStyle(text, '::after').width) : 0,
          cut: stem.scrollWidth > stem.clientWidth,
          width: chip.getBoundingClientRect().width,
        };
      });
      const at = `${id}: ${JSON.stringify(m)}`;
      expect(m.part.left, at).toBeGreaterThan(m.chip.left + m.edge);
      expect(m.part.right, at).toBeLessThan(m.chip.right - m.edge);
      expect(m.part.top, at).toBeGreaterThan(m.chip.top + m.edge);
      expect(m.part.bottom, at).toBeLessThan(m.chip.bottom - m.edge);
      expect(m.width, at).toBeLessThanOrEqual(272.5);
      // One row of whole small buttons.
      expect(new Set(m.controls.map((c) => Math.round(c.top))).size, at).toBe(1);
      for (const c of m.controls) expect(Math.abs(c.width - m.small), at).toBeLessThanOrEqual(0.5);
      // Name (and arrow), Retry, actions, remove.
      expect(m.extension.right + m.arrow, at).toBeLessThanOrEqual(m.part.left);
      expect(m.text.right, at).toBeLessThanOrEqual((m.retry ?? m.part).left);
      if (m.retry) expect(m.retry.right, at).toBeLessThanOrEqual(m.part.left);
      if (m.remove) expect(m.part.right, at).toBeLessThanOrEqual(m.remove.left);
      expect(m.cut, at).toBe(id !== 'ready' && id !== 'plain');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('the actions add nothing to a chip that has none', async ({ page }) => {
  const box = (id: string) => page.locator(`#${id}`).evaluate((el) => {
    const r = (s: string) => el.querySelector(s)!.getBoundingClientRect();
    const h = el.getBoundingClientRect();
    return { height: h.height, media: r('.void-file-chip-media').left - h.left, end: h.right - r('.void-file-chip-text').right, box: r('.void-file-chip-end').width };
  });
  const none = await box('none');
  // 12px of padding and the 1px edge, with no gap for an empty place.
  expect(none).toMatchObject({ end: 13, box: 0 });
  expect((await box('ready')).height).toBeCloseTo(none.height);
  expect(await page.evaluate(() => customElements.get('void-file-chip-actions'))).toBeUndefined();
});

test('pressing an action or a menu item never downloads; the rest of the chip does', async ({ page }) => {
  await page.locator('#full-star').click();
  await page.locator('#ready-act').click();
  await expect(page.locator('#ready-menu')).toHaveAttribute('open', '');
  await page.locator('#ready-menu').getByRole('menuitem', { name: 'Rename' }).click();
  await expect(page.locator('#ready-menu')).not.toHaveAttribute('open', '');
  // Between two actions is theirs too.
  const [star, act] = [(await page.locator('#full-star').boundingBox())!, (await page.locator('#full-act').boundingBox())!];
  await page.mouse.click((star.x + star.width + act.x) / 2, star.y + star.height / 2);
  expect(await selected(page)).toEqual(['rename']);
  expect(await downloads(page)).toEqual([]);

  const chip = (await page.locator('#ready').boundingBox())!;
  const button = (await page.locator('#ready-act').boundingBox())!;
  // At the icon, and at the arrow beside the actions.
  await page.mouse.click(chip.x + 10, chip.y + 10);
  await page.mouse.click(button.x - 8, chip.y + chip.height / 2);
  expect(await downloads(page)).toEqual(['ready', 'ready']);
});

test('the keyboard reaches link, Retry, actions and remove in that order, and each does its own thing', async ({ page, browserName }) => {
  // Safari leaves links out of the Tab order unless Option is held.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  const names = async (id: string, steps: number) => {
    const out: string[] = [];
    for (let i = 0; i < steps; i++) {
      out.push(await page.evaluate(() => document.activeElement!.getAttribute('aria-label') ?? ''));
      await page.keyboard.press(tab);
    }
    return out.map((n) => n.split(' ')[0]);
  };
  await page.locator('#full a').focus();
  expect(await names('full', 4)).toEqual(['Download', 'Star', 'Options', 'Remove']);
  await page.locator('#bad .void-file-chip-retry').focus();
  expect(await names('bad', 4)).toEqual(['Retry', 'Star', 'Options', 'Remove']);

  await page.locator('#ready a').focus();
  await page.keyboard.press('Enter');
  expect(await downloads(page)).toEqual(['ready']);
  await page.keyboard.press(tab);
  await expect(page.locator('#ready-act')).toBeFocused();
  // The action draws its own ring, and the chip none.
  const ring = await page.locator('#ready').evaluate((chip) => [getComputedStyle(chip), getComputedStyle(chip.querySelector('void-button')!)].map((s) => (s.outlineStyle === 'none' ? 0 : parseFloat(s.outlineWidth))));
  expect(ring[0]).toBe(0);
  expect(ring[1]).toBeGreaterThan(0);
  await page.keyboard.press('Enter');
  await expect(page.locator('#ready-menu').getByRole('menuitem', { name: 'Rename' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('#ready-act')).toBeFocused();
  expect(await selected(page)).toEqual(['delete']);
  expect(await downloads(page)).toEqual(['ready']);
});

test('an open menu and its focus survive a change of progress, error and href, and a morph', async ({ page }) => {
  await page.locator('#up-act').focus();
  await page.keyboard.press('Enter');
  const menu = page.locator('#up-menu');
  const item = menu.getByRole('menuitem', { name: 'Rename' });
  await expect(item).toBeFocused();
  await page.evaluate(() => {
    const w = window as any;
    w.__item = document.activeElement;
    w.__closed = 0;
    document.getElementById('up-menu')!.addEventListener('void-close', () => w.__closed++);
  });
  const kept = async (what: string) => {
    await settle(page);
    await expect(item, what).toBeVisible();
    await expect(item, what).toBeFocused();
    expect(await page.evaluate(() => [(window as any).__item === document.activeElement, (window as any).__closed]), what).toEqual([true, 0]);
  };
  for (const [name, value] of [['progress', '80'], ['error', 'Connection lost'], ['error', null], ['progress', null], ['href', '/files/diagram.svg'], ['href', '/files/diagram.svg?sig=2']] as const) {
    await page.evaluate(([n, v]) => {
      const chip = document.getElementById('up')!;
      if (v === null) chip.removeAttribute(n!);
      else chip.setAttribute(n!, v!);
    }, [name, value]);
    await kept(`${name}=${value}`);
  }
  await page.evaluate(() => {
    const chip = document.getElementById('up') as HTMLElement & { voidBeforeMorph(incoming: Element): void };
    chip.voidBeforeMorph(chip.cloneNode(false) as Element);
    chip.setAttribute('href', '/files/diagram.svg?sig=3');
  });
  await kept('morph');
  await expect(page.locator('#up a')).toHaveAttribute('href', '/files/diagram.svg?sig=3');
  await page.keyboard.press('Escape');
  await expect(page.locator('#up-act')).toBeFocused();
  expect(await downloads(page)).toEqual([]);
});
