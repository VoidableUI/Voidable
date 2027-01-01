# Voidable UI for Phoenix LiveView

Two packages work together:

- **Hex** `live_voidable` (`hex/`): HEEx function components that render the
  `<void-*>` custom elements (`use VoidableUI`).
- **npm** `@voidable/ui-liveview` (`src/`): `VoidHooks` (bridges Voidable
  custom events to `pushEvent`) and `VoidDOM` (keeps client state across
  LiveView patches).

Load `@voidable/ui` and a theme such as `@voidable/theme` in your asset
pipeline as usual; the components have no styling without a theme. To load each
component only when its tag first appears (in the page or in a LiveView patch),
import `@voidable/ui/autoloader` instead of `@voidable/ui`; see
[Loading components](https://voidable.dev/getting-started/loading/).

## Setup

```js
import { Socket } from "phoenix";
import { LiveSocket } from "phoenix_live_view";
import { VoidHooks, VoidDOM } from "@voidable/ui-liveview";

const liveSocket = new LiveSocket("/live", Socket, {
  hooks: { ...VoidHooks },
  dom: VoidDOM, // onBeforeElUpdated
});
```

If you use esbuild without `node_modules`, import the source directly (the demo
does: `import {VoidHooks, VoidDOM} from "../../../src/index.ts"`).

## Development warnings

Render `VoidableUI.Dev.warnings` once in the root layout, after your app script, to have misused `<void-*>` markup (a wrong attribute, a value outside the allowed set, a child in the wrong parent) reported in the browser console, including what LiveView patches in later:

```heex
<script defer phx-track-static type="text/javascript" src={~p"/assets/app.js"}></script>
<VoidableUI.Dev.warnings />
```

It renders nothing outside the `:dev` environment. `config :live_voidable, dev_warnings: false | true | :throw` changes that.

## Events

Use LiveView's own bindings first: `phx-click` works on `button`, `tag`,
`card`, `dropdown_menu_item`, `menu_item` and a `<void-tabs-trigger>`,
and `phx-change` / `phx-submit` on the form around the controls, which all
submit under their `name`.

For a Voidable event no binding covers, opt in per element with `events`:
`events` bridges all of the component's events, `events={["void-close"]}` only
those. The component then renders `phx-hook="VoidEvent"` and
`data-void-events`; without `events` it renders neither. Each bridged event is
pushed to the server as a LiveView event of the same name, after the browser
has handled it (so a `phx-click` on the same element runs first):

```heex
<.dialog id="confirm" events={["void-close"]}><void-dialog-title>Delete?</void-dialog-title>...</.dialog>
```


```elixir
def handle_event("void-change", %{"id" => id, "name" => name, "detail" => detail}, socket) do
  ...
end
```

The payload is `%{"id", "name", "event", "detail"}`; the fields of `detail`
(for example `"value"`) are also available at the top level. Set `phx-target`
on the component (a `@myself` cid or a selector) to route the event to a
LiveComponent.

## State across patches

`VoidDOM` calls each component's pre-morph hook during morphdom patches:
client state of every reflected property (`open`, `checked`, `pressed`,
`collapsed`, `value`, ...) is kept only while the server keeps rendering the
same value it rendered last time. When the server renders a different value,
the server wins, so `open={false}` really closes a dialog the client opened.
The rule lives in `@voidable/ui` and is the same for the Turbo and Livewire
adapters.

## Ids and `phx-update="ignore"`

A component renders an `id` only when you pass one, or when it needs one: with
`events` (or a `phx-hook` or `phx-update` of your own), and on a `resizable`
sidebar. That id is derived from the kind, the `phx-*` attributes, the `name`
and, for a radio, checkbox, tree item, reaction or file chip, the `value`. Pass
an `id` to each when a page has more than one of a component with `events`, and
to the components in a list whose order changes. `phx-update="ignore"` protects the children Voidable components
relocate, but also blocks all server attribute updates, so it is opt-in per
element. See the `VoidableUI.Components` moduledoc for guidance.

## Typing through patches

A patch that arrives while the user types (the echo of an earlier
`phx-change`, a few keys behind) does not rewrite the field with focus in it,
and the clone LiveView patches while it waits for a reply is put back without
losing a key: nothing typed is lost and focus stays in the field.

## Charts and gauges

The charts take their data as the JSON `data` attribute (a gauge's `zones` too), so the first, static render already contains it and the chart draws with no script and no hook. The `bar_chart`, `line_chart`, `donut_chart` and `gauge` components encode `data` (and `zones`) for you from maps and lists. Render new data and the chart animates to it; an unchanged value leaves the attribute alone and does not animate again. Each chart carries a visually hidden data table captioned with `aria_label` (the drawing is hidden from assistive technology); `show_table` shows it below the chart.

```heex
<.bar_chart id="revenue" data={%{labels: ["Q1", "Q2"], series: [%{name: "2025", values: [4, 8]}]}} aria_label="Revenue by quarter" />
<.line_chart id="visits" data={@visits} interpolation="step" aria_label="Visitors per day" />
<.donut_chart id="sources" data={%{segments: [%{name: "Search", value: 40}]}} show_total aria_label="Traffic by source" />
<.gauge id="disk" value={42} unit="%" aria_label="Disk usage" />
<.gauge id="storage" data={%{segments: [%{name: "Used", value: 40}]}} aria_label="Storage" />
```

A gauge with a single `value` is plain attributes and needs no hook. Pass an `id` when you render several charts on one page. Set `aria_label` and state the key figures in the text around the chart.

## Booleans

Every boolean is off when it is absent. Something drawn by default is
turned off with a `hide_*` attribute: `hide_close` on `dialog` and `drawer`,
`hide_border` on `nav_bar`, `hide_input` on `color_picker`, `hide_icon` on
`alert` and `error_fallback`, and `hide_value`, `hide_tick_min` and `hide_tick_max` on
`gauge`. For example `<.error_fallback hide_icon />`.

## Native input attributes

`input`, `textarea` and `action_input` declare `autocomplete`, `minlength`
and `maxlength` (and `pattern` on the single-line inputs); `inputmode`,
`enterkeyhint`, `autocapitalize`, `autocorrect` and `spellcheck` pass through
as global attributes. `number_input` accepts `step="any"` and decimal `value`, `min`
and `max`, and `stat` takes `description`.

## Testing

`Phoenix.LiveViewTest` sees the server-rendered markup before any component script runs, so there is nothing to wait for: assert on markup (`has_element?(view, "void-switch[checked]")`). For behaviour in a browser (Wallaby, Playwright), load `@voidable/ui/testing` in the test build, which sets `data-void-ready` on `<html>` while the components are defined and rendered, and turn motion off with `data-anim-speed="off"` on `<html>`:

```elixir
# config/test.exs
config :my_app, anim_speed: "off"
```

```heex
<html lang="en" data-anim-speed={Application.get_env(:my_app, :anim_speed)}>
```

```elixir
session
|> visit("/settings")
|> assert_has(Query.css("html[data-void-ready]"))
|> click(Query.button("Save"))
```

A toast still closes after its `duration` with animation off: it is a timer. See [Testing](https://voidable.dev/guides/testing/).

## For AI agents

`@voidable/ui-liveview/llms.txt` (npm) and `llms.txt` in the `live_voidable` Hex package summarise this adapter's API, including every HEEx component. Every element's parts, attributes and events are in `@voidable/ui/reference.md` (`node_modules/@voidable/ui/dist/reference.md`).
