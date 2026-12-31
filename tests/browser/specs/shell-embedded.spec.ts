// SPDX-License-Identifier: MIT
//
// void-shell inside another application: below a host's own bar, in an element that scrolls by itself, the shell and
// its sidebar fill the room the host gives them in --void-shell-height. Without the token they fill the window.
import { test, expect, load, settle, type Page } from '../helpers/test';

const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const PLACES = ['direct', 'div', 'shadow'] as const;
type Place = (typeof PLACES)[number];
type Options = { nav?: 'top' | 'side' | 'overlay'; long?: boolean; links?: number; dir?: 'ltr' | 'rtl'; content?: string };
type Host = { bar: number; inset: number; flex: boolean; place: Place };

const shell = ({ nav = 'side', long = false, links = 3, content = '' }: Options) => {
  const list = `<void-nav-links>${Array.from({ length: links }, (_, i) => `<a href="#${i}"${i ? '' : ' aria-current="page"'}>Link ${i + 1}</a>`).join('')}</void-nav-links>`;
  const frame = nav === 'side'
    ? `<void-sidebar data-t="side"><void-brand>Meridian</void-brand>${list}</void-sidebar>`
    : `<void-nav-bar data-t="nav"${nav === 'overlay' ? ' data-void-surface="media"' : ''}><void-brand>Meridian</void-brand>${list}</void-nav-bar>`;
  return `<void-shell data-t="shell" nav="${nav}">${frame}<main data-t="main">${content}<void-page><h1>Stations</h1>${long ? '<p style="height:3000px">Long</p>' : '<p>Short</p>'}</void-page></main></void-shell>`;
};

async function standalone(page: Page, options: Options = {}): Promise<void> {
  await load(page, '/blank');
  await page.evaluate(([html, dir]) => { document.documentElement.dir = dir; document.body.innerHTML = html; }, [shell(options), options.dir ?? 'ltr'] as const);
  await settle(page);
}

/** The example of the docs: a grid of a bar and a content area, with the shell in the content area. */
async function embedded(page: Page, host: Host, options: Options = {}): Promise<void> {
  await load(page, '/blank');
  await page.evaluate(([html, dir, { bar, inset, flex, place }]) => {
    document.documentElement.dir = dir;
    document.body.innerHTML = `<style>
      .app { display: grid; grid-template-rows: auto minmax(0, 1fr); box-sizing: border-box; height: 100svh; padding-block: ${inset}px; }
      .bar { height: ${bar}px; }
      .content { min-height: 0; overflow-y: auto; container-type: size; --void-shell-height: 100cqh; ${flex ? 'display: flex; flex-direction: column;' : ''} }
      </style><div class="app"><header class="bar" data-t="bar">Host</header><div class="content" data-t="content"></div></div>`;
    const content = document.querySelector('.content')!;
    if (place === 'direct') content.innerHTML = html;
    else {
      const box = content.appendChild(document.createElement('div'));
      if (place === 'div') box.innerHTML = html;
      else {
        const root = box.attachShadow({ mode: 'open' });
        // The theme styles only its own tree, so an application in a shadow root brings it along.
        const css = [...document.styleSheets].filter((s) => !(s.ownerNode as Element).closest('body')).map((s) => [...s.cssRules].map((r) => r.cssText).join('\n')).join('\n');
        root.innerHTML = `<style>${css}</style>${html}`;
      }
    }
  }, [shell(options), options.dir ?? 'ltr', host] as const);
  await settle(page);
}

/** Boxes of the marked elements, also in a shadow root, and how far the window and the content area can scroll. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const roots: ParentNode[] = [document, ...[...document.querySelectorAll('.content > div')].flatMap((e) => (e.shadowRoot ? [e.shadowRoot] : []))];
    const boxes: Record<string, { top: number; bottom: number; left: number; right: number; height: number }> = {};
    for (const root of roots) for (const el of root.querySelectorAll('[data-t]')) {
      const { top, bottom, left, right, height } = el.getBoundingClientRect();
      boxes[(el as HTMLElement).dataset.t!] = { top, bottom, left, right, height };
    }
    const doc = document.scrollingElement!;
    const content = document.querySelector('.content');
    return { boxes, window: doc.scrollHeight - doc.clientHeight, content: content ? content.scrollHeight - content.clientHeight : 0, scrolled: { window: doc.scrollTop, content: content?.scrollTop ?? 0 } };
  });

const scrollBoth = (page: Page, y: number) => page.evaluate((y) => { window.scrollTo(0, y); document.querySelector('.content')?.scrollTo(0, y); }, y);

const HOSTS = [56, 91].flatMap((bar) => [0, 34].flatMap((inset) => [false, true].map((flex) => ({ bar, inset, flex }))));

for (const size of SIZES) {
  const wide = size.width > 768;
  for (const place of PLACES) {
    const at = `${size.width}px, ${place}`;

    test(`EmbeddedShortPageDoesNotScroll: ${at}`, async ({ page }) => {
      await page.setViewportSize(size);
      for (const host of HOSTS) for (const nav of ['top', 'side', 'overlay'] as const) {
        const name = JSON.stringify({ ...host, nav });
        await embedded(page, { ...host, place }, { nav });
        const { boxes, window, content } = await measure(page);
        expect({ window, content }, name).toEqual({ window: 0, content: 0 });
        expect(boxes.shell.top, name).toBeCloseTo(boxes.bar.bottom, 0);
        expect(boxes.shell.bottom, name).toBeCloseTo(size.height - host.inset, 0);
      }
    });

    test(`EmbeddedSidebarFillsTheRoom: ${at}`, async ({ page }) => {
      await page.setViewportSize(size);
      for (const host of HOSTS) for (const dir of ['ltr', 'rtl'] as const) {
        const name = JSON.stringify({ ...host, dir });
        await embedded(page, { ...host, place }, { long: true, dir });
        for (const y of [0, 700, 100_000]) {
          await scrollBoth(page, y);
          const { boxes, window, content, scrolled } = await measure(page);
          expect(content, name).toBeGreaterThan(1000);
          expect({ can: window, did: scrolled.window }, name).toEqual({ can: 0, did: 0 });
          expect(scrolled.content > 0, name).toBe(y > 0);
          if (wide) {
            expect(boxes.side.top, `${name} at ${y}`).toBeCloseTo(boxes.content.top, 0);
            expect(boxes.side.bottom, `${name} at ${y}`).toBeCloseTo(boxes.content.bottom, 0);
            expect(dir === 'ltr' ? boxes.side.left : size.width - boxes.side.right, name).toBeLessThan(20);
          }
        }
      }
    });
  }

  test(`StandaloneShellIsUnchanged: ${size.width}px`, async ({ page }) => {
    await page.setViewportSize(size);
    for (const nav of ['top', 'side', 'overlay'] as const) {
      await standalone(page, { nav });
      const { boxes, window } = await measure(page);
      expect(window, nav).toBe(0);
      expect(boxes.shell.height, nav).toBe(size.height);
      if (nav === 'side' && wide) expect(boxes.side.height).toBe(size.height);
    }
    await standalone(page, { long: true });
    await scrollBoth(page, 700);
    const { boxes, scrolled } = await measure(page);
    expect(scrolled.window).toBe(700);
    if (wide) expect([boxes.side.top, boxes.side.bottom]).toEqual([0, size.height]);
    await standalone(page, { content: '<void-media data-t="media" height="screen"></void-media>' });
    expect((await measure(page)).boxes.media.height).toBe(size.height);
  });
}

const HOST: Host = { bar: 56, inset: 0, flex: false, place: 'div' };

test('EmbeddedSidebarIsARowOnAPhone', async ({ page }) => {
  await page.setViewportSize(SIZES[1]);
  await embedded(page, HOST, { long: true });
  const { boxes } = await measure(page);
  expect(boxes.side.height).toBeLessThan(150);
  expect(boxes.side.right - boxes.side.left).toBeGreaterThan(360);
  expect(boxes.main.top).toBeCloseTo(boxes.side.bottom, 0);
});

test('EmbeddedSidebarWithManyLinksScrollsByItself', async ({ page }) => {
  await page.setViewportSize(SIZES[0]);
  await embedded(page, HOST, { links: 60 });
  const { boxes, window, content } = await measure(page);
  expect({ window, content }).toEqual({ window: 0, content: 0 });
  expect(boxes.side.bottom).toBeCloseTo(SIZES[0].height, 0);
  await page.locator('void-nav-links > a').last().scrollIntoViewIfNeeded();
  await expect(page.locator('void-nav-links > a').last()).toBeInViewport({ ratio: 1 });
  expect((await measure(page)).scrolled).toEqual({ window: 0, content: 0 });
});

test('EmbeddedShellTakesAFixedLength', async ({ page }) => {
  await page.setViewportSize(SIZES[0]);
  await embedded(page, HOST);
  await page.addStyleTag({ content: '.content { --void-shell-height: 30rem !important; }' });
  const { boxes } = await measure(page);
  expect([boxes.shell.height, boxes.side.height]).toEqual([480, 480]);
});

test('EmbeddedMediaAndStickyChildFollowTheRoom', async ({ page }) => {
  await page.setViewportSize(SIZES[1]);
  const room = SIZES[1].height - HOST.bar;
  await embedded(page, HOST, { nav: 'overlay', content: '<void-media data-t="media" height="screen"></void-media>' });
  expect((await measure(page)).boxes.media.height).toBeCloseTo(room, 0);
  const split = '<void-split><div sticky="always" data-t="sticky"><p style="height:2000px">Tall</p></div><p>Beside</p></void-split>';
  await embedded(page, HOST, { content: split });
  expect((await measure(page)).boxes.sticky.height).toBeCloseTo(room / 2, 0);
  await standalone(page, { content: split });
  expect((await measure(page)).boxes.sticky.height).toBeCloseTo(SIZES[1].height / 2, 0);
});

// Off-white text on a clear bar is only readable over the image: once the page has scrolled past it the bar needs its fill.
test('EmbeddedOverlayBarSettlesWhenTheContentScrolls', async ({ page }) => {
  await page.setViewportSize(SIZES[0]);
  const fill = () => page.locator('void-nav-bar').evaluate((el) => getComputedStyle(el).backgroundColor);
  for (const mount of [() => standalone(page, { nav: 'overlay', long: true }), () => embedded(page, HOST, { nav: 'overlay', long: true })]) {
    await mount();
    test.skip(!(await page.evaluate(() => CSS.supports('animation-timeline: scroll()'))), 'no scroll-driven animation: the bar scrolls away');
    const rest = await fill();
    await scrollBoth(page, 700);
    await expect.poll(fill).not.toBe(rest);
    const { boxes } = await measure(page);
    expect(boxes.nav.top).toBeCloseTo(boxes.bar?.bottom ?? 0, 0);
  }
});
