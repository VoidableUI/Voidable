// SPDX-License-Identifier: MIT
//
// Every control looks different in every state it can have. Each is photographed at rest and in the state, in the
// same place, and the test fails when the two pictures are the same.
//
// The visual review compares a picture with the previous one, so a state that was never drawn passes there for ever.
//
// The controls and their states come from the Custom Elements Manifest (reference/controls.js), so a new one is
// tested without an entry here. A state that is not drawn on purpose is in NOT_DRAWN with the reason; one that is
// missing by mistake is in DEFECTS. An entry whose state is drawn after all fails the test, so neither list goes stale.
import type { LaunchOptions } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { COVERING, STATE_PAGES, controlsOf, statesPage } from '../../../packages/storybook/stories/reference/controls.js';
import { hydrate } from '../../../packages/storybook/stories/reference/hydrate.js';
import { expect, load, settle, test as base, type Page } from '../helpers/test';
import { LAUNCH_ARGS } from '../shots/browser.mjs';
import { diffImages } from '../shots/diff.mjs';
import { DETERMINISM_CSS } from '../shots/lib.mjs';
import { PAGES } from '../shots/pages.mjs';

const manifest = JSON.parse(readFileSync(fileURLToPath(new URL('../../../packages/ui/dist/custom-elements.json', import.meta.url)), 'utf8'));

// Chromium draws as it does in the visual review: without these, the dots of a dotted line move from paint to paint.
const test = base.extend<object, { launchOptions: LaunchOptions }>({
  launchOptions: [
    async ({ launchOptions, browserName }, use) => {
      await use(browserName === 'chromium' ? { ...launchOptions, args: [...(launchOptions.args ?? []), ...LAUNCH_ARGS] } : launchOptions);
    },
    { scope: 'worker' },
  ],
});

const FIELDSET = 'not a form control: a disabled fieldset does not disable it';
const CLOSED = 'takes focus only while open, and then a control inside it has the focus';

const NOT_DRAWN: Record<string, string> = {
  'void-collapsible fieldset': FIELDSET,
  'void-dropdown-menu-item fieldset': FIELDSET,
  'void-list-item fieldset': FIELDSET,
  'void-menu-item fieldset': FIELDSET,
  'void-nav-menu-item fieldset': FIELDSET,
  'void-splitter fieldset': FIELDSET,
  'void-tabs-trigger fieldset': FIELDSET,
  'void-tree-item fieldset': FIELDSET,
  'void-dialog focus': CLOSED,
  'void-drawer focus': CLOSED,
  'void-option focus': 'never has focus: the field keeps it and points at the option with aria-activedescendant',
  'void-list-detail open': 'chooses which side a narrow screen shows; a wide one shows both',
  'void-compose-input-suggestions loading': 'the application writes what a loading list holds; the theme only keeps an empty one from collapsing',
};

const ERROR = 'only the message of the void-field turns red, not the control';
const DEFECTS: Record<string, string> = {
  'void-checkbox invalid': 'no rule for the invalid state in checkbox.css',
  'void-checkbox error': ERROR,
  'void-checkbox-group error': ERROR,
  'void-radio invalid': 'no rule for the invalid state in radio.css',
  'void-radio error': ERROR,
  'void-radio-group error': ERROR,
  'void-switch error': ERROR,
  'void-slider error': ERROR,
  'void-segmented-control error': ERROR,
  'void-toggle-group error': ERROR,
  'void-calendar error': ERROR,
  'void-table error': ERROR,
  'void-nav-menu-item open': 'inserted as markup, an open item calls its next sibling before that is upgraded: _close is not a function',
  'void-menu focus': 'a menu that is open from the start has no tab stop: Tab goes past it',
  'void-editable error': ERROR,
};

/** The same, for one engine only. */
const ENGINE_DEFECTS: Record<string, Record<string, string>> = {
  firefox: { 'void-player focus': 'the native video is the first stop, and the frame of the player cuts off its focus ring' },
  webkit: { 'void-player focus': 'the native video is the first stop, and WebKit paints no focus ring on it' },
};

/** Fewer changed pixels than this (beyond the tolerance of the visual review) is not a state anyone sees. */
const VISIBLE = 12;

type Box = { x: number; y: number; width: number; height: number };
const STAGE: Box = { x: 0, y: 0, width: 640, height: 480 };
/** What opens can be anywhere: a drawer is at the edge. */
const VIEWPORT: Box = { x: 0, y: 0, width: 1280, height: 800 };

/** What the reference pages run after their markup: here for the text a state needs typed. */
const HYDRATE = `(${hydrate})()`;

async function mount(page: Page, markup: string): Promise<void> {
  await page.evaluate(
    ({ html, css }) => {
      document.body.innerHTML = `<style>${css}</style><button id="before" style="position: fixed; inset-block-end: 0">Before</button><main style="box-sizing: border-box; inline-size: 420px; padding: 24px">${html}</main>`;
    },
    { html: markup, css: DETERMINISM_CSS },
  );
  await settle(page);
  if (markup.includes('data-typed')) {
    await page.evaluate(HYDRATE);
    await settle(page);
  }
}

const photograph = (page: Page, clip: Box) => page.screenshot({ clip, animations: 'disabled', caret: 'hide' });

/** The boxes of the elements that match, cut to the stage; none for one that is not drawn. */
const boxes = (page: Page, selector: string): Promise<Box[]> =>
  page.locator(selector).evaluateAll((els, stage) => {
    return els.map((el) => el.getBoundingClientRect()).filter((r) => r.width >= 4 && r.height >= 4 && r.right < stage.width && r.bottom < stage.height).map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height }));
  }, STAGE);

const holdsFocus = (page: Page, tag: string): Promise<boolean> =>
  page.evaluate((t) => {
    const active = document.activeElement as HTMLInputElement | null;
    // Tab selects the text of a field: the selection is not the focus indicator.
    if (active && typeof active.selectionStart === 'number') active.setSelectionRange(active.value.length, active.value.length);
    return !!document.querySelector(`main ${t}`)?.contains(active);
  }, tag);

/** Moves focus into the control with the keyboard. False when it takes no focus. */
async function focusByKeyboard(page: Page, tag: string, markup: string): Promise<boolean> {
  await page.locator('#before').focus();
  await page.keyboard.press('Tab');
  await settle(page);
  if (await holdsFocus(page, tag)) return true;
  // Tab does not go to the items of a menu: End and Home do, once one of them has the focus.
  await mount(page, markup);
  await page.locator(`main ${tag}`).first().focus({ timeout: 1000 }).catch(() => {});
  if (!(await holdsFocus(page, tag))) return false;
  for (const key of ['End', 'Home']) await page.keyboard.press(key);
  await settle(page);
  return holdsFocus(page, tag);
}

const CONTROLS = controlsOf(manifest);
/** The controls that can be disabled themselves: inside a disabled group, each of them has to look it. A tree item does not disable the ones under it. */
const ITEMS = CONTROLS.filter((c) => c.states.some((s) => s.id === 'disabled')).map((c) => c.tag);

for (const { tag, markup, states } of CONTROLS) {
  test(`${tag} looks different in every state`, async ({ page, pageErrors, browserName }, testInfo) => {
    await load(page, '/blank');
    const seen = new Map<string, Buffer>();
    /** The names of what looks the same as at rest, for one state. */
    const unchanged = async (state: (typeof states)[number]): Promise<string[]> => {
      const rest = state.rest ?? markup;
      await mount(page, rest);
      const own = (await boxes(page, `main ${tag}`))[0];
      // Only its own box counts where something beside it changes too: the message under an invalid control, the
      // trigger of a menu whose item is disabled.
      const clip = (['disabled', 'fieldset', 'invalid'].includes(state.id) || (state.id === 'error' && state.rest)) && own ? own : state.id === 'open' ? VIEWPORT : STAGE;
      const key = `${rest} ${JSON.stringify(clip)}`;
      const before = seen.get(key) ?? (await photograph(page, clip));
      seen.set(key, before);
      const items = ['disabled', 'fieldset'].includes(state.id) ? await boxes(page, ITEMS.filter((t) => t !== tag).map((t) => `main ${tag} ${t}`).join()) : [];
      const itemsBefore: Buffer[] = [];
      for (const box of items) itemsBefore.push(await photograph(page, box));

      if (state.id === 'focus') {
        if (!(await focusByKeyboard(page, tag, state.markup))) return ['focus (it takes none)'];
      } else await mount(page, state.markup);
      const out: string[] = [];
      const compare = async (name: string, a: Buffer, box: Box) => {
        const b = await photograph(page, box);
        if ((await diffImages(a, b, null)).changed >= VISIBLE) return;
        out.push(name);
        await testInfo.attach(name, { body: b, contentType: 'image/png' });
      };
      await compare(state.id, before, clip);
      for (const [i, box] of items.entries()) await compare(`${state.id}, item ${i + 1}`, itemsBefore[i], box);
      // An error on the way is a fault of this state, and is reported as one.
      out.push(...pageErrors.splice(0));
      return out;
    };

    for (const state of states) {
      const name = `${tag} ${state.id}`;
      const known = NOT_DRAWN[name] ?? DEFECTS[name] ?? ENGINE_DEFECTS[browserName]?.[name];
      const missing = await unchanged(state);
      if (known) expect.soft(missing, `${name} is drawn now: remove its entry from this file`).not.toEqual([]);
      else expect.soft(missing, `${name} looks the same as at rest`).toEqual([]);
    }
  });
}

// Reduced motion, as in the visual review: an endless animation stands still in a look of its own.
test.use({ contextOptions: { reducedMotion: 'reduce' } });

test('a new control is covered without an entry', () => {
  const attributes = [{ name: 'disabled' }, { name: 'value', type: { text: 'string' } }];
  const [control] = controlsOf({ modules: [{ declarations: [{ tagName: 'void-new', attributes, mixins: [{ name: 'NativeFormControl' }] }] }] });
  expect(control.states.map((s) => s.id)).toEqual(['disabled', 'fieldset', 'error', 'focus']);
  expect(control.states[0].markup).toBe('<void-new aria-label="new" disabled>new</void-new>');
});

test('the reference pages show every state of every control', () => {
  const shown = Object.keys(STATE_PAGES).map((group) => statesPage(manifest, group)).join('');
  const missing = CONTROLS.flatMap((c) => c.states.map((s) => `${c.tag} ${s.id}`)).filter((name) => !shown.includes(`data-state="${name}"`));
  // A dialog covers the page, so it is open on a page of its own; closed, it draws nothing that could have focus.
  const elsewhere = Object.keys(COVERING).map((tag) => `${tag} open`);
  expect(missing.sort()).toEqual([...elsewhere, 'void-dialog focus', 'void-drawer focus'].sort());
  expect(Object.values(COVERING).filter((id) => !PAGES.some((p) => p.id === id))).toEqual([]);
  expect(Object.keys(STATE_PAGES).filter((group) => !PAGES.some((p) => p.states === group))).toEqual([]);
});

test('every entry names a control and a state it has', () => {
  const all = new Set(CONTROLS.flatMap((c) => c.states.map((s) => `${c.tag} ${s.id}`)));
  expect([...Object.keys(NOT_DRAWN), ...Object.keys(DEFECTS), ...Object.values(ENGINE_DEFECTS).flatMap(Object.keys)].filter((name) => !all.has(name))).toEqual([]);
});
