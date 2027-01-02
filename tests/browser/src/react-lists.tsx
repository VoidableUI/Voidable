// SPDX-License-Identifier: MIT
//
// React 19 keyed lists on the plain elements. specs/framework-lists.spec.ts, and specs/list-select.spec.ts for mountSelectList.
import { createElement as h, useLayoutEffect, useState } from 'react';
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
  // Toasts, with siblings around their container; the one item 'z' takes the container away. specs/toast-modal.spec.ts.
  toasts: (items) => h('div', { id: 'host' }, h('void-dialog', { id: 'd' }, h('void-dialog-title', null, 'Title')), h('p', null, 'first'), items[0]?.id !== 'z' && h('void-toast-container', { placement: 'top-left' }, items.map((t) =>
    h('void-toast', { key: t.id, 'data-id': t.id, duration: 0 }, h('button', { type: 'button', onClick: () => document.dispatchEvent(new CustomEvent('pressed', { detail: t.id })) }, t.id)))), h('p', null, 'last')),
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

/**
 * A list whose rows can be selected: the application holds the selection and draws `checked` from it. React draws some time
 * after `void-change`, not inside it: `isDrawn` says whether the page shows what the application holds.
 */
type Mail = { ids: string[]; selected: string[]; version: number };
(window as any).mountSelectList = (el: HTMLElement) => {
  let state: Mail = { ids: ['a', 'b', 'c', 'd'], selected: [], version: 0 };
  let drawn: Mail | undefined;
  let draw!: (next: Mail) => void;
  const App = () => {
    const [mail, setMail] = useState(state);
    useLayoutEffect(() => { drawn = mail; });
    draw = (next) => setMail((state = next));
    return h('div', null,
      h('void-toolbar', { id: 'bar', label: 'Selected', hidden: true },
        h('void-button', { 'data-clear-selection': '', 'aria-label': 'Clear selection' }, '×'),
        h('void-checkbox', { 'data-select-all': '', 'aria-label': 'Select all' }),
        h('strong', null, h('span', { 'data-count': '' }), ' selected'),
        h('void-button', null, 'Archive')),
      h('void-list', { id: 'host', 'aria-label': 'Mail', 'selection-bar': 'bar', 'onvoid-change': (e: CustomEvent) => draw({ ...state, selected: e.detail.value }) },
        mail.ids.map((id) => h('void-list-item', { key: `${id}${mail.version}`, interactive: true },
          h('void-checkbox', { value: id, checked: mail.selected.includes(id), 'aria-label': `Select ${id}` }, h('void-avatar', { initials: id.toUpperCase() })),
          h('a', { href: `#${id}` }, `Mail ${id}`)))));
  };
  const root = createRoot(el);
  flushSync(() => root.render(h(App)));
  return { set: (next: Partial<Mail>) => flushSync(() => draw({ ...state, ...next })), get: () => state, isDrawn: () => drawn === state };
};
