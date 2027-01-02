// SPDX-License-Identifier: MIT
//
// Vue 3 render functions, as its compiler emits them for v-for with a key. specs/framework-lists.spec.ts.
import { createApp, Fragment, createBlock, createElementBlock, h, nextTick, openBlock, renderList, shallowRef } from 'vue';

const KEYED_FRAGMENT = 128;
const items = shallowRef([]);
const list = (tag, key) =>
  (openBlock(true), createElementBlock(Fragment, null, renderList(items.value, (t) => (openBlock(), createElementBlock(tag, { key: t.id, [key]: t.id }, t.id))), KEYED_FRAGMENT));
const el = (tag, props, children) => (openBlock(), createBlock(tag, { id: 'host', ...props }, children(), 0));

const views = {
  'radio-group': () => el('void-radio-group', { name: 'pick', value: 'b', required: true }, () => [list('void-radio', 'value')]),
  'checkbox-group': () => el('void-checkbox-group', { name: 'pick' }, () => [list('void-checkbox', 'value')]),
  field: () => el('void-field', { label: 'Field' }, () => [list('p', 'data-id')]),
  'scroll-area': () => el('void-scroll-area', {}, () => [list('p', 'data-id')]),
  'radio-group-between': () => el('void-radio-group', { name: 'pick' }, () => [h('void-radio', { value: 'first' }, 'first'), list('void-radio', 'value'), h('void-radio', { value: 'last' }, 'last')]),
  'scroll-area-between': () => el('void-scroll-area', {}, () => [h('p', { 'data-id': 'first' }, 'first'), list('p', 'data-id'), h('p', { 'data-id': 'last' }, 'last')]),
  'field-show': () => el('void-field', { label: 'Field' }, () => [items.value.length ? (openBlock(), createElementBlock('p', { key: 0, 'data-id': 'some' }, 'some')) : (openBlock(), createElementBlock('p', { key: 1, 'data-id': 'none' }, 'none'))]),
  // Toasts, with siblings around their container; the one item 'z' takes the container away. specs/toast-modal.spec.ts.
  toasts: () => h('div', { id: 'host' }, [h('void-dialog', { id: 'd' }, [h('void-dialog-title', 'Title')]), h('p', 'first'), items.value[0]?.id !== 'z' ? h('void-toast-container', { placement: 'top-left' }, items.value.map((t) =>
    h('void-toast', { key: t.id, 'data-id': t.id, duration: 0 }, [h('button', { type: 'button', onClick: () => document.dispatchEvent(new CustomEvent('pressed', { detail: t.id })) }, t.id)]))) : null, h('p', 'last')]),
};

window.mountList = (root, view, initial) => {
  items.value = initial;
  const app = createApp({ render: views[view] });
  app.mount(root);
  return { set: async (next) => { items.value = next; await nextTick(); }, dispose: () => app.unmount() };
};
