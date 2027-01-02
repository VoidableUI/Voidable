// SPDX-License-Identifier: MIT
//
// An anchored overlay fades in once. WebKit starts the entry transition again when it ends on a surface with
// position-try fallbacks, which shows as a flicker, and gives later openings no transition at all. (Not asserted: the
// opacity of every frame. As a transition ends, WebKit can report the opacity it started from for a frame.)
import { test, expect, load, settle, type Page } from '../helpers/test';

const ITEMS = '<void-option value="a">Alpha</void-option><void-option value="b">Beta</void-option>';
const CASES: { name: string; html: string; surface: string; mode: 'anchor' | 'fixed'; exits?: false }[] = [
  { name: 'popover', surface: 'void-popover-content', mode: 'anchor', html: '<void-popover id="o"><void-popover-trigger><button>Open</button></void-popover-trigger><void-popover-content>Text</void-popover-content></void-popover>' },
  { name: 'dropdown menu', surface: 'void-dropdown-menu-content', mode: 'anchor', html: '<void-dropdown-menu id="o"><void-dropdown-menu-trigger><button>Open</button></void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item>One</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>' },
  { name: 'hover card', surface: 'void-hover-card-content', mode: 'anchor', html: '<void-hover-card id="o"><void-hover-card-trigger><a href="#o">Open</a></void-hover-card-trigger><void-hover-card-content>Text</void-hover-card-content></void-hover-card>' },
  { name: 'tooltip', surface: 'void-tooltip-content', mode: 'anchor', html: '<void-tooltip id="o"><void-tooltip-trigger><button>Open</button></void-tooltip-trigger><void-tooltip-content>Text</void-tooltip-content></void-tooltip>' },
  { name: 'navigation menu', surface: 'void-nav-menu-content', mode: 'anchor', html: '<void-nav-menu aria-label="Site"><void-nav-menu-item id="o"><void-nav-menu-trigger><button>Open</button></void-nav-menu-trigger><void-nav-menu-content><a href="#a">One</a></void-nav-menu-content></void-nav-menu-item></void-nav-menu>' },
  { name: 'combobox', surface: 'void-combobox-content', mode: 'anchor', html: `<void-combobox id="o" aria-label="Pick"><void-combobox-content>${ITEMS}</void-combobox-content></void-combobox>` },
  { name: 'multiselect', surface: 'void-multiselect-content', mode: 'anchor', html: `<void-multiselect id="o" aria-label="Pick"><void-multiselect-content>${ITEMS}</void-multiselect-content></void-multiselect>` },
  // Its calendar is removed as it closes.
  { name: 'time picker', surface: '.void-time-picker-list', mode: 'anchor', exits: false, html: '<void-time-picker id="o" aria-label="Time"></void-time-picker>' },
  { name: 'date picker', surface: '.void-date-picker-dropdown', mode: 'anchor', exits: false, html: '<void-date-picker id="o" aria-label="Day"></void-date-picker>' },
  // Opens on keyboard focus of the link, and is removed as it closes.
  { name: 'whole name of a file chip', surface: '.void-file-chip-whole-name', mode: 'anchor', exits: false, html: `<void-file-chip id="o" name="${'a-long-name-'.repeat(8)}.pdf" href="#f"></void-file-chip>` },
  { name: 'whole text of a tag', surface: '.void-tag-whole-name', mode: 'anchor', exits: false, html: `<void-tag id="o" color="auto"><a href="#f">${'a-long-name-'.repeat(8)}</a></void-tag>` },
  // The same, on focus of a link of the rail.
  { name: 'name in a collapsed sidebar', surface: '.void-sidebar-name', mode: 'anchor', exits: false, html: '<void-sidebar id="o" collapsed><void-nav-links><a href="#f"><svg width="16" height="16" aria-hidden="true"></svg>Overview</a></void-nav-links></void-sidebar>' },
  { name: 'compose suggestions', surface: 'void-compose-input-suggestions', mode: 'fixed', html: `<void-compose-input id="o" aria-label="Message"><void-compose-input-suggestions>${ITEMS}</void-compose-input-suggestions></void-compose-input>` },
];

/** Opens `#o`, waits until its surface has been still for a while, and closes it again. */
const open = (page: Page, surface: string) =>
  page.evaluate(async (selector) => {
    const host = document.getElementById('o') as HTMLElement & { open: boolean };
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const find = () => host.querySelector<HTMLElement>(selector);
    const shown = () => !!find()?.matches(':popover-open');
    const runs = { opening: 0, closing: 0 };
    const count = (e: TransitionEvent) => {
      if (e.target === find() && e.propertyName === 'opacity') runs[shown() ? 'opening' : 'closing']++;
    };
    document.addEventListener('transitionrun', count);
    if ('open' in host) host.open = true;
    else {
      const link = (host as HTMLElement).querySelector('a')!;
      link.blur();
      link.focus();
    }
    // Still for a few frames, so that an entry played a second time is seen.
    for (let quiet = 0, end = performance.now() + 5000; quiet < 10 && performance.now() < end; await frame()) {
      quiet = shown() && !find()!.getAnimations().length ? quiet + 1 : 0;
    }
    const { opacity } = getComputedStyle(find()!);
    const mode = find()!.dataset.voidPosition;
    // Closed by other code: the exit does not depend on who closes it. Painted closed before the next opening.
    find()!.hidePopover();
    for (let quiet = 0; quiet < 3; await frame()) quiet = shown() || host.open || find()?.getAnimations().length ? 0 : quiet + 1;
    document.removeEventListener('transitionrun', count);
    return { entries: runs.opening, exits: runs.closing, opacity, mode };
  }, surface);

for (const c of CASES) {
  for (const flipped of [false, true]) {
    test(`${c.name}: the entry transition plays once${flipped ? ', flipped at the edge of the window' : ''}`, async ({ page, browserName }) => {
      await load(page, '/blank');
      await page.evaluate(
        ({ html, flipped }) => {
          document.getElementById('root')!.innerHTML = `<div style="position: fixed; left: 300px; width: 240px; ${flipped ? 'bottom: 4px' : 'top: 300px'}">${html}</div>`;
        },
        { html: c.html, flipped },
      );
      await settle(page);
      // Focus from a script counts as keyboard focus after a key press.
      await page.keyboard.press('Shift');
      // Firefox and WebKit take a closed popover away at once, whatever its transition.
      const once = { entries: 1, exits: browserName === 'chromium' && c.exits !== false ? 1 : 0, opacity: '1', mode: c.mode };
      expect([await open(page, c.surface), await open(page, c.surface), await open(page, c.surface)]).toEqual([once, once, once]);
    });
  }
}
