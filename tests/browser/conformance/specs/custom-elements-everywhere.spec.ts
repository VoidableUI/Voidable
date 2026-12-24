// SPDX-License-Identifier: MIT
//
// The cases of Custom Elements Everywhere, on void-* elements, in the fixture
// apps of ../cee: one test per case and app, named after the case in the
// vendored copy. A case nothing here handles fails, so moving the pin cannot
// skip one. The upstream assertions are kept; what changes is the element:
// upstream's test elements become the void-* elements that take that kind of
// child, value or event.
import { test, expect, settle, type Page } from '../../helpers/test';
import { readManifest, upstreamCases } from '../lib.mjs';
import { arr, camel, num, obj, str, type View } from '../cee/data';

async function mount(page: Page, app: string, view: View): Promise<void> {
  await page.goto('/cee');
  await page.addScriptTag({ url: `/build/cee-${app}.js` });
  await page.evaluate((v) => window.mountView(v), view);
  // Frameworks render in a task of their own: wait for the view, then for its elements.
  await expect(page.locator('#app > *').first()).toBeAttached();
  await settle(page);
}

/** The element is upgraded, its own structure is there and the app's children are where the app put them. */
async function expectChildren(page: Page, title: string, label: string): Promise<void> {
  // A shadow root around the author's part (<void-dialog>).
  await expect.poll(() => page.locator('#wc').evaluate((el) => !!el.shadowRoot?.querySelector('dialog slot'))).toBe(true);
  await expect(page.locator('#wc > void-dialog-title')).toHaveText(title);
  // Light DOM the component renders itself, next to the children (<void-switch>).
  await expect(page.locator('#light .void-switch-track')).toHaveCount(1);
  await expect(page.locator('#light')).toHaveText(label);
}

const prop = (page: Page, id: string, name: string) => page.locator(`#${id}`).evaluate((el, name) => (el as any)[name], name);

/** `<void-button>` fires `click` and `void-click` itself; the other spellings are dispatched on it. */
async function declarative(page: Page, app: string, id: string, event: string | null): Promise<void> {
  await mount(page, app, 'declarative');
  await expect(page.locator(`#${id}`)).toHaveText('false');
  if (event) await page.locator('#wc').evaluate((el, name) => el.dispatchEvent(new CustomEvent(name)), event);
  else await page.locator('#wc').click();
  await expect(page.locator(`#${id}`)).toHaveText('true');
}

async function hideAndShow(page: Page, app: string): Promise<void> {
  await mount(page, app, 'views');
  await expectChildren(page, 'Title', 'Label');
  await page.locator('#toggle').click();
  await expect(page.locator('#dummy')).toHaveText('Dummy view');
  await expect(page.locator('#wc, #light')).toHaveCount(0);
  await page.locator('#toggle').click();
  await expect(page.locator('#dummy')).toHaveCount(0);
  await settle(page);
  await expectChildren(page, 'Title', 'Label');
}

const CASES: Record<string, (page: Page, app: string) => Promise<void>> = {
  'can display a Custom Element with no children': async (page, app) => {
    await mount(page, app, 'no-children');
    await expect(page.locator('#wc:defined')).toHaveRole('separator');
  },
  'can display a Custom Element with children in a Shadow Root': async (page, app) => {
    await mount(page, app, 'children');
    await expectChildren(page, 'Title', 'Label');
  },
  'can display a Custom Element with children in a Shadow Root and pass in Light DOM children': async (page, app) => {
    await mount(page, app, 'rerender');
    await expectChildren(page, '1', '1');
    await page.locator('#bump').click();
    await expect(page.locator('#light')).toHaveText('2');
    await expectChildren(page, '2', '2');
  },
  'can display a Custom Element with children in the Shadow DOM and handle hiding and showing the element': hideAndShow,
  // Angular's name for the same case.
  'can display a Custom Element with children in a Shadow Root and handle hiding and showing the element': hideAndShow,
  'will pass boolean data as either an attribute or a property': async (page, app) => {
    await mount(page, app, 'properties');
    expect(await prop(page, 'bool', 'checked')).toBe(true);
    await expect(page.locator('#bool')).toBeChecked();
  },
  'will pass numeric data as either an attribute or a property': async (page, app) => {
    await mount(page, app, 'properties');
    expect(await prop(page, 'num', 'value')).toBe(num);
    await expect(page.locator('#num')).toHaveAttribute('aria-valuenow', String(num));
  },
  'will pass string data as either an attribute or a property': async (page, app) => {
    await mount(page, app, 'properties');
    expect(await prop(page, 'str', 'value')).toBe(str);
    await expect(page.locator('#str input')).toHaveValue(str);
  },
  'can imperatively listen to a DOM event dispatched by a Custom Element': async (page, app) => {
    await mount(page, app, 'imperative');
    await expect(page.locator('#handled')).toHaveText('false');
    await page.locator('#wc').click();
    await expect(page.locator('#handled')).toHaveText('true');
  },
  'will pass array data as a property': async (page, app) => {
    await mount(page, app, 'properties');
    expect(await prop(page, 'arr', 'value')).toEqual(arr);
    await expect(page.locator('#arr .void-tags-input-tag')).toHaveCount(arr.length);
  },
  'will pass object data as a property': async (page, app) => {
    await mount(page, app, 'properties');
    expect(await prop(page, 'obj', 'data')).toEqual(obj);
    await expect(page.locator('#obj table')).toContainText('Mon');
  },
  // No void-* element has an object property with a camelCase name: `maxRows` takes a number.
  'will pass object data to a camelCase-named property': async (page, app) => {
    await mount(page, app, 'properties');
    expect(await prop(page, 'camel', 'maxRows')).toBe(camel);
  },
  // The wrappers take React's own events, so their lowercase event is the native `click`.
  'can declaratively listen to a lowercase DOM event dispatched by a Custom Element': (page, app) =>
    declarative(page, app, 'lowercase', app === 'react-wrappers' ? null : 'lowercaseevent'),
  'can declaratively listen to a kebab-case DOM event dispatched by a Custom Element': (page, app) => declarative(page, app, 'kebab', null),
  'can declaratively listen to a camelCase DOM event dispatched by a Custom Element': (page, app) => declarative(page, app, 'camel', 'camelEvent'),
  'can declaratively listen to a CAPScase DOM event dispatched by a Custom Element': (page, app) => declarative(page, app, 'caps', 'CAPSevent'),
  'can declaratively listen to a PascalCase DOM event dispatched by a Custom Element': (page, app) => declarative(page, app, 'pascal', 'PascalEvent'),
};

/** Cases the manifest marks as not applicable, with the reason there. */
const notApplicable = new Set(readManifest().cases.filter((c: { status: string }) => c.status === 'n/a').map((c: { id: string }) => c.id));

for (const { id, app, text } of upstreamCases()) {
  if (notApplicable.has(id)) continue;
  test(`${id}: ${text}`, async ({ page }) => {
    const run = CASES[text];
    if (!run) throw new Error(`no test for the upstream case "${text}"`);
    await run(page, app);
  });
}
