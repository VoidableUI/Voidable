// SPDX-License-Identifier: MIT
//
// The reference pages: what is photographed, and how to put each one in the
// state it is photographed in.
//
// The markup is not here. It lives once, as plain HTML files, in
// packages/storybook/stories/reference/ (the same files Storybook's
// Reference/Screens stories and the docs theme builder's preview render).
// This registry only names the files a page is made of and what to do to the
// page after it has loaded. When a component's markup changes, change that
// HTML, not this file.
//
//   id        the directory name in a capture and the `--page` filter
//   title     the label in the gallery
//   group     a heading in the gallery: screens, sheet or overlays
//   files     reference/<name>.html, concatenated in order
//   nav       the data-nav entry to mark current in the bar (null: no bar entry), or false: no bar
//   overlay   put the bar over the first section (the page opens on a photograph)
//   smoke     part of the small subset captured when no theme or component file changed
//   setup     runs in the page after it settled, before the photograph

/** @typedef {import('@playwright/test').Page} Page */

/** Click, then wait for the overlay the click opens to have stopped moving. */
async function click(page, selector) {
  await page.locator(selector).first().click();
}

const open = (id) => async (page) => {
  await page.evaluate((i) => {
    const el = document.getElementById(i);
    // A base older than the element (shots:compare): photographed as it is.
    if (el) el.open = true;
  }, id);
};

/** Pictures that load when they come into sight: scroll to each grid, wait for its pictures, scroll back. */
async function loadLazyPictures(page) {
  // None in a base older than the component (shots:compare).
  for (const grid of await page.locator('.void-sticker-picker-grid').all()) {
    await grid.scrollIntoViewIfNeeded();
    await grid.evaluate(async (el) => {
      const images = () => [...el.querySelectorAll('img')];
      // A picture that cannot load has no width until its label takes its place.
      const pending = () => images().filter((img) => !img.complete || !img.naturalWidth);
      const end = performance.now() + 10_000;
      while (pending().length) {
        if (performance.now() > end) throw new Error(`pictures not loaded: ${pending().map((img) => img.dataset.src ?? img.src).join(', ')}`);
        await new Promise((ok) => requestAnimationFrame(ok));
      }
      await Promise.all(images().map((img) => img.decode()));
    });
  }
  await page.evaluate(() => scrollTo(0, 0));
}

/** The picture of an open lightbox, enlarged: fitted, `+` does nothing in a base that has no zoom (shots:compare). */
const enlarged = (id) => async (page) => {
  await open(id)(page);
  for (let i = 0; i < 3; i++) await page.keyboard.press('+');
};

/** @type {Array<{id:string,title:string,group:'screens'|'sheet'|'overlays',files:string[],nav?:string|null|false,overlay?:boolean,smoke?:boolean,setup?:(page:Page)=>Promise<void>}>} */
export const PAGES = [
  { id: 'overview', title: 'Dashboard: figures, table, alert', group: 'screens', files: ['overview'], nav: 'overview', smoke: true },
  { id: 'table', title: 'Queue: toolbar, selection, table, pagination', group: 'screens', files: ['table'], nav: 'table' },
  { id: 'form', title: 'Form: groups, validation error', group: 'screens', files: ['form'], nav: 'form', smoke: true },
  {
    id: 'form-dialog',
    title: 'Form with a confirmation dialog open',
    group: 'screens',
    files: ['form', 'form-dialog'],
    nav: 'form',
    setup: open('confirm-dialog'),
  },
  { id: 'settings', title: 'Settings: side list, rows with controls', group: 'screens', files: ['settings'], nav: 'settings' },
  { id: 'chat', title: 'Chat: tinted sidebar, channel bar with quiet actions, composer', group: 'screens', files: ['chat'], nav: false },
  { id: 'empty', title: 'Empty states', group: 'screens', files: ['empty'], nav: null },
  { id: 'live', title: 'Imagery: bar over a photograph, glass panel', group: 'screens', files: ['live'], nav: 'live', overlay: true },
  { id: 'sheet', title: 'Component sheet: variants, sizes, eight colours', group: 'sheet', files: ['sheet'], nav: false, smoke: true, setup: loadLazyPictures },
  { id: 'states', title: 'Interaction states: hover, focus, pressed, disabled, invalid', group: 'sheet', files: ['states'], nav: false },
  { id: 'ov-dialog', title: 'Overlay: dialog', group: 'overlays', files: ['overlays'], nav: false, setup: async (page) => click(page, '#ov-dialog-trigger') },
  { id: 'ov-drawer', title: 'Overlay: drawer', group: 'overlays', files: ['overlays'], nav: false, setup: async (page) => click(page, '#ov-drawer-trigger') },
  { id: 'ov-image', title: 'Overlay: image lightbox', group: 'overlays', files: ['lightbox'], nav: false, setup: open('ov-image') },
  { id: 'ov-image-parts', title: 'Overlay: image lightbox, gallery with header and caption', group: 'overlays', files: ['lightbox'], nav: false, setup: open('ov-image-parts') },
  { id: 'ov-image-alone', title: 'Overlay: image lightbox, one image', group: 'overlays', files: ['lightbox'], nav: false, setup: open('ov-image-alone') },
  { id: 'ov-image-tall', title: 'Overlay: image lightbox, a long screenshot in a gallery', group: 'overlays', files: ['lightbox'], nav: false, setup: open('ov-image-tall') },
  { id: 'ov-image-tall-zoom', title: 'Overlay: image lightbox, the long screenshot enlarged', group: 'overlays', files: ['lightbox'], nav: false, setup: enlarged('ov-image-tall') },
  { id: 'ov-image-zoom', title: 'Overlay: image lightbox, enlarged, with header and caption', group: 'overlays', files: ['lightbox'], nav: false, setup: enlarged('ov-image-parts') },
  { id: 'ov-image-long', title: 'Overlay: image lightbox, one image with a long caption', group: 'overlays', files: ['lightbox'], nav: false, setup: open('ov-image-long') },
  { id: 'ov-lightbox', title: 'Overlay: lightbox of a document, in a gallery with images', group: 'overlays', files: ['lightbox'], nav: false, setup: open('ov-lightbox') },
  { id: 'ov-player', title: 'Overlay: lightbox of a video', group: 'overlays', files: ['lightbox'], nav: false, setup: open('ov-player') },
  { id: 'ov-popover', title: 'Overlay: popover', group: 'overlays', files: ['overlays'], nav: false, setup: async (page) => click(page, '#ov-popover-trigger') },
  { id: 'ov-menu', title: 'Overlay: dropdown menu', group: 'overlays', files: ['overlays'], nav: false, setup: async (page) => click(page, '#ov-menu-trigger') },
  {
    id: 'ov-tooltip',
    title: 'Overlay: tooltip',
    group: 'overlays',
    files: ['overlays'],
    nav: false,
    setup: async (page) => {
      await page.evaluate(() => {
        document.getElementById('ov-tooltip').open = true;
      });
    },
  },
  { id: 'ov-select', title: 'Overlay: select', group: 'overlays', files: ['overlays'], nav: false, setup: async (page) => click(page, '#ov-select') },
  { id: 'ov-combobox', title: 'Overlay: combobox', group: 'overlays', files: ['overlays'], nav: false, setup: async (page) => click(page, '#ov-combobox input') },
  { id: 'ov-combobox-groups', title: 'Overlay: combobox with option groups', group: 'overlays', files: ['option-groups'], nav: false, setup: async (page) => {
    await page.locator('#og-combobox input').click();
    await page.keyboard.press('ArrowDown');
  } },
  { id: 'ov-multiselect-groups', title: 'Overlay: multiselect with option groups', group: 'overlays', files: ['option-groups'], nav: false, setup: async (page) => {
    await page.locator('#og-multiselect [role=combobox]').focus();
    await page.keyboard.press('ArrowDown');
  } },
  {
    id: 'ov-date',
    title: 'Overlay: date picker',
    group: 'overlays',
    files: ['overlays'],
    nav: false,
    setup: async (page) => {
      await page.evaluate(() => {
        document.getElementById('ov-date').open = true;
      });
    },
  },
  {
    id: 'ov-toast',
    title: 'Overlay: toasts',
    group: 'overlays',
    files: ['overlays'],
    nav: false,
    setup: async (page) => {
      await page.evaluate(() => {
        const { toast } = window.VoidUI;
        toast({ title: 'Pass scheduled', description: 'MRD-0412 is assigned to Kiruna 3.', color: 'success', duration: 0 });
        toast({ title: 'Link degraded', description: 'Tromsø 2 is on its backup link.', color: 'warning', duration: 0 });
        toast({ title: 'Upload failed', description: 'The file is larger than 20 MB.', color: 'error', duration: 0 });
      });
    },
  },
];

/** Looks (a theme, or a skin on the default theme) in the small subset. */
export const SMOKE_LOOKS = ['void', 'skin-loft'];
