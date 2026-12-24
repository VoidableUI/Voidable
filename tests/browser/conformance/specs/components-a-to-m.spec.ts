// SPDX-License-Identifier: MIT
//
// Modern Web Guidance on accordions, breadcrumbs, cards, carousels, checkboxes,
// copy buttons, hover cards and menus, on the elements of @voidable/ui. A test is
// named after the id of its recommendation in ../manifest.json, which holds the
// full text; what an existing spec already proves is mapped there and not repeated here.
import { test, expect, load, settle, expectedFailure, expectAnimationsDone, type Locator, type Page } from '../../helpers/test';

/** Replaces the content of /blank with `html` and waits for its components. */
async function mount(page: Page, html: string, query = ''): Promise<void> {
  await load(page, `/blank${query}`);
  await page.evaluate((html) => (document.getElementById('root')!.innerHTML = html), html);
  await settle(page);
}

/** The outline an element draws, with its contrast against what is behind the element. */
const outline = (locator: Locator) =>
  locator.evaluate((el) => {
    const { rgba, over, bgOf, ratio } = (window as any).__color;
    const cs = getComputedStyle(el);
    const bg = bgOf(el.parentElement!);
    return { style: cs.outlineStyle, width: parseFloat(cs.outlineWidth), contrast: ratio(over(rgba(cs.outlineColor), bg), bg) as number };
  });
const expectRing = async (locator: Locator, message: string) => {
  const ring = await outline(locator);
  expect(ring.style, message).not.toBe('none');
  expect(ring.width, message).toBeGreaterThan(0);
  expect(ring.contrast, message).toBeGreaterThanOrEqual(3);
};

test.describe('accordion', () => {
  test('accordion/1fbb223c: the chevron is drawn by the theme, turns when open and is mirrored in right-to-left', async ({ page }) => {
    const item = (id: string, open = '') =>
      `<void-accordion><void-accordion-item id="${id}"${open}><void-accordion-trigger>Shipping</void-accordion-trigger><void-accordion-content>Two days</void-accordion-content></void-accordion-item></void-accordion>`;
    await mount(page, `${item('ltr')}<div dir="rtl">${item('rtl')}</div>${item('open', ' open')}`);
    const chevron = (id: string) =>
      page.locator(`#${id} > void-accordion-trigger`).evaluate((el) => {
        const cs = getComputedStyle(el, '::after');
        return { width: parseFloat(cs.width), masked: (cs.maskImage || cs.webkitMaskImage) !== 'none', turn: `${cs.transform} ${cs.scale}` };
      });
    const [ltr, rtl, open] = [await chevron('ltr'), await chevron('rtl'), await chevron('open')];
    for (const c of [ltr, rtl, open]) expect(c).toMatchObject({ width: 16, masked: true });
    expect(rtl.turn).not.toBe(ltr.turn);
    expect(open.turn).not.toBe(ltr.turn);
    // Only the theme's marker: no list marker beside it.
    expect(await page.locator('#ltr > void-accordion-trigger').evaluate((el) => getComputedStyle(el).display)).not.toBe('list-item');
  });
});

test.describe('breadcrumbs', () => {
  test.beforeEach(({ page }) =>
    mount(page, `<void-breadcrumbs><void-breadcrumbs-list>
      <void-breadcrumbs-item><a href="#home">Home</a></void-breadcrumbs-item>
      <void-breadcrumbs-item><a href="#docs">Docs</a></void-breadcrumbs-item>
      <void-breadcrumbs-item aria-current="page"><a href="#page">Page</a></void-breadcrumbs-item>
    </void-breadcrumbs-list></void-breadcrumbs>`));

  test('breadcrumbs/ac6d50b2: a separator is drawn before every item but the first, and is in no text and no name', async ({ page }) => {
    const items = page.locator('void-breadcrumbs-item');
    const drawn = await items.evaluateAll((els) => els.map((el) => getComputedStyle(el, '::before').content));
    expect(drawn[0]).toBe('none');
    // The empty alternative text after the slash keeps it from assistive technology.
    for (const content of drawn.slice(1)) expect(content).toMatch(/^"\/"\s*\/\s*""$/);
    expect((await page.locator('void-breadcrumbs').textContent())!.replace(/\s+/g, ' ').trim()).toBe('Home Docs Page');
    expect(await page.locator('void-breadcrumbs').ariaSnapshot()).not.toMatch(/listitem.*\/|text: .*\//);
  });

  test('breadcrumbs/d4cdc062: a link focused with the keyboard has a visible ring', async ({ page }) => {
    for (const theme of ['dark', 'light']) {
      await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
      const link = page.getByRole('link', { name: 'Home' });
      await link.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(link).toBeFocused();
      await expectRing(link, theme);
    }
  });

  test('breadcrumbs/3309665c: a link changes colour under the pointer, and the current one has a colour of its own', async ({ page }) => {
    const color = (name: string) => page.getByRole('link', { name }).evaluate((el) => getComputedStyle(el).color);
    const rest = await color('Docs');
    expect(await color('Home')).toBe(rest);
    expect(await color('Page')).not.toBe(rest);
    await page.getByRole('link', { name: 'Docs' }).hover();
    await expect.poll(() => color('Docs')).not.toBe(rest);
  });
});

test.describe('card', () => {
  const CARD = `<button id="before">before</button><div id="box" style="width: 60rem; max-width: 100%"><void-card>
    <void-card-header><void-card-title><a id="link" href="#went">Ground network</a></void-card-title></void-card-header>
    <void-card-body>Downlink at 79.6 TB today.</void-card-body>
    <void-card-footer>Updated a minute ago</void-card-footer></void-card></div>`;

  test('card/3d734071: hovering and focusing a linked card does not change its box', async ({ page }) => {
    await mount(page, CARD);
    const boxes = () =>
      page.locator('void-card, void-card > *').evaluateAll((els) => els.map((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return [r.x, r.y, r.width, r.height, cs.borderWidth, cs.padding, cs.fontWeight].join(' ');
      }));
    const rest = await boxes();
    await page.locator('#link').hover();
    expect(await boxes()).toEqual(rest);
    await page.locator('#before').focus();
    await page.keyboard.press('Tab');
    await expect(page.locator('#link')).toBeFocused();
    expect(await boxes()).toEqual(rest);
  });

  test('card/fba72dda: the parts are drawn in document order at every width', async ({ page }) => {
    await mount(page, CARD);
    for (const width of ['60rem', '12rem']) {
      const tops = await page.locator('#box').evaluate((el, width) => {
        el.style.width = width;
        return [...el.querySelectorAll('void-card > *')].map((part) => part.getBoundingClientRect()).map((r) => [r.top, r.bottom]);
      }, width);
      expect(tops).toHaveLength(3);
      for (let i = 1; i < tops.length; i++) expect(tops[i][0]).toBeGreaterThanOrEqual(tops[i - 1][1] - 0.5);
    }
  });
});

test.describe('carousel', () => {
  const slides = (n: number, content = (i: number) => `Slide text ${i}`) =>
    Array.from({ length: n }, (_, i) => `<void-carousel-item><div style="height: 80px">${content(i + 1)}</div></void-carousel-item>`).join('');
  const carousel = (attrs = '', items = slides(3)) => `<button id="before">before</button>
    <div style="width: 400px"><void-carousel id="car" aria-label="Photos" ${attrs}><void-carousel-content>${items}</void-carousel-content>
      <void-carousel-previous aria-label="Previous slide"></void-carousel-previous><void-carousel-next aria-label="Next slide"></void-carousel-next>
      <void-carousel-indicators></void-carousel-indicators></void-carousel></div><button id="after">after</button>`;
  const next = (page: Page) => page.getByRole('button', { name: 'Next slide' });
  const previous = (page: Page) => page.getByRole('button', { name: 'Previous slide' });
  const dots = (page: Page) => page.locator('void-carousel-indicators > button');
  /** The numbers of the slides that can be seen in the window of the carousel. */
  const inView = (page: Page) =>
    page.locator('void-carousel').first().evaluate((el) => {
      const box = el.querySelector('void-carousel-content')!.getBoundingClientRect();
      return [...el.querySelectorAll('void-carousel-item')].flatMap((slide, i) => {
        const r = slide.getBoundingClientRect();
        return Math.min(r.right, box.right) - Math.max(r.left, box.left) > 1 && Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top) > 1 ? [i + 1] : [];
      });
    });
  /** Presses `selector` and returns where the slides were scrolled to in every frame until they stopped, in slides. */
  const glide = (page: Page, selector: string) =>
    page.evaluate(async (s) => {
      const track = document.querySelector('void-carousel-content')!;
      const at = () => track.scrollLeft / track.clientWidth;
      const positions = [at()];
      document.querySelector<HTMLElement>(s)!.click();
      for (let still = 0; still < 10;) {
        await new Promise((r) => requestAnimationFrame(r));
        still = at() === positions.at(-1) ? still + 1 : 0;
        positions.push(at());
      }
      return positions;
    }, selector);
  const between = (positions: number[]) => positions.filter((p) => Math.abs(p - Math.round(p)) > 0.01);
  const expectSlide = (page: Page, n: number) => expect.poll(() => inView(page)).toEqual([n]);

  test('carousel/f8976968: with loop, Next and Previous go through every slide and wrap, and never turn off', async ({ page }) => {
    await mount(page, carousel('loop'));
    await page.evaluate(() => ((window as any).slides = [...document.querySelectorAll('void-carousel-item')]));
    await expectSlide(page, 1);
    for (const n of [2, 3, 1]) {
      await next(page).click();
      await expectSlide(page, n);
      await expect(next(page)).not.toHaveAttribute('aria-disabled', 'true');
      await expect(previous(page)).not.toHaveAttribute('aria-disabled', 'true');
    }
    for (const n of [3, 2, 1]) {
      await previous(page).click();
      await expectSlide(page, n);
    }
    // The same elements in the same order: nothing cloned, nothing moved.
    expect(await page.evaluate(() => {
      const now = [...document.querySelector('void-carousel-content')!.children];
      return now.length === 3 && now.every((el, i) => el === (window as any).slides[i] && !el.hasAttribute('aria-hidden'));
    })).toBe(true);
  });

  test('carousel/7dcd0f20: quick presses of Next are all counted, past the last slide', async ({ page }) => {
    await mount(page, carousel('loop'));
    await next(page).evaluate((el: HTMLElement) => { for (let i = 0; i < 5; i++) el.click(); });
    await expectSlide(page, 3);
  });

  test('carousel/eda1e1cb: Next while the last slide is still sliding in ends on the first', async ({ page }) => {
    await mount(page, carousel('loop'));
    const moving = await page.evaluate(async () => {
      const track = document.querySelector('void-carousel-content')!;
      document.querySelector<HTMLElement>('void-carousel-indicators > button:last-child')!.click();
      while (track.scrollLeft === 0) await new Promise((r) => requestAnimationFrame(r));
      const at = track.scrollLeft / track.clientWidth;
      document.querySelector<HTMLElement>('void-carousel-next')!.click();
      return at;
    });
    expect(moving).toBeLessThan(2);
    await expectSlide(page, 1);
  });

  test('carousel/7c51891e: slides run sideways unless asked otherwise', async ({ page }) => {
    await mount(page, carousel());
    await expect(page.locator('#car')).toHaveAttribute('orientation', 'horizontal');
    const boxes = await page.locator('void-carousel-item').evaluateAll((els) => els.map((el) => el.getBoundingClientRect()).map((r) => [r.x, r.y]));
    expect(boxes[1][0]).toBeGreaterThan(boxes[0][0]);
    expect(boxes[1][1]).toBe(boxes[0][1]);
    // Previous, Next and one dot per slide: no control for the direction.
    await expect(page.locator('#car').locator('button, [role=button]')).toHaveCount(5);
  });

  test('carousel/b21d0204: one named button per slide goes to it, and is marked as soon as it is pressed', async ({ page }) => {
    await mount(page, carousel());
    await expect(dots(page)).toHaveCount(3);
    for (const [i, name] of [/1/, /2/, /3/].entries()) await expect(dots(page).nth(i)).toHaveAccessibleName(name);
    const marked = await page.evaluate(() => {
      const dots = [...document.querySelectorAll<HTMLElement>('void-carousel-indicators > button')];
      dots[2].click();
      return { at: document.querySelector('void-carousel-content')!.scrollLeft, marked: dots.map((d) => d.getAttribute('aria-selected')) };
    });
    expect(marked).toEqual({ at: 0, marked: ['false', 'false', 'true'] });
    await expectSlide(page, 3);
  });

  test('carousel/89093150: going from the first slide to the last passes the one in between', async ({ page }) => {
    await mount(page, carousel());
    const positions = await glide(page, 'void-carousel-indicators > button:last-child');
    // Always onwards, with slide 2 in the window on the way.
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(positions.filter((p) => p > 0.5 && p < 1.5), JSON.stringify(positions)).not.toEqual([]);
    expect(positions.at(-1)).toBeCloseTo(2, 1);
  });

  test('carousel/8c5f063e: slides glide, and with reduced motion they change at once', async ({ page }) => {
    await mount(page, carousel());
    const gliding = await glide(page, 'void-carousel-next');
    expect(between(gliding)).not.toEqual([]);
    expect(gliding.at(-1)).toBeCloseTo(1, 1);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const jumping = await glide(page, 'void-carousel-previous');
    expect(between(jumping)).toEqual([]);
    expect(jumping.at(-1)).toBe(0);
  });

  test('carousel/0c220346: slides do not advance by themselves and nothing runs on every frame', async ({ page }) => {
    await page.clock.install();
    await mount(page, carousel('loop'));
    await page.clock.runFor(60_000);
    await expect(page.locator('#car')).toHaveJSProperty('index', 0);
    const frames = await page.evaluate(async () => {
      const raf = window.requestAnimationFrame;
      let calls = 0;
      window.requestAnimationFrame = (cb) => (calls++, raf(cb));
      for (let i = 0; i < 5; i++) await new Promise((r) => raf(r));
      window.requestAnimationFrame = raf;
      return calls;
    });
    expect(frames).toBe(0);
  });

  test('carousel/baea2755: without JavaScript the first slide is the one in view', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
    const page = await context.newPage();
    await page.goto('/kitchen');
    const box = (await page.locator('void-carousel-content').boundingBox())!;
    const [first, second] = [(await page.locator('void-carousel-item').first().boundingBox())!, (await page.locator('void-carousel-item').nth(1).boundingBox())!];
    expect(first.x).toBeCloseTo(box.x, 0);
    expect(first.y).toBeCloseTo(box.y, 0);
    expect(first.width).toBeCloseTo(box.width, 0);
    expect(second.x).toBeGreaterThanOrEqual(box.x + box.width - 1);
    await context.close();
  });

  test('carousel/d92ddf25: slides, arrows and dots show a ring when focused with the keyboard, and Tab goes through and out', async ({ page }) => {
    await mount(page, carousel('loop'));
    await page.locator('#before').focus();
    for (const control of [page.locator('void-carousel-content'), previous(page), next(page), dots(page).nth(0), dots(page).nth(1), dots(page).nth(2)]) {
      await page.keyboard.press('Tab');
      await expect(control).toBeFocused();
      await expectRing(control, (await control.getAttribute('aria-label'))!);
    }
    await page.keyboard.press('Tab');
    await expect(page.locator('#after')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(dots(page).nth(2)).toBeFocused();
  });

  test('carousel/2f8f35f1: Next keeps the focus when it reaches the last slide and turns off', async ({ page }) => {
    await mount(page, carousel('', slides(2)));
    await next(page).focus();
    await page.keyboard.press('Enter');
    await expect(next(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(next(page)).toBeFocused();
  });

  test('carousel/cd660048: the arrows are at least 24 by 24 pixels in every size', async ({ page }) => {
    for (const size of ['sm', 'md', 'lg']) {
      await mount(page, carousel(`size="${size}"`));
      for (const control of [previous(page), next(page)]) {
        const box = (await control.boundingBox())!;
        expect(Math.min(box.width, box.height), size).toBeGreaterThanOrEqual(24);
      }
    }
  });

  test('carousel/4b0e8b17: the dot of the current slide differs by more than colour', async ({ page }) => {
    await mount(page, carousel());
    await expect.poll(async () => {
      const [current, other] = [(await dots(page).nth(0).boundingBox())!, (await dots(page).nth(1).boundingBox())!];
      return current.width / other.width;
    }).toBeGreaterThan(1.2);
  });

  test('carousel/c41f78cb: a 24 pixel circle on a dot does not touch its neighbour', async ({ page }) => {
    expectedFailure('untracked:carousel-dots', 'the dots are 8px wide with 8px between them, so their centres are 16px apart');
    await mount(page, carousel());
    const centres = await dots(page).evaluateAll((els) => els.map((el) => el.getBoundingClientRect()).map((r) => ({ x: r.x + r.width / 2, size: Math.min(r.width, r.height) })));
    expect(Math.min(...centres.map((c) => c.size)) >= 24 || centres[1].x - centres[0].x >= 24, JSON.stringify(centres)).toBe(true);
  });

  test('carousel/ef94eb91: every dot has 3:1 against the page', async ({ page }) => {
    expectedFailure('untracked:carousel-dots', 'a dot that is not current is drawn in the faint divider colour');
    for (const theme of ['dark', 'light']) {
      await mount(page, carousel(), `?theme=${theme}`);
      const contrast = await dots(page).evaluateAll((els) => els.map((el) => {
        const { rgba, over, bgOf, ratio } = (window as any).__color;
        const bg = bgOf(el.parentElement!);
        return ratio(over(rgba(getComputedStyle(el).backgroundColor), bg), bg) as number;
      }));
      for (const c of contrast) expect(c, JSON.stringify(contrast)).toBeGreaterThanOrEqual(3);
    }
  });

  test('carousel/373bebf7: a live region says which slide is shown after a press of Next, also when it wraps', async ({ page }) => {
    expectedFailure('untracked:carousel-change-not-announced', 'the live region holds every slide all the time, so nothing in it changes');
    await mount(page, carousel('loop', slides(2)));
    // What a screen reader finds in the live regions: it announces what is added to them or changes in them.
    const live = async () => (await Promise.all((await page.locator('#car').locator('[aria-live="polite"], [role="status"]').all()).map((l) => l.ariaSnapshot()))).join('\n');
    const first = await live();
    await next(page).click();
    await expect.poll(live, { timeout: 1000 }).not.toBe(first);
    const second = await live();
    await next(page).click();
    await expect.poll(live, { timeout: 1000 }).not.toBe(second);
  });

  test('carousel/058a5702: the slides are in a scroller that snaps, along the direction of the carousel', async ({ page }) => {
    for (const [attrs, axis] of [['', 'x'], ['orientation="vertical" style="height: 200px"', 'y']]) {
      await mount(page, carousel(attrs));
      const track = await page.locator('void-carousel-content').evaluate((el) => {
        const cs = getComputedStyle(el);
        return { x: cs.overflowX, y: cs.overflowY, snap: cs.scrollSnapType, chainX: cs.overscrollBehaviorX, chainY: cs.overscrollBehaviorY, bar: cs.scrollbarWidth, touch: cs.touchAction };
      });
      expect(track).toEqual({
        x: axis === 'x' ? 'auto' : 'hidden', y: axis === 'y' ? 'auto' : 'hidden', snap: `${axis} mandatory`,
        chainX: axis === 'x' ? 'contain' : 'auto', chainY: axis === 'y' ? 'contain' : 'auto', bar: 'none', touch: 'manipulation',
      });
      for (const slide of await page.locator('void-carousel-item').all()) expect(await slide.evaluate((el) => getComputedStyle(el).scrollSnapAlign)).toBe('start');
    }
  });

  test('carousel/77f517de: the slides can be scrolled, also without a script', async ({ page, browser, baseURL }) => {
    const scroll = async (page: Page) => {
      const track = page.locator('void-carousel-content').first();
      await track.scrollIntoViewIfNeeded();
      const box = (await track.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(box.width * 0.75, 0);
      await expectSlide(page, 2);
    };
    await mount(page, carousel());
    await scroll(page);
    await expect(page.locator('#car')).toHaveJSProperty('index', 1);
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
    const plain = await context.newPage();
    await plain.goto('/kitchen');
    await scroll(plain);
    await context.close();
  });

  test('carousel/9e980e83: tapping an arrow or a dot quickly does not zoom the page', async ({ page }) => {
    expectedFailure('untracked:carousel-double-tap-zoom', 'the controls have touch-action: auto');
    await mount(page, carousel());
    for (const control of [previous(page), next(page), dots(page).first()]) expect(await control.evaluate((el) => getComputedStyle(el).touchAction)).toBe('manipulation');
  });

  test('carousel/5b2de7ff: arrow keys in a text field on a slide move its caret, not the slides', async ({ page }) => {
    expectedFailure('untracked:carousel-takes-field-keys', 'the carousel handles the arrow keys of every element in it');
    await mount(page, carousel('loop', slides(3, (i) => `<input aria-label="Note ${i}" value="abc">`)));
    const field = page.getByRole('textbox', { name: 'Note 1' });
    await field.focus();
    await field.evaluate((el: HTMLInputElement) => el.setSelectionRange(0, 0));
    await page.keyboard.press('ArrowRight');
    await settle(page);
    await expect(page.locator('#car')).toHaveJSProperty('index', 0);
    expect(await field.evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(1);
  });
});

test.describe('checkbox', () => {
  const COLORS = ['default', 'error', 'warning', 'caution', 'success', 'info', 'notice', 'highlight'];
  const box = (id: string) => `#${id} .void-checkbox-box`;

  test('checkbox/a9efe763: a native checkbox submits it, and the element has the role, the state and the focus', async ({ page }) => {
    await mount(page, `<form><button type="button" id="before">before</button><void-checkbox name="news" value="yes">Send me news</void-checkbox></form>`);
    const data = () => page.evaluate(() => [...new FormData(document.querySelector('form')!)]);
    const checkbox = page.getByRole('checkbox', { name: 'Send me news' });
    await expect(checkbox).toHaveCount(1);
    await expect(page.locator('void-checkbox input[type=checkbox]')).toHaveCount(1);
    expect(await data()).toEqual([]);
    await page.locator('#before').focus();
    await page.keyboard.press('Tab');
    await expect(checkbox).toBeFocused();
    await page.keyboard.press('Space');
    await expect(checkbox).toBeChecked();
    expect(await data()).toEqual([['news', 'yes']]);
    // Its text is its label: a press on it toggles the box.
    await page.getByText('Send me news').click();
    await expect(checkbox).not.toBeChecked();
  });

  test('checkbox/3ca01783: a checked and a mixed box have 3:1 against the page in every colour', async ({ page }) => {
    for (const theme of ['dark', 'light']) {
      await mount(page, COLORS.flatMap((c) => ['checked', 'indeterminate'].map((s) => `<void-checkbox color="${c}" ${s}>${c} ${s}</void-checkbox>`)).join(''), `?theme=${theme}`);
      await expectAnimationsDone(page.locator('#root'));
      const low = await page.locator('.void-checkbox-box').evaluateAll((els) => els.flatMap((el) => {
        const { rgba, over, bgOf, ratio } = (window as any).__color;
        const bg = bgOf(el.parentElement!);
        const contrast = ratio(over(rgba(getComputedStyle(el).backgroundColor), bg), bg);
        return contrast >= 3 ? [] : [`${el.parentElement!.textContent!.trim()}: ${contrast}`];
      }));
      expect(low, theme).toEqual([]);
    }
  });

  test('checkbox/6521deac: a focused checkbox has a ring of 3:1 on its box', async ({ page }) => {
    for (const theme of ['dark', 'light']) {
      await mount(page, `<button id="before">before</button><void-checkbox id="c">News</void-checkbox>`, `?theme=${theme}`);
      expect((await outline(page.locator(box('c')))).style).toBe('none');
      await page.locator('#before').focus();
      await page.keyboard.press('Tab');
      await expect(page.locator('#c')).toBeFocused();
      await expectRing(page.locator(box('c')), theme);
    }
  });

  test('checkbox/ccd33b7e: a mixed box has a dash, whether or not it is also checked', async ({ page }) => {
    expectedFailure('untracked:checkbox-mixed-and-checked', 'a box that is both checked and indeterminate shows the tick, while aria-checked says mixed');
    await mount(page, `<void-checkbox id="off">a</void-checkbox><void-checkbox id="on" checked>b</void-checkbox>
      <void-checkbox id="mixed" indeterminate>c</void-checkbox><void-checkbox id="both" checked indeterminate>d</void-checkbox>`);
    const mark = (id: string) => page.locator(box(id)).evaluate((el) => el.querySelector('path')?.getAttribute('d') ?? null);
    const [on, mixed] = [await mark('on'), await mark('mixed')];
    expect(await mark('off')).toBeNull();
    expect(on).not.toBeNull();
    expect(mixed).not.toBeNull();
    expect(mixed).not.toBe(on);
    await expect(page.locator('#both')).toHaveAttribute('aria-checked', 'mixed');
    expect(await mark('both')).toBe(mixed);
  });
});

test.describe('copy button', () => {
  test.beforeEach(({ page }) =>
    mount(page, `<void-code id="code"><void-code-copy><button type="button"></button></void-code-copy><pre><code>npm create</code></pre></void-code>`));
  const button = (page: Page) => page.locator('#code button');
  const status = (page: Page) => page.locator('#code').getByRole('status');
  /** A browser that refuses every way to write to the clipboard. */
  const refuse = (page: Page) =>
    page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new DOMException('no', 'NotAllowedError')) } });
      document.execCommand = () => ((window as any).refused = true, false);
    });

  test('copy-button/f738936f: an empty status beside the button says so after a copy, and the button stays usable', async ({ page, browserName, context }) => {
    if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await expect(status(page)).toHaveCount(1);
    await expect(status(page)).toHaveText('');
    await expect(button(page).getByRole('status')).toHaveCount(0);
    await button(page).click();
    await expect(status(page)).not.toHaveText('');
    await expect(page.locator('#code void-code-copy')).toHaveAttribute('copied', '');
    await expect(button(page)).toBeEnabled();
    await expect(button(page)).not.toHaveAttribute('aria-disabled', 'true');
  });

  test('copy-button/9f9e2075: the copy button is at least 24 by 24 pixels', async ({ page }) => {
    const size = (await button(page).boundingBox())!;
    expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(24);
  });

  test('copy-button/f4d0fa40: a copy the browser refused is not shown as copied', async ({ page }) => {
    await refuse(page);
    await button(page).click();
    await expect.poll(() => page.evaluate(() => (window as any).refused)).toBe(true);
    await settle(page);
    await expect(page.locator('#code void-code-copy')).not.toHaveAttribute('copied');
  });

  test('copy-button/ce821801: a copy the browser refused is announced', async ({ page }) => {
    expectedFailure('untracked:copy-failure-silent', 'nothing is said or shown when the clipboard refuses');
    await refuse(page);
    await button(page).click();
    await expect.poll(() => page.evaluate(() => (window as any).refused)).toBe(true);
    await expect(status(page)).not.toHaveText('', { timeout: 1000 });
  });
});

test.describe('hover card', () => {
  const HOVER = `<div style="padding: 8rem"><void-hover-card id="hc" open-delay="0"><void-hover-card-trigger><a id="t" href="#ada">Ada</a></void-hover-card-trigger><void-hover-card-content>Engineer</void-hover-card-content></void-hover-card></div>`;
  /** Opens the card by focus and reads, in the same task as the change, what is animated on it. */
  const open = async (page: Page) => {
    await page.locator('#t').focus();
    await expect(page.locator('#hc')).toHaveAttribute('open', '');
    await expect(page.locator('void-hover-card-content')).toBeVisible();
  };

  test('hovercard/5440dde6: the card is placed against its trigger, by CSS where the browser can', async ({ page }) => {
    await mount(page, HOVER);
    await open(page);
    const card = page.locator('void-hover-card-content');
    await expectAnimationsDone(card);
    const css = await card.evaluate((el) => ({ can: CSS.supports('position-area', 'block-end'), area: getComputedStyle(el).getPropertyValue('position-area') }));
    if (css.can) expect(css.area).not.toBe('none');
    const [t, c] = [(await page.locator('#t').boundingBox())!, (await card.boundingBox())!];
    expect(c.y).toBeGreaterThanOrEqual(t.y + t.height);
    expect(c.y - (t.y + t.height)).toBeLessThan(20);
    expect(c.x + c.width / 2).toBeCloseTo(t.x + t.width / 2, 0);
  });

  test('hovercard/b63103ed: the card fades in from nothing and stays rendered while it fades out', async ({ page }) => {
    await mount(page, HOVER);
    // Every transition the card runs, with the opacity it starts from.
    await page.evaluate(() => {
      (window as any).ran = [];
      document.querySelector('void-hover-card-content')!.addEventListener('transitionrun', (e) => {
        const name = (e as TransitionEvent).propertyName;
        const a = document.querySelector('void-hover-card-content')!.getAnimations().find((a) => (a as CSSTransition).transitionProperty === name);
        (window as any).ran.push([name, name === 'opacity' ? Number((a?.effect as KeyframeEffect | undefined)?.getKeyframes()[0].opacity) : null]);
      });
    });
    await open(page);
    await expect.poll(() => page.evaluate(() => (window as any).ran)).toContainEqual(['opacity', 0]);
    const transition = await page.locator('void-hover-card-content').evaluate((el) => {
      const cs = getComputedStyle(el);
      return { property: cs.transitionProperty.split(', '), behavior: cs.getPropertyValue('transition-behavior') };
    });
    expect(transition.property).toEqual(expect.arrayContaining(['display', 'overlay']));
    expect(transition.behavior).toContain('allow-discrete');
  });

  test('hovercard/47f3efe0: with reduced motion the card is there at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mount(page, HOVER);
    await open(page);
    expect(await page.locator('void-hover-card-content').evaluate((el) => ({
      opacity: getComputedStyle(el).opacity,
      moving: el.getAnimations().filter((a) => Number(a.effect!.getComputedTiming().duration) > 1).length,
    }))).toEqual({ opacity: '1', moving: 0 });
  });
});

test.describe('menu', () => {
  test.beforeEach(({ page }) =>
    mount(page, `<button id="before">before</button><void-dropdown-menu id="m"><void-dropdown-menu-trigger><button id="t" type="button">Actions</button></void-dropdown-menu-trigger>
      <void-dropdown-menu-content><void-dropdown-menu-item id="off" disabled>Undo</void-dropdown-menu-item><void-dropdown-menu-item id="cut">Cut</void-dropdown-menu-item>
        <void-dropdown-menu-separator></void-dropdown-menu-separator>
        <void-dropdown-menu-item id="copy">Copy</void-dropdown-menu-item><void-dropdown-menu-item id="paste">Paste</void-dropdown-menu-item><void-dropdown-menu-item disabled>Delete</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>
      <button id="after">after</button>`));
  const trigger = (page: Page) => page.locator('#t');
  const menu = (page: Page) => page.getByRole('menu', { name: 'Actions' });
  const expectOpen = async (page: Page, open: boolean) => {
    await expect(trigger(page)).toHaveAttribute('aria-expanded', String(open));
    await expect(menu(page)).toHaveCount(open ? 1 : 0);
  };

  test('menu/9eb5ed95: the panel is a menu named by its button and holds menu items', async ({ page }) => {
    await trigger(page).click();
    await expectOpen(page, true);
    await expect(page.locator('void-dropdown-menu-content')).toHaveAttribute('aria-labelledby', 't');
    await expect(menu(page).getByRole('menuitem')).toHaveCount(5);
    await expect(menu(page).getByRole('separator')).toHaveCount(1);
  });

  test('menu/39d3bce9: Enter and Space open the menu on its first enabled item, and Escape returns to the button', async ({ page }) => {
    for (const key of ['Enter', 'Space']) {
      await trigger(page).focus();
      await page.keyboard.press(key);
      await expectOpen(page, true);
      await expect(page.locator('#cut')).toBeFocused();
      await page.keyboard.press('Escape');
      await expectOpen(page, false);
      await expect(trigger(page)).toBeFocused();
    }
  });

  test('menu/c416a311: ArrowDown on the button opens the menu, or enters one that is open', async ({ page }) => {
    await trigger(page).focus();
    await page.keyboard.press('ArrowDown');
    await expectOpen(page, true);
    await expect(page.locator('#cut')).toBeFocused();
    await page.keyboard.press('Escape');
    await expectOpen(page, false);
    // Opened by a script, which leaves the focus on the button.
    await page.locator('#m').evaluate((el: any) => (el.open = true));
    await expectOpen(page, true);
    await expect(trigger(page)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#cut')).toBeFocused();
  });

  test('menu/81470db1: arrows, Home and End move between the enabled items', async ({ page }) => {
    await trigger(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#cut')).toBeFocused();
    for (const [key, id] of [['ArrowDown', 'copy'], ['End', 'paste'], ['ArrowUp', 'copy'], ['Home', 'cut']]) {
      await page.keyboard.press(key);
      await expect(page.locator(`#${id}`), key).toBeFocused();
    }
  });

  test('menu/04fe2da8: Tab closes the menu and leaves it in one step', async ({ page }) => {
    await trigger(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#cut')).toBeFocused();
    await page.keyboard.press('Tab');
    await expectOpen(page, false);
    await expect(page.locator('#after')).toBeFocused();
  });

  test('menu/65cc4cbb: the menu fades in under 150 ms, not at all with reduced motion, and does not hold up the focus', async ({ page }) => {
    const read = () =>
      page.evaluate(() => {
        const content = document.querySelector('void-dropdown-menu-content')!;
        const cs = getComputedStyle(content);
        return { property: cs.transitionProperty.split(', '), longest: Math.max(...cs.transitionDuration.split(', ').map(parseFloat)) };
      });
    const { property, longest } = await read();
    expect(property.sort()).toEqual(['display', 'opacity', 'overlay']);
    expect(longest).toBeLessThan(0.15);
    // Slowed down a hundred times, the first item has the focus while the menu is still fading in.
    await page.evaluate(() => document.documentElement.style.setProperty('--void-anim-scale', '100'));
    await trigger(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#cut')).toBeFocused();
    expect(await page.locator('void-dropdown-menu-content').evaluate((el) => Number(getComputedStyle(el).opacity))).toBeLessThan(1);
    await page.evaluate(() => document.documentElement.style.removeProperty('--void-anim-scale'));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect((await read()).longest).toBe(0);
  });

  test('menu/73ceeaec: choosing an item with the mouse closes the menu and returns to the button without a ring', async ({ page }) => {
    await trigger(page).click();
    await page.locator('#copy').click();
    await expectOpen(page, false);
    await expect(trigger(page)).toBeFocused();
    expect(await trigger(page).evaluate((el) => el.matches(':focus-visible'))).toBe(false);
  });

  test('menu/880ed403: the menu is placed below its button, by CSS where the browser can', async ({ page }) => {
    await trigger(page).click();
    const content = page.locator('void-dropdown-menu-content');
    await expectAnimationsDone(content);
    const css = await content.evaluate((el) => ({ can: CSS.supports('position-area', 'block-end'), area: getComputedStyle(el).getPropertyValue('position-area') }));
    if (css.can) expect(css.area).not.toBe('none');
    const [t, c] = [(await trigger(page).boundingBox())!, (await content.boundingBox())!];
    expect(c.y).toBeGreaterThanOrEqual(t.y + t.height);
    expect(c.y - (t.y + t.height)).toBeLessThan(12);
    expect(c.x).toBeCloseTo(t.x, 0);
  });
});
