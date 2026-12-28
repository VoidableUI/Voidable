// SPDX-License-Identifier: MIT
//
// void-checkbox and void-radio carry a visually hidden, absolutely positioned native input. The
// host must be its containing block: otherwise the input belongs to an outer scroller, stays
// behind when the list around the control scrolls, stretches that outer scroller, and drags it
// along when the browser scrolls to the input (reporting a missing required value). The page is
// an unpositioned scrolling list inside a dialog that scrolls as well.
import { test, expect, load, settle, openAndSettle, focusedId, type Page } from '../helpers/test';

const KINDS = ['check', 'radio', 'switch'] as const;

async function open(page: Page): Promise<void> {
  await load(page, '/hidden-input-scroll');
  // A coarse pointer positions the hosts for another reason, which would hide the defect.
  expect(await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches)).toBe(false);
  await openAndSettle(page.locator('#open'), page.locator('#list'));
  await settle(page);
  // Both scroll: the list, and the dialog around it.
  for (const scroller of [page.locator('#list'), dialogBody(page)]) {
    expect(await scroller.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(40);
  }
}

/** Scrolls the list alone until `id` is in the middle of it. */
async function scrollListTo(page: Page, id: string): Promise<void> {
  await page.evaluate((target) => {
    const list = document.getElementById('list')!;
    const el = document.getElementById(target)!;
    list.scrollTop += el.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 2;
  }, id);
}

/** The dialog's scroller: its body, between the title and the actions. */
const dialogBody = (page: Page) => page.locator('#dlg void-dialog-body');
const surface = (page: Page) => page.locator('#dlg').locator('[part~="surface"]');

/** How far the dialog is scrolled. The surface around the body never is: an input that escaped would drag it. */
async function dialogScroll(page: Page): Promise<number> {
  expect(await surface(page).evaluate((el) => el.scrollTop)).toBe(0);
  return dialogBody(page).evaluate((el) => el.scrollTop);
}

/** Ids of the controls that are on. */
const checked = (page: Page) =>
  page.evaluate(() => Array.from(document.querySelectorAll('#list [checked]'), (el) => el.id));

/** Ids of the hosts whose native input lies outside them (by more than a rounding error). */
const strays = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('#list input'))
      .filter((input) => {
        const i = input.getBoundingClientRect();
        const h = input.parentElement!.getBoundingClientRect();
        return i.top < h.top - 0.5 || i.bottom > h.bottom + 0.5 || i.left < h.left - 0.5 || i.right > h.right + 0.5;
      })
      .map((input) => input.parentElement!.id),
  );

test('the native input stays inside its control when the list scrolls', async ({ page }) => {
  await open(page);
  expect(await page.locator('#list input').count()).toBe(60);
  expect(await strays(page)).toEqual([]);
  await scrollListTo(page, 'radio-15');
  expect(await page.locator('#list').evaluate((el) => el.scrollTop)).toBeGreaterThan(500);
  expect(await strays(page)).toEqual([]);
});

test('rows scrolled out of the list do not stretch the dialog', async ({ page }) => {
  await open(page);
  const heights = async () => [
    await dialogBody(page).evaluate((el) => el.scrollHeight),
    await surface(page).evaluate((el) => el.scrollHeight),
  ];
  const before = await heights();
  await page.locator('#list').evaluate((el) => el.replaceChildren());
  expect(before).toEqual(await heights());
});

// The jump the next tests look for shows in WebKit in about one run in twenty, so its cause is checked
// as well: a modal that animates the opacity of its panel or backdrop as it opens, which makes WebKit
// lose the position of a scroller inside that is scrolled meanwhile. It still has to fade in.
const MODALS = [
  { tag: 'void-dialog', path: '/overlays', host: '#dlg' },
  { tag: 'void-drawer', path: '/overlays', host: '#drw' },
  // Its caption, with a list that scrolls in it, jumped in about one run in four (scrolled late in the fade).
  { tag: 'void-lightbox', path: '/lightbox', host: '#solo' },
] as const;
for (const { tag, path, host } of MODALS) {
  test(`${tag}: WebKit fades it in without animating opacity`, async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'only WebKit loses the scroll position');
    await load(page, path);
    await page.evaluate(() => document.documentElement.style.setProperty('--void-anim-scale', '2'));
    const frames = await page.locator(host).evaluate(async (node) => {
      const el = node as HTMLElement & { open: boolean; updateComplete: Promise<unknown> };
      el.open = true;
      await el.updateComplete;
      const surface = (el.shadowRoot ?? el).querySelector('dialog')!;
      const out: { panel: string; backdrop: string; look: string }[] = [];
      do {
        await new Promise((r) => requestAnimationFrame(r));
        const cs = getComputedStyle(surface);
        const bd = getComputedStyle(surface, '::backdrop');
        out.push({ panel: cs.opacity, backdrop: bd.opacity, look: `${cs.filter} ${cs.translate} ${bd.backgroundColor}` });
      } while (out.length < 4 || surface.getAnimations().length);
      return out;
    });
    // It moves, and neither opacity does.
    expect(new Set(frames.map((f) => f.look)).size).toBeGreaterThan(1);
    expect(frames.filter((f) => f.panel !== '1' || f.backdrop !== '1')).toEqual([]);
  });
}

for (const kind of KINDS) {
  test(`${kind}: a click and Space act on the right row and leave the dialog where it is`, async ({ page }) => {
    await open(page);
    // The dialog is scrolled a little as well, so a jump in either direction shows.
    await dialogBody(page).evaluate((el) => { el.scrollTop = 40; });
    await scrollListTo(page, `${kind}-15`);
    expect(await dialogScroll(page)).toBe(40);

    const box = (await page.locator(`#${kind}-15`).boundingBox())!;
    await page.mouse.click(box.x + 8, box.y + box.height / 2);
    await settle(page);
    expect(await checked(page)).toEqual([`${kind}-15`]);
    expect(await focusedId(page)).toBe(`${kind}-15`);
    expect(await dialogScroll(page)).toBe(40);

    await page.locator(`#${kind}-16`).evaluate((el: HTMLElement) => el.focus());
    await page.keyboard.press('Space');
    await settle(page);
    expect(await checked(page)).toEqual(kind === 'radio' ? ['radio-16'] : [`${kind}-15`, `${kind}-16`]);
    expect(await focusedId(page)).toBe(`${kind}-16`);
    expect(await dialogScroll(page)).toBe(40);
  });
}

for (const kind of ['check', 'radio'] as const) {
  test(`${kind}: reporting a missing required value scrolls the list, not the dialog`, async ({ page }) => {
    await open(page);
    await page.locator(`#${kind}-20`).evaluate((el) => {
      // A name of its own: radios that share one are all invalid, and the first of them would be reported.
      el.setAttribute('name', 'needed');
      el.setAttribute('required', '');
    });
    await settle(page);
    await page.locator('#form').evaluate((form: HTMLFormElement) => form.reportValidity());
    await expect.poll(() => focusedId(page)).toBe(`${kind}-20`);
    await settle(page);
    const [row, list] = await page.evaluate(
      (id) => [id, 'list'].map((i) => { const r = document.getElementById(i)!.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }),
      `${kind}-20`,
    );
    expect(row.top).toBeGreaterThanOrEqual(list.top - 1);
    expect(row.bottom).toBeLessThanOrEqual(list.bottom + 1);
    expect(await dialogScroll(page)).toBe(0);
  });
}
