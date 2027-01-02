// SPDX-License-Identifier: MIT
import type { SyntaxNode } from '@lezer/common';
import { Fragment, type Mark, type Node } from 'prosemirror-model';
import { schema } from './schema.js';
import { setOrigin, Source } from './source.js';
import { markdownParser } from './syntax.js';
import { readHtml } from './trusted.js';

const { nodes, marks } = schema;

const entities = new Map<string, string>();
/** What `&name;` stands for. The browser knows the whole list. */
function entity(raw: string): string {
  let text = entities.get(raw);
  if (text === undefined) {
    try {
      text = readHtml(`<!doctype html><body>.${raw}`).body.textContent!.slice(1);
    } catch {
      // A page that refuses strings (see trusted.ts). The common ones are known, and any other is shown as it is written.
      const [, hex, decimal] = /^&#(?:x([\da-f]{1,6})|(\d{1,7}));$/i.exec(raw) ?? [];
      const code = hex ? parseInt(hex, 16) : Number(decimal);
      text = code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&nbsp;': '\u00a0' }[raw] ?? raw);
    }
    entities.set(raw, text);
  }
  return text;
}

const unescape = (text: string): string => text.replace(/\\([!-/:-@[-`{-~])|&(?:#x[\da-f]+|#\d+|\w+);/gi, (all, char) => char ?? entity(all));
export const linkName = (text: string): string => text.trim().replace(/\s+/g, ' ').toLowerCase();

function collectLinks(source: Source): void {
  const pattern = /^[ \t>*+-]*(?:\d+[.)][ \t]+)?\[((?:[^\]\\]|\\.)+)\]:[ \t]*\n?[ \t]*(<[^>\n]*>|[^\s]+)(?:[ \t]*\n?[ \t]+("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^)\\]|\\.)*\)))?/gm;
  for (const [, name, url, title] of source.text.matchAll(pattern)) {
    const key = linkName(name!);
    if (name!.startsWith('^') || source.links.has(key)) continue;
    source.links.set(key, { href: unescape(url!.replace(/^<(.*)>$/, '$1')), title: unescape(title?.slice(1, -1) ?? '') });
  }
}

const isSpace = (char: string | undefined): boolean => char === ' ' || char === '\t';

/** Reads the words of one text block. */
class Words {
  readonly out: Node[] = [];
  readonly runs: number[] = [];
  private _size = 0;
  private _text = '';
  private _marks: readonly Mark[] = [];
  /** The start of a line end that has not been written yet: the next word decides where it stops. */
  private _break = -1;
  private _hard = false;

  constructor(
    private readonly _source: Source,
    private readonly _prefix: string,
    private readonly _table: boolean,
  ) {}

  private _add(text: string, given: readonly Mark[]): void {
    if (this._text && !sameMarks(given, this._marks)) this._flush();
    this._marks = given;
    this._text += text;
    this._size += text.length;
  }

  private _flush(): void {
    if (this._text) this.out.push(schema.text(this._text, this._marks));
    this._text = '';
  }

  private _leaf(node: Node, from: number, to: number): void {
    this._flush();
    this.runs.push(this._size, from, 0);
    this.out.push(node);
    this._size += 1;
    this.runs.push(this._size, to, 0);
  }

  private _spelled(text: string, from: number, to: number, given: readonly Mark[]): void {
    this.runs.push(this._size, from, 0);
    this._add(text, marks.spelling!.create({ text, raw: this._source.text.slice(from, to), prefix: this._prefix }).addToSet(given));
    this.runs.push(this._size, to, 0);
  }

  /** Writes the pending line end, which runs up to `to`. */
  private _endLine(to: number, given: readonly Mark[]): void {
    const from = this._break;
    this._break = -1;
    if (this._hard) this._leaf(nodes.hard_break!.create({ raw: this._source.text.slice(from, to), prefix: this._prefix }, null, given), from, to);
    else this._spelled(' ', from, to, given);
  }

  text(from: number, to: number, given: readonly Mark[], code = false): void {
    const { text } = this._source;
    while (from < to) {
      if (this._break >= 0) {
        while (from < to && isSpace(text[from])) from++;
        if (from === to) return;
        this._endLine(from, given);
      }
      let end = text.indexOf('\n', from);
      if (end < 0 || end > to) end = to;
      let last = end;
      // Spaces before a line end belong to the line end.
      if (end < to) while (!code && last > from && isSpace(text[last - 1])) last--;
      if (last > from) this._plain(from, last, given, code);
      if (end < to) {
        this._break = last;
        this._hard = false;
        from = end + 1;
      } else from = to;
    }
  }

  private _plain(from: number, to: number, given: readonly Mark[], code: boolean): void {
    const { text } = this._source;
    // In a table `\|` is a bar even inside code.
    if (code && this._table) {
      for (let bar = text.indexOf('\\|', from); bar >= 0 && bar < to; bar = text.indexOf('\\|', from)) {
        if (bar > from) this._run(from, bar, given);
        this._spelled('|', bar, bar + 2, given);
        from = bar + 2;
      }
    }
    if (from < to) this._run(from, to, given);
  }

  private _run(from: number, to: number, given: readonly Mark[]): void {
    this.runs.push(this._size, from, to - from);
    this._add(this._source.text.slice(from, to), given);
  }

  /** The children of a syntax node between two offsets, and the plain text between them. */
  inside(first: SyntaxNode | null, from: number, to: number, given: readonly Mark[]): void {
    for (let child = first; child && child.from < to; child = child.nextSibling) {
      if (child.to <= from && child.to !== child.from) continue;
      if (child.from < from) continue;
      this.text(from, child.from, given);
      this._child(child, given);
      from = child.to;
    }
    this.text(from, to, given);
  }

  private _child(node: SyntaxNode, given: readonly Mark[]): void {
    const { text, links } = this._source;
    const { from, to, name } = node;
    if (name === 'QuoteMark') return; // part of a line end
    if (name === 'HardBreak') {
      if (this._break >= 0) this._endLine(from, given);
      this._break = from;
      this._hard = true;
      return;
    }
    if (this._break >= 0) this._endLine(from, given);
    // A link's words can be an address, and are still that link's words.
    if ((name === 'URL' || name === 'Autolink') && given.some((mark) => mark.type === marks.link)) return this.text(from, to, given);
    const delimited = (mark: string, attrs: object) => {
      const open = node.firstChild!;
      const close = node.lastChild!;
      this.inside(open.nextSibling, open.to, close.from, marks[mark]!.create({ ...attrs, depth: given.length }).addToSet(given));
    };
    switch (name) {
      case 'Emphasis':
        return delimited('em', { open: text[from] });
      case 'StrongEmphasis':
        return delimited('strong', { open: text.slice(from, from + 2) });
      case 'Strikethrough':
        return delimited('strike', { open: text.slice(from, node.firstChild!.to) });
      case 'InlineCode': {
        let start = node.firstChild!.to;
        let end = node.lastChild!.from;
        const body = text.slice(start, end);
        if (/^[ \n]/.test(body) && /[ \n]$/.test(body) && /[^ \n]/.test(body)) {
          start++;
          end--;
        }
        const mark = marks.code!.create({ open: text.slice(from, start), close: text.slice(end, to) }).addToSet(given);
        // A quote's `>` can stand inside code that wraps.
        for (let child = node.firstChild!.nextSibling; child && child.name === 'QuoteMark'; child = child.nextSibling) {
          this.text(start, child.from, mark, true);
          start = child.to;
        }
        return this.text(start, end, mark, true);
      }
      case 'Escape':
        return this._spelled(text[from + 1]!, from, to, given);
      case 'Entity': {
        const meant = entity(text.slice(from, to));
        return meant === text.slice(from, to) ? this.text(from, to, given) : this._spelled(meant, from, to, given);
      }
      case 'URL': // a bare address
        return this.text(from, to, marks.link!.create({ href: this._bare(text.slice(from, to)), open: '', close: '', depth: given.length }).addToSet(given));
      case 'Autolink': {
        const url = text.slice(from + 1, to - 1);
        return this.text(from + 1, to - 1, marks.link!.create({ href: this._bare(url), open: '<', close: '>', depth: given.length }).addToSet(given));
      }
      case 'Link':
      case 'Image': {
        const open = node.firstChild!;
        let close = open.nextSibling;
        while (close && close.name !== 'LinkMark') close = close.nextSibling;
        if (!close) return this.text(from, to, given);
        const label = text.slice(open.to, close.from);
        const url = node.getChildren('URL').find((child) => child.from > close!.from); // the words can hold one too
        const title = node.getChild('LinkTitle');
        let target = url || text[close.to] === '(' ? { href: unescape(text.slice(url?.from ?? 0, url?.to ?? 0).replace(/^<(.*)>$/s, '$1')), title: title ? unescape(text.slice(title.from + 1, title.to - 1)) : '' } : undefined;
        if (!target) {
          if (name === 'Link' && /^\^\S+$/.test(label)) return this._leaf(nodes.raw_inline!.create({ raw: text.slice(from, to) }, null, given), from, to);
          const reference = node.getChild('LinkLabel');
          const named = reference ? text.slice(reference.from + 1, reference.to - 1) : '';
          target = links.get(linkName(named || label));
        }
        // No such target: the brackets are words.
        if (!target) return this.inside(node.firstChild, from, to, given);
        if (name === 'Image') return this._leaf(nodes.image!.create({ src: target.href, title: target.title, alt: unescape(label), raw: text.slice(from, to) }, null, given), from, to);
        const mark = marks.link!.create({ ...target, open: '[', close: text.slice(close.from, to), depth: given.length });
        // A link without words would vanish.
        if (close.from === open.to) return this._leaf(nodes.raw_inline!.create({ raw: text.slice(from, to) }, null, given), from, to);
        return this.inside(open.nextSibling, open.to, close.from, mark.addToSet(given));
      }
      case 'HTMLTag':
      case 'Comment':
      case 'ProcessingInstruction':
        return this._leaf(nodes.raw_inline!.create({ raw: text.slice(from, to) }, null, given), from, to);
      // The marks of something that turned out to be words.
      case 'LinkMark':
      case 'LinkLabel':
        return this.text(from, to, given);
      default:
        return this.inside(node.firstChild, from, to, given);
    }
  }

  private _bare(url: string): string {
    if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return url;
    return url.includes('@') ? `mailto:${url}` : `https://${url}`;
  }

  done(): Node[] {
    this._flush();
    return this.out;
  }
}

const sameMarks = (a: readonly Mark[], b: readonly Mark[]): boolean => a.length === b.length && a.every((mark, i) => mark.eq(b[i]!));

/** The column of an offset, with tabs at every fourth. */
function column(text: string, offset: number): number {
  let result = 0;
  for (let at = text.lastIndexOf('\n', offset - 1) + 1; at < offset; at++) result = text[at] === '\t' ? (result + 4) & ~3 : result + 1;
  return result;
}

const RAW: Record<string, string> = {
  HTMLBlock: 'html',
  CommentBlock: 'comment',
  ProcessingInstructionBlock: 'html',
  LinkReference: 'link-target',
  FootnoteDefinition: 'footnote',
  FrontMatter: 'front-matter',
};

class Reader {
  constructor(private readonly _source: Source) {}

  private _make(name: string, attrs: object | null, content: Fragment | readonly Node[], at: { from: number; to: number; contentFrom?: number; contentTo?: number }, prefix: string, runs?: number[]): Node {
    const node = nodes[name]!.create(attrs, content);
    return setOrigin(node, { source: this._source, contentFrom: at.from, contentTo: at.to, ...at, prefix, ...(runs ? { runs } : {}) });
  }

  private _words(name: string, attrs: object | null, first: SyntaxNode | null, at: { from: number; to: number; contentFrom: number; contentTo: number }, prefix: string, table = false): Node {
    const words = new Words(this._source, prefix, table);
    words.inside(first, at.contentFrom, at.contentTo, []);
    const content = words.done();
    return this._make(name, attrs, content, at, prefix, words.runs.length ? words.runs : [0, at.contentFrom, 0]);
  }

  /** The lines of a node that is kept as text, without what its list or quote puts before them. */
  private _raw(kind: string, from: number, to: number, prefix: string): Node {
    const lines = this._source.text.slice(from, to).split('\n');
    const runs: number[] = [];
    let at = from;
    let size = 0;
    const text = lines
      .map((line, i) => {
        const cut = i ? cutPrefix(line, prefix) : 0;
        runs.push(size, at + cut, line.length - cut);
        size += line.length - cut + 1;
        at += line.length + 1;
        return line.slice(cut);
      })
      .join('\n');
    return this._make('raw_block', { kind }, text ? [schema.text(text)] : [], { from, to }, prefix, runs);
  }

  private _code(node: SyntaxNode, prefix: string): Node {
    const { text } = this._source;
    const fenced = node.name === 'FencedCode';
    let { from } = node;
    if (!fenced) for (let spaces = 0; spaces < 4 && isSpace(text[from - 1]); spaces++) if (text[--from] === '\t') break;
    const info = node.getChild('CodeInfo');
    const runs: number[] = [];
    let code = '';
    for (const part of node.getChildren('CodeText')) {
      runs.push(code.length, part.from, part.to - part.from);
      code += text.slice(part.from, part.to);
    }
    const line = fenced ? text.indexOf('\n', node.from) : -1;
    const closed = fenced && node.getChildren('CodeMark').length > 1;
    const contentFrom = fenced ? (line < 0 || line >= node.to ? node.to : line + 1) : from;
    const contentTo = closed ? text.lastIndexOf('\n', node.to - 1) : node.to;
    if (!runs.length) runs.push(0, Math.min(contentFrom + prefix.length, node.to), 0);
    return this._make('code_block', { info: info ? text.slice(info.from, info.to) : '' }, code ? [schema.text(code)] : [], { from, to: node.to, contentFrom, contentTo }, prefix, runs);
  }

  private _table(node: SyntaxNode, prefix: string): Node {
    const { text } = this._source;
    const rows: { from: number; to: number; cells: { from: number; to: number; node: SyntaxNode | null }[] }[] = [];
    for (let row = node.firstChild; row; row = row.nextSibling) {
      if (row.name !== 'TableHeader' && row.name !== 'TableRow') continue;
      const cells: { from: number; to: number; node: SyntaxNode | null }[] = [];
      let open = row.from;
      let cell: SyntaxNode | null = null;
      const close = (end: number) => {
        if (cell) cells.push({ from: cell.from, to: cell.to, node: cell });
        else cells.push({ from: Math.min(open + (isSpace(text[open]) ? 1 : 0), end), to: Math.min(open + (isSpace(text[open]) ? 1 : 0), end), node: null });
        cell = null;
      };
      for (let child = row.firstChild; child; child = child.nextSibling) {
        if (child.name === 'TableCell') cell = child;
        else if (child.name === 'TableDelimiter') {
          if (child.from > row.from) close(child.from);
          open = child.to;
        }
      }
      if (cell || open < row.to) close(row.to);
      rows.push({ from: row.from, to: row.to, cells });
    }
    const delimiter = node.getChild('TableDelimiter')!;
    const aligns = text
      .slice(delimiter.from, delimiter.to)
      .replace(/^\s*\||\|\s*$/g, '')
      .split('|')
      .map((cell) => {
        const [, left, right] = /^\s*(:?)-+(:?)\s*$/.exec(cell) ?? [];
        return left && right ? 'center' : right ? 'right' : left ? 'left' : null;
      });
    const width = rows[0]?.cells.length ?? 0;
    // Other readers leave out cells that have no column. Here they must be seen.
    if (!width || aligns.length !== width || rows.some((row) => row.cells.length > width)) return this._raw('table', node.from, node.to, prefix);
    const made = rows.map((row, r) => {
      const cells = row.cells.map((cell, c) =>
        this._words(r ? 'table_cell' : 'table_header', { align: aligns[c] }, cell.node?.firstChild ?? null, { from: cell.from, to: cell.to, contentFrom: cell.from, contentTo: cell.to }, prefix, true),
      );
      while (cells.length < width) cells.push(nodes.table_cell!.create({ align: aligns[cells.length] }));
      return this._make('table_row', null, cells, { from: row.from, to: row.to }, prefix);
    });
    return this._make('table', null, made, { from: node.from, to: node.to }, prefix);
  }

  private _list(node: SyntaxNode, prefix: string): Node {
    const { text } = this._source;
    const items: Node[] = [];
    let tight = true;
    let last = -1;
    for (let item = node.firstChild; item; item = item.nextSibling) {
      if (item.name !== 'ListItem') continue;
      if (last >= 0 && blankLine(text.slice(last, item.from))) tight = false;
      last = item.to;
      const mark = item.firstChild!;
      const task = item.getChild('Task');
      const first = mark.nextSibling;
      let width = mark.to - mark.from + 1;
      if (first && first.name !== 'CodeBlock' && !text.slice(mark.to, first.from).includes('\n')) width = column(text, first.from) - column(text, mark.from);
      const inner = prefix + ' '.repeat(width);
      const children = this.blocks(first, inner, task ? { node: task, to: task.firstChild!.to } : undefined);
      for (let i = 1; i < children.length; i++) {
        const a = children[i - 1]!;
        const b = children[i]!;
        if (a.type.name === 'paragraph' && b.type.name === 'paragraph') tight = false;
      }
      items.push(this._make('list_item', { checked: task ? /x/i.test(text[task.from + 1]!) : null }, children.length ? children : [this._empty(item.to, inner)], { from: item.from, to: item.to }, prefix));
    }
    const mark = text.slice(node.firstChild!.firstChild!.from, node.firstChild!.firstChild!.to);
    return node.name === 'OrderedList'
      ? this._make('ordered_list', { start: parseInt(mark, 10), marker: mark.at(-1), tight }, items, { from: node.from, to: node.to }, prefix)
      : this._make('bullet_list', { marker: mark, tight }, items, { from: node.from, to: node.to }, prefix);
  }

  /** White space at the end of a paragraph is not one of its words. */
  private _trim(from: number, to: number): number {
    while (to > from && isSpace(this._source.text[to - 1])) to--;
    return to;
  }

  private _empty(at: number, prefix: string): Node {
    return this._make('paragraph', null, [], { from: at, to: at }, prefix, [0, at, 0]);
  }

  blocks(first: SyntaxNode | null, prefix: string, task?: { node: SyntaxNode; to: number }): Node[] {
    const out: Node[] = [];
    for (let node = first; node; node = node.nextSibling) {
      if (node.name === 'QuoteMark' || node.name === 'ListMark') continue;
      if (task && node.name === 'Task') {
        const from = Math.min(task.to + 1, node.to);
        out.push(this._words('paragraph', null, task.node.firstChild!.nextSibling, { from, to: node.to, contentFrom: from, contentTo: this._trim(from, node.to) }, prefix));
      } else out.push(this._block(node, prefix));
    }
    return out;
  }

  private _block(node: SyntaxNode, prefix: string): Node {
    const { text } = this._source;
    const { from, to, name } = node;
    const heading = /^(ATX|Setext)Heading(\d)$/.exec(name);
    if (heading) {
      const head = node.firstChild!;
      const tail = node.lastChild!;
      let contentFrom = heading[1] === 'ATX' ? head.to : from;
      let contentTo = heading[1] === 'Setext' ? text.lastIndexOf('\n', tail.from) : tail.from !== head.from && tail.name === 'HeaderMark' ? tail.from : to;
      while (contentFrom < contentTo && isSpace(text[contentFrom])) contentFrom++;
      while (contentTo > contentFrom && isSpace(text[contentTo - 1])) contentTo--;
      return this._words('heading', { level: Number(heading[2]) }, heading[1] === 'ATX' ? head.nextSibling : head, { from, to, contentFrom, contentTo }, prefix);
    }
    switch (name) {
      case 'Paragraph':
        return this._words('paragraph', null, node.firstChild, { from, to, contentFrom: from, contentTo: this._trim(from, to) }, prefix);
      case 'Blockquote': {
        const inner = `${prefix}> `;
        const children = this.blocks(node.firstChild, inner);
        return this._make('blockquote', null, children.length ? children : [this._empty(to, inner)], { from, to }, prefix);
      }
      case 'BulletList':
      case 'OrderedList':
        return this._list(node, prefix);
      case 'FencedCode':
      case 'CodeBlock':
        return this._code(node, prefix);
      case 'HorizontalRule':
        return this._make('horizontal_rule', null, [], { from, to }, prefix);
      case 'Table':
        return this._table(node, prefix);
      default:
        // Whatever it is, it is text, and it is shown.
        return this._raw(RAW[name] ?? 'unknown', from, to, prefix);
    }
  }

  document(): Node {
    const tree = markdownParser.parse(this._source.text);
    const blocks = this.blocks(tree.topNode.firstChild, '');
    const end = this._source.text.length;
    return this._make('doc', null, blocks.length ? blocks : [this._empty(end, '')], { from: 0, to: end }, '');
  }
}

/** How much of a line belongs to the list or quote around it. */
export function cutPrefix(line: string, prefix: string): number {
  let at = 0;
  for (const char of prefix) {
    if (char === '>') {
      while (isSpace(line[at])) at++;
      if (line[at] !== '>') return at;
      at++;
    } else if (isSpace(line[at])) at++;
  }
  return at;
}

export const blankLine = (gap: string): boolean => /\n[ \t>]*\n/.test(gap);

/** Reads a text. `links` are targets that are defined elsewhere, for a piece of a larger text. */
export function parseMarkdown(given: string | Source, links?: Source['links']): Node {
  const source = typeof given === 'string' ? new Source(given) : given;
  collectLinks(source);
  links?.forEach((target, name) => source.links.has(name) || source.links.set(name, target));
  return new Reader(source).document();
}
