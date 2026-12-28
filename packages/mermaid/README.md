# `@voidable/mermaid`

`<void-mermaid>`: [Mermaid](https://mermaid.js.org/) diagrams for [Voidable UI](https://voidable.dev), safe for source you did not write (chat messages, documents, model output).

## Install

```sh
pnpm add @voidable/mermaid @voidable/ui @voidable/theme mermaid lit
```

```ts
import '@voidable/theme';
import '@voidable/mermaid';
import '@voidable/mermaid/styles.css';
```

## Use

```html
<void-mermaid aria-label="Login flow">
  <void-mermaid-source-trigger><button type="button">Source</button></void-mermaid-source-trigger>
  <void-mermaid-copy><button type="button"></button></void-mermaid-copy>
  <pre><code>flowchart LR
  A[Visit] --> B[Log in]</code></pre>
</void-mermaid>
```

The source is the `<pre><code>` you write. It is what shows before the script loads, and when the diagram cannot be drawn. Escape `<`, `>` and `&` as in any HTML. Both controls are optional. Put the element in a `<void-card>` if you want a card around it.

| Attribute | Default | What it does |
|---|---|---|
| `show-source` | off | Shows the source instead of the diagram |
| `max-chars` | `10000` | Longer sources are not drawn |
| `max-edges` | `200` | Diagrams with more edges are not drawn |
| `state` | | Written by the element: `loading`, `rendered` or `error` |

`aria-label` names the diagram. `element.value` is the source and `element.copy()` copies it.

| Event | Detail |
|---|---|
| `void-render` | `{ value }`: a diagram was drawn (again after a theme change) |
| `void-error` | `{ value, reason }`: `too-large`, `unsafe` or `render` |
| `void-copy` | `{ value }`: the source was copied. When the browser refuses, nothing fires, `copy()` resolves to `false`, and the copy button shows a cross and "Could not copy" is announced |

`registerMermaidMessages(locale, messages)` translates the built-in strings.

## Theme

Colours and font come from the theme where the element is, and the diagram is redrawn when `data-theme`, `data-void-theme`, a skin, a class or a style changes on it or an ancestor, or the system colour scheme changes. The box takes `--void-mermaid-surface`, `--void-mermaid-border`, `--void-mermaid-radius` and `--void-mermaid-padding`.

## Untrusted source

Mermaid runs with `securityLevel: 'strict'` and without HTML labels, and a diagram's own front matter or `%%{init}%%` directive cannot change that. Sources that could load a resource (URLs in styles, images, `themeCSS`) are refused, and the SVG is sanitized with DOMPurify. None of this is configurable. Links in diagrams are removed.

On a page that enforces Trusted Types, Mermaid's own stylesheet string needs a `default` policy that lets it through; without one the element shows the source. The [Mermaid guide](https://voidable.dev/guides/mermaid/#trusted-types) has the policy.

Mermaid is imported when the first diagram is drawn. Its configuration is global: an application that also calls `mermaid.initialize` shares it.
