// SPDX-License-Identifier: MIT
//
// void-collapsible-actions: a CSS-only part for controls at the end of the trigger's row. They are the
// trigger's siblings, so no control is nested in a button; only the trigger toggles, whatever is pressed in
// the actions and however; and the actions stay on the trigger's row at every width while its text wraps.
// Morphs are in disclosure-notices-morph.spec.ts, touch targets in touch-targets.spec.ts.
import { test, expect, load, settle, styledBeforeScript, type Page } from '../helpers/test';

const events = (page: Page) => page.evaluate(() => (window as any).__events as string[]);

/** Boxes of a collapsible, inside its border, and of its parts. */
const boxes = (page: Page, id: string) =>
  page.evaluate((id) => {
    const host = document.getElementById(id)!;
    const box = (el: Element | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
    };
    const border = parseFloat(getComputedStyle(host).borderLeftWidth);
    const h = box(host)!;
    const trigger = host.querySelector(':scope > void-collapsible-trigger')!;
    const range = document.createRange();
    range.selectNodeContents(trigger);
    const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
    return {
      inner: { top: h.top + border, bottom: h.bottom - border, left: h.left + border, right: h.right - border },
      trigger: box(trigger)!,
      text: box(range as unknown as Element)!,
      lines,
      actions: box(host.querySelector(':scope > void-collapsible-actions')),
      controls: [...host.querySelectorAll(':scope > void-collapsible-actions > *')].map((c) => box(c)!),
      content: box(host.querySelector(':scope > void-collapsible-content'))!,
    };
  }, id);

test.describe('collapsible actions', () => {
  test.beforeEach(async ({ page }) => {
    await load(page, '/collapsible-actions');
    await page.evaluate(() => {
      (window as any).__events = [];
      (window as any).__nodes = [...document.querySelectorAll('#c, #c *')];
      const c = document.getElementById('c')!;
      for (const type of ['void-open', 'void-close']) c.addEventListener(type, (e) => { if (e.target === c) (window as any).__events.push(`${type}:${(e as CustomEvent).detail.reason}`); });
    });
  });

  test('a click on any control in the actions, or on the space between them, does not toggle', async ({ page }) => {
    for (const open of [false, true]) {
      await page.evaluate((o) => ((document.getElementById('c') as any).open = o), open);
      await settle(page);
      await page.locator('#c-edit').click();
      await page.locator('#c-native').click();
      await page.locator('#c-switch').click();
      await page.locator('#c-a').click({ position: { x: 2, y: 2 } });
      await page.locator('#c-more').click();
      await page.locator('#c-rename').click();
      await expect(page.locator('#c-rename')).toBeHidden();
      expect(await page.evaluate(() => (document.getElementById('c') as any).open)).toBe(open);
    }
    expect(await events(page)).toEqual([]);
  });

  test('Enter and Space on a control in the actions act on it and do not toggle', async ({ page }) => {
    await page.evaluate(() => {
      (window as any).__clicks = [];
      for (const id of ['c-edit', 'c-native']) document.getElementById(id)!.addEventListener('click', () => (window as any).__clicks.push(id));
    });
    for (const id of ['c-edit', 'c-native']) {
      await page.locator(`#${id}`).focus();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Space');
    }
    expect(await page.evaluate(() => (window as any).__clicks)).toEqual(['c-edit', 'c-edit', 'c-native', 'c-native']);
    await page.locator('#c-more').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#c-rename')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#c-rename')).toBeHidden();
    await expect(page.locator('#c')).not.toHaveAttribute('open');
    expect(await events(page)).toEqual([]);
  });

  test('the trigger still toggles by click, Enter and Space, and no node is moved', async ({ page }) => {
    const c = page.locator('#c');
    await page.locator('#c-t').click();
    await expect(c).toHaveAttribute('open', '');
    await expect(page.locator('#c-c')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(c).not.toHaveAttribute('open');
    await page.keyboard.press('Space');
    await expect(c).toHaveAttribute('open', '');
    expect(await events(page)).toEqual(['void-open:trigger', 'void-close:keyboard', 'void-open:keyboard']);
    expect(
      await page.evaluate(() => {
        const now = [...document.querySelectorAll('#c > *')];
        const was = ((window as any).__nodes as Element[]).filter((n) => n.parentElement?.id === 'c');
        return now.length === was.length && now.every((n, i) => n === was[i]);
      }),
    ).toBe(true);
    expect(await page.evaluate(() => [...document.getElementById('c')!.children].map((e) => e.localName))).toEqual([
      'void-collapsible-trigger', 'void-collapsible-actions', 'void-collapsible-content',
    ]);
  });

  test('no control is inside the button: the part is never defined and Tab goes trigger, then actions', async ({ page, browserName }) => {
    expect(await page.evaluate(() => customElements.get('void-collapsible-actions'))).toBeUndefined();
    await expect(page.locator('#c').getByRole('button', { name: 'Deploy hooks', exact: true })).toHaveAttribute('id', 'c-t');
    await expect(page.locator('#c-t').getByRole('button')).toHaveCount(0);
    await page.locator('#c-t').focus();
    // Safari's Tab skips buttons unless Option is held.
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
    expect(await page.evaluate(() => document.activeElement!.closest('#c-edit') !== null)).toBe(true);
  });

  test('a disabled collapsible does not toggle, and its actions work and do not fade', async ({ page }) => {
    await page.evaluate(() => document.getElementById('dis-edit')!.addEventListener('click', () => ((window as any).__dis = true)));
    await page.locator('#dis-edit').click();
    expect(await page.evaluate(() => (window as any).__dis)).toBe(true);
    await expect(page.locator('#dis')).not.toHaveAttribute('open');
    const opacity = (sel: string) => page.evaluate((s) => getComputedStyle(document.querySelector(s)!).opacity, sel);
    expect(await opacity('#dis')).toBe('1');
    expect(await opacity('#dis > void-collapsible-actions')).toBe('1');
    expect(await opacity('#dis > void-collapsible-trigger')).toBe('0.5');
  });

  for (const width of [1440, 390]) {
    test(`${width} px: actions share the trigger's row and the content spans both`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await settle(page);
      for (const id of ['c', 'long', 'word', 'dis']) {
        const b = await boxes(page, id);
        const a = b.actions!;
        const near = (x: number, y: number, what: string) => expect(Math.abs(x - y), `${id}: ${what} (${x}, ${y})`).toBeLessThanOrEqual(0.5);
        near(a.top, b.trigger.top, 'same top');
        near(a.bottom, b.trigger.bottom, 'same bottom');
        near(b.trigger.left, b.inner.left, 'trigger starts at the frame');
        near(a.left, b.trigger.right, 'actions start where the trigger ends');
        near(a.right, b.inner.right, 'actions end at the frame');
        expect(b.text.right, `${id}: the text stays in the trigger`).toBeLessThanOrEqual(b.trigger.right + 0.5);
        // One line of controls, none past the frame.
        for (const c of b.controls) {
          expect(c.left).toBeGreaterThanOrEqual(a.left);
          expect(c.right).toBeLessThanOrEqual(a.right + 0.5);
          near((c.top + c.bottom) / 2, (a.top + a.bottom) / 2, 'control centred on the row');
        }
        near(b.content.left, b.inner.left, 'content starts at the frame');
        near(b.content.right, b.inner.right, 'content ends at the frame');
        near(b.content.top, b.trigger.bottom, 'content is under the row');
      }
      const long = await boxes(page, 'long');
      if (width === 390) expect(long.lines, 'the text wraps').toBeGreaterThan(1);
      const plain = await boxes(page, 'plain');
      expect(plain.actions).toBeNull();
      expect(plain.trigger.right, 'without actions the trigger fills the row').toBeCloseTo(plain.inner.right, 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'no sideways overflow').toBeLessThanOrEqual(0);
    });
  }
});

test('nothing on the row moves when the script loads', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route('**/build/ui.js', async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto('/collapsible-actions', { waitUntil: 'commit' });
  await styledBeforeScript(page);
  expect(await page.evaluate(() => !!customElements.get('void-collapsible'))).toBe(false);
  const before = await boxes(page, 'long');
  release();
  await page.waitForFunction(() => !!customElements.get('void-collapsible') && !!customElements.get('void-button'));
  await settle(page);
  const after = await boxes(page, 'long');
  for (const part of ['trigger', 'actions', 'content'] as const) {
    for (const side of ['left', 'width', 'height'] as const) {
      expect(Math.abs(after[part]![side] - before[part]![side]), `${part} ${side}`).toBeLessThanOrEqual(0.5);
    }
  }
});
