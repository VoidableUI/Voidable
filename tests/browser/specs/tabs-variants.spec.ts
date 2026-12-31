// SPDX-License-Identifier: MIT
//
// void-tabs variants: folder (default), strip, enclosed, underline, segmented. Checked in a real
// browser: the default is folder before and after the upgrade (server markup carries no variant
// attribute); the selected tab is a hole in the baseline (no line under it, its outline meets its
// neighbours' baseline), with no tab changing size when the selection moves; that holds inside a card
// and in a row scrolled sideways (nothing reaches outside the row); disabled tabs are ink, not opacity;
// the size steps; the Loft and Slab skins; dark and light; forced colours.
import { test, expect, load, settle, styledBeforeScript, type Page } from '../helpers/test';

const VARIANTS = ['folder', 'strip', 'enclosed', 'underline', 'segmented'] as const;
const OPEN = ['folder', 'strip', 'enclosed'] as const;

async function loadWith(page: Page, { skin = 'none', theme = 'light' }: { skin?: string; theme?: string } = {}) {
  await load(page, `/tabs-variants?theme=${theme}`);
  // Measure colours at rest, not part-way through a transition.
  await page.evaluate(() => document.documentElement.setAttribute('data-anim-speed', 'off'));
  await settle(page);
  await transitionsDone(page, 'main');
  if (skin === 'none') return;
  await page.addStyleTag({ url: `/build/${skin}.css` });
  await page.evaluate((s) => document.documentElement.setAttribute('data-void-skin', s), skin);
  await settle(page);
}

/** Geometry and the drawn lines of every tab of one void-tabs. */
const tabs = (page: Page, id: string) =>
  page.evaluate((id) => {
    const host = document.getElementById(id)!;
    const list = host.querySelector('void-tabs-list')!;
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    const triggers = [...list.querySelectorAll('void-tabs-trigger')].map((t) => {
      const cs = getComputedStyle(t);
      const before = getComputedStyle(t, '::before');
      return {
        value: t.getAttribute('value'),
        active: t.hasAttribute('active'),
        box: box(t),
        bottom: parseFloat(cs.borderBottomWidth),
        bottomStyle: cs.borderBottomStyle,
        bottomColor: cs.borderBottomColor,
        top: parseFloat(cs.borderTopWidth),
        topColor: cs.borderTopColor,
        background: cs.backgroundColor,
        color: cs.color,
        opacity: cs.opacity,
        boxShadow: cs.boxShadow,
        barImage: cs.backgroundImage,
        before: {
          content: before.content,
          left: parseFloat(before.borderLeftWidth),
          leftColor: before.borderLeftColor,
          top: parseFloat(before.borderTopWidth),
          topColor: before.borderTopColor,
          bottom: parseFloat(before.borderBottomWidth),
          boxShadow: before.boxShadow,
          height: parseFloat(before.height),
        },
      };
    });
    const ls = getComputedStyle(list);
    const after = getComputedStyle(list, '::after');
    return {
      variant: host.getAttribute('variant'),
      list: box(list),
      listBackground: ls.backgroundColor,
      scroll: { left: list.scrollLeft, width: list.scrollWidth, client: list.clientWidth, height: list.scrollHeight, clientHeight: list.clientHeight },
      afterBottom: parseFloat(after.borderBottomWidth),
      afterBackground: after.backgroundColor,
      triggers,
      page: getComputedStyle(document.body).backgroundColor,
      text: getComputedStyle(document.documentElement).getPropertyValue('--void-color-text'),
    };
  }, id);

/** Waits until no colour transition under the root is still running (the row's scroll-driven fade never ends, so it is left out). */
const transitionsDone = (page: Page, selector: string) =>
  page.locator(selector).evaluate(async (root) => {
    const running = () => root.getAnimations({ subtree: true }).filter((a) => a instanceof CSSTransition && a.playState === 'running');
    for (let guard = 0; guard < 20 && running().length; guard++) await Promise.allSettled(running().map((a) => a.finished));
  });

const transparent = 'rgba(0, 0, 0, 0)';

test.describe('default variant', () => {
  test('server markup with no variant is drawn as folder before the upgrade, and does not shift when it upgrades', async ({ page }) => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    await page.route('**/build/ui.js', async (route) => {
      await gate;
      await route.continue();
    });
    await page.goto('/tabs-variants?theme=light', { waitUntil: 'commit' });
    await styledBeforeScript(page);
    expect(await page.evaluate(() => !!customElements.get('void-tabs'))).toBe(false);
    const before = await tabs(page, 'ssr');
    expect(before.variant).toBeNull();
    const open = before.triggers[0]!;
    expect(open.active).toBe(true);
    // The outline of the open tab and its cap, and no line under it.
    expect(open.before.content).not.toBe('none');
    expect(open.before.left).toBeGreaterThanOrEqual(1);
    expect(open.barImage).toContain('linear-gradient');
    expect(open.bottom).toBe(0);
    expect(before.triggers[1]!.bottom).toBeGreaterThanOrEqual(1);
    release();
    await page.waitForFunction(() => !!customElements.get('void-tabs') && !!customElements.get('void-button'));
    await settle(page);
    const after = await tabs(page, 'ssr');
    expect(after.variant).toBe('folder');
    for (const [i, t] of after.triggers.entries()) {
      for (const side of ['left', 'top', 'width', 'height'] as const) {
        expect(Math.abs(t.box[side] - before.triggers[i]!.box[side]), `tab ${i} ${side}`).toBeLessThanOrEqual(0.5);
      }
    }
    // The same drawing as an explicit variant="folder".
    const explicit = await tabs(page, 'folder');
    expect(after.triggers[0]!.before).toEqual(explicit.triggers[0]!.before);
    expect(after.triggers[1]!.bottomColor).toBe(explicit.triggers[1]!.bottomColor);
  });

  test('the variant property defaults to folder and reflects', async ({ page }) => {
    await loadWith(page);
    expect(await page.evaluate(() => (document.getElementById('ssr') as any).variant)).toBe('folder');
    await page.evaluate(() => ((document.getElementById('ssr') as any).variant = 'strip'));
    await settle(page);
    await expect(page.locator('#ssr')).toHaveAttribute('variant', 'strip');
  });
});

for (const theme of ['light', 'dark'] as const) {
  test.describe(`${theme}`, () => {
    for (const variant of VARIANTS) {
      test(`${variant}: the selected tab is marked, and no tab moves when the selection does`, async ({ page }) => {
        await loadWith(page, { theme });
        const before = await tabs(page, variant);
        const [sel, next] = before.triggers;
        expect(sel!.active).toBe(true);
        expect(sel!.color).not.toBe(next!.color);
        await page.locator(`#${variant} void-tabs-trigger[value="two"]`).click();
        await settle(page);
        await transitionsDone(page, `#${variant}`);
        const after = await tabs(page, variant);
        expect(after.triggers[1]!.active).toBe(true);
        for (const [i, t] of after.triggers.entries()) {
          expect(Math.abs(t.box.left - before.triggers[i]!.box.left), `tab ${i} left`).toBeLessThanOrEqual(0.5);
          expect(Math.abs(t.box.width - before.triggers[i]!.box.width), `tab ${i} width`).toBeLessThanOrEqual(0.5);
          expect(Math.abs(t.box.height - before.triggers[i]!.box.height), `tab ${i} height`).toBeLessThanOrEqual(0.5);
        }
      });

      test(`${variant}: a disabled tab is drawn with ink, at full opacity`, async ({ page }) => {
        await loadWith(page, { theme });
        const m = await tabs(page, variant);
        const disabled = m.triggers[3]!;
        expect(disabled.opacity).toBe('1');
        expect(disabled.color).not.toBe(m.triggers[1]!.color);
      });
    }

    for (const variant of OPEN) {
      test(`${variant}: the selected tab is a hole in the baseline, and its outline meets the neighbours' baseline`, async ({ page }) => {
        await loadWith(page, { theme });
        const m = await tabs(page, variant);
        const [sel, other] = m.triggers;
        expect(sel!.bottom).toBe(0);
        expect(other!.bottom).toBeGreaterThanOrEqual(1);
        expect(other!.bottomStyle).toBe('solid');
        expect(m.afterBottom).toBeGreaterThanOrEqual(1);
        // The outline runs to the foot of the tab: its sides are as tall as the tab (under the strip's cap).
        expect(sel!.before.height + sel!.top).toBeCloseTo(sel!.box.height, 0);
        expect(sel!.before.bottom).toBe(0);
        // Open: the selected tab has no fill of its own.
        expect(sel!.background).toBe(transparent);
      });
    }

    test('strip: the tray is filled, the cap is a real border, and hairlines separate tabs that are not selected', async ({ page }) => {
      await loadWith(page, { theme });
      const m = await tabs(page, 'strip');
      const [sel, b, c] = m.triggers;
      expect(b!.background).not.toBe(transparent);
      expect(m.afterBackground).toBe(b!.background);
      expect(sel!.top).toBe(2);
      expect(sel!.topColor).not.toBe(transparent);
      expect(b!.top).toBe(2);
      expect(b!.topColor).toBe(transparent);
      // A separator between the 2nd and 3rd tab (neither selected), none beside the selected tab.
      expect(c!.before.content).not.toBe('none');
      expect(c!.before.left).toBeGreaterThanOrEqual(1);
      expect(b!.before.content).toBe('none');
    });

    test('strip: --void-tabs-rule-between: none removes the separators', async ({ page }) => {
      await loadWith(page, { theme });
      await page.locator('#strip').evaluate((el) => el.style.setProperty('--void-tabs-rule-between', 'none'));
      const m = await tabs(page, 'strip');
      expect(m.triggers[2]!.before.left).toBe(0);
    });

    test('enclosed: the panel is framed and padded, and the cap is off by default', async ({ page }) => {
      await loadWith(page, { theme });
      const panel = await page.locator('#enclosed > void-tabs-content[active]').evaluate((el) => {
        const cs = getComputedStyle(el);
        return { left: parseFloat(cs.borderLeftWidth), bottom: parseFloat(cs.borderBottomWidth), top: parseFloat(cs.borderTopWidth), padding: parseFloat(cs.paddingLeft) };
      });
      expect(panel.left).toBeGreaterThanOrEqual(1);
      expect(panel.bottom).toBeGreaterThanOrEqual(1);
      expect(panel.top).toBe(0);
      expect(panel.padding).toBeGreaterThan(8);
      const m = await tabs(page, 'enclosed');
      expect(m.triggers[0]!.before.boxShadow).toMatch(/0px 0px 0px|none/);
    });

    test('underline: the selected tab has a fill and a 2px bar on the baseline', async ({ page }) => {
      await loadWith(page, { theme });
      const m = await tabs(page, 'underline');
      const [sel, other] = m.triggers;
      expect(sel!.background).not.toBe(transparent);
      expect(sel!.bottom).toBe(2);
      expect(sel!.bottomColor).not.toBe(other!.bottomColor);
      expect(Math.abs(sel!.box.bottom - other!.box.bottom)).toBeLessThanOrEqual(0.5);
    });

    test('segmented: a track like the segmented control; hover never fills an unselected tab', async ({ page }) => {
      await loadWith(page, { theme });
      const m = await tabs(page, 'segmented');
      const [sel, other] = m.triggers;
      expect(m.listBackground).not.toBe(transparent);
      expect(sel!.background).not.toBe(transparent);
      expect(sel!.background).not.toBe(m.listBackground);
      await page.locator('#segmented void-tabs-trigger[value="two"]').hover();
      await expect.poll(async () => (await tabs(page, 'segmented')).triggers[1]!.background).toBe(transparent);
      expect(other!.bottom).toBe(0);
      // Keeps the semantics of tabs.
      await expect(page.locator('#segmented void-tabs-list')).toHaveAttribute('role', 'tablist');
      await expect(page.locator('#segmented void-tabs-content[active]')).toHaveAttribute('role', 'tabpanel');
    });
  });
}

test.describe('inside a card', () => {
  for (const id of ['card-folder', 'card-strip', 'card-enclosed']) {
    test(`${id}: the open tab is transparent, so it takes the card's fill`, async ({ page }) => {
      await loadWith(page);
      const m = await tabs(page, id);
      expect(m.triggers[0]!.background).toBe(transparent);
      expect(m.triggers[0]!.bottom).toBe(0);
      expect(m.triggers[1]!.bottom).toBeGreaterThanOrEqual(1);
    });
  }
});

test.describe('a row scrolled sideways', () => {
  for (const variant of VARIANTS) {
    test(`${variant}: scrolled mid-row, the selected tab is whole and nothing reaches outside the row`, async ({ page }) => {
      await loadWith(page);
      const id = `scroll-${variant}`;
      await page.locator(`#${id} void-tabs-list`).evaluate((list) => {
        const t = list.querySelector('[active]') as HTMLElement;
        list.scrollLeft = t.offsetLeft - (list as HTMLElement).offsetLeft - (list.clientWidth - t.offsetWidth) / 2;
      });
      await settle(page);
      const m = await tabs(page, id);
      expect(m.scroll.width).toBeGreaterThan(m.scroll.client);
      expect(m.scroll.left).toBeGreaterThan(0);
      // No vertical overflow: nothing is clipped above or below the row.
      expect(m.scroll.height).toBe(m.scroll.clientHeight);
      const sel = m.triggers.find((t) => t.active)!;
      expect(sel.box.left).toBeGreaterThanOrEqual(m.list.left - 0.5);
      expect(sel.box.right).toBeLessThanOrEqual(m.list.right + 0.5);
      if ((OPEN as readonly string[]).includes(variant)) {
        expect(sel.bottom).toBe(0);
        expect(sel.before.height + sel.top).toBeCloseTo(sel.box.height, 0);
      }
    });
  }
});

test.describe('sizes', () => {
  for (const variant of VARIANTS) {
    test(`${variant}: sm, md and lg follow the control heights`, async ({ page }) => {
      await loadWith(page);
      const heights = await page.evaluate(async (variant) => {
        const holder = document.getElementById('sizes')!;
        holder.innerHTML = ['sm', 'md', 'lg']
          .map((s) => `<void-tabs id="size-${s}" variant="${variant}" size="${s}" value="a"><void-tabs-list><void-tabs-trigger value="a">A</void-tabs-trigger><void-tabs-trigger value="b">B</void-tabs-trigger></void-tabs-list><void-tabs-content value="a">A</void-tabs-content><void-tabs-content value="b">B</void-tabs-content></void-tabs>`)
          .join('');
        await (window as any).__settle(holder);
        return ['sm', 'md', 'lg'].map((s) => Math.round(document.querySelector(`#size-${s} void-tabs-list`)!.getBoundingClientRect().height));
      }, variant);
      // Tabs are the control heights (28, 36, 44); the segmented track is too, its tabs sit inside it.
      expect(heights).toEqual(variant === 'enclosed' ? [29, 37, 45] : [28, 36, 44]);
    });
  }
});

test.describe('skins', () => {
  // The skins' tokens for the default variant reach the others too. The default itself: tabs-outline.spec.ts.
  test('loft: no lines, and the selected tab is marked in every variant', async ({ page }) => {
    await loadWith(page, { skin: 'loft' });
    for (const variant of VARIANTS) {
      const m = await tabs(page, variant);
      const [sel, other] = m.triggers;
      expect(sel!.color, variant).not.toBe(other!.color);
      if (variant !== 'underline') expect(sel!.bottom, variant).toBe(0);
      expect(other!.bottom, variant).toBe(0);
    }
    // The tray with the selected tab cut out of it, and its bar.
    const strip = await tabs(page, 'strip');
    expect(strip.triggers[1]!.background).not.toBe(transparent);
    expect(strip.triggers[0]!.background).toBe(transparent);
    expect(strip.triggers[0]!.top).toBe(2);
    for (const variant of ['underline', 'segmented'] as const) {
      const m = await tabs(page, variant);
      expect(m.triggers[0]!.background, variant).not.toBe(m.triggers[1]!.background);
      expect(m.triggers[0]!.background, variant).not.toBe(m.listBackground);
    }
  });

  test('slab: a heavy baseline and a heavy bar; the open tab shows what is behind it, in ink', async ({ page }) => {
    await loadWith(page, { skin: 'slab' });
    for (const variant of OPEN) {
      const m = await tabs(page, variant);
      const [sel, other] = m.triggers;
      expect(sel!.background, variant).toBe(transparent);
      expect(sel!.before.left, variant).toBe(variant === 'enclosed' ? 0 : 2);
      expect(other!.bottom, variant).toBe(2);
      expect(sel!.color, variant).not.toBe(other!.color);
    }
    // Underline keeps the inverted fill of a selected item, with its ink: the label is never the colour of its fill.
    const underline = await tabs(page, 'underline');
    expect(underline.triggers[0]!.background).not.toBe(transparent);
    expect(underline.triggers[0]!.color).not.toBe(underline.triggers[0]!.background);
    expect(underline.triggers[0]!.bottom).toBe(4);
    const strip = await tabs(page, 'strip');
    expect(strip.triggers[1]!.background).toBe(transparent);
    expect(strip.triggers[2]!.before.left).toBeGreaterThanOrEqual(1);
  });
});

test.describe('forced colours', () => {
  test('the open tab keeps a visible marker when box-shadows are dropped', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await loadWith(page);
    for (const variant of ['folder', 'enclosed'] as const) {
      const m = await tabs(page, variant);
      expect(m.triggers[0]!.before.top, variant).toBeGreaterThanOrEqual(2);
    }
    const strip = await tabs(page, 'strip');
    expect(strip.triggers[0]!.top).toBe(2);
    const underline = await tabs(page, 'underline');
    expect(underline.triggers[0]!.bottom).toBe(2);
    const outline = await page.locator('#segmented void-tabs-trigger[active]').evaluate((el) => getComputedStyle(el).outlineWidth);
    expect(outline).toBe('2px');
  });
});
