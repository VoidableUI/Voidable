// SPDX-License-Identifier: MIT
//
// Phoenix LiveView against the real demo app (packages/liveview/demo, /lab and
// /lab/two) with the built @voidable/ui and @voidable/ui-liveview packages and
// the live_voidable Hex package from this repository. Every test gets a new
// browser context and so a new LiveView.
import { test, expect, expectedFailure, settle, ready, fillLabForm, addTag, formEntries, mark, kept, typeFast, withoutMoveBefore, lightboxUnderUpdates, type Page } from '../shared';

/** Opens the lab and waits for the LiveView to connect (the dead render has upgraded by then too). */
async function lab(page: Page, path = '/lab') {
  await page.goto(path);
  await page.waitForSelector('.phx-connected');
  await ready(page);
}

const text = async (page: Page, sel: string) => ((await page.locator(sel).textContent()) ?? '').trim();
const json = async (page: Page, sel: string) => JSON.parse(await text(page, sel));
const events = (page: Page) => json(page, '#events') as Promise<any[]>;
const prop = (page: Page, id: string, name: string) => page.evaluate(([id, name]) => (document.getElementById(id) as any)[name], [id, name]);

/** Waits for the server's tick counter to move past `n`, which proves patches are arriving. */
const ticksAbove = (page: Page, n: number) => expect.poll(async () => Number((await text(page, '#ticks')).replace('Ticks ', ''))).toBeGreaterThan(n);

/** Every id that more than one element of the page has. LiveView reports them too, but only for some patches. */
const repeatedIds = (page: Page) =>
  page.evaluate(() => {
    const ids = Array.from(document.querySelectorAll('[id]'), (el) => el.id);
    return [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
  });

test.afterEach(async ({ page }) => {
  expect(await repeatedIds(page), 'ids that more than one element has').toEqual([]);
});

test.describe('render', () => {
  test('the page renders and components upgrade, in the dead render and after the socket connects', async ({ page }) => {
    await page.goto('/lab');
    await ready(page);
    await expect(page.getByRole('textbox', { name: 'Full name' })).toHaveCount(1);
    await expect(page.getByRole('combobox', { name: 'Country' })).toHaveCount(1);
    await expect(page.getByRole('switch', { name: 'Newsletter' })).toHaveCount(1);
    await page.waitForSelector('.phx-connected');
    await settle(page);
    // Connecting must not render anything a second time.
    for (const [role, name] of [['textbox', 'Full name'], ['combobox', 'Country'], ['switch', 'Newsletter'], ['checkbox', 'Remember me']] as const) {
      await expect(page.getByRole(role, { name }), `${role} ${name}`).toHaveCount(1);
    }
    expect(await page.evaluate(() => document.querySelectorAll('#i-country select').length)).toBe(1);
    expect(await page.evaluate(() => document.querySelectorAll('#i-name input').length)).toBe(1);
  });
});

test('no page of the showcase renders an id twice', async ({ page }) => {
  await page.goto('/');
  const repeated = await page.evaluate(async () => {
    const paths = [...new Set(Array.from(document.querySelectorAll('a[href^="/components/"]'), (a) => a.getAttribute('href')!))];
    const pages = paths.map(async (path) => {
      const html = new DOMParser().parseFromString(await (await fetch(path)).text(), 'text/html');
      const ids = Array.from(html.querySelectorAll('[id]'), (el) => el.id);
      return { path, found: ids.length, repeated: ids.filter((id, i) => ids.indexOf(id) !== i) };
    });
    return Promise.all(pages);
  });
  expect(repeated.length).toBeGreaterThan(20);
  expect(repeated.filter((p) => p.repeated.length || !p.found)).toEqual([]);
});

test.describe('form', () => {
  test.beforeEach(async ({ page }) => lab(page));

  test('every control submits and the server sees the values', async ({ page }) => {
    const day = await fillLabForm(page);
    await settle(page);
    await page.locator('#save').click();
    await expect(page.locator('#saved')).not.toHaveText('null');
    const { volume, ...saved } = await json(page, '#saved');
    expect(saved).toEqual({
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      bio: 'Line one',
      country: 'au',
      remember_me: '1',
      plan: 'pro',
      newsletter: 'yes',
      seats: '3',
      start: day,
      tags: ['alpha', 'beta'],
      framework: 'vue',
      skills: ['js', 'html'],
    });
  });

  test('the slider value the user set is the value the server receives', async ({ page }) => {
    await fillLabForm(page);
    await settle(page);
    await page.locator('#save').click();
    await expect(page.locator('#saved')).not.toHaveText('null');
    expect((await json(page, '#saved')).volume).toBe('60');
  });

  test('the form data the browser builds matches what the server received', async ({ page }) => {
    await fillLabForm(page);
    await settle(page);
    const entries = await formEntries(page, '#f');
    await page.locator('#save').click();
    await expect(page.locator('#saved')).not.toHaveText('null');
    const saved = await json(page, '#saved');
    for (const [k, v] of entries) {
      const key = k.match(/^user\[(\w+)\]/)![1];
      expect([].concat(saved[key] ?? []), `field ${k}`).toContain(v);
    }
  });
});

test.describe('server updates while the user is mid-interaction', () => {
  test.beforeEach(async ({ page }) => lab(page));

  test('typed text and focus survive a timer that patches text inside components every 100 ms', async ({ page }) => {
    await page.click('#timer-on');
    const input = page.locator('#i-name input');
    await input.click();
    const start = Number((await text(page, '#ticks')).replace('Ticks ', ''));
    // fill(): the typing-speed race has its own test (liveview-typing-focus-lost).
    await input.fill('typing while patches arrive');
    await ticksAbove(page, start + 5);
    await expect(input).toHaveValue('typing while patches arrive');
    expect(await page.evaluate(() => document.activeElement === document.querySelector('#i-name input'))).toBe(true);
    await page.click('#timer-off');
    await expect.poll(() => json(page, '#current').then((c) => c.name)).toBe('typing while patches arrive');
  });

  test('typing in a textarea and an email field is not disturbed by patches either', async ({ page }) => {
    await page.click('#timer-on');
    await page.locator('#i-bio textarea').fill('line one\nline two');
    await expect(page.locator('#i-bio textarea')).toHaveValue('line one\nline two');
    await page.locator('#i-email input').fill('a@b.co');
    await expect(page.locator('#i-email input')).toHaveValue('a@b.co');
    await page.click('#timer-off');
  });

  test('a select the user changed keeps its choice while option text changes under it', async ({ page }) => {
    await page.locator('#i-country select').selectOption('au');
    await page.click('#timer-on');
    const start = Number((await text(page, '#ticks')).replace('Ticks ', ''));
    await ticksAbove(page, start + 3);
    await page.click('#timer-off');
    await settle(page);
    expect(await prop(page, 'i-country', 'value')).toBe('au');
    await expect(page.locator('#i-country option[value=nz]')).toContainText(/New Zealand \([1-9]/);
    await expect(page.locator('#i-country select')).toHaveCount(1);
  });

  test('checked, selected and chosen client state survive repeated patches', async ({ page }) => {
    await page.locator('#i-remember').click();
    await page.locator('#i-plan void-radio[value=pro]').click();
    await page.locator('#i-news').click();
    await addTag(page, 'alpha');
    await page.click('#timer-on');
    const start = Number((await text(page, '#ticks')).replace('Ticks ', ''));
    await ticksAbove(page, start + 5);
    await page.click('#timer-off');
    await settle(page);
    expect(await page.evaluate(() => [(document.getElementById('i-remember') as any).checked, (document.getElementById('i-plan') as any).value, (document.getElementById('i-news') as any).checked])).toEqual([true, 'pro', true]);
    await expect(page.locator('#i-tags')).toContainText('alpha');
  });

  test('an open dropdown menu and the focused item stay open through patches', async ({ page }) => {
    await page.click('#timer-on');
    await page.click('#dd-trigger');
    await expect(page.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
    const start = Number((await text(page, '#ticks')).replace('Ticks ', ''));
    await ticksAbove(page, start + 5);
    await expect(page.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
    await expect(page.locator('#dd-trigger')).toContainText('Actions ');
  });

  test('a selected tab stays selected and its panel text updates', async ({ page }) => {
    await page.getByRole('tab', { name: 'Two' }).click();
    await page.click('#timer-on');
    const start = Number((await text(page, '#ticks')).replace('Ticks ', ''));
    await ticksAbove(page, start + 3);
    await page.click('#timer-off');
    await expect(page.getByRole('tab', { name: 'Two' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#tabs [role=tabpanel]:visible')).toContainText('Panel two, ticks');
    await expect(page.locator('#tabs').getByRole('tab')).toHaveCount(2);
  });

  test('nodes are kept: no component is replaced by a patch', async ({ page }) => {
    const ids = ['i-name', 'i-country', 'i-plan', 'i-vol', 'i-fw', 'i-skills', 'dd', 'tabs', 'dlg'];
    await mark(page, ids);
    await page.click('#bump');
    await expect(page.locator('#version')).toHaveText('Server version 2');
    await page.click('#timer-on');
    const start = Number((await text(page, '#ticks')).replace('Ticks ', ''));
    await ticksAbove(page, start + 3);
    await page.click('#timer-off');
    await settle(page);
    expect(await kept(page, ids)).toEqual(ids);
    expect(await page.evaluate(() => document.querySelectorAll('#i-country select').length)).toBe(1);
  });

  test('server-changed values win over what the user did', async ({ page }) => {
    await page.locator('#i-name input').fill('user typed');
    await page.locator('#i-country select').selectOption('au');
    await page.locator('#i-plan void-radio[value=pro]').click();
    await page.locator('#i-remember').click(); // client: checked; server will set it checked too
    await page.locator('#i-remember').click(); // client: unchecked
    await page.click('#server-sets');
    await expect(page.locator('#version')).toHaveText('Server version 2');
    await settle(page);
    await expect(page.locator('#i-name input')).toHaveValue('Set by the server');
    expect(await page.evaluate(() => [(document.getElementById('i-country') as any).value, (document.getElementById('i-plan') as any).value, (document.getElementById('i-remember') as any).checked, (document.getElementById('i-news') as any).checked, (document.getElementById('i-vol') as any).value])).toEqual(['fj', 'team', true, true, 80]);
  });

  test('the server selecting a tab wins over the user selection', async ({ page }) => {
    await page.getByRole('tab', { name: 'One' }).click();
    await page.click('#server-tab');
    await expect(page.getByRole('tab', { name: 'Two' })).toHaveAttribute('aria-selected', 'true');
  });
});

test.describe('overlays opened by the server or the user', () => {
  test.beforeEach(async ({ page }) => lab(page));

  const panel = (page: Page) => page.locator('#dlg [part="surface"]');

  test('the server opens a dialog and the user closes it, and the server hears about it', async ({ page }) => {
    await page.click('#open-dlg');
    await expect(panel(page)).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Server dialog' })).toBeVisible();
    await expect(page.locator('#dialog-state')).toContainText('open');
    await page.locator('#dlg [part="close"]').click();
    await expect(panel(page)).toBeHidden();
    await expect(page.locator('#dialog-state')).toContainText('closed');
    expect((await events(page)).filter((e) => e.event === 'void-close' && e.id === 'dlg')).toHaveLength(1);
    // The server can open it again: its state followed the user's.
    await page.click('#open-dlg');
    await expect(panel(page)).toBeVisible();
  });

  test('the user opens a dialog (through the server) and the server closes it later', async ({ page }) => {
    await page.click('#open-dlg');
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press('Escape');
    // Open it again and let the server close it without the user touching anything.
    await page.click('#open-dlg-later');
    await expect(panel(page)).toBeVisible();
    await page.click('#close-dlg-later', { force: true }).catch(() => {});
    await expect(panel(page)).toBeHidden();
    await expect(page.locator('#dialog-state')).toContainText('closed');
  });

  test('the server closes a dialog the user is looking at, and patches while it is open do not close it', async ({ page }) => {
    await page.click('#open-dlg');
    await expect(panel(page)).toBeVisible();
    await page.click('#dlg-bump');
    await expect(page.locator('#version')).toHaveText('Server version 2');
    await expect(panel(page)).toBeVisible();
    await page.click('#dlg-bump');
    await expect(page.locator('#version')).toHaveText('Server version 3');
    await expect(panel(page)).toBeVisible();
    await expect(page.locator('#dlg-body')).toContainText('Dialog body');
    await expect(page.locator('#dlg [part="close"]')).toHaveCount(1);
  });

  test('a dialog the user opened without the server stays open through unrelated patches', async ({ page }) => {
    await page.evaluate(async () => {
      const d = document.getElementById('dlg') as any;
      d.open = true;
      await d.updateComplete;
    });
    await expect(panel(page)).toBeVisible();
    await page.evaluate(() => (window as any).liveSocket.execJS(document.body, JSON.stringify([['push', { event: 'bump' }]])));
    await expect(page.locator('#version')).toHaveText('Server version 2');
    await expect(panel(page)).toBeVisible();
  });
});

test.describe('navigation', () => {
  test('live navigation moves between LiveViews without a page load and back and forward work', async ({ page }) => {
    await lab(page);
    await page.evaluate(() => ((window as any).__doc = 'same'));
    await page.locator('#i-name input').fill('before leaving');
    await page.click('#to-two');
    await expect(page.locator('h1')).toHaveText('LiveView lab, page two');
    await expect(page).toHaveURL(/\/lab\/two$/);
    await page.waitForSelector('.phx-connected');
    await settle(page);
    expect(await page.evaluate(() => (window as any).__doc)).toBe('same');
    await expect(page.getByRole('textbox', { name: 'Note' })).toHaveCount(1);
    await expect(page.getByRole('combobox', { name: 'Choice' })).toHaveCount(1);
    await page.locator('#two-note input').fill('on page two');
    await page.locator('#two-choice select').selectOption('y');
    await expect(page.locator('#two-note-echo')).toHaveText('Server has note "on page two" and choice "y"');

    await page.goBack();
    await expect(page.locator('h1')).toHaveText('LiveView lab');
    await page.waitForSelector('.phx-connected');
    await settle(page);
    expect(await page.evaluate(() => (window as any).__doc)).toBe('same');
    await expect(page.getByRole('textbox', { name: 'Full name' })).toHaveCount(1);
    await expect(page.getByRole('combobox', { name: 'Country' })).toHaveCount(1);
    await page.locator('#i-name input').fill('after coming back');
    await page.click('#bump');
    await expect(page.locator('#version')).toHaveText('Server version 2');
    await expect(page.locator('#i-name input')).toHaveValue('after coming back');

    await page.goForward();
    await expect(page.locator('h1')).toHaveText('LiveView lab, page two');
    await page.waitForSelector('.phx-connected');
    await settle(page);
    await expect(page.getByRole('textbox', { name: 'Note' })).toHaveCount(1);
    await page.locator('#two-note input').fill('forward again');
    await expect(page.locator('#two-note-echo')).toContainText('forward again');
  });

  test('five round trips leave no duplicated or leaked nodes', async ({ page }) => {
    await lab(page);
    const nodes = await page.evaluate(() => document.querySelectorAll('#f *').length);
    for (let i = 0; i < 5; i++) {
      await page.click('#to-two');
      await expect(page.locator('h1')).toHaveText('LiveView lab, page two');
      await page.waitForSelector('.phx-connected');
      await page.goBack();
      await expect(page.locator('h1')).toHaveText('LiveView lab');
      await page.waitForSelector('.phx-connected');
      await settle(page);
    }
    expect(await page.evaluate(() => document.querySelectorAll('#f *').length)).toBe(nodes);
    await expect(page.getByRole('textbox', { name: 'Full name' })).toHaveCount(1);
  });

  test('a patch to the same LiveView keeps the components and updates the URL', async ({ page }) => {
    await lab(page);
    await mark(page, ['i-name', 'i-country']);
    await page.locator('#i-name input').fill('kept through a patch');
    await page.click('#patch-self');
    await expect(page.locator('#patched')).toHaveText('yes');
    await expect(page).toHaveURL(/\/lab\?patched=yes$/);
    expect(await kept(page, ['i-name', 'i-country'])).toEqual(['i-name', 'i-country']);
    await expect(page.locator('#i-name input')).toHaveValue('kept through a patch');
    await page.goBack();
    await expect(page.locator('#patched')).toHaveText('no');
    await settle(page);
    await expect(page.getByRole('textbox', { name: 'Full name' })).toHaveCount(1);
  });
});

test.describe('the event bridge', () => {
  test.beforeEach(async ({ page }) => lab(page));

  const last = async (page: Page, id: string) => (await events(page)).filter((e) => e.id === id).at(-1);

  test('a button click arrives as void-click with its id and name', async ({ page }) => {
    await page.click('#bridge-btn');
    await expect.poll(() => last(page, 'bridge-btn')).toMatchObject({ event: 'void-click', id: 'bridge-btn', name: 'bridge' });
  });

  test('phx-click on a button works next to the bridge, and the button shows what the server rendered', async ({ page }) => {
    await page.goto('/lab/two');
    await page.waitForSelector('.phx-connected');
    await ready(page);
    await page.click('#two-count');
    await expect(page.locator('#two-count')).toContainText('Count 1');
    await page.click('#two-count');
    await expect(page.locator('#two-count')).toContainText('Count 2');
  });

  // Without `events` the hex components attach no hook: phx-click and phx-submit are LiveView's alone.
  const CLICKS: [string, string | null, string][] = [
    ['a button', null, '#click-button'],
    ['a tag', null, '#click-tag'],
    ['a card', null, '#click-card p'],
    ['a dropdown-menu item', '#click-dd-trigger', '#click-dd-item'],
    ['a menu item', null, '#click-menu-item'],
    ['a tab (the binding is on its void-tabs-trigger)', null, '#click-tabs [role=tab] >> nth=1'],
    ['phx-submit through a void-button type="submit"', null, '#click-submit'],
  ];
  for (const [what, open, selector] of CLICKS) {
    test(`phx-click on ${what} runs once per click`, async ({ page }) => {
      await page.goto('/lab/two');
      await page.waitForSelector('.phx-connected');
      await ready(page);
      if (open) await page.click(open);
      await page.click(selector);
      await expect(page.locator('#two-count')).toContainText('Count 1');
      if (open) await page.click(open);
      await page.click(selector);
      await expect(page.locator('#two-count')).toContainText('Count 2');
    });
  }

  test('a select change carries the value in detail', async ({ page }) => {
    await page.locator('#bridge-select select').selectOption('b');
    await expect.poll(() => last(page, 'bridge-select')).toMatchObject({ event: 'void-change', id: 'bridge-select', name: 'bridge_select', detail: { value: 'b' } });
  });

  test('a checkbox and a switch carry checked in detail', async ({ page }) => {
    await page.click('#bridge-check');
    await expect.poll(() => last(page, 'bridge-check')).toMatchObject({ event: 'void-change', name: 'bridge_check', detail: { checked: true } });
    await page.click('#bridge-check');
    await expect.poll(() => last(page, 'bridge-check')).toMatchObject({ detail: { checked: false } });
    await page.click('#bridge-switch');
    await expect.poll(() => last(page, 'bridge-switch')).toMatchObject({ event: 'void-change', name: 'bridge_switch', detail: { checked: true } });
  });

  test('an input sends void-input per keystroke and void-change on commit', async ({ page }) => {
    await page.locator('#bridge-input input').click();
    await page.keyboard.type('abc');
    await expect.poll(async () => (await events(page)).filter((e) => e.id === 'bridge-input' && e.event === 'void-input').map((e) => e.detail.value)).toEqual(['a', 'ab', 'abc']);
    await page.keyboard.press('Tab');
    await expect.poll(() => last(page, 'bridge-input')).toMatchObject({ event: 'void-change', detail: { value: 'abc' } });
  });

  test('events from a component that a patch re-rendered still arrive once each', async ({ page }) => {
    await page.click('#bump');
    await expect(page.locator('#version')).toHaveText('Server version 2');
    await page.click('#bridge-btn');
    await expect.poll(async () => (await events(page)).filter((e) => e.id === 'bridge-btn').length).toBe(1);
    await page.waitForTimeout(300);
    expect((await events(page)).filter((e) => e.id === 'bridge-btn')).toHaveLength(1);
  });
});

test.describe('a name written on the host of a control', () => {
  test('stays through patches, and follows the server when the reply to a change names the control again', async ({ page }) => {
    await lab(page);
    const field = page.locator('#i-q');
    const named = async (name: string | null) => {
      for (const n of ['Search', 'Find']) await expect(field.getByRole('searchbox', { name: n, exact: true }), `fields named ${n}`).toHaveCount(n === name ? 1 : 0);
      expect(await field.getAttribute('aria-label'), 'the host keeps no name').toBeNull();
    };
    await named('Search');
    await page.click('#bump');
    await expect(field).toHaveAttribute('data-version', '2');
    await named('Search');
    // The form is locked until the reply comes, and the replies are slow: LiveView patches a clone of it with the
    // timer's updates that arrive meanwhile, and morphs the form to the clone.
    await page.evaluate(() => (window as any).liveSocket.enableLatencySim(400));
    await page.click('#timer-on');
    await ticksAbove(page, 1);
    const input = field.locator('input');
    for (const [typed, name] of [['a', 'Search'], ['find', 'Find'], ['none', null], ['b', 'Search']] as const) {
      await input.fill(typed);
      await expect(page.locator('#q-name')).toHaveText(name ?? 'none');
      await expect(page.locator('#search')).not.toHaveAttribute('data-phx-ref-lock');
      await settle(page);
      await named(name);
    }
  });
});

test.describe('components without an id', () => {
  const note = '#plain void-input[name="note"] input';
  const radios = (page: Page) => page.locator('#plain void-radio');
  /** The name of the field that has the focus. */
  const focused = (page: Page) => page.evaluate(() => document.activeElement?.closest('void-input')?.getAttribute('name') ?? null);

  test.beforeEach(async ({ page }) => lab(page));

  test('render none, except the sidebar whose separator refers to it', async ({ page }) => {
    for (const sel of ['#plain void-input', '#plain void-radio-group', '#plain void-radio', '#plain-buttons void-button']) {
      for (const el of await page.locator(sel).all()) expect(await el.getAttribute('id'), sel).toBeNull();
    }
    const sidebar = page.locator('#plain-sidebar void-sidebar');
    await expect(sidebar.locator('void-sidebar-separator')).toHaveAttribute('aria-controls', (await sidebar.getAttribute('id'))!);
  });

  test('are the same elements after many patches', async ({ page }) => {
    const all = '#plain void-input, #plain void-radio-group, #plain void-radio, #plain-buttons void-button, #plain-sidebar void-sidebar';
    await page.evaluate((sel) => document.querySelectorAll(sel).forEach((el, i) => ((el as any).__seen = i)), all);
    await page.click('#timer-on');
    await ticksAbove(page, 5);
    const seen = await page.evaluate((sel) => Array.from(document.querySelectorAll(sel), (el) => (el as any).__seen), all);
    expect(seen).toEqual(seen.map((_, i) => i));
  });

  test('typing keeps every character and the focus while patches and slow replies arrive', async ({ page }) => {
    await page.evaluate(() => (window as any).liveSocket.enableLatencySim(200));
    await page.click('#timer-on');
    await ticksAbove(page, 1);
    await page.locator(note).click();
    await page.keyboard.type('the quick brown fox', { delay: 30 });
    await settle(page);
    await expect(page.locator(note)).toHaveValue('the quick brown fox');
    expect(await focused(page)).toBe('note');
  });

  test('radios in another order keep the choice, and the next press chooses the one pressed', async ({ page }) => {
    await page.getByRole('radio', { name: 'Small' }).click();
    await page.click('#reverse');
    await expect(radios(page)).toHaveText(['Large', 'Medium', 'Small']);
    await expect(page.locator('#plain').getByRole('radio', { checked: true })).toHaveText(['Small']);
    await page.getByRole('radio', { name: 'Large' }).click();
    await expect(page.locator('#plain').getByRole('radio', { checked: true })).toHaveText(['Large']);
    expect(await page.evaluate(() => new FormData(document.querySelector('#plain') as HTMLFormElement).getAll('size'))).toEqual(['large']);
  });

  test('buttons in another order do what they say', async ({ page }) => {
    await page.click('#reverse');
    await expect(page.locator('#plain-buttons void-button').nth(2)).toHaveText('Pick large');
    for (const size of ['large', 'medium', 'small']) {
      await page.getByRole('button', { name: `Pick ${size}` }).click();
      await expect(page.locator('#picked')).toHaveText(size);
    }
  });

  test('a field that appears before the one being typed in takes neither its text nor the focus', async ({ page }) => {
    await page.locator(note).click();
    await page.keyboard.type('abc');
    await settle(page);
    // Not a click of the mouse, which would take the focus.
    await page.evaluate(() => document.getElementById('extra')!.click());
    await expect(page.locator('#plain void-input')).toHaveCount(2);
    await settle(page);
    expect(await focused(page)).toBe('note');
    await page.keyboard.type('def');
    await expect(page.locator(note)).toHaveValue('abcdef');
    await expect(page.locator('#plain void-input[name="extra"] input')).toHaveValue('');
  });
});

// Every key is a phx-change round trip whose echo arrives a few keys behind,
// and LiveView patches a clone of the locked form and morphs the page to it
// when the reply comes, often two morphs in one task.
const TEXT = 'the quick brown fox jumps over the lazy dog, again and again!'.slice(0, 60);
const DIGITS = '1234567890'.repeat(6);
const FIELDS: [string, string, string][] = [
  ['input', '#i-name input', TEXT],
  ['email input', '#i-email input', 'ada.lovelace.and.charles.babbage@analytical-engine.example.uk'.slice(0, 60)],
  ['textarea', '#i-bio textarea', TEXT],
  ['number-input', '#i-seats input', DIGITS],
  ['combobox', '#i-fw input', TEXT],
];
for (const moveBefore of [true, false]) {
  test.describe(`typing fast into a form that echoes every change${moveBefore ? '' : ', without Element.moveBefore'}`, () => {
    test.beforeEach(async ({ page }) => {
      if (!moveBefore) await withoutMoveBefore(page);
      await lab(page);
    });
    for (const [name, selector, text] of FIELDS) {
      test(`${name}: 60 keys at 30 ms keep every character and focus never leaves`, async ({ page }) => {
        const { initial, value, away } = await typeFast(page, selector, text);
        expect(value).toBe(initial + text);
        expect(away, 'keystrokes after which focus was elsewhere').toBe(0);
      });
    }
  });
}

test.describe('an image lightbox with a header and a caption', () => {
  for (const moveBefore of [true, false]) {
    test(`updates every 100 ms keep it open, with the parts of the image shown, and phx-click in them works${moveBefore ? '' : ' (no moveBefore)'}`, async ({ page }) => {
      if (!moveBefore) await withoutMoveBefore(page);
      await lab(page);
      await page.click('#timer-on');
      const lightbox = await lightboxUnderUpdates(page, async () => {});
      await page.locator('#im2-bump').click();
      await expect(page.locator('#version')).toHaveText('Server version 2');
      await expect(page.locator('#im2-bump')).toHaveText('Version 2');
      await expect(page.getByRole('dialog')).toBeVisible();
      await lightbox.close();
    });
  }
});
