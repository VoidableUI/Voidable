// SPDX-License-Identifier: MIT
//
// `@voidable/a2ui`: what A2UI 1.0 asks of a renderer, in a real browser: names and descriptions as the accessibility
// tree has them, Markdown, dates with a zone, warnings, choices as radio buttons and chips, openUrl, and the layout.
import { test, expect, settle, type Page } from '../helpers/test';
import { addAxe } from '../helpers/axe';


async function open(page: Page, scheme = 'dark', width = 1280): Promise<void> {
  await page.setViewportSize({ width, height: 1000 });
  await page.goto(`/a2ui-v1?theme=${scheme}`);
  await expect(page.locator('void-a2ui-surface void-toggle')).toHaveCount(7);
  await page.waitForFunction(() => typeof (window as any).__settle === 'function', undefined, { polling: 50 });
  await settle(page);
}

const model = (page: Page) =>
  page.evaluate(() => (document.getElementById('card') as any).getDataModel().surfaces.card as Record<string, any>);

test('names, describes and hides components as the agent says', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('button', { name: 'Send order', exact: true })).toBeVisible();
  const mail = page.getByRole('textbox', { name: 'Billing email', exact: true });
  await expect(mail).toHaveValue('ada@example.test');
  await expect(mail).toHaveAttribute('aria-description', 'A work address');
  // The visible label still leads to the field.
  await page.getByText('Email', { exact: true }).click();
  await expect(mail).toBeFocused();
  await expect(page.getByRole('button', { name: 'Hidden' })).toHaveCount(0);
  await expect(page.locator('.void-a2ui-caption')).toHaveAttribute('aria-live', 'polite');
  expect(await page.evaluate(() => (window as any).__errors)).toEqual([]);
});

test('shows Markdown, a date in the reader\'s zone and a warning', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('heading', { name: 'Order shirts', level: 2 })).toBeVisible();
  await expect(page.locator('.void-a2ui-markdown li')).toHaveText(['Printed on demand', 'Sent within two days']);
  await expect(page.locator('.void-a2ui-markdown strong')).toHaveText('size');
  // Code in Markdown shows every character as it is written.
  expect(await page.locator('.void-a2ui-markdown').first().evaluate((el) => getComputedStyle(el.appendChild(document.createElement('code'))).fontVariantLigatures)).toBe('none');

  const when = page.locator('input[type="datetime-local"]');
  const shown = await when.inputValue();
  expect(await page.evaluate((v) => new Date(v).toISOString(), shown)).toBe('2026-12-20T10:00:00.000Z');
  await when.fill('2026-12-24T18:30');
  await expect.poll(async () => (await model(page)).when).toMatch(/^2026-12-24T18:30:00[+-]\d{2}:\d{2}$/);
  // Before `min`.
  await when.fill('2026-11-01T08:00');
  expect(await when.evaluate((el: HTMLInputElement) => el.validity.rangeUnderflow)).toBe(true);

  await expect(page.locator('void-field-helper')).toHaveText('Not a work address');
  await expect(page.getByRole('textbox', { name: 'Billing email' })).not.toHaveAttribute('aria-invalid', 'true');
});

test('a warning goes and comes back with the data, in the field that is there', async ({ page }) => {
  await open(page);
  const mail = page.getByRole('textbox', { name: 'Billing email' });
  const helper = page.locator('void-field-helper');
  await mail.focus();
  const check = async (value: Record<string, unknown>) => {
    await page.evaluate((value) => (document.getElementById('card') as any).processPayload([{ version: '1.0', updateDataModel: { surfaceId: 'card', path: '/mailCheck', value } }]), value);
    await settle(page);
  };
  await check({ valid: true });
  await expect(helper).toHaveCount(0);
  await check({ valid: false, severity: 'warning', message: 'Looks unusual' });
  await expect(helper).toHaveText('Looks unusual');
  await check({ valid: false, severity: 'error', message: 'Not an address' });
  await expect(helper).toHaveCount(0);
  await expect(page.locator('.void-field-error')).toHaveText('Not an address');
  await expect(mail).not.toHaveAccessibleDescription(/Looks unusual/);
  await check({ valid: true });
  await expect(page.locator('.void-field-error')).toHaveCount(0);
  await expect(mail).toBeFocused();
});

test('a single choice is a radio group, chips are toggles', async ({ page }) => {
  await open(page);
  const size = page.getByRole('radiogroup', { name: 'Size' });
  await expect(size.getByRole('radio', { name: 'Medium' })).toBeChecked();
  await size.getByRole('radio', { name: 'Medium' }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(size.getByRole('radio', { name: 'Large' })).toBeChecked();
  await expect(size.getByRole('radio', { name: 'Medium' })).not.toBeChecked();
  expect((await model(page)).size).toEqual(['l']);

  const colours = page.getByRole('group', { name: 'Colours' });
  await colours.getByRole('button', { name: 'Sand' }).click();
  await colours.getByRole('button', { name: 'Black' }).click();
  await expect(colours.getByRole('button', { name: 'Sand' })).toHaveAttribute('aria-pressed', 'true');
  expect([...(await model(page)).colours].sort()).toEqual(['Navy', 'Sand']);
});

test('an action leaves as the A2UI envelope, with the data as edited', async ({ page }) => {
  await open(page);
  await page.getByRole('textbox', { name: 'Billing email' }).fill('grace@example.test');
  expect(await page.evaluate(() => (window as any).__sent)).toEqual([]);
  await page.getByRole('button', { name: 'Send order' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__sent.length)).toBe(1);
  const [{ message, dataModel }] = await page.evaluate(() => (window as any).__sent);
  expect(message).toMatchObject({ version: '1.0', action: { name: 'send', surfaceId: 'card', sourceComponentId: 'send' } });
  expect(dataModel.surfaces.card.mail).toBe('grace@example.test');
});

test('a card sent again is one error envelope, and deleteSurface in front of it replaces the card', async ({ page }) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const el = document.createElement('void-a2ui-surface') as any;
    const sent: any[] = [];
    const errors: any[] = [];
    el.addEventListener('void-a2ui-message', (e: CustomEvent) => sent.push(e.detail.message));
    el.addEventListener('void-a2ui-error', (e: CustomEvent) => errors.push(e.detail.code));
    document.querySelector('main')!.append(el);
    const card = (label: string) => ({
      version: '1.0',
      createSurface: {
        surfaceId: 'main',
        catalogId: 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
        dataModel: { name: '' },
        components: [{ id: 'root', component: 'TextField', label, value: { '@path': '/name' } }],
      },
    });
    el.id = 'replaced';
    el.payload = [card('First name')];
    await el.updateComplete;
    el.payload = [card('Second name')];
    await el.updateComplete;
    (window as any).__replace = () => {
      el.payload = [{ version: '1.0', deleteSurface: { surfaceId: 'main' } }, card('Second name')];
    };
    (window as any).__replaced = { sent, errors };
    return { sent, errors };
  });
  expect(result.sent.map((m) => m.error)).toEqual([
    { code: 'INTEGRITY_ERROR', message: expect.stringContaining('already exists'), surfaceId: 'main' },
  ]);
  expect(result.errors).toEqual(['INTEGRITY_ERROR']);

  // The field still has focus when its card is replaced: the typed text goes with the old card.
  const surface = page.locator('#replaced');
  await surface.getByRole('textbox', { name: 'First name' }).fill('Ada');
  await page.evaluate(() => (window as any).__replace());
  await expect(surface.getByRole('textbox', { name: 'Second name' })).toHaveValue('');
  await expect(surface.getByRole('textbox')).toHaveCount(1);
  await settle(page);
  expect(await page.evaluate(() => (window as any).__replaced)).toEqual(result);
});

test('an expression that fails names its component, also after typing', async ({ page }) => {
  await open(page);
  await page.evaluate(async () => {
    const el = document.createElement('void-a2ui-surface') as any;
    const errors: any[] = [];
    const sent: any[] = [];
    el.addEventListener('void-a2ui-error', (e: CustomEvent) => errors.push(e.detail.componentId));
    el.addEventListener('void-a2ui-message', (e: CustomEvent) => sent.push(e.detail.message.error));
    document.querySelector('main')!.append(el);
    const field = (id: string, label: string) => ({
      id, component: 'TextField', label, value: { '@path': `/${id}` },
      checks: [{ condition: { '@call': 'regex', args: { value: { '@path': `/${id}` }, pattern: '(' } }, message: 'Not valid' }],
    });
    const date = (path: string) => ({ '@call': 'formatDate', args: { value: { '@path': path }, format: 'yyyy' } });
    el.id = 'faulty';
    el.payload = [{
      version: '1.0',
      createSurface: {
        surfaceId: 'faulty',
        catalogId: 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
        dataModel: { first: 'a', second: 'b', items: [{ day: '2026-12-20' }, { day: null }, { day: null }] },
        components: [
          { id: 'root', component: 'Column', children: ['first', 'second', 'prop', 'list'] },
          field('first', 'First'),
          field('second', 'Second'),
          { id: 'prop', component: 'Text', text: { '@call': 'formatString', args: { value: '${nope(value: 1)}' } } },
          { id: 'list', component: 'List', children: { path: '/items', componentId: 'row' } },
          { id: 'row', component: 'Text', text: date('day') },
        ],
      },
    }];
    await el.updateComplete;
    (window as any).__faulty = { errors, sent };
  });
  await settle(page);
  const take = () =>
    page.evaluate(() => {
      const { errors, sent } = (window as any).__faulty;
      return { errors: errors.splice(0), sent: sent.splice(0) };
    });
  const first = await take();
  expect([...first.errors].sort()).toEqual(['first', 'prop', 'row', 'second']);
  expect(first.sent.map((e: any) => e.componentId)).toEqual(first.errors);

  const surface = page.locator('#faulty');
  for (const [name, id] of [['Second', 'second'], ['First', 'first']]) {
    await surface.getByRole('textbox', { name }).focus();
    await page.keyboard.press('End');
    await page.keyboard.press('x');
    await settle(page);
    await expect.poll(() => page.evaluate(() => (window as any).__faulty.errors.length)).toBe(1);
    const typed = await take();
    expect(typed.errors).toEqual([id]);
    expect(typed.sent).toEqual([expect.objectContaining({ code: 'EXPRESSION_ERROR', surfaceId: 'faulty', componentId: id })]);
  }
});

test('a component inside itself draws nothing, and the rest of the card is there', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(e.message));
  await open(page);
  await page.evaluate(() => {
    const el = document.createElement('void-a2ui-surface') as any;
    el.id = 'cycle';
    document.querySelector('main')!.append(el);
    el.processPayload([{ version: '1.0', createSurface: {
      surfaceId: 'cycle', catalogId: 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
      components: [
        { id: 'root', component: 'Column', children: ['hello', 'loop'] },
        { id: 'hello', component: 'Text', text: 'Still here' },
        { id: 'loop', component: 'Card', child: 'root' },
      ] } }]);
  });
  await settle(page);
  const surface = page.locator('#cycle');
  await expect(surface.getByText('Still here')).toBeVisible();
  await expect(surface.locator('[data-a2ui-id="root"]')).toHaveCount(1);
  // Nothing in the card: no element and no text where the cycle closes.
  const loop = surface.locator('[data-a2ui-id="loop"]');
  await expect(loop).toHaveText('');
  expect(await loop.evaluate((el) => Array.from(el.querySelectorAll('*')).filter((c) => !c.matches('void-card-body') && c.getClientRects().length > 0).map((c) => c.tagName))).toEqual([]);
  const errors = () => page.evaluate(() => (window as any).__errors.splice(0).map((e: any) => `${e.surfaceId} ${e.code}`));
  expect(await errors()).toEqual(['cycle CYCLIC_REFERENCE']);

  await page.evaluate(() => (document.getElementById('cycle') as any).processPayload([{ version: '1.0', updateComponents: {
    surfaceId: 'cycle', components: [{ id: 'loop', component: 'Card', child: 'end' }, { id: 'end', component: 'Text', text: 'Real child' }] } }]));
  await settle(page);
  await expect(loop.getByText('Real child')).toBeVisible();
  expect(await errors()).toEqual([]);
  expect(problems).toEqual([]);
});

test('openUrl asks the page first', async ({ page, context }) => {
  await open(page);
  await page.getByRole('button', { name: 'Terms' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__urls)).toEqual(['https://example.test/terms']);
  expect(context.pages()).toHaveLength(1);
});

for (const scheme of ['dark', 'light']) {
  for (const width of [1280, 375]) {
    test(`is accessible and stays in its card (${scheme}, ${width}px)`, async ({ page }, info) => {
      await open(page, scheme, width);
      await addAxe(page);
      const violations = await page.evaluate(async () =>
        (await (window as any).axe.run('void-a2ui-surface')).violations.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.target).join(' ')}`),
      );
      expect(violations).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await info.attach('card', { body: await page.locator('#card').screenshot({ path: info.outputPath('card.png') }), contentType: 'image/png' });
    });
  }
}
