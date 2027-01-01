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

const CASES: Case[] = [
  { name: 'checkbox, checking', html: '<void-checkbox id="host" name="x">A</void-checkbox>', act: click(''), state: (h) => [h.checked, q(h, 'input').checked] },
  { name: 'checkbox, unchecking', html: '<void-checkbox id="host" name="x" checked>A</void-checkbox>', act: click(''), state: (h) => [h.checked, q(h, 'input').checked] },
  { name: 'checkbox, mixed', html: '<void-checkbox id="host" name="x" indeterminate>A</void-checkbox>', act: click(''), state: (h) => [h.checked, h.indeterminate, q(h, 'input').indeterminate] },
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
  form: JSON.stringify([...new FormData(document.querySelector('form')!)]),
});

describe('preventDefault() on void-change puts the control back', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it.each(CASES)('$name', async (c) => {
    const host = await mount(c.html);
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
