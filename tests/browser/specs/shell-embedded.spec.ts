// SPDX-License-Identifier: MIT
//
// void-shell inside another application: below a host's own bar, in an element that scrolls by itself, the shell and
// its sidebar fill the room the host gives them in --void-shell-height. Without the token they fill the window.
// In a shadow root the application also gets the phone layout, which data-void-narrow on the shadow host moves.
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

const NARROW = 'data-void-narrow';
const PATTERNS = `<void-shell data-t="shell" nav="side">
  <void-sidebar data-t="side"><void-brand>Meridian</void-brand><void-nav-links data-t="links"><a href="#1" aria-current="page">Overview</a><a href="#2">Stations</a></void-nav-links></void-sidebar>
  <main data-t="main"><void-page data-t="page">
    <void-page-head><h1 data-t="title">Stations</h1><p>All of them.</p><void-actions data-t="actions"><void-button><button>Add</button></void-button><void-button><button>Export</button></void-button></void-actions></void-page-head>
    <void-split><p data-t="first">First</p><p data-t="second">Second</p></void-split>
    <void-table stack data-t="table"><table><thead><tr><th>Name</th><th>State</th></tr></thead><tbody><tr><td data-t="cell">North</td><td data-t="cell-2">Open</td></tr></tbody></table></void-table>
    <p data-t="only-wide" data-void-hide="narrow">Wide</p><p data-t="only-narrow" data-void-hide="wide">Narrow</p>
  </void-page></main></void-shell>`;

/** PATTERNS in the page or in a shadow root that brings the theme along, with data-void-narrow on <html> and on the element around PATTERNS. */
async function patterns(page: Page, place: 'page' | 'shadow', { html = null, host = null }: { html?: string | null; host?: string | null } = {}): Promise<void> {
  await load(page, '/blank');
  await page.evaluate(([markup, place, attr, html, host]) => {
    if (html) document.documentElement.setAttribute(attr, html);
    const css = [...document.styleSheets].map((s) => [...s.cssRules].map((r) => r.cssText).join('\n')).join('\n');
    document.body.innerHTML = '<div id="app"></div>';
    const app = document.getElementById('app')!;
    if (host) app.setAttribute(attr, host);
    if (place === 'page') app.innerHTML = markup;
    else app.attachShadow({ mode: 'open' }).innerHTML = `<style>${css}</style>${markup}`;
  }, [PATTERNS, place, NARROW, html, host] as const);
  await settle(page);
  // The table measures itself after its first update.
  await page.evaluate(async () => {
    const app = document.getElementById('app')!;
    await (app.shadowRoot ?? app).querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('void-table')!.updateComplete;
  });
}

const boxesOf = (page: Page) =>
  page.evaluate(() => {
    const app = document.getElementById('app')!;
    return Object.fromEntries([...(app.shadowRoot ?? app).querySelectorAll<HTMLElement>('[data-t]')].map((el) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return [el.dataset.t!, { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) }];
    }));
  });

/** Which layout each pattern has: true for the phone layout. */
const narrowParts = async (page: Page) => {
  const b = await boxesOf(page);
  return {
    shell: b.main.y >= b.side.y + b.side.height,
    page: b.actions.y >= b.title.y + b.title.height,
    split: b.second.y >= b.first.y + b.first.height,
    hide: b['only-wide'].height === 0 && b['only-narrow'].height > 0,
  };
};
const every = (narrow: boolean) => ({ shell: narrow, page: narrow, split: narrow, hide: narrow });

for (const size of SIZES) {
  const narrow = size.width <= 768;
  test(`ShadowRootGetsThePhoneLayout: ${size.width}px`, async ({ page }) => {
    await page.setViewportSize(size);
    await patterns(page, 'page');
    const inPage = await boxesOf(page);
    await patterns(page, 'shadow');
    expect(await narrowParts(page)).toEqual(every(narrow));
    const b = await boxesOf(page);
    expect(b['cell-2'].y > b.cell.y, 'the table is stacked').toBe(narrow);
    // Everything stands where it does in an application that is the page.
    expect(b).toEqual(inPage);
  });
}

test('ShadowRootGetsThePhoneLayout: data-void-narrow on the shadow host', async ({ page }) => {
  for (const [host, width, narrow] of [
    [null, 768, true], [null, 769, false], ['md', 768, true], ['bogus', 768, true],
    ['sm', 576, true], ['sm', 577, false], ['lg', 1024, true], ['lg', 1025, false], ['off', 390, false],
  ] as const) {
    await page.setViewportSize({ width, height: 844 });
    await patterns(page, 'shadow', { host });
    const { shell, split, hide } = await narrowParts(page);
    expect({ shell, split, hide }, `${host} at ${width}px`).toEqual({ shell: narrow, split: narrow, hide: narrow });
  }
});

test('ShadowRootGetsThePhoneLayout: the page and the shadow root each follow their own attribute', async ({ page }) => {
  await page.setViewportSize(SIZES[1]);
  await patterns(page, 'shadow', { html: 'off' });
  expect((await narrowParts(page)).shell).toBe(true);
  await patterns(page, 'page', { host: 'off' });
  expect((await narrowParts(page)).shell).toBe(true);
  await patterns(page, 'page', { html: 'off' });
  expect((await narrowParts(page)).shell).toBe(false);
});
