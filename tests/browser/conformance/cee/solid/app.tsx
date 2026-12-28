// SPDX-License-Identifier: MIT
//
// The Custom Elements Everywhere components on void-* tags, in Solid 1.
import type {} from '@voidable/ui/types/solid';
import '@voidable/ui';
import { For, Show, createSignal, type JSX } from 'solid-js';
import { createStore } from 'solid-js/store';
import { render } from 'solid-js/web';
import { arr, bool, camel, num, obj, str, type View } from '../data';

const Children = () => (
  <>
    <void-dialog id="wc"><void-dialog-title>Title</void-dialog-title></void-dialog>
    <void-switch id="light">Label</void-switch>
  </>
);

function Rerender() {
  const [count, setCount] = createSignal(1);
  return (
    <>
      <button id="bump" onClick={() => setCount(count() + 1)}>bump</button>
      <void-dialog id="wc"><void-dialog-title>{count()}</void-dialog-title></void-dialog>
      <void-switch id="light">{count()}</void-switch>
    </>
  );
}

function Views() {
  const [show, setShow] = createSignal(true);
  return (
    <>
      <button id="toggle" onClick={() => setShow(!show())}>toggle</button>
      <Show when={show()} fallback={<div id="dummy">Dummy view</div>}><Children /></Show>
    </>
  );
}

const Properties = () => (
  <>
    <void-switch id="bool" checked={bool}>Switch</void-switch>
    <void-progress id="num" aria-label="Progress" value={num} />
    <void-input id="str" aria-label="Input" value={str} />
    <void-tags-input id="arr" aria-label="Tags" value={arr} />
    <void-bar-chart id="obj" aria-label="Chart" data={obj} />
    <void-textarea id="camel" aria-label="Text" prop:maxRows={camel} />
  </>
);

function Imperative() {
  const [handled, setHandled] = createSignal(false);
  return (
    <>
      <div id="handled">{String(handled())}</div>
      <void-button id="wc" ref={(el: HTMLElement) => el.addEventListener('void-click', () => setHandled(true))}>Go</void-button>
    </>
  );
}

// The typings list the events a <void-button> dispatches; the other spellings are only for this test.
declare module 'solid-js' {
  namespace JSX {
    interface HTMLAttributes<T> {
      'on:lowercaseevent'?: (event: Event) => void;
      'on:camelEvent'?: (event: Event) => void;
      'on:CAPSevent'?: (event: Event) => void;
      'on:PascalEvent'?: (event: Event) => void;
    }
  }
}

function Declarative() {
  const [seen, setSeen] = createStore({ lowercase: false, kebab: false, camel: false, caps: false, pascal: false });
  return (
    <>
      <For each={Object.keys(seen) as (keyof typeof seen)[]}>{(name) => <div id={name}>{String(seen[name])}</div>}</For>
      <void-button
        id="wc"
        on:lowercaseevent={() => setSeen('lowercase', true)}
        on:void-click={() => setSeen('kebab', true)}
        on:camelEvent={() => setSeen('camel', true)}
        on:CAPSevent={() => setSeen('caps', true)}
        on:PascalEvent={() => setSeen('pascal', true)}
      >Go</void-button>
    </>
  );
}

const views: Record<View, () => JSX.Element> = {
  'no-children': () => <void-divider id="wc" />,
  children: Children,
  rerender: Rerender,
  views: Views,
  properties: Properties,
  imperative: Imperative,
  declarative: Declarative,
};

window.mountView = (view) => void render(views[view], document.getElementById('app')!);
