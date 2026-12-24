// SPDX-License-Identifier: MIT
//
// Solid 2, compiled by babel-preset-solid (scripts/build.mjs): keyed lists as children of the elements that
// move their children into a container of their own. specs/framework-lists.spec.ts.
import { createSignal, flush, For, Show } from 'solid-js';
import { render } from '@solidjs/web';

const [items, setItems] = createSignal([]);
const Radios = () => <For each={items()} keyed={(t) => t.id}>{(t) => <void-radio value={t().id}>{t().id}</void-radio>}</For>;
const Boxes = () => <For each={items()} keyed={(t) => t.id}>{(t) => <void-checkbox value={t().id}>{t().id}</void-checkbox>}</For>;
const Rows = () => <For each={items()} keyed={(t) => t.id}>{(t) => <p data-id={t().id}>{t().id}</p>}</For>;

const views = {
  'radio-group': () => <void-radio-group id="host" name="pick" value="b" required><For each={items()} keyed={(t) => t.id}>{(t) => <void-radio value={t().id}>{t().id}</void-radio>}</For></void-radio-group>,
  'checkbox-group': () => <void-checkbox-group id="host" name="pick"><Boxes /></void-checkbox-group>,
  field: () => <void-field id="host" label="Field"><Rows /></void-field>,
  'scroll-area': () => <void-scroll-area id="host"><Rows /></void-scroll-area>,
  // Siblings before and after the list: Solid inserts before the one after it.
  'radio-group-between': () => <void-radio-group id="host" name="pick"><void-radio value="first">first</void-radio><Radios /><void-radio value="last">last</void-radio></void-radio-group>,
  'scroll-area-between': () => <void-scroll-area id="host"><p data-id="first">first</p><Rows /><p data-id="last">last</p></void-scroll-area>,
  'field-show': () => <void-field id="host" label="Field"><Show when={items().length > 0} fallback={<p data-id="none">none</p>}><p data-id="some">some</p></Show></void-field>,
};

window.mountList = (root, view, initial) => {
  setItems(initial);
  flush();
  const dispose = render(views[view], root);
  flush();
  return { set: (next) => { setItems(next); flush(); }, dispose };
};
