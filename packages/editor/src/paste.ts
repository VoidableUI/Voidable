// SPDX-License-Identifier: MIT
//
// What comes in from the clipboard. The HTML is read into a document that runs nothing and loads nothing,
// and the schema then takes only what it knows: text, marks, and addresses address.ts lets through.
import { DOMSerializer, type Node, Slice } from 'prosemirror-model';
import { parseMarkdown } from './parse.js';
import { schema } from './schema.js';
import { readHtml } from './trusted.js';

/** Marks raw blocks this page copied itself. A page one copies from cannot know it. */
const OWN = crypto.getRandomValues(new Uint32Array(4)).join('-');

const nodes = DOMSerializer.nodesFromSchema(schema);
export const clipboardSerializer = new DOMSerializer(
  {
    ...nodes,
    raw_block: (node: Node) => ['pre', { 'data-raw': node.attrs.kind, 'data-own': OWN }, ['code', 0]],
    raw_inline: (node: Node) => ['code', { 'data-raw': 'inline', 'data-own': OWN }, node.attrs.raw],
  },
  DOMSerializer.marksFromSchema(schema),
);

const DROP = 'script, style, template, noscript, iframe, object, embed, link, meta, title, svg, math, button, input:not([type=checkbox]), select, textarea, [hidden], [aria-hidden=true]';

/** A word processor writes lists as paragraphs that say how deep they are. */
function wordLists(body: HTMLElement): void {
  const level = (node: Element | null) => Number(/mso-list:[^;"]*level(\d+)/i.exec(node?.getAttribute('data-style') ?? '')?.[1] ?? 0);
  const doc = body.ownerDocument;
  let open: { list: HTMLElement; level: number }[] = [];
  let last: Element | null = null;
  for (const line of body.querySelectorAll<HTMLElement>('p, h1, h2, h3, h4, h5, h6')) {
    const depth = level(line);
    if (!depth) continue;
    if (!last || last !== line.previousElementSibling) open = [];
    const sign = [...line.querySelectorAll<HTMLElement>('span')].find((span) => /mso-list:\s*ignore/i.test(span.getAttribute('data-style') ?? ''));
    const ordered = /^\s*\(?(\d+|[a-z]{1,4})[.)]/i.exec(sign?.textContent ?? '');
    sign?.remove();
    while (open.length && open.at(-1)!.level > depth) open.pop();
    if (!open.length || open.at(-1)!.level < depth) {
      const list = doc.createElement(ordered ? 'ol' : 'ul');
      if (ordered && Number(ordered[1]) > 1) list.setAttribute('start', ordered[1]!);
      const parent = open.at(-1)?.list.lastElementChild;
      if (parent) parent.append(list);
      else line.before(list);
      open.push({ list, level: depth });
    }
    const item = doc.createElement('li');
    const words = doc.createElement('p');
    words.append(...line.childNodes);
    item.append(words);
    open.at(-1)!.list.append(item);
    line.remove();
    last = open[0]!.list;
  }
}

/**
 * Bold and italic that were only a style, as tags. Every style goes: a page with a strict policy refuses
 * them, and then the engine would not see them either.
 */
function plainStyles(node: HTMLElement): void {
  const given = node.getAttribute('data-style');
  if (given === null) return;
  node.removeAttribute('data-style');
  const style = new Map(given.split(';').map((rule) => [rule.split(':')[0]!.trim().toLowerCase(), rule.slice(rule.indexOf(':') + 1).trim().toLowerCase()]));
  const weight = style.get('font-weight') ?? '';
  // A well-known office suite wraps everything it copies in <b style="font-weight:normal">.
  if (node.matches('b, strong') && /^(normal|[1-5]00)$/.test(weight)) return node.replaceWith(...node.childNodes);
  // On a block it would be the look of a heading or a cell, and not of some words.
  if (!node.matches('span, a, font')) return;
  const tags = [
    /^(bold|[6-9]00)$/.test(weight) && 'strong',
    style.get('font-style') === 'italic' && 'em',
    /line-through/.test(`${style.get('text-decoration')} ${style.get('text-decoration-line')}`) && 's',
  ];
  for (const tag of tags) {
    if (!tag) continue;
    const wrap = node.ownerDocument.createElement(tag);
    wrap.append(...node.childNodes);
    node.append(wrap);
  }
}

export function cleanHtml(html: string): string {
  // Under a strict policy a browser complains of each style it reads, so none is there when it reads.
  const calm = html
    .replace(/<style[^]*?<\/style\s*>/gi, '')
    .replace(/<[a-z](?:"[^"]*"|'[^']*'|[^'">])*>/gi, (tag) => tag.replace(/(\s)style(\s*=)/gi, '$1data-style$2'));
  const doc = readHtml(calm);
  const { body } = doc;
  wordLists(body);
  for (const node of body.querySelectorAll(DROP)) node.remove();
  const comments = doc.createTreeWalker(body, 128 /* comments */);
  const found: ChildNode[] = [];
  while (comments.nextNode()) found.push(comments.currentNode as ChildNode);
  for (const node of found) node.remove();
  for (const node of body.querySelectorAll<HTMLElement>('*')) {
    for (const { name } of [...node.attributes]) if (name.startsWith('on')) node.removeAttribute(name);
    if (node.hasAttribute('data-raw') && node.getAttribute('data-own') !== OWN) node.removeAttribute('data-raw');
    if (/display:\s*none/i.test(node.getAttribute('data-style') ?? '')) node.remove();
    // A word processor's own tags: <o:p>.
    else if (node.localName.includes(':')) node.replaceWith(...node.childNodes);
    else plainStyles(node);
  }
  for (const node of body.querySelectorAll('[style]')) node.removeAttribute('style');
  // A word processor's empty lines.
  for (const line of body.querySelectorAll('p')) if (!line.textContent!.trim() && !line.querySelector('img, br')) line.remove();
  return body.innerHTML;
}

/** Plain text is read as Markdown, which it is when it comes from an agent or a file. */
export function textSlice(text: string): Slice {
  const doc = parseMarkdown(text.replace(/\r\n?/g, '\n'));
  return Slice.maxOpen(doc.content);
}
