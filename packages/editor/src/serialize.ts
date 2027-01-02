// SPDX-License-Identifier: MIT
import { Mark, type Node } from 'prosemirror-model';
import { blankLine, linkName, parseMarkdown } from './parse.js';
import { schema } from './schema.js';
import { originOf, type Origin, type Source } from './source.js';

type Links = Source['links'];

/** A piece of a text block: words with the same marks, or one leaf. */
interface Piece {
  text: string;
  leaf: Node | null;
  marks: readonly Mark[];
  spelling: Mark | null;
  /** Position of its first character, in the cleaned content. */
  at: number;
}

const WRAPS = new Set(['em', 'strong', 'strike']);

/** Takes bold and italic off the white space at one side of each piece, unless the piece beside it has them too. */
function loosen(list: Piece[], side: RegExp): Piece[] {
  const out: Piece[] = [];
  const linkOf = (piece: Piece) => piece.marks.find((mark) => mark.type === schema.marks.link);
  for (const piece of list) {
    const before = out.at(-1);
    const began = (mark: Mark) => {
      let i = out.length;
      while (i > 0 && mark.isInSet(out[i - 1]!.marks)) i--;
      return i;
    };
    const ended = before?.marks.filter((mark) => !mark.isInSet(piece.marks)) ?? [];
    // Where a link ends, or a mark that began earlier, the marks that go on are closed and opened again.
    const goesOn = (mark: Mark) => before && linkOf(before) === linkOf(piece) && mark.isInSet(before.marks) && ended.every((other) => began(mark) <= began(other));
    const marks = piece.marks.filter((mark) => !WRAPS.has(mark.type.name) || goesOn(mark));
    const space = piece.leaf?.type === schema.nodes.hard_break ? [''] : piece.leaf ? null : side.exec(piece.text);
    if (!space || marks.length === piece.marks.length || piece.marks.some((mark) => mark.type === schema.marks.code)) out.push(piece);
    else if (piece.leaf || space[0]!.length === piece.text.length) out.push({ ...piece, marks });
    else out.push({ ...piece, marks, text: space[0]! }, { ...piece, text: piece.text.replace(side, '') });
  }
  return out;
}

/** The pieces of a text block, without what Markdown cannot say: white space at the edge of a line or of bold words. */
function pieces(content: Node): Piece[] {
  const out: Piece[] = [];
  content.forEach((node) => {
    const spelling = node.marks.find((mark) => mark.type === schema.marks.spelling && mark.attrs.text === node.text) ?? null;
    out.push({ text: node.text ?? '', leaf: node.isText ? null : node, marks: node.marks.filter((mark) => mark.type !== schema.marks.spelling), spelling, at: 0 });
  });
  const isBreak = (piece: Piece | undefined) => !piece || piece.leaf?.type === schema.nodes.hard_break || (piece.spelling?.attrs.raw as string | undefined)?.includes('\n');
  const isCode = (piece: Piece) => piece.marks.some((mark) => mark.type === schema.marks.code);
  const trim = (piece: Piece, pattern: RegExp) => {
    if (!piece.leaf && !piece.spelling && !isCode(piece)) piece.text = piece.text.replace(pattern, '');
  };
  let kept = out;
  for (let changed = true; changed; ) {
    changed = false;
    kept.forEach((piece, i) => {
      if (isBreak(kept[i - 1])) trim(piece, /^[ \t]+/);
      if (isBreak(kept[i + 1])) trim(piece, /[ \t]+$/);
    });
    let next = kept.filter((piece) => piece.leaf || piece.text);
    // A break needs words on both sides.
    next = next.filter((piece, i) => !isBreak(piece) || !i || !isBreak(next[i - 1]));
    while (next.length && isBreak(next[0])) next = next.slice(1);
    while (next.length && isBreak(next.at(-1))) next = next.slice(0, -1);
    changed = next.length !== kept.length;
    kept = next;
  }
  // Code holds only words.
  for (const piece of kept) if (piece.leaf) piece.marks = piece.marks.filter((mark) => mark.type !== schema.marks.code);
  for (const order of [kept, [...kept].reverse()]) {
    order.forEach((piece, i) => {
      if (isBreak(piece) && !(order[i - 1] && Mark.sameSet(order[i - 1]!.marks, piece.marks))) piece.marks = piece.marks.filter((mark) => mark.type !== schema.marks.code);
    });
  }
  // White space where bold or italic words begin or end goes outside them.
  const moved = loosen(loosen(kept, /^\s+/).reverse(), /\s+$/).reverse();
  // Two bold pieces beside each other are one, however each was written.
  moved.forEach((piece, i) => {
    const previous = moved[i - 1]?.marks ?? [];
    piece.marks = piece.marks.map((mark) => previous.find((other) => alike(mark, other)) ?? mark);
  });
  let at = 0;
  for (const piece of moved) {
    piece.at = at;
    at += piece.leaf ? 1 : piece.text.length;
  }
  return moved;
}

const alike = (a: Mark, b: Mark): boolean => a.type === b.type && (a.type !== schema.marks.link || (a.attrs.href === b.attrs.href && a.attrs.title === b.attrs.title && (a.attrs.open === '[') === (b.attrs.open === '[')));

/** Whether the link that piece `i` is in can be written as its address alone. */
function bare(list: Piece[], i: number, mark: Mark): boolean {
  let from = i;
  let to = i + 1;
  while (from > 0 && mark.isInSet(list[from - 1]!.marks)) from--;
  while (to < list.length && mark.isInSet(list[to]!.marks)) to++;
  const run = list.slice(from, to);
  const after = list[to];
  // An address goes on until white space.
  if (after && mark.attrs.open !== '<' && !after.leaf && (after.marks.some((other) => other.type === schema.marks.code) || !/^[^\p{L}\p{N}]*(\s|$)/u.test(after.text))) return false;
  const words = run.map((piece) => piece.text).join('');
  return run.every((piece) => !piece.leaf && piece.marks.length === run[0]!.marks.length) && [words, `https://${words}`, `mailto:${words}`].includes(mark.attrs.href);
}

/** One entry per position, to compare what was meant with what would be read. */
function flat(list: Piece[]): string[] {
  const out: string[] = [];
  for (const [i, { text, leaf, marks }] of list.entries()) {
    const key = marks
      // A bare address reads as a link whether or not it was one.
      .filter((mark) => !(mark.type === schema.marks.link && mark.attrs.open === '' && bare(list, i, mark)))
      .map((mark) => (mark.type === schema.marks.link ? `link ${mark.attrs.href} ${mark.attrs.title}` : mark.type.name))
      .sort()
      .join();
    if (leaf) out.push(`${leaf.type.name} ${leaf.type === schema.nodes.hard_break ? '' : leaf.type === schema.nodes.image ? `${leaf.attrs.src} ${leaf.attrs.alt} ${leaf.attrs.title}` : leaf.attrs.raw} ${key}`);
    else for (let i = 0; i < text.length; i++) out.push(`${text[i]}${key}`);
  }
  return out;
}

const PUNCTUATION = /[!-/:-@[-`{-~]/;
const isWord = (char: string): boolean => !!char && !/[\s\p{P}\p{S}]/u.test(char);
const longestRun = (text: string, char: string): number => Math.max(0, ...(text.match(new RegExp(`\\${char}+`, 'g')) ?? []).map((run) => run.length));
const target = (url: string): string => (/^[^\s<>()\\]+$/.test(url) ? url : `<${url.replace(/[<>\\]/g, '\\$&').replace(/\n/g, '%0A')}>`);
const quoted = (title: string): string => (title ? ` "${title.replace(/["\\]/g, '\\$&').replace(/\n\s*\n/g, '\n')}"` : '');

interface InlineOptions {
  links: Links;
  prefix: string;
  escapes: Set<number>;
  table: boolean;
}

function writeInline(list: Piece[], { links, prefix, escapes, table }: InlineOptions): string {
  let out = '';
  const open: { mark: Mark; close: string }[] = [];
  const reach = (mark: Mark, from: number) => {
    let i = from;
    while (i < list.length && mark.isInSet(list[i]!.marks)) i++;
    return i;
  };
  /** Turns the last or next letter into its number when `**` beside it would not count. */
  const encode = (char: string) => `&#${char.codePointAt(0)};`;
  let encodeNext = false;

  for (let i = 0; i <= list.length; i++) {
    const piece = list[i];
    const marks = piece?.marks ?? [];
    let keep = 0;
    while (keep < open.length && open[keep]!.mark.isInSet(marks)) keep++;
    // Nothing begins or ends inside code, so code stops for it and starts again.
    const code = open.findIndex((o) => o.mark.type === schema.marks.code);
    if (code >= 0 && (keep < open.length || marks.some((mark) => !open.some((o) => o.mark.eq(mark))))) keep = Math.min(keep, code);
    const nextChar = piece ? (piece.leaf ? '<' : [...piece.text][0]!) : '';
    while (open.length > keep) {
      const { mark, close } = open.pop()!;
      if (WRAPS.has(mark.type.name) && isWord(nextChar) && !marks.some((m) => !open.some((o) => o.mark.eq(m))) && /[\p{P}\p{S}]$/u.test(out)) encodeNext = true;
      if (close[0] === '_' && isWord(nextChar)) encodeNext = true;
      out += close;
    }
    if (!piece) break;
    const opening = marks.filter((mark) => !open.some((o) => o.mark.eq(mark))).sort((a, b) => Number(a.type === schema.marks.code) - Number(b.type === schema.marks.code) || reach(b, i) - reach(a, i) || (a.attrs.depth ?? 0) - (b.attrs.depth ?? 0));
    for (const [o, mark] of opening.entries()) {
      let end = reach(mark, i);
      // Code stops where another mark begins or ends.
      if (mark.type === schema.marks.code) for (end = i + 1; end < list.length && list[end]!.marks.length === marks.length && marks.every((m) => m.isInSet(list[end]!.marks)); ) end++;
      const words = list.slice(i, end).map((p) => p.leaf?.attrs.raw ?? p.text).join('');
      let pair: [string, string];
      if (mark.type === schema.marks.code) {
        const given = mark.attrs.open as string | null;
        const pad = /^`|`$|^ .*\S.* $/.test(words) ? ' ' : '';
        if (given && longestRun(words, '`') !== given.trim().length && (!pad || given.endsWith(' '))) pair = [given, mark.attrs.close];
        else {
          const fence = '`'.repeat(longestRun(words, '`') === 1 || !words.includes('`') ? (words.includes('`') ? 2 : 1) : longestRun(words, '`') + 1);
          pair = [fence + pad, pad + fence];
        }
      } else if (mark.type === schema.marks.link) {
        const { href, title, open: from, close } = mark.attrs as { href: string; title: string; open: string | null; close: string | null };
        const alone = from === '' || from === '<';
        // `[name]` and `[words][name]` need the name to be there, and the same: without bold or code in it.
        const name = close === ']' || close === '][]' ? words : /^\]\[([^]+)\]$/.exec(close ?? '')?.[1];
        const plain = name !== words || list.slice(i, end).every((p) => !p.leaf && !p.spelling && p.marks.length === open.length + 1);
        const named = name === undefined || (plain &&  links.get(linkName(name))?.href === href);
        if (from !== null && close !== null && named && (!alone || bare(list, i, mark))) pair = [from, close === ']' && list[end] && (/^[[(]/.test(list[end].text) || list[end].marks.some((m) => m.type === mark.type)) ? '][]' : close];
        else pair = ['[', `](${target(href)}${quoted(title)})`];
      } else {
        let sign = mark.attrs.open as string;
        const after = list[end];
        // `_` does not work inside a word.
        if (sign[0] === '_' && (/[^\s\p{P}\p{S}]$/u.test(out) || (after && !after.leaf && isWord(after.text[0]!)))) sign = sign.replaceAll('_', '*');
        // Two signs in a row would read as one longer sign.
        if (open.length === 0 && out.endsWith(sign[0]!) && !/\\.$/.test(out) && !opening.slice(0, opening.indexOf(mark)).length && sign[0] !== '~') sign = sign.replaceAll(sign[0]!, sign[0] === '*' ? '_' : '*');
        pair = [sign, sign];
        if (/[\p{P}\p{S}]/u.test(nextChar) || opening.slice(o + 1).some((m) => !WRAPS.has(m.type.name) || m.attrs.open[0] !== sign[0])) {
          const before = [...out].at(-1) ?? '';
          // The reader takes a sign outside the basic plane, such as an emoji, for a letter.
          if (isWord(before) || before.length > 1) out = out.slice(0, -before.length) + encode(before);
        }
      }
      open.push({ mark, close: pair[1] });
      out += pair[0];
    }
    if (piece.leaf) {
      encodeNext = false;
      const { type, attrs } = piece.leaf;
      if (type === schema.nodes.hard_break) {
        if (table) out += '<br>';
        else out += attrs.raw && attrs.prefix === prefix ? attrs.raw : `${attrs.raw?.startsWith(' ') ? '  ' : '\\'}\n${prefix}`;
      } else if (type === schema.nodes.image) out += attrs.raw ?? `![${attrs.alt.replace(/[[\]\\]/g, '\\$&')}](${target(attrs.src)}${quoted(attrs.title)})`;
      else out += attrs.raw;
      continue;
    }
    const inCode = marks.some((mark) => mark.type === schema.marks.code);
    if (piece.spelling) {
      const { raw, text, prefix: given } = piece.spelling.attrs as { raw: string; text: string; prefix: string };
      // Nothing can be escaped in code, so a line of it must not begin like a list or a quote.
      const begins = inCode && /^(?:[>#+*=|~`-]|\d+[.)])/.test(list[i + 1]?.text ?? '');
      if (raw.includes('\n')) out += table || begins ? ' ' : given === prefix ? raw : `\n${prefix}`;
      else if (inCode && !(table && text === '|')) out += text;
      else out += raw;
      encodeNext = false;
      continue;
    }
    if (inCode) {
      out += table ? piece.text.replaceAll('|', '\\|') : piece.text;
      continue;
    }
    for (let c = 0; c < piece.text.length; c++) {
      const char = piece.text[c]!;
      if (encodeNext && c === 0) {
        const whole = [...piece.text][0]!;
        out += encode(whole);
        c += whole.length - 1;
      } else if (char === '\n') out += ' ';
      else if (escapes.has(piece.at + c) || (table && char === '|')) out += PUNCTUATION.test(char) && !(char === '`' && c === piece.text.length - 1) ? `\\${char}` : encode(char);
      else out += char;
    }
    encodeNext = false;
  }
  return out;
}

/** Set by a test or a page that wants to know of a block that does not read back as it was drawn. */
export const report: { mismatch?: (block: Node, written: string) => void } = {};

/**
 * Writes the words of a text block with as few `\` as will do: it writes them plain, reads them, and
 * escapes only where the reader took words for a sign.
 */
function words(node: Node, prefix: string, links: Links, around: { head: string; tail: string; table?: boolean }): string {
  const list = pieces(node);
  const table = around.table ?? false;
  const wanted = flat(table ? list.map((p) => (p.leaf?.type === schema.nodes.hard_break ? { ...p, leaf: schema.nodes.raw_inline!.create({ raw: '<br>' }) } : p)) : list);
  const escapes = new Set<number>();
  // Where a sign could be escaped.
  const signs: number[] = [];
  const starts: number[] = [];
  const isAddress = (i: number) => list[i]!.marks.some((mark) => mark.type === schema.marks.link && (mark.attrs.open === '' || mark.attrs.open === '<') && bare(list, i, mark));
  let atStart = true;
  for (const [i, piece] of list.entries()) {
    if (piece.leaf || piece.spelling) {
      atStart = piece.leaf?.type === schema.nodes.hard_break || piece.spelling?.attrs.raw.includes('\n');
      continue;
    }
    if (piece.marks.some((mark) => mark.type === schema.marks.code) || isAddress(i)) {
      atStart = false;
      continue;
    }
    if (atStart) {
      const first = /^(\d+)?([!-/:-@[-`{-~])/.exec(piece.text);
      if (first) starts.push(piece.at + (first[1]?.length ?? 0));
    }
    atStart = false;
    for (let c = 0; c < piece.text.length; c++) if (PUNCTUATION.test(piece.text[c]!)) signs.push(piece.at + c);
  }
  const write = (at: string) => writeInline(list, { links, prefix: at, escapes, table });
  // In a cell nothing but the cell's own bar has a meaning for the block.
  const wrap = table ? (text: string) => `| ${text} |\n| - |` : (text: string) => `${around.head}${text}${around.tail}`;
  const unwrap = (doc: Node): Node | null => {
    const block = doc.childCount === 1 ? doc.firstChild! : null;
    if (table) return block?.type === schema.nodes.table ? block.firstChild!.firstChild : null;
    return block?.type === node.type && (block.type !== schema.nodes.heading || block.attrs.level === node.attrs.level) ? block : null;
  };
  if (!wanted.length) return '';
  for (let round = 0; round < 200; round++) {
    const read = parseMarkdown(wrap(write('')), links);
    const block = unwrap(read);
    if (!block) {
      const next = starts.find((at) => !escapes.has(at));
      if (next === undefined) break;
      escapes.add(next);
      continue;
    }
    const got = flat(pieces(block));
    let diff = 0;
    while (diff < wanted.length && wanted[diff] === got[diff]) diff++;
    if (diff === wanted.length && got.length === wanted.length) return write(prefix);
    let next: number | undefined;
    for (const at of signs) if (at <= diff && !escapes.has(at)) next = at;
    next ??= signs.find((at) => at > diff && !escapes.has(at));
    if (next === undefined) break;
    escapes.add(next);
  }
  const plain = list.flatMap((p) => (p.leaf ? [' '] : p.text.split('')));
  for (const at of signs) if (/[\\`*_[\]()#+\-.!|<>&~:]/.test(plain[at]!)) escapes.add(at);
  const written = write(prefix);
  const block = unwrap(parseMarkdown(wrap(write('')), links));
  if (!block || flat(pieces(block)).join('\0') !== wanted.join('\0')) report.mismatch?.(node, written);
  return written;
}

/** For every child of `next`, the child of `before` it came from. */
function align(before: Node, next: Node): (Node | null)[] {
  const out: (Node | null)[] = new Array(next.childCount).fill(null);
  const index = new Map<Node, number>();
  for (let i = 0; i < before.childCount; i++) index.set(before.child(i), i);
  const pair = (fromOld: number, toOld: number, fromNew: number, toNew: number) => {
    let old = fromOld;
    for (let i = fromNew; i < toNew; i++) {
      const child = next.child(i);
      // An edit that was undone gives a new node that reads as the old one.
      let found = -1;
      for (let o = old; o < Math.min(toOld, old + 50); o++) if (child.eq(before.child(o))) { found = o; break; }
      if (found < 0) {
        const left = toNew - i;
        const same = toOld - old >= left || i === fromNew;
        if (same && old < toOld && before.child(old).type === child.type) found = old;
      }
      if (found >= 0) {
        out[i] = before.child(found);
        old = found + 1;
      }
    }
  };
  let old = 0;
  let from = 0;
  for (let i = 0; i < next.childCount; i++) {
    const at = index.get(next.child(i));
    if (at === undefined || at < old) continue;
    pair(old, at, from, i);
    out[i] = next.child(i);
    old = at + 1;
    from = i + 1;
  }
  pair(old, before.childCount, from, next.childCount);
  return out;
}

/** Whether the text of an edited raw block is still one block of its kind. */
function sameRaw(node: Node): boolean {
  const read = parseMarkdown(node.textContent);
  return read.childCount === 1 && read.firstChild!.type === node.type && read.firstChild!.attrs.kind === node.attrs.kind;
}

class Writer {
  private _last: Node | null = null;
  private readonly _out: string[] = [];
  /** The end of what was written, to see whether a line has begun. */
  constructor(private readonly _base: Source) {}

  private _new(text: string): void {
    this._out.push(this._base.eol === '\n' ? text : text.replace(/\n/g, '\r\n'));
  }

  private _given(origin: Origin, from: number, to: number): void {
    if (to <= from) return;
    // A piece of another text takes on the line ends of this one.
    if (origin.source.eol !== this._base.eol) this._new(origin.source.text.slice(from, to));
    else this._out.push(origin.source.original(from, to));
  }

  document(node: Node, before: Node): string {
    const base = originOf(before)!;
    const first = originOf(before.firstChild)!;
    const last = originOf(before.lastChild)!;
    this._last = node.lastChild;
    const empty = node.childCount === 1 && node.firstChild!.type === schema.nodes.paragraph && node.firstChild!.content.size === 0;
    if (base.source.given.startsWith('\uFEFF')) this._out.push('\uFEFF');
    const old = align(before, node);
    if (old[0] === before.firstChild) this._given(base, 0, first.from);
    if (!empty || (originOf(node.firstChild) && node.eq(before))) this._children(node, old, '', '\n\n');
    // A text that had no words gets a last line end with its first.
    this._given(base, last.to, base.to);
    if (!base.source.text.trim() && !empty && !base.source.text.endsWith('\n')) this._new('\n');
    return this._out.join('');
  }

  private _children(all: Node, allOld: (Node | null)[], prefix: string, gap: string): void {
    // Markdown has no empty paragraph.
    const kept: number[] = [];
    all.forEach((child, _offset, i) => {
      if (child.type !== schema.nodes.paragraph || child.content.size || all.childCount === 1) kept.push(i);
    });
    const list = kept.map((i) => all.child(i));
    const old = kept.map((i) => allOld[i] ?? null);
    const node = { child: (i: number) => list[i]! };
    list.forEach((child, i) => {
      if (i) {
        const a = node.child(i - 1);
        const from = originOf(a) ?? originOf(old[i - 1]);
        const to = originOf(child) ?? originOf(old[i]);
        const known = from && to && from.source === to.source && from.prefix === prefix && to.prefix === prefix && from.to <= to.from;
        const given = known ? from.source.text.slice(from.to, to.from) : null;
        // The type decides whether a line may follow without an empty one.
        const same = [[a, old[i - 1]], [child, old[i]]].every(([now, was]) => originOf(now) || (now!.type === was?.type && (now!.type !== schema.nodes.raw_block || now!.eq(was!) || sameRaw(now!))));
        // A lone `-` under a paragraph makes a heading of it.
        const underline = a.type === schema.nodes.paragraph && /_list$/.test(child.type.name) && child.firstChild!.firstChild!.content.size === 0;
        if (given !== null && /^[\s>]*$/.test(given) && given.includes('\n') && ((same && !underline) || blankLine(given))) this._given(from!, from!.to, to!.from);
        else {
          const lines = gap.length > 1 || underline || needsBlank(a, child) ? `\n${prefix.trimEnd()}\n` : '\n';
          this._new(lines + prefix);
        }
      }
      this._block(child, old[i] ?? null, prefix, i ? node.child(i - 1) : null);
    });
  }

  private _block(node: Node, old: Node | null, prefix: string, previous: Node | null): void {
    const own = originOf(node) ?? (old && node.eq(old) ? originOf(old) : undefined);
    if (own && own.prefix === prefix) return this._given(own, own.from, own.to);
    // How it was written before the edit, or before it moved into another list or quote.
    let was = originOf(old) ?? originOf(node);
    let model: Node | null = was ? (originOf(old) ? old : node) : null;
    if (was && (was.prefix !== prefix || model!.type !== node.type)) was = undefined;
    if (!was) model = model && model.type === node.type ? model : null;
    const links = this._base.links;
    const { text } = was?.source ?? this._base;

    switch (node.type.name) {
      case 'paragraph':
        this._new(words(node, prefix, links, { head: '', tail: '' }));
        if (was && node.content.size) this._given(was, was.contentTo, was.to);
        return;
      case 'heading': {
        if (was && model!.attrs.level === node.attrs.level && (was.contentTo > was.contentFrom || was.to === was.contentTo)) {
          const head = text.slice(was.from, was.contentFrom);
          const tail = text.slice(was.contentTo, was.to);
          const space = head && !/\s$/.test(head) && node.content.size ? ' ' : '';
          // A heading underlined with `---` has no sign without words.
          if (head || node.content.size) return this._new(head + space + words(node, prefix, links, { head: head + space, tail: head ? tail : tail.replace(/\n[\s>]*/, '\n') }) + tail);
        }
        const head = `${'#'.repeat(node.attrs.level)} `;
        const flatNode = withoutLines(node);
        return this._new((head + words(flatNode, prefix, links, { head, tail: '' })).trimEnd());
      }
      case 'code_block': {
        const lines = node.textContent.split('\n').map((line) => (line ? prefix + line : prefix.trimEnd())).join('\n');
        const given = was && model!.attrs.info === node.attrs.info ? text.slice(was.from, was.contentFrom) : '';
        const sign = /^(`{3,}|~{3,})/.exec(given)?.[1];
        const closed = was && was.contentTo < was.to;
        if (sign && closed && given.endsWith('\n') && longestFence(node.textContent, sign[0]!) < sign.length && was!.contentTo >= was!.contentFrom) {
          this._given(was!, was!.from, was!.contentFrom);
          this._new(lines);
          return this._given(was!, was!.contentTo, was!.to);
        }
        if (was && model!.attrs.info === node.attrs.info) {
          // Nobody closed it, so it runs to the end of the text, and still does.
          if (sign && !closed && given.endsWith('\n') && node === this._last && longestFence(node.textContent, sign[0]!) < sign.length) return this._new(given + lines);
          const indent = /^(?: {4}|\t)/.exec(text.slice(was.from))?.[0];
          const code = node.textContent;
          if (!sign && indent && !/^[ \t]*(\n|$)|\n[ \t]*$/.test(code)) return this._new(code.split('\n').map((line, i) => (line.trim() || !i ? (i ? prefix : '') + indent + line : '')).join('\n'));
        }
        const char = node.attrs.info.includes('`') ? '~' : '`';
        const fence = char.repeat(Math.max(3, longestFence(node.textContent, char) + 1));
        return this._new(`${fence}${node.attrs.info.replace(/\n/g, ' ')}\n${lines}\n${prefix}${fence}`);
      }
      case 'raw_block':
        return this._new(node.textContent.split('\n').map((line, i) => (i ? (line ? prefix + line : prefix.trimEnd()) : line)).join('\n'));
      case 'horizontal_rule':
        return this._new(previous?.type === schema.nodes.bullet_list && previous.attrs.marker === '-' ? '***' : '---');
      case 'blockquote': {
        const inner = `${prefix}> `;
        const from = was && originOf(model!.firstChild);
        const aligned = model ? align(model, node) : [];
        this._new(from && aligned[0] && /^>[ \t]?$/.test(text.slice(was!.from, from.from)) ? text.slice(was!.from, from.from) : '> ');
        return this._children(node, aligned, inner, '\n\n');
      }
      case 'bullet_list':
      case 'ordered_list':
        return this._list(node, model, was, prefix, previous);
      case 'table':
        return this._table(node, model, was, prefix, links);
    }
  }

  private _list(node: Node, model: Node | null, was: Origin | undefined, prefix: string, previous: Node | null): void {
    const aligned = model ? align(model, node) : new Array<Node | null>(node.childCount).fill(null);
    const ordered = node.type === schema.nodes.ordered_list;
    let sign = node.attrs.marker as string;
    // Beside a list with the same sign it would be one list.
    if (!was && previous?.type === node.type && previous.attrs.marker === sign) sign = ordered ? (sign === '.' ? ')' : '.') : sign === '-' ? '*' : '-';
    let number = node.attrs.start as number;
    const same = !model || (model.attrs.marker === sign && model.attrs.start === node.attrs.start);
    // Every item is written with its own marker, so the children are handled here and not in _block.
    const gap = node.attrs.tight ? '\n' : '\n\n';
    node.forEach((item, _offset, i) => {
      if (i) {
        const a = originOf(node.child(i - 1)) ?? originOf(aligned[i - 1]);
        const b = originOf(item) ?? originOf(aligned[i]);
        const given = a && b && a.source === b.source && a.prefix === prefix && b.prefix === prefix && a.to <= b.from ? a.source.text.slice(a.to, b.from) : null;
        if (given !== null && /^[\s>]*$/.test(given) && given.includes('\n')) this._given(a!, a!.to, b!.from);
        else this._new((gap.length > 1 ? `\n${prefix.trimEnd()}\n` : '\n') + prefix);
      }
      const old = aligned[i] ?? null;
      const own = originOf(item) ?? (old && item.eq(old) ? originOf(old) : undefined);
      const from = own ?? originOf(old);
      const given = from && /^(?:[-*+]|(\d+)[.)])/.exec(from.source.text.slice(from.from, from.from + 12));
      const fits = given && (ordered ? given[1] !== undefined && given[0].endsWith(sign) : given[0] === sign) && same;
      if (own && own.prefix === prefix && fits) {
        this._given(own, own.from, own.to);
        if (given[1]) number = Number(given[1]);
      } else {
        if (fits && given[1] && from.prefix === prefix) number = Number(given[1]);
        const marker = fits && from.prefix === prefix ? given[0] : ordered ? `${number}${sign}` : sign;
        const model2 = own ? item : old;
        const first = model2 && originOf(model2.firstChild);
        const head = fits && first && from.prefix === prefix ? from.source.text.slice(from.from, first.from) : '';
        // The spaces after the sign decide how far everything else of the item is indented.
        let width = head && first!.prefix.length - prefix.length;
        if (!width || !/^\S+[ \t]/.test(head) || item.firstChild!.type !== model2!.firstChild!.type) width = marker.length + 1;
        const inner = prefix + ' '.repeat(width);
        const check = item.attrs.checked === null ? '' : `[${item.attrs.checked ? 'x' : ' '}] `;
        const spaces = /^\S+([ \t]+)/.exec(head)?.[1];
        let start = item.firstChild!;
        item.forEach((child) => {
          if (start.type === schema.nodes.paragraph && !start.content.size) start = child;
        });
        const words = start.type === schema.nodes.paragraph;
        const pad = width === marker.length + 1 ? ' ' : (spaces ?? ' '.repeat(width - marker.length));
        const bare = !check && words && start.content.size === 0;
        const box = check && /^\S+[ \t]+\[([ xX])\]/.exec(head);
        this._new(marker + (bare && item.childCount === 1 ? '' : pad) + (check && box && (box[1] === ' ') === !item.attrs.checked ? `[${box[1]}] ` : check));
        // `[ ]` needs words after it, so a list or a code block goes below.
        if (check && !words) this._new(`\n${inner}`);
        this._children(item, model2 ? align(model2, item) : [], inner, node.attrs.tight ? '\n' : '\n\n');
      }
      number++;
    });
  }

  private _table(node: Node, model: Node | null, was: Origin | undefined, prefix: string, links: Links): void {
    const width = Math.max(...Array.from({ length: node.childCount }, (_, i) => cellsOf(node.child(i)).length));
    const alignsOf = (table: Node) => cellsOf(table.firstChild!).map((cell) => cell?.attrs.align ?? null);
    const aligns = alignsOf(node);
    const same = !!was && !!model && alignsOf(model).join() === aligns.join() && model.firstChild!.childCount === width;
    const aligned = same ? align(model, node) : [];
    if (same && aligned[0] && aligned[0] !== model.firstChild) aligned[0] = null;
    const line = `|${Array.from({ length: width }, (_, i) => ({ left: ' :-- ', center: ' :-: ', right: ' --: ' })[aligns[i] as string] ?? ' --- ').join('|')}|`;
    node.forEach((row, _offset, i) => {
      const old = aligned[i] ?? null;
      const origin = same ? (originOf(row) ?? originOf(old)) : undefined;
      if (i) {
        const previous = same ? (originOf(node.child(i - 1)) ?? originOf(aligned[i - 1])) : undefined;
        const given = previous && origin && previous.source === origin.source && previous.to <= origin.from ? origin.source.text.slice(previous.to, origin.from) : null;
        if (given !== null && (i === 1 ? given.split('\n').length === 3 : /^[\s>]*$/.test(given))) this._given(previous!, previous!.to, origin!.from);
        else this._new(i === 1 ? `\n${prefix}${line}\n${prefix}` : `\n${prefix}`);
      }
      const own = same ? (originOf(row) ?? (old && row.eq(old) ? originOf(old) : undefined)) : undefined;
      if (own && own.prefix === prefix && row.childCount === width) return this._given(own, own.from, own.to);
      const cells = cellsOf(row);
      const write = (cell: Node | null | undefined) => (cell ? words(cell, prefix, links, { head: '', tail: '', table: true }) : '');
      // Only the cells that changed, when the row still has the cells it was written with.
      const places = origin && old && old.childCount === width && cells.length === width ? Array.from({ length: width }, (_, c) => originOf(old.child(c))) : [];
      const edged = origin && /^\|[^]*\|$/.test(origin.source.text.slice(origin.from, origin.to));
      if (places.length && places.every((place, c) => place || !cells[c]?.content.size) && (edged || cells.every((cell) => /^(?!\d+[.)])[\p{L}\d]/u.test(cell?.textContent ?? '')))) {
        let at = origin!.from;
        cells.forEach((cell, c) => {
          const place = places[c];
          if (!place) return;
          this._given(origin!, at, place.from);
          at = place.to;
          if (cell === old!.child(c) || cell!.eq(old!.child(c))) return this._given(origin!, place.from, place.to);
          const text = write(cell);
          const { text: source } = origin!.source;
          const pad = place.from === place.to && text;
          this._new((pad && source[place.from - 1] === '|' ? ' ' : '') + text + (pad && source[place.to] === '|' ? ' ' : ''));
        });
        return this._given(origin!, at, origin!.to);
      }
      this._new(`|${Array.from({ length: width }, (_, c) => ` ${write(cells[c])} `.replace(/^ {2}$/, '  ')).join('|')}|`);
    });
    // Without a row below it the head still needs its line, or it would be a paragraph.
    if (node.childCount === 1) {
      const head = same && model.childCount === 1 ? originOf(model.firstChild) : undefined;
      if (was && head) this._given(was, head.to, was.to);
      else this._new(`\n${prefix}${line}`);
    }
  }
}

/** The cells of a row, with an empty one for every further column a merged cell covers. */
function cellsOf(row: Node): (Node | null)[] {
  const out: (Node | null)[] = [];
  row.forEach((cell) => {
    out.push(cell);
    for (let i = 1; i < cell.attrs.colspan; i++) out.push(null);
  });
  return out;
}

const longestFence = (code: string, char: string): number => Math.max(0, ...(code.match(new RegExp(`^ {0,3}\\${char}{3,}`, 'gm')) ?? []).map((run) => run.trim().length));

function withoutLines(node: Node): Node {
  const out: Node[] = [];
  node.forEach((child) => {
    if (child.type === schema.nodes.hard_break) out.push(schema.text(' ', child.marks));
    else if (child.isText && child.marks.some((mark) => mark.type === schema.marks.spelling && mark.attrs.raw.includes('\n'))) out.push(schema.text(child.text!, child.marks.filter((mark) => mark.type !== schema.marks.spelling)));
    else out.push(child);
  });
  return node.type.create(node.attrs, out);
}

/** Blocks that would run into each other on neighbouring lines. */
const needsBlank = (a: Node, b: Node): boolean => {
  const loose = ['paragraph', 'raw_block', 'table'];
  return (loose.includes(a.type.name) && !['bullet_list', 'code_block', 'heading', 'blockquote'].includes(b.type.name)) || a.type === b.type || (loose.includes(b.type.name) && ['bullet_list', 'ordered_list', 'blockquote'].includes(a.type.name));
};

/**
 * Writes `doc` as Markdown. `before` is the document that was read from the text, or a later one: what is
 * the same in both is given back byte for byte.
 */
export function writeMarkdown(doc: Node, before: Node): string {
  const base = originOf(before);
  if (!base) throw new Error('writeMarkdown() needs a document that parseMarkdown() made');
  if (doc === before) return base.source.given;
  return new Writer(base.source).document(doc, before);
}
