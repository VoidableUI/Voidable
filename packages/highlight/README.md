# `@voidable/highlight`

Syntax highlighting for the `<void-code>` and `<void-diff>` of [Voidable UI](https://voidable.dev), in the page and in the colours of the theme.

## Install

```sh
pnpm add @voidable/highlight @voidable/ui @voidable/theme lit
```

```ts
import '@voidable/theme';
import '@voidable/highlight';
import '@voidable/highlight/styles.css';
```

## Use

Import it once: every `<void-code>` and `<void-diff>` is coloured.

```html
<void-code language="python"><pre><code>print("Hello")</code></pre></void-code>
```

Without a `language`, the `#!` line decides, then the file name in the `<void-code-title>`. When neither names a language the package has, the code stays plain.

A heredoc in shell code is coloured in the language it contains, from its `#!` line, the file it is written to, the command that reads it or its delimiter (`<<SQL`).

```html
<void-diff>
  <void-diff-title>src/app.js</void-diff-title>
  <void-diff-hunk>
    <void-diff-line kind="del">const a = <del>1</del>;</void-diff-line>
    <void-diff-line kind="add">const a = <ins>2</ins>;</void-diff-line>
  </void-diff-hunk>
</void-diff>
```

A diff, unified or split, takes the `language` or the file name in the `<void-diff-title>`. The old and the new file are read apart, each hunk on its own.

Languages: bash, sh, zsh, fish, python, go, rust, typescript, tsx, javascript, json, yaml, toml, html, css, sql, dockerfile, diff, markdown, protobuf, elixir, ruby, php, nix. Each is loaded when it is first used, from your own bundle.

The source is only ever inserted as text, with class names and no `style` attributes, so the package works under a strict Content-Security-Policy and with Trusted Types. More than 100,000 characters stay plain.

## Without the component

```ts
import { tokenize, tokenClass } from '@voidable/highlight/tokenize';

const { language, lines } = await tokenize(source, { language: 'fish' });
// lines[0]: [{ text: 'for', kind: 'keyword' }, { text: ' dir ', kind: null }, ...]
```

It needs no DOM. The [guide](https://voidable.dev/guides/syntax-highlighting/) has the options and the classes.

## Licence

MIT. The tokenizer and its regular expression engine are [Shiki](https://shiki.style)'s (MIT). The grammars in `dist/grammars/` are other projects', under the MIT licence, the Apache License 2.0 or the TextMate bundle licence: `THIRD-PARTY.txt` lists each.
