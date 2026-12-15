// SPDX-License-Identifier: MIT
//
// <void-option-group> in a combobox and a multiselect: options under headings that keys, typing, filtering and
// the mouse treat as one list, announced as named groups, and kept through server morphs.
import { createRequire } from 'node:module';
import { test, expect, load, settle, type Page } from '../helpers/test';

const require = createRequire(import.meta.url);

const active = (page: Page, id: string) => page.locator(`#${id} void-option[active]`);

test.describe('option groups', () => {
  test.beforeEach(async ({ page }) => {
    await load(page, '/option-groups');
  });

  test('each group is a named group of the listbox, and its label is not an option', async ({ page }) => {
    await page.locator('#combo input').click();
    const list = page.getByRole('listbox', { name: 'Model' });
    await expect(list.getByRole('group')).toHaveCount(2);
    await expect(list.getByRole('group', { name: 'Curated' }).getByRole('option')).toHaveText(['Large', 'Small']);
    await expect(list.getByRole('group', { name: 'Discovered' }).getByRole('option')).toHaveText(['Local', 'Lab']);
    await expect(list.getByRole('option')).toHaveCount(6);
    // axe reads colours, so not before the list has faded in.
    await expect(page.locator('#combo void-combobox-content')).toHaveCSS('opacity', '1');
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
    const violations = await page.evaluate(async () => (await (window as any).axe.run('#combo')).violations.map((v: { id: string }) => v.id));
    expect(violations).toEqual([]);
  });

  test('combobox: arrows cross groups in document order, skip disabled options and wrap', async ({ page }) => {
    const input = page.locator('#combo input');
    await input.click();
    for (const name of ['Automatic', 'Large', 'Local', 'Lab', 'Other', 'Automatic']) {
      await input.press('ArrowDown');
      await expect(active(page, 'combo')).toHaveText(name);
      await expect(input).toHaveAttribute('aria-activedescendant', (await active(page, 'combo').getAttribute('id'))!);
    }
    await input.press('ArrowUp');
    await input.press('ArrowUp');
    await expect(active(page, 'combo')).toHaveText('Lab');
    await input.press('Enter');
    await expect(input).toHaveValue('Lab');
    expect(await page.evaluate(() => new FormData(document.getElementById('f') as HTMLFormElement).get('model'))).toBe('lab');
  });

  test('combobox: filtering matches options only and hides an emptied group with its label', async ({ page }) => {
    const input = page.locator('#combo input');
    await input.click();
    await input.pressSequentially('lo');
    await expect(page.locator('#c1')).toBeHidden();
    await expect(page.getByText('Curated')).toBeHidden();
    await expect(page.getByText('Discovered')).toBeVisible();
    await expect(page.getByRole('option')).toHaveText(['Local']);
    await input.fill('discovered');
    await expect(page.locator('#c2')).toBeHidden();
    await expect(page.locator('#combo void-combobox-content')).toHaveAttribute('empty', '');
    await input.fill('');
    await expect(page.getByText('Curated')).toBeVisible();
    await expect(page.getByText('Discovered')).toBeVisible();
  });

  test('multiselect: arrows, Home, End and typing cross groups', async ({ page }) => {
    const trigger = page.locator('#multi [role=combobox]');
    await trigger.focus();
    await trigger.press('ArrowDown');
    for (const [key, name] of [['ArrowDown', 'X band'], ['ArrowDown', 'S band'], ['Home', 'Any'], ['End', 'S band'], ['x', 'X band']] as const) {
      await trigger.press(key);
      await expect(active(page, 'multi'), key).toHaveText(name);
    }
    await trigger.press('Enter');
    expect(await page.evaluate(() => (document.getElementById('multi') as any).value)).toEqual(['x']);
  });

  for (const [id, control, label] of [['combo', 'input', 'Curated'], ['multi', '[role=combobox]', 'Downlink']] as const) {
    test(`${id}: a press on a label chooses nothing, keeps the list open and the focus in the field; an option under it is chosen`, async ({ page }) => {
      const field = page.locator(`#${id} ${control}`);
      await field.click();
      await page.getByText(label, { exact: true }).click();
      await expect(page.locator(`#${id}`)).toHaveAttribute('open', '');
      await expect(field).toBeFocused();
      await expect(page.locator(`#${id} void-option[aria-selected]`)).toHaveCount(0);
      const option = page.locator(`#${id} void-option-group void-option`).first();
      await option.click();
      await expect(option).toHaveAttribute('aria-selected', 'true');
    });

    test(`${id}: an option in a group is drawn as one outside`, async ({ page }) => {
      await page.locator(`#${id} ${control}`).click();
      const [loose, grouped] = await page.evaluate((i) => {
        const read = (el: Element) => {
          const c = getComputedStyle(el);
          const box = getComputedStyle(el, '::before');
          return [c.display, c.padding, c.fontSize, c.color, c.cursor, c.minBlockSize, el.getBoundingClientRect().height, box.content, box.width];
        };
        const all = document.querySelectorAll(`#${i} void-option`);
        return [read(all[0]!), read(all[1]!)];
      }, id);
      expect(grouped).toEqual(loose);
    });
  }

  test('going back to the first option of a group brings its label into view', async ({ page }) => {
    const input = page.locator('#long input');
    await input.click();
    // Measured against the list's own box: Firefox's IntersectionObserver ignores its clipping in the top layer.
    const shown = (selector: string) =>
      page.evaluate((sel) => {
        const list = document.querySelector('#long void-combobox-content')!.getBoundingClientRect();
        const r = document.querySelector(sel)!.getBoundingClientRect();
        return r.top >= list.top && r.bottom <= list.bottom;
      }, selector);
    await input.press('ArrowUp'); // the last option
    await expect(active(page, 'long')).toHaveText('Model 12');
    await expect.poll(() => shown('#long-label')).toBe(false);
    await input.press('ArrowDown'); // wraps to the first
    await expect(active(page, 'long')).toHaveText('Model 1');
    await expect.poll(() => shown('#long void-option[active]')).toBe(true);
    await expect.poll(() => shown('#long-label')).toBe(true);
  });

  test('options and groups added, moved and removed while the list is open are wired, and no node is moved', async ({ page }) => {
    await page.locator('#combo input').click();
    await page.evaluate(() => {
      const c2 = document.getElementById('c2')!;
      (window as any).__order = [...document.querySelectorAll('#combo void-option')];
      c2.insertAdjacentHTML('afterend', '<void-option-group id="c3"><void-option-group-label>New</void-option-group-label></void-option-group>');
    });
    await settle(page);
    await expect(page.locator('#c3')).toBeHidden();
    await page.evaluate(() => document.getElementById('c3')!.append(document.querySelector('#c1 void-option[value=large]')!));
    await settle(page);
    await expect(page.getByRole('group', { name: 'New' }).getByRole('option')).toHaveText(['Large']);
    await page.evaluate(() => document.getElementById('c1')!.before(document.getElementById('c3')!));
    await settle(page);
    const input = page.locator('#combo input');
    await input.press('ArrowDown');
    await input.press('ArrowDown');
    await expect(active(page, 'combo')).toHaveText('Large');
    await page.evaluate(() => document.getElementById('c3')!.remove());
    await settle(page);
    await expect(active(page, 'combo')).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).__order.filter((o: Element) => o.isConnected).map((o: any) => o.value))).toEqual(
      await page.evaluate(() => [...document.querySelectorAll('#combo void-option')].map((o: any) => o.value)),
    );
  });
});

const list = (groups: Record<string, string[]>) =>
  Object.entries(groups).map(([name, items]) =>
    `<void-option-group><void-option-group-label>${name}</void-option-group-label>${items.map((v) => `<void-option value="${v}">${v}</void-option>`).join('')}</void-option-group>`).join('');
const app = (groups: Record<string, string[]>) =>
  `<void-combobox id="cb" aria-label="Model"><void-combobox-content>${list(groups)}</void-combobox-content></void-combobox>` +
  `<void-multiselect id="ms" aria-label="Bands"><void-multiselect-content>${list(groups)}</void-multiselect-content></void-multiselect>`;

for (const engine of ['turbo', 'morphdom', 'alpine']) {
  test(`${engine}: groups survive morphs while the list is open and filtered`, async ({ page }) => {
    await load(page, `/morph-${engine}`);
    const render = (method: 'render' | 'morph', html: string) =>
      page.evaluate(([m, h]) => (window as any).__morph[m!](h), [method, html]);
    await render('render', app({ One: ['alpha', 'beta'], Two: ['gamma'] }));
    await settle(page);
    const input = page.locator('#cb input');
    await input.click();
    await input.pressSequentially('a');
    await input.fill('gam');
    await settle(page);
    await page.evaluate(() => ((window as any).__groups = [...document.querySelectorAll('#cb void-option-group')]));
    // The server repeats itself: same nodes, same names, still filtered, still open.
    await render('morph', app({ One: ['alpha', 'beta'], Two: ['gamma'] }));
    await settle(page);
    expect(await page.evaluate(() => [...document.querySelectorAll('#cb void-option-group')].every((g, i) => g === (window as any).__groups[i]))).toBe(true);
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('gam');
    await expect(page.locator('#cb').getByRole('group')).toHaveCount(1);
    await expect(page.locator('#cb').getByRole('group', { name: 'Two' }).getByRole('option')).toHaveText(['gamma']);
    // The server changes the groups: renamed, reordered, one more.
    await render('morph', app({ Zero: ['omega'], Two: ['gamma', 'gamut'], One: ['alpha'] }));
    await settle(page);
    await expect(page.locator('#cb').getByRole('group')).toHaveCount(1);
    await expect(page.locator('#cb').getByRole('group', { name: 'Two' }).getByRole('option')).toHaveText(['gamma', 'gamut']);
    await input.fill('');
    await settle(page);
    const names = await page.evaluate(() =>
      [...document.querySelectorAll('#cb void-option-group')].map((g) => [g.getAttribute('role'), document.getElementById(g.getAttribute('aria-labelledby')!)?.textContent]));
    expect(names).toEqual([['group', 'Zero'], ['group', 'Two'], ['group', 'One']]);
  });
}
