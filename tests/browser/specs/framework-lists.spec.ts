// SPDX-License-Identifier: MIT
//
// Keyed lists rendered by a real framework (src/*-lists.*) into the elements that move their children into a
// container of their own. What a framework removes has to leave, whichever way it asks: Solid 2 removes a node
// only while `node.parentNode` is the element it rendered it into.
import { test, expect, load, settle, type Page } from '../helpers/test';

const APPS = ['solid', 'vue', 'svelte', 'react'];

const mount = async (page: Page, app: string, view: string, ids: string) => {
  await load(page, `/framework-lists?app=${app}`);
  await page.evaluate(([v, i]) => {
    const w = window as any;
    w.list = w.mountList(document.getElementById('app'), v, [...i].map((id) => ({ id })));
    w.host = document.getElementById('host');
  }, [view, ids]);
  await settle(page);
};
/** Renders the list with these ids, one letter each. */
const show = async (page: Page, ids: string) => {
  await page.evaluate((i) => (window as any).list.set([...i].map((id) => ({ id }))), ids);
  await settle(page);
};
/** The ids in the element, in document order. */
const shown = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('#host :is(void-radio, void-checkbox, [data-id])')].map((e) => e.getAttribute('data-id') ?? e.getAttribute('value')));

// Shrink, clear, fill, replace all, replace some, keep all, reverse, prepend, append, insert in the middle.
const STEPS = ['ac', '', 'abc', 'xyz', 'xbz', 'xbz', 'zbx', 'qzbx', 'qzbxw', 'qzmbxw', 'wq', 'abcdefgh', 'hbfdgca', 'c'];

for (const app of APPS) {
  test.describe(app, () => {
    for (const view of ['radio-group', 'checkbox-group', 'field', 'scroll-area', 'radio-group-between', 'scroll-area-between']) {
      test(`${view} shows what the list holds after every change`, async ({ page }) => {
        await mount(page, app, view, 'abc');
        const around = (ids: string) => (view.endsWith('between') ? ['first', ...ids, 'last'] : [...ids]);
        expect(await shown(page)).toEqual(around('abc'));
        for (const ids of STEPS) {
          await show(page, ids);
          expect(await shown(page), `after "${ids}"`).toEqual(around(ids));
        }
      });
    }

    test('a field swaps the content of a condition', async ({ page }) => {
      await mount(page, app, 'field-show', 'a');
      for (const [ids, want] of [['', 'none'], ['a', 'some'], ['', 'none']]) {
        await show(page, ids);
        expect(await shown(page)).toEqual([want]);
      }
    });
  });
}

const group = (page: Page) =>
  page.evaluate(() => {
    const host = document.getElementById('host') as any;
    const items = [...host.querySelectorAll('void-radio, void-checkbox')] as any[];
    const form = document.getElementById('f') as HTMLFormElement;
    return {
      value: host.value,
      attribute: host.getAttribute('value'),
      checked: items.filter((r) => r.checked).map((r) => r.value),
      stops: items.filter((r) => r.tabIndex === 0).map((r) => r.value),
      names: [...new Set(items.map((r) => r.name))],
      sent: new FormData(form).getAll('pick'),
      valid: form.matches(':valid'),
    };
  });

for (const app of APPS) {
  test(`${app}: a radio group keeps its value while the selected radio is away`, async ({ page }) => {
    await mount(page, app, 'radio-group', 'abc');
    const selected = { value: 'b', attribute: 'b', checked: ['b'], stops: ['b'], names: ['pick'], sent: ['b'], valid: true };
    expect(await group(page)).toEqual(selected);
    // Nothing is checked, so nothing is sent and `required` is not met; the first radio left takes the tab stop.
    await show(page, 'cde');
    expect(await group(page)).toEqual({ ...selected, checked: [], stops: ['c'], sent: [], valid: false });
    await show(page, 'dbc');
    expect(await group(page)).toEqual(selected);
    // Another one is chosen while it is away: that choice stands when it comes back.
    await show(page, 'cd');
    await page.locator('#host void-radio[value=d]').click();
    await settle(page);
    await show(page, 'bcd');
    expect(await group(page)).toEqual({ ...selected, value: 'd', attribute: 'd', checked: ['d'], stops: ['d'], sent: ['d'] });
  });

  test(`${app}: a checkbox group drops the value of a checkbox that is removed`, async ({ page }) => {
    await mount(page, app, 'checkbox-group', 'abc');
    await page.locator('#host void-checkbox[value=a]').click();
    await page.locator('#host void-checkbox[value=b]').click();
    await settle(page);
    expect(await group(page)).toMatchObject({ value: ['a', 'b'], attribute: '["a","b"]', sent: ['a', 'b'] });
    await show(page, 'bcd');
    expect(await group(page)).toMatchObject({ value: ['b'], attribute: '["b"]', sent: ['b'], names: ['pick'] });
    await show(page, '');
    expect(await group(page)).toMatchObject({ value: [], sent: [] });
    expect(JSON.parse((await group(page)).attribute ?? '[]')).toEqual([]);
  });
}

test.describe('without a framework', () => {
  test('radios removed or replaced through the DOM leave, and the group follows', async ({ page }) => {
    await load(page, '/framework-lists');
    const run = async (code: string) => {
      await page.evaluate(code);
      await settle(page);
    };
    await run(`document.getElementById('app').innerHTML = '<void-radio-group id="host" name="pick" value="b" required><void-radio value="a">a</void-radio><void-radio value="b">b</void-radio><void-radio value="c">c</void-radio></void-radio-group>'; window.host = document.getElementById('host'); window.radio = (v) => Object.assign(document.createElement('void-radio'), { value: v, textContent: v })`);
    await run(`host.querySelector('[value=b]').remove()`);
    expect(await shown(page)).toEqual(['a', 'c']);
    expect(await group(page)).toMatchObject({ value: 'b', checked: [], stops: ['a'], sent: [], valid: false });
    await run(`host.removeChild(host.querySelector('[value=a]'))`);
    expect(await shown(page)).toEqual(['c']);
    await run(`host.replaceChildren(radio('d'), radio('b'))`);
    expect(await shown(page)).toEqual(['d', 'b']);
    expect(await group(page)).toMatchObject({ value: 'b', checked: ['b'], stops: ['b'], names: ['pick'], sent: ['b'], valid: true });
    await run(`host.innerHTML = '<void-radio value="x">x</void-radio><void-radio value="y">y</void-radio>'`);
    expect(await shown(page)).toEqual(['x', 'y']);
    expect(await group(page)).toMatchObject({ value: 'b', checked: [], stops: ['x'], names: ['pick'], sent: [], valid: false });
    await run(`host.replaceChildren()`);
    expect(await shown(page)).toEqual([]);
  });

  test('a node in a container names its host as parentNode, takes siblings there, and is itself again elsewhere', async ({ page }) => {
    await load(page, '/framework-lists');
    await page.evaluate(() => { document.getElementById('app')!.innerHTML = '<void-scroll-area id="host"><p data-id="a">a</p><p data-id="b">b</p></void-scroll-area>'; });
    await settle(page);
    const out = await page.evaluate(() => {
      const host = document.getElementById('host')! as any;
      const [a, b] = [...host.querySelectorAll('[data-id]')] as HTMLElement[];
      const seen = [a.parentNode === host, a.parentElement!.className];
      // The usual ways to insert beside a node, and moveBefore where the browser has it.
      const p = (id: string) => Object.assign(document.createElement('p'), { textContent: id });
      a.parentNode!.insertBefore(p('0'), a);
      a.parentNode!.insertBefore(p('1'), a.nextSibling);
      if (host.moveBefore) host.moveBefore(b, a);
      else host.insertBefore(b, a);
      const order = [...a.parentElement!.children].map((e) => e.textContent).join('');
      document.body.append(a);
      const moved = a.parentNode === document.body;
      a.remove();
      return { seen, order, moved, gone: a.parentNode };
    });
    expect(out).toEqual({ seen: [true, 'void-scroll-area-viewport'], order: '0ba1', moved: true, gone: null });
  });
});
