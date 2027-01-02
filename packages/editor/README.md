# @voidable/editor

**Not released yet.** The package is marked private, nothing of it is published, and its interface can still change.

`<void-editor>` shows Markdown as it looks when finished. Markdown goes in through `value` and comes out of it, and what was not edited comes out byte for byte. How to use it is in the [guide](https://voidable.dev/guides/markdown-editor/).

## How the text stays safe

- The reader ([Lezer](https://github.com/lezer-parser/markdown)) gives the offset of every sign. Each block remembers the range of the text it came from (`src/source.ts`).
- ProseMirror never changes a node. A block that is still the same object was not edited, so its bytes are given back. This also holds after an undo.
- An edited block is written anew (`src/serialize.ts`). How its words were spelled is kept in attributes: `_` or `*`, `\*`, `&amp;`, where a line wraps.
- Each block that is written is read again and compared with what is drawn. Only where they differ is a sign escaped.
- What cannot be drawn is a raw block or a raw piece of a line, shown as the text it is: HTML, comments, document settings, footnotes, link targets, and tables with more cells than columns.

`tests/roundtrip.test.ts` makes random edits with fixed seeds and checks all of this after each one. `VITE_SEEDS` sets how many.

## What cannot be kept

- Markdown has no empty paragraph, and no space at the edge of bold words. Both are left out.
- A `\` right before a `|`, inside code, inside a table, cannot be written in GitHub's tables.
- A paragraph that has both kinds of line ends gets one kind when it is edited.

## Where things are

| File | What it does |
| --- | --- |
| `editor.ts` | The element |
| `parse.ts`, `serialize.ts`, `source.ts` | Markdown in, Markdown out, and where each block came from |
| `commands.ts`, `keys.ts`, `input.ts` | What can be done, by which key, and what is pasted or dropped |
| `pictures.ts`, `address.ts` | What is loaded, and which addresses are allowed |
| `drawn.ts`, `near.ts` | In a large document only what is near the screen is drawn |
| `plain.ts` | The Markdown view |

## Try it

The page is in Storybook under "Trials", and the browser tests use the same one:

```sh
mise run storybook
mise run test:browser -- specs/editor.spec.ts
```
