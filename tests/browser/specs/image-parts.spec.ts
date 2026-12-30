// SPDX-License-Identifier: MIT
//
// The lightbox of an image as a layer over the page, with the application's own header and caption
// (<void-image-header>, <void-image-caption>): what is drawn, whose nodes they are, the gallery, focus and
// keys, live changes, React, and server morphs while it is open.
import { test, expect, load, settle, expectAnimationsDone, expectPerceivable, focusedId, scrollLocked, type Page } from '../helpers/test';
import { addAxe } from '../helpers/axe';

const viewer = (page: Page, id: string) => page.locator(`#${id} > .void-lightbox-viewer`);
const large = (page: Page, id: string) => page.locator(`#${id} .void-lightbox-viewer-stage > img`);
const close = (page: Page) => page.getByRole('button', { name: 'Close' });
const isOpen = (page: Page, id: string) => page.evaluate((i) => document.getElementById(i)!.hasAttribute('open'), id);

async function open(page: Page, id: string): Promise<void> {
  await page.evaluate((i) => ((document.getElementById(i) as any).open = true), id);
  await expectPerceivable(viewer(page, id));
  await expectAnimationsDone(viewer(page, id));
  await expect.poll(() => large(page, id).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await settle(page);
}

/** The children of a host as the author wrote them: no whitespace, and none of what the component rendered. */
const children = (page: Page, id: string) =>
  page.evaluate((i) => Array.from(document.getElementById(i)!.children).filter((c) => !c.hasAttribute('data-void-chrome')).map((c) => c.localName), id);

const rect = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;

test.describe('header and caption', () => {
  test.beforeEach(async ({ page }) => {
    await load(page, '/image-parts');
  });

  test('are never on the page: no space, no name in the accessibility tree', async ({ page }) => {
    for (const id of ['one-header', 'one-caption', 'long-header', 'long-caption']) await expect(page.locator(`#${id}`)).toBeHidden();
    await expect(page.getByRole('link', { name: 'Profile' })).toHaveCount(0);
    const heights = await page.evaluate(() => {
      const el = document.getElementById('one')!;
      const before = el.getBoundingClientRect().height;
      for (const part of el.querySelectorAll('void-image-header, void-image-caption')) part.remove();
      return [before, el.getBoundingClientRect().height];
    });
    expect(heights[0]).toBe(heights[1]);
  });

  test('stand above and below the picture, in place of the alt, and read in that order', async ({ page }) => {
    await open(page, 'one');
    const [header, img, caption, count] = await Promise.all(['#one-header', '#one .void-lightbox-viewer-stage > img', '#one-caption', '.void-lightbox-viewer-count'].map((s) => rect(page, s)));
    expect(header.x).toBeLessThan(40);
    expect(header.y + header.height).toBeLessThanOrEqual(img.y);
    expect(caption.y).toBeGreaterThanOrEqual(img.y + img.height);
    expect(Math.abs(caption.x + caption.width / 2 - (img.x + img.width / 2))).toBeLessThan(1.5);
    expect(header.x + header.width).toBeLessThanOrEqual(count.x);
    await expect(page.locator('.void-lightbox-viewer-title')).toBeHidden();
    const order = await viewer(page, 'one').evaluate((dialog) =>
      ['#one-header', '.void-lightbox-viewer-download', '.void-lightbox-viewer-close', '.void-lightbox-viewer-stage > img', '#one-caption'].map((s) => dialog.querySelector(s)!).every((el, i, all) => !i || !!(all[i - 1].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)));
    expect(order).toBe(true);
    await expect(page.getByRole('dialog', { name: 'Image viewer' })).toBeVisible();
    await expect(page.getByRole('dialog').getByRole('img', { name: 'Settings page' })).toBeVisible();
  });

  test('belong to their image: they change with the gallery, and an image without one shows its alt', async ({ page }) => {
    await page.evaluate(() => ((window as any).__nodes = ['one-header', 'one-caption', 'two-header', 'two-caption'].map((id) => document.getElementById(id))));
    await open(page, 'one');
    await expect(page.locator('#two-header')).toBeHidden();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#two-header')).toBeVisible();
    await expect(page.locator('#two-caption')).toBeVisible();
    await expect(page.locator('#one-header')).toBeHidden();
    await expect(page.locator('#one-caption')).toBeHidden();
    // The caption is content, not an announcement.
    await expect(page.locator('#one .void-lightbox-viewer-status')).toHaveText('Image 2 of 3, Wide chart');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.void-lightbox-viewer-title')).toHaveText('The whole log');
    await expect(page.locator('.void-lightbox-viewer-title')).toBeVisible();
    await expect(page.locator('#two-header')).toBeHidden();
    await expect(page.locator('#one .void-lightbox-viewer-caption')).toBeHidden();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#two-header')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(viewer(page, 'one')).toBeHidden();
    await settle(page);
    // The same nodes, back where they were written.
    expect(await page.evaluate(() => (window as any).__nodes.every((n: Element, i: number) => n === document.getElementById(['one-header', 'one-caption', 'two-header', 'two-caption'][i]) && n.parentElement!.id === n.id.split('-')[0]))).toBe(true);
    for (const id of ['one', 'two']) expect(await children(page, id)).toEqual(['img', 'void-image-header', 'void-image-caption']);
  });

  test('go back between the same siblings, also when the header is written first', async ({ page }) => {
    await open(page, 'long');
    await page.keyboard.press('Escape');
    await settle(page);
    expect(await children(page, 'long')).toEqual(['void-image-header', 'img', 'void-image-caption']);
  });

  test('are live: added, changed and removed while open, with the picture and the focus left alone', async ({ page }) => {
    await open(page, 'three');
    await page.evaluate(() => ((window as any).__large = document.querySelector('#three .void-lightbox-viewer-stage > img')));
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    const still = async () => {
      expect(await page.evaluate(() => (window as any).__large === document.querySelector('#three .void-lightbox-viewer-stage > img'))).toBe(true);
      expect(await isOpen(page, 'three')).toBe(true);
      await expect(close(page)).toBeFocused();
    };
    await page.evaluate(() => {
      const header = Object.assign(document.createElement('void-image-header'), { id: 'late', textContent: 'Late' });
      const caption = Object.assign(document.createElement('void-image-caption'), { id: 'late-caption', textContent: 'Later' });
      document.getElementById('three')!.append(header, caption);
    });
    await expect(page.locator('#late')).toBeVisible();
    await expect(page.locator('#late-caption')).toBeVisible();
    await expect(page.locator('.void-lightbox-viewer-title')).toBeHidden();
    await still();
    await page.evaluate(() => (document.getElementById('late')!.textContent = 'Changed'));
    await expect(viewer(page, 'three').locator('void-image-header')).toHaveText('Changed');
    // As a framework does it: through the host, which it takes for the parent.
    await page.evaluate(() => {
      const host = document.getElementById('three')!;
      const next = Object.assign(document.createElement('void-image-header'), { id: 'next', textContent: 'Next' });
      host.replaceChild(next, document.getElementById('late')!);
    });
    await expect(page.locator('#next')).toBeVisible();
    await expect(page.locator('#late')).toHaveCount(0);
    await page.evaluate(() => {
      document.getElementById('next')!.remove();
      document.getElementById('three')!.removeChild(document.getElementById('late-caption')!);
    });
    await expect(page.locator('.void-lightbox-viewer-title')).toBeVisible();
    await expect(page.locator('#three .void-lightbox-viewer-caption')).toBeHidden();
    await still();
    expect(requests).toEqual([]);
  });

  test('keep their listeners and links, and a press on them does not close', async ({ page }) => {
    await page.evaluate(() => {
      (window as any).__clicks = 0;
      document.getElementById('one-button')!.addEventListener('click', () => (window as any).__clicks++);
    });
    await open(page, 'one');
    await page.locator('#one-button').click();
    await page.locator('#one-link').click();
    const header = await rect(page, '#one-header');
    const caption = await rect(page, '#one-caption');
    await page.mouse.click(header.x + 60, header.y + header.height / 2);
    await page.mouse.click(caption.x + 10, caption.y + 10);
    expect(await page.evaluate(() => [(window as any).__clicks, location.hash])).toEqual([1, '#profile']);
    expect(await isOpen(page, 'one')).toBe(true);
    // Beside the caption, and above a low picture, is beside the picture.
    await page.mouse.click(caption.x - 30, caption.y + 10);
    expect(await isOpen(page, 'one')).toBe(false);
  });

  test('the text of the caption can be selected, also with the pointer ending beside it', async ({ page }) => {
    await open(page, 'two');
    const c = await rect(page, '#two-caption');
    await page.mouse.move(c.x + 2, c.y + c.height / 2);
    await page.mouse.down();
    await page.mouse.move(c.x + c.width + 60, c.y + c.height / 2, { steps: 5 });
    await page.mouse.up();
    expect(await page.evaluate(() => getSelection()!.toString().trim())).toBe('The numbers of the week.');
    expect(await isOpen(page, 'two')).toBe(true);
  });

  test('the arrow keys stay in a text field of a part, and focus goes to the close button when its part goes', async ({ page }) => {
    await open(page, 'one');
    await page.locator('#one-input').click();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await expect(large(page, 'one')).toHaveAttribute('alt', 'Settings page');
    await expect(page.locator('#one-input')).toBeFocused();
    await page.locator('#one-button').focus();
    await page.keyboard.press('ArrowRight');
    await expect(large(page, 'one')).toHaveAttribute('alt', 'Wide chart');
    await expect(close(page)).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    // Removed by the application while it has the focus.
    await page.locator('#one-button').focus();
    await page.evaluate(() => document.getElementById('one-button')!.remove());
    await expect(close(page)).toBeFocused();
    // Closing from inside a part returns the focus to the image, as ever.
    await page.locator('#one-link').focus();
    await page.keyboard.press('Escape');
    await expect(viewer(page, 'one')).toBeHidden();
    expect(await page.evaluate(() => document.querySelector('dialog[open]'))).toBeNull();
  });

  test('focus returns to the image when the lightbox closes from inside a part', async ({ page }) => {
    await page.locator('#one > .void-image-open').focus();
    await page.keyboard.press('Enter');
    await page.locator('#one-link').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#one > .void-image-open')).toBeFocused();
  });

  test('the arrow keys go on working after a press on the picture or the caption', async ({ page }) => {
    await open(page, 'one');
    await large(page, 'one').click();
    await page.keyboard.press('ArrowRight');
    await expect(large(page, 'one')).toHaveAttribute('alt', 'Wide chart');
    await page.locator('#two-caption').click();
    await page.keyboard.press('ArrowRight');
    await expect(large(page, 'one')).toHaveAttribute('alt', 'The whole log');
  });

  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    for (const rtl of [false, true]) {
      test(`a long caption scrolls in its share, and the picture gives way, at ${width}px${rtl ? ', right to left' : ''}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        if (rtl) await page.evaluate(() => (document.documentElement.dir = 'rtl'));
        for (const [w, h] of [[1600, 900], [400, 2400], [3000, 120]]) {
          await page.evaluate(([w, h]) => {
            const img = document.querySelector<HTMLImageElement>('#long > img')!;
            img.width = w;
            img.height = h;
            img.src = `/files/image.png?w=${w}&h=${h}&long`;
          }, [w, h] as const);
          await open(page, 'long');
          await expect.poll(() => large(page, 'long').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(w);
          const img = await rect(page, '#long .void-lightbox-viewer-stage > img');
          const slot = page.locator('#long .void-lightbox-viewer-caption');
          const box = (await slot.boundingBox())!;
          const about = `${w}x${h}: ${JSON.stringify({ img, box })}`;
          expect(box.height, about).toBeLessThanOrEqual(height * 0.3 + 1);
          expect(box.height, about).toBeGreaterThan(height * 0.25);
          expect(box.y, about).toBeGreaterThanOrEqual(img.y + img.height - 0.5);
          expect(box.y + box.height, about).toBeLessThanOrEqual(height);
          expect(box.width, about).toBeLessThanOrEqual(Math.min(width, 700));
          expect(Math.abs(img.width / img.height / (w / h) - 1), about).toBeLessThan(0.02);
          // The header wraps, and the buttons stay at the end of the bar, centred on the header beside them.
          const header = await rect(page, '#long-header');
          // Its words are kept whole: the time stays on one line.
          const lines = await page.locator('#long-header time').evaluate((el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
          expect(lines, about).toBeLessThan(1.5);
          const button = (await close(page).boundingBox())!;
          const download = await rect(page, '.void-lightbox-viewer-download');
          expect(Math.abs(button.y + button.height / 2 - (header.y + header.height / 2)), about).toBeLessThan(2);
          expect(rtl ? button.x < 20 : button.x + button.width > width - 20, about).toBe(true);
          expect(rtl ? header.x >= download.x + download.width : header.x + header.width <= download.x, about).toBe(true);
          expect(header.y + header.height, about).toBeLessThanOrEqual(img.y);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
          // Reached and scrolled from the keyboard.
          await expect(slot).toHaveAttribute('tabindex', '0');
          await slot.focus();
          await page.keyboard.press('End');
          await expect.poll(() => slot.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
          await page.keyboard.press('Escape');
          await expect(viewer(page, 'long')).toBeHidden();
        }
      });
    }
  }

  test('a short caption is no tab stop, and without one the picture has the whole height under the zoom buttons', async ({ page }) => {
    await open(page, 'two');
    await expect(page.locator('#two .void-lightbox-viewer-caption')).not.toHaveAttribute('tabindex', '0');
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => large(page, 'two').evaluate((i: HTMLImageElement) => i.naturalHeight)).toBe(2400);
    const body = await rect(page, '#two .void-lightbox-viewer-body');
    const img = await rect(page, '#two .void-lightbox-viewer-stage > img');
    const zoom = await rect(page, '#two .void-lightbox-viewer-zoom');
    expect(img.y).toBeGreaterThanOrEqual(zoom.y + zoom.height);
    expect(body.y + body.height - zoom.y - zoom.height - img.height).toBeLessThan(40);
  });

  test('an image taken out while its parts are shown keeps them, and the gallery goes back', async ({ page }) => {
    await open(page, 'one');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#two-header')).toBeVisible();
    await page.evaluate(() => {
      (window as any).__two = document.getElementById('two');
      (window as any).__two.remove();
    });
    await expect(large(page, 'one')).toHaveAttribute('alt', 'Settings page');
    await expect(page.locator('#one-header')).toBeVisible();
    expect(await page.evaluate(() => !!(window as any).__two.querySelector(':scope > void-image-header'))).toBe(true);
    // The image it was opened from taken out: the other one gets its own back, and nothing stays locked.
    await page.evaluate(() => document.getElementById('gallery')!.append((window as any).__two));
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#two-header')).toBeVisible();
    await page.evaluate(() => document.getElementById('one')!.remove());
    await expect.poll(() => children(page, 'two')).toEqual(['img', 'void-image-header', 'void-image-caption']);
    expect(await scrollLocked(page)).toBe(false);
  });
});

test('a conditional in a Lit template takes a caption away while the lightbox shows it', async ({ page }) => {
  await load(page, '/blank');
  await page.addScriptTag({ url: '/build/a2ui.js' });
  await page.evaluate(() => {
    const { html, nothing, render } = (window as any).VoidA2ui;
    // Made once, as in an application: a template written in each evaluate would draw a new image every time.
    (window as any).draw = (caption: string) =>
      render(html`<void-image id="lit" lightbox><img src="/files/image.png?w=1200&h=800" alt="Plan" style="width: 8rem"><void-image-header>Plan</void-image-header>${caption ? html`<void-image-caption>${caption}</void-image-caption>` : nothing}<!-- end --></void-image>`, document.getElementById('root')!);
  });
  const caption = page.locator('#lit void-image-caption');
  const draw = async (text: string) => {
    await page.evaluate((text) => (window as any).draw(text), text);
    await settle(page);
    await expect(caption).toHaveText(text ? [text] : []);
  };
  await draw('First');
  await open(page, 'lit');
  await expect(page.locator('#lit dialog void-image-caption')).toHaveText('First');
  await draw('');
  await draw('Second');
  await expect(page.locator('#lit dialog void-image-caption')).toHaveText('Second');
  await page.evaluate(() => ((document.getElementById('lit') as any).open = false));
  await expect(page.locator('#lit > void-image-caption')).toHaveText('Second');
  await draw('');
  await expect(page.locator('#lit void-image-header')).toHaveCount(1);
});

test.describe('the layer over the page', () => {
  test.beforeEach(async ({ page }) => {
    await load(page, '/image-parts');
  });

  const layer = (page: Page) =>
    viewer(page, 'one').evaluate((dialog) => {
      const paint = (color: string) => {
        const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
        c.fillStyle = color;
        c.fillRect(0, 0, 1, 1);
        return Array.from(c.getImageData(0, 0, 1, 1).data);
      };
      const s = getComputedStyle(dialog);
      return { background: paint(s.backgroundColor), color: paint(s.color), scheme: s.colorScheme, field: getComputedStyle(dialog.querySelector('input')!).colorScheme };
    });

  for (const scheme of ['dark', 'light'] as const) {
    test(`is dark, translucent and light-on-dark over a ${scheme} page, which is inert`, async ({ page }) => {
      await page.evaluate((s) => (document.documentElement.dataset.theme = s), scheme);
      await open(page, 'one');
      const r = await layer(page);
      expect(r.background.slice(0, 3)).toEqual([0, 0, 0]);
      expect(r.background[3]).toBeGreaterThan(255 * 0.7);
      expect(r.background[3]).toBeLessThan(255 * 0.95);
      expect(Math.min(...r.color.slice(0, 3))).toBeGreaterThan(220);
      expect([r.scheme, r.field]).toEqual(['dark', 'dark']);
      expect(await scrollLocked(page)).toBe(true);
      await page.evaluate(() => (document.querySelector('#two > .void-image-open') as HTMLElement).focus());
      await expect(close(page)).toBeFocused();
      await page.evaluate(() => document.documentElement.style.setProperty('--void-lightbox-scrim', '0'));
      expect((await layer(page)).background[3]).toBeLessThan(r.background[3]);
    });
  }

  test('is solid where the user asks for less transparency or forced colours', async ({ page, browserName }) => {
    await open(page, 'one');
    await page.emulateMedia({ forcedColors: 'active' });
    expect((await layer(page)).background[3]).toBe(255);
    await page.emulateMedia({ forcedColors: 'none' });
    test.skip(browserName !== 'chromium', 'only Chromium emulates prefers-reduced-transparency');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
    const r = await layer(page);
    expect(r.background[3]).toBe(255);
    expect(Math.max(...r.background.slice(0, 3))).toBeLessThan(40);
  });

  test('what the application writes in the parts reads the viewer\'s tokens: light on dark over a light page, and the page\'s again outside', async ({ page }) => {
    await page.evaluate(() => (document.documentElement.dataset.theme = 'light'));
    await page.evaluate(() => (document.body.style.background = '#ffffff'));
    // Each colour as sRGB with alpha, composited over what lies under it: white page, scrim, then its own background.
    const colours = (ids: string[]) =>
      page.evaluate((list) => {
        const paint = (color: string) => {
          const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
          c.fillStyle = color;
          c.fillRect(0, 0, 1, 1);
          return Array.from(c.getImageData(0, 0, 1, 1).data);
        };
        const over = (top: number[], under: number[]) => top.slice(0, 3).map((v, i) => v * (top[3] / 255) + under[i] * (1 - top[3] / 255)).concat(255);
        return list.map((id) => {
          const el = document.getElementById(id)!;
          const dialog = el.closest('.void-lightbox-viewer');
          const base = dialog ? over(paint(getComputedStyle(dialog).backgroundColor), [255, 255, 255]) : [255, 255, 255, 255];
          const own = paint(getComputedStyle(el).backgroundColor);
          const under = over(own, base);
          return { text: over(paint(getComputedStyle(el).color), under), under };
        });
      }, ids);
    const luminance = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: number[], b: number[]) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const ids = ['tok-avatar', 'tok-name', 'tok-time', 'tok-link'];
    const onPage = await colours(['ref-avatar', 'ref-name', 'ref-time', 'ref-link']);

    await open(page, 'tok');
    const shown = await colours(ids);
    for (const [i, { text, under }] of shown.entries()) {
      expect(luminance(text), ids[i]).toBeGreaterThan(luminance(under));
      expect(Math.min(...text.slice(0, 3)), ids[i]).toBeGreaterThan(180);
      expect(ratio(text, under), ids[i]).toBeGreaterThanOrEqual(4.5);
    }

    // Moved out of the viewer onto the page, the same elements take the page's values again.
    await page.evaluate((list) => list.forEach((id) => document.getElementById('ref')!.append(document.getElementById(id)!)), ids);
    await settle(page);
    const outside = await colours(ids);
    for (const [i, { text }] of outside.entries()) {
      expect(text.map(Math.round), ids[i]).toEqual(onPage[i].text.map(Math.round));
      expect(luminance(text), ids[i]).toBeLessThan(luminance([255, 255, 255]) / 2);
    }
  });

  test('the picture and its caption are one group in the middle, the picture rounded and without a fill, the buttons filled', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 844 });
    await open(page, 'two');
    const r = await viewer(page, 'two').evaluate((dialog) => {
      const box = (s: string) => dialog.querySelector(s)!.getBoundingClientRect();
      const img = dialog.querySelector('.void-lightbox-viewer-stage > img')!;
      const host = dialog.parentElement!;
      const probe = document.createElement('div');
      probe.style.marginTop = 'var(--void-gap-inside)';
      dialog.append(probe);
      const gap = parseFloat(getComputedStyle(probe).marginTop);
      probe.remove();
      const radius = document.createElement('div');
      radius.style.borderRadius = 'var(--void-image-radius, var(--void-container-radius))';
      host.append(radius);
      const expected = getComputedStyle(radius).borderTopLeftRadius;
      radius.remove();
      const s = getComputedStyle(img);
      const buttons = ['.void-lightbox-viewer-close', '.void-lightbox-viewer-download', '.void-lightbox-viewer-previous', '.void-lightbox-viewer-next'].map((sel) => {
        const b = getComputedStyle(dialog.querySelector(sel)!);
        return [b.backgroundColor, parseFloat(b.borderTopWidth)];
      });
      return { img: box('.void-lightbox-viewer-stage > img'), caption: box('.void-lightbox-viewer-caption'), body: box('.void-lightbox-viewer-body'), gap, radius: s.borderTopLeftRadius, expected, shadow: s.boxShadow, background: s.backgroundColor, buttons };
    });
    expect(Math.abs(r.caption.y - (r.img.y + r.img.height) - r.gap)).toBeLessThan(2);
    const above = r.img.y - r.body.y;
    const below = r.body.y + r.body.height - (r.caption.y + r.caption.height);
    expect(Math.abs(above - below)).toBeLessThan(2);
    expect(r.radius).toBe(r.expected);
    expect(r.shadow).not.toBe('none');
    expect(r.background).toBe('rgba(0, 0, 0, 0)');
    for (const [background, border] of r.buttons) {
      expect(background).not.toBe('rgba(0, 0, 0, 0)');
      expect(border).toBeGreaterThanOrEqual(1);
    }
  });

  for (const width of [1280, 390]) {
    test(`a header with an avatar and two lines fits the bar and lines up with the buttons, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await open(page, 'tok');
      const [avatar, name, time, button, bar] = await Promise.all(['#tok-avatar', '#tok-name', '#tok-time', '#tok .void-lightbox-viewer-close', '#tok .void-lightbox-viewer-bar'].map((s) => rect(page, s)));
      expect(time.y).toBeGreaterThanOrEqual(name.y + name.height - 1);
      const middle = (b: { y: number; height: number }) => b.y + b.height / 2;
      expect(Math.abs(middle(avatar) - middle(button))).toBeLessThan(2);
      expect(Math.abs((name.y + time.y + time.height) / 2 - middle(button))).toBeLessThan(2);
      for (const b of [avatar, name, time, button]) expect(b.y + b.height).toBeLessThanOrEqual(bar.y + bar.height + 0.5);
    });
  }

  test('axe finds nothing with the lightbox open, in either scheme and at either width', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'the rules are the same in every engine');
    await addAxe(page);
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 });
      for (const scheme of ['dark', 'light']) {
        await page.evaluate((s) => (document.documentElement.dataset.theme = s), scheme);
        for (const id of ['one', 'long', 'three']) {
          await open(page, id);
          const found = await page.evaluate(async (i) =>
            (await (window as any).axe.run(`#${i} > .void-lightbox-viewer`, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } })).violations.map((v: any) => [v.id, v.nodes.map((n: any) => n.target)]), id);
          expect(found, `${id} ${scheme} ${width}`).toEqual([]);
          await page.keyboard.press('Escape');
          await expect(viewer(page, id)).toBeHidden();
        }
      }
    }
  });
});

test('nothing of the parts shows before the component is defined', async ({ page, allowPageErrors }) => {
  allowPageErrors.value = true;
  await page.route('**/build/ui.js', (route) => route.abort());
  await page.goto('/image-parts');
  await expect(page.locator('#one > img')).toBeVisible();
  expect(await page.evaluate(() => [!!customElements.get('void-image'), getComputedStyle(document.getElementById('one-header')!).display, getComputedStyle(document.getElementById('one-caption')!).display])).toEqual([false, 'none', 'none']);
});

test.describe('React', () => {
  const api = (page: Page, name: string, value: unknown) =>
    page.evaluate(async ([n, v]) => {
      (window as any).api[n as string](v);
      await new Promise((r) => setTimeout(r));
      await (window as any).__settle();
    }, [name, value] as const);

  test.beforeEach(async ({ page }) => {
    await load(page, '/react-image');
    await open(page, 'r1');
  });

  for (const [id, moves] of [['r1', 0], ['r2', 1]] as const) {
    test(`updates, removes and adds parts while they are shown (${moves ? 'of another image of the gallery' : 'of the image itself'})`, async ({ page }) => {
      for (let i = 0; i < moves; i++) await page.keyboard.press('ArrowRight');
      const dialog = viewer(page, 'r1');
      await expect(dialog.locator('void-image-header')).toContainText(`Ada ${id}`);
      await page.evaluate(() => ((window as any).__large = document.querySelector('.void-lightbox-viewer-stage > img')));
      await page.locator(`#${id}-like`).click();
      await api(page, 'setName', 'Grace');
      await expect(dialog.locator('void-image-header')).toContainText(`Grace ${id}`);
      await page.locator(`#${id}-like`).click();
      expect(await page.evaluate(() => (window as any).events)).toEqual([`like:${id}:Ada`, `like:${id}:Grace`]);
      await api(page, 'setHeader', false);
      await expect(dialog.locator('void-image-header')).toHaveCount(0);
      await expect(dialog.locator('.void-lightbox-viewer-title')).toHaveText(id);
      // The button had the focus and went away.
      await expect(close(page)).toBeFocused();
      // A new key: React puts a new caption in and takes the old one out.
      await api(page, 'setVersion', 2);
      await expect(dialog.locator('void-image-caption')).toHaveText(`Caption 2 of ${id}`);
      await api(page, 'setHeader', true);
      await expect(dialog.locator('void-image-header')).toContainText(`Grace ${id}`);
      expect(await page.evaluate(() => (window as any).__large === document.querySelector('.void-lightbox-viewer-stage > img'))).toBe(true);
      expect(await isOpen(page, 'r1')).toBe(true);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await api(page, 'setVersion', 3);
      for (const host of ['r1', 'r2']) expect(await children(page, host)).toEqual(['img', 'void-image-header', 'void-image-caption']);
    });
  }

  test('unmounts while open, whichever image is shown', async ({ page }) => {
    await page.keyboard.press('ArrowRight');
    await api(page, 'setSecond', false);
    await expect(viewer(page, 'r1').locator('void-image-caption')).toHaveText('Caption 1 of r1');
    await api(page, 'setSecond', true);
    await page.keyboard.press('ArrowRight');
    await expect(viewer(page, 'r1').locator('void-image-caption')).toHaveText('Caption 1 of r2');
    await api(page, 'setShown', false);
    await expect(page.locator('void-image')).toHaveCount(0);
    expect(await scrollLocked(page)).toBe(false);
    await api(page, 'setShown', true);
    await open(page, 'r2');
    await expect(viewer(page, 'r2').locator('void-image-header')).toContainText('Ada r2');
    await page.evaluate(() => (window as any).unmount());
    expect(await page.evaluate(() => document.getElementById('app')!.childElementCount)).toBe(0);
  });
});

for (const engine of ['turbo', 'morphdom', 'alpine'] as const) {
  test.describe(`${engine} morph while open`, () => {
    const long = 'The queue was empty at nine and full again at ten. '.repeat(120);
    const markup = (o: { one?: string; two?: string; header?: boolean; extra?: boolean; ids?: boolean } = {}) => `
      <p>Messages ${o.one ?? 1}</p>
      ${['one', 'two'].map((id) => `<void-image id="${id}" lightbox-group="g">
        <img src="/files/image.png?w=300&amp;h=200&amp;${id}" width="300" height="200" alt="${id}">
        ${o.header === false ? '' : `<void-image-header${o.ids ? ` id="${id}-h"` : ''}>Sender ${(o as any)[id] ?? 1} <a href="#x" class="link">Open</a></void-image-header>`}
        <void-image-caption${o.ids ? ` id="${id}-c"` : ''}>Caption ${(o as any)[id] ?? 1} ${long}</void-image-caption>
      </void-image>`).join('\n')}
      ${o.extra ? '<p>New message</p>' : ''}`;
    const morph = (page: Page, html: string) => page.evaluate((h) => (window as any).__morph.morph(h), html);

    for (const shown of ['one', 'two'] as const) {
      for (const ids of [false, true]) {
        test(`keeps the lightbox, the parts and the focus; image ${shown}${ids ? ', parts with ids' : ''}`, async ({ page }) => {
          await load(page, `/morph-${engine}`);
          await page.evaluate((h) => (window as any).__morph.render(h), markup({ ids }));
          await open(page, 'one');
          if (shown === 'two') await page.keyboard.press('ArrowRight');
          const dialog = viewer(page, 'one');
          await expect(dialog.locator('void-image-header')).toContainText('Sender 1');
          await dialog.locator('.link').focus();
          await page.evaluate(() => {
            const d = document.querySelector('#one > .void-lightbox-viewer')!;
            (window as any).__kept = [d, d.querySelector('.void-lightbox-viewer-stage > img'), d.querySelector('void-image-header'), d.querySelector('void-image-caption'), d.querySelector('.link')];
          });
          const kept = () =>
            page.evaluate(() => {
              const d = document.querySelector('#one > .void-lightbox-viewer')!;
              const now = [d, d.querySelector('.void-lightbox-viewer-stage > img'), d.querySelector('void-image-header'), d.querySelector('void-image-caption'), d.querySelector('.link')];
              return now.map((n, i) => n === (window as any).__kept[i]);
            });
          // The server repeats itself, with a message more.
          await morph(page, markup({ extra: true, ids }));
          expect(await kept()).toEqual([true, true, true, true, true]);
          expect(await isOpen(page, 'one')).toBe(true);
          await expect(dialog.locator('.link')).toBeFocused();
          // It changes the parts on show.
          await morph(page, markup({ [shown]: '2', ids }));
          expect(await kept()).toEqual([true, true, true, true, true]);
          await expect(dialog.locator('void-image-header')).toContainText('Sender 2');
          await expect(dialog.locator('void-image-caption')).toContainText('Caption 2');
          await expect(dialog.locator('.link')).toBeFocused();
          await expect(dialog.locator('void-image-header')).toHaveCount(1);
          // It takes the header away, and brings it back.
          await morph(page, markup({ [shown]: '2', header: false, ids }));
          await expect(dialog.locator('void-image-header')).toHaveCount(0);
          await expect(dialog.locator('.void-lightbox-viewer-title')).toHaveText(shown);
          await expect(dialog.locator('void-image-caption')).toContainText('Caption 2');
          await expect(close(page)).toBeFocused();
          await morph(page, markup({ ids }));
          await expect(dialog.locator('void-image-header')).toContainText('Sender 1');
          expect(await isOpen(page, 'one')).toBe(true);
          await page.keyboard.press('Escape');
          await expect(dialog).toBeHidden();
          await settle(page);
          for (const id of ['one', 'two']) expect(await children(page, id)).toEqual(['img', 'void-image-header', 'void-image-caption']);
        });
      }
    }

    test('keeps the caption where the reader scrolled it', async ({ page }) => {
      await load(page, `/morph-${engine}`);
      await page.evaluate((h) => (window as any).__morph.render(h), markup());
      await open(page, 'one');
      for (const id of ['one', 'two']) {
        const slot = page.locator('#one .void-lightbox-viewer-caption');
        await expect(slot.locator('void-image-caption')).toBeVisible();
        await expect(large(page, 'one')).toHaveAttribute('alt', id);
        await slot.evaluate(async (el) => {
          el.scrollTop = 150;
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        });
        await morph(page, markup({ [id]: '3' }));
        await expect(slot).toContainText('Caption 3');
        expect(await slot.evaluate((el) => el.scrollTop), id).toBe(150);
        await page.keyboard.press('ArrowRight');
      }
    });
  });
}
