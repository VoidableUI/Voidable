// SPDX-License-Identifier: MIT
//
// The slides of <void-carousel> are a scroller that snaps: `index` follows what the
// user scrolls to, and the slides follow `index`.
import { test, expect, load, settle, type Page } from '../helpers/test';

const slides = (n: number, content = (i: number) => `Slide ${i}`) =>
  Array.from({ length: n }, (_, i) => `<void-carousel-item><div style="height: 80px">${content(i + 1)}</div></void-carousel-item>`).join('');
const carousel = (attrs = '', items = slides(4)) => `<div id="box" style="width: 400px"><void-carousel id="car" aria-label="Photos" ${attrs}>
  <void-carousel-content>${items}</void-carousel-content>
  <void-carousel-previous aria-label="Previous slide"></void-carousel-previous><void-carousel-next aria-label="Next slide"></void-carousel-next>
  <void-carousel-indicators></void-carousel-indicators></void-carousel></div>`;
const VERTICAL = 'orientation="vertical" style="height: 200px"';

/** Mounts `html` and records every void-change in `window.changes`. */
async function mount(page: Page, html: string, query = ''): Promise<void> {
  await load(page, `/blank${query}`);
  await page.evaluate((html) => {
    (window as any).changes = [];
    document.addEventListener('void-change', (e) => (window as any).changes.push((e as CustomEvent).detail));
    document.getElementById('root')!.innerHTML = html;
  }, html);
  await settle(page);
}

const changes = (page: Page) => page.evaluate(() => (window as any).changes as Array<{ value: number; index: number; previous: number }>);
/** The slide that fills the window exactly (0-based), or null between two slides. */
const shown = (page: Page) =>
  page.locator('#car').evaluate((el) => {
    const box = el.querySelector('void-carousel-content')!.getBoundingClientRect();
    const i = [...el.querySelectorAll('void-carousel-item')].findIndex((s) => {
      const r = s.getBoundingClientRect();
      return Math.abs(r.left - box.left) <= 1 && Math.abs(r.top - box.top) <= 1;
    });
    return i < 0 ? null : i;
  });
/** The slide in the window, `index`, the marked slide and the marked dot all say `n`. */
async function expectAt(page: Page, n: number): Promise<void> {
  await expect.poll(() => shown(page)).toBe(n);
  await expect(page.locator('#car')).toHaveJSProperty('index', n);
  await expect(page.locator('void-carousel-item').nth(n)).toHaveAttribute('active', '');
  await expect(page.locator('void-carousel-item[active]')).toHaveCount(1);
  await expect(page.locator('void-carousel-indicators > button').nth(n)).toHaveAttribute('aria-selected', 'true');
}
async function overSlides(page: Page): Promise<void> {
  const box = (await page.locator('void-carousel-content').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
}
const setIndex = (page: Page, n: number) => page.locator('#car').evaluate((el, n) => ((el as any).index = n), n);

test('a wheel or trackpad scrolls to the next slide, and index and void-change follow', async ({ page }) => {
  await mount(page, carousel());
  await overSlides(page);
  await page.mouse.wheel(300, 0);
  await expectAt(page, 1);
  expect(await changes(page)).toEqual([{ value: 1, index: 1, previous: 0 }]);
  await page.mouse.wheel(-300, 0);
  await expectAt(page, 0);
  expect(await changes(page)).toHaveLength(2);
});

test('a vertical carousel scrolls down', async ({ page }) => {
  await mount(page, carousel(VERTICAL));
  await overSlides(page);
  const height = (await page.locator('void-carousel-content').boundingBox())!.height;
  await page.mouse.wheel(0, height * 0.75);
  await expectAt(page, 1);
  await page.getByRole('button', { name: 'Next slide' }).click();
  await expectAt(page, 2);
});

test('right to left, the next slide is to the left', async ({ page }) => {
  await mount(page, `<div dir="rtl">${carousel()}</div>`);
  await overSlides(page);
  await page.mouse.wheel(-300, 0);
  await expectAt(page, 1);
  await page.getByRole('button', { name: 'Next slide' }).click();
  await expectAt(page, 2);
  await setIndex(page, 0);
  await expectAt(page, 0);
});

test('Tab to a link on a slide out of view goes to that slide', async ({ page, browserName }) => {
  await mount(page, carousel('', slides(3, (i) => `<button>Buy ${i}</button>`)));
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  await page.getByRole('button', { name: 'Buy 1' }).focus();
  for (const n of [1, 2]) {
    await page.keyboard.press(tab);
    await expect(page.getByRole('button', { name: `Buy ${n + 1}` })).toBeFocused();
    await expectAt(page, n);
  }
  expect((await changes(page)).map((c) => c.value)).toEqual([1, 2]);
});

test('the slides are a tab stop with a name, and its arrow keys go through them', async ({ page }) => {
  await mount(page, `<void-carousel id="car" aria-label="Photos"><void-carousel-content>${slides(3)}</void-carousel-content><void-carousel-indicators></void-carousel-indicators></void-carousel>`);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('group', { name: 'Slides', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expectAt(page, 1);
  await page.keyboard.press('ArrowLeft');
  await expectAt(page, 0);
});

test('a jump over several slides fires one void-change, and none when the application sets index', async ({ page }) => {
  await mount(page, carousel());
  await page.locator('void-carousel-indicators > button').nth(3).click();
  await expectAt(page, 3);
  expect(await changes(page)).toEqual([{ value: 3, index: 3, previous: 0 }]);
  await setIndex(page, 1);
  await expectAt(page, 1);
  expect(await changes(page)).toHaveLength(1);
});

test('a carousel starts at its index, also when it is shown later', async ({ page }) => {
  await mount(page, carousel('index="2"'));
  expect(await shown(page)).toBe(2);
  await mount(page, `<div id="wrap" style="display: none">${carousel('index="2"')}</div>`);
  await page.evaluate(() => (document.getElementById('wrap')!.style.display = ''));
  await expectAt(page, 2);
  await page.evaluate(() => (document.getElementById('wrap')!.style.display = 'none'));
  await settle(page);
  await setIndex(page, 1);
  await page.evaluate(() => (document.getElementById('wrap')!.style.display = ''));
  await expectAt(page, 1);
  expect(await changes(page)).toEqual([]);
});

test('a resize, a change of direction and a move in the document keep the slide', async ({ page }) => {
  await mount(page, carousel('index="2"'));
  for (const width of ['250px', '610px', '333.3px']) {
    await page.evaluate((w) => (document.getElementById('box')!.style.width = w), width);
    await settle(page);
    await expectAt(page, 2);
  }
  await page.evaluate(() => document.getElementById('root')!.prepend(document.getElementById('box')!));
  await settle(page);
  await expectAt(page, 2);
  await page.locator('#car').evaluate((el: any) => { el.style.height = '200px'; el.orientation = 'vertical'; });
  await settle(page);
  await expectAt(page, 2);
  expect(await changes(page)).toEqual([]);
});

test('a window that shrinks and grows back within a frame keeps the slide', async ({ page }) => {
  await mount(page, carousel('index="2"'));
  const at = await page.evaluate(async () => {
    const box = document.getElementById('box')!;
    const content = box.querySelector('void-carousel-content')!;
    // Between two frames, as the browser does it: nothing but the scroll position tells of the small size.
    await (window as any).__frame();
    box.style.width = '0';
    const lost = content.scrollLeft;
    box.style.width = '400px';
    window.dispatchEvent(new Event('resize'));
    return lost;
  });
  expect(at, 'the small size takes the content to the first slide').toBe(0);
  await settle(page);
  await expectAt(page, 2);
  expect(await changes(page)).toEqual([]);
});

test('a window that shrinks and grows back keeps a slide that was reached in one step', async ({ page }) => {
  await mount(page, carousel());
  await page.locator('void-carousel-content').evaluate((content) => {
    (window as any).scrolls = 0;
    content.addEventListener('scroll', () => (window as any).scrolls++);
    content.scrollTo({ left: 800, behavior: 'instant' });
  });
  await expectAt(page, 2);
  await settle(page);
  expect(await page.evaluate(() => (window as any).scrolls), 'one step is one scroll event').toBe(1);
  await page.evaluate(async () => {
    const box = document.getElementById('box')!;
    await (window as any).__frame();
    box.style.width = '0';
    void box.querySelector('void-carousel-content')!.scrollLeft;
    box.style.width = '400px';
    window.dispatchEvent(new Event('resize'));
  });
  await settle(page);
  await expectAt(page, 2);
  expect(await changes(page)).toEqual([{ value: 2, index: 2, previous: 0 }]);
});

test('a resize of the window during a scroll leaves the scroll alone', async ({ page }) => {
  await mount(page, carousel());
  const at = await page.locator('void-carousel-content').evaluate(async (content: HTMLElement) => {
    // Free to stop between two slides, where a finger would hold it.
    content.style.scrollSnapType = 'none';
    content.scrollLeft = 120;
    await (window as any).__frame();
    window.dispatchEvent(new Event('resize'));
    return content.scrollLeft;
  });
  expect(at).toBe(120);
});

test('slides that come and go leave index as it is, within the slides there are', async ({ page }) => {
  await mount(page, carousel('index="2"'));
  await page.locator('void-carousel-content').evaluate((el) => {
    const slide = document.createElement('void-carousel-item');
    slide.textContent = 'New';
    el.prepend(slide);
  });
  await settle(page);
  await expectAt(page, 2);
  await setIndex(page, 4);
  await expectAt(page, 4);
  await page.locator('void-carousel-item').last().evaluate((el) => el.remove());
  await settle(page);
  await expectAt(page, 3);
  expect(await changes(page)).toEqual([]);
});

test('with loop, Next after a scroll to the last slide goes to the first', async ({ page }) => {
  await mount(page, carousel('loop', slides(2)));
  await overSlides(page);
  await page.mouse.wheel(300, 0);
  await expectAt(page, 1);
  await page.getByRole('button', { name: 'Next slide' }).click();
  await expectAt(page, 0);
});

test('narrower slides: the last one can be current though it cannot reach the start', async ({ page }) => {
  await mount(page, carousel());
  await page.addStyleTag({ content: 'void-carousel-item { flex-basis: 50% }' });
  await settle(page);
  await setIndex(page, 3);
  await expect.poll(() => page.locator('void-carousel-content').evaluate((el) => el.scrollLeft)).toBe(400);
  await settle(page);
  await expect(page.locator('#car')).toHaveJSProperty('index', 3);
  await page.getByRole('button', { name: 'Previous slide' }).click();
  await page.getByRole('button', { name: 'Previous slide' }).click();
  await expect(page.locator('#car')).toHaveJSProperty('index', 1);
  await expect.poll(() => page.locator('void-carousel-content').evaluate((el) => el.scrollLeft)).toBe(200);
  await overSlides(page);
  await page.mouse.wheel(250, 0);
  await expect(page.locator('#car')).toHaveJSProperty('index', 3);
});

/** Records everything the hidden status says in `window.said`. */
const listen = (page: Page) =>
  page.locator('#car > [role="status"]').evaluate((status) => {
    const said: string[] = ((window as any).said = []);
    new MutationObserver(() => status.textContent && said.push(status.textContent)).observe(status, { childList: true, characterData: true, subtree: true });
  });
const said = (page: Page) => page.evaluate(() => (window as any).said as string[]);
/** Nothing says that no more will come: waits until the slides have stood still for a while. */
const atRest = (page: Page) =>
  page.locator('void-carousel-content').evaluate(async (el) => {
    for (let still = 0, last = NaN; still < 20; last = el.scrollLeft + el.scrollTop) {
      await new Promise(requestAnimationFrame);
      still = el.scrollLeft + el.scrollTop === last ? still + 1 : 0;
    }
  });

test('a scroll, a control and a set index are each announced once, by the status alone', async ({ page }) => {
  await mount(page, carousel());
  await listen(page);
  await overSlides(page);
  await page.mouse.wheel(300, 0);
  await expectAt(page, 1);
  await atRest(page);
  expect(await said(page)).toEqual(['Slide 2 of 4']);
  await page.getByRole('button', { name: 'Next slide' }).click();
  await expectAt(page, 2);
  await atRest(page);
  await setIndex(page, 0);
  await expectAt(page, 0);
  await atRest(page);
  expect(await said(page)).toEqual(['Slide 2 of 4', 'Slide 3 of 4', 'Slide 1 of 4']);
  // The focusable group of slides is no live region, or its slides would be read out too.
  expect(await page.locator('#car [aria-live], #car [role="status"]').evaluateAll((els) => els.map((el) => el.getAttribute('data-void-announcer')))).toEqual(['carousel']);
});

test('autoplay glides from slide to slide in silence, and a scroll during it is announced', async ({ page }) => {
  await mount(page, carousel('autoplay loop interval="1000"'));
  await listen(page);
  await expect.poll(async () => (await changes(page)).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(4);
  expect((await changes(page)).slice(0, 4).map((c) => c.value)).toEqual([1, 2, 3, 0]);
  expect(await said(page)).toEqual([]);
  // The pointer over the slides holds autoplay, so only the wheel moves them.
  await overSlides(page);
  await atRest(page);
  const from = await page.locator('#car').evaluate((el: any) => el.index as number);
  const to = from === 3 ? 2 : from + 1;
  await page.mouse.wheel(300 * (to - from), 0);
  await expectAt(page, to);
  await atRest(page);
  expect(await said(page)).toEqual([`Slide ${to + 1} of 4`]);
});

/** A carousel with a pause button, and buttons before and after it. */
const playing = (attrs = 'interval="300"') =>
  `<button id="before">Before</button>${carousel(`autoplay loop ${attrs}`).replace('<void-carousel-content>', '<void-carousel-pause><button type="button"></button></void-carousel-pause><void-carousel-content>')}<button id="after">After</button>`;
/** Nothing says that a slide will not come, so give it the time of three. */
async function expectStill(page: Page): Promise<void> {
  await atRest(page);
  const before = (await changes(page)).length;
  await page.evaluate(() => new Promise((r) => setTimeout(r, 1000)));
  expect((await changes(page)).length).toBe(before);
}
async function expectMoving(page: Page): Promise<void> {
  const before = (await changes(page)).length;
  await expect.poll(async () => (await changes(page)).length).toBeGreaterThan(before + 1);
}
const pauseButton = (page: Page) => page.getByRole('button', { name: 'Pause slides' });
const playButton = (page: Page) => page.getByRole('button', { name: 'Play slides' });

test('the pause button stops autoplay for good, and play starts it with the pointer and focus still on it', async ({ page }) => {
  await mount(page, playing());
  await expectMoving(page);
  await pauseButton(page).click();
  await expect(playButton(page)).toBeVisible();
  // Not only while the pointer is there or focus is inside.
  await page.mouse.move(0, 0);
  await page.locator('#before').focus();
  await expectStill(page);
  await playButton(page).click();
  await expect(pauseButton(page)).toBeVisible();
  await expectMoving(page);
  // From the button onto the slides: the pointer holds them again.
  await overSlides(page);
  await expectStill(page);
  await expect(pauseButton(page)).toBeVisible();
});

test('autoplay waits while focus is inside, and goes on when it leaves', async ({ page }) => {
  await mount(page, playing());
  await expectMoving(page);
  await pauseButton(page).focus();
  await expectStill(page);
  await page.locator('void-carousel-content').focus();
  await expectStill(page);
  await page.locator('#after').focus();
  await expectMoving(page);
  // Play pressed from the keyboard moves the slides; focus on another control inside holds them again.
  await pauseButton(page).press('Enter');
  await playButton(page).press('Space');
  await expectMoving(page);
  await page.getByRole('button', { name: 'Next slide' }).focus();
  await expectStill(page);
});

test('autoplay goes on when the focused element on a slide is removed', async ({ page }) => {
  await mount(page, playing());
  await page.evaluate(() => {
    const link = Object.assign(document.createElement('button'), { id: 'gone', textContent: 'x' });
    document.querySelector('void-carousel-content')!.parentElement!.querySelector('void-carousel-item[active] > div')!.append(link);
    link.focus({ preventScroll: true });
  });
  await expectStill(page);
  await page.evaluate(() => document.getElementById('gone')!.remove());
  await expectMoving(page);
});

test('with reduced motion a carousel with a pause button starts paused, and play starts it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mount(page, playing());
  await expect(playButton(page)).toBeVisible();
  await expectStill(page);
  await playButton(page).click();
  await expectMoving(page);
  await pauseButton(page).click();
  await expectStill(page);
});

test('the preference for reduced motion counts as soon as it changes', async ({ page }) => {
  await mount(page, playing());
  await expectMoving(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(playButton(page)).toBeVisible();
  await expectStill(page);
});

for (const [name, attrs, keys] of [['horizontal', '', ['ArrowRight', 'ArrowLeft']], ['vertical', VERTICAL, ['ArrowDown', 'ArrowUp']]] as const)
  test(`a text field on a slide of a ${name} carousel keeps its arrow keys, also at the ends of its text`, async ({ page }) => {
    const fields = '<input aria-label="Field" value="ab"><textarea aria-label="Field" rows="1">ab</textarea><div role="textbox" aria-label="Field" contenteditable="true">ab</div>';
    await mount(page, carousel(`${attrs} index="1"`, slides(3, (i) => (i === 2 ? fields : ''))));
    for (const field of await page.getByRole('textbox', { name: 'Field' }).all()) {
      await field.focus();
      // Two characters: from the third press on, the field has no use for the key.
      for (const key of keys) for (let i = 0; i < 4; i++) await page.keyboard.press(key);
      await atRest(page);
      await expectAt(page, 1);
    }
    expect(await changes(page)).toEqual([]);
    // The slides can be scrolled again.
    expect(await page.locator('void-carousel-content').getAttribute('style')).toBeNull();
    await page.locator('void-carousel-content').focus();
    await page.keyboard.press(keys[0]);
    await expectAt(page, 2);
  });

// The browser brings the caret of a field someone types in back into view, which drops a glide away from it. A glide is
// over in a few frames, so a key sent after it started can come too late: here the key itself starts the glide, which is
// then under way when the browser acts on the key. (After a glide, going back to the field is right.)
for (const key of ['ArrowRight', 'x'])
  test(`${key} in a field on a slide out of view does not cut a glide short`, async ({ page }) => {
    await mount(page, carousel('index="1"', slides(4, (i) => `<input aria-label="Field ${i}" value="abc">`)));
    await page.getByRole('textbox', { name: 'Field 1' }).evaluate((field: HTMLElement) => {
      field.focus({ preventScroll: true });
      const content = field.closest('void-carousel-content')!;
      (window as any).least = content.scrollLeft;
      content.addEventListener('scroll', () => ((window as any).least = Math.min((window as any).least, content.scrollLeft)));
      field.addEventListener('keydown', () => ((document.getElementById('car') as any).index = 3), { once: true });
    });
    await expectAt(page, 1);
    await page.keyboard.press(key);
    await expectAt(page, 3);
    await atRest(page);
    await expectAt(page, 3);
    expect(await page.evaluate(() => (window as any).least), 'the browser went back to the field').toBeLessThanOrEqual(1);
    expect(await changes(page)).toEqual([]);
  });

test.describe('touch', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'only Chromium can be sent a real touch drag');
  test.use({ hasTouch: true });

  /** Drags a finger over the slides by `dx`, `dy`, across their middle, and lifts it. Past half a slide, its speed does not matter. */
  async function swipe(page: Page, dx: number, dy = 0, lift = true): Promise<() => Promise<void>> {
    const cdp = await page.context().newCDPSession(page);
    const box = (await page.locator('void-carousel-content').boundingBox())!;
    const [x, y] = [box.x + (box.width - dx) / 2, box.y + (box.height - dy) / 2];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 10, y: y + (dy * i) / 10 }] });
    const up = async () => void (await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }));
    if (lift) await up();
    return up;
  }

  test('a swipe goes to the next slide and back, each announced once', async ({ page }) => {
    await mount(page, carousel());
    await listen(page);
    await swipe(page, -300);
    await expectAt(page, 1);
    await atRest(page);
    expect(await said(page)).toEqual(['Slide 2 of 4']);
    await swipe(page, 300);
    await expectAt(page, 0);
    await atRest(page);
    expect(await said(page)).toEqual(['Slide 2 of 4', 'Slide 1 of 4']);
  });

  test('a swipe goes up in a vertical carousel', async ({ page }) => {
    await mount(page, carousel(VERTICAL));
    // The arrows stand above and below the slides, not over them.
    const [up, track, down] = await Promise.all(['previous', 'content', 'next'].map(async (p) => (await page.locator(`void-carousel-${p}`).boundingBox())!));
    expect(up.y + up.height).toBeLessThanOrEqual(track.y);
    expect(down.y).toBeGreaterThanOrEqual(track.y + track.height);
    await swipe(page, 0, -90);
    await expectAt(page, 1);
  });

  test('autoplay waits for the finger', async ({ page }) => {
    await mount(page, carousel('autoplay loop interval="300"'));
    const up = await swipe(page, -40, 0, false);
    const before = (await changes(page)).length;
    // Nothing says that a slide will not come, so give it the time of three.
    await page.evaluate(() => new Promise((r) => setTimeout(r, 1000)));
    expect((await changes(page)).length).toBe(before);
    await up();
    await expect.poll(async () => (await changes(page)).length).toBeGreaterThan(before);
  });
});

for (const theme of ['dark', 'light']) {
  test(`the arrows are drawn as buttons on any slide, and hover shows (${theme})`, async ({ page }) => {
    await mount(page, `${carousel('index="1"')}<void-media id="media"></void-media>`, `?theme=${theme}`);
    /** Fill, edge over the fill and page, as painted: [r, g, b, alpha]. */
    const look = () =>
      page.locator('void-carousel-next').evaluate((el) => {
        const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
        const paint = (...colors: string[]) => {
          ctx.clearRect(0, 0, 1, 1);
          for (const c of colors) {
            ctx.fillStyle = c;
            ctx.fillRect(0, 0, 1, 1);
          }
          return [...ctx.getImageData(0, 0, 1, 1).data];
        };
        const s = getComputedStyle(el);
        const bg = getComputedStyle(document.body).backgroundColor;
        return { fill: paint(s.backgroundColor), edge: paint(s.backgroundColor, s.borderTopColor), glyph: paint(s.backgroundColor, s.color), page: paint(bg) };
      });
    const luminance = (c: number[]) => {
      const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const contrast = (a: number[], b: number[]) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi! + 0.05) / (lo! + 0.05);
    };

    const rest = await look();
    expect(rest.page[3], 'the page has a colour to compare with').toBe(255);
    expect(contrast(rest.fill, rest.page), 'the fill is not the colour of the page').toBeGreaterThan(1.15);
    expect(contrast(rest.edge, rest.page), 'the edge').toBeGreaterThanOrEqual(3);
    expect(contrast(rest.glyph, rest.fill), 'the arrow on its fill').toBeGreaterThanOrEqual(3);

    await page.locator('void-carousel-next').hover();
    await expect.poll(async () => contrast((await look()).fill, rest.fill), 'hover').toBeGreaterThan(1.15);
    await page.mouse.move(0, 0);

    // Over a picture: on a media surface the page colour is translucent, the arrows are not.
    await page.evaluate(() => document.getElementById('media')!.append(document.getElementById('box')!));
    await settle(page);
    await expect.poll(async () => (await look()).fill[3], 'opaque over a picture').toBe(255);
  });
}
