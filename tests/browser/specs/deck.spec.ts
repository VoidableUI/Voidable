// SPDX-License-Identifier: MIT
//
// <void-deck> and <void-deck-item>: one item shown at a time, directional transitions between them, in real engines.
// Visibility and inertness of the items, no void-change for a value the application sets, non-linear jumps, the direction override, a value changed in
// the middle of a transition, autofocus without scrolling, keys left alone, right to left, and the instant cut under
// reduced motion and data-anim-speed="off".
import { test, expect, load, settle, type Page } from '../helpers/test';

const DECK = `
<void-deck id="deck" value="a" style="max-inline-size: 24rem;">
  <void-deck-item name="a"><h2>A</h2><input id="a-input" aria-label="First"></void-deck-item>
  <void-deck-item name="b"><h2>B</h2><input id="b-input" aria-label="Second" autofocus></void-deck-item>
  <void-deck-item name="c"><h2>C</h2><p>Third</p></void-deck-item>
  <void-deck-item name="d"><h2>D</h2><p>Fourth</p></void-deck-item>
</void-deck>`;

async function mount(page: Page, html = DECK): Promise<void> {
  await page.evaluate((markup) => {
    (document.querySelector('main') ?? document.body).innerHTML = markup;
  }, html);
  await settle(page);
}

/** Sets the deck's value and waits for its update (not for the transition). */
async function go(page: Page, value: string, selector = '#deck'): Promise<void> {
  await page.evaluate(async ([sel, v]) => {
    const deck = document.querySelector(sel) as HTMLElement & { value: string; updateComplete: Promise<unknown> };
    deck.value = v;
    await deck.updateComplete;
  }, [selector, value] as const);
}

/** Waits until no item of the deck is moving. */
async function settled(page: Page, selector = '#deck'): Promise<void> {
  await expect.poll(() => page.evaluate((sel) => document.querySelectorAll(`${sel} > void-deck-item[motion]`).length, selector)).toBe(0);
}

/** The state of each item: name, hidden, inert, aria-hidden, active, motion. */
const states = (page: Page, selector = '#deck') =>
  page.evaluate((sel) =>
    Array.from(document.querySelectorAll<HTMLElement>(`${sel} > void-deck-item`)).map((i) => ({
      name: i.getAttribute('name'),
      hidden: i.hidden,
      inert: i.inert,
      ariaHidden: i.getAttribute('aria-hidden'),
      active: i.hasAttribute('active'),
      motion: i.getAttribute('motion'),
    })), selector);

async function expectOnly(page: Page, name: string, selector = '#deck'): Promise<void> {
  for (const s of await states(page, selector)) {
    if (s.name === name) expect(s, `item ${s.name}`).toMatchObject({ hidden: false, inert: false, ariaHidden: null, active: true, motion: null });
    else expect(s, `item ${s.name}`).toMatchObject({ hidden: true, inert: true, ariaHidden: 'true', active: false, motion: null });
  }
  await expect(page.locator(`${selector} > void-deck-item[name="${name}"]`)).toBeVisible();
}

/** Makes transitions long enough to look at them while they run. */
const slow = (page: Page, ms = 3000) =>
  page.evaluate((d) => (document.getElementById('deck') as HTMLElement).style.setProperty('--void-duration-stage', `${d}ms`), ms);

test.beforeEach(async ({ page }) => load(page, '/blank'));

test('shows one item; the others are hidden, inert and out of the accessibility tree', async ({ page }) => {
  await mount(page);
  await expectOnly(page, 'a');
  await expect(page.getByRole('heading', { name: 'B' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'A' })).toBeVisible();
});

test('moves forward and backward without void-change, and keeps what was typed', async ({ page }) => {
  await mount(page);
  await page.evaluate(() => {
    (window as any).__changes = [];
    document.addEventListener('void-change', (e) => (window as any).__changes.push((e as CustomEvent).detail));
  });
  await page.locator('#a-input').fill('Ada');
  await go(page, 'b');
  await settled(page);
  await expectOnly(page, 'b');
  await go(page, 'a');
  await settled(page);
  await expectOnly(page, 'a');
  await expect(page.locator('#a-input')).toHaveValue('Ada');
  // The application owns value: setting it (property or attribute) is never echoed back as void-change.
  await page.evaluate(() => document.getElementById('deck')!.setAttribute('value', 'c'));
  await settled(page);
  await expectOnly(page, 'c');
  expect(await page.evaluate(() => (window as any).__changes)).toEqual([]);
});

test('jumps straight to the target without showing the items between', async ({ page }) => {
  await mount(page);
  await page.evaluate(() => {
    const shown = new Set<string>();
    (window as any).__shown = shown;
    for (const i of document.querySelectorAll('#deck > void-deck-item')) {
      // An item that comes out of hidden; the item that leaves is drawn too, but was not hidden.
      new MutationObserver((records) => {
        for (const r of records) if (r.oldValue !== null && !(i as HTMLElement).hidden) shown.add(i.getAttribute('name')!);
      }).observe(i, { attributeFilter: ['hidden'], attributeOldValue: true });
    }
  });
  await go(page, 'd');
  await settled(page);
  await go(page, 'b');
  await settled(page);
  await expectOnly(page, 'b');
  expect((await page.evaluate(() => Array.from((window as any).__shown as Set<string>))).sort()).toEqual(['b', 'd']);
});

test('direction overrides the order of the items', async ({ page }) => {
  await mount(page);
  await slow(page);
  await page.evaluate(() => document.getElementById('deck')!.setAttribute('direction', 'backward'));
  await go(page, 'c');
  expect((await states(page)).map((s) => s.motion)).toEqual(['leave-backward', null, 'enter-backward', null]);
  await page.evaluate(() => document.getElementById('deck')!.setAttribute('direction', 'forward'));
  await go(page, 'a');
  expect((await states(page)).map((s) => s.motion)).toEqual(['enter-forward', null, 'leave-forward', null]);
});

test('the item that leaves is inert and aria-hidden from the first frame, and still drawn', async ({ page }) => {
  await mount(page);
  await slow(page);
  await go(page, 'c');
  const [a, , c] = await states(page);
  expect(a).toMatchObject({ hidden: false, inert: true, ariaHidden: 'true', active: false, motion: 'leave-forward' });
  expect(c).toMatchObject({ hidden: false, inert: false, ariaHidden: null, active: true, motion: 'enter-forward' });
  await settled(page);
  await expectOnly(page, 'c');
});

for (const [label, path] of [['A -> B -> C', ['b', 'c']], ['A -> B -> A', ['b', 'a']]] as const) {
  test(`a value changed during a transition wins at once (${label})`, async ({ page }) => {
    await mount(page);
    await slow(page);
    await go(page, path[0]);
    await go(page, path[1]);
    const now = await states(page);
    const visible = now.filter((s) => !s.hidden);
    expect(visible.length).toBeLessThanOrEqual(2);
    const target = now.find((s) => s.name === path[1])!;
    expect(target).toMatchObject({ hidden: false, inert: false, active: true });
    expect(now.filter((s) => s.active).map((s) => s.name)).toEqual([path[1]]);
    if (path[1] === 'c') expect(now.find((s) => s.name === 'a')).toMatchObject({ hidden: true, inert: true, motion: null });
    await settled(page);
    await expectOnly(page, path[1]);
    await expect(page.locator('#deck')).toHaveAttribute('value', path[1]);
  });
}

test('many changes in a row settle on the last one', async ({ page }) => {
  await mount(page);
  for (const v of ['b', 'c', 'a', 'd', 'b', 'c']) await go(page, v);
  await settled(page);
  await expectOnly(page, 'c');
});

// Page above and below the deck: the items differ in height, so with the deck at the end of the document the browser
// would clamp scrollY when the shorter one comes in, which says nothing about preventScroll.
const SPACER = '<div style="block-size: 150vh"></div>';

test('focuses [autofocus] in the item that comes in, without scrolling', async ({ page }) => {
  await page.evaluate(([markup, spacer]) => {
    document.querySelector('main')!.innerHTML = `${spacer}${markup}${spacer}`;
  }, [DECK, SPACER] as const);
  await settle(page);
  const before = await page.evaluate(() => window.scrollY);
  await go(page, 'b');
  await expect(page.locator('#b-input')).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
  await settled(page);
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
});

test('focus inside the item that leaves moves to the item that comes in when it has no [autofocus]', async ({ page }) => {
  await page.evaluate((spacer) => {
    document.querySelector('main')!.innerHTML = `${spacer}
<void-deck id="deck" value="a" style="max-inline-size: 24rem;">
  <void-deck-item name="a"><h2>A</h2><button id="to-c" type="button">Skip ahead</button></void-deck-item>
  <void-deck-item name="c"><h2>C</h2><p>Third</p></void-deck-item>
</void-deck>${spacer}`;
    document.getElementById('to-c')!.addEventListener('click', () => {
      (document.getElementById('deck') as HTMLElement & { value: string }).value = 'c';
    });
  }, SPACER);
  await settle(page);
  await page.locator('#to-c').scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  await page.locator('#to-c').click();
  const item = page.locator('#deck > void-deck-item[name="c"]');
  await expect(item).toBeFocused();
  await expect(item).toHaveAttribute('tabindex', '-1');
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
  // A pointer press moved the deck on: the item takes focus without drawing a ring.
  expect(await item.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none');
  await settled(page);
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
  await expectOnly(page, 'c');
});

test.describe('the guided flow page', () => {
  test.beforeEach(async ({ page }) => load(page, '/deck'));

  const outline = (page: Page) =>
    page.evaluate(() => {
      const el = document.activeElement!;
      const cs = getComputedStyle(el);
      return { tag: el.localName, id: el.id, visible: el.matches(':focus-visible'), ring: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 };
    });

  // The first step's control has no [autofocus] here, so the deck focuses the item.
  const keyboardStep = async (page: Page) => {
    await page.locator('#just-me').evaluate((el) => el.removeAttribute('autofocus'));
    await page.locator('#next button, #next').last().focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#flow > void-deck-item[name="size"]')).toBeFocused();
    await settled(page, '#flow');
  };

  test('DeckItemHasNoFocusRing: after a keyboard step the ring is on the first control, not on the screen', async ({ page, browserName }) => {
    await keyboardStep(page);
    expect(await outline(page)).toMatchObject({ tag: 'void-deck-item', ring: false });
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
    await expect(page.locator('#just-me')).toBeFocused();
    expect(await outline(page)).toMatchObject({ visible: true, ring: true });
  });

  test('DeckItemHasNoFocusRing: an item the application puts in the Tab order keeps its ring', async ({ page }) => {
    await page.locator('#flow > void-deck-item[name="size"]').evaluate((el) => el.setAttribute('tabindex', '0'));
    await keyboardStep(page);
    expect(await outline(page)).toMatchObject({ tag: 'void-deck-item', visible: true, ring: true });
  });

  test('a single-choice click moves on and lands the focus on the next item', async ({ page }) => {
    await page.locator('#name-input input').fill('Ada');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.locator('#just-me')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#plan-note')).toBeFocused();
    await settled(page, '#flow');
    await expectOnly(page, 'plan', '#flow');
  });

  test('leaves arrow keys to the controls inside', async ({ page }) => {
    await page.locator('#name-input input').fill('Ad');
    await page.locator('#name-input input').press('ArrowLeft');
    await page.keyboard.type('x');
    await expect(page.locator('#name-input input')).toHaveValue('Axd');
    await expect(page.locator('#flow')).toHaveAttribute('value', 'name');
    await page.evaluate(() => ((document.getElementById('flow') as any).value = 'plan'));
    await settled(page, '#flow');
    await page.getByRole('radio', { name: 'Hobby' }).focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('radio', { name: 'Team' })).toBeChecked();
    await expect(page.locator('#flow')).toHaveAttribute('value', 'plan');
  });
});

test('mirrors the glide in right-to-left text', async ({ page }) => {
  for (const dir of ['ltr', 'rtl']) {
    await mount(page, `<div dir="${dir}">${DECK}</div>`);
    await slow(page);
    await go(page, 'b');
    const offset = await page.evaluate(() => {
      const entering = document.querySelector<HTMLElement>('#deck > void-deck-item[name="b"]')!;
      for (const a of entering.getAnimations()) { a.pause(); a.currentTime = 0; }
      return entering.getBoundingClientRect().left - document.getElementById('deck')!.getBoundingClientRect().left;
    });
    // Forward comes in from the inline end: the right in LTR, the left in RTL.
    if (dir === 'ltr') expect(offset).toBeGreaterThan(10);
    else expect(offset).toBeLessThan(-10);
  }
});

test.describe('no motion', () => {
  test('cuts at once under prefers-reduced-motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mount(page);
    await go(page, 'c');
    await expectOnly(page, 'c');
  });

  test('cuts at once with data-anim-speed="off"', async ({ page }) => {
    await page.evaluate(() => document.documentElement.setAttribute('data-anim-speed', 'off'));
    await mount(page);
    await go(page, 'c');
    await expectOnly(page, 'c');
    await go(page, 'a');
    await expectOnly(page, 'a');
  });
});

test('a nested deck keeps its own item', async ({ page }) => {
  await mount(page, `
    <void-deck id="deck" value="a">
      <void-deck-item name="a"><void-deck id="inner" value="y"><void-deck-item name="x">X</void-deck-item><void-deck-item name="y">Y</void-deck-item></void-deck></void-deck-item>
      <void-deck-item name="b">B</void-deck-item>
    </void-deck>`);
  await expectOnly(page, 'y', '#inner');
  await go(page, 'b');
  await settled(page);
  await go(page, 'a');
  await settled(page);
  await expectOnly(page, 'a');
  await expectOnly(page, 'y', '#inner');
});

test('a deck moved in the page during a transition comes back at rest', async ({ page }) => {
  await mount(page, `${DECK}<section id="elsewhere"></section>`);
  await slow(page);
  await go(page, 'c');
  await page.evaluate(() => document.getElementById('elsewhere')!.append(document.getElementById('deck')!));
  await settle(page);
  await expectOnly(page, 'c');
});
