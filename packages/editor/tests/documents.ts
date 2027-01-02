// SPDX-License-Identifier: MIT
//
// Texts written for these tests. Each one holds a few spellings of one thing.
export const documents: Record<string, string> = {
  headings: '# One\n\nTwo\n===\n\nThree *words* here\n---\n\n## Four ##\n\n   ### Five\n#### Six\nright below\n\n#\n\n###### Seven\n',
  paragraphs: 'A line that\nwraps twice  and has\ntwo  spaces.\n\n\n\nAfter three empty lines.\n   Three spaces first,\n     five on the next.\n',
  'hard breaks': 'Two spaces  \nthen a backslash\\\nthen   \nthree spaces.\n',
  marks: 'This is *one* and _two_, **three** and __four__, ***five*** and **six *seven* eight**, ~~nine~~ and ~ten~. In_a_word and 2 * 3 * 4.\n',
  code: 'Use `one`, `` two ` ticks `` and ` padded `. Also `a\nwrap` here.\n',
  escapes: 'Not \\*bold\\*, not \\_this\\_, \\[not a link\\], 1\\. and \\# and \\\\ and a\\|b.\n\nA &amp; B &lt;tag&gt; &copy; &#35; &nbsp;x. AT&T &unknown;\n',
  links: 'A [link](https://example.com "Title"), [one](<a b> \'t\'), [ref][Target], [target][], [target], <https://example.com/a>, https://example.com/b and [no such][thing] or [this].\n\n[target]: https://example.com/c "See"\n',
  'links with marks': '[**bold** and `code`](/x) and **[link](/y)** and [![alt](/i.png)](/z) and [](/empty). [https://example.com/a](https://example.com/b)\n',
  images: 'A ![picture](/a.png "Title") and ![by name][pic] and ![](/b.png).\n\n[pic]: /c.png\n',
  'list marks': '- minus\n- minus\n\n* star\n* star\n\n+ plus\n+ plus\n\n1. dot\n2. dot\n\n1) bracket\n2) bracket\n\n7. seven\n7. seven again\n',
  'nested lists': '- one\n  - two\n    - three\n\n      with a paragraph\n  - four\n- five\n  1. six\n     - seven\n\n     eight\n  2. nine\n',
  'wide lists': '-   three spaces\n\n    and a paragraph\n-   again\n    - nested\n\n10. ten\n\n    below ten\n11. eleven\n',
  'tab lists': '-\ttab\n\n\tbelow\n-\tagain\n',
  'loose lists': '- one\n\n- two\n\n\n- three\n',
  'task lists': '- [ ] open\n- [x] done\n- [X] done too\n  - [ ] *nested*\n    wraps\n- plain\n\n1. [ ] numbered\n',
  'empty items': '-\n- two\n-\n\n1.\n2. two\n',
  'lists with blocks': '- text\n  ```js\n  const a = 1;\n\n    indented();\n  ```\n- > quote\n  > more\n- | a | b |\n  | - | - |\n  | 1 | 2 |\n-     indented code\n- # Heading\n',
  quotes: '> one\n> two\nlazy\n>\n> > nested\n> > more\n>\n> - list\n>   wraps\n> - [ ] task\n\n>no space\n>again\n',
  tables: '| Name | Size | Left |\n|------|:----:|:-----|\n| `a\\|b` | **1** | x |\n| a \\| b |  | [l](/u) |\n|   | wide   | |\n| short |\n\na | b\n--|--:\n1 | 2\n\n| one |\n|-----|\n| 1   |\n',
  'table with only a head': '| a | b |\n|:--|---|\n\n> | c |\n> | - |\n',
  'table with too many cells': '| a | b |\n|---|---|\n| 1 | 2 | 3 |\n',
  'code blocks': '```js title="x"\nconst a = `b`;\n\n\treturn;\n```\n\n~~~\n```\n~~~\n\n````md\n```js\nx\n```\n````\n\n    indented\n\n      more\n\n```\n\n```\n\n```\n```\n',
  'code without an end': 'Text\n\n```js\nconst a = 1;\n',
  mermaid: '```mermaid\nflowchart LR\n  A[Start] --> B{Yes?}\n  B -->|no| A\n```\n',
  html: '<div class="note">\n\n**Inside**\n\n</div>\n\n<details>\n<summary>More</summary>\nText\n</details>\n\nPress <kbd>Ctrl</kbd> and<br>go <!-- a remark --> on.\n\n<script>\nalert(1);\n\n</script>\n',
  comments: '<!-- one line -->\n\n<!--\nmany\n\nlines\n-->\n\nText\n',
  'front matter': '---\ntitle: "A text"\ntags: [a, b]\n---\n\n# Title\n\n---\n\nText\n',
  footnotes: 'A note[^1] and one[^long].\n\n[^1]: Short.\n[^long]: First line\n    and more.\n\n    A second paragraph.\n\nAfter.\n',
  rules: 'a\n\n---\n\n***\n\n_ _ _\n\n- - -\n',
  math: 'Inline $a_b * c_d$ and\n\n$$\nx_1 * y_2\n$$\n\n:::note\nA directive\n:::\n',
  'no last line end': '# Title\n\nText',
  'many last line ends': '\n\n# Title\n\nText\n\n\n',
  'white space at the end': 'Text   \n\nMore\t\n   \n',
  'Windows line ends': '# Title\r\n\r\nA line\r\nthat wraps.\r\n\r\n- one\r\n- two\r\n\r\n```\r\ncode\r\n\r\nmore\r\n```\r\n\r\n| a | b |\r\n|---|---|\r\n| 1 | 2 |\r\n',
  'mixed line ends': '# Title\r\n\r\nOne\nTwo\r\n\nThree\n',
  'byte order mark': '\uFEFF# Title\n\nText\n',
  scripts: 'Grüße, 你好世界, שלום עולם, مرحبا. Emoji 👩‍💻 and 🇪🇺. e\u0301 and a\u00a0b and zero\u200bwidth.\n\n- 日本語の**太字**です\n',
  'tight blocks': '# Title\nText\n- a\n- b\n## Next\n```\nx\n```\nText\n> quote\n***\nEnd\n',
  empty: '',
  'only white space': '\n  \n',
};

/** Everything in one text. */
export const everything = Object.entries(documents)
  .filter(([name]) => !/^(front matter|byte order|Windows|mixed|only|empty$|no last|code without)/.test(name))
  .map(([name, text]) => `## ${name}\n\n${text}`)
  .join('\n');
