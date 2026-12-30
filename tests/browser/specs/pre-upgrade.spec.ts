// SPDX-License-Identifier: MIT
//
// What the theme hides before a component's script has run (pre-upgrade.css):
// closed overlays, the panels of other tabs, closed disclosures. It is hidden
// while the script may still come and takes no space, and is shown in the page
// once --void-upgrade-timeout has passed without it.
import { test, expect, settle, styledBeforeScript, type Page } from '../helpers/test';

const HIDDEN = [
  ['dialog', '<void-dialog id="t"><void-dialog-title>Title</void-dialog-title><void-dialog-body><p>Needle</p></void-dialog-body></void-dialog>'],
  ['dialog rendered open', '<void-dialog open id="t"><void-dialog-body><p>Needle</p></void-dialog-body></void-dialog>'],
  ['drawer', '<void-drawer id="t"><void-drawer-body><p>Needle</p></void-drawer-body></void-drawer>'],
  ['menu', '<void-menu id="t" aria-label="M"><void-menu-content><void-menu-item value="a">Needle</void-menu-item></void-menu-content></void-menu>'],
  ['popover', '<void-popover id="t"><void-popover-trigger><button>B</button></void-popover-trigger><void-popover-content><p>Needle</p></void-popover-content></void-popover>'],
  ['hover card', '<void-hover-card id="t"><void-hover-card-trigger><a href="#h">B</a></void-hover-card-trigger><void-hover-card-content><p>Needle</p></void-hover-card-content></void-hover-card>'],
  ['dropdown menu', '<void-dropdown-menu id="t"><void-dropdown-menu-trigger><button>B</button></void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item>Needle</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>'],
  ['tooltip', '<void-tooltip id="t"><void-tooltip-trigger><button>B</button></void-tooltip-trigger><void-tooltip-content>Needle</void-tooltip-content></void-tooltip>'],
  ['combobox', '<void-combobox id="t" aria-label="C"><void-combobox-content><void-option value="a">Needle</void-option></void-combobox-content></void-combobox>'],
  ['multiselect', '<void-multiselect id="t" aria-label="C"><void-multiselect-content><void-option value="a">Needle</void-option></void-multiselect-content></void-multiselect>'],
  ['navigation menu', '<void-nav-menu id="t"><void-nav-menu-item><void-nav-menu-trigger><button>B</button></void-nav-menu-trigger><void-nav-menu-content><a href="#n">Needle</a></void-nav-menu-content></void-nav-menu-item></void-nav-menu>'],
  ['image caption', '<void-image lightbox id="t"><img src="/files/image.png?w=120&h=80" width="120" height="80" alt="A"><void-image-caption>Needle</void-image-caption></void-image>'],
  ['lightbox', '<void-lightbox label="L" id="t"><void-lightbox-trigger><button>B</button></void-lightbox-trigger><void-lightbox-content><p>Needle</p></void-lightbox-content></void-lightbox>'],
  ['tabs', '<void-tabs id="t" value="a"><void-tabs-list><void-tabs-trigger value="a">A</void-tabs-trigger><void-tabs-trigger value="b">B</void-tabs-trigger></void-tabs-list><void-tabs-content value="a">First</void-tabs-content><void-tabs-content value="b">Needle</void-tabs-content></void-tabs>'],
  ['tabs with a server-marked panel', '<void-tabs id="t" value="b"><void-tabs-list><void-tabs-trigger value="a">A</void-tabs-trigger><void-tabs-trigger value="b" active>B</void-tabs-trigger></void-tabs-list><void-tabs-content value="a">Needle</void-tabs-content><void-tabs-content value="b" active>Second</void-tabs-content></void-tabs>'],
  ['deck', '<void-deck id="t"><void-deck-item name="a">First</void-deck-item><void-deck-item name="b">Needle</void-deck-item></void-deck>'],
  ['collapsible', '<void-collapsible id="t"><void-collapsible-trigger>B</void-collapsible-trigger><void-collapsible-content><p>Needle</p></void-collapsible-content></void-collapsible>'],
  ['accordion', '<void-accordion id="t"><void-accordion-item><void-accordion-trigger>B</void-accordion-trigger><void-accordion-content><p>Needle</p></void-accordion-content></void-accordion-item></void-accordion>'],
  ['tree', '<void-tree id="t" aria-label="T"><void-tree-item value="a"><void-tree-item-label>A</void-tree-item-label><void-tree-group><void-tree-item value="a/b"><void-tree-item-label>Needle</void-tree-item-label></void-tree-item></void-tree-group></void-tree-item></void-tree>'],
  ['collapsible diff', '<void-diff collapsible id="t"><void-diff-title>a.js</void-diff-title><void-diff-body><void-diff-hunk><void-diff-line old="1" new="1">Needle</void-diff-line></void-diff-hunk></void-diff-body></void-diff>'],
  ['an open collapsible in a closed dialog', '<void-dialog id="t"><void-dialog-body><void-collapsible open><void-collapsible-trigger>B</void-collapsible-trigger><void-collapsible-content><button>Needle</button></void-collapsible-content></void-collapsible></void-dialog-body></void-dialog>'],
  ['tabs in a closed dialog', '<void-dialog id="t"><void-dialog-body><void-tabs value="a"><void-tabs-list><void-tabs-trigger value="a">A</void-tabs-trigger><void-tabs-trigger value="b">B</void-tabs-trigger></void-tabs-list><void-tabs-content value="a">First</void-tabs-content><void-tabs-content value="b">Needle</void-tabs-content></void-tabs></void-dialog-body></void-dialog>'],
  ['a folder in a closed folder', '<void-tree id="t" aria-label="T"><void-tree-item value="a"><void-tree-item-label>A</void-tree-item-label><void-tree-group><void-tree-item value="a/b"><void-tree-item-label>B</void-tree-item-label><void-tree-group><void-tree-item value="a/b/c"><void-tree-item-label>Needle</void-tree-item-label></void-tree-item></void-tree-group></void-tree-item></void-tree-group></void-tree-item></void-tree>'],
] as const;

/** Holds the component script back; the returned function lets it through. */
async function open(page: Page, markup: string, timeout: string): Promise<() => Promise<void>> {
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route('**/build/ui.js', async (route) => {
    await held;
    await route.continue();
  });
  await page.route('**/blank', async (route) => {
    const response = await route.fetch();
    const body = `<style>:root { --void-upgrade-timeout: ${timeout}; }</style><main id="host" style="display:flex;flex-direction:column;gap:40px;width:400px"><p>Before</p>${markup}<p id="after">After</p></main>`;
    // First in <body>, ahead of the script the page ends with.
    await route.fulfill({ response, body: (await response.text()).replace(/<body[^>]*>/, (tag) => tag + body) });
  });
  await page.goto('/blank', { waitUntil: 'commit' });
  await styledBeforeScript(page);
  // An image still loading when the script comes is given its loading animation, which is not the upgrade's.
  await page.waitForFunction(() => Array.from(document.images).every((img) => img.complete), undefined, { polling: 50 });
  return async () => {
    release();
    await page.waitForFunction(() => typeof (window as any).__settle === 'function' && !!customElements.get('void-button'), undefined, { polling: 50 });
    await settle(page);
  };
}

const needle = (page: Page) => page.getByText('Needle', { exact: true });
const top = (page: Page) => page.locator('#after').evaluate((el) => el.getBoundingClientRect().top);

/**
 * Records, from before the script arrives, every frame in which the hidden content is rendered and
 * every transition or animation that starts on it or around it. A retrying `toBeHidden()` cannot
 * see either: it waits until a fade is over.
 */
async function watchUpgrade(page: Page): Promise<void> {
  await page.evaluate(() => {
    const seen = ((window as any).__seen = { frames: 0, shown: 0, motion: [] as string[] });
    const at = document.evaluate("//main//text()[normalize-space()='Needle']", document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue!.parentElement!;
    const note = (e: Event) => {
      const target = e.target as Element;
      if (target.contains(at)) seen.motion.push(`${target.localName} ${(e as TransitionEvent).propertyName ?? (e as AnimationEvent).animationName}`);
    };
    document.addEventListener('transitionrun', note, true);
    document.addEventListener('animationstart', note, true);
    const frame = () => {
      if (customElements.get('void-button')) seen.frames++;
      // Rendered and not visibility:hidden is what a screen reader is told about, whatever the opacity.
      if (at.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true })) seen.shown++;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

async function upgradeSeen(page: Page) {
  // On a busy machine WebKit's first frame after the upgrade can take seconds. The value in a failure tells a slow browser from one that paints nothing.
  await expect.poll(() => page.evaluate(() => (window as any).__seen.frames), { message: 'frames after the upgrade', timeout: 20_000 }).toBeGreaterThan(5);
  return page.evaluate(() => {
    const { frames, shown, motion } = (window as any).__seen;
    return { frames: frames > 0, upgraded: !!customElements.get('void-popover'), shown, motion };
  });
}

for (const [name, markup] of HIDDEN) {
  test(`${name}: hidden while the script may come, shown once it is given up on, closed again if it comes after all`, async ({ page }) => {
    const arrive = await open(page, markup, '600s');
    await expect(needle(page)).toBeHidden();
    const scroll = () => page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
    expect((await scroll())[0]).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
    const before = await top(page);

    // The same content with nothing hidden in it: what is hidden takes no space.
    // (Changing the timeout moves the reveal of what is already waiting.)
    await page.evaluate(() => document.documentElement.style.setProperty('--void-upgrade-timeout', '0s'));
    await expect(needle(page)).toBeVisible();
    const box = (await needle(page).boundingBox())!;
    const after = await top(page);
    expect(box.width).toBeGreaterThan(0);
    // In the flow: above what follows it, and it made room for itself.
    expect(box.y + box.height).toBeLessThanOrEqual(after + 1);
    expect(after).toBeGreaterThan(before);

    await arrive();
    if (!name.includes('rendered open')) await expect(needle(page)).toBeHidden();
  });

  if (name.includes('rendered open')) continue;
  test(`${name}: the upgrade shows nothing for a moment and starts no motion`, async ({ page }) => {
    const arrive = await open(page, markup, '600s');
    await watchUpgrade(page);
    await arrive();
    expect(await upgradeSeen(page)).toEqual({ frames: true, upgraded: true, shown: 0, motion: [] });
  });

  test(`${name}: the hidden content takes no space, before the upgrade as after it`, async ({ page }) => {
    const arrive = await open(page, markup, '600s');
    const before = await top(page);
    await arrive();
    await expect(needle(page)).toBeHidden();
    expect(Math.abs((await top(page)) - before)).toBeLessThanOrEqual(1);
  });
}

test('carousel: the slides after the first are clipped, then stand below it, then are a carousel again', async ({ page }) => {
  const slides = ['One', 'Two', 'Three'].map((t) => `<void-carousel-item><div style="height:50px">${t}</div></void-carousel-item>`).join('');
  const arrive = await open(page, `<void-carousel id="t" aria-label="S"><void-carousel-content>${slides}</void-carousel-content></void-carousel>`, '600s');
  const height = () => page.locator('void-carousel-content').evaluate((el) => el.getBoundingClientRect().height);
  expect(await height()).toBe(50);
  await page.evaluate(() => document.documentElement.style.setProperty('--void-upgrade-timeout', '0s'));
  await expect.poll(height).toBe(150);
  await arrive();
  expect(await height()).toBe(50);
});

test.describe('list and detail on a narrow screen', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  for (const [name, attr, list, detail] of [['the detail of a closed one', '', 'Shown', 'Needle'], ['the list of an open one', ' open', 'Needle', 'Shown']] as const) {
    test(`${name} is hidden, then stands with the other column, then is hidden again`, async ({ page }) => {
      const markup = `<void-list-detail${attr} id="t"><void-list-detail-list><a href="#a">${list}</a></void-list-detail-list><void-list-detail-content><p>${detail}</p></void-list-detail-content></void-list-detail>`;
      const arrive = await open(page, markup, '600s');
      await expect(page.getByText('Shown', { exact: true })).toBeVisible();
      await expect(needle(page)).toBeHidden();
      const before = await top(page);
      await page.evaluate(() => document.documentElement.style.setProperty('--void-upgrade-timeout', '0s'));
      await expect(needle(page)).toBeVisible();
      await expect(page.getByText('Shown', { exact: true })).toBeVisible();
      expect(await top(page)).toBeGreaterThan(before);
      await arrive();
      await expect(needle(page)).toBeHidden();
      expect(Math.abs((await top(page)) - before)).toBeLessThanOrEqual(1);
    });
  }
});

/**
 * A page where the theme and the model viewer are in and the script of the other components is not.
 * Resolves with the addresses asked for so far, once lazy content in sight has been asked for.
 */
async function openLazy(page: Page, body: string, width: number): Promise<Set<string>> {
  const asked = new Set<string>();
  page.on('request', (r) => {
    const { pathname, search } = new URL(r.url());
    if (search.startsWith('?lazy-')) asked.add(`${pathname.split('/')[1]} ${search.slice('?lazy-'.length).split('&')[0]}`);
  });
  await page.setViewportSize({ width, height: 800 });
  await page.route('**/build/ui.js', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
  await page.route('**/blank', async (route) => {
    const response = await route.fetch();
    const html = `<style>:root { --void-upgrade-timeout: 600s; }</style>${body}<p id="after">After</p>`;
    await route.fulfill({ response, body: (await response.text()).replace(/<body[^>]*>/, (tag) => tag + html) });
  });
  await page.goto('/blank');
  await styledBeforeScript(page);
  await page.evaluate(async () => {
    const url = '/build/model-viewer/index.js';
    await import(url);
    document.getElementById('after')!.scrollIntoView();
  });
  // What is in sight has loaded, so what is not asked for by now was left alone.
  await expect.poll(() => [...asked].filter((a) => a.endsWith(' seen')).sort()).toEqual(LAZY_KINDS.map((k) => `${k} seen`));
  await page.evaluate(async () => {
    for (let i = 0; i < 20; i++) await new Promise((r) => requestAnimationFrame(r));
  });
  expect(await page.evaluate(() => !!customElements.get('void-model-viewer') && !customElements.get('void-dialog'))).toBe(true);
  return asked;
}

const LAZY_KINDS = ['echo', 'files', 'models'];
/** A model viewer, an image and a frame, each lazy. `mark` tells their requests apart. */
const lazy = (mark: string) =>
  `<void-model-viewer loading="lazy" src="/models/calibration-cube.stl?lazy-${mark}" aria-label="Cube" style="--void-model-viewer-height: 60px"></void-model-viewer>` +
  `<img loading="lazy" alt="" width="60" height="60" src="/files/image.png?lazy-${mark}&w=60&h=60">` +
  `<iframe loading="lazy" title="F" width="60" height="60" src="/echo?lazy-${mark}"></iframe>`;

test.describe('lazy content in what is hidden is not loaded before it is shown', () => {
  const hosts = [
    ['dialog', 1280, (c: string) => `<void-dialog><void-dialog-body>${c}</void-dialog-body></void-dialog>`],
    ['drawer', 1280, (c: string) => `<void-drawer><void-drawer-body>${c}</void-drawer-body></void-drawer>`],
    ['menu', 1280, (c: string) => `<void-menu aria-label="M"><void-menu-content>${c}</void-menu-content></void-menu>`],
    ['detail of a closed list and detail', 390, (c: string) => `<void-list-detail><void-list-detail-list>L</void-list-detail-list><void-list-detail-content>${c}</void-list-detail-content></void-list-detail>`],
    ['list of an open list and detail', 390, (c: string) => `<void-list-detail open><void-list-detail-list>${c}</void-list-detail-list><void-list-detail-content>D</void-list-detail-content></void-list-detail>`],
  ] as const;
  const places = [
    ['at the top of the page', (h: string) => h],
    // A fixed box with no `top` stands as far from the window's edge as it is written down the page.
    ['far down a long page', (h: string) => `<div style="height:20000px"></div>${h}`],
    // The box is placed from the nearest ancestor with a transform, not from the window.
    ['in a transformed ancestor', (h: string) => `<div style="height:20000px"></div><div style="transform:translateX(0)">${h}</div>`],
  ] as const;
  for (const [name, width, host] of hosts) {
    for (const [where, place] of places) {
      test(`${name}, ${where}`, async ({ page }) => {
        const asked = await openLazy(page, `${place(host(lazy('hidden')))}<div>${lazy('seen')}</div>`, width);
        expect([...asked].filter((a) => a.endsWith(' hidden'))).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        // Once given up on, it is there and loads: these requests can be seen.
        await page.evaluate(() => document.documentElement.style.setProperty('--void-upgrade-timeout', '0s'));
        await expect.poll(() => [...asked].filter((a) => a.endsWith(' hidden')).sort()).toEqual(LAZY_KINDS.map((k) => `${k} hidden`));
      });
    }
  }
});

test.describe('hidden content inside hidden content', () => {
  const nested = (style: string) =>
    `<void-tabs id="t" value="a"><void-tabs-list><void-tabs-trigger value="a">A</void-tabs-trigger><void-tabs-trigger value="b">B</void-tabs-trigger></void-tabs-list><void-tabs-content value="a">First</void-tabs-content><void-tabs-content value="b"><p>Panel</p><void-popover${style}><void-popover-trigger><button>B</button></void-popover-trigger><void-popover-content><p>Needle</p></void-popover-content></void-popover></void-tabs-content></void-tabs>`;
  const giveUp = (page: Page) => page.locator('#t').evaluate((el) => el.getAnimations().forEach((a) => a.finish()));

  test('does not wait a second time', async ({ page }) => {
    await open(page, nested(''), '600s');
    await giveUp(page);
    await expect(needle(page)).toBeVisible();
  });

  // With a real timeout: Firefox does not redraw this one when the time is changed while it waits.
  const collapsible =
    '<void-tabs id="t" value="a"><void-tabs-list><void-tabs-trigger value="a">A</void-tabs-trigger><void-tabs-trigger value="b">B</void-tabs-trigger></void-tabs-list><void-tabs-content value="a">First</void-tabs-content><void-tabs-content value="b"><void-collapsible><void-collapsible-trigger>B</void-collapsible-trigger><void-collapsible-content><p>Needle</p></void-collapsible-content></void-collapsible></void-tabs-content></void-tabs>';
  test('a closed collapsible in another tab is shown with the tab', async ({ page }) => {
    await open(page, collapsible, '1s');
    await expect(needle(page)).toBeVisible();
  });

  test('a closed collapsible in another tab: the upgrade shows nothing for a moment', async ({ page }) => {
    const arrive = await open(page, collapsible, '600s');
    await watchUpgrade(page);
    await arrive();
    expect(await upgradeSeen(page)).toEqual({ frames: true, upgraded: true, shown: 0, motion: [] });
  });

  test('keeps a longer time of its own', async ({ page }) => {
    await open(page, nested(' style="--void-upgrade-timeout: 600s"'), '600s');
    await giveUp(page);
    await expect(page.getByText('Panel', { exact: true })).toBeVisible();
    await expect(needle(page)).toBeHidden();
  });
});

test('the reveal comes by itself, after the timeout', async ({ page }) => {
  await open(page, HIDDEN[0][1], '1s');
  await expect(needle(page)).toBeVisible();
  // By the element's own animation, not by a rule that never hid it.
  const timing = await page.locator('#t').evaluate((el) => el.getAnimations().map((a) => a.effect!.getComputedTiming()).map((t) => [t.delay, t.duration, t.fill]));
  expect(timing).toEqual([[1000, 0, 'forwards']]);
});

test('the timeout is eight seconds, and the animation knob does not change it', async ({ page }) => {
  await page.route('**/build/ui.js', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
  await page.goto('/kitchen');
  await page.evaluate(() => document.documentElement.setAttribute('data-anim-speed', 'off'));
  const delay = await page.locator('main > section > void-dialog').first().evaluate((el) => el.getAnimations()[0]?.effect!.getComputedTiming().delay);
  expect(delay).toBe(8000);
});

test.describe('with scripting off', () => {
  test.use({ javaScriptEnabled: false });
  test('the content is hidden at first and shown after the same time', async ({ page }) => {
    await page.goto('/kitchen');
    await expect(page.locator('void-tabs-content').first()).toBeVisible();
    await expect(page.getByText('Dialog body')).toBeHidden();
    await expect(page.getByText('Dialog body')).toBeVisible({ timeout: 15_000 });
  });
});
