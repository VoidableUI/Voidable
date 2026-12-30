// SPDX-License-Identifier: MIT
//
// void-field-helper: helper text of a field that can hold inline code, a link or a control. It describes the
// control, gives way to an error, and looks the same wherever in the field it is written.
import { test, expect, load, settle, styledBeforeScript, type Page } from '../helpers/test';

const RICH = '<void-field-helper>Such as <code>web-1</code>. <a href="#names">Naming rules</a></void-field-helper>';
const mount = async (page: Page, inner: string, attrs = '') => {
  await load(page, '/blank');
  await page.evaluate(
    ({ inner, attrs }) => {
      document.getElementById('root')!.innerHTML = `<div style="width: 20rem"><void-field id="f" label="Host" ${attrs}>${inner}</void-field></div>`;
    },
    { inner, attrs },
  );
  await settle(page);
};
const setError = async (page: Page, error: string) => {
  await page.evaluate((error) => ((document.getElementById('f') as any).error = error), error);
  await settle(page);
};
const input = (page: Page) => page.locator('#f .void-field-control input');
const part = (page: Page) => page.locator('#f > void-field-helper');

test('describes the control, and gives way to an error', async ({ page }) => {
  await mount(page, `<void-input name="host"></void-input>${RICH}`);
  await expect(part(page)).toBeVisible();
  await expect(input(page)).toHaveAccessibleName('Host');
  await expect(input(page)).toHaveAccessibleDescription('Such as web-1. Naming rules');
  await setError(page, 'Taken');
  await expect(part(page)).toBeHidden();
  await expect(input(page)).toHaveAccessibleDescription('Taken');
  await setError(page, '');
  await expect(part(page)).toBeVisible();
  await expect(input(page)).toHaveAccessibleDescription('Such as web-1. Naming rules');
});

test('a link in it is reached with Tab after the control, and works', async ({ page }) => {
  await mount(page, `<void-input name="host"></void-input>${RICH}`);
  await input(page).focus();
  // By script: WebKit on a Mac leaves links out of the Tab order.
  const link = part(page).getByRole('link', { name: 'Naming rules' });
  await link.focus();
  await expect(link).toBeFocused();
  expect(await link.evaluate((a) => !!(document.querySelector('#f input')!.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  await link.click();
  await expect(page).toHaveURL(/#names$/);
});

test('a part that arrives late or is removed is followed', async ({ page }) => {
  await mount(page, '<void-input name="host"></void-input>');
  await expect(input(page)).toHaveAccessibleDescription('');
  await page.evaluate((html) => document.getElementById('f')!.insertAdjacentHTML('beforeend', html), RICH);
  await expect(input(page)).toHaveAccessibleDescription('Such as web-1. Naming rules');
  await part(page).evaluate((el) => el.remove());
  await expect(input(page)).toHaveAccessibleDescription('');
  await expect(input(page)).not.toHaveAttribute('aria-describedby', /./);
});

test('a Lit template adds and takes away the part', async ({ page }) => {
  await load(page, '/blank');
  await page.addScriptTag({ url: '/build/a2ui.js' });
  const draw = async (hint: string) => {
    await page.evaluate((hint) => {
      const { html, nothing, render } = (window as any).VoidA2ui;
      render(
        html`<void-field id="f" label="Host"><void-input></void-input>${hint ? html`<void-field-helper>${hint}</void-field-helper>` : nothing}</void-field>`,
        document.getElementById('root')!,
      );
    }, hint);
    await settle(page);
  };
  for (const hint of ['Hint', '', 'Other hint', '']) {
    await draw(hint);
    await expect(part(page)).toHaveCount(hint ? 1 : 0);
    await expect(input(page)).toHaveAccessibleDescription(hint);
  }
});

test('a morph keeps the part, its id and the focus of the control', async ({ page }) => {
  await mount(page, `<void-input name="host"></void-input>${RICH}`);
  await input(page).focus();
  const kept = await page.evaluate(async (rich) => {
    const f = document.getElementById('f') as any;
    const before = f.querySelector('void-field-helper')!;
    const { id } = before;
    const t = document.createElement('template');
    t.innerHTML = `<void-field id="f" label="Host" error="Taken"><void-input name="host"></void-input>${rich.replace('web-1', 'web-2')}</void-field>`;
    const next = t.content.firstElementChild!;
    f.voidBeforeMorph(next);
    // What a morph does with the two: attributes and content of the elements it pairs.
    const to = next.querySelector('void-field-helper')!;
    for (const a of Array.from(before.attributes) as Attr[]) if (!to.hasAttribute(a.name)) before.removeAttribute(a.name);
    for (const a of Array.from(to.attributes)) before.setAttribute(a.name, a.value);
    before.innerHTML = to.innerHTML;
    f.setAttribute('error', next.getAttribute('error')!);
    await f.updateComplete;
    return { same: f.querySelector(':scope > void-field-helper') === before, id: before.id === id };
  }, RICH);
  expect(kept).toEqual({ same: true, id: true });
  await settle(page);
  await expect(input(page)).toBeFocused();
  await expect(part(page)).toBeHidden();
  await expect(input(page)).toHaveAccessibleDescription('Taken');
  await setError(page, '');
  await expect(input(page)).toHaveAccessibleDescription('Such as web-2. Naming rules');
});

test('looks the same wherever it is written, as small as the error that takes its place', async ({ page }) => {
  const look = (sel: string) =>
    page.locator(sel).evaluate((el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      const field = document.getElementById('f')!.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height, field.height, s.fontFamily, s.fontSize, s.lineHeight, s.fontWeight, s.color, s.letterSpacing, s.textTransform, s.display, s.margin];
    });
  const TEXT = 'Work address, long enough that it takes more than one line of the field';
  await mount(page, '<void-input name="a"></void-input>', `error="${TEXT}"`);
  const type = (sel: string) => page.locator(sel).evaluate((el) => { const s = getComputedStyle(el); return [s.fontFamily, s.fontSize, s.lineHeight, s.fontWeight, el.getBoundingClientRect().height]; });
  const error = await type('#f .void-field-error');
  await mount(page, `<void-input name="a"></void-input><void-field-helper>${TEXT}</void-field-helper>`);
  const text = await look('#f > void-field-helper');
  expect(await type('#f > void-field-helper')).toEqual(error);
  await mount(page, `<void-field-helper>${TEXT}</void-field-helper><void-input name="a"></void-input>`);
  expect(await look('#f > void-field-helper')).toEqual(text);
});

test('before the script has run it is after the control and gives way to an error', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route('**/build/ui.js', async (route) => {
    await held;
    await route.continue();
  });
  await page.route('**/blank', async (route) => {
    const response = await route.fetch();
    const body = `<void-field id="f" label="Host"><void-field-helper>Part</void-field-helper><input name="a"></void-field><void-field id="e" error="Taken"><input name="b"><void-field-helper>Part</void-field-helper></void-field><p id="after">After</p>`;
    await route.fulfill({ response, body: (await response.text()).replace(/<body[^>]*>/, (tag) => tag + body) });
  });
  await page.goto('/blank', { waitUntil: 'commit' });
  await styledBeforeScript(page);
  const state = await page.evaluate(() => {
    const part = document.querySelector('#f void-field-helper')!;
    return {
      defined: !!customElements.get('void-field'),
      below: part.getBoundingClientRect().top >= document.querySelector('#f input')!.getBoundingClientRect().bottom,
      withError: getComputedStyle(document.querySelector('#e void-field-helper')!).display,
    };
  });
  expect(state).toEqual({ defined: false, below: true, withError: 'none' });
  release();
});
