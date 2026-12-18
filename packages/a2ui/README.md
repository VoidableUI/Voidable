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

surface.addEventListener('void-a2ui-action', (event) => {
  // Forward event.detail to your backend API (always authenticate/authorize server-side).
  console.log(event.detail);
});
```

### Element Attributes & Properties

- `payload` (`unknown`): A2UI protocol message object or array. When set via the `payload` HTML attribute, parsed safely as JSON without reflecting or throwing (`void-a2ui-error` with `code: 'INVALID_PAYLOAD'` is emitted on parse error).
- `surface-id` (`surfaceId`): Target surface ID (defaults to the first created surface).
- `processor`: Optional shared `@a2ui/web_core` `MessageProcessor` instance.
- `strict` (`boolean`, default `false`): Toggle strict `@a2ui/web_core` schema validation.
- `allow-password-fields` (`allowPasswordFields`, default `false`): Password inputs (`variant="obscured"`) are refused by default unless explicitly opted in.
- `max-depth` (`maxDepth`, default `32`), `max-nodes` (`maxNodes`, default `1000`), `max-svg-path-length` (`maxSvgPathLength`, default `2048`).
- `renderers`, `icons`, `markdownRenderer`: Optional custom override maps/hooks (`markdownRenderer` must return DOM `Node`s or Lit `TemplateResult`s — raw HTML strings are refused).

### Events

- **`void-a2ui-action`** (`CustomEvent<VoidA2uiActionDetail>`): Bubbling, composed event emitted when a user invokes an A2UI action (`{ name, surfaceId, sourceComponentId, timestamp, context, catalogId?, dataModel? }`).
- **`void-a2ui-submit`** (`CustomEvent<VoidA2uiSubmitDetail>`): Bubbling, composed, cancelable event emitted when the user presses unmodified `Enter` in a single-line `TextField` (`shortText`, `number`, `obscured`; never `longText`, never during IME composition or with Shift, Ctrl, Meta or Alt held) (`{ surfaceId, sourceComponentId, value, timestamp, dataModel? }`). The field's binding is written before dispatch, so `value` and `dataModel` hold the live text. Calling `preventDefault()` on it cancels the `keydown`. It adds nothing to the A2UI catalog, so `strict` payloads stay valid.
- **`void-a2ui-error`** (`CustomEvent<VoidA2uiErrorDetail>`): Bubbling, composed event emitted on validation, security, or rendering rejections (`{ code, message, surfaceId?, componentId?, details? }`).

### Security Model

- Only `http:` and `https:` URLs are rendered for media (`Image`, `Video`, `AudioPlayer`); `javascript:`, `data:`, `blob:`, `file:`, and relative URLs are blocked with `BLOCKED_URL`.
- Media elements enforce `referrerpolicy="no-referrer"` and never enable `autoplay`.
- Text renders as plain text (`textContent`) by default; custom `markdownRenderer` callbacks must return DOM nodes or Lit `TemplateResult`s (raw strings are rejected).
- **Important:** `void-a2ui-action` and `void-a2ui-submit` are standard DOM events that can be forged or modified by client-side scripts or browser devtools. Treat incoming action payloads as untrusted user input and enforce authentication and authorization on your server.
