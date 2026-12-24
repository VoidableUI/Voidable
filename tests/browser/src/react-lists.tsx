// SPDX-License-Identifier: MIT
//
// React 19 keyed lists on the plain elements. specs/framework-lists.spec.ts.
import { createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';

type Item = { id: string };
const radio = (id: string) => h('void-radio', { key: id, value: id }, id);
const row = (id: string) => h('p', { key: id, 'data-id': id }, id);

const views: Record<string, (items: Item[]) => React.ReactElement> = {
  'radio-group': (items) => h('void-radio-group', { id: 'host', name: 'pick', value: 'b', required: true }, items.map((t) => radio(t.id))),
  'checkbox-group': (items) => h('void-checkbox-group', { id: 'host', name: 'pick' }, items.map((t) => h('void-checkbox', { key: t.id, value: t.id }, t.id))),
  field: (items) => h('void-field', { id: 'host', label: 'Field' }, items.map((t) => row(t.id))),
  'scroll-area': (items) => h('void-scroll-area', { id: 'host' }, items.map((t) => row(t.id))),
  'radio-group-between': (items) => h('void-radio-group', { id: 'host', name: 'pick' }, radio('first'), items.map((t) => radio(t.id)), radio('last')),
  'scroll-area-between': (items) => h('void-scroll-area', { id: 'host' }, row('first'), items.map((t) => row(t.id)), row('last')),
  'field-show': (items) => h('void-field', { id: 'host', label: 'Field' }, items.length ? row('some') : row('none')),
};

(window as any).mountList = (el: HTMLElement, view: string, initial: Item[]) => {
  let set!: (next: Item[]) => void;
  const App = () => {
    const [items, setItems] = useState(initial);
    set = setItems;
    return views[view](items);
  };
  const root = createRoot(el);
  flushSync(() => root.render(h(App)));
  return { set: (next: Item[]) => flushSync(() => set(next)), dispose: () => root.unmount() };
};
