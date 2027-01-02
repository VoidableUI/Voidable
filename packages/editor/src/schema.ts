// SPDX-License-Identifier: MIT
import { Schema, type DOMOutputSpec, type Mark, type Node } from 'prosemirror-model';
import { isDangerous, linkTarget, schemeOf } from './address.js';

const cell = (tag: 'td' | 'th') => ({
  content: 'inline*',
  attrs: { colspan: { default: 1 }, rowspan: { default: 1 }, colwidth: { default: null }, align: { default: null } },
  tableRole: tag === 'th' ? 'header_cell' : 'cell',
  isolating: true,
  parseDOM: [
    {
      tag,
      getAttrs: (dom: HTMLElement) => {
        const align = dom.getAttribute('align') || dom.style.textAlign;
        return {
          colspan: Math.min(Number(dom.getAttribute('colspan')) || 1, 100),
          rowspan: Math.min(Number(dom.getAttribute('rowspan')) || 1, 100),
          align: ['left', 'center', 'right'].includes(align) ? align : null,
        };
      },
    },
  ],
  toDOM: (node: Node): DOMOutputSpec => [
    tag,
    {
      ...(node.attrs.colspan > 1 ? { colspan: node.attrs.colspan } : {}),
      ...(node.attrs.rowspan > 1 ? { rowspan: node.attrs.rowspan } : {}),
      ...(node.attrs.align ? { 'data-align': node.attrs.align } : {}),
    },
    0,
  ],
});

/**
 * The document as it is drawn. How a thing was written (`*` or `_`, `\*`, a line that wraps) is kept in
 * attributes, so that an edited paragraph changes only where it was edited.
 */
export const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'inline*', parseDOM: [{ tag: 'p' }], toDOM: () => ['p', 0] },
    heading: {
      group: 'block',
      content: 'inline*',
      defining: true,
      attrs: { level: { default: 1 } },
      parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({ tag: `h${level}`, attrs: { level } })),
      toDOM: (node) => [`h${node.attrs.level}`, 0],
    },
    blockquote: { group: 'block', content: 'block+', defining: true, parseDOM: [{ tag: 'blockquote' }], toDOM: () => ['blockquote', 0] },
    bullet_list: {
      group: 'block',
      content: 'list_item+',
      attrs: { marker: { default: '-' }, tight: { default: true } },
      parseDOM: [{ tag: 'ul' }],
      toDOM: (node) => ['ul', node.attrs.tight ? { 'data-tight': '' } : {}, 0],
    },
    ordered_list: {
      group: 'block',
      content: 'list_item+',
      attrs: { start: { default: 1 }, marker: { default: '.' }, tight: { default: true } },
      parseDOM: [{ tag: 'ol', getAttrs: (dom) => ({ start: Math.max(0, (dom as HTMLOListElement).start || 1) }) }],
      toDOM: (node) => ['ol', { ...(node.attrs.start === 1 ? {} : { start: node.attrs.start }), ...(node.attrs.tight ? { 'data-tight': '' } : {}) }, 0],
    },
    list_item: {
      content: 'block+',
      defining: true,
      attrs: { checked: { default: null } },
      parseDOM: [
        {
          tag: 'li',
          getAttrs: (dom) => {
            const box = dom.querySelector<HTMLInputElement>(':scope > input[type=checkbox], :scope > p:first-child > input[type=checkbox], :scope > label > input[type=checkbox]');
            return { checked: dom.hasAttribute('data-checked') ? dom.getAttribute('data-checked') === 'true' : box ? box.checked || box.hasAttribute('checked') : null };
          },
        },
      ],
      toDOM: (node) => ['li', node.attrs.checked === null ? {} : { 'data-checked': String(node.attrs.checked) }, 0],
    },
    code_block: {
      group: 'block',
      content: 'text*',
      marks: '',
      code: true,
      defining: true,
      attrs: { info: { default: '' } },
      parseDOM: [
        {
          tag: 'pre',
          preserveWhitespace: 'full',
          getAttrs: (dom) => ({ info: /(?:^|\s)language-([\w+#.-]+)/.exec(`${dom.className} ${dom.querySelector('code')?.className ?? ''}`)?.[1] ?? '' }),
        },
      ],
      toDOM: (node) => ['pre', { 'data-language': node.attrs.info }, ['code', 0]],
    },
    /** What the editor cannot draw, as the text it is: HTML, front matter, footnotes, link targets. */
    raw_block: {
      group: 'block',
      content: 'text*',
      marks: '',
      code: true,
      defining: true,
      isolating: true,
      attrs: { kind: { default: 'html' } },
      // Only what this page copied has the attribute: cleanHtml() takes it off everything else.
      parseDOM: [{ tag: 'pre[data-raw]', priority: 60, preserveWhitespace: 'full', getAttrs: (dom) => ({ kind: dom.getAttribute('data-raw') }) }],
      toDOM: (node) => ['pre', { 'data-raw': node.attrs.kind }, ['code', 0]],
    },
    horizontal_rule: { group: 'block', parseDOM: [{ tag: 'hr' }], toDOM: () => ['hr'] },
    table: { group: 'block', content: 'table_row+', tableRole: 'table', isolating: true, parseDOM: [{ tag: 'table' }], toDOM: () => ['table', ['tbody', 0]] },
    table_row: { content: '(table_cell | table_header)*', tableRole: 'row', parseDOM: [{ tag: 'tr' }], toDOM: () => ['tr', 0] },
    table_cell: cell('td'),
    table_header: cell('th'),
    text: { group: 'inline' },
    hard_break: {
      group: 'inline',
      inline: true,
      selectable: false,
      attrs: { raw: { default: null }, prefix: { default: '' } },
      parseDOM: [{ tag: 'br' }],
      toDOM: () => ['br'],
      leafText: () => '\n',
    },
    image: {
      group: 'inline',
      inline: true,
      attrs: { src: {}, alt: { default: '' }, title: { default: '' }, raw: { default: null } },
      parseDOM: [
        {
          tag: 'img[src]',
          getAttrs: (dom) => {
            const src = dom.getAttribute('src') ?? '';
            // What a word processor puts there is in its own files, or too long for a text.
            return isDangerous(src) || ['data', 'file', 'blob'].includes(schemeOf(src)) ? false : { src, alt: dom.getAttribute('alt') ?? '', title: dom.getAttribute('title') ?? '' };
          },
        },
      ],
      // Only for the clipboard: in the page it is drawn by PictureView, which asks the application first.
      toDOM: (node) => ['img', { ...(isDangerous(node.attrs.src) ? {} : { src: node.attrs.src }), alt: node.attrs.alt, ...(node.attrs.title ? { title: node.attrs.title } : {}) }],
    },
    /** A tag, a comment or a footnote's number inside a sentence. */
    raw_inline: {
      group: 'inline',
      inline: true,
      atom: true,
      attrs: { raw: {} },
      parseDOM: [{ tag: 'code[data-raw=inline]', priority: 60, getAttrs: (dom) => ({ raw: dom.textContent ?? '' }) }],
      toDOM: (node) => ['code', { 'data-raw': 'inline' }, node.attrs.raw],
      leafText: (node) => node.attrs.raw,
    },
  },
  // `depth` is how many marks a mark stood in, for `**[a](b)**` and `[**a**](b)`.
  marks: {
    link: {
      attrs: { href: {}, title: { default: '' }, open: { default: null }, close: { default: null }, depth: { default: 0 } },
      inclusive: false,
      parseDOM: [
        {
          tag: 'a[href]',
          getAttrs: (dom) => {
            const href = dom.getAttribute('href') ?? '';
            return linkTarget(href) === null ? false : { href, title: dom.getAttribute('title') ?? '' };
          },
        },
      ],
      toDOM: (mark) => {
        const href = linkTarget(mark.attrs.href);
        return ['a', { ...(href === null ? {} : { href }), ...(mark.attrs.title ? { title: mark.attrs.title } : {}), rel: 'noopener noreferrer' }, 0];
      },
    },
    em: { attrs: { open: { default: '*' }, depth: { default: 0 } }, parseDOM: [{ tag: 'i' }, { tag: 'em' }], toDOM: () => ['em', 0] },
    strong: {
      attrs: { open: { default: '**' }, depth: { default: 0 } },
      parseDOM: [{ tag: 'strong' }, { tag: 'b' }], // styles become tags in paste.ts
      toDOM: () => ['strong', 0],
    },
    strike: { attrs: { open: { default: '~~' }, depth: { default: 0 } }, parseDOM: [{ tag: 's' }, { tag: 'del' }, { tag: 'strike' }], toDOM: () => ['s', 0] },
    code: { attrs: { open: { default: null }, close: { default: null } }, inclusive: true, parseDOM: [{ tag: 'code' }, { tag: 'kbd' }, { tag: 'samp' }, { tag: 'tt' }], toDOM: () => ['code', 0] },
    /** Text written another way than it reads: `\*`, `&amp;`, or a space that is the end of a line. */
    spelling: {
      attrs: { text: {}, raw: {}, prefix: { default: '' } },
      inclusive: false,
      toDOM: (mark) => ['span', { 'data-spelling': mark.attrs.text === ' ' ? 'line' : 'escape' }, 0],
    },
  },
});

export const isLine = (mark: Mark): boolean => mark.type.name === 'spelling' && mark.attrs.text === ' ' && String(mark.attrs.raw).includes('\n');
