// SPDX-License-Identifier: MIT
//
// What a combobox can hold beside its text: a control of the author at the start, the X that empties it, the arrow,
// options with an icon and a second text, a line between options; and select-only, choosing without typing.
import { test, expect, expectPerceivable, load, settle, type Page } from '../helpers/test';
import { coarse } from '../helpers/pointers';
import { addAxe } from '../helpers/axe';

const changes = (page: Page) => page.evaluate(() => (window as any).changes.splice(0) as [string, string][]);
const value = (page: Page, id: string) => page.evaluate((i) => (document.getElementById(i) as any).value as string, id);
const isOpen = (page: Page, id: string) => page.evaluate((i) => (document.getElementById(i) as any).open as boolean, id);
const field = (page: Page, id: string) => page.locator(`#${id} [role=combobox]`);
const clear = (page: Page, id: string) => page.locator(`#${id}`).getByRole('button', { name: 'Clear' });
const arrow = (page: Page, id: string) => page.locator(`#${id} .void-combobox-arrow`);
const box = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!;

test.beforeEach(async ({ page }) => {
  await load(page, '/combobox-parts');
});

test.describe('start part', () => {
  test('works by pointer and keyboard, comes before the text in Tab order, and never opens the list', async ({ page }) => {
    const order = await page.evaluate(() => [...document.getElementById('status')!.children].map((c) => c.localName));
    expect(order.indexOf('void-combobox-start')).toBe(0);
    expect(order.indexOf('input')).toBeLessThan(order.indexOf('void-combobox-content'));

    await page.locator('#emoji').click();
    await settle(page);
    expect(await isOpen(page, 'status')).toBe(false);
    await page.locator('#emoji').focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    expect(await page.evaluate(() => (window as any).emoji)).toBe(3);
    expect(await isOpen(page, 'status')).toBe(false);

    await page.keyboard.press('Tab');
    await expect(field(page, 'status')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(page.locator('#emoji')).toBeFocused();
    expect(await changes(page)).toEqual([]);
  });

  test('is as high as the field, and the ring of the field is around the whole', async ({ page }) => {
    const frame = await box(page, '#status .void-combobox-frame');
    const start = await box(page, '#emoji');
    expect(frame.height - start.height).toBeCloseTo(2, 0);
    expect(start.x - frame.x).toBeCloseTo(1, 0);
    const host = await box(page, '#status');
    expect(frame.width).toBeCloseTo(host.width, 0);
    // The same height and text position as a combobox with nothing in it.
    expect(frame.height).toBeCloseTo((await box(page, '#plain input')).height, 0);

    const shadow = () => page.locator('#status .void-combobox-frame').evaluate((el) => getComputedStyle(el).boxShadow);
    const rest = await shadow();
    await field(page, 'status').focus();
    await expect.poll(shadow).not.toBe(rest);
    expect(await field(page, 'status').evaluate((el) => getComputedStyle(el).boxShadow)).toBe('none');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Shift+Tab');
    await expect.poll(shadow).toBe(rest);
    expect(await page.locator('#emoji').evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
  });

  test('a popover with an emoji picker opens from it, over the field, and leaves the combobox alone', async ({ page }) => {
    await page.evaluate(() => {
      document.querySelector('#country')!.insertAdjacentHTML('afterbegin', `<void-combobox-start><void-popover id="pop" close-on-select>
        <void-popover-trigger><void-button id="pop-b" type="button" variant="ghost" aria-label="Choose an emoji">🙂</void-button></void-popover-trigger>
        <void-popover-content><void-emoji-picker></void-emoji-picker></void-popover-content></void-popover></void-combobox-start>`);
      (window as any).picked = [];
      document.getElementById('pop')!.addEventListener('void-select', (e) => (window as any).picked.push((e as CustomEvent).detail.value));
    });
    await settle(page);
    const frame = await box(page, '#country .void-combobox-frame');
    expect(frame.height - (await box(page, '#pop-b')).height).toBeCloseTo(2, 0);
    await page.locator('#pop-b').click();
    await expectPerceivable(page.locator('#pop void-emoji-picker'));
    expect(await isOpen(page, 'country')).toBe(false);
    await page.locator('#pop void-emoji-picker').getByRole('gridcell').first().click();
    await expect.poll(() => page.evaluate(() => (window as any).picked.length)).toBe(1);
    await expect.poll(() => page.evaluate(() => (document.getElementById('pop') as any).open)).toBe(false);
    expect(await isOpen(page, 'country')).toBe(false);
    expect(await value(page, 'country')).toBe('de');
    expect(await changes(page)).toEqual([]);
  });

  test('a part that arrives later goes before the text without losing the focus or what was typed', async ({ page }) => {
    const input = field(page, 'plain');
    await input.click();
    await input.pressSequentially('al');
    await page.evaluate(() => {
      const part = document.createElement('void-combobox-start');
      part.innerHTML = '<button type="button" id="late">x</button>';
      document.getElementById('plain')!.prepend(part);
    });
    await settle(page);
    const order = () => page.evaluate(() => [...document.getElementById('plain')!.children].map((c) => c.localName));
    expect((await order())[0]).toBe('void-combobox-start');
    expect((await order()).indexOf('input')).toBeGreaterThan(0);
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('al');
    // And when it is written last, the field still follows it.
    await page.evaluate(() => {
      const host = document.getElementById('plain')!;
      host.append(host.querySelector('void-combobox-start')!);
    });
    await settle(page);
    const names = await order();
    expect(names.indexOf('input')).toBeGreaterThan(names.indexOf('void-combobox-start'));
    await expect(input).toBeFocused();
  });
});

test.describe('the X', () => {
  test('choosing, free text and clearing each fire one void-change', async ({ page }) => {
    const input = field(page, 'status');
    await expect(clear(page, 'status')).toHaveCount(0);
    await input.click();
    await page.locator('#status').getByRole('option', { name: /Commuting/ }).click();
    await expect(input).toHaveValue('Commuting');
    expect(await changes(page)).toEqual([['status', 'Commuting']]);

    await input.fill('Deep work');
    await input.press('Enter');
    expect(await changes(page)).toEqual([['status', 'Deep work']]);

    await clear(page, 'status').click();
    await settle(page);
    expect(await changes(page)).toEqual([['status', '']]);
    await expect(input).toHaveValue('');
    await expect(input).toBeFocused();
    await expect(clear(page, 'status')).toHaveCount(0);
    expect(await isOpen(page, 'status')).toBe(false);
  });

  test('takes the focus to the field from elsewhere without opening the list, also from the keyboard', async ({ page }) => {
    await clear(page, 'country').click();
    await settle(page);
    await expect(field(page, 'country')).toBeFocused();
    expect(await isOpen(page, 'country')).toBe(false);
    expect(await changes(page)).toEqual([['country', '']]);

    await page.evaluate(() => ((document.getElementById('country') as any).value = 'fr'));
    await field(page, 'country').press('Tab');
    await expect(clear(page, 'country')).toBeFocused();
    await page.keyboard.press('Enter');
    await settle(page);
    await expect(field(page, 'country')).toBeFocused();
    expect(await isOpen(page, 'country')).toBe(false);
    expect(await changes(page)).toEqual([['country', '']]);
  });

  test('gives up text that was not committed, in one change', async ({ page }) => {
    const input = field(page, 'status');
    await page.evaluate(() => ((document.getElementById('status') as any).value = 'Busy'));
    await input.click();
    await input.fill('Busy until');
    await clear(page, 'status').click();
    await settle(page);
    expect(await changes(page)).toEqual([['status', '']]);
    await expect(input).toHaveValue('');
  });

  test('a value the application sets in its answer shows', async ({ page }) => {
    for (const [id, next, shown] of [['status', 'Available', 'Available'], ['country', 'fr', 'France']] as const) {
      await page.evaluate(([i, n]) => {
        const el = document.getElementById(i!) as any;
        el.value = i === 'status' ? 'Busy' : 'de';
        el.addEventListener('void-change', (e: CustomEvent) => { if (!e.detail.value) el.value = n; });
      }, [id, next]);
      await clear(page, id).click();
      await settle(page);
      expect(await value(page, id)).toBe(next);
      await expect(field(page, id)).toHaveValue(shown);
      expect(await changes(page)).toEqual([[id, '']]);
      await expect(clear(page, id)).toBeVisible();
    }
  });

  test('a disabled field has none', async ({ page }) => {
    await page.evaluate(() => ((document.getElementById('country') as any).disabled = true));
    await expect(clear(page, 'country')).toHaveCount(0);
  });
});

test('the arrow opens and closes the list, and the focus is in the field', async ({ page }) => {
  await arrow(page, 'country').click();
  await settle(page);
  expect(await isOpen(page, 'country')).toBe(true);
  await expect(field(page, 'country')).toBeFocused();
  await arrow(page, 'country').click();
  await settle(page);
  expect(await isOpen(page, 'country')).toBe(false);
  await expect(field(page, 'country')).toBeFocused();
  // A combobox that asks for none of this has no arrow and no frame.
  await expect(page.locator('#plain').locator('.void-combobox-arrow, .void-combobox-frame')).toHaveCount(0);
  await page.evaluate(() => ((document.getElementById('plain') as any).showArrow = true));
  await arrow(page, 'plain').click();
  expect(await isOpen(page, 'plain')).toBe(true);
});

test('the list lies under the whole field, in a dialog too, and in right-to-left', async ({ page }) => {
  const aligned = async (id: string) => {
    await expectPerceivable(page.locator(`#${id} void-combobox-content`));
    await expect.poll(async () => {
      const list = await box(page, `#${id} void-combobox-content`);
      const frame = await box(page, `#${id} .void-combobox-frame`);
      return Math.max(Math.abs(list.x - frame.x), Math.abs(list.width - frame.width)) <= 1 && list.y >= frame.y + frame.height;
    }).toBe(true);
  };
  await arrow(page, 'status').click();
  await aligned('status');
  await page.keyboard.press('Escape');
  await page.evaluate(() => (document.documentElement.dir = 'rtl'));
  const frame = await box(page, '#status .void-combobox-frame');
  expect((await box(page, '#emoji')).x).toBeGreaterThan(frame.x + frame.width / 2);
  expect((await box(page, '#status .void-combobox-arrow')).x).toBeLessThan(frame.x + frame.width / 2);
  await arrow(page, 'status').click();
  await aligned('status');
  await page.keyboard.press('Escape');

  await page.evaluate(() => {
    document.documentElement.dir = 'ltr';
    document.body.insertAdjacentHTML('beforeend', `<void-dialog id="dlg" open><void-dialog-title>Status</void-dialog-title><void-dialog-body>
      <void-combobox id="inner" aria-label="Status" clearable value="a"><void-combobox-start><void-button variant="ghost" aria-label="Emoji">🙂</void-button></void-combobox-start>
      <void-combobox-content><void-option value="a">Alpha</void-option></void-combobox-content></void-combobox></void-dialog-body></void-dialog>`);
  });
  await settle(page);
  await arrow(page, 'inner').click();
  await aligned('inner');
  await page.keyboard.press('Escape');
  expect(await isOpen(page, 'inner')).toBe(false);
  expect(await page.evaluate(() => (document.getElementById('dlg') as any).open)).toBe(true);
});

for (const attrs of ['', 'clearable']) {
  test(`a list opened while its dialog is still growing ends as wide as the field (${attrs || 'plain'})`, async ({ page }) => {
    // The dialog focuses the field, which opens the list, in the first frame of its entrance.
    await page.evaluate((a) => {
      document.body.insertAdjacentHTML('beforeend', `<void-dialog open><void-dialog-title>Status</void-dialog-title><void-dialog-body>
        <void-combobox id="inner" aria-label="Status" ${a}><void-combobox-content><void-option value="a">Alpha</void-option></void-combobox-content></void-combobox></void-dialog-body></void-dialog>`);
    }, attrs);
    await expect.poll(() => isOpen(page, 'inner')).toBe(true);
    await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0);
    const anchor = attrs ? '#inner .void-combobox-frame' : '#inner > input';
    await expect.poll(async () => Math.abs((await box(page, '#inner void-combobox-content')).width - (await box(page, anchor)).width)).toBeLessThanOrEqual(1);
  });
}

test.describe('options', () => {
  test('only the label is shown in the field and filtered; both texts are read', async ({ page }) => {
    const input = field(page, 'status');
    await input.click();
    const option = page.locator('#status').getByRole('option', { name: /Commuting/ });
    await expect(option).toHaveAccessibleName('Commuting 30 minutes');
    await input.pressSequentially('minutes');
    await expect(page.locator('#status void-option:visible')).toHaveCount(0);
    await input.fill('comm');
    await expect(page.locator('#status void-option:visible')).toHaveCount(1);
    await input.press('ArrowDown');
    await input.press('Enter');
    await expect(input).toHaveValue('Commuting');
  });

  test('a line shows between two shown options only', async ({ page }) => {
    const line = page.locator('#country void-combobox-separator');
    const input = field(page, 'country');
    await input.click();
    await expect(line).not.toHaveAttribute('hidden');
    expect((await box(page, '#country void-combobox-separator')).height).toBeGreaterThan(0);
    await input.pressSequentially('other');
    await expect(line).toHaveAttribute('hidden', '');
    await input.fill('germ');
    await expect(line).toHaveAttribute('hidden', '');
    await input.fill('r');
    await expect(line).not.toHaveAttribute('hidden');
  });
});

test.describe('select-only', () => {
  test('the whole field opens the list, nothing is editable, and the X empties it', async ({ page }) => {
    const f = field(page, 'after');
    await expect(f).toHaveAccessibleName('Clear after');
    await expect(f).toHaveText('Select...');
    await f.click();
    await settle(page);
    await expect(f).toHaveAttribute('aria-expanded', 'true');
    await expect(f).toBeFocused();
    expect(await page.evaluate(() => !document.activeElement!.matches('input, textarea, select, [contenteditable]') && !(document.activeElement as HTMLElement).isContentEditable)).toBe(true);
    await f.click();
    await expect(f).toHaveAttribute('aria-expanded', 'false');
    await f.click();
    await page.locator('#after').getByRole('option', { name: /24 hours/ }).click();
    await expect(f).toHaveText('24 hours');
    await expect(f).toBeFocused();
    expect(await changes(page)).toEqual([['after', '1d']]);
    expect(await page.evaluate(() => new FormData(document.getElementById('f') as HTMLFormElement).get('after'))).toBe('1d');

    await clear(page, 'after').click();
    await settle(page);
    await expect(f).toHaveText('Select...');
    await expect(f).toBeFocused();
    expect(await isOpen(page, 'after')).toBe(false);
    expect(await changes(page)).toEqual([['after', '']]);
  });

  test('keys: Enter, Space and arrows open; letters jump; Enter, Space and Tab choose; Escape does not', async ({ page }) => {
    const f = field(page, 'after');
    const active = page.locator('#after void-option[active]');
    await f.focus();
    expect(await isOpen(page, 'after')).toBe(false);
    for (const key of ['Enter', 'Space', 'ArrowDown', 'ArrowUp', 'Home', 'End']) {
      await f.press(key);
      await expect(f, key).toHaveAttribute('aria-expanded', 'true');
      await expect(active, key).toHaveAttribute('value', key === 'End' || key === 'ArrowUp' ? 'date' : '30m');
      await f.press('Escape');
      await expect(f, key).toHaveAttribute('aria-expanded', 'false');
    }
    expect(await changes(page)).toEqual([]);

    // A letter opens the list on the option that begins with it.
    await f.press('p');
    await expect(active).toHaveAttribute('value', 'date');
    await f.press('Home');
    await expect(active).toHaveAttribute('value', '30m');
    // The ends stop, and a disabled option is passed over.
    await f.press('ArrowUp');
    await expect(active).toHaveAttribute('value', '30m');
    await f.press('ArrowDown');
    await f.press('ArrowDown');
    await expect(active).toHaveAttribute('value', '1d');
    await f.press('ArrowDown');
    await expect(active).toHaveAttribute('value', 'date');
    await f.press('ArrowUp');
    await f.press('Space');
    await expect(f).toHaveText('24 hours');
    expect(await changes(page)).toEqual([['after', '1d']]);

    await f.press('ArrowDown');
    await expect(active).toHaveAttribute('value', '1d');
    await f.press('Enter');
    expect(await changes(page)).toEqual([]);

    await f.press('ArrowDown');
    await f.press('Home');
    await f.press('Tab');
    await settle(page);
    await expect(f).toHaveText('30 minutes');
    await expect(clear(page, 'after')).toBeFocused();
    expect(await isOpen(page, 'after')).toBe(false);
    expect(await changes(page)).toEqual([['after', '30m']]);
  });

  test('a press outside and a disabled fieldset', async ({ page }) => {
    const f = field(page, 'after');
    await f.click();
    await f.press('End');
    await page.mouse.click(5, 5);
    await settle(page);
    expect(await isOpen(page, 'after')).toBe(false);
    expect(await changes(page)).toEqual([]);
    await page.evaluate(() => {
      const set = document.createElement('fieldset');
      set.disabled = true;
      const el = document.getElementById('after')!;
      el.replaceWith(set);
      set.append(el);
    });
    await settle(page);
    await expect(f).toHaveAttribute('aria-disabled', 'true');
    await expect(f).toHaveAttribute('tabindex', '-1');
  });
});

test('axe finds nothing, closed and open', async ({ page }) => {
  await addAxe(page);
  const violations = () => page.evaluate(async () => {
    const r = await (window as any).axe.run(document.getElementById('f'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] });
    return r.violations.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.html).join(' | ')}`);
  });
  await page.evaluate(() => ((document.getElementById('after') as any).value = '1d'));
  await settle(page);
  expect(await violations()).toEqual([]);
  for (const id of ['status', 'after']) {
    await arrow(page, id).click();
    await expectPerceivable(page.locator(`#${id} void-combobox-content`));
    // The contrast is of the colours at rest, not of a list or a highlight that is still fading in.
    await expect.poll(() => page.evaluate((i) => document.getElementById(i)!.getAnimations({ subtree: true }).length, id)).toBe(0);
    expect(await violations(), id).toEqual([]);
    await page.keyboard.press('Escape');
  }
});

for (const engine of ['turbo', 'morphdom', 'alpine'] as const) {
  test(`a morph keeps the start control, the focus and the edit (${engine})`, async ({ page }) => {
    const markup = (rev: number) => `<p id="rev">rev ${rev}</p><void-combobox id="m" aria-label="Status" allow-custom clearable value="Busy">
      <void-combobox-start><button type="button" id="m-start" aria-label="Emoji">x</button></void-combobox-start>
      <void-combobox-content><void-option value="a">Alpha</void-option></void-combobox-content></void-combobox>`;
    await load(page, `/morph-${engine}`);
    await page.evaluate((html) => (window as any).__morph.render(html), markup(1));
    await settle(page);
    const input = page.locator('#m input[role=combobox]');
    await input.click();
    await input.fill('Alph');
    await page.evaluate(() => ((window as any).startNode = document.getElementById('m-start')));
    await page.evaluate((html) => (window as any).__morph.morph(html), markup(2));
    await settle(page);
    await expect(page.locator('#rev')).toHaveText('rev 2');
    expect(await page.evaluate(() => (window as any).startNode === document.getElementById('m-start') && (window as any).startNode.isConnected)).toBe(true);
    expect(await page.evaluate(() => [...document.getElementById('m')!.children].map((c) => c.localName).filter((n) => /start|input|content/.test(n)))).toEqual(['void-combobox-start', 'input', 'void-combobox-content']);
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('Alph');
  });
}

coarse('touch: the start control and the X are 44px, a tap on them opens no list, and select-only focuses nothing editable', async ({ page }) => {
  await load(page, '/combobox-parts');
  const target = (selector: string) => page.locator(selector).evaluate((el) => {
    const after = getComputedStyle(el, '::after');
    const r = el.getBoundingClientRect();
    return [Math.max(r.width, parseFloat(after.width) || 0), Math.max(r.height, parseFloat(after.height) || 0)];
  });
  for (const selector of ['#emoji', '#country .void-combobox-clear']) {
    const [w, h] = await target(selector);
    expect(w, selector).toBeGreaterThanOrEqual(43.9);
    expect(h, selector).toBeGreaterThanOrEqual(43.9);
  }
  await page.locator('#emoji').tap();
  await settle(page);
  await expect.poll(() => page.evaluate(() => (window as any).emoji)).toBe(1);
  expect(await isOpen(page, 'status')).toBe(false);

  await field(page, 'after').tap();
  await expect(field(page, 'after')).toHaveAttribute('aria-expanded', 'true');
  expect(await page.evaluate(() => document.activeElement!.matches('input, textarea, [contenteditable]'))).toBe(false);
  await page.locator('#after').getByRole('option', { name: /1 hour/ }).tap();
  await expect(field(page, 'after')).toHaveText('1 hour');
  await clear(page, 'after').tap();
  await expect(field(page, 'after')).toHaveText('Select...');
  expect(await isOpen(page, 'after')).toBe(false);
  expect(await changes(page)).toEqual([['after', '1h'], ['after', '']]);
});
