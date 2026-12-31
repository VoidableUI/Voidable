// SPDX-License-Identifier: MIT
//
// Modern Web Guidance on small parts (themes on a component, icons, tooltips,
// tables, scroll hints, truncated text, dropdowns) and on visual design
// (colour, dark mode, typography), on the elements of @voidable/ui with the
// theme. A test is named after the id of its recommendation in ../manifest.json,
// which holds the full text; what an existing spec already proves is mapped
// there and not repeated here.
import { test, expect, load, settle, expectedFailure, type Page } from '../../helpers/test';

const mount = async (page: Page, html: string, query = '') => {
  await load(page, `/blank${query}`);
  await page.evaluate((html) => (document.getElementById('root')!.innerHTML = html), html);
  await settle(page);
};
const themeCss = async (page: Page) => (await (await page.request.get('/build/theme.css')).text()).replace(/\/\*[\s\S]*?\*\//g, '');

test.describe('colour schemes', () => {
  const PARTS = `<void-card><void-card-body>Text <void-select aria-label="Pick"><select><option>One</option></select></void-select>
    <void-textarea aria-label="Note"></void-textarea><void-scroll-area style="--void-scroll-area-max-height: 3rem"><p>One</p><p>Two</p><p>Three</p></void-scroll-area></void-card-body></void-card>`;
  /** What a region looks like: its own ink, a card's ink and fill, and the scheme its native parts take. */
  const look = (page: Page, id: string) =>
    page.evaluate((id) => {
      const el = document.getElementById(id)!;
      const card = getComputedStyle(el.querySelector('void-card')!);
      const scheme = (s: string) => getComputedStyle(el.querySelector(s)!).colorScheme;
      return {
        ink: getComputedStyle(el).color,
        card: [card.color, card.backgroundColor, card.borderTopColor],
        page: getComputedStyle(el).getPropertyValue('--void-color-bg').trim(),
        native: [scheme('select'), scheme('textarea'), scheme('.void-scroll-area-viewport')],
      };
    }, id);
  const REGIONS = `<div id="light" data-theme="light">${PARTS}</div><div id="dark" data-theme="dark">${PARTS}</div><div id="none">${PARTS}</div>`;

  for (const [id, other, sentence] of [
    ['component-specific-light-dark-theme/9ba499fe', 'dark', 'a region forced to light has the light colours on a dark system'],
    ['component-specific-light-dark-theme/bcb6f5f2', 'light', 'a region forced to dark has the dark colours on a light system'],
  ] as const) {
    const forced = other === 'dark' ? 'light' : 'dark';
    test(`${id}: ${sentence}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: forced });
      await mount(page, REGIONS, '?theme=none');
      const wanted = await look(page, 'none');
      await page.emulateMedia({ colorScheme: other });
      await settle(page);
      await expect.poll(() => look(page, forced)).toEqual(wanted);
      // And the rest of the page did follow the system.
      expect((await look(page, 'none')).card).not.toEqual(wanted.card);
    });
  }

  test('dark-mode/f28077b6: native controls and scrollbars take the scheme in force, on the page and in a forced region', async ({ page }) => {
    for (const system of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: system });
      await mount(page, REGIONS, '?theme=none');
      expect((await look(page, 'none')).native).toEqual([system, system, system]);
      expect((await look(page, 'light')).native).toEqual(['light', 'light', 'light']);
      expect((await look(page, 'dark')).native).toEqual(['dark', 'dark', 'dark']);
    }
  });

  test('dark-mode/e42b882a: the root element takes the scheme of the system', async ({ page }) => {
    await load(page, '/blank?theme=none');
    for (const system of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: system });
      await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(system);
    }
  });

  test('component-specific-light-dark-theme/ef1de34b: no custom property is registered as a colour', async ({ page }) => {
    const registered = [...(await themeCss(page)).matchAll(/@property\s+(--[\w-]+)\s*\{([^}]*)\}/g)].map((m) => [m[1], m[2]]);
    expect(registered.length).toBeGreaterThan(0);
    expect(registered.filter(([, body]) => /<color>|<image>/.test(body)).map(([name]) => name)).toEqual([]);
  });

  test('dark-mode/1c81eae8: accent-color differs between light and dark', async ({ page }) => {
    const box = '<void-prose><ul><li><input type="checkbox" checked> Done</li></ul></void-prose>';
    await mount(page, `<div data-theme="light">${box}</div><div data-theme="dark">${box}</div>`);
    const [light, dark] = await page.locator('void-prose input').evaluateAll((els) => els.map((el) => getComputedStyle(el).accentColor));
    expect(light).not.toBe('auto');
    expect(light).not.toBe(dark);
  });

  test('dark-mode/0d88e2e8: scrollbar colours come from the tokens and differ between light and dark', async ({ page }) => {
    const scrollers = '<void-scroll-area><p>Text</p></void-scroll-area><void-table scrollable><table><tr><td>Cell</td></tr></table></void-table>';
    await mount(page, `<div data-theme="light">${scrollers}</div><div data-theme="dark">${scrollers}</div>`);
    test.skip(!(await page.evaluate(() => CSS.supports('scrollbar-color', 'auto'))), 'this engine has no scrollbar-color');
    const colors = (s: string) => page.locator(s).evaluateAll((els) => els.map((el) => getComputedStyle(el).scrollbarColor));
    for (const s of ['.void-scroll-area-viewport', 'void-table']) {
      const [light, dark] = await colors(s);
      expect(light, s).not.toBe('auto');
      expect(light, s).not.toBe(dark);
    }
  });

  test('dark-mode/f60a57ef: a drawn ::-webkit-scrollbar has a size', async ({ page }) => {
    const css = await themeCss(page);
    const drawn = [...css.matchAll(/([^{}]*)::-webkit-scrollbar-thumb\s*\{/g)].map((m) => m[1].trim());
    expect(drawn.length).toBeGreaterThan(0);
    for (const scroller of drawn) {
      const rule = css.slice(css.indexOf(`${scroller}::-webkit-scrollbar {`)).split('}')[0];
      expect(rule, scroller).toMatch(/width:\s*\d+px/);
      expect(rule, scroller).toMatch(/height:\s*\d+px/);
    }
  });
});

test.describe('icons', () => {
  /** One of each icon the theme draws as a mask: a select's arrow, a tree's, a collapsible's and a download button's. */
  const ICONS = `<void-select aria-label="Pick"><select><option>One</option></select></void-select>
    <void-collapsible><void-collapsible-trigger><button>More</button></void-collapsible-trigger><void-collapsible-content>Text</void-collapsible-content></void-collapsible>
    <void-accordion><void-accordion-item value="a"><void-accordion-trigger><button>One</button></void-accordion-trigger><void-accordion-content>Text</void-accordion-content></void-accordion-item></void-accordion>
    <void-file-chip name="notes.txt"></void-file-chip>`;
  /** Every pseudo-element that is a masked box: its fill, its element's ink and its size. */
  const masked = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll('#root *')].flatMap((el) =>
        ['::before', '::after'].flatMap((pseudo) => {
          const cs = getComputedStyle(el, pseudo);
          if (cs.content === 'none' || !cs.maskImage.startsWith('url(')) return [];
          return [{ el: `${el.localName}.${el.className}${pseudo}`, image: cs.maskImage.slice(0, 20), fill: cs.backgroundColor, ink: cs.color, width: parseFloat(cs.width), height: parseFloat(cs.height) }];
        }),
      ),
    );

  test('icons/ccb5959a: the icon of a button or a label takes the colour of its text', async ({ page }) => {
    await mount(page, `<void-code><void-code-title>a.txt</void-code-title><pre><code>x</code></pre></void-code><void-file-chip name="notes.txt" removable></void-file-chip>`);
    await page.addStyleTag({ content: '#root button, #root .void-file-chip-media { color: rgb(1, 2, 3) !important; transition: none !important } #root *::before { transition: none !important }' });
    await settle(page);
    const icons = (await masked(page)).filter((icon) => /^button|media/.test(icon.el));
    expect(icons.length).toBeGreaterThanOrEqual(2);
    for (const icon of icons) expect(icon.fill, icon.el).toBe('rgb(1, 2, 3)');
  });

  test('icons/931d5ee8: a masked icon grows with the text size of the page', async ({ page }) => {
    await mount(page, ICONS);
    const before = await masked(page);
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await settle(page);
    const after = await masked(page);
    expect(before.length).toBeGreaterThanOrEqual(3);
    before.forEach((icon, i) => {
      expect(after[i].width / icon.width, icon.el).toBeCloseTo(2, 1);
      expect(after[i].height / icon.height, icon.el).toBeCloseTo(2, 1);
    });
  });
});

test.describe('tooltips and dropdowns', () => {
  const TIP = `<div style="padding: 10rem"><void-tooltip id="tip"><void-tooltip-trigger><void-button id="b">Copy</void-button></void-tooltip-trigger><void-tooltip-content>Copies the link</void-tooltip-content></void-tooltip>
    <void-dropdown-menu id="menu"><void-dropdown-menu-trigger><void-button id="m">Menu</void-button></void-dropdown-menu-trigger><void-dropdown-menu-content><void-menu-item id="one">One</void-menu-item><void-menu-item>Two</void-menu-item></void-dropdown-menu-content></void-dropdown-menu></div>`;
  const tip = (page: Page) => page.locator('void-tooltip-content');
  const menu = (page: Page) => page.locator('void-dropdown-menu-content');
  const showTip = async (page: Page) => {
    await page.keyboard.press('Tab');
    await expect(tip(page)).toBeVisible();
  };

  test('position-aware-tooltips/65870071: an open tooltip is a popover in the top layer', async ({ page }) => {
    await mount(page, TIP);
    await showTip(page);
    await expect(tip(page)).toHaveAttribute('popover', 'manual');
    await expect(tip(page)).toHaveAttribute('role', 'tooltip');
    expect(await tip(page).evaluate((el) => el.matches(':popover-open'))).toBe(true);
  });

  test('viewport-aware-dropdowns/52971383: an open dropdown menu is a popover in the top layer', async ({ page }) => {
    await mount(page, TIP);
    await page.locator('#m').click();
    await expect(menu(page)).toBeVisible();
    await expect(menu(page)).toHaveAttribute('popover', /./);
    expect(await menu(page).evaluate((el) => el.matches(':popover-open'))).toBe(true);
  });

  test('viewport-aware-dropdowns/36420266: the browser places tooltips and menus with position-area and flips them, where it can', async ({ page }) => {
    await mount(page, TIP);
    test.skip(!(await page.evaluate(() => CSS.supports('position-area: block-end') && CSS.supports('position-try-fallbacks: flip-block'))), 'this engine has no anchor positioning');
    await showTip(page);
    const placed = (s: string) => page.locator(s).evaluate((el) => {
      const cs = getComputedStyle(el) as any;
      return { area: cs.positionArea, fallbacks: cs.positionTryFallbacks, anchored: cs.positionAnchor.startsWith('--') };
    });
    const top = await placed('void-tooltip-content');
    await page.locator('#m').click();
    await expect(menu(page)).toBeVisible();
    const bottom = await placed('void-dropdown-menu-content');
    // Engines shorten the computed keywords ("end span-end").
    expect(top.area).toMatch(/^(block-)?start/);
    expect(bottom.area).toMatch(/^(block-)?end/);
    for (const { fallbacks, anchored } of [top, bottom]) {
      expect(fallbacks).toBe('flip-block, flip-inline, flip-block flip-inline');
      expect(anchored).toBe(true);
    }
  });

  test('position-aware-tooltips/2fe4535d: without the Popover API and anchor positioning, tooltips and menus still open beside their trigger', async ({ page }) => {
    await page.addInitScript(() => {
      for (const name of ['showPopover', 'hidePopover', 'togglePopover', 'popover']) delete (HTMLElement.prototype as any)[name];
      const supports = CSS.supports.bind(CSS);
      CSS.supports = ((...args: [string, string]) => !/anchor-name|position-area|position-try/.test(args.join(':')) && supports(...args)) as typeof CSS.supports;
    });
    await mount(page, TIP);
    expect(await page.evaluate(() => 'showPopover' in HTMLElement.prototype)).toBe(false);
    await expect(tip(page)).toBeHidden();
    await showTip(page);
    const button = (await page.locator('#b').boundingBox())!;
    const bubble = (await tip(page).boundingBox())!;
    expect(bubble.y + bubble.height).toBeLessThanOrEqual(button.y);
    expect(Math.abs(bubble.x + bubble.width / 2 - (button.x + button.width / 2))).toBeLessThan(2);
    await page.locator('#m').click();
    await expect(menu(page)).toBeVisible();
    const trigger = (await page.locator('#m').boundingBox())!;
    const panel = (await menu(page).boundingBox())!;
    expect(panel.y).toBeGreaterThanOrEqual(trigger.y + trigger.height);
    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden();
  });
});

test.describe('tables', () => {
  const HEAD = ['Name', 'Region', 'Revenue', 'Owner', 'Updated', 'Status'];
  const table = (attrs: string, rows = 20) => `<void-table id="t" ${attrs}><table><caption>Accounts</caption>
    <thead><tr>${HEAD.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead>
    <tbody>${Array.from({ length: rows }, (_, r) => `<tr>${HEAD.map((h) => `<td>${h} number ${r + 1}</td>`).join('')}</tr>`).join('')}</tbody></table></void-table>`;

  test('responsive-table/5627f68c: a sticky header stays at the top while the rows scroll', async ({ page }) => {
    await mount(page, table('scrollable sticky-header max-height="200px"'));
    const top = () => page.evaluate(() => document.querySelector('#t th')!.getBoundingClientRect().top - document.querySelector('#t')!.getBoundingClientRect().top);
    await page.locator('#t').evaluate((el) => (el.scrollTop = 150));
    await expect.poll(() => page.locator('#t').evaluate((el) => el.scrollTop)).toBe(150);
    expect(Math.abs(await top())).toBeLessThanOrEqual(1);
  });

  test('responsive-table/0a1f2476: a sticky first column stays at the start while the columns scroll', async ({ page }) => {
    await page.setViewportSize({ width: 400, height: 800 });
    for (const dir of ['ltr', 'rtl']) {
      await mount(page, `<div dir="${dir}">${table('scrollable sticky-column', 3)}</div>`);
      const offset = () => page.evaluate((dir) => {
        const [cell, host] = ['#t td', '#t'].map((s) => document.querySelector(s)!.getBoundingClientRect());
        return Math.abs(dir === 'ltr' ? cell.left - host.left : cell.right - host.right);
      }, dir);
      await page.locator('#t').evaluate((el, x) => (el.scrollLeft = x), dir === 'ltr' ? 120 : -120);
      await expect.poll(() => page.locator('#t').evaluate((el) => Math.abs(el.scrollLeft))).toBe(120);
      expect(await offset(), dir).toBeLessThanOrEqual(1);
    }
  });

  const tops = (page: Page) => page.locator('#t tbody tr').evaluateAll((rows) => rows.map((r) => r.getBoundingClientRect()).map((r) => [r.top, r.bottom]));

  test('responsive-table/17b96df4: in a narrow container each row becomes a block with labelled values', async ({ page }) => {
    await mount(page, `<div id="box" style="width: 1000px">${table('stack', 3)}</div>`);
    const display = () => page.locator('#t tbody tr').first().evaluate((el) => getComputedStyle(el).display);
    const labels = () => page.locator('#t tbody tr').first().locator('td').evaluateAll((cells) => cells.map((c) => getComputedStyle(c, '::before').content));
    expect(await display()).toBe('table-row');
    // The container, not the window, decides.
    await page.locator('#box').evaluate((el) => (el.style.width = '320px'));
    await expect.poll(display).toBe('grid');
    const rows = await tops(page);
    expect(rows[1][0]).toBeGreaterThanOrEqual(rows[0][1]);
    expect(rows[0][1] - rows[0][0]).toBeGreaterThan(100);
    expect(await labels()).toEqual(HEAD.map((h) => `"${h}"`));
  });

  test('responsive-table/019838ad: a stacked table keeps its rows, headers and cells in the accessibility tree', async ({ page }) => {
    await mount(page, `<div style="width: 320px">${table('stack', 2)}</div>`);
    await expect(page.getByRole('table', { name: 'Accounts' })).toBeVisible();
    await expect(page.getByRole('row')).toHaveCount(3);
    await expect(page.getByRole('columnheader')).toHaveCount(HEAD.length);
    await expect(page.getByRole('cell')).toHaveCount(2 * HEAD.length);
  });
});

test.describe('scroll hints', () => {
  const TABS = Array.from({ length: 16 }, (_, i) => `tab-${i}`);
  const tabs = (names: string[]) => `<void-tabs value="tab-0"><void-tabs-list id="s">${names.map((n) => `<void-tabs-trigger value="${n}">Section ${n}</void-tabs-trigger>`).join('')}</void-tabs-list>${names.map((n) => `<void-tabs-content value="${n}">${n}</void-tabs-content>`).join('')}</void-tabs>`;
  const wide = (columns: number) => `<void-table id="s" scrollable><table><tr>${'<th>Column name</th>'.repeat(columns)}</tr><tr>${'<td>Some value</td>'.repeat(columns)}</tr></table></void-table>`;
  /**
   * How much of the scroller shows at its start and end edge, 0 to 1: the mask as painted. The
   * scroller is painted white on black, so its edge pixel is the mask's strength.
   */
  const edges = async (page: Page) => {
    const box = (await page.locator('#s').boundingBox())!;
    const shot = await page.screenshot({ clip: { x: box.x, y: box.y + 4, width: box.width, height: 2 }, animations: 'allow' });
    return page.evaluate(async (b64) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const canvas = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height });
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      const at = (x: number) => ctx.getImageData(x, 0, 1, 1).data[0] > 200;
      return { start: !at(3), end: !at(bitmap.width - 4) };
    }, shot.toString('base64'));
  };
  const PAINT = '#root { background: black } #s, #s *, #s *::before { background: white !important; color: white !important; border-color: white !important; box-shadow: none !important }';
  const show = async (page: Page, html: string) => {
    await mount(page, `<div style="width: 480px">${html}</div>`);
    await page.addStyleTag({ content: PAINT });
    await settle(page);
  };
  /** Faded at the end, then on both sides, then at the start. */
  const expectHints = async (page: Page) => {
    const to = (f: number) => page.locator('#s').evaluate((el, f) => el.scrollTo({ left: (el.scrollWidth - el.clientWidth) * f, behavior: 'instant' }), f);
    await expect.poll(() => edges(page), 'at the start').toEqual({ start: false, end: true });
    await to(0.5);
    await expect.poll(() => edges(page), 'in the middle').toEqual({ start: true, end: true });
    await to(1);
    await expect.poll(() => edges(page), 'at the end').toEqual({ start: true, end: false });
  };

  test('scrollability-affordance-hints/1f7da7af: a table that scrolls fades at each edge that has more beyond it', async ({ page }) => {
    await show(page, wide(12));
    await expectHints(page);
  });

  test('scrollability-affordance-hints/57b8fb41: a table or row of tabs that fits has no fade', async ({ page }) => {
    for (const html of [wide(2), tabs(TABS.slice(0, 2))]) {
      await show(page, html);
      expect(await page.locator('#s').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
      expect(await edges(page)).toEqual({ start: false, end: false });
    }
  });

  test('scrollability-affordance-hints/afc4e493: the fade is a mask on the scroller, with no element added', async ({ page }) => {
    for (const html of [wide(12), tabs(TABS)]) {
      await show(page, html);
      const found = await page.locator('#s').evaluate((el) => ({ mask: getComputedStyle(el).maskImage, children: [...new Set([...el.children].map((c) => c.localName))] }));
      expect(found.mask).toContain('linear-gradient');
      expect(['table', 'void-tabs-trigger']).toContain(found.children.join());
    }
  });

  test('scrollability-affordance-hints/c9585e55: a tab under the fade can be clicked', async ({ page }) => {
    await show(page, tabs(TABS));
    const box = (await page.locator('#s').boundingBox())!;
    const [x, y] = [box.x + box.width - 6, box.y + box.height / 2];
    const value = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('void-tabs-trigger')?.getAttribute('value'), [x, y]);
    expect(value).toBeTruthy();
    await page.mouse.click(x, y);
    await expect(page.locator('void-tabs')).toHaveAttribute('value', value!);
  });

  test('scrollability-affordance-hints/e6fe0611: a row of tabs, which hides its scrollbar, fades at each edge that has more beyond it', async ({ page }) => {
    await load(page, '/blank');
    test.skip(!(await page.evaluate(() => CSS.supports('animation-timeline: scroll()'))), 'without scroll-driven animations: see scrollability-affordance-hints/88c6cb0c');
    await show(page, tabs(TABS));
    await expectHints(page);
  });

  test('scrollability-affordance-hints/88c6cb0c: without scroll-driven animations a row of tabs still shows that it scrolls', async ({ page }) => {
    // Such a browser says so to scripts and to stylesheets.
    await page.addInitScript(() => {
      const supports = CSS.supports.bind(CSS) as (...args: string[]) => boolean;
      CSS.supports = (...args: string[]) => !args[0].includes('animation-timeline') && supports(...args);
    });
    await page.route('**/build/theme.css', async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replaceAll('(animation-timeline: scroll())', '(animation-timeline: none-of-these())') });
    });
    await show(page, tabs(TABS));
    expect(await page.locator('#s').evaluate((el) => el.getAnimations().length)).toBe(0);
    await expectHints(page);
  });
});

test.describe('text on one line', () => {
  const NAME = 'a-very-long-name-that-cannot-fit-in-a-narrow-box-whatever-the-font-may-be';
  const LONG = `<div id="narrow" style="width: 180px">
    <void-file-chip name="${NAME}.pdf" href="#f"></void-file-chip>
    <void-code><void-code-title>${NAME}</void-code-title><pre><code>x</code></pre></void-code>
    <void-tree aria-label="Files"><void-tree-item value="a"><void-tree-item-label>${NAME}</void-tree-item-label></void-tree-item></void-tree>
    <void-select aria-label="Pick"><select><option>${NAME}</option></select></void-select></div>`;
  const CUT = ['.void-file-chip-stem', 'void-code-title', 'void-tree-item-label'];

  test('single-line-overflow/441183ee: text cut to one line ends in an ellipsis, does not wrap and stays whole in the page', async ({ page }) => {
    await mount(page, LONG);
    for (const s of CUT) {
      const el = page.locator(s).first();
      const found = await el.evaluate((el) => {
        const cs = getComputedStyle(el);
        return { overflow: cs.overflowX, wrap: /nowrap|pre$/.test(cs.whiteSpace), ellipsis: cs.textOverflow };
      });
      expect(found, s).toEqual({ overflow: 'hidden', wrap: true, ellipsis: 'ellipsis' });
      expect(await el.textContent(), s).toContain(NAME);
      // It really is cut here.
      expect(await el.evaluate((el) => el.scrollWidth > el.clientWidth), s).toBe(true);
    }
  });

  test('single-line-overflow/325423b5: an item with cut text shrinks with its container', async ({ page }) => {
    await mount(page, LONG);
    const outside = await page.evaluate(() => {
      const edge = document.getElementById('narrow')!.getBoundingClientRect().right;
      return [...document.querySelectorAll('#narrow *')].filter((el) => el.checkVisibility() && el.getBoundingClientRect().right > edge + 1).map((el) => `${el.localName}.${el.className}`);
    });
    expect(outside).toEqual([]);
  });

  test('single-line-overflow/37eedde8: the focus ring of a control with cut text is not clipped', async ({ page }) => {
    await mount(page, LONG);
    for (const s of ['.void-file-chip-name', '[role="treeitem"]', 'void-select select']) {
      await page.keyboard.press('Tab');
      await page.locator(s).first().focus();
      // Whatever draws the ring (the control or something around it) must not sit in a box that cuts it off.
      const clipped = await page.locator(s).first().evaluate((el) => {
        const out: string[] = [];
        for (let e: Element | null = el; e && e.id !== 'narrow'; e = e.parentElement) {
          const cs = getComputedStyle(e);
          const reach = parseFloat(cs.outlineWidth) + parseFloat(cs.outlineOffset);
          if (cs.outlineStyle === 'none' || reach <= 0) continue;
          const r = e.getBoundingClientRect();
          for (let up = e.parentElement; up && up.id !== 'narrow'; up = up.parentElement) {
            const b = up.getBoundingClientRect();
            if (getComputedStyle(up).overflowX !== 'visible' && (r.left - reach < b.left || r.right + reach > b.right)) out.push(`${e.localName} by ${up.localName}`);
          }
        }
        return out;
      });
      expect(clipped, s).toEqual([]);
    }
  });

  test('single-line-overflow/c6c1bcca: a cut file name shown on hover is also shown on keyboard focus', async ({ page }) => {
    await mount(page, LONG);
    await page.keyboard.press('Tab');
    await expect(page.locator('.void-file-chip-name')).toBeFocused();
    /** The whole name can be read: in the chip, uncut, or in a tooltip. */
    const readable = () => page.evaluate((name) => {
      const stem = document.querySelector('.void-file-chip-stem')!;
      const tip = [...document.querySelectorAll('[role="tooltip"]')].some((el) => el.checkVisibility() && el.textContent!.includes(name));
      return tip || stem.scrollWidth <= stem.clientWidth;
    }, NAME);
    await expect.poll(readable, { timeout: 1500 }).toBe(true);
  });

  test('single-line-overflow/1910f353: a file name counts as cut when it does not fit, however long it is', async ({ page }) => {
    // The same name in a box it fits and in one it does not.
    await mount(page, `<void-file-chip id="fits" name="a-name-of-some-length.pdf" href="#f" style="--void-file-chip-width: 40rem"></void-file-chip>
      <void-file-chip id="cut" name="a-name-of-some-length.pdf" href="#f" style="--void-file-chip-width: 9rem"></void-file-chip>`);
    await page.keyboard.press('Tab');
    await page.locator('#fits a').focus();
    await settle(page);
    await expect(page.locator('[role="tooltip"]')).toHaveCount(0);
    await page.locator('#cut a').focus();
    await expect(page.locator('#cut [role="tooltip"]')).toBeVisible();
  });
});

test.describe('colour', () => {
  test('color/4cf428c2: the focus indicator of a link, a button and each form field is 3:1, in light and dark', async ({ page }) => {
    for (const theme of ['light', 'dark']) {
      await mount(page, `<a href="#a" id="link">Link</a> <void-button id="button">Save</void-button> <void-button id="filled" variant="filled">Save</void-button>
        <void-input id="input" aria-label="Name"></void-input> <void-checkbox id="checkbox">Yes</void-checkbox> <void-textarea id="textarea" aria-label="Note"></void-textarea>
        <void-select id="select" aria-label="Pick"><select><option>One</option></select></void-select> <void-switch id="switch">On</void-switch>`, `?theme=${theme}`);
      await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important }' });
      for (const id of ['link', 'button', 'filled', 'input', 'checkbox', 'textarea', 'select', 'switch']) {
        // Safari leaves links out of the tab order by default; a key press first makes script focus show the ring.
        await page.keyboard.press('Tab');
        const found = await page.evaluate((id) => {
          const { rgba, over, bgOf, ratio } = (window as any).__color;
          const host = document.getElementById(id)!;
          const control = host.querySelector<HTMLElement>('input:not([tabindex="-1"]):not([type="checkbox"]), textarea, select, button, a') ?? host;
          const drawn = () => [host, ...host.querySelectorAll('*')].map((el) => {
            const cs = getComputedStyle(el);
            return { outline: cs.outlineStyle === 'none' || !parseFloat(cs.outlineWidth) ? '' : cs.outlineColor, border: cs.borderTopStyle === 'none' ? '' : cs.borderTopColor, behind: bgOf(el.parentElement) };
          });
          (document.activeElement as HTMLElement).blur();
          const before = drawn();
          control.focus();
          if (!host.contains(document.activeElement)) return `focus is on ${document.activeElement?.localName}`;
          const after = drawn();
          for (const property of ['outline', 'border'] as const)
            for (const [i, now] of after.entries()) if (now[property] && now[property] !== before[i][property]) return ratio(over(rgba(now[property]), now.behind), now.behind);
          return 'nothing drawn';
        }, id);
        expect(found, `${id}, ${theme}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  test('color/85fb3f7e: the mark or thumb of a checkbox, radio and switch is 3:1, in every colour, in light and dark', async ({ page }) => {
    const COLORS = ['default', 'error', 'warning', 'caution', 'success', 'info', 'notice', 'highlight'];
    for (const theme of ['light', 'dark']) {
      await mount(page, COLORS.map((c) => `<void-checkbox color="${c}" checked>A</void-checkbox><void-checkbox color="${c}" indeterminate>A</void-checkbox>
        <void-switch color="${c}" checked>B</void-switch><void-switch color="${c}">B</void-switch>
        <void-radio-group label="R" value="a"><void-radio color="${c}" value="a">C</void-radio></void-radio-group>`).join(''), `?theme=${theme}`);
      const marks = await page.evaluate(() => {
        const { rgba, over, bgOf, ratio } = (window as any).__color;
        return ['.void-checkbox-box svg', '.void-switch-thumb', '.void-radio-dot'].flatMap((s) =>
          [...document.querySelectorAll(s)].map((el) => {
            const cs = getComputedStyle(el.querySelector('path, line, polyline') ?? el);
            const ink = el.localName === 'svg' ? cs.stroke : cs.backgroundColor;
            const behind = bgOf(el.parentElement);
            return { mark: `${s} ${el.closest('[color]')!.getAttribute('color')}`, ratio: ratio(over(rgba(ink), behind), behind) };
          }),
        );
      });
      expect(marks.length).toBe(COLORS.length * 5);
      expect(marks.filter((m) => m.ratio < 3), theme).toEqual([]);
    }
  });

  test('color/26159ffd: the states of a status dot differ by more than colour', async ({ page }) => {
    expectedFailure('untracked:status-dot-colour-only', 'online, away and offline are the same circle in three colours');
    await mount(page, ['online', 'away', 'offline'].map((s) => `<void-status-dot status="${s}"></void-status-dot>`).join(' '));
    const drawn = await page.locator('void-status-dot').evaluateAll((els) =>
      els.map((el) =>
        [null, '::before', '::after'].map((pseudo) => {
          const cs = getComputedStyle(el, pseudo);
          return [cs.content, cs.width, cs.height, cs.borderRadius, cs.borderStyle, cs.borderWidth, cs.clipPath, cs.maskImage, cs.backgroundImage, el.textContent!.trim()].join('|');
        }).join(),
      ),
    );
    expect(new Set(drawn).size).toBe(3);
  });
});

test.describe('typography', () => {
  /** Every declaration of a font size in the theme, tokens included. */
  const sizes = async (page: Page) => [...(await themeCss(page)).matchAll(/(font-size|--void-(?:type-[\w-]+-size[\w-]*|text-[\w]+))\s*:\s*([^;}]+)/g)].map((m) => `${m[1]}: ${m[2].trim()}`);

  test('typography/9000bc26: no font size uses viewport units outside clamp()', async ({ page }) => {
    await load(page, '/blank');
    const all = await sizes(page);
    expect(all.length).toBeGreaterThan(50);
    expect(all.filter((s) => /\d(?:[sld]?v[wh]|vmin|vmax|cqi)/.test(s) && !/:\s*clamp\(/.test(s))).toEqual([]);
  });

  test('typography/548dc261: the display size grows with the window, between bounds that follow the text size of the page', async ({ page }) => {
    await mount(page, '<h1 data-void-type="display">Title</h1>');
    const at = async (width: number, root = 100) => {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate((root) => (document.documentElement.style.fontSize = `${root}%`), root);
      return page.locator('h1').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    };
    const [min, mid, max] = [await at(320), await at(1000), await at(3000)];
    expect(min).toBeLessThan(mid);
    expect(mid).toBeLessThan(max);
    expect(max / min).toBeLessThanOrEqual(2.5);
    expect((await at(320, 200)) / min).toBeCloseTo(2, 1);
    expect((await at(3000, 200)) / max).toBeCloseTo(2, 1);
  });

  test('typography/ffb564aa: nothing sets text-wrap on every element, justifies text or hyphenates it', async ({ page }) => {
    await load(page, '/kitchen');
    const found = await page.evaluate(() => {
      const all = [...document.querySelectorAll('body, body *')].map((el) => getComputedStyle(el));
      return { elements: all.length > 500, wrap: all.filter((cs) => /balance|pretty/.test(cs.textWrap)).length, justify: all.filter((cs) => cs.textAlign === 'justify').length, hyphens: all.filter((cs) => cs.hyphens === 'auto').length };
    });
    expect(found).toEqual({ elements: true, wrap: 0, justify: 0, hyphens: 0 });
  });

  test('typography/b7d91780: text spaced as in WCAG 1.4.12 is not cut off', async ({ page }) => {
    await load(page, '/kitchen');
    /** Elements with words of their own (a lone × is an icon) whose content is taller than they are. */
    const cut = () =>
      page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('body *')]
          .filter((el) => {
            if (!el.checkVisibility() || el.closest('svg') || el.clientHeight === 0 || el.clientWidth <= 1) return false;
            if (![...el.childNodes].some((n) => n.nodeType === 3 && /[\p{L}\d]/u.test(n.textContent!))) return false;
            const cs = getComputedStyle(el);
            // `text-box` makes a box lower than its line on purpose. That cuts nothing while the line fits in the parent.
            const trimmed = /trim/.test(cs.getPropertyValue('text-box-trim')) && cs.overflowY === 'visible';
            const room = trimmed ? el.parentElement!.clientHeight : el.clientHeight;
            return !/auto|scroll/.test(cs.overflowY) && el.scrollHeight > room + 1;
          })
          .map((el) => `${el.localName}.${el.className} "${el.textContent!.trim().slice(0, 20)}" ${el.scrollHeight}>${el.clientHeight}`),
      );
    // Measured with the spacing only: at rest the tight line of a large number may be a little lower than its glyphs, which cuts nothing off.
    await page.addStyleTag({ content: '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important } p { margin-bottom: 2em !important }' });
    await settle(page);
    expect(await cut()).toEqual([]);
  });

  test('typography/a7d5ba6a: with every component on it, a 320px page does not scroll sideways', async ({ page }) => {
    await load(page, '/kitchen');
    // One section of the page is 420px wide by its own style.
    await page.addStyleTag({ content: '[style*="width: 420px"] { max-width: 100%; grid-template-columns: minmax(0, 1fr) }' });
    await page.setViewportSize({ width: 320, height: 800 });
    await settle(page);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
});
