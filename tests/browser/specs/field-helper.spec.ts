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

// The template is made once, as in an application: one written in each `page.evaluate` is a new template every time,
// and Lit then draws a new field instead of updating the one that is there.
const litField = async (page: Page) => {
  await load(page, '/blank');
  await page.addScriptTag({ url: '/build/a2ui.js' });
  await page.evaluate(() => {
    const { html, nothing, render } = (window as any).VoidA2ui;
    const forms: Record<string, (part: unknown, control: unknown) => unknown> = {
      after: (part) => html`<void-field id="f" label="Host"><void-input></void-input>${part}</void-field>`,
      before: (part) => html`<void-field id="f" label="Host">${part}<void-input></void-input></void-field>`,
      'after a binding': (part, control) => html`<void-field id="f" label="Host">${control}${part}</void-field>`,
      'before a binding': (part, control) => html`<void-field id="f" label="Host">${part}${control}</void-field>`,
      'among lines': (part) => html`<void-field id="f" label="Host">
        <void-input></void-input>
        ${part}
      </void-field>`,
    };
    const part = (hint: string) => (hint ? html`<void-field-helper>${hint}</void-field-helper>` : nothing);
    const control = () => html`<void-input></void-input>`;
    (window as any).draw = (form: string, ...hints: string[]) => {
      for (const hint of hints) render(forms[form]!(part(hint), control()), document.getElementById('root')!);
    };
  });
  return async (form: string, ...hints: string[]) => {
    await page.evaluate(([form, ...hints]) => (window as any).draw(form, ...hints), [form, ...hints]);
    await settle(page);
  };
};

for (const form of ['after', 'before', 'after a binding', 'before a binding', 'among lines']) {
  test(`a conditional in a Lit template adds and takes away the part: ${form}`, async ({ page }) => {
    const draw = await litField(page);
    await draw(form, '');
    const field = await page.locator('#f').elementHandle();
    await input(page).focus();
    for (const hint of ['Hint', '', 'Other hint', 'Changed hint', '']) {
      await draw(form, hint);
      await expect(part(page)).toHaveText(hint ? [hint] : []);
      await expect(input(page)).toHaveAccessibleDescription(hint);
    }
    // Drawn several times before the field has seen any of it.
    await draw(form, 'One', '', 'Two', '');
    await expect(part(page)).toHaveCount(0);
    await draw(form, 'Three', '', 'Four');
    await expect(part(page)).toHaveText(['Four']);
    expect(await page.locator('#f').evaluate((el, field) => el === field, field)).toBe(true);
    await expect(input(page)).toBeFocused();
  });
}

test('a conditional still takes the part away after a morph and after the field was moved', async ({ page }) => {
  const draw = await litField(page);
  await draw('before', 'Hint');
  // For the morph the part is where it was written, and no stand-in is left.
  const order = await page.evaluate(async () => {
    const f = document.getElementById('f') as any;
    f.voidBeforeMorph(f.cloneNode(true));
    const order = Array.from(f.childNodes as NodeListOf<ChildNode>).map((n) => (n.nodeType === 8 ? 'comment' : n.nodeName.toLowerCase()));
    await f.updateComplete;
    document.body.append(document.getElementById('root')!);
    return order;
  });
  expect(order).toEqual(['comment', 'void-field-helper', 'void-input']);
  await settle(page);
  await expect(part(page)).toHaveText(['Hint']);
  await draw('before', '');
  await expect(part(page)).toHaveCount(0);
  await draw('before', 'Hint');
  await expect(part(page)).toHaveText(['Hint']);
});

test('a copy of a drawn field has the part once, and no stand-in of the original', async ({ page }) => {
  const draw = await litField(page);
  await draw('before', 'Hint');
  await page.evaluate(() => {
    const f = document.getElementById('f')!;
    const copy = f.cloneNode(true) as Element;
    copy.id = 'copy';
    f.after(copy);
  });
  await settle(page);
  await expect(page.locator('#copy > void-field-helper')).toHaveText(['Hint']);
  await expect(page.locator('#copy input')).toHaveAccessibleDescription('Hint');
  await page.locator('#copy > void-field-helper').evaluate((el) => el.remove());
  await settle(page);
  expect(await page.locator('#copy').evaluate((el) => el.innerHTML.includes('void-moved'))).toBe(false);
  await expect(part(page)).toHaveText(['Hint']);
});

test('a conditional takes away the actions of a file chip', async ({ page }) => {
  await litField(page);
  const actions = page.locator('#c void-file-chip-actions');
  await page.evaluate(() => {
    const { html, nothing, render } = (window as any).VoidA2ui;
    (window as any).chip = (on: boolean) =>
      render(html`<void-file-chip id="c" name="a.pdf">${on ? html`<void-file-chip-actions><button>Open</button></void-file-chip-actions>` : nothing}<!-- end --></void-file-chip>`, document.getElementById('root')!);
  });
  for (const on of [true, false, true, false]) {
    await page.evaluate((on) => (window as any).chip(on), on);
    await settle(page);
    await expect(actions).toHaveCount(on ? 1 : 0);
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
