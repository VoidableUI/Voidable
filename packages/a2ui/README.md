# `@voidable/a2ui`

Light-DOM Voidable UI surface renderer for [A2UI](https://a2ui.org/) v0.9 and v1.0 JSON payloads, backed directly by `@a2ui/web_core`.

## Install

```sh
pnpm add @voidable/a2ui @voidable/ui @voidable/theme @a2ui/web_core lit
```

Import the Voidable UI elements, theme, and A2UI surface:

```ts
import '@voidable/theme/tokens.css';
import '@voidable/theme/void.css';
import '@voidable/a2ui/styles.css';
import '@voidable/ui';
import '@voidable/a2ui';
```

`styles.css` declares the theme's cascade-layer order and puts its rules in `components.void.components`, so it can be imported before or after `@voidable/theme` and stays below utility frameworks. Button labels in a surface are arbitrary text, so `void-button` inside `void-a2ui-surface` wraps (long sentences and unbroken URLs included) and stays within its container; short labels keep the control height, and `void-button` elsewhere is unchanged.

## Usage

```html
<void-a2ui-surface id="surface"></void-a2ui-surface>
```

```ts
const surface = document.querySelector('void-a2ui-surface');
surface.payload = [
  {
    version: '1.0',
    createSurface: {
      surfaceId: 'main',
      catalogId: 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
      components: [
        { id: 'root', component: 'Card', child: 'hello' },
        { id: 'hello', component: 'Text', text: 'Hello from Voidable' },
      ],
    },
  },
];

surface.addEventListener('void-a2ui-message', (event) => {
  // event.detail.message is the A2UI v1.0 renderer-to-agent envelope: forward it as it is
  // (always authenticate/authorize server-side). event.detail.dataModel goes beside it.
  send(event.detail.message, event.detail.dataModel);
});
```

### Element Attributes & Properties

- `payload` (`unknown`): A2UI protocol message object or array. When set via the `payload` HTML attribute, parsed safely as JSON without reflecting or throwing (`void-a2ui-error` with `code: 'INVALID_PAYLOAD'` is emitted on parse error).
- `surface-id` (`surfaceId`): Target surface ID (defaults to the first created surface).
- `processor`: Optional shared `@a2ui/web_core` `MessageProcessor` instance.
- `strict` (`boolean`, default `false`): Check every message against the A2UI schemas and the catalog. A surface may still arrive in parts: a placeholder stands for a child that is yet to come.
- `agent-calls` (`agentCalls`: `'action'`, `'live'` or `'off'`, default `'action'`): When a binding that calls an agent function is sent ([lookups](#lookups)). The app's decision; the agent cannot set it.
- `allow-password-fields` (`allowPasswordFields`, default `false`): Password inputs (`variant="obscured"`) are refused by default unless explicitly opted in.
- `long-text-rows` (`longTextRows`), `long-text-max-rows` (`longTextMaxRows`): Least and most lines of a `longText` `TextField`, unset by default (3 and 12). The app's layout decision; the agent cannot set it ([more](#changing-the-long-text-field)).
- `max-depth` (`maxDepth`, default `32`), `max-nodes` (`maxNodes`, default `1000`), `max-svg-path-length` (`maxSvgPathLength`, default `2048`).
- `renderers`, `icons`: Optional custom override maps ([icons](#icons)).
- `markdownRenderer`: Replaces the built-in Markdown of `Text` (see below). It must return DOM `Node`s or Lit `TemplateResult`s; raw HTML strings are refused. `null` shows the text as it was written.

### Events

- **`void-a2ui-message`** (`CustomEvent<VoidA2uiMessageDetail>`): Bubbling, composed, cancelable. Every renderer-to-agent message, in the exact A2UI v1.0 envelope (`{ version: '1.0', action | callAgentFunction | rendererFunctionResponse | error }`, valid against `renderer_to_agent.json`; the tests check it). `detail.message` is what the app forwards; `detail.dataModel` holds the data model of every surface with `sendDataModel` (absent otherwise, and on `error`). Wired by default on the surface's own processor.
  - **Function calls.** A `callAgentFunction` waits for the agent's answer, so the app must claim it with `event.preventDefault()`, forward it, and feed the reply back with `surface.processPayload([{ version: '1.0', agentFunctionResponse: { functionCallId, value } }])`. An unclaimed call fails at once (`void-a2ui-error`), never after the 30 s timeout. Declare the function in a catalog as an `AgentFunction` (`catalogs` property), so that its arguments are checked; from v1.0, a function no catalog declares goes to the agent as well. When a call in a binding is sent is up to `agent-calls` ([lookups](#lookups)). A `callRendererFunction` from the agent is answered by the surface itself with a `rendererFunctionResponse` on this event.
  - **Edits stay local until the user acts.** A2UI has no message per edit or keystroke: the data model reaches the agent with the next action (as `dataModel`). The one other way out is a [lookup](#lookups), which carries the text it reads: by default on Enter or a press on its button, and only with `agent-calls="live"` after typing.
  - **Several surfaces.** One element renders one surface. For several surfaces in one payload, share a processor (`createVoidA2uiProcessor({ outboundListener, unifiedOutbound: true })`, set as `processor` on each element, each with its own `surface-id`); the app then owns the outbound listener and `void-a2ui-message` is not dispatched.
- **`void-a2ui-action`** (`CustomEvent<VoidA2uiActionDetail>`): Bubbling, composed event emitted when a user invokes an A2UI action (`{ name, surfaceId, sourceComponentId, timestamp, context, catalogId?, dataModel?, userMessage?, metadata? }`); `void-a2ui-message` carries the same action in the spec's envelope.
- **`void-a2ui-submit`** (`CustomEvent<VoidA2uiSubmitDetail>`): Bubbling, composed, cancelable event emitted when the user presses unmodified `Enter` in a single-line `TextField` (`shortText`, `number`, `obscured`; never `longText`, never during IME composition or with Shift, Ctrl, Meta or Alt held) (`{ surfaceId, sourceComponentId, value, timestamp, lookups, dataModel? }`). `lookups` names the [lookups](#lookups) that read this field (`{ functionName, sent }`, `sent` when this Enter sent it), and is empty for a field without any. The field's binding is written before dispatch, so `value` and `dataModel` hold the live text. Calling `preventDefault()` on it cancels the `keydown`. It adds nothing to the A2UI catalog, so `strict` payloads stay valid.
- **`void-a2ui-waiting`** (`CustomEvent<VoidA2uiWaitingDetail>`): Bubbling, composed event emitted when the [lookups](#lookups) that wait for the user change (`{ surfaceId, lookups: { functionName, componentId?, hasTrigger }[] }`; empty once none waits). It never carries typed text, and typing alone does not repeat it.
- **`void-a2ui-open-url`** (`CustomEvent<VoidA2uiOpenUrlDetail>`): Bubbling, composed, cancelable event emitted when the user activates the catalog's `openUrl` (`{ url, surfaceId }`; only http, https, mailto and tel get this far). Without a listener the address opens in a new tab. Call `preventDefault()` to show the address first, or to refuse it. With a `processor` of your own, pass `openUrl` to `createVoidA2uiProcessor` instead.
- **`void-a2ui-error`** (`CustomEvent<VoidA2uiErrorDetail>`): Bubbling, composed event emitted on validation, security, or rendering rejections (`{ code, message, surfaceId?, componentId?, functionCallId?, details? }`; `functionCallId` is set when the error is the answer to a failed agent function call, and the `error` envelope then names the call, not the surface). One failure is one `error` envelope on `void-a2ui-message`.
  - **Which component.** `componentId` is the A2UI ID of the component whose expression failed, in a property, a check, an action's function or a `List` template (there the template's component, once for all its rows with the same message), also when typing or new data evaluates it again. Two components with the same fault are two events. The `error` envelope carries the same `componentId`, which A2UI 1.0 allows as a further member beside `code`, `message` and `surfaceId`; at most ten components per fault are sent to the agent in one go, while the event fires for all of them.
  - **When it is left out.** The surface leaves `componentId` out rather than guess: for a function that fails asynchronously (an agent function call is named by `functionCallId`), for `@index` outside a template, for a function that needs a user's action (`openUrl`) used in a property, for messages the processor refuses (`VALIDATION_FAILED` and the like), and with a `processor` that `createVoidA2uiProcessor` did not make.
  - **A component inside itself.** A reference to a component that is already around it draws nothing and takes no space, like a component of an unknown type; the rest of the card is drawn, and `CYCLIC_REFERENCE` (or `UNKNOWN_COMPONENT_TYPE`) names the component in its message. An update that breaks the cycle draws the real child. This includes a `List` template that leads back to its own list. The limits on nesting stay: a card more than 50 levels deep, or one whose cycles would draw more than 10,000 components, is refused with `RECURSION_LIMIT_EXCEEDED`.

### Methods

- **`getDataModel()`**: what the agent may see: the data model of every surface on the processor that sets `sendDataModel` (`renderer_data_model.json`), or `undefined` when none does. This is what `void-a2ui-message` carries.
- **`getSurfaceData()`**: a copy of the bound surface's current data (`/`), typed text included, whether or not the surface sets `sendDataModel`; `undefined` when no surface is bound. It is for the app's own use, for example to carry typed text over when a new surface replaces the card: it may hold text from obscured (password) fields, so never send it to the agent unless the surface asked for that. It is never put on `void-a2ui-message`. Changing the copy does not change the surface; write data back with `processPayload([{ version: '1.0', updateDataModel: { surfaceId, path: '/', value } }])`.
- **`waitingLookups`** (read-only property) and **`sendWaitingLookups()`**: the [lookups](#lookups) that wait for the user, and a method that sends them all and returns how many it sent.
- **`processPayload(messages)`**, **`getCapabilities(options?)`**.

### Lookups

A lookup is an agent function in a binding, such as a `Text` whose value is `lookup(q)`, where `q` is what the user types. Its arguments leave for the agent, so the surface holds it back until the user acts. `agent-calls` says what counts:

- **`action`** (default): it is sent once, with the values of that moment, when the user presses Enter in a single-line field it reads, or presses a lookup button: one whose own action calls the same function (in a `List`, the button of the same row). The button's own call and the binding's are then one call. Other buttons, such as Cancel, send no lookup.
- **`live`**: as `action`, and an edit by the user also sends the lookups that read the edited data, after 400 ms without another edit. Leaving `live` cancels what has not been sent.
- **`off`**: lookups are never sent, and are not errors. For people who may read the card but not act on it. It is about bindings only: a button's own action still works.

With all three, nothing is sent when a card opens, when its element is mounted again, for a new version of the card, for text the app or the agent put in, or when `agent-calls` changes. A function declared with `requiresUserActivation: true` is never sent by typing, also not with `live`; Enter or its button sends it.

The answer goes into the card: it is neither submitted nor closed, and the field keeps its text and focus. The same text shows the answer it had, without another call; a press on the lookup button asks again. When the agent refuses, or does not answer in 30 s, the card says that the lookup failed, `void-a2ui-error` fires with the `functionCallId`, and the user can try again with the same text or another.

**Submitting on Enter.** An app that takes `void-a2ui-submit` as "send the card" leaves a field with a lookup alone, also when the user presses Enter a second time and nothing is sent (`sent: false`):

```ts
surface.addEventListener('void-a2ui-submit', (event) => {
  if (event.detail.lookups.length > 0) return; // Enter looks something up here
  submitCard(event.detail);
});
```

**A lookup without a field or a button.** Nothing in such a card can send it (`hasTrigger` is `false`), so the app offers a button of its own:

```ts
surface.addEventListener('void-a2ui-waiting', (event) => {
  loadButton.hidden = event.detail.lookups.every((lookup) => lookup.hasTrigger);
});
loadButton.addEventListener('click', () => surface.sendWaitingLookups());
```

With a `processor` that `createVoidA2uiProcessor` did not make, lookups are held back in the same way, except that a function with `requiresUserActivation` in a binding is refused with an `EXPRESSION_ERROR`.

### Replacing a card

A second `createSurface` with the ID of a surface that is still there is an error (`INTEGRITY_ERROR`, sent to the agent once), and the old card stays. To put a whole new card on the same element, delete the old surface in front of the new messages, in the same payload:

```ts
surface.payload = [
  { version: '1.0', deleteSurface: { surfaceId: 'main' } },
  { version: '1.0', createSurface: { surfaceId: 'main', catalogId, components, dataModel } },
];
```

Or draw the new card in a new `<void-a2ui-surface>` and remove the old element. Either way the old data model goes with the old card, so input the user has not sent is lost, and so is the focus. To keep it, read `getSurfaceData()` first and write it back with `updateDataModel` (the next section shows this, and how to restore the focus). To change part of a card, send `updateComponents` or `updateDataModel` instead: the rest of the card and its input stay.

### Component IDs in the DOM

The outermost element each built-in renderer draws for a component carries two attributes, and no wrapper element is added for them:

- **`data-a2ui-id`**: the A2UI component ID (`id` in the payload).
- **`data-a2ui-path`**: the data path the component is drawn at: `/` outside a template, `/items/2` for the third copy of a `List` template, where one component is drawn once per item.

Together they name one drawn component, and both are the same in a new surface drawn from the same card, so an app that replaces the surface can find the field that had focus and focus it again (lists, tabs and modals included):

```ts
const el = document.activeElement?.closest('[data-a2ui-id]');
const key = el && `[data-a2ui-id="${el.dataset.a2uiId}"][data-a2ui-path="${el.dataset.a2uiPath}"]`;
const data = oldSurface.getSurfaceData();
// ... draw the new revision in newSurface, then:
newSurface.processPayload([{ version: '1.0', updateDataModel: { surfaceId, path: '/', value: data } }]);
await newSurface.updateComplete;
newSurface.querySelector(`${key} input, ${key} textarea, ${key}`)?.focus();
```

Element `id`s, where a renderer sets one, are unique per surface and change with every surface: do not rely on them. A component that a parent references twice at the same data path gets the same pair twice.

**Custom renderers** (`renderers`) get the same attributes from `ctx.componentAttrs(node)`, an element directive: put it on the outermost element the renderer draws. The surface does not add them for you.

```ts
surface.renderers = {
  Rating: (node, ctx) => html`<div class="rating" ${ctx.componentAttrs(node)}>…</div>`,
};
```

### Changing the long text field

A2UI's `TextField` has no property for the number of lines or for submitting with Enter, so an agent cannot ask for either, and the renderer adds no properties of its own to the catalog. By default a `longText` field grows with its text from 3 to 12 lines and then scrolls, and Enter starts a new line. The app that shows the surface can change both.

**Submit on Enter.** Wrap the built-in renderer: the label, the checks and the accessibility stay. `ctx.emitSubmit` fires `void-a2ui-submit` and sends the field's [lookups](#lookups), as Enter in a single-line field does. Shift+Enter still starts a new line, and Enter that ends an IME composition is left alone.

```ts
import { html } from 'lit';
import { defaultRenderers, readProps, unwrapString } from '@voidable/a2ui';

surface.renderers = {
  TextField: (node, ctx, depth) => {
    const field = defaultRenderers.TextField(node, ctx, depth);
    if (unwrapString(readProps(node).variant) !== 'longText') return field;
    const onKeydown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
      if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); // no line break
      ctx.emitSubmit(node.componentId, (e.target as HTMLTextAreaElement).value, node);
    };
    return html`<div style="display: contents" @keydown=${onKeydown}>${field}</div>`;
  },
};
```

To do it for one field only, test `node.componentId` as well. Say in the label or the placeholder that Enter sends.

**Other row bounds.** Set `long-text-rows` and `long-text-max-rows` on the surface; they apply to every `longText` field in it. A value that is not a number of 1 or more counts as unset (3 and 12), and a maximum below the rows is raised to them.

```html
<void-a2ui-surface long-text-rows="2" long-text-max-rows="6"></void-a2ui-surface>
```

**Your own field.** For bounds that differ from field to field, or another control, draw your own `<void-textarea>` and write the text back to the binding. This replaces the built-in field, so whatever you need of it (here the label and the message of a failed check) is yours to draw; `@accessibility` is in `readAccessibility(node)`.

```ts
import { ResolvedBinding, isWritable } from '@a2ui/web_core';
import { html } from 'lit';
import { defaultRenderers, readProps, unwrapString, unwrapStringArray } from '@voidable/a2ui';

surface.renderers = {
  TextField: (node, ctx, depth) => {
    const props = readProps(node);
    if (unwrapString(props.variant) !== 'longText') return defaultRenderers.TextField(node, ctx, depth);
    const onInput = (e: CustomEvent<{ value: string }>) => {
      if (props.value instanceof ResolvedBinding && isWritable(props.value)) props.value.set(e.detail.value);
    };
    return html`<void-field
      label=${unwrapString(props.label)}
      error=${unwrapStringArray(props.validationErrors)[0] ?? ''}
      ${ctx.componentAttrs(node)}
    >
      <void-textarea autosize rows="1" max-rows="5" .value=${unwrapString(props.value)} @void-input=${onInput}></void-textarea>
    </void-field>`;
  },
};
```

### Icons

The icons are [Tabler](https://tabler.io/icons)'s outline icons, one for each of the 59 names in A2UI's catalog. Only `pause` is our own: two lines. They are in the package, so there is no font and nothing to install.

An icon that is not in A2UI's list goes into the card as `svgPath`. To take one from [Tabler](https://tabler.io/icons), copy its outline SVG, leave out the empty `M0 0h24v24H0z` and join the `d` of its `<path>`s into one. It is drawn as a line 2 wide in a 24 by 24 box, without a fill. A key, a compass and "opens in a new window":

```json
[
  { "id": "key", "component": "Icon", "name": { "svgPath": "M16.555 3.843l3.602 3.602a2.877 2.877 0 0 1 0 4.069l-2.643 2.643a2.877 2.877 0 0 1 -4.069 0l-.301 -.301l-6.558 6.558a2 2 0 0 1 -1.239 .578l-.175 .008h-1.172a1 1 0 0 1 -.993 -.883l-.007 -.117v-1.172a2 2 0 0 1 .467 -1.284l.119 -.13l.414 -.414h2v-2h2v-2l2.144 -2.144l-.301 -.301a2.877 2.877 0 0 1 0 -4.069l2.643 -2.643a2.877 2.877 0 0 1 4.069 0M15 9h.01" } },
  { "id": "compass", "component": "Icon", "name": { "svgPath": "M8 16l2 -6l6 -2l-2 6l-6 2M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M12 3l0 2M12 19l0 2M3 12l2 0M19 12l2 0" } },
  { "id": "newWindow", "component": "Icon", "name": { "svgPath": "M12 6h-6a2 2 0 0 0 -2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-6M11 13l9 -9M15 4h5v5" }, "@accessibility": { "label": "Opens in a new window" } }
]
```

To change what a name draws, set `icons` on the surface: a path, `{ d }` or a Lit template for each name.

```ts
surface.icons = { pause: 'M8 5v14M16 5v14' };
```

### What the components become

- **Accessibility**: `@accessibility` (`label`, `description`, `live`, `hidden`) is applied to the element a screen reader reads, for controls the one inside the Void element. An explicit label wins over the visible one. A control that is `hidden` is also `inert`, so it cannot take focus unseen.
- **`Text`** renders simple Markdown: paragraphs, headings, lists, code, bold and italic. HTML stays text, a link shows its text and an image its alternative text, as the A2UI conformance suite asks.
- **`TextField`** with `variant: "longText"` is a `void-textarea` that grows with its text from 3 to 12 lines (`long-text-rows`, `long-text-max-rows`), then scrolls ([changing it](#changing-the-long-text-field)).
- **`ChoicePicker`**: radio buttons or checkboxes, toggles for `displayStyle: "chips"`, a combobox or multiselect when `filterable`.
- **`DateTimeInput`** takes any ISO 8601 value and shows it in the reader's time zone. A date with a time is written back with the reader's UTC offset (`2026-12-20T18:30:00+01:00`), unless the value it replaces had no zone.
- **`@checks`** with the severity `warning` or `info` show their message under the control without marking it invalid.

### Conformance

The official A2UI conformance cases for renderers (`adapter_conformance.yaml`, `accessibility.yaml`) and the examples of the basic catalog run against the surface in `tests/conformance/`, from a pinned copy of the suite. The support table, with every skipped or failing case and its reason, is on [voidable.dev/guides/a2ui-conformance](https://voidable.dev/guides/a2ui-conformance/); it makes no claim of full compliance.

### Security Model

- Only `http:` and `https:` URLs are rendered for media (`Image`, `Video`, `AudioPlayer`); `javascript:`, `data:`, `blob:`, `file:`, and relative URLs are blocked with `BLOCKED_URL`.
- Media elements enforce `referrerpolicy="no-referrer"` and never enable `autoplay`.
- Text never becomes HTML: the built-in Markdown makes elements from a fixed set and no links; custom `markdownRenderer` callbacks must return DOM nodes or Lit `TemplateResult`s (raw strings are rejected).
- **Important:** `void-a2ui-message`, `void-a2ui-action` and `void-a2ui-submit` are standard DOM events that can be forged or modified by client-side scripts or browser devtools. Treat incoming action payloads as untrusted user input and enforce authentication and authorization on your server.

## Licence

MIT. The icons are [Tabler](https://github.com/tabler/tabler-icons)'s (MIT): `THIRD-PARTY.txt` has the licence.
