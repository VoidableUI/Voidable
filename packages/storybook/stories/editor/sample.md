---
title: Release notes
---

# How a release is made

Every change is **drawn first** and _built second_. Nobody merges before
there is a clear yes[^1], and `main` stays green.

## Before you start

- Look at the **real page**, not at an old picture.
- Run `npm test` to see what fails.
  - On a phone too.
  - And with a [screen reader](https://example.com/reader "How to").
- [x] The branch is new
- [ ] The notes are written

## What to send

Send **one picture with everything on it**, so that the question can be answered without opening anything else. Press <kbd>Ctrl</kbd> and <kbd>P</kbd> to print it.

| Picture             |    Size    | Needed    |
| :------------------ | :--------: | --------- |
| Laptop, both themes | 1440 x 900 | Always    |
| Phone               |  390 wide  | Always    |
| Long names          |    Any     | For lists |

## Pictures

One of the page's own, which loads by itself:

![Ice from above](own:ice)

One from another site, which waits for a press:

![A storm from above](https://voidable.dev/media/storm.jpg)

And one that is only opened:

![](http://example.com/plan.png)

### Words

> Short sentences.
> No walls of text.

```js
export const release = (version) => `v${version}`;
```

```mermaid
flowchart LR
  A[Drawn] --> B{Clear yes?}
  B -->|no| A
```

## Who decides

1. The person who asked.
2. Then the one who \*builds\* it.

***

<details>
<summary>Old decisions</summary>
They are kept as HTML, which the editor shows as it is.
</details>

[^1]: A yes in writing.
