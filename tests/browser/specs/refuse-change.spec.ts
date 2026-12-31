// SPDX-License-Identifier: MIT
//
// `preventDefault()` on a `void-change` the user caused puts the control back to what it was: the markup, the
// accessible state, what is drawn, the value the form sends and the validity. With a pointer, a label and the keyboard,
// in plain HTML (pages/refuse-change.html), in React (pages/react-refuse.html) and across a server morph.
import { test, expect, load, settle, focusedId, type Page } from '../helpers/test';

/** Everything of the page a refused change must leave alone. `focus` is the user's, and a popup was open. */
const read = (page: Page) => page.evaluate(() => {
  const skip = /^(tabindex|style|data-void-(align|position|placed|side))$/;
  const markup = (node: Node): string => {
    if (node instanceof Text) return node.data.trim();
    if (!(node instanceof Element) || node.matches('script, [hidden] [data-count], [data-void-announcer]')) return '';
    const attrs = [...node.attributes].filter((a) => !skip.test(a.name)).map((a) => `${a.name}=${a.value}`).sort();
    return `\n<${[node.localName, ...attrs].join(' ')}>${[...node.childNodes].map(markup).join('')}`;
  };
  const form = document.querySelector('form')!;
  return {
    markup: markup(document.querySelector('main')!),
    sent: [...new FormData(form)].map(([k, v]) => `${k}=${v}`),
    invalid: [...form.querySelectorAll(':invalid')].map((el) => `${el.localName} ${el.id} ${el.getAttribute('name')}`),
    native: [...document.querySelectorAll('input, select')].map((el) => [(el as HTMLInputElement).value, (el as HTMLInputElement).checked, (el as HTMLInputElement).indeterminate]),
  };
});
const heard = (page: Page) => page.evaluate(() => (window as any).heard.splice(0) as string[]);

type Act = (page: Page) => Promise<void>;
const ACTS: [name: string, id: string, act: Act][] = [
  ['checkbox, a click', 'checkbox', (p) => p.locator('#checkbox').click()],
  ['checkbox, Space', 'checkbox', (p) => p.locator('#checkbox').press('Space')],
  ['checkbox, a required one', 'needed', (p) => p.locator('#needed').click()],
  ['checkbox, the label around it', 'labelled', async (p) => {
    // Playwright takes the label for its control, the hidden input, which is inert.
    const at = (await p.locator('#around span:text-is("In a label")').boundingBox())!;
    await p.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  }],
  ['switch, its label', 'switch', (p) => p.locator('#for-switch').click()],
  ['switch, Enter', 'switch', (p) => p.locator('#switch').press('Enter')],
  ['toggle', 'toggle', (p) => p.locator('#toggle').click()],
  ['radio group, a click', 'radios', (p) => p.locator('#radios void-radio[value=b]').click()],
  ['radio group, an arrow key', 'radios', (p) => p.locator('#radios void-radio[value=a]').press('ArrowDown')],
  ['radio group, a required one with nothing chosen', 'none', (p) => p.locator('#none void-radio[value=b]').click()],
  ['radio', 'r2', (p) => p.locator('#r2').click()],
  ['checkbox group', 'checks', (p) => p.locator('#checks void-checkbox[value=b]').click()],
  ['toggle group', 'toggles', (p) => p.locator('#toggles void-toggle[value=b]').click()],
  ['segmented control, a click', 'segments', (p) => p.locator('#segments [value=b]').click()],
  ['segmented control, an arrow key', 'segments', (p) => p.locator('#segments [value=a]').press('ArrowRight')],
  ['select', 'select', async (p) => { await p.locator('#select select').selectOption('c'); }],
  ['combobox', 'combobox', async (p) => { await p.locator('#combobox input').press('ArrowDown'); await p.locator('#combobox void-option[value=b]').click(); }],
  ['combobox, the keyboard', 'combobox', async (p) => { await p.locator('#combobox input').focus(); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); }],
  ['combobox, the button that clears it', 'combobox', (p) => p.locator('#combobox .void-combobox-clear').click()],
  ['combobox, typed text and Tab', 'custom', async (p) => { await p.locator('#custom input').fill('Paris'); await p.keyboard.press('Tab'); }],
  ['multiselect, and its list stays open', 'multiselect', async (p) => {
    await p.locator('#multiselect .void-multiselect-trigger').click({ position: { x: 200, y: 8 } });
    await p.locator('#multiselect void-option[value=g]').click();
    await settle(p);
    await expect(p.locator('#multiselect')).toHaveAttribute('open', '');
    await p.keyboard.press('Escape');
  }],
  ['date picker, a day', 'date', async (p) => { await p.locator('#date .void-date-picker-icon').click(); await p.locator('#date [data-date="2026-03-20"]').click(); }],
  ['date picker, a typed date', 'date', async (p) => { await p.locator('#date input').fill('03/20/2026'); await p.locator('#date input').press('Enter'); if (await p.locator('#date').getAttribute('open') !== null) await p.keyboard.press('Escape'); }],
  ['time picker, a time of the list', 'time', async (p) => { await p.locator('#time .void-time-picker-icon').click(); await p.locator('#time [data-time="10:00"]').click(); }],
  ['time picker, a typed time', 'time', async (p) => { await p.locator('#time input').fill('9:15'); await p.locator('#time input').press('Enter'); if (await p.locator('#time').getAttribute('open') !== null) await p.keyboard.press('Escape'); }],
  ['calendar', 'calendar', (p) => p.locator('#calendar [data-date="2026-03-20"]').click()],
  ['tabs, a click', 'tabs', (p) => p.locator('#tabs void-tabs-trigger[value=b]').click()],
  ['tabs, the keyboard', 'tabs', async (p) => { await p.locator('#tabs void-tabs-trigger[value=a]').press('ArrowRight'); await p.keyboard.press('Enter'); }],
  ['tree', 'tree', async (p) => { await p.locator('#tree [value=a]').press('ArrowDown'); await p.keyboard.press('Enter'); }],
  ['pagination', 'pages', (p) => p.locator('#pages').getByRole('button', { name: '3' }).click()],
  ['table, a row', 'table', (p) => p.locator('#table [data-value=a] void-checkbox').click()],
  ['table, a native checkbox', 'table', (p) => p.locator('#table [data-value=b] input').click()],
  ['table, every row', 'table', (p) => p.locator('#table thead void-checkbox').click()],
  ['list, a click', 'list', (p) => p.locator('#sam void-checkbox').click()],
  ['list, Space', 'list', (p) => p.locator('#sam void-checkbox').press('Space')],
];

test.describe('plain HTML', () => {
  test.beforeEach(async ({ page }) => { await load(page, '/refuse-change'); });

  for (const [name, id, act] of ACTS) {
    test(name, async ({ page }) => {
      const before = await read(page);
      await act(page);
      await settle(page);
      expect(await heard(page)).toEqual([id]);
      expect(await read(page)).toEqual(before);

      // The form sends the old value.
      await page.evaluate(() => document.querySelector('form')!.requestSubmit());
      expect(await page.evaluate(() => (window as any).sent)).toEqual(before.sent);

      // Allowed, the same press still does what it says.
      await page.evaluate(() => { (window as any).refuse = false; });
      await act(page);
      await settle(page);
      expect(await heard(page)).toEqual([id]);
      expect((await read(page)).markup).not.toBe(before.markup);
    });
  }

  test('a required control nobody filled in is not marked invalid by a refused change', async ({ page }) => {
    await page.locator('#needed').click();
    await page.locator('#none void-radio[value=b]').click();
    await settle(page);
    await expect(page.locator('#needed')).not.toHaveAttribute('aria-invalid');
    await expect(page.locator('#none')).not.toHaveAttribute('aria-invalid');
    expect(await page.evaluate(() => (document.getElementById('form') as HTMLFormElement).checkValidity())).toBe(false);
  });

  test('an arrow key moves on from a radio that was refused', async ({ page }) => {
    await page.evaluate(() => {
      (window as any).refuse = false;
      document.getElementById('radios')!.addEventListener('void-change', (e) => { if ((e as CustomEvent).detail.value === 'b') e.preventDefault(); });
    });
    await page.locator('#radios void-radio[value=a]').press('ArrowDown');
    await expect(page.locator('#radios')).toHaveAttribute('value', 'a');
    await expect(page.locator('#radios void-radio[value=b]')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#radios')).toHaveAttribute('value', 'c');
  });

  test('the bar of a list: select all and clear, with the focus where it was', async ({ page }) => {
    await page.evaluate(() => { (window as any).refuse = false; });
    await page.locator('#sam void-checkbox').click();
    await settle(page);
    await page.evaluate(() => { (window as any).refuse = true; });
    await heard(page);
    const before = await read(page);
    for (const id of ['all', 'clear']) {
      await page.locator(`#${id}`).focus();
      await page.keyboard.press('Space');
      await settle(page);
      expect(await heard(page)).toEqual(['list']);
      expect(await read(page)).toEqual(before);
      expect(await focusedId(page)).toBe(id);
    }
    await page.locator('#ann').focus().catch(() => {});
    await page.locator('#sam void-checkbox').press('Escape');
    await settle(page);
    expect(await read(page)).toEqual(before);
  });

  test('nothing of a refused value is drawn or reflected, not even for a moment', async ({ page }) => {
    const writes = await page.evaluate(async () => {
      const seen: string[] = [];
      const ids = ['checkbox', 'radios', 'segments', 'tabs', 'list', 'bar'];
      const observer = new MutationObserver((records) => {
        for (const r of records) seen.push(`${(r.target as Element).id}.${r.attributeName}=${(r.target as Element).getAttribute(r.attributeName!)}`);
      });
      for (const id of ids) observer.observe(document.getElementById(id)!, { attributes: true, attributeFilter: ['checked', 'value', 'selecting', 'aria-checked'] });
      for (const q of ['#checkbox', '#radios [value=b]', '#segments [value=b]', '#tabs [value=b]', '#sam void-checkbox']) (document.querySelector(q) as HTMLElement).click();
      await (window as any).__settle();
      return seen;
    });
    expect(writes.filter((w) => /checked=(true|$)|value=b|selecting=$/.test(w))).toEqual([]);
  });
});

test.describe('React 19', () => {
  const state = async (page: Page) => JSON.parse((await page.locator('#state').textContent())!);
  const checked = (page: Page, selector: string) => page.evaluate((s) => [...document.querySelectorAll<HTMLInputElement>(s)].map((el) => el.checked), selector);

  test('an application that holds the value refuses, and then takes another', async ({ page }) => {
    await load(page, '/react-refuse');
    await page.locator('#topic-c').click();
    await page.locator('#plan void-radio[value=pro]').click();
    await page.locator('#country select').selectOption('b');
    await page.locator('#on').click();
    for (const r of ['x', 'y', 'z']) await page.locator(`#row-${r} void-checkbox`).click();
    await settle(page);
    expect(await page.evaluate(() => window.events.splice(0))).toEqual(['topic-c', 'plan', 'country', 'on', 'rows', 'rows', 'rows']);
    const shown = async () => {
      expect(await state(page)).toEqual({ topics: ['a', 'b'], rows: ['x', 'y'], plan: 'free', country: 'a', on: false });
      expect(await checked(page, '[id^=topic]')).toEqual([true, true, false]);
      expect(await checked(page, '#rows void-checkbox')).toEqual([true, true, false]);
      expect(await checked(page, '#plan void-radio')).toEqual([true, false, false]);
      await expect(page.locator('#country select')).toHaveValue('a');
      await expect(page.locator('#on')).not.toHaveAttribute('checked');
    };
    await shown();
    // Drawn again for another reason, it is the same.
    await page.evaluate(() => window.api.setDrawn(1));
    await settle(page);
    await shown();
    await page.locator('#save').click();
    expect(await page.evaluate(() => window.submits.at(-1))).toEqual([['topic', 'a'], ['topic', 'b'], ['plan', 'free'], ['country', 'a']]);

    await page.locator('#topic-a').click();
    await page.locator('#topic-c').click();
    await page.locator('#plan void-radio[value=team]').click();
    await page.locator('#country select').selectOption('c');
    await page.locator('#row-x void-checkbox').click();
    await page.locator('#row-z void-checkbox').click();
    await settle(page);
    expect(await state(page)).toEqual({ topics: ['b', 'c'], rows: ['y', 'z'], plan: 'team', country: 'c', on: false });
    expect(await checked(page, '[id^=topic]')).toEqual([false, true, true]);
    expect(await checked(page, '#rows void-checkbox')).toEqual([false, true, true]);
  });
});

for (const engine of ['turbo', 'morphdom', 'alpine'] as const) {
  test(`${engine}: a refused change stays refused through a morph, and the server can still change the value`, async ({ page }) => {
    await load(page, `/morph-${engine}`);
    const html = (version: number, on: boolean) => `
      <p id="v">${version}</p>
      <void-checkbox id="m-box" name="box" ${on ? 'checked' : ''}>Box ${version}</void-checkbox>
      <void-select id="m-select" value="${on ? 'b' : 'a'}"><select aria-label="S"><option value="a">A</option><option value="b">B</option></select></void-select>
      <void-list id="m-list" aria-label="L"><void-list-item id="m-row"><void-checkbox value="r" aria-label="Row" ${on ? 'checked' : ''}><void-avatar initials="R"></void-avatar></void-checkbox> Row ${version}</void-list-item></void-list>`;
    const morph = (h: string) => page.evaluate((x) => (window as any).__morph.morph(x), h);
    const now = () => page.evaluate(() => {
      const get = (s: string) => document.querySelector(s) as any;
      return [get('#m-box').checked, get('#m-select select').value, get('#m-row void-checkbox').checked, get('#m-list').selecting];
    });
    await page.evaluate((h) => (window as any).__morph.render(h), html(1, false));
    await page.evaluate(() => document.addEventListener('void-change', (e) => e.preventDefault()));
    for (const v of [2, 3]) {
      await page.locator('#m-box').click();
      await page.locator('#m-select select').selectOption('b');
      await page.locator('#m-row void-checkbox').click();
      expect(await now()).toEqual([false, 'a', false, false]);
      await morph(html(v, false));
      expect(await now()).toEqual([false, 'a', false, false]);
    }
    await morph(html(4, true));
    expect(await now()).toEqual([true, 'b', true, true]);
  });
}
