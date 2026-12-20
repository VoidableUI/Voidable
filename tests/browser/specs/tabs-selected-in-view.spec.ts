// SPDX-License-Identifier: MIT
//
// The selected tab of a <void-tabs> whose row overflows is scrolled into view, clear of the fade at the row's
// edges, by scrolling the row alone: every test here also checks that the component never scrolled the page. The rows
// are below the fold; `show` brings one onto the screen, where a later change scrolls smoothly (off it, it jumps).
import { test, expect, load, settle, type Page } from '../helpers/test';

const VARIANTS = ['folder', 'strip', 'enclosed', 'underline', 'segmented'] as const;

test.use({ viewport: { width: 390, height: 800 } });

test.afterEach(async ({ page }) => {
  const [x, y, expected] = await page.evaluate(() => [scrollX, scrollY, (window as any).__pageY ?? 0]);
  expect([x, y], 'the page scrolled').toEqual([0, expected]);
});

interface Row { selected: string | null; scroll: number; max: number; before: number; after: number; fade: number }

/** The row's scroll position, and the room between the selected tab and the row's two ends. */
const row = (page: Page, id: string): Promise<Row> =>
  page.evaluate((id) => {
    const list = document.querySelector<HTMLElement>(`#${id} void-tabs-list`)!;
    const tab = list.querySelector('[active]');
    const l = list.getBoundingClientRect();
    const t = tab?.getBoundingClientRect();
    const left = t ? t.left - l.left - list.clientLeft : NaN;
    const right = t ? l.left + list.clientLeft + list.clientWidth - t.right : NaN;
    const rtl = getComputedStyle(list).direction === 'rtl';
    // Beside the row, not in it: a layout change in the row stops Firefox's smooth scroll.
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.cssText = 'position: absolute; width: var(--void-space-10)';
    const fade = parseFloat(getComputedStyle(probe).width);
    probe.remove();
    return {
      selected: tab?.getAttribute('value') ?? null,
      scroll: Math.abs(list.scrollLeft),
      max: list.scrollWidth - list.clientWidth,
      before: rtl ? right : left,
      after: rtl ? left : right,
      fade,
    };
  }, id);

/** Whether the selected tab is fully in view and no fade lies over it. */
const clear = (r: Row): boolean =>
  r.before >= (r.scroll > 1 ? r.fade : 0) - 1.5 && r.after >= (r.scroll < r.max - 1 ? r.fade : 0) - 1.5;

/** Waits until the row has stopped moving with `value` selected and in view. */
async function expectInView(page: Page, id: string, value: string): Promise<Row> {
  let last = -1;
  await expect
    .poll(async () => {
      const r = await row(page, id);
      const still = r.scroll === last;
      last = r.scroll;
      return { selected: r.selected, still, clear: clear(r) };
    }, { message: `${id}: ${value} in view` })
    .toEqual({ selected: value, still: true, clear: true });
  return row(page, id);
}

/** Scrolls the row as a user would, to the snap position of the tab `to` (which the browser then keeps), and waits. */
async function userScroll(page: Page, id: string, to: string): Promise<number> {
  await page.evaluate(([id, to]) => {
    const list = document.querySelector(`#${id} void-tabs-list`)!;
    const tab = list.querySelector(`[value="${to}"]`)!;
    const pad = parseFloat(getComputedStyle(list).scrollPaddingInlineStart);
    list.scrollBy({ left: tab.getBoundingClientRect().left - list.getBoundingClientRect().left - pad, behavior: 'instant' });
  }, [id, to] as const);
  await settle(page);
  return (await row(page, id)).scroll;
}

/** Scrolls the page to the row, as the only page scroll the test expects. */
const show = (page: Page, id: string) =>
  page.evaluate((id) => {
    document.getElementById(id)!.scrollIntoView({ block: 'center', behavior: 'instant' });
    (window as any).__pageY = scrollY;
  }, id);

const setValue = (page: Page, id: string, value: string) =>
  page.evaluate(([id, value]) => { (document.getElementById(id) as any).value = value; }, [id, value] as const);

/** Records the behaviour of every scroll the component asks of the row from now on. */
const record = (page: Page, id: string) =>
  page.evaluate((id) => {
    const list = document.querySelector<HTMLElement>(`#${id} void-tabs-list`)!;
    const seen: string[] = ((window as any).__seen = []);
    const native = list.scrollTo.bind(list) as (o: ScrollToOptions) => void;
    list.scrollTo = ((o: ScrollToOptions) => { seen.push(o.behavior!); native(o); }) as typeof list.scrollTo;
  }, id);
const recorded = (page: Page): Promise<string[]> => page.evaluate(() => (window as any).__seen);

/** Opens the page and waits for the first reveal, which comes with the first frame (late in WebKit on a busy machine). */
async function open(page: Page): Promise<void> {
  await load(page, '/tabs-scroll');
  await expectInView(page, 'folder', 'e');
}

for (const prefix of ['', 'rtl-']) {
  for (const variant of VARIANTS) {
    test(`${prefix || 'ltr-'}${variant}: in view on load and after value changes`, async ({ page }) => {
      const id = prefix + variant;
      await open(page);
      const first = await expectInView(page, id, 'e');
      expect(first.max, 'the row overflows').toBeGreaterThan(100);
      expect(first.scroll).toBeGreaterThan(0);
      for (const value of ['k', 'a', 'f']) {
        await setValue(page, id, value);
        await expectInView(page, id, value);
      }
      await show(page, id);
      for (const value of ['k', 'h', 'a', 'f', 'b']) {
        await setValue(page, id, value);
        await expectInView(page, id, value);
      }
    });
  }
}

test('the last tab is in view on load, at the end of the row', async ({ page }) => {
  await open(page);
  const r = await expectInView(page, 'last', 'k');
  expect(r.scroll).toBeGreaterThanOrEqual(r.max - 1);
});

test('the first render jumps: the row is in place by the first frame it can be seen in', async ({ page }) => {
  await open(page);
  const positions = await page.evaluate(async () => {
    const copy = document.getElementById('folder')!.cloneNode(true) as HTMLElement;
    copy.id = 'copy';
    document.getElementById('after')!.before(copy);
    const list = copy.querySelector('void-tabs-list')!;
    const seen: number[] = [];
    for (let i = 0; i < 6; i++) {
      // After the frame's ResizeObserver reports, as the frame is painted.
      await new Promise((r) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }));
      seen.push(list.scrollLeft);
    }
    return seen;
  });
  expect(positions[0]).toBeGreaterThan(0);
  expect(new Set(positions).size, positions.join()).toBe(1);
});

test('a click on a partly hidden tab brings it into view, selected already or not', async ({ page }) => {
  await open(page);
  await userScroll(page, 'folder', 'a');
  // A tab that the end of the row cuts through. The click is dispatched: a real one needs the page scrolled to it.
  const press = () =>
    page.evaluate(() => {
      const list = document.querySelector('#folder void-tabs-list')!;
      const edge = list.getBoundingClientRect().right;
      const tab = [...list.querySelectorAll<HTMLElement>('void-tabs-trigger')].find((t) => t.getBoundingClientRect().right > edge)!;
      tab.click();
      return tab.getAttribute('value')!;
    });
  const value = await press();
  await expectInView(page, 'folder', value);
  await userScroll(page, 'folder', 'a');
  expect(clear(await row(page, 'folder'))).toBe(false);
  expect(await press()).toBe(value);
  await expectInView(page, 'folder', value);
});

test('a real press on a partly hidden tab scrolls the row and not the page', async ({ page }) => {
  await open(page);
  await setValue(page, 'folder', 'b');
  await userScroll(page, 'folder', 'a');
  await show(page, 'folder');
  const at = await page.evaluate(() => {
    const list = document.querySelector('#folder void-tabs-list')!.getBoundingClientRect();
    return { x: list.right - 4, y: list.top + list.height / 2 };
  });
  await page.mouse.click(at.x, at.y);
  const value = await page.locator('#folder').getAttribute('value');
  expect(value, 'the press selected the tab').not.toBe('b');
  await expectInView(page, 'folder', value!);
});

test('a selected trigger that arrives late is revealed', async ({ page }) => {
  await open(page);
  expect((await row(page, 'late')).scroll).toBe(0);
  await page.evaluate(() => {
    const tab = document.createElement('void-tabs-trigger');
    tab.setAttribute('value', 'z');
    tab.textContent = 'Late arrival';
    document.querySelector('#late void-tabs-list')!.append(tab);
  });
  await expectInView(page, 'late', 'z');
});

test('when the selected tab is removed, the one selected instead is revealed', async ({ page }) => {
  await open(page);
  await page.evaluate(() => document.querySelector('#last void-tabs-trigger[value="k"]')!.remove());
  const r = await expectInView(page, 'last', 'a');
  expect(r.scroll).toBeLessThanOrEqual(1);
});

test('a row the user scrolled stays there while the selection does not change', async ({ page }) => {
  await open(page);
  for (const to of ['a', 'h']) {
    const at = await userScroll(page, 'folder', to);
    expect(clear(await row(page, 'folder'))).toBe(false);
    const steps: Record<string, () => Promise<unknown>> = {
      're-render': () => page.evaluate(() => { const t = document.getElementById('folder') as any; t.requestUpdate(); t.size = 'md'; t.value = 'e'; }),
      'another trigger added': () =>
        page.evaluate(() => {
          const tab = document.createElement('void-tabs-trigger');
          tab.setAttribute('value', `new-${Math.random()}`);
          tab.textContent = 'New';
          document.querySelector('#folder void-tabs-list')!.append(tab);
        }),
      'an unselected trigger removed': () => page.evaluate(() => document.querySelector('#folder void-tabs-list')!.lastElementChild!.remove()),
      'the selected trigger replaced by a morph': () =>
        page.evaluate(() => {
          const tab = document.querySelector('#folder void-tabs-trigger[value="e"]')!;
          const next = document.createElement('void-tabs-trigger');
          next.setAttribute('value', 'e');
          next.textContent = tab.textContent;
          tab.replaceWith(next);
        }),
      'server attributes stripped': () =>
        page.evaluate(() => {
          for (const t of document.querySelectorAll('#folder void-tabs-trigger')) for (const a of ['active', 'role', 'aria-selected']) t.removeAttribute(a);
        }),
    };
    for (const [name, step] of Object.entries(steps)) {
      await step();
      await settle(page);
      const r = await row(page, 'folder');
      expect(r.selected, name).toBe('e');
      expect(clear(r), `${to}: ${name}`).toBe(false);
      expect(Math.abs(r.scroll - at), `${to}: ${name}`).toBeLessThanOrEqual(1);
    }
  }
});

test('a row hidden at first render is in place when it is shown, and is watched only until then', async ({ page }) => {
  await page.addInitScript(() => {
    const Native = window.ResizeObserver;
    const live = ((window as any).__rows = new Set<Element>());
    window.ResizeObserver = class extends Native {
      #mine = new Set<Element>();
      observe(el: Element, o?: ResizeObserverOptions) { if (el.localName === 'void-tabs-list') { live.add(el); this.#mine.add(el); } super.observe(el, o); }
      disconnect() { for (const el of this.#mine) live.delete(el); this.#mine.clear(); super.disconnect(); }
    };
  });
  await open(page);
  const watched = () => page.evaluate(() => [...(window as any).__rows].map((el: Element) => el.parentElement!.id));
  await expect.poll(watched).toEqual(['hidden']);
  await record(page, 'hidden');
  await page.evaluate(() => { document.getElementById('closed')!.hidden = false; });
  await expectInView(page, 'hidden', 'e');
  expect(await recorded(page)).toEqual(['instant']);
  expect(await watched()).toEqual([]);
});

test('a row that fits is left alone', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const list = document.querySelector('#fits void-tabs-list') as any;
    (window as any).__calls = 0;
    for (const name of ['scrollTo', 'getBoundingClientRect']) {
      const native = list[name];
      list[name] = function (...a: unknown[]) { (window as any).__calls++; return native.apply(this, a); };
    }
  });
  await setValue(page, 'fits', 'a');
  await settle(page);
  expect(await page.evaluate(() => (window as any).__calls)).toBe(0);
});

test('a later change scrolls smoothly, and a change of mind on the way still ends in view', async ({ page }) => {
  await open(page);
  await show(page, 'folder');
  await record(page, 'folder');
  await setValue(page, 'folder', 'k');
  await expectInView(page, 'folder', 'k');
  expect(await recorded(page)).toEqual(['smooth']);
  // Back to the first tab, and as soon as the row moves, to the last again, which is still in view.
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        const tabs = document.getElementById('folder') as any;
        tabs.querySelector('void-tabs-list').addEventListener('scroll', () => { tabs.value = 'k'; done(); }, { once: true });
        tabs.value = 'a';
      }),
  );
  await settle(page);
  await expectInView(page, 'folder', 'k');
});

for (const how of ['finished', 'interrupted'] as const) {
  test(`smooth scroll ${how}: a press on a tab in view leaves the row where the user put it`, async ({ page }) => {
    await open(page);
    await show(page, 'folder');
    if (how === 'finished') {
      await setValue(page, 'folder', 'k');
      await expectInView(page, 'folder', 'k');
    } else {
      // As soon as the row moves, it is taken back to the start.
      await page.evaluate(
        () =>
          new Promise<void>((done) => {
            const tabs = document.getElementById('folder') as any;
            const list = tabs.querySelector('void-tabs-list');
            list.addEventListener('scroll', () => { list.scrollTo({ left: 0, behavior: 'instant' }); done(); }, { once: true });
            tabs.value = 'k';
          }),
      );
    }
    await userScroll(page, 'folder', 'a');
    await expect.poll(async () => (await row(page, 'folder')).scroll).toBe(0);
    await record(page, 'folder');
    await page.evaluate(() => document.querySelector<HTMLElement>('#folder void-tabs-trigger[value="b"]')!.click());
    await settle(page);
    const r = await expectInView(page, 'folder', 'b');
    expect(r.scroll).toBe(0);
    expect(await recorded(page)).toEqual([]);
  });
}

for (const [name, still] of [
  ['prefers-reduced-motion', (page: Page) => page.emulateMedia({ reducedMotion: 'reduce' })],
  ['data-anim-speed="off"', (page: Page) => page.evaluate(() => document.documentElement.setAttribute('data-anim-speed', 'off'))],
] as const) {
  test(`${name}: a later change jumps`, async ({ page }) => {
    await open(page);
    await show(page, 'folder');
    await still(page);
    await record(page, 'folder');
    await setValue(page, 'folder', 'k');
    await expectInView(page, 'folder', 'k');
    expect(await recorded(page)).toEqual(['instant']);
  });
}
