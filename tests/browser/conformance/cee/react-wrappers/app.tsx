// SPDX-License-Identifier: MIT
//
// The Custom Elements Everywhere components through the wrappers of @voidable/ui-react.
import { BarChart, Button, Dialog, DialogTitle, Divider, Input, Progress, Switch, TagsInput, Textarea } from '@voidable/ui-react';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { arr, bool, camel, num, obj, str, type View } from '../data';

const Children = () => (
  <>
    <Dialog id="wc"><DialogTitle>Title</DialogTitle></Dialog>
    <Switch id="light">Label</Switch>
  </>
);

function Rerender() {
  const [count, setCount] = useState(1);
  return (
    <>
      <button id="bump" onClick={() => setCount(count + 1)}>bump</button>
      <Dialog id="wc"><DialogTitle>{count}</DialogTitle></Dialog>
      <Switch id="light">{count}</Switch>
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
    <Switch id="bool" checked={bool}>Switch</Switch>
    <Progress id="num" aria-label="Progress" value={num} />
    <Input id="str" aria-label="Input" value={str} />
    <TagsInput id="arr" aria-label="Tags" value={arr} />
    <BarChart id="obj" aria-label="Chart" data={obj} />
    <Textarea id="camel" aria-label="Text" maxRows={camel} />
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
      <Button id="wc" ref={ref}>Go</Button>
    </>
  );
}

// The wrappers take React's own events and the element's void-* events, so the
// lowercase event here is `click`; the other three spellings are n/a in the manifest.
function Declarative() {
  const [lowercase, setLowercase] = useState(false);
  const [kebab, setKebab] = useState(false);
  return (
    <>
      <div id="lowercase">{String(lowercase)}</div>
      <div id="kebab">{String(kebab)}</div>
      <Button id="wc" onClick={() => setLowercase(true)} onVoidClick={() => setKebab(true)}>Go</Button>
    </>
  );
}

const views: Record<View, () => React.ReactNode> = {
  'no-children': () => <Divider id="wc" />,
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
