// SPDX-License-Identifier: MIT
//
// <void-lightbox>: the lightbox of <void-image> around the application's own content, and one gallery of both
// kinds. Opening from either, browsing both ways, the arrow keys inside the content, the signals for loading the
// content only while it is seen, focus, the application's iframe kept alive, and morphs while it is open.
import { test, expect, load, settle, expectAnimationsDone, expectPerceivable, focusedId, scrollLocked, type Page } from '../helpers/test';

const dialog = (page: Page) => page.getByRole('dialog');
const viewer = (page: Page, id: string) => page.locator(`#${id} > .void-lightbox-viewer`);
const events = (page: Page) => page.evaluate(() => (window as any).__events.splice(0) as string[]);
const hasMoveBefore = (page: Page) => page.evaluate(() => 'moveBefore' in Element.prototype);

async function opened(page: Page, id: string): Promise<void> {
  await expectPerceivable(viewer(page, id));
  await expectAnimationsDone(viewer(page, id));
  await settle(page);
}

/** Marks the report's window, so that a reload shows as a window without the mark. */
async function markFrame(page: Page): Promise<number> {
  await expect.poll(() => page.evaluate(() => (document.getElementById('frame') as HTMLIFrameElement).contentDocument?.body?.textContent ?? '')).toContain('Page 1');
  return page.evaluate(() => {
    ((document.getElementById('frame') as HTMLIFrameElement).contentWindow as any).__mark = 'kept';
    return (window as any).__loads as number;
  });
}
const frameKept = (page: Page) =>
  page.evaluate(() => ((document.getElementById('frame') as HTMLIFrameElement).contentWindow as any)?.__mark === 'kept');

test.describe('void-lightbox', () => {
  test.beforeEach(async ({ page }) => {
    await load(page, '/lightbox');
  });

  test('its parts are not on the page; the trigger is its one button, with aria-haspopup', async ({ page }) => {
    for (const id of ['doc-header', 'doc-content', 'doc-caption', 'wide-content', 'solo-content']) await expect(page.locator(`#${id}`)).toBeHidden();
    await expect(page.locator('#frame')).toBeHidden();
    await expect(page.locator('#doc-open')).toHaveAttribute('aria-haspopup', 'dialog');
    await expect(page.locator('#doc-open')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Week in numbers' })).toBeVisible();
    await expect(page.locator('void-lightbox-content[active]')).toHaveCount(0);
  });

  test('the trigger opens it over an inert page, named by the header, with focus on Close; Escape gives focus back', async ({ page }) => {
    await page.locator('#doc-open').focus();
    await page.keyboard.press('Enter');
    await opened(page, 'doc');
    await expect(dialog(page)).toHaveAccessibleName('Grace Hopper, 10:44');
    await expect(page.getByRole('button', { name: 'Close' })).toBeFocused();
    expect(await scrollLocked(page)).toBe(true);
    // The content is the author's element, shown large, with the header above and the caption below.
    const content = viewer(page, 'doc').locator('.void-lightbox-viewer-content > #doc-content');
    await expect(content).toBeVisible();
    await expect(content).toHaveAttribute('active', '');
    const [header, box, caption] = await Promise.all(['#doc-header', '#doc-content', '#doc-caption'].map(async (s) => (await page.locator(s).boundingBox())!));
    expect(header.y + header.height).toBeLessThanOrEqual(box.y);
    expect(caption.y).toBeGreaterThanOrEqual(box.y + box.height);
    expect(box.height).toBeGreaterThan(300);
    // The count, the buttons and the Download link of a gallery that is not only pictures.
    await expect(page.locator('.void-lightbox-viewer-count')).toHaveText('2 / 4');
    await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Download' })).toHaveAttribute('href', '/files/image.png?w=10&h=10&save');
    expect(await page.evaluate(() => document.querySelector('dialog:modal')?.contains(document.getElementById('before')))).toBe(false);
    expect(await events(page)).toEqual(['doc open keyboard', 'doc show keyboard']);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect(page.locator('#doc-open')).toBeFocused();
    expect(await events(page)).toEqual(['doc close escape', 'doc hide escape']);
    // Every part back where it was written, hidden again, and no longer active.
    await settle(page);
    expect(await page.evaluate(() => Array.from(document.getElementById('doc')!.children).filter((c) => !c.hasAttribute('data-void-chrome')).map((c) => c.id || c.localName))).toEqual([
      'void-lightbox-trigger', 'doc-header', 'doc-content', 'doc-caption',
    ]);
    await expect(page.locator('#doc-content')).toBeHidden();
    await expect(page.locator('#doc-content')).not.toHaveAttribute('active');
  });

  test('a mixed gallery browses both ways, from an image into documents and back', async ({ page }) => {
    await page.getByRole('button', { name: 'View image: Settings page' }).click();
    await opened(page, 'a');
    await expect(dialog(page)).toHaveAccessibleName('Image viewer');
    await expect(page.locator('.void-lightbox-viewer-count')).toHaveText('1 / 4');
    await expect(viewer(page, 'a').locator('.void-lightbox-viewer-stage > img')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous', exact: true })).toHaveAttribute('aria-disabled', 'true');
    expect(await events(page)).toEqual(['a open trigger', 'a show trigger']);

    await page.keyboard.press('ArrowRight');
    await expect(viewer(page, 'a').locator('#doc-content')).toBeVisible();
    await expect(viewer(page, 'a').locator('.void-lightbox-viewer-stage > img')).toHaveCount(0);
    await expect(viewer(page, 'a').locator('#doc-header')).toBeVisible();
    await expect(page.locator('#a-header')).toBeHidden();
    await expect(page.locator('.void-lightbox-viewer-status')).toHaveText('2 of 4, Grace Hopper, 10:44');
    await expect(dialog(page)).toHaveAccessibleName('Grace Hopper, 10:44');
    await expect(page.getByRole('link', { name: 'Download' })).toBeVisible();
    expect(await events(page)).toEqual(['a hide browse', 'doc show browse']);

    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(viewer(page, 'a').locator('#wide-content')).toBeVisible();
    await expect(page.locator('#doc-content')).toBeHidden();
    await expect(page.locator('#doc-content')).not.toHaveAttribute('active');
    await expect(page.locator('#wide-content')).toHaveAttribute('active', '');
    await expect(page.locator('.void-lightbox-viewer-status')).toHaveText('3 of 4, Week in numbers');
    await expect(page.locator('.void-lightbox-viewer-title')).toHaveText('Week in numbers');
    await expect(page.getByRole('link', { name: 'Download' })).toHaveCount(0);
    await page.keyboard.press('ArrowRight');
    await expect(viewer(page, 'a').locator('.void-lightbox-viewer-stage > img')).toHaveAttribute('alt', 'Chart');
    await expect(viewer(page, 'a').locator('.void-lightbox-viewer-content')).toBeHidden();
    await expect(page.locator('.void-lightbox-viewer-status')).toHaveText('4 of 4, Chart');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.void-lightbox-viewer-count')).toHaveText('4 / 4');
    for (const key of ['ArrowLeft', 'ArrowLeft', 'ArrowLeft']) await page.keyboard.press(key);
    await expect(viewer(page, 'a').locator('.void-lightbox-viewer-stage > img')).toHaveAttribute('alt', 'Settings page');
    expect(await events(page)).toEqual([
      'doc hide browse', 'wide show browse', 'wide hide browse', 'b show browse',
      'b hide browse', 'wide show browse', 'wide hide browse', 'doc show browse', 'doc hide browse', 'a show browse',
    ]);
    // Closed while showing a document: that one hears it, the image the lightbox belongs to too.
    await page.keyboard.press('ArrowRight');
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(dialog(page)).toBeHidden();
    await expect(page.getByRole('button', { name: 'View image: Settings page' })).toBeFocused();
    expect(await events(page)).toEqual(['a hide browse', 'doc show browse', 'a close close-button', 'doc hide close-button']);
    await settle(page);
    await expect(page.locator('#doc > #doc-content')).toHaveCount(1);
    await expect(page.locator('#a > #a-header')).toHaveCount(1);
  });

  for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    test(`the count, Download and Close keep their place from a picture to a document and back, and Tab follows what is seen, at ${size.width}px`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.getByRole('button', { name: 'View image: Settings page' }).click();
      await opened(page, 'a');
      const box = async (selector: string) => (await viewer(page, 'a').locator(selector).boundingBox())!;
      const places = async () => ({
        count: await box('.void-lightbox-viewer-count'),
        download: await box('.void-lightbox-viewer-download'),
        close: await box('.void-lightbox-viewer-close'),
      });
      const picture = await places();
      const zoom = await box('.void-lightbox-viewer-zoom');
      const body = await box('.void-lightbox-viewer-body');
      if (size.width > 640) {
        // A row of its own under the bar, its end under Close, twice as far below as the buttons are apart.
        const [out, fit] = [await box('.void-lightbox-viewer-zoom-out'), await box('.void-lightbox-viewer-fit')];
        expect(zoom.x + zoom.width).toBeCloseTo(picture.close.x + picture.close.width, 0);
        expect(zoom.y - picture.close.y - picture.close.height).toBeCloseTo(2 * (fit.x - out.x - out.width), 0);
        expect(out.height).toBeCloseTo(picture.close.height, 0);
        expect(picture.count.x + picture.count.width).toBeLessThanOrEqual(picture.download.x);
      } else {
        // Below the picture, in the middle of the window.
        expect(zoom.x + zoom.width / 2).toBeCloseTo(size.width / 2, 0);
        expect(zoom.y).toBeGreaterThan(size.height / 2);
      }

      // Close has the focus: Download is before it, the zoom buttons after it, from the start to the end.
      await page.keyboard.press('Shift+Tab');
      await expect(viewer(page, 'a').getByRole('link', { name: 'Download image' })).toBeFocused();
      const xs: number[] = [];
      for (const name of ['Close', 'Zoom out', 'Fit to window', 'Zoom in']) {
        await page.keyboard.press('Tab');
        const control = viewer(page, 'a').locator(`[aria-label="${name}"]`);
        await expect(control).toBeFocused();
        if (name !== 'Close') xs.push((await control.boundingBox())!.x);
      }
      expect(xs).toEqual([...xs].sort((x, y) => x - y));

      await page.keyboard.press('ArrowRight');
      await expect(viewer(page, 'a').locator('#doc-content')).toBeVisible();
      await expect(viewer(page, 'a').locator('.void-lightbox-viewer-zoom')).toHaveCount(0);
      await settle(page);
      expect(await places()).toEqual(picture);
      // A document has the room of the row too.
      expect(await box('.void-lightbox-viewer-body')).toEqual(body);
      if (size.width > 640) expect((await box('.void-lightbox-viewer-content')).y).toBeLessThan(zoom.y + zoom.height);
      await page.keyboard.press('ArrowLeft');
      await expect(viewer(page, 'a').locator('.void-lightbox-viewer-zoom')).toBeVisible();
      await settle(page);
      expect(await places()).toEqual(picture);
    });
  }

  test('opened from a document, it browses back to the image before it, and focus returns to the document\'s button', async ({ page }) => {
    await page.locator('#wide-open').click();
    await opened(page, 'wide');
    await expect(dialog(page)).toHaveAccessibleName('Week in numbers');
    await page.keyboard.press('ArrowLeft');
    await expect(viewer(page, 'wide').locator('#doc-content')).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(viewer(page, 'wide').locator('.void-lightbox-viewer-stage > img')).toHaveAttribute('alt', 'Settings page');
    await expect(viewer(page, 'wide').locator('#a-header')).toBeVisible();
    await expect(dialog(page)).toHaveAccessibleName('Image viewer');
    await expect(page.locator('.void-lightbox-viewer-status')).toHaveText('1 of 4, Settings page');
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect(page.locator('#wide-open')).toBeFocused();
    expect(await events(page)).toEqual([
      'wide open trigger', 'wide show trigger', 'wide hide browse', 'doc show browse', 'doc hide browse', 'a show browse', 'wide close escape', 'a hide escape',
    ]);
  });

  test('inside the content the arrow keys are the content\'s: a wide table scrolls, a field moves its caret, and nothing browses', async ({ page }) => {
    await page.locator('#wide-open').click();
    await opened(page, 'wide');
    const scroller = page.locator('#wide-scroll');
    await scroller.focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    await page.keyboard.press('ArrowLeft');
    await expect(viewer(page, 'wide').locator('#wide-content')).toBeVisible();
    await expect(page.locator('.void-lightbox-viewer-count')).toHaveText('3 / 4');
    await page.locator('#wide-input').focus();
    await page.locator('#wide-input').evaluate((el: HTMLInputElement) => el.setSelectionRange(3, 3));
    await page.keyboard.press('ArrowLeft');
    expect(await page.locator('#wide-input').evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(2);
    await expect(page.locator('.void-lightbox-viewer-count')).toHaveText('3 / 4');
    // The buttons browse, and outside the content the arrows browse again.
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.locator('.void-lightbox-viewer-count')).toHaveText('4 / 4');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('.void-lightbox-viewer-count')).toHaveText('3 / 4');
    // Escape still closes from inside the content.
    await scroller.focus();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect(page.locator('#wide-open')).toBeFocused();
  });

  test('the keys are remappable and cancellable', async ({ page }) => {
    await page.locator('#keyed-open').click();
    await opened(page, 'keyed');
    await page.keyboard.press('ArrowRight');
    await expect(dialog(page)).toHaveAccessibleName('First');
    await page.keyboard.press('n');
    await expect(dialog(page)).toHaveAccessibleName('Second');
    await page.keyboard.press('p');
    await expect(dialog(page)).toHaveAccessibleName('First');
    await page.evaluate(() => document.getElementById('keyed')!.addEventListener('keydown', (e) => e.key === 'n' && e.preventDefault(), { capture: true }));
    await page.keyboard.press('n');
    await expect(dialog(page)).toHaveAccessibleName('First');
  });

  test('without label or header it is called Viewer, and without download-src it has no Download link', async ({ page }) => {
    await page.locator('#solo-open').click();
    await opened(page, 'solo');
    await expect(dialog(page)).toHaveAccessibleName('Notes');
    // Without its label (voidable check reports that) it is still called something.
    await page.evaluate(() => document.getElementById('solo')!.removeAttribute('label'));
    await expect(dialog(page)).toHaveAccessibleName('Viewer');
    await expect(page.getByRole('link')).toHaveCount(0);
    await expect(page.locator('.void-lightbox-viewer-count')).toHaveCount(0);
    await expect(page.locator('#solo-content')).toBeVisible();
    // A press beside the content closes it; one on the content does not.
    await page.locator('#solo-content').click();
    await expect(dialog(page)).toBeVisible();
    await page.mouse.click(5, 300);
    await expect(dialog(page)).toBeHidden();
    await expect(page.locator('#solo-open')).toBeFocused();
  });

  test('the application\'s iframe is not loaded again when it is shown, browsed past and hidden', async ({ page, browserName }) => {
    const loads = await markFrame(page);
    await page.locator('#doc-open').click();
    await opened(page, 'doc');
    await page.keyboard.press('ArrowRight');
    await expect(viewer(page, 'doc').locator('#wide-content')).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(viewer(page, 'doc').locator('#frame')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    // Opened from an image, it is lent to another element's lightbox.
    await page.getByRole('button', { name: 'View image: Settings page' }).click();
    await opened(page, 'a');
    await page.keyboard.press('ArrowRight');
    await expect(viewer(page, 'a').locator('#frame')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect.poll(() => page.evaluate(() => (document.getElementById('frame') as HTMLIFrameElement).contentDocument?.body?.textContent ?? '')).toContain('Page 1');
    if (await hasMoveBefore(page)) {
      expect(await frameKept(page)).toBe(true);
      expect(await page.evaluate(() => (window as any).__loads)).toBe(loads);
    } else {
      // WebKit has no Element.moveBefore: an iframe that moves into the lightbox and back loads again. It still works.
      test.info().annotations.push({ type: 'platform', description: `${browserName}: no Element.moveBefore, the iframe loads again when it moves` });
      expect(await page.evaluate(() => (window as any).__loads)).toBeGreaterThan(loads);
    }
  });

  test('Download fires a cancelable void-download on the element on show: cancelled, nothing is downloaded; left alone, the file is', async ({ page }) => {
    const downloads: string[] = [];
    page.on('download', (d) => downloads.push(d.url()));
    await page.evaluate(() => {
      (window as any).__cancel = true;
      for (const id of ['a', 'doc']) {
        document.getElementById(id)!.addEventListener('void-download', (e) => {
          if ((window as any).__cancel) e.preventDefault();
        });
      }
    });
    const here = page.url();
    await page.getByRole('button', { name: 'View image: Settings page' }).click();
    await opened(page, 'a');
    await events(page);
    // The image: cancelled, the page stays and the lightbox stays open.
    await page.getByRole('link', { name: 'Download image' }).click();
    await page.keyboard.press('ArrowRight');
    await expect(viewer(page, 'a').locator('#doc-content')).toBeVisible();
    // Browsed to the document: the event is the document's, not the image's the lightbox belongs to.
    await page.getByRole('link', { name: 'Download', exact: true }).click();
    await settle(page);
    expect(await events(page)).toEqual(['a download /files/image.png', 'a hide browse', 'doc show browse', 'doc download /files/image.png']);
    expect(page.url()).toBe(here);
    await expect(page.locator('#a')).toHaveAttribute('open', '');
    // Left alone, the browser follows the link as before.
    await page.evaluate(() => ((window as any).__cancel = false));
    const started = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Download', exact: true }).click();
    const download = await started;
    expect(new URL(download.url()).search).toBe('?w=10&h=10&save');
    expect(await events(page)).toEqual(['doc download /files/image.png']);
    // The two cancelled presses downloaded nothing: the one download is the last press's.
    expect(downloads).toEqual([download.url()]);
    expect(page.url()).toBe(here);
    await expect(page.locator('#a')).toHaveAttribute('open', '');
  });

  test('a canvas with drawn pixels and a div with the application\'s state survive being shown, browsed past and hidden, in every engine', async ({ page }) => {
    await page.evaluate(() => {
      const canvas = document.getElementById('canvas') as HTMLCanvasElement;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = 'rgb(255, 0, 0)';
      ctx.fillRect(0, 0, 64, 64);
      const pages = document.getElementById('pages')!;
      (pages as any).__app = { page: 3 };
      for (let i = 1; i <= 3; i++) pages.append(Object.assign(document.createElement('p'), { textContent: `Rendered page ${i}` }));
      Object.assign(window, { __canvas: canvas, __pages: pages });
    });
    const kept = () =>
      page.evaluate(() => {
        const canvas = document.getElementById('canvas') as HTMLCanvasElement;
        const pages = document.getElementById('pages')!;
        return {
          canvas: canvas === (window as any).__canvas,
          pixel: Array.from(canvas.getContext('2d')!.getImageData(32, 32, 1, 1).data).join(','),
          pages: pages === (window as any).__pages,
          state: (pages as any).__app?.page,
          text: pages.textContent,
        };
      });
    const expected = { canvas: true, pixel: '255,0,0,255', pages: true, state: 3, text: 'Rendered page 1Rendered page 2Rendered page 3' };
    // Opened from the image, browsed through both and back, closed.
    await page.getByRole('button', { name: 'View image: Scan' }).click();
    await opened(page, 'c-img');
    await page.keyboard.press('ArrowRight');
    await expect(viewer(page, 'c-img').locator('#canvas')).toBeVisible();
    expect(await kept()).toEqual(expected);
    await page.keyboard.press('ArrowRight');
    await expect(viewer(page, 'c-img').locator('#pages')).toBeVisible();
    await expect(page.locator('#canvas')).toBeHidden();
    expect(await kept()).toEqual(expected);
    await page.keyboard.press('ArrowLeft');
    await expect(viewer(page, 'c-img').locator('#canvas')).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(viewer(page, 'c-img').locator('.void-lightbox-viewer-stage > img')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await settle(page);
    expect(await kept()).toEqual(expected);
    await expect(page.locator('#c-canvas > #c-canvas-content > #canvas')).toHaveCount(1);
    await expect(page.locator('#c-div > #c-div-content > #pages')).toHaveCount(1);
    // Opened from the canvas's own trigger, browsed to the div, closed there.
    await page.locator('#c-canvas-open').click();
    await opened(page, 'c-canvas');
    await expect(viewer(page, 'c-canvas').locator('#canvas')).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(viewer(page, 'c-canvas').locator('#pages')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await settle(page);
    expect(await kept()).toEqual(expected);
  });

  test('content left empty until it is shown is filled late, after browsing to it, and shown', async ({ page }) => {
    await page.evaluate(() => {
      // As a renderer loaded on demand does: the content is written a while after void-show.
      document.getElementById('c-late')!.addEventListener('void-show', () => {
        setTimeout(() => {
          const content = document.getElementById('c-late-content')!;
          if (!content.firstChild) content.append(Object.assign(document.createElement('div'), { id: 'late-doc', textContent: 'Loaded on demand' }));
        }, 50);
      });
    });
    await page.locator('#c-canvas-open').click();
    await opened(page, 'c-canvas');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.locator('.void-lightbox-viewer-status')).toHaveText('4 of 4, Filled late');
    await expect(page.locator('#c-late-content')).toHaveAttribute('active', '');
    await expect(viewer(page, 'c-canvas').locator('.void-lightbox-viewer-content > #c-late-content > #late-doc')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveAccessibleName('Filled late');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('.void-lightbox-viewer-status')).toHaveText('3 of 4, Rendered pages');
    await expect(page.locator('#c-div-content')).toHaveAttribute('active', '');
    await expect(page.locator('#late-doc')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await settle(page);
    await expect(page.locator('#c-late > #c-late-content > #late-doc')).toHaveCount(1);
    await expect(page.locator('#c-late-content')).not.toHaveAttribute('active');
  });

  test('opened from code it fires the same signals, and an element of the group removed while on show sends it back', async ({ page }) => {
    await page.evaluate(() => ((document.getElementById('doc') as any).open = true));
    await opened(page, 'doc');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#wide-content')).toHaveAttribute('active', '');
    await page.evaluate(() => document.getElementById('wide')!.remove());
    await expect(viewer(page, 'doc').locator('#doc-content')).toBeVisible();
    await expect(page.locator('.void-lightbox-viewer-count')).toHaveText('2 / 3');
    await page.evaluate(() => ((document.getElementById('doc') as any).open = false));
    await expect(dialog(page)).toBeHidden();
    const said = await events(page);
    expect(said.slice(0, 4)).toEqual(['doc open api', 'doc show api', 'doc hide browse', 'wide show browse']);
    expect(said.slice(-2)).toEqual(['doc close api', 'doc hide api']);
  });

  test('focus returns to the trigger after browsing, and Tab stays in the lightbox', async ({ page }) => {
    await page.locator('#doc-open').click();
    await opened(page, 'doc');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      // Inside the lightbox, or out to the browser's own interface; never on the page behind it.
      expect(await page.evaluate(() => { const el = document.activeElement; return !el || el === document.body || !!el.closest('.void-lightbox-viewer'); })).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('#doc-open')).toBeFocused();
    expect(await focusedId(page)).toBe('doc-open');
  });

  for (const from of ['doc', 'a']) {
    test(`a focused button the application removes from the caption leaves the keys working, opened from ${from === 'doc' ? 'the element itself' : 'another of its gallery'}`, async ({ page }) => {
      await page.evaluate((id) => ((document.getElementById(id) as any).open = true), from);
      await opened(page, from);
      if (from === 'a') await page.keyboard.press('ArrowRight');
      const count = page.locator(`#${from} .void-lightbox-viewer-count`);
      await expect(count).toHaveText('2 / 4');
      await page.locator('#doc-like').focus();
      await expect(page.locator('#doc-like')).toBeFocused();
      await page.evaluate(() => document.getElementById('doc-like')!.remove());
      await expect(page.getByRole('button', { name: 'Close' })).toBeFocused();
      await expect(viewer(page, from)).toBeVisible();
      await page.keyboard.press('ArrowRight');
      await expect(count).toHaveText('3 / 4');
      await page.keyboard.press('ArrowLeft');
      await expect(count).toHaveText('2 / 4');
      await page.keyboard.press('Escape');
      await expect(dialog(page)).toBeHidden();
    });
  }

  test('a focused field the application removes from the content gives the focus to Close; removing anything else leaves it alone', async ({ page }) => {
    await page.locator('#wide-open').click();
    await opened(page, 'wide');
    await page.locator('#wide-input').focus();
    await page.evaluate(() => document.getElementById('wide-scroll')!.remove());
    await settle(page);
    await expect(page.locator('#wide-input')).toBeFocused();
    await page.evaluate(() => document.getElementById('wide-input')!.remove());
    await expect(page.getByRole('button', { name: 'Close' })).toBeFocused();
  });
});

for (const engine of ['turbo', 'morphdom', 'alpine'] as const) {
  test.describe(`${engine} morph while a lightbox is open`, () => {
    const markup = (o: { n?: number; extra?: boolean } = {}) => `
      <p>Messages ${o.n ?? 1}</p>
      <void-image id="one" lightbox-group="g">
        <img src="/files/image.png?w=300&amp;h=200" width="300" height="200" alt="one">
        <void-image-header>Sender ${o.n ?? 1}</void-image-header>
      </void-image>
      <void-lightbox id="doc" lightbox-group="g" label="report.pdf">
        <void-lightbox-trigger><button type="button" id="doc-open">report.pdf</button></void-lightbox-trigger>
        <void-lightbox-header>Grace ${o.n ?? 1} <a href="#x" class="link">Profile</a></void-lightbox-header>
        <void-lightbox-content><iframe id="frame" title="report" srcdoc="<p>Page 1 of the report.</p>"></iframe></void-lightbox-content>
        <void-lightbox-caption>Caption ${o.n ?? 1}</void-lightbox-caption>
      </void-lightbox>
      ${o.extra ? '<p>New message</p>' : ''}`;
    const morph = (page: Page, html: string) => page.evaluate((h) => (window as any).__morph.morph(h), html);

    for (const from of ['one', 'doc'] as const) {
      test(`keeps the lightbox, the content on show, its iframe and the focus; opened from ${from}`, async ({ page }) => {
        await load(page, `/morph-${engine}`);
        await page.evaluate((h) => (window as any).__morph.render(h), markup());
        await settle(page);
        await page.evaluate(() => {
          (window as any).__loads = 0;
          document.getElementById('frame')!.addEventListener('load', () => (window as any).__loads++);
        });
        await expect.poll(() => page.evaluate(() => (document.getElementById('frame') as HTMLIFrameElement).contentDocument?.body?.textContent ?? '')).toContain('Page 1');
        await page.evaluate(() => (((document.getElementById('frame') as HTMLIFrameElement).contentWindow as any).__mark = 'kept'));
        await page.evaluate((id) => ((document.getElementById(id) as any).open = true), from);
        await opened(page, from);
        if (from === 'one') await page.keyboard.press('ArrowRight');
        const d = viewer(page, from);
        await expect(d.locator('#frame')).toBeVisible();
        await d.locator('.link').focus();
        await morph(page, markup({ extra: true }));
        await morph(page, markup({ n: 2, extra: true }));
        await expect(d.locator('void-lightbox-header')).toContainText('Grace 2');
        await expect(d.locator('void-lightbox-caption')).toContainText('Caption 2');
        await expect(d.locator('#frame')).toBeVisible();
        await expect(d.locator('void-lightbox-content')).toHaveAttribute('active', '');
        await expect(d.locator('.link')).toBeFocused();
        expect(await page.evaluate((id) => document.getElementById(id)!.hasAttribute('open'), from)).toBe(true);
        if (await hasMoveBefore(page)) {
          expect(await frameKept(page)).toBe(true);
          expect(await page.evaluate(() => (window as any).__loads)).toBe(0);
        }
        await page.keyboard.press('Escape');
        await expect(d).toBeHidden();
        await settle(page);
        await expect(page.locator('#doc > void-lightbox-content > #frame')).toHaveCount(1);
        await expect(page.locator('#doc > void-lightbox-content')).not.toHaveAttribute('active');
        await expect(page.locator('#frame')).toBeHidden();
      });
    }
  });
}
