// SPDX-License-Identifier: MIT
//
// React 19 app for specs/react.spec.ts, built against @voidable/ui-react's
// dist. Every piece of state has a setter on window.api so a test can play
// the part of the application, and every wrapper event is logged to
// window.events.
import { createElement, StrictMode, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import {
  Avatar,
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Image,
  ImageCaption,
  ImageHeader,
  Input,
  List,
  ListItem,
  Radio,
  RadioGroup,
  Select,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  useTheme,
} from '@voidable/ui-react';

declare global {
  interface Window {
    api: Record<string, (v: any) => void>;
    events: string[];
    submits: [string, string][][];
    mount: (strict?: boolean) => void;
    unmount: () => void;
    mountTheme: () => void;
    mountImages: () => void;
    mountPlainFields: () => void;
    mountRefuse: () => void;
  }
}

window.api = {};
window.events = [];
window.submits = [];

function App() {
  const [name, setName] = useState('init');
  const [bio, setBio] = useState('hello');
  const [agree, setAgree] = useState(false);
  const [on, setOn] = useState(true);
  const [country, setCountry] = useState('b');
  const [opts, setOpts] = useState(['a', 'b', 'c']);
  const [plan, setPlan] = useState('free');
  const [open, setOpen] = useState(false);
  const [dlgItems, setDlgItems] = useState(['one']);
  const [tabs, setTabs] = useState(['x', 'y', 'z']);
  const [tab, setTab] = useState('x');
  const [label, setLabel] = useState('v1');
  const [disabled, setDisabled] = useState(false);
  Object.assign(window.api, { setName, setBio, setAgree, setOn, setCountry, setOpts, setPlan, setOpen, setDlgItems, setTabs, setTab, setLabel, setDisabled });
  const log = (n: string, f?: (e: any) => void) => (e: any) => {
    window.events.push(`${n}:${JSON.stringify(e.detail ?? null, (_k, v) => (v instanceof Element ? v.tagName.toLowerCase() : v))}`);
    f?.(e);
  };

  return (
    <form
      id="rf"
      onSubmit={(e) => {
        e.preventDefault();
        window.submits.push([...new FormData(e.currentTarget)].map(([k, v]) => [k, String(v)]));
      }}
    >
      <Input id="r-name" name="name" aria-label="Name" autocorrect="off" value={name} disabled={disabled} onVoidInput={log('input', (e) => setName(e.detail.value))} />
      <Textarea id="r-bio" name="bio" aria-label="Bio" autocorrect={false} value={bio} onVoidInput={(e: any) => setBio(e.detail.value)} />
      <Checkbox id="r-agree" name="agree" checked={agree} onVoidChange={log('agree', (e) => setAgree(e.detail.checked))}>
        Agree
      </Checkbox>
      <Switch id="r-on" name="on" checked={on} onVoidChange={log('on', (e) => setOn(e.detail.checked))}>
        On
      </Switch>
      <Select id="r-country" aria-label="Country" value={country} onVoidChange={log('country', (e) => setCountry(e.detail.value))}>
        <select name="country">
          {opts.map((o) => (
            <option key={o} value={o}>
              Opt {o}
            </option>
          ))}
        </select>
      </Select>
      <RadioGroup id="r-plan" name="plan" label="Plan" value={plan} onVoidChange={log('plan', (e) => setPlan(e.detail.value))}>
        <Radio value="free">Free</Radio>
        <Radio value="pro">Pro</Radio>
      </RadioGroup>
      <Button id="r-submit" type="submit" disabled={disabled} onVoidClick={log('click')}>
        Save {label}
      </Button>
      <Dialog id="r-dlg" open={open} onVoidClose={log('close', () => setOpen(false))}>
        <DialogTitle>{`Dialog ${dlgItems.length}`}</DialogTitle>
        <DialogBody>
          {dlgItems.map((i) => (
            <p key={i} className="di">
              {i}
            </p>
          ))}
          <span id="r-dtext">{label}</span>
        </DialogBody>
      </Dialog>
      <DropdownMenu id="r-dd">
        <DropdownMenuTrigger>
          <button type="button" id="r-ddt">
            Menu {label}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          {opts.map((o) => (
            <DropdownMenuItem key={o} id={`r-ddi-${o}`} onVoidSelect={log(`select-${o}`)}>
              Item {o}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Tabs id="r-tabs" value={tab} onVoidChange={log('tab', (e) => setTab(e.detail.value))}>
        <TabsList>
          {tabs.map((t) => (
            <TabsTrigger key={t} value={t}>
              {`Tab ${t}`}
            </TabsTrigger>
          ))}
        </TabsList>
        {tabs.map((t) => (
          <TabsContent key={t} value={t}>
            Panel {t} {label}
          </TabsContent>
        ))}
      </Tabs>
    </form>
  );
}

let root: Root | null = null;
window.mount = (strict = false) => {
  root = createRoot(document.getElementById('app')!);
  flushSync(() => root!.render(strict ? <StrictMode><App /></StrictMode> : <App />));
};
window.unmount = () => flushSync(() => root?.unmount());

/** Renders what useTheme() reports, for the theme spec. */
function ThemeProbe() {
  return <output id="r-theme">{useTheme()}</output>;
}
window.mountTheme = () => {
  root = createRoot(document.getElementById('app')!);
  flushSync(() => root!.render(<ThemeProbe />));
};

/** Two images of one gallery whose lightbox parts follow state, for the image-parts spec. */
function Images() {
  const [name, setName] = useState('Ada');
  const [header, setHeader] = useState(true);
  const [version, setVersion] = useState(1);
  const [second, setSecond] = useState(true);
  const [shown, setShown] = useState(true);
  Object.assign(window.api, { setName, setHeader, setVersion, setSecond, setShown });
  const image = (id: string) => (
    <Image id={id} key={id} lightboxGroup="r">
      <img src={`/files/image.png?w=300&h=200&${id}`} width="300" height="200" alt={id} />
      {header && (
        <ImageHeader>
          {name} {id}{' '}
          <button type="button" id={`${id}-like`} onClick={() => window.events.push(`like:${id}:${name}`)}>
            Like
          </button>
        </ImageHeader>
      )}
      <ImageCaption key={version}>Caption {version} of {id}</ImageCaption>
    </Image>
  );
  return <div>{shown && [image('r1'), second && image('r2')]}</div>;
}
window.mountImages = () => {
  root = createRoot(document.getElementById('app')!);
  flushSync(() => root!.render(<StrictMode><Images /></StrictMode>));
};

/** The text controls as plain elements, without the wrappers: React sets the properties of a custom element itself. */
function PlainFields() {
  const [spellcheck, setSpellcheck] = useState<unknown>('false');
  Object.assign(window.api, { setSpellcheck });
  const props = spellcheck === undefined ? {} : { spellcheck };
  return (
    <>
      {['void-input', 'void-textarea', 'void-action-input', 'void-compose-input'].map((tag) =>
        createElement(tag, { key: tag, 'aria-label': tag, ...props }),
      )}
    </>
  );
}
window.mountPlainFields = () => {
  root = createRoot(document.getElementById('app')!);
  flushSync(() => root!.render(<StrictMode><PlainFields /></StrictMode>));
};

/** An application that holds the values and refuses a change: at most two topics and rows, and no plan but these. */
function Refuse() {
  const [topics, setTopics] = useState(['a', 'b']);
  const [rows, setRows] = useState<string[]>([]);
  const [plan, setPlan] = useState('free');
  const [country, setCountry] = useState('a');
  const [on, setOn] = useState(false);
  const [drawn, setDrawn] = useState(0);
  Object.assign(window.api, { setDrawn });
  const change = (ok: (e: any) => boolean, set: (e: any) => void) => (e: any) => {
    window.events.push(e.target.id);
    if (ok(e)) set(e);
    else e.preventDefault();
  };
  return (
    <form id="rf" onSubmit={(e) => { e.preventDefault(); window.submits.push([...new FormData(e.currentTarget)].map(([k, v]) => [k, String(v)])); }}>
      {['a', 'b', 'c'].map((t) => (
        <Checkbox key={t} id={`topic-${t}`} name="topic" value={t} checked={topics.includes(t)}
          onVoidChange={change((e) => !e.detail.checked || topics.length < 2, (e) => setTopics(e.detail.checked ? [...topics, t] : topics.filter((x) => x !== t)))}>
          Topic {t}
        </Checkbox>
      ))}
      <List id="rows" aria-label="Rows" onVoidChange={change((e) => e.detail.value.length <= 2, (e) => setRows(e.detail.value))}>
        {['x', 'y', 'z'].map((r) => (
          <ListItem key={r} id={`row-${r}`}>
            <Checkbox value={r} checked={rows.includes(r)} aria-label={`Select ${r}`}><Avatar initials={r} /></Checkbox> Row {r}
          </ListItem>
        ))}
      </List>
      <RadioGroup id="plan" name="plan" label="Plan" value={plan} onVoidChange={change((e) => e.detail.value !== 'pro', (e) => setPlan(e.detail.value))}>
        <Radio value="free">Free</Radio>
        <Radio value="pro">Pro</Radio>
        <Radio value="team">Team</Radio>
      </RadioGroup>
      <Select id="country" aria-label="Country" value={country} onVoidChange={change((e) => e.detail.value !== 'b', (e) => setCountry(e.detail.value))}>
        <select name="country"><option value="a">A</option><option value="b">B</option><option value="c">C</option></select>
      </Select>
      <Switch id="on" name="on" checked={on} onVoidChange={change(() => false, (e) => setOn(e.detail.checked))}>On</Switch>
      <output id="state">{JSON.stringify({ topics, rows, plan, country, on })}</output>
      <button id="save">Save {drawn}</button>
    </form>
  );
}
window.mountRefuse = () => {
  root = createRoot(document.getElementById('app')!);
  flushSync(() => root!.render(<StrictMode><Refuse /></StrictMode>));
};
