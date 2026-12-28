// SPDX-License-Identifier: MIT
//
// The Custom Elements Everywhere components on void-* tags, in plain React 19.
import type {} from '@voidable/ui/types/react';
import '@voidable/ui';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { arr, bool, camel, num, obj, str, type View } from '../data';

const Children = () => (
  <>
    <void-dialog id="wc"><void-dialog-title>Title</void-dialog-title></void-dialog>
    <void-switch id="light">Label</void-switch>
  </>
);

function Rerender() {
  const [count, setCount] = useState(1);
  return (
    <>
      <button id="bump" onClick={() => setCount(count + 1)}>bump</button>
      <void-dialog id="wc"><void-dialog-title>{count}</void-dialog-title></void-dialog>
      <void-switch id="light">{count}</void-switch>
    </>
  );
}

function Views() {
  const [show, setShow] = useState(true);
  return (
    <>
      <button id="toggle" onClick={() => setShow(!show)}>toggle</button>
      {show ? <Children /> : <div id="dummy">Dummy view</div>}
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
    <void-textarea id="camel" aria-label="Text" maxRows={camel} />
  </>
);

function Imperative() {
  const ref = useRef<HTMLElementTagNameMap['void-button']>(null);
  const [handled, setHandled] = useState(false);
  useEffect(() => {
    const el = ref.current!;
    const on = () => setHandled(true);
    el.addEventListener('void-click', on);
    return () => el.removeEventListener('void-click', on);
  }, []);
  return (
    <>
      <div id="handled">{String(handled)}</div>
      <void-button id="wc" ref={ref}>Go</void-button>
    </>
  );
}

function Declarative() {
  const [handled, setHandled] = useState<Record<string, boolean>>({});
  const on = (name: string) => () => setHandled((h) => ({ ...h, [name]: true }));
  // Names no void-* element dispatches, so the typings do not list them.
  const others = { onlowercaseevent: on('lowercase'), oncamelEvent: on('camel'), onCAPSevent: on('caps'), onPascalEvent: on('pascal') };
  return (
    <>
      {['lowercase', 'kebab', 'camel', 'caps', 'pascal'].map((n) => <div key={n} id={n}>{String(!!handled[n])}</div>)}
      <void-button id="wc" onvoid-click={on('kebab')} {...others}>Go</void-button>
    </>
  );
}

const views: Record<View, () => React.ReactNode> = {
  'no-children': () => <void-divider id="wc" />,
  children: Children,
  rerender: Rerender,
  views: Views,
  properties: Properties,
  imperative: Imperative,
  declarative: Declarative,
};

window.mountView = (view) => {
  const Root = views[view];
  createRoot(document.getElementById('app')!).render(<Root />);
};
