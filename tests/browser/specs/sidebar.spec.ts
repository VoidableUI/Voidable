// SPDX-License-Identifier: MIT
//
// Sidebar (#122): the rail's width comes from --void-sidebar-width set in CSS (on the sidebar or an ancestor),
// and the width attribute overrides it; a project switcher (a dropdown menu trigger) above the navigation
// links lines up with the links' icons and labels.
import { test, expect, load, type Page } from '../helpers/test';

async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate(async (h) => {
    document.getElementById('case')?.remove();
    const d = document.createElement('div');
    d.id = 'case';
    d.innerHTML = h;
    document.body.append(d);
    await (window as any).__settle(d);
  }, html);
}

const widthOf = (page: Page, selector = 'void-sidebar') =>
  page.locator(selector).evaluate((el) => el.getBoundingClientRect().width);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await load(page, '/blank');
});

test.describe('width', () => {
  const body = '<div>Navigation</div>';

  test('without a width attribute the rail follows --void-sidebar-width set on an ancestor', async ({ page }) => {
    await mount(page, `<div style="--void-sidebar-width: 301px; display: flex"><void-sidebar>${body}</void-sidebar></div>`);
    expect(await widthOf(page)).toBe(301);
  });

  test('without a width attribute the rail follows --void-sidebar-width set on the sidebar', async ({ page }) => {
    await mount(page, `<div style="display: flex"><void-sidebar style="--void-sidebar-width: 287px">${body}</void-sidebar></div>`);
    expect(await widthOf(page)).toBe(287);
  });

  test('without either it is the theme width, not the width of its content', async ({ page }) => {
    await mount(page, `<div style="display: flex"><void-sidebar>${body}</void-sidebar></div>`);
    const theme = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.width = 'var(--void-sidebar-width)';
      document.body.append(probe);
      const w = probe.getBoundingClientRect().width;
      probe.remove();
      return w;
    });
    expect(theme).toBeGreaterThan(100);
    expect(await widthOf(page)).toBe(theme);
  });

  test('the width attribute overrides the token, and removing it hands the width back', async ({ page }) => {
    await mount(page, `<div style="--void-sidebar-width: 301px; display: flex"><void-sidebar width="260px">${body}</void-sidebar></div>`);
    expect(await widthOf(page)).toBe(260);
    await page.locator('void-sidebar').evaluate(async (el: any) => {
      el.removeAttribute('width');
      await el.updateComplete;
    });
    await expect.poll(() => widthOf(page)).toBe(301);
  });

  test('collapsed uses collapsed-width, else the collapsed token', async ({ page }) => {
    await mount(page, `<div style="display: flex"><void-sidebar collapsed collapsed-width="64px">${body}</void-sidebar></div>`);
    await expect.poll(() => widthOf(page)).toBe(64);
    await mount(page, `<div style="--void-sidebar-collapsed-width: 70px; display: flex"><void-sidebar collapsed>${body}</void-sidebar></div>`);
    await expect.poll(() => widthOf(page)).toBe(70);
    await page.locator('void-sidebar').evaluate(async (el: any) => {
      el.collapsed = false;
      el.style.setProperty('--void-sidebar-width', '210px');
      await el.updateComplete;
    });
    await expect.poll(() => widthOf(page)).toBe(210);
  });
});

test.describe('project switcher above the links', () => {
  const icon = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6"/></svg>';
  const shell = `
    <void-shell nav="side" style="min-height: 400px">
      <void-sidebar>
        <void-dropdown-menu>
          <void-dropdown-menu-trigger>
            <void-button variant="ghost" id="switcher">${icon}<span>Project</span></void-button>
          </void-dropdown-menu-trigger>
          <void-dropdown-menu-content>
            <void-dropdown-menu-item>First</void-dropdown-menu-item>
          </void-dropdown-menu-content>
        </void-dropdown-menu>
        <void-nav-links>
          <a href="/" id="link" aria-current="page">${icon}<span>Overview</span></a>
          <a href="/inbox">${icon}<span>Inbox</span><void-spacer></void-spacer><span>12</span></a>
        </void-nav-links>
      </void-sidebar>
      <main></main>
    </void-shell>`;

  test('its icon and label start where the nav link icon and label start', async ({ page }) => {
    await mount(page, shell);
    const x = await page.evaluate(() => {
      const left = (el: Element) => el.getBoundingClientRect().left;
      const switcher = document.querySelector('#switcher')!;
      const link = document.querySelector('#link')!;
      return {
        switcherIcon: left(switcher.querySelector('svg')!),
        switcherLabel: left(switcher.querySelector('span')!),
        linkIcon: left(link.querySelector('svg')!),
        linkLabel: left(link.querySelector('span')!),
      };
    });
    expect(Math.abs(x.switcherIcon - x.linkIcon), JSON.stringify(x)).toBeLessThanOrEqual(1);
    expect(Math.abs(x.switcherLabel - x.linkLabel), JSON.stringify(x)).toBeLessThanOrEqual(1);
  });

  test('the trigger is as wide as the rail content, not narrower', async ({ page }) => {
    await mount(page, shell);
    const w = await page.evaluate(() => ({
      switcher: document.querySelector('#switcher')!.getBoundingClientRect().width,
      links: document.querySelector('void-nav-links')!.getBoundingClientRect().width,
    }));
    expect(Math.abs(w.switcher - w.links), JSON.stringify(w)).toBeLessThanOrEqual(1);
  });

  test('a link with an icon, a label and a trailing count keeps the count at the far end', async ({ page }) => {
    await mount(page, shell);
    const m = await page.evaluate(() => {
      const a = document.querySelectorAll('void-nav-links a')[1]!;
      const count = a.querySelectorAll('span')[1]!.getBoundingClientRect();
      const link = a.getBoundingClientRect();
      return { countRight: count.right, linkRight: link.right };
    });
    // The link's inline padding is all that lies between the count and the link's edge.
    expect(m.linkRight - m.countRight).toBeLessThan(24);
  });
});

test.describe('the column of a shell sidebar', () => {
  test('fields, links and buttons share the rail edges, and the brand starts where the links\' text does', async ({ page }) => {
    await mount(page, `
      <void-shell nav="side" style="min-height: 400px">
        <void-sidebar>
          <void-brand><a href="/" id="brand">Relay</a></void-brand>
          <void-input data-box type="search" size="sm" aria-label="Find"></void-input>
          <void-select data-box size="sm" aria-label="Team"><select><option>All</option></select></void-select>
          <void-nav-links><a data-box href="/" aria-current="page"><span id="text">Overview</span></a></void-nav-links>
          <void-button data-box variant="ghost" size="sm">New channel</void-button>
        </void-sidebar>
        <main></main>
      </void-shell>`);
    const m = await page.evaluate(() => {
      const rect = (el: Element) => el.getBoundingClientRect();
      const boxes = [...document.querySelectorAll('[data-box]')].map((el) => {
        // The drawn box: a field's is around its native control, inside the host.
        const box = rect(el.matches('void-input, void-select') ? el.querySelector('input, select')! : el);
        return { tag: el.localName, left: box.left, right: box.right };
      });
      return { boxes, brand: rect(document.querySelector('#brand')!).left, text: rect(document.querySelector('#text')!).left };
    });
    const [first, ...rest] = m.boxes;
    for (const box of rest) {
      expect(Math.abs(box.left - first.left), JSON.stringify(m)).toBeLessThanOrEqual(1);
      expect(Math.abs(box.right - first.right), JSON.stringify(m)).toBeLessThanOrEqual(1);
    }
    expect(Math.abs(m.brand - m.text), JSON.stringify(m)).toBeLessThanOrEqual(1);

    // Narrow, the sidebar is a bar and its links a row: the brand still starts where the first link's text does.
    await page.setViewportSize({ width: 390, height: 844 });
    const narrow = await page.evaluate(() => ({
      brand: document.querySelector('#brand')!.getBoundingClientRect().left,
      text: document.querySelector('#text')!.getBoundingClientRect().left,
    }));
    expect(Math.abs(narrow.brand - narrow.text), JSON.stringify(narrow)).toBeLessThanOrEqual(1);
  });
});

test.describe('block dropdown menu (#137)', () => {
  const block = `
    <div style="width: 320px">
      <void-dropdown-menu block id="dd">
        <void-dropdown-menu-trigger><void-button id="trigger">Project</void-button></void-dropdown-menu-trigger>
        <void-dropdown-menu-content><void-dropdown-menu-item>One</void-dropdown-menu-item></void-dropdown-menu-content>
      </void-dropdown-menu>
    </div>`;

  test('the trigger fills its container and the open menu is at least as wide as the trigger', async ({ page }) => {
    await mount(page, block);
    expect(await widthOf(page, '#trigger')).toBe(320);
    await page.locator('#dd').evaluate(async (el: any) => {
      el.open = true;
      await el.updateComplete;
    });
    const supported = await page.evaluate(() => CSS.supports('min-width', 'anchor-size(width)'));
    if (supported) await expect.poll(() => widthOf(page, 'void-dropdown-menu-content')).toBeGreaterThanOrEqual(320);
    else expect(await widthOf(page, 'void-dropdown-menu-content')).toBeGreaterThanOrEqual(180);
  });

  test('without block the trigger keeps its own width', async ({ page }) => {
    await mount(page, block.replace(' block', ''));
    expect(await widthOf(page, '#trigger')).toBeLessThan(200);
  });
});

// Drag-resizable sidebar: `resizable`, `min-width` / `max-width`, a `void-sidebar-separator` part, `void-resize`.
test.describe('resizing', () => {
  const links = '<void-nav-links><a href="#a" aria-current="page">Overview</a><a href="#b">Reports</a></void-nav-links>';
  const shell = (attrs = '', dir = 'ltr') => `
    <div dir="${dir}" style="display: flex; height: 400px; width: 1000px">
      <void-sidebar id="sb" resizable width="240px" min-width="180px" max-width="480px" ${attrs}>${links}<void-sidebar-separator></void-sidebar-separator></void-sidebar>
      <main style="flex: 1">Content</main>
    </div>`;

  async function recordEvents(page: Page): Promise<void> {
    await page.locator('#sb').evaluate((el) => {
      (window as any).__resizes = [];
      el.addEventListener('void-resize', (e) => (window as any).__resizes.push({ width: (e as CustomEvent).detail.width, bubbles: e.bubbles }));
    });
  }
  const events = (page: Page) => page.evaluate(() => (window as any).__resizes as Array<{ width: string; bubbles: boolean }>);

  /** Drags the separator by dx pixels in several moves. */
  async function drag(page: Page, dx: number, steps = 8): Promise<void> {
    const r = await page.locator('void-sidebar-separator').boundingBox();
    const x = r!.x + r!.width / 2;
    const y = r!.y + r!.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y, { steps });
    await page.mouse.up();
  }

  test('upgrade keeps the rendered width, and the separator is a named separator with its value in pixels', async ({ page }) => {
    await mount(page, shell());
    expect(await widthOf(page)).toBe(240);
    const sep = page.locator('void-sidebar-separator');
    await expect(sep).toHaveAttribute('role', 'separator');
    await expect(sep).toHaveAttribute('aria-orientation', 'vertical');
    await expect(sep).toHaveAttribute('aria-valuenow', '240');
    await expect(sep).toHaveAttribute('aria-valuemin', '180');
    await expect(sep).toHaveAttribute('aria-valuemax', '480');
    await expect(sep).toHaveAttribute('aria-controls', 'sb');
    await expect(page.getByRole('separator', { name: 'Resize sidebar' })).toBeVisible();
    // Along the inner edge, inside the sidebar.
    const box = (await sep.boundingBox())!;
    const side = (await page.locator('#sb').boundingBox())!;
    expect(Math.abs(box.x + box.width - (side.x + side.width))).toBeLessThanOrEqual(1.5);
    expect(box.height).toBeCloseTo(side.height, 0);
  });

  test('upgrade goes straight to an authored width that is not the token, without animating to it', async ({ page }) => {
    await mount(page, shell().replace('width="240px"', 'width="333px"'));
    expect(await page.locator('#sb').evaluate((el) => el.getAnimations().length)).toBe(0);
    expect(await widthOf(page)).toBe(333);
  });

  test('a drag follows the pointer and fires void-resize once, at the end', async ({ page }) => {
    await mount(page, shell());
    await recordEvents(page);
    await drag(page, 60);
    expect(await widthOf(page)).toBe(300);
    expect(await events(page)).toEqual([{ width: '300px', bubbles: false }]);
    await expect(page.locator('void-sidebar-separator')).toHaveAttribute('aria-valuenow', '300');
    // The content beside it moved with it.
    expect((await page.locator('#case main').boundingBox())!.x).toBeCloseTo(300, 0);
  });

  test('a mouse drag focuses the separator without the focus ring and selects no text; Tab shows the ring', async ({ page }) => {
    await mount(page, `<button id="first">First</button>${shell()}`);
    const sep = page.locator('void-sidebar-separator');
    const ring = () => sep.evaluate((el) => el.matches(':focus-visible'));
    const selected = () => page.evaluate(() => String(getSelection()));
    await drag(page, 60);
    await expect(sep).toBeFocused();
    expect(await ring(), 'nothing focused before').toBe(false);
    expect(await selected()).toBe('');
    // After keyboard focus elsewhere too.
    await page.locator('#first').focus();
    await page.keyboard.press('Tab');
    await drag(page, -20);
    await expect(sep).toBeFocused();
    expect(await ring(), 'keyboard focus before').toBe(false);
    expect(await selected()).toBe('');
    // The keys work from there, and Tab focus shows the ring.
    await page.keyboard.press('ArrowRight');
    await expect(sep).toHaveAttribute('aria-valuenow', '290');
    await page.locator('void-nav-links a').last().focus();
    await page.keyboard.press('Tab');
    await expect(sep).toBeFocused();
    expect(await ring(), 'Tab').toBe(true);
  });

  test('a drag stops at max-width and min-width', async ({ page }) => {
    await mount(page, shell());
    await drag(page, 600);
    expect(await widthOf(page)).toBe(480);
    await drag(page, -400);
    expect(await widthOf(page)).toBe(180);
  });

  test('side="end": dragging towards the content widens it', async ({ page }) => {
    await mount(page, `
      <div style="display: flex; height: 400px; width: 1000px">
        <main style="flex: 1">Content</main>
        <void-sidebar id="sb" side="end" resizable width="240px" min-width="180px" max-width="480px">${links}<void-sidebar-separator></void-sidebar-separator></void-sidebar>
      </div>`);
    const sep = (await page.locator('void-sidebar-separator').boundingBox())!;
    const side = (await page.locator('#sb').boundingBox())!;
    expect(Math.abs(sep.x - side.x)).toBeLessThanOrEqual(1.5);
    await drag(page, -50);
    expect(await widthOf(page)).toBe(290);
    await page.locator('void-sidebar-separator').press('ArrowLeft');
    await expect.poll(() => widthOf(page)).toBe(300);
  });

  test('right-to-left: the separator is on the left edge and the drag direction mirrors', async ({ page }) => {
    await mount(page, shell('', 'rtl'));
    const sep = (await page.locator('void-sidebar-separator').boundingBox())!;
    const side = (await page.locator('#sb').boundingBox())!;
    expect(Math.abs(sep.x - side.x)).toBeLessThanOrEqual(1.5);
    await drag(page, -40);
    expect(await widthOf(page)).toBe(280);
    await page.locator('void-sidebar-separator').press('ArrowLeft');
    await expect.poll(() => widthOf(page)).toBe(290);
  });

  test('keyboard: Tab reaches it, arrows step, Home and End go to the bounds, Enter restores', async ({ page }) => {
    await mount(page, shell());
    await page.evaluate(() => document.documentElement.setAttribute('data-anim-speed', 'off'));
    await recordEvents(page);
    await page.locator('void-nav-links a').last().focus();
    await page.keyboard.press('Tab');
    await expect(page.locator('void-sidebar-separator')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => widthOf(page)).toBe(250);
    await page.keyboard.press('Shift+ArrowLeft');
    await expect.poll(() => widthOf(page)).toBe(200);
    await page.keyboard.press('End');
    await expect.poll(() => widthOf(page)).toBe(480);
    await page.keyboard.press('Home');
    await expect.poll(() => widthOf(page)).toBe(180);
    await page.keyboard.press('Enter');
    await expect.poll(() => widthOf(page)).toBe(240);
    expect((await events(page)).map((e) => e.width)).toEqual(['250px', '200px', '480px', '180px', '240px']);
  });

  test('a double-click restores the authored width', async ({ page }) => {
    await mount(page, shell());
    await drag(page, 100);
    expect(await widthOf(page)).toBe(340);
    await page.locator('void-sidebar-separator').dblclick();
    await expect.poll(() => widthOf(page)).toBe(240);
  });

  for (const [name, attr, css] of [
    ['a var() in width', 'width="var(--app-nav)"', ':root { --app-nav: 240px }'],
    ['a calc() in --void-sidebar-width', '', ':root { --void-sidebar-width: calc(200px + 40px) }'],
  ] as const) {
    test(`reset with ${name} reports the authored width, not one on the way to it`, async ({ page }) => {
      await page.addStyleTag({ content: css });
      await mount(page, shell().replace('width="240px"', attr));
      await recordEvents(page);
      const sep = page.locator('void-sidebar-separator');
      await expect(sep).toHaveAttribute('aria-valuenow', '240');
      await sep.focus();
      await page.keyboard.press('End');
      await expect.poll(() => widthOf(page)).toBe(480);
      await page.keyboard.press('Enter');
      await expect.poll(() => widthOf(page)).toBe(240);
      expect((await events(page)).map((e) => e.width)).toEqual(['480px', '240px']);
      await expect(sep).toHaveAttribute('aria-valuenow', '240');
    });
  }

  test('without resizable the separator is hidden and inert; collapsed turns resizing off', async ({ page }) => {
    await mount(page, shell().replace(' resizable', ''));
    await expect(page.locator('void-sidebar-separator')).toBeHidden();
    await expect(page.locator('void-sidebar-separator')).not.toHaveAttribute('role', 'separator');
    await mount(page, shell('collapsed collapsed-width="64px"'));
    await expect(page.locator('void-sidebar-separator')).toBeHidden();
    await expect(page.locator('void-sidebar-separator')).not.toHaveAttribute('tabindex', '0');
  });

  test('hover draws a control boundary along the edge, and focus draws the focus ring', async ({ page }) => {
    await mount(page, shell());
    const sep = page.locator('void-sidebar-separator');
    const before = () => sep.evaluate((el) => getComputedStyle(el, '::before').backgroundColor);
    expect(await before()).toBe('rgba(0, 0, 0, 0)');
    await sep.hover();
    await expect.poll(before).not.toBe('rgba(0, 0, 0, 0)');
    await page.mouse.move(600, 300);
    await page.locator('void-nav-links a').last().focus();
    await page.keyboard.press('Tab');
    await expect.poll(() => sep.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
    expect(await sep.evaluate((el) => getComputedStyle(el).cursor)).toBe('col-resize');
  });

  test('the dragged width survives a morph that renders the same markup', async ({ page }) => {
    await mount(page, shell());
    await drag(page, 60);
    expect(await widthOf(page)).toBe(300);
    await page.locator('#sb').evaluate(async (el: any) => {
      const tpl = document.createElement('template');
      tpl.innerHTML = el.outerHTML.replace(/ style="[^"]*"/, '');
      const incoming = tpl.content.firstElementChild as HTMLElement;
      el.voidBeforeMorph(incoming);
      el.setAttribute('style', incoming.getAttribute('style') ?? '');
      await el.updateComplete;
    });
    expect(await widthOf(page)).toBe(300);
  });

  // The strip covers the visible inner edge at every scroll position and costs the content nothing.
  test.describe('a sidebar longer than the screen', () => {
    const many = `<void-nav-links>${Array.from({ length: 60 }, (_, i) => `<a href="#l${i}">Link ${i}</a>`).join('')}</void-nav-links>`;
    const attrs = (side: string) => `id="sb" resizable side="${side}" width="240px" min-width="180px" max-width="480px"`;
    const separator = '<void-sidebar-separator></void-sidebar-separator>';
    const layouts = {
      shell: (side: string, dir: string, sep: string) => {
        const bar = `<void-sidebar ${attrs(side)}>${many}${sep}</void-sidebar>`;
        return `<void-shell nav="side" dir="${dir}">${side === 'end' ? `<main>Content</main>${bar}` : `${bar}<main>Content</main>`}</void-shell>`;
      },
      plain: (side: string, dir: string, sep: string) => {
        const bar = `<void-sidebar ${attrs(side)}>${many}${sep}</void-sidebar>`;
        const main = '<main style="flex: 1">Content</main>';
        return `<div dir="${dir}" style="display: flex; height: 600px">${side === 'end' ? main + bar : bar + main}</div>`;
      },
      'plain with padding and a gap': (side: string, dir: string, sep: string) =>
        layouts.plain(side, dir, sep).replace('<void-sidebar ', '<void-sidebar style="padding: 20px 12px 30px 18px; gap: 14px; overflow-y: scroll" '),
    };

    /** The case starts at the top left of the page, so the whole sidebar is on screen. */
    const flush = (page: Page) => page.addStyleTag({ content: 'body { margin: 0; padding: 0 } #case { position: absolute; inset: 0 0 auto }' });

    const metrics = (page: Page) =>
      page.locator('#sb').evaluate((el) => ({
        scrollHeight: el.scrollHeight,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        width: el.getBoundingClientRect().width,
        links: [...el.querySelectorAll('a')].slice(0, 2).map((a) => {
          const r = a.getBoundingClientRect();
          return [r.left, r.top + el.scrollTop, r.width];
        }),
      }));

    /** The separator's box against the sidebar's visible box (inside borders and scrollbar), and what is hit along the edge. */
    const edge = (page: Page) =>
      page.locator('#sb').evaluate((el) => {
        const s = el.getBoundingClientRect();
        const q = el.querySelector('void-sidebar-separator')!.getBoundingClientRect();
        const top = s.top + el.clientTop;
        const left = s.left + el.clientLeft;
        const atRight = (el.getAttribute('side') === 'end') === (getComputedStyle(el).direction === 'rtl');
        const x = atRight ? q.right - 2 : q.left + 2;
        return {
          top: q.top - top,
          bottom: q.bottom - (top + el.clientHeight),
          inner: atRight ? q.right - (left + el.clientWidth) : q.left - left,
          hits: [4, el.clientHeight / 2, el.clientHeight - 4].map((y) => document.elementFromPoint(x, top + y)?.localName),
        };
      });

    for (const [name, html] of Object.entries(layouts)) {
      for (const side of ['start', 'end']) {
        for (const dir of ['ltr', 'rtl']) {
          test(`${name}, side="${side}", ${dir}: the separator stays along the whole visible edge`, async ({ page }) => {
            await page.setViewportSize({ width: 1100, height: 600 });
            await flush(page);
            await mount(page, html(side, dir, ''));
            const without = await metrics(page);
            await mount(page, html(side, dir, separator));
            expect(await metrics(page)).toEqual(without);
            expect(without.scrollHeight).toBeGreaterThan(1500);

            for (const part of [0, 0.5, 1]) {
              await page.locator('#sb').evaluate((el, p) => { el.scrollTop = (el.scrollHeight - el.clientHeight) * p; }, part);
              const e = await edge(page);
              const at = `scrolled to ${part}: ${JSON.stringify(e)}`;
              expect(Math.abs(e.top), at).toBeLessThanOrEqual(1);
              expect(Math.abs(e.bottom), at).toBeLessThanOrEqual(1);
              expect(Math.abs(e.inner), at).toBeLessThanOrEqual(1);
              expect(e.hits, at).toEqual(Array(3).fill('void-sidebar-separator'));
            }

            // A drag that starts near the bottom of the edge, scrolled to the end.
            const b = (await page.locator('void-sidebar-separator').boundingBox())!;
            const scrolled = await page.locator('#sb').evaluate((el) => el.scrollTop);
            const x = b.x + b.width / 2;
            const y = b.y + b.height - 10;
            const widen = (side === 'end') === (dir === 'rtl') ? 60 : -60;
            await page.mouse.move(x, y);
            await page.mouse.down();
            await page.mouse.move(x + widen, y, { steps: 5 });
            await page.mouse.up();
            expect(await widthOf(page)).toBe(300);
            expect(await page.locator('#sb').evaluate((el) => el.scrollTop)).toBe(scrolled);
          });
        }
      }
    }

    test('keyboard focus keeps the scroll position, and the strip follows a change of height', async ({ page }) => {
      await page.setViewportSize({ width: 1100, height: 600 });
      await flush(page);
      await mount(page, layouts.shell('start', 'ltr', separator));
      await page.locator('#sb').evaluate((el) => { el.scrollTop = 500; });
      await page.locator('void-sidebar-separator').evaluate((el) => el.focus());
      expect(await page.locator('#sb').evaluate((el) => el.scrollTop)).toBe(500);
      await page.setViewportSize({ width: 1100, height: 450 });
      await expect.poll(async () => (await page.locator('void-sidebar-separator').boundingBox())!.height).toBe(450);
      const e = await edge(page);
      expect([e.top, e.bottom]).toEqual([0, 0]);
    });

    test('removing resizable or the separator leaves no measurements behind', async ({ page }) => {
      await mount(page, layouts.shell('start', 'ltr', separator));
      const style = () => page.locator('#sb').evaluate((el) => el.getAttribute('style') ?? '');
      expect(await style()).toContain('--_void-sidebar-view');
      await page.locator('void-sidebar-separator').evaluate((el) => el.remove());
      await expect.poll(style).not.toContain('--_void-sidebar-view');
    });

    test('beside a classic scrollbar both the separator and the scrollbar stay usable', async ({ playwright }) => {
      test.skip(test.info().project.name !== 'chromium', 'only Chromium can be started with classic scrollbars');
      // Playwright hides scrollbars in headless Chromium; this browser keeps them.
      const browser = await playwright.chromium.launch({
        ...test.info().project.use.launchOptions,
        ignoreDefaultArgs: ['--hide-scrollbars'],
      });
      try {
        const page = await browser.newPage({ viewport: { width: 1100, height: 600 } });
        await load(page, new URL('/blank', test.info().project.use.baseURL).href);
        await flush(page);
        for (const [side, dir] of [['start', 'ltr'], ['end', 'ltr'], ['start', 'rtl'], ['end', 'rtl']]) {
          const at = `${side} ${dir}`;
          await mount(page, layouts.shell(side, dir, separator));
          const bar = await page.locator('#sb').evaluate((el: HTMLElement) => {
            const s = el.getBoundingClientRect();
            const size = el.offsetWidth - el.clientWidth - 1; // less the sidebar's one-pixel rule
            const right = getComputedStyle(el).direction === 'ltr';
            const inner = right ? s.left + el.clientLeft + el.clientWidth : s.left + el.clientLeft - size;
            return { size, x: inner + size / 2, hit: document.elementFromPoint(inner + size / 2, 300)?.localName };
          });
          expect(bar.size, at).toBeGreaterThan(5);
          expect(bar.hit, at).toBe('void-sidebar');
          const e = await edge(page);
          expect([e.top, e.bottom, e.inner].every((v) => Math.abs(v) <= 1), `${at}: ${JSON.stringify(e)}`).toBe(true);
          expect(e.hits, at).toEqual(Array(3).fill('void-sidebar-separator'));

          // The scrollbar's thumb scrolls and does not resize.
          await page.mouse.move(bar.x, 60);
          await page.mouse.down();
          await page.mouse.move(bar.x, 260, { steps: 5 });
          await page.mouse.up();
          await expect.poll(() => page.locator('#sb').evaluate((el) => el.scrollTop), at).toBeGreaterThan(100);
          expect(await widthOf(page), at).toBe(240);

          // The separator beside it resizes and does not scroll.
          const scrolled = await page.locator('#sb').evaluate((el) => el.scrollTop);
          const b = (await page.locator('void-sidebar-separator').boundingBox())!;
          const widen = (side === 'end') === (dir === 'rtl') ? 60 : -60;
          await page.mouse.move(b.x + b.width / 2, 500);
          await page.mouse.down();
          await page.mouse.move(b.x + b.width / 2 + widen, 500, { steps: 5 });
          await page.mouse.up();
          expect(await widthOf(page), at).toBe(300);
          expect(await page.locator('#sb').evaluate((el) => el.scrollTop), at).toBe(scrolled);
        }
      } finally {
        await browser.close();
      }
    });

    test('with a coarse pointer the hit area covers the padding along the edge at every scroll position, and no more', async ({ browser }) => {
      test.skip(test.info().project.name === 'firefox', 'Playwright cannot emulate a coarse pointer in Firefox');
      const context = await browser.newContext({ hasTouch: true, viewport: { width: 1100, height: 600 } });
      const page = await context.newPage();
      await load(page, new URL('/blank', test.info().project.use.baseURL).href);
      test.skip(!(await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches)), 'no coarse pointer in this engine');
      await flush(page);
      for (const side of ['start', 'end']) {
        await mount(page, layouts.shell(side, 'ltr', separator));
        for (const part of [0, 0.5, 1]) {
          const hits = await page.locator('#sb').evaluate((el, p) => {
            el.scrollTop = (el.scrollHeight - el.clientHeight) * p;
            const q = el.querySelector('void-sidebar-separator')!.getBoundingClientRect();
            const end = el.getAttribute('side') === 'end';
            const padding = parseFloat(end ? getComputedStyle(el).paddingLeft : getComputedStyle(el).paddingRight);
            const at = (inwards: number) => [4, 300, 590].map((y) => document.elementFromPoint(end ? q.left + inwards : q.right - inwards, q.top + y)?.localName);
            return { padding, strip: q.width, inside: at(padding - 1), past: at(padding + 1) };
          }, part);
          expect(hits.padding, 'the padding is wider than the strip').toBeGreaterThan(hits.strip);
          expect(hits.inside, `${side} at ${part}`).toEqual(Array(3).fill('void-sidebar-separator'));
          expect(hits.past, `${side} at ${part}`).not.toContain('void-sidebar-separator');
        }
      }
      await context.close();
    });
  });
});

// The sidebar is tinted off the page, and what is in it derives its fills from the tint: a hover or selected
// fill is a step from the sidebar's fill, not from the page's, so it shows on the tint in both schemes.
test.describe('fill', () => {
  const rail = (attrs = '') => `
    <div style="display: flex; height: 300px">
      <void-sidebar ${attrs} aria-label="Navigation">
        <void-nav-links orientation="vertical">
          <a id="current" href="#a" aria-current="page">Overview</a>
          <a id="other" href="#b">Reports</a>
        </void-nav-links>
        <void-list role="list" aria-label="Channels">
          <void-list-item id="item" interactive>General</void-list-item>
        </void-list>
      </void-sidebar>
      <void-nav-links orientation="vertical"><a id="page-current" href="#c" aria-current="page">On the page</a></void-nav-links>
    </div>`;

  /** The background of an element as sRGB channels 0–255, composited over nothing (the fills here are opaque). */
  const fill = (page: Page, selector: string) =>
    page.locator(selector).evaluate((el) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.fillStyle = getComputedStyle(el).backgroundColor;
      ctx.fillRect(0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data];
    });
  /** The colour of the page itself, on the root's tokens. */
  const fillOfPage = async (page: Page) => {
    await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.id = 'page-probe';
      probe.style.background = 'var(--void-color-bg)';
      document.body.append(probe);
    });
    const colour = await fill(page, '#page-probe');
    await page.locator('#page-probe').evaluate((el) => el.remove());
    return colour;
  };
  const distance = (a: number[], b: number[]) => Math.max(...a.slice(0, 3).map((v, i) => Math.abs(v - b[i])));

  for (const scheme of ['dark', 'light'] as const) {
    test(`is a step off the page, and the selected and hover fills are steps off it (${scheme})`, async ({ page }) => {
      await page.evaluate((s) => document.documentElement.setAttribute('data-theme', s), scheme);
      await mount(page, rail());
      const pageFill = await fillOfPage(page);
      const sidebar = await fill(page, 'void-sidebar');
      expect(sidebar[3]).toBe(255);
      expect(distance(sidebar, pageFill), 'sidebar against the page').toBeGreaterThanOrEqual(10);

      // Selected: further from the sidebar's fill than the tint is from nothing, and not the page's selected fill.
      const current = await fill(page, '#current');
      expect(distance(current, sidebar), 'selected link against the sidebar').toBeGreaterThanOrEqual(12);
      expect(distance(current, await fill(page, '#page-current')), 'selected link in the sidebar against one on the page').toBeGreaterThanOrEqual(5);

      await page.locator('#item').hover();
      await expect.poll(async () => distance(await fill(page, '#item'), sidebar), { message: 'hovered item against the sidebar' }).toBeGreaterThanOrEqual(12);
    });
  }

  test('is lighter than the page in dark, on black and at every page tint', async ({ page }) => {
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await mount(page, rail());
    for (const tint of ['0', '0.25', '0.5', '0.75', '1']) {
      await page.evaluate((t) => document.documentElement.style.setProperty('--void-page-tint', t), tint);
      const pageFill = await fillOfPage(page);
      const sidebar = await fill(page, 'void-sidebar');
      if (tint === '0') expect(pageFill.slice(0, 3), 'an untinted page is black').toEqual([0, 0, 0]);
      else if (tint === '1') expect(Math.max(...pageFill.slice(0, 3)), 'a tinted page is not black').toBeGreaterThan(0);
      for (const channel of [0, 1, 2]) {
        expect(sidebar[channel] - pageFill[channel], `channel ${channel}, page tint ${tint}`).toBeGreaterThanOrEqual(8);
      }
    }
  });

  test('--void-sidebar-surface replaces the tint, and what is inside follows it', async ({ page }) => {
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
    await mount(page, rail('style="--void-sidebar-surface: rgb(200, 220, 240)"'));
    expect((await fill(page, 'void-sidebar')).slice(0, 3)).toEqual([200, 220, 240]);
    const current = await fill(page, '#current');
    // A step of the foreground mixed into the author's blue: still blue-tinted, and darker than it.
    expect(current[2]).toBeGreaterThan(current[0]);
    expect(current[0]).toBeLessThan(200);
  });

  test('a sidebar the colour of the page: --void-sidebar-surface: var(--void-color-page)', async ({ page }) => {
    await mount(page, rail('style="--void-sidebar-surface: var(--void-color-page)"'));
    const sidebar = await fill(page, 'void-sidebar');
    await mount(page, `<div id="probe" style="background: var(--void-color-bg); height: 10px"></div>`);
    expect(distance(sidebar, await fill(page, '#probe'))).toBe(0);
  });
});
