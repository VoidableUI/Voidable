// SPDX-License-Identifier: MIT
//
// `@voidable/a2ui`: `data-a2ui-id` and `data-a2ui-path` on the outermost element of every drawn component, the same
// in a second surface drawn from the same card, and `getSurfaceData()`, which reads a surface's data whether or not it
// sets `sendDataModel` and never puts it on an outbound message.
import { test, expect, settle, type Page } from '../helpers/test';

const TYPES = [
  'Text', 'Image', 'Icon', 'Video', 'AudioPlayer', 'Row', 'Column', 'List', 'Card', 'Divider', 'Tabs', 'Modal',
  'Button', 'TextField', 'CheckBox', 'ChoicePicker', 'Slider', 'DateTimeInput',
];

async function open(page: Page): Promise<void> {
  await page.goto('/a2ui-ids');
  await expect(page.locator('#a [data-a2ui-id="item"]')).toHaveCount(3);
  await expect(page.locator('#b [data-a2ui-id="item"]')).toHaveCount(3);
  await page.waitForFunction(() => typeof (window as any).__settle === 'function', undefined, { polling: 50 });
  await settle(page);
}

/** `[id, path, tag]` of every element with a component ID in a surface, in document order. */
const drawn = (page: Page, surface: string) =>
  page.evaluate((sel) => [...document.querySelectorAll(`${sel} [data-a2ui-id]`)].map((el) => [
    el.getAttribute('data-a2ui-id'), el.getAttribute('data-a2ui-path'), el.localName,
  ]), `#${surface}`);

test('every component of the basic catalog carries its component ID and data path', async ({ page }) => {
  await open(page);
  const components = (await page.evaluate(() => (window as any).__components)) as { id: string; component: string }[];
  expect(new Set(components.map((c) => c.component))).toEqual(new Set(TYPES));
  for (const { id } of components) {
    await expect(page.locator(`#a [data-a2ui-id="${id}"]`).first(), id).toBeAttached();
  }
  // One element per drawn component: the attribute is on the outermost element only.
  const pairs = (await drawn(page, 'a')).map(([id, path]) => `${id}@${path}`);
  expect(new Set(pairs).size).toBe(pairs.length);
  // Outside a template the path is the root.
  await expect(page.locator('#a [data-a2ui-id="name"]')).toHaveAttribute('data-a2ui-path', '/');
  // The root component is the surface's own child, and a child is inside its parent's element.
  await expect(page.locator('#a > [data-a2ui-id="root"]')).toHaveCount(1);
  await expect(page.locator('#a [data-a2ui-id="card"] [data-a2ui-id="form"] [data-a2ui-id="send"] [data-a2ui-id="sendText"]')).toHaveCount(1);
  // The element is the component's own, not something inside it: the button is the void-button.
  await expect(page.locator('#a [data-a2ui-id="send"]')).toHaveJSProperty('localName', 'void-button');
  await expect(page.locator('#a [data-a2ui-id="tabs"]')).toHaveJSProperty('localName', 'void-tabs');
  expect(await page.evaluate(() => (window as any).__errors)).toEqual([]);
});

test('the copies of a List template are told apart by their data path', async ({ page }) => {
  await open(page);
  const items = page.locator('#a [data-a2ui-id="item"]');
  await expect(items).toHaveCount(3);
  expect(await items.evaluateAll((els) => els.map((el) => el.getAttribute('data-a2ui-path')))).toEqual(['/items/0', '/items/1', '/items/2']);
  // The field of the second copy is found from its ID and path.
  await expect(page.locator('#a [data-a2ui-id="item"][data-a2ui-path="/items/1"] input')).toHaveValue('2');
});

test('components in tabs and modals carry their IDs, and the focused field can be found from them', async ({ page }) => {
  await open(page);
  await page.locator('#a').getByRole('tab', { name: 'Two' }).click();
  const tabbed = page.locator('#a [data-a2ui-id="tabTwo"] input');
  await tabbed.fill('in tab');
  await expect(tabbed).toBeFocused();
  const focused = () => page.evaluate(() => {
    const el = document.activeElement?.closest('[data-a2ui-id]');
    return el && [el.getAttribute('data-a2ui-id'), el.getAttribute('data-a2ui-path')];
  });
  expect(await focused()).toEqual(['tabTwo', '/']);

  await page.locator('#a').getByRole('button', { name: 'Open details' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const inModal = page.locator('#a').getByRole('textbox', { name: 'In a modal' });
  await expect(inModal).toBeVisible();
  await inModal.fill('in modal');
  expect(await focused()).toEqual(['inModal', '/']);
  await page.keyboard.press('Escape');

  await page.locator('#a [data-a2ui-id="item"][data-a2ui-path="/items/2"] input').focus();
  expect(await focused()).toEqual(['item', '/items/2']);
});

test('a second surface drawn from the same card has the same IDs and paths', async ({ page }) => {
  await open(page);
  const a = await drawn(page, 'a');
  const b = await drawn(page, 'b');
  expect(a.length).toBe(30);
  expect(b).toEqual(a);
  // Typed text and focus carry over to the new surface by ID and path.
  await page.locator('#a [data-a2ui-id="item"][data-a2ui-path="/items/1"] input').fill('5');
  await page.evaluate(async () => {
    const from = document.getElementById('a') as any;
    const to = document.getElementById('b') as any;
    const active = document.activeElement!.closest('[data-a2ui-id]')!;
    const data = from.getSurfaceData();
    to.processPayload([{ version: '1.0', updateDataModel: { surfaceId: 'card', path: '/', value: data } }]);
    await to.updateComplete;
    const sel = `[data-a2ui-id="${active.getAttribute('data-a2ui-id')}"][data-a2ui-path="${active.getAttribute('data-a2ui-path')}"]`;
    (to.querySelector(`${sel} input`) as HTMLElement).focus();
  });
  const target = page.locator('#b [data-a2ui-id="item"][data-a2ui-path="/items/1"] input');
  await expect(target).toBeFocused();
  await expect(target).toHaveValue('5');
});

test('getSurfaceData reads typed text without sendDataModel and never sends it', async ({ page }) => {
  await open(page);
  const a = page.locator('#a');
  await a.getByRole('textbox', { name: 'Name', exact: true }).fill('Grace');
  await page.locator('#a [data-a2ui-id="secret"] input').fill('hunter2');
  await a.getByRole('textbox', { name: 'Notes' }).fill('Wrap it');

  const data = await page.evaluate(() => (document.getElementById('a') as any).getSurfaceData());
  expect(data).toMatchObject({ name: 'Grace', secret: 'hunter2', notes: 'Wrap it', items: [{ qty: '1' }, { qty: '2' }, { qty: '3' }] });
  // The data the agent may see is unchanged: the surface does not send its data model.
  expect(await page.evaluate(() => (document.getElementById('a') as any).getDataModel())).toBeUndefined();

  // A copy: changing it does not change the surface.
  expect(await page.evaluate(() => {
    const el = document.getElementById('a') as any;
    const copy = el.getSurfaceData();
    copy.name = 'Changed';
    copy.items.push({ label: 'Extra' });
    const again = el.getSurfaceData();
    return [again.name, again.items.length];
  })).toEqual(['Grace', 3]);
  await expect(a.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Grace');

  await a.getByRole('button', { name: 'Send' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__sent.length)).toBe(1);
  const [{ surface, detail }] = await page.evaluate(() => (window as any).__sent);
  expect(surface).toBe('a');
  expect(detail.dataModel).toBeUndefined();
  expect(detail.message.action).toMatchObject({ name: 'send', context: { name: 'Grace' } });
  expect(JSON.stringify(detail)).not.toContain('hunter2');
  expect(JSON.stringify(detail)).not.toContain('Wrap it');
});

test('getSurfaceData matches the sent data model of a surface that sends it', async ({ page }) => {
  await open(page);
  await page.locator('#c').getByRole('textbox', { name: 'Sent field' }).fill('typed');
  const [own, sent] = await page.evaluate(() => {
    const el = document.getElementById('c') as any;
    return [el.getSurfaceData(), el.getDataModel().surfaces.sent];
  });
  expect(own).toEqual({ text: 'typed' });
  expect(own).toEqual(sent);
  // No surface bound: nothing to read.
  expect(await page.evaluate(() => (document.createElement('void-a2ui-surface') as any).getSurfaceData())).toBeUndefined();
});
