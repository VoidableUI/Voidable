// @vitest-environment happy-dom
//
// `preventDefault()` on a `void-change` the user caused puts the control back to what it was: the markup (attributes,
// ARIA, what it shows), the property and the form's entries are compared with those before the press, and the event
// comes once. Real keys, labels, validity and submits: tests/browser/specs/refuse-change.spec.ts.
import { describe, it, expect, afterEach } from 'vitest';
import '../src/index.js';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Case = {
  name: string;
  html: string;
  /** What was done before: the tab stop of a tree, for one, stays at the item the user is on. */
  start?: (host: any) => void;
  /** What the user does. */
  act: (host: any) => void;
  /** What a script reads, besides the markup. */
  state: (host: any) => unknown;
};

const q = (host: Element, selector: string) => host.querySelector(selector) as any;
const click = (selector: string) => (host: Element) => (selector ? q(host, selector) : host).click();
const boxes = (host: Element) => Array.from(host.querySelectorAll<any>('void-checkbox'), (b) => [b.checked, b.indeterminate, b.querySelector('input')?.checked]);

const row = (value: string, attrs = '') =>
  `<void-list-item id="${value}"><void-checkbox value="${value}" aria-label="${value}" ${attrs}><void-avatar name="${value}"></void-avatar></void-checkbox><void-row-text>${value}</void-row-text></void-list-item>`;
const list = (rows: string, attrs = '') => `
  <void-list id="host" selection-bar="bar" ${attrs}>${rows}</void-list>
  <void-toolbar id="bar" data-replaces="search" hidden><void-checkbox data-select-all aria-label="All"></void-checkbox><span data-count>0</span><button data-clear-selection>Clear</button></void-toolbar>
  <div id="search"></div>`;
const selection = (host: any) => [host.selecting, host.allSelected, boxes(host), boxes(document.getElementById('bar')!)];
const inBar = (selector: string) => () => q(document.getElementById('bar')!, selector).click();

const key = (target: any, k: string) => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  target.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true, cancelable: true }));
};
/** A press on an option of a combobox, which acts on mousedown. */
const choose = (value: string) => (host: any) => {
  q(host, 'input, [role=combobox]').dispatchEvent(new FocusEvent('focus'));
  q(host, `void-option[value="${value}"]`).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
};
const typed = (selector: string, text: string) => (host: any) => {
  const input = q(host, selector);
  input.value = text;
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  key(input, 'Enter');
};
const pick = (...values: string[]) => (host: any) => {
  const select = q(host, 'select') as HTMLSelectElement;
  for (const o of select.options) o.selected = values.includes(o.value);
  select.dispatchEvent(new Event('input', { bubbles: true }));
  select.dispatchEvent(new Event('change', { bubbles: true }));
};
const OPTIONS = '<option value="a">Apple</option><option value="b">Banana</option><option value="c">Cherry</option>';
const options = (tag: string) => `<${tag}-content><void-option value="a">Apple</void-option><void-option value="b">Banana</void-option></${tag}-content>`;
const radios = '<void-radio value="a">A</void-radio><void-radio value="b">B</void-radio>';
const toggles = '<void-toggle value="a">A</void-toggle><void-toggle value="b">B</void-toggle>';
const checks = '<void-checkbox value="a">A</void-checkbox><void-checkbox value="b">B</void-checkbox>';
const segments = '<void-segmented-control-item value="a">A</void-segmented-control-item><void-segmented-control-item value="b">B</void-segmented-control-item>';
const radioState = (h: any) => [h.value, ...Array.from(document.querySelectorAll<any>('void-radio'), (r) => [r.checked, r.querySelector('input').checked])];
const selectState = (h: any) => [h.value, h.select.selectedIndex, Array.from<any>(h.select.options, (o) => o.selected)];
const optionState = (h: any) => [h.value, Array.from<any>(h.querySelectorAll('void-option'), (o) => o.selected)];
const table = (attrs: string, checked = '') => `
  <void-table id="host" selectable ${attrs}><table><thead><tr><th data-stack="select"><void-checkbox aria-label="All"></void-checkbox></th><th>Name</th></tr></thead><tbody>
    <tr data-value="a"><td><void-checkbox aria-label="a" ${checked}></void-checkbox></td><td>A</td></tr><tr data-value="b"><td><input type="checkbox" aria-label="b"></td><td>B</td></tr>
  </tbody></table><void-table-selection hidden><span data-count>0</span></void-table-selection><void-table-select-all hidden><button type="button">All rows</button></void-table-select-all></void-table>`;
const tableState = (h: any) => [h.value, h.allSelected, Array.from(h.querySelectorAll('thead void-checkbox, tbody void-checkbox, tbody td > input') as any[], (b) => [b.checked, b.indeterminate])];
const tabs = '<void-tabs-list><void-tabs-trigger value="a">A</void-tabs-trigger><void-tabs-trigger value="b">B</void-tabs-trigger></void-tabs-list><void-tabs-content value="a">1</void-tabs-content><void-tabs-content value="b">2</void-tabs-content>';
const day = (iso: string) => (host: any) => q(host, `[data-date="${iso}"]`).click();
const choseFile = (host: any) => {
  const input = q(host, 'input[type=file]');
  Object.defineProperty(input, 'files', { configurable: true, value: [new File(['x'], 'one.txt', { lastModified: 1 })] });
  Object.defineProperty(input, 'value', { configurable: true, writable: true, value: '' });
  input.dispatchEvent(new Event('change', { bubbles: true }));
};

const CASES: Case[] = [
  { name: 'switch', html: '<void-switch id="host" name="x">A</void-switch>', act: click(''), state: (h) => h.checked },
  { name: 'toggle', html: '<void-toggle id="host" value="x" pressed>A</void-toggle>', act: click(''), state: (h) => h.pressed },
  { name: 'toggle group', html: `<void-toggle-group id="host" name="x" value="a">${toggles}</void-toggle-group>`, act: click('[value=b]'), state: (h) => [h.value, q(h, '[value=a]').pressed, q(h, '[value=b]').pressed] },
  { name: 'toggle group, several', html: `<void-toggle-group id="host" name="x" value="a" multiple>${toggles}</void-toggle-group>`, act: click('[value=b]'), state: (h) => [h.value, q(h, '[value=a]').pressed, q(h, '[value=b]').pressed] },
  { name: 'checkbox group', html: `<void-checkbox-group id="host" name="x" value='["a"]'>${checks}</void-checkbox-group>`, act: click('[value=b]'), state: (h) => [h.value, boxes(h)] },
  { name: 'radio group', html: `<void-radio-group id="host" name="x" value="a">${radios}</void-radio-group>`, act: click('void-radio[value=b]'), state: radioState },
  { name: 'radio group, nothing chosen', html: `<void-radio-group id="host" name="x">${radios}</void-radio-group>`, act: click('void-radio[value=b]'), state: radioState },
  { name: 'radio', html: '<void-radio id="first" name="x" value="a" checked>A</void-radio><void-radio id="host" name="x" value="b">B</void-radio>', act: click(''), state: radioState },
  { name: 'segmented control', html: `<void-segmented-control id="host" name="x" value="a">${segments}</void-segmented-control>`, act: click('[value=b]'), state: (h) => h.value },
  { name: 'select', html: `<void-select id="host" value="c"><select name="x" aria-label="X">${OPTIONS}</select></void-select>`, act: pick('b'), state: selectState },
  { name: 'select, by the markup', html: `<void-select id="host"><select name="x" aria-label="X">${OPTIONS}</select></void-select>`, act: pick('b'), state: selectState },
  { name: 'select, several', html: `<void-select id="host"><select name="x" aria-label="X" multiple>${OPTIONS.replace('"c"', '"c" selected')}</select></void-select>`, act: pick('b', 'c'), state: selectState },
  { name: 'combobox', html: `<void-combobox id="host" name="x" value="a">${options('void-combobox')}</void-combobox>`, act: choose('b'), state: optionState },
  { name: 'combobox, typed text', html: `<void-combobox id="host" name="x" value="a" allow-custom>${options('void-combobox')}</void-combobox>`, act: typed('input', 'Cherry'), state: optionState },
  { name: 'combobox, clear', html: `<void-combobox id="host" name="x" value="a" clearable>${options('void-combobox')}</void-combobox>`, act: click('.void-combobox-clear'), state: optionState },
  { name: 'combobox, select-only', html: `<void-combobox id="host" name="x" value="a" select-only>${options('void-combobox')}</void-combobox>`, act: choose('b'), state: optionState },
  { name: 'multiselect', html: `<void-multiselect id="host" name="x" value='["a"]'>${options('void-multiselect')}</void-multiselect>`, act: click('void-option[value=b]'), state: optionState },
  { name: 'multiselect, a chip', html: `<void-multiselect id="host" name="x" value='["a"]'>${options('void-multiselect')}</void-multiselect>`, act: click('.void-multiselect-pill-remove'), state: optionState },
  { name: 'table, a row', html: table('name="x"'), act: click('[data-value=a] void-checkbox'), state: tableState },
  { name: 'table, a row with a native checkbox', html: table('name="x" value=\'["a"]\''), act: click('[data-value=b] input'), state: tableState },
  { name: 'table, all rows shown', html: table('name="x" value=\'["a"]\''), act: click('thead void-checkbox'), state: tableState },
  { name: 'table, all rows of all pages', html: table('value=\'["a","b"]\' total-rows="9"'), act: click('void-table-select-all button'), state: tableState },
  { name: 'tabs', html: `<void-tabs id="host" value="a">${tabs}</void-tabs>`, act: click('void-tabs-trigger[value=b]'), state: (h) => h.value },
  { name: 'tree', html: '<void-tree id="host" aria-label="T" value="a"><void-tree-item value="b"><void-tree-item-label>B</void-tree-item-label></void-tree-item><void-tree-item value="a"><void-tree-item-label>A</void-tree-item-label></void-tree-item></void-tree>', start: (h) => q(h, '[value=b]').focus(), act: click('[value=b] void-tree-item-label'), state: (h) => h.value },
  { name: 'pagination', html: '<void-pagination id="host" total="5" value="2"></void-pagination>', act: (h) => h.querySelectorAll('button')[3].click(), state: (h) => h.value },
  { name: 'calendar', html: '<void-calendar id="host" name="x" value="2026-03-11"></void-calendar>', act: day('2026-03-20'), state: (h) => h.value },
  { name: 'date picker, a typed date', html: '<void-date-picker id="host" name="x" value="2026-03-11"></void-date-picker>', act: typed('input', '03/20/2026'), state: (h) => h.value },
  { name: 'time picker, a typed time', html: '<void-time-picker id="host" name="x" value="08:30"></void-time-picker>', act: typed('input', '9:15'), state: (h) => h.value },
  { name: 'file upload', html: '<void-file-upload id="host" name="x"></void-file-upload>', act: choseFile, state: (h) => h.formSnapshot().length },
  { name: 'checkbox, checking', html: '<void-checkbox id="host" name="x">A</void-checkbox>', act: click(''), state: (h) => [h.checked, q(h, 'input').checked] },
  { name: 'checkbox, unchecking', html: '<void-checkbox id="host" name="x" checked>A</void-checkbox>', act: click(''), state: (h) => [h.checked, q(h, 'input').checked] },
  { name: 'checkbox, mixed', html: '<void-checkbox id="host" name="x" indeterminate>A</void-checkbox>', act: click(''), state: (h) => [h.checked, h.indeterminate] },
  { name: 'list, the first row', html: list(row('a') + row('b')), act: click('#a void-checkbox'), state: selection },
  { name: 'list, the only checked row', html: list(row('a', 'checked') + row('b')), act: click('#a void-checkbox'), state: selection },
  { name: 'list, a press on a row while selecting', html: list(row('a') + row('b'), 'selecting'), act: click('#b void-row-text'), state: selection },
  { name: 'list, select all', html: list(row('a', 'checked') + row('b')), act: inBar('void-checkbox'), state: selection },
  { name: 'list, all of more rows than it holds', html: list(row('a') + row('b', 'checked'), 'total-rows="9"'), act: inBar('void-checkbox'), state: selection },
  { name: 'list, a row less than all', html: list(row('a', 'checked') + row('b', 'checked'), 'total-rows="9" all-selected'), act: click('#a void-checkbox'), state: selection },
  { name: 'list, clear', html: list(row('a', 'checked') + row('b')), act: inBar('[data-clear-selection]'), state: selection },
];

async function settle(): Promise<void> {
  for (let i = 0; i < 4; i++) {
    await Promise.all(Array.from(document.querySelectorAll<any>('*'), (el) => el.updateComplete));
    await new Promise((r) => setTimeout(r));
  }
}

async function mount(html: string): Promise<any> {
  document.body.innerHTML = `<form>${html}</form>`;
  await settle();
  return document.getElementById('host');
}

/** The page as it is drawn: every element with its attributes, whatever their order, and its text. */
function markup(node: Node): string {
  if (node instanceof Text) return node.data.trim();
  if (!(node instanceof Element)) return '';
  // The count in a hidden bar is written when the bar is shown.
  if (node.matches('[hidden] [data-count]')) return '';
  const attrs = Array.from(node.attributes, (a) => `${a.name}=${a.value}`).sort();
  return `\n<${[node.localName, ...attrs].join(' ')}>${Array.from(node.childNodes, markup).join('')}`;
}

/** Everything a page, a script or a form can read. */
const read = (c: Case, host: any) => ({
  markup: markup(document.body),
  state: JSON.stringify(c.state(host)),
  text: Array.from(document.querySelectorAll('input'), (i) => i.value),
  form: JSON.stringify([...new FormData(document.querySelector('form')!)]),
});

describe('preventDefault() on void-change puts the control back', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it("a day of another month leaves the calendar at the month the user looks at", async () => {
    const host = await mount('<void-calendar id="host" value="2026-03-11"></void-calendar>');
    q(host, '[aria-label="Next month"]').click();
    await settle();
    const before = markup(host);
    host.addEventListener('void-change', (e: Event) => e.preventDefault());
    day('2026-04-20')(host);
    await settle();
    expect(host.value).toBe('2026-03-11');
    expect(markup(host)).toBe(before);
  });

  it('a date picked in the popup', async () => {
    const host = await mount('<void-date-picker id="host" name="x" value="2026-03-11"></void-date-picker>');
    host.addEventListener('void-change', (e: Event) => e.preventDefault());
    // The anchor name of the popup stays once it was open.
    host.open = true;
    await settle();
    host.open = false;
    await settle();
    const before = markup(host);
    host.open = true;
    await settle();
    day('2026-03-20')(host);
    await settle();
    expect(host.open).toBe(false);
    expect(markup(host)).toBe(before);
  });

  it('a time picked in the list, and a refused text is back with its message', async () => {
    for (const text of ['', 'soon']) {
      const host = await mount('<void-time-picker id="host" name="x" value="08:30"></void-time-picker>');
      host.addEventListener('void-change', (e: Event) => e.preventDefault());
      if (text) typed('input', text)(host);
      // The anchor name of the list stays once it was open.
      host.open = true;
      await settle();
      host.open = false;
      await settle();
      const before = markup(host);
      const error = host.error;
      expect(!!error).toBe(!!text);
      host.open = true;
      await settle();
      q(host, '[data-time="10:00"]').click();
      expect(host.value).toBe('08:30');
      await settle();
      expect(host.open).toBe(false);
      expect(host.error).toBe(error);
      expect(q(host, 'input').value).toBe(text || '8:30 AM');
      expect(markup(host)).toBe(before);
    }
  });

  it('a value the listener writes stays', async () => {
    const write = async (html: string, act: Case['act'], value: unknown) => {
      const host = await mount(html);
      host.addEventListener('void-change', (e: Event) => { e.preventDefault(); host.value = value; });
      act(host);
      await settle();
      return host.value;
    };
    expect(await write(`<void-radio-group id="host" name="x" value="a">${radios}<void-radio value="c">C</void-radio></void-radio-group>`, click('void-radio[value=b]'), 'c')).toBe('c');
    expect(await write(`<void-select id="host" value="a"><select aria-label="X">${OPTIONS}</select></void-select>`, pick('b'), 'c')).toBe('c');
    expect(await write(`<void-combobox id="host" value="a" allow-custom>${options('void-combobox')}</void-combobox>`, choose('b'), 'c')).toBe('c');
    expect(await write(`<void-segmented-control id="host" value="a">${segments}</void-segmented-control>`, click('[value=b]'), '')).toBe('');
    expect(await write(table(''), click('[data-value=a] void-checkbox'), ['b'])).toEqual(['b']);
  });

  it('a child refused by its own listener: the group neither changes nor reports it', async () => {
    for (const [html, child, state] of [
      [`<void-radio-group id="host" name="x" value="a">${radios}</void-radio-group>`, 'void-radio[value=b]', radioState],
      [`<void-toggle-group id="host" value="a">${toggles}</void-toggle-group>`, '[value=b]', (h: any) => [h.value, q(h, '[value=b]').pressed]],
      [`<void-checkbox-group id="host" value='["a"]'>${checks}</void-checkbox-group>`, '[value=b]', (h: any) => [h.value, boxes(h)]],
      [list(row('a') + row('b')), '#a void-checkbox', selection],
      [table(''), '[data-value=a] void-checkbox', tableState],
    ] as [string, string, (h: any) => unknown][]) {
      const host = await mount(html);
      const before = JSON.stringify(state(host));
      const heard: Event[] = [];
      document.querySelector('form')!.addEventListener('void-change', (e) => heard.push(e));
      q(host, child).addEventListener('void-change', (e: Event) => e.preventDefault());
      q(host, child).click();
      await settle();
      expect(JSON.stringify(state(host)), host.localName).toBe(before);
      expect(heard, host.localName).toHaveLength(0);
    }
  });

  it.each(CASES)('$name', async (c) => {
    const host = await mount(c.html);
    c.start?.(host);
    await settle();
    const before = read(c, host);
    const heard: CustomEvent[] = [];
    const during: string[] = [];
    let refuse = true;
    document.querySelector('form')!.addEventListener('void-change', (e) => {
      heard.push(e as CustomEvent);
      // The listener sees the new state, as without a refusal.
      during.push(JSON.stringify(c.state(host)));
      if (refuse) e.preventDefault();
    });

    c.act(host);
    // At once, not after a render.
    expect(read(c, host).state).toBe(before.state);
    await settle();
    expect(read(c, host)).toEqual(before);
    expect(heard).toHaveLength(1);
    expect(heard[0].cancelable).toBe(true);
    expect(heard[0].target).toBe(host);
    expect(during[0]).not.toBe(before.state);

    // The same press, not refused, still does what it says.
    refuse = false;
    c.act(host);
    await settle();
    expect(heard).toHaveLength(2);
    expect(heard[1].detail).toEqual(heard[0].detail);
    expect(read(c, host).state).toBe(during[0]);
  });
});
