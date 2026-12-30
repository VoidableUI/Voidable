// SPDX-License-Identifier: MIT
//
// Modern Web Guidance on interface behaviour (entry and exit motion, reduced
// motion, moving elements, content that find-in-page can reach, sorting, the bar
// under a tab), on the elements of @voidable/ui. A test is named after the id of
// its recommendation in ../manifest.json, which holds the full text; what an
// existing spec already proves is mapped there and not repeated here.
import { test, expect, load, settle, expectedFailure, type Page } from '../../helpers/test';

const mount = async (page: Page, html: string) => {
  await load(page, '/blank');
  await page.evaluate((html) => (document.getElementById('root')!.innerHTML = html), html);
  await settle(page);
};

test.describe('the bar of an underline tab list', () => {
  const TABS = (dir: string) => `<div dir="${dir}"><void-tabs id="t" variant="underline" value="a"><void-tabs-list aria-label="Sections">
    <void-tabs-trigger value="a">General</void-tabs-trigger><void-tabs-trigger value="b">Members and roles</void-tabs-trigger><void-tabs-trigger value="c">Billing</void-tabs-trigger></void-tabs-list>
    <void-tabs-content value="a">A</void-tabs-content><void-tabs-content value="b">B</void-tabs-content><void-tabs-content value="c">C</void-tabs-content></void-tabs></div>`;
  /** The bottom border of every tab (the bar is that of the selected one), its width between the corners, and where the label ends. */
  const bars = (page: Page) =>
    page.locator('#t void-tabs-trigger').evaluateAll((els) =>
      els.map((el) => {
        const cs = getComputedStyle(el);
        const text = document.createRange();
        text.selectNodeContents(el);
        const box = el.getBoundingClientRect();
        const visible = cs.borderBottomStyle === 'solid' && !/rgba\(.*, 0\)|transparent/.test(cs.borderBottomColor);
        return {
          active: el.hasAttribute('active'),
          bar: visible ? parseFloat(cs.borderBottomWidth) : 0,
          color: cs.borderBottomColor,
          sides: parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth),
          belowLabel: box.bottom - parseFloat(cs.borderBottomWidth) >= text.getBoundingClientRect().bottom,
        };
      }),
    );
  const transitions = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => a instanceof CSSTransition).length);
  /** Exactly the tab at `index` carries a 2px bar of a colour no other tab has, over its whole width and under its label. */
  const expectBarUnder = async (page: Page, index: number) => {
    await expect.poll(() => transitions(page)).toBe(0);
    const all = await bars(page);
    expect(all.map((b) => b.active)).toEqual(all.map((_, i) => i === index));
    expect(all[index]).toMatchObject({ bar: 2, sides: 0, belowLabel: true });
    all.forEach((b, i) => i !== index && expect(b.color === all[index].color && b.bar >= 2, `tab ${i} has the bar too`).toBe(false));
  };

  for (const [id, dir] of [['9c336684', 'ltr'], ['d62e3339', 'rtl']] as const) {
    test(`anchor-positioning-tab-underline/${id}: the bar is the bottom border of the selected tab and follows the selection (${dir})`, async ({ page }) => {
      await mount(page, TABS(dir));
      await expectBarUnder(page, 0);
      for (const [i, name] of [[1, 'Members and roles'], [2, 'Billing'], [0, 'General']] as const) {
        await page.getByRole('tab', { name }).click();
        await expectBarUnder(page, i);
      }
    });
  }

  test('anchor-positioning-tab-underline/88f09afe: with reduced motion nothing animates when the selection changes', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mount(page, TABS('ltr'));
    const running = await page.evaluate(async () => {
      const tabs = document.getElementById('t') as HTMLElement & { value: string; updateComplete: Promise<unknown> };
      let started = 0;
      tabs.addEventListener('transitionrun', () => started++);
      tabs.value = 'b';
      await tabs.updateComplete;
      let running = 0;
      for (let i = 0; i < 5; i++) {
        await new Promise((r) => requestAnimationFrame(r));
        running = Math.max(running, tabs.getAnimations({ subtree: true }).filter((a) => a instanceof CSSTransition && a.playState === 'running').length);
      }
      return { running, started };
    });
    expect(running).toEqual({ running: 0, started: 0 });
    await expectBarUnder(page, 1);
  });

  test('anchor-positioning-tab-underline/cb80368b: in a navigation menu, aria-current="page" moves with the current item', async ({ page }) => {
    await mount(page, `<void-nav-menu aria-label="Main">
      <void-nav-menu-item id="one" current><void-nav-menu-trigger><a href="#one">One</a></void-nav-menu-trigger></void-nav-menu-item>
      <void-nav-menu-item id="two"><void-nav-menu-trigger><a href="#two">Two</a></void-nav-menu-trigger></void-nav-menu-item></void-nav-menu>`);
    const current = page.locator('a[aria-current="page"]');
    await expect(current).toHaveText(['One']);
    await page.evaluate(() => {
      document.getElementById('one')!.removeAttribute('current');
      document.getElementById('two')!.setAttribute('current', '');
    });
    await expect(current).toHaveText(['Two']);
  });
});

test.describe('entry and exit', () => {
  type Overlay = { name: string; host: string; surface: string; modal: boolean };
  const DIALOG: Overlay = { name: 'dialog', host: '#dlg', surface: 'dialog', modal: true };
  const DRAWER: Overlay = { name: 'drawer', host: '#drw', surface: 'dialog', modal: true };
  const POPOVER: Overlay = { name: 'popover', host: '#pop-default', surface: 'void-popover-content', modal: false };

  type Reading = { shown: boolean; opacity: number; backdrop: number; moving: string[] };
  /**
   * Sets `open` and reads the surface at once, then on every frame until nothing of it is transitioning.
   * `start` and `middle` are read with its transitions, and those of its backdrop, paused as they begin and set
   * to their first moment and to halfway: however few frames a busy machine paints, they are the same. They are
   * null when nothing transitions. The transitions then run on from halfway.
   * `opacity` and `backdrop` are how opaque each is drawn, 0 to 1, whatever fades it: its opacity, an opacity() filter, or
   * the alpha of its colour as a share of the most it reaches (in WebKit the theme fades a dialog in with the last two).
   */
  const run = (page: Page, o: Overlay, open: boolean): Promise<{ start: Reading | null; middle: Reading | null; frames: Reading[] }> =>
    page.evaluate(
      async ({ o, open }) => {
        const host = document.querySelector(o.host) as HTMLElement & { open: boolean; updateComplete: Promise<unknown> };
        const surface = (host.shadowRoot ?? host).querySelector(o.surface) as HTMLElement;
        const filtered = (cs: CSSStyleDeclaration) => Number(cs.opacity) * Number(/^opacity\(([\d.e-]+)\)$/.exec(cs.filter)?.[1] ?? 1);
        const alpha = (color: string) => Number(/(?:\/\s*|^rgba\(.*,\s*)([\d.e-]+)\)$/.exec(color)?.[1] ?? 1);
        const read = () => {
          const cs = getComputedStyle(surface);
          const moving = surface.getAnimations().filter((a) => a.playState !== 'finished').map((a) => (a as CSSTransition).transitionProperty);
          const bd = getComputedStyle(surface, '::backdrop');
          return {
            shown: cs.display !== 'none',
            opacity: filtered(cs),
            backdrop: o.modal ? Number(bd.opacity) : 1,
            tint: o.modal ? alpha(bd.backgroundColor) : 1,
            moving,
          };
        };
        host.open = open;
        await host.updateComplete;
        const frames = [read()];
        const held = new Set<Animation>();
        const seek = (a: Animation, share: number) => {
          const { delay = 0, duration } = a.effect!.getTiming();
          a.currentTime = delay + Number(duration) * share;
        };
        /** Pauses the transitions of the surface and its ::backdrop, not those of what is inside it, halfway. */
        const hold = () => {
          for (const a of surface.getAnimations({ subtree: true })) {
            if (!(a instanceof CSSTransition) || (a.effect as KeyframeEffect).target !== surface || held.has(a)) continue;
            a.pause();
            seek(a, 0.5);
            held.add(a);
          }
        };
        hold();
        // Chromium makes the ::backdrop, and starts its transition, only in the next frame. Look right after that frame,
        // not in the one that follows: on a slow machine the transition could be over by then. A theme may have none.
        const backdropHeld = () => [...held].some((a) => (a.effect as KeyframeEffect).pseudoElement === '::backdrop');
        for (let i = 0; open && o.modal && held.size && i < 10 && !backdropHeld(); i++) {
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => {
              const { port1, port2 } = new MessageChannel();
              port1.onmessage = () => resolve();
              port2.postMessage(null);
            }),
          );
          hold();
          frames.push(read());
        }
        const at = (share: number) => {
          for (const a of held) {
            // At its very start `overlay` is still none: the surface is not in the top layer yet and has no ::backdrop.
            if ((a as CSSTransition).transitionProperty !== 'overlay') seek(a, share);
          }
          return read();
        };
        const start = held.size ? at(0) : null;
        const middle = held.size ? at(0.5) : null;
        for (const a of held) a.play();
        for (let i = 0; i < 300; i++) {
          await new Promise((r) => requestAnimationFrame(r));
          frames.push(read());
          if (i > 2 && !frames.at(-1)!.moving.length) break;
        }
        const full = Math.max(...frames.map((f) => f.tint));
        const share = ({ tint, ...f }: ReturnType<typeof read>) => ({ ...f, backdrop: f.backdrop * (full ? tint / full : 1) });
        return { start: start && share(start), middle: middle && share(middle), frames: frames.map(share) };
      },
      { o, open },
    );
  const between = (n: number) => n > 0 && n < 1;

  test.beforeEach(({ page }) => load(page, '/overlays'));

  for (const [id, o] of [['animate-to-from-top-layer/77d46a46', DIALOG], ['animate-to-from-top-layer/12acf246', POPOVER]] as const) {
    test(`${id}: a ${o.name} fades in from its starting style`, async ({ page }) => {
      const { start, middle, frames } = await run(page, o, true);
      expect(frames.every((f) => f.shown)).toBe(true);
      expect(start, 'nothing transitions').not.toBeNull();
      expect(start).toMatchObject({ shown: true, opacity: 0 });
      expect(between(middle!.opacity) && middle!.moving.some((m) => m === 'opacity' || m === 'filter'), JSON.stringify(middle)).toBe(true);
      expect(frames.at(-1)).toMatchObject({ opacity: 1, moving: [] });
    });
  }

  test('animate-to-from-top-layer/fafca6e8: the backdrop of a dialog fades with it', async ({ page }) => {
    const { start, middle } = await run(page, DIALOG, true);
    expect(start, 'nothing transitions').not.toBeNull();
    expect(start!.backdrop).toBe(0);
    expect(between(middle!.backdrop), JSON.stringify(middle)).toBe(true);
    await expect.poll(() => page.locator('#dlg').locator('dialog').evaluate((d) => getComputedStyle(d, '::backdrop').opacity)).toBe('1');
  });

  /** Whether the engine runs an exit transition on `display` at all, asked of a plain <dialog> with the same CSS. */
  const exits = (page: Page) =>
    page.evaluate(async () => {
      const style = document.createElement('style');
      style.textContent = '#plain { opacity: 0; transition: opacity 1s, display 1s allow-discrete, overlay 1s allow-discrete } #plain[open] { opacity: 1 }';
      const dialog = document.createElement('dialog');
      dialog.id = 'plain';
      document.body.append(style, dialog);
      dialog.showModal();
      await Promise.all(dialog.getAnimations().map((a) => a.finished));
      dialog.close();
      const shown = getComputedStyle(dialog).display !== 'none';
      dialog.remove();
      style.remove();
      return shown;
    });

  test('animate-element-entry-exit/90e20b1d: overlays stay shown until their exit transition is over', async ({ page, browserName }) => {
    // Playwright's Firefox and WebKit hide even the plain <dialog> at once; there the overlay just has to be gone.
    const supported = await exits(page);
    if (browserName === 'chromium') expect(supported).toBe(true);
    for (const [o, property] of [[DIALOG, 'opacity'], [DRAWER, 'translate'], [POPOVER, 'opacity']] as const) {
      await run(page, o, true);
      const { middle, frames } = await run(page, o, false);
      expect(!!middle?.shown && middle.moving.includes(property), `${o.name}: ${JSON.stringify(middle)}`).toBe(supported);
      expect(frames.at(-1)!.shown, o.name).toBe(false);
    }
  });

  test('declarative-dialog-popover-control/b0ec89ec: a popover is a manual popover, closed and open', async ({ page }) => {
    const content = page.locator('#pop-default void-popover-content');
    await expect(content).toHaveAttribute('popover', 'manual');
    await run(page, POPOVER, true);
    await expect(content).toHaveAttribute('popover', 'manual');
    expect(await content.evaluate((el) => el.matches(':popover-open'))).toBe(true);
  });

  test('animate-to-from-top-layer/36d3ca8f: overlays transition display and overlay with allow-discrete', async ({ page }) => {
    for (const o of [DIALOG, DRAWER, POPOVER]) {
      const css = await page.evaluate((o) => {
        const host = document.querySelector(o.host)!;
        const cs = getComputedStyle((host.shadowRoot ?? host).querySelector(o.surface)!);
        const behaviors = cs.transitionBehavior.split(', ');
        const properties = cs.transitionProperty.split(', ');
        return Object.fromEntries(properties.map((p, i) => [p, behaviors[i % behaviors.length]]));
      }, o);
      expect(css, o.name).toMatchObject({ opacity: 'normal', display: 'allow-discrete', overlay: 'allow-discrete' });
    }
  });

  test('motion/713f84f3: with reduced motion overlays open at once, and look the same once open', async ({ page }) => {
    for (const o of [DIALOG, DRAWER, POPOVER]) {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const usual = (await run(page, o, true)).frames.at(-1)!;
      expect(usual, o.name).toMatchObject({ shown: true, opacity: 1 });
      await run(page, o, false);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const { frames } = await run(page, o, true);
      expect(frames.flatMap((f) => f.moving), o.name).toEqual([]);
      expect(frames.map((f) => f.opacity), o.name).toEqual(frames.map(() => usual.opacity));
      expect((await run(page, o, false)).frames.at(-1)!.shown, o.name).toBe(false);
    }
  });

  test('motion/26ae3109: no reduced-motion rule sets a near-zero duration on everything', async ({ page }) => {
    const rules = await page.evaluate(() => {
      const out: string[] = [];
      const walk = (list: CSSRuleList, reduced: boolean) => {
        for (const rule of list) {
          const inside = reduced || (rule instanceof CSSMediaRule && rule.conditionText.includes('prefers-reduced-motion'));
          if (inside && rule instanceof CSSStyleRule) out.push(rule.cssText);
          if (rule instanceof CSSImportRule && rule.styleSheet) walk(rule.styleSheet.cssRules, inside);
          else if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules, inside);
        }
      };
      for (const sheet of document.styleSheets) walk(sheet.cssRules, false);
      return out;
    });
    expect(rules.length).toBeGreaterThan(5);
    expect(rules.filter((r) => /duration:\s*(0?\.0\d*m?s|1ms|1e-)/.test(r) || /(^|[\s,])\*(::?\w+)?\s*[,{]/.test(r))).toEqual([]);
  });
});

test('motion/c3f4c139: slides that advance by themselves can be paused with a button, from the keyboard', async ({ page }) => {
  await mount(page, `<void-carousel id="c" autoplay loop interval="200" aria-label="Photos"><void-carousel-pause><button type="button"></button></void-carousel-pause><void-carousel-content>
    <void-carousel-item>One</void-carousel-item><void-carousel-item>Two</void-carousel-item><void-carousel-item>Three</void-carousel-item></void-carousel-content>
    <void-carousel-previous aria-label="Previous slide"></void-carousel-previous><void-carousel-next aria-label="Next slide"></void-carousel-next>
    <void-carousel-indicators></void-carousel-indicators></void-carousel>`);
  // It does advance.
  await page.evaluate(() => new Promise((r) => document.getElementById('c')!.addEventListener('void-change', r, { once: true })));
  const pause = page.locator('#c').getByRole('button', { name: /pause|stop/i });
  await expect(pause).toHaveCount(1, { timeout: 1000 });
  await pause.press('Enter');
  // Nothing says that a slide will not come, so give it the time of three.
  const changes = await page.evaluate(async () => {
    let n = 0;
    document.getElementById('c')!.addEventListener('void-change', () => n++);
    await new Promise((r) => setTimeout(r, 700));
    return n;
  });
  expect(changes).toBe(0);
  // And resumed, from the same button.
  await page.locator('#c').getByRole('button', { name: /play|start/i }).press('Enter');
  await page.evaluate(() => new Promise((r) => document.getElementById('c')!.addEventListener('void-change', r, { once: true })));
});

test.describe('an open overlay moved to a new parent', () => {
  /** Opens `host`, moves it as an application would (keep the state where the browser can, insert where it cannot) and reads its surface. */
  const move = async (page: Page, host: string, surface: string, state: string) => {
    await load(page, '/overlays');
    return page.evaluate(
      async ({ host, surface, state }) => {
        const el = document.querySelector(host) as HTMLElement & { open: boolean; updateComplete: Promise<unknown> };
        const shown = () => (el.shadowRoot ?? el).querySelector(surface)!.matches(state);
        el.open = true;
        await el.updateComplete;
        const before = shown();
        const parent = document.createElement('section') as HTMLElement & { moveBefore?: (node: Node, child: Node | null) => void };
        document.body.append(parent);
        if (parent.moveBefore) parent.moveBefore(el, null);
        else parent.insertBefore(el, null);
        await (window as any).__settle();
        return { before, moved: el.parentElement === parent, open: el.open, shown: shown() };
      },
      { host, surface, state },
    );
  };
  const kept = { before: true, moved: true, open: true, shown: true };

  test('persistent-top-layer-ui/2dbd80e1: a popover stays open in the top layer', async ({ page }) => {
    expect(await move(page, '#pop-default', 'void-popover-content', ':popover-open')).toEqual(kept);
  });

  test('persistent-top-layer-ui/16996b9b: a dialog and a drawer stay modal', async ({ page }) => {
    for (const host of ['#dlg', '#drw']) expect(await move(page, host, 'dialog', ':modal'), host).toEqual(kept);
  });
});

test.describe('closed content that find-in-page can reach', () => {
  test.beforeEach(({ page }) => load(page, '/disclosure-animation'));

  test('search-hidden-content/fb1c1bd8: closed content is hidden by the until-found attribute alone', async ({ page }) => {
    const supported = await page.evaluate(() => 'onbeforematch' in HTMLElement.prototype);
    for (const id of ['co-content', 'ac-1-content']) {
      const content = page.locator(`#${id}`);
      if (!supported) {
        // Nothing for the browser to find: the content has to be hidden from everyone.
        await expect(content.locator('button')).toBeHidden();
        continue;
      }
      await expect(content).toHaveAttribute('hidden', 'until-found');
      expect(await content.evaluate((el) => [getComputedStyle(el).display === 'none', getComputedStyle(el).visibility, getComputedStyle(el).contentVisibility])).toEqual([false, 'visible', 'hidden']);
    }
  });

  test('search-hidden-content/68fd4cf2: when the browser reveals closed content, the trigger says it is open', async ({ page }) => {
    for (const [content, trigger] of [['#co-content', '#co void-collapsible-trigger'], ['#ac-1-content', '#ac-1 void-accordion-trigger']]) {
      await expect(page.locator(trigger)).toHaveAttribute('aria-expanded', 'false');
      // What the browser fires on a hidden="until-found" element before it scrolls to a match inside.
      await page.locator(content).evaluate((el) => el.dispatchEvent(new Event('beforematch', { bubbles: true })));
      await expect(page.locator(trigger)).toHaveAttribute('aria-expanded', 'true');
      await expect(page.locator(`${content} button`)).toBeVisible();
    }
  });
});

test.describe('sorting a table', () => {
  test.beforeEach(({ page }) =>
    mount(page, `<void-table id="s" aria-label="Cities"><table><thead><tr><th data-key="name" data-sort>City</th><th data-key="n" data-sort="number">People</th></tr></thead>
      <tbody><tr><td>Oslo</td><td>12,104</td></tr><tr><td>Bergen</td><td>6,779</td></tr><tr><td>Narvik</td><td>980</td></tr></tbody></table></void-table>`));
  const header = (page: Page, name: string) => page.getByRole('columnheader', { name });

  test('sortable-table/94e148e3: a sortable header is a column header with one plain button named after the column', async ({ page }) => {
    for (const name of ['City', 'People']) {
      const th = header(page, name);
      await expect(th).toHaveJSProperty('localName', 'th');
      const button = th.locator('button');
      await expect(button).toHaveCount(1);
      await expect(button).toHaveAttribute('type', 'button');
      await expect(button).toHaveText(name);
      // The arrow adds nothing to the name, sorted or not.
      await expect(button).toHaveAccessibleName(name);
      await button.click();
      await expect(th).toHaveAttribute('aria-sort', 'ascending');
      await expect(button).toHaveAccessibleName(name);
    }
  });

  test('sortable-table/94af0e86: sorting reorders the rows that are there, numbers as numbers', async ({ page }) => {
    await page.evaluate(() => {
      const body = document.querySelector('#s tbody')!;
      (window as any).kept = { body, rows: [...body.children] };
    });
    /** The rows shown, as their position in the original markup: the same nodes in the same body, or an error. */
    const order = () =>
      page.evaluate(() => {
        const { body, rows } = (window as any).kept;
        if (document.querySelector('#s tbody') !== body) return 'another tbody';
        return [...body.children].map((r) => rows.indexOf(r));
      });
    await header(page, 'People').locator('button').click();
    await expect.poll(order).toEqual([2, 1, 0]);
    await header(page, 'People').locator('button').click();
    await expect.poll(order).toEqual([0, 1, 2]);
    await header(page, 'City').locator('button').click();
    await expect.poll(order).toEqual([1, 2, 0]);
  });

  test('sortable-table/e0b2c2ef: neither the table nor anything around it is a live region', async ({ page }) => {
    await header(page, 'City').locator('button').click();
    await expect(page.locator('#s > [role="status"]')).toHaveText('Sorted by City, ascending');
    expect(await page.evaluate(() => document.querySelector('#s table')!.closest('[aria-live], [role="status"], [role="alert"], [role="log"]'))).toBeNull();
  });
});
