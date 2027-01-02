// SPDX-License-Identifier: MIT
import { type Node } from 'prosemirror-model';
import { EditorState, TextSelection } from 'prosemirror-state';
import { splitListItem } from 'prosemirror-schema-list';
import { history, undo } from 'prosemirror-history';
import { afterEach, describe, expect, it } from 'vitest';
import { bareAddresses } from '../src/bare.js';
import { parseMarkdown } from '../src/parse.js';
import { report, writeMarkdown } from '../src/serialize.js';
import { schema } from '../src/schema.js';
import { originOf } from '../src/source.js';
import { documents, everything } from './documents.js';

const all = { ...documents, everything };

const mismatches: string[] = [];
report.mismatch = (block, written) => mismatches.push(`${block.type.name}: ${JSON.stringify(written)}`);
afterEach(() => {
  expect(mismatches.splice(0)).toEqual([]);
});

/** A document as plain data, without how it was spelled. */
function meaning(node: Node): unknown {
  const attrs: Record<string, unknown> = { ...node.attrs };
  for (const key of ['marker', 'raw', 'prefix', 'tight']) if (node.type.name !== 'raw_inline') delete attrs[key];
  if (node.type.name === 'code_block') attrs.info = node.attrs.info;
  if (node.isTextblock) {
    const words: string[] = [];
    node.forEach((child) => {
      const marks = child.marks.filter((m) => m.type.name !== 'spelling').map((m) => (m.type.name === 'link' ? `link:${m.attrs.href}` : m.type.name)).sort().join();
      if (child.isText) for (const c of child.text!) words.push(`${c}${marks && `<${marks}>`}`);
      else words.push(`[${child.type.name}:${child.attrs.raw && child.type.name === 'raw_inline' ? child.attrs.raw : child.attrs.src ?? ''}]`);
    });
    return [node.type.name, attrs, words.join('')];
  }
  const children: unknown[] = [];
  node.forEach((child) => children.push(meaning(child)));
  return [node.type.name, attrs, children];
}

const textblocks = (doc: Node): { node: Node; pos: number }[] => {
  const out: { node: Node; pos: number }[] = [];
  doc.descendants((node, pos) => {
    if (node.isTextblock) out.push({ node, pos });
    return !node.isTextblock;
  });
  return out;
};

describe.each(Object.entries(all))('%s', (name, text) => {
  const doc = parseMarkdown(text);

  it('is a valid document', () => doc.check());

  it('is given back as it was, also through the writer', () => {
    expect(writeMarkdown(doc, doc)).toBe(text);
    // Another document object with the same blocks goes the whole way.
    expect(writeMarkdown(doc.copy(doc.content), doc)).toBe(text);
  });

  it('shows every character: what lies between the blocks is only white space and signs', () => {
    const source = originOf(doc)!.source;
    const check = (node: Node) => {
      const own = originOf(node)!;
      let at = own.from;
      node.forEach((child, _o, i) => {
        const origin = originOf(child);
        if (!origin) return; // a cell a short row left out
        expect(origin.from).toBeGreaterThanOrEqual(at);
        const between = source.text.slice(at, origin.from);
        if (node.type.name === 'table_row') expect(between).toMatch(/^[\s|]*$/);
        else if (node.type.name === 'table') expect(between).toMatch(i === 1 ? /^[\s|:>-]*$/ : /^[\s>]*$/);
        else if (node.type.name === 'list_item' && i === 0) expect(between).toMatch(/^([-+*]|\d+[.)])\s*(\[[ xX]\] )?$/);
        else expect(between).toMatch(/^[\s>]*$/);
        at = origin.to;
        if (!child.isTextblock) check(child);
      });
      if (node.type.name === 'table_row') expect(source.text.slice(at, own.to)).toMatch(/^[\s|]*$/);
      else if (node.type.name === 'table' && node.childCount === 1) expect(source.text.slice(at, own.to)).toMatch(/^[\s|:>-]*$/);
      else if (node.childCount) expect(source.text.slice(at, own.to)).toMatch(/^[\s>]*$/);
    };
    check(doc);
  });

  // It writes the whole text once for every letter: slow for the largest text on a busy machine.
  it('a letter typed into any block adds that letter and nothing else', () => {
    for (const { node, pos } of textblocks(doc)) {
      const origin = originOf(node);
      if (!origin) continue;
      const size = node.content.size;
      for (const at of new Set([0, size >> 1, size])) {
        const state = EditorState.create({ doc });
        const next = state.apply(at ? state.tr.insertText('x', pos + 1 + at) : state.tr.insert(pos + 1, schema.text('x'))).doc;
        // A paragraph with both kinds of line ends gets one kind when it is edited, so there only the words are compared.
        const lineEnds = (given: string) => (name.startsWith('mixed') ? given.replaceAll('\r\n', '\n') : given);
        const out = lineEnds(writeMarkdown(next, doc));
        const where = `${node.type.name} ${JSON.stringify(node.textContent)} at ${at}`;
        // What a raw block says after an edit is up to the one who edits it.
        if (node.type.name === 'raw_block') {
          expect(out, where).toContain('x');
          continue;
        }
        expect(meaning(parseMarkdown(out)), where).toEqual(meaning(next));
        const given = lineEnds(text);
        // White space may come with it where a block was empty, and a last line end.
        let from = 0;
        while (from < given.length && out[from] === given[from]) from++;
        let to = 0;
        while (to < given.length - from && out.at(-1 - to) === given.at(-1 - to)) to++;
        expect(given.slice(from, given.length - to), where).toBe('');
        expect(out.slice(from, out.length - to).trim(), where).toBe('x');
        if (size && !node.type.spec.code) expect(out.length, where).toBe(given.length + 1);
      }
    }
  }, 60_000);

  it('a letter typed and undone gives the same bytes', () => {
    let state = EditorState.create({ doc, plugins: [history({ depth: 1e4 })] });
    for (const { pos } of textblocks(doc).reverse()) state = state.apply(state.tr.insertText('x', pos + 1));
    while (undo(state, (tr) => (state = state.apply(tr))));
    expect(writeMarkdown(state.doc, doc)).toBe(text);
  });
});

it('a table whose last row is deleted is still a table', () => {
  const doc = parseMarkdown('| a | b |\n|:-:|---|\n| 1 | 2 |\n\nEnd\n');
  const state = EditorState.create({ doc });
  const head = doc.firstChild!.firstChild!;
  const from = 1 + head.nodeSize;
  expect(writeMarkdown(state.apply(state.tr.delete(from, from + doc.firstChild!.lastChild!.nodeSize)).doc, doc)).toBe('| a | b |\n| :-: | --- |\n\nEnd\n');
});

it('a new item takes its number, and those below it keep theirs', () => {
  const doc = parseMarkdown('1. one\n2. two\n3. three\n');
  let state = EditorState.create({ doc });
  state = state.apply(state.tr.setSelection(TextSelection.create(doc, 6)));
  splitListItem(schema.nodes.list_item!)(state, (tr) => (state = state.apply(tr.insertText('new'))));
  expect(writeMarkdown(state.doc, doc)).toBe('1. one\n2. new\n2. two\n3. three\n');
});

/** A repeatable sequence, so that a failure can be run again. */
function random(seed: number): (below: number) => number {
  return (below) => {
    seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0;
    return (((seed ^ (seed >>> 13)) >>> 0) % below) | 0;
  };
}

/** `VITE_SEEDS=6000 VITE_FROM=300` runs more of them. */
const { env } = import.meta as unknown as { env: Record<string, string | undefined> };

describe('random edits', () => {
  const words = ['a', ' b ', '*x*', '_y_', '# ', '1. ', '- ', '`', '[z](q)', '<b>', '&amp;', '|', '\\', '!', '~~', '> ', '**', '+ ', '---', 'https://example.com', '$', '[ ] ', '==='];
  const marks = ['strong', 'em', 'strike', 'code'];
  it.each(Array.from({ length: Number(env.VITE_SEEDS ?? 300) }, (_, i) => i + 1 + Number(env.VITE_FROM ?? 0)))('seed %i: read back as drawn, and blocks that were not touched keep their bytes', (seed) => {
    const pick = random(seed * 7919);
    const doc = parseMarkdown(everything);
    let state = EditorState.create({ doc, plugins: [bareAddresses] });
    for (let step = 0; step < 12; step++) {
      const blocks = textblocks(state.doc).filter(({ node }) => !node.type.spec.code);
      const { node, pos } = blocks[pick(blocks.length)]!;
      const from = pos + 1 + pick(node.content.size + 1);
      const to = Math.min(pos + 1 + node.content.size, from + pick(8));
      const tr = state.tr;
      switch (pick(4)) {
        case 0:
          tr.insertText(words[pick(words.length)]!, from);
          break;
        case 1:
          tr.delete(from, to);
          break;
        case 2:
          tr.addMark(from, to, schema.marks[marks[pick(marks.length)]!]!.create());
          break;
        default:
          tr.setSelection(TextSelection.create(tr.doc, from)).insertText('n', from);
      }
      state = state.apply(tr);
    }
    const out = writeMarkdown(state.doc, doc);
    const read = parseMarkdown(out);
    const source = originOf(doc)!.source;
    // Markdown has no empty paragraph.
    const drawn: Node[] = [];
    state.doc.forEach((block) => void (block.textContent.trim() || block.type.name !== 'paragraph' || block.content.size > block.textContent.length ? drawn.push(block) : 0));
    if (read.childCount !== drawn.length) expect(read.content.content.map((n) => `${n.type.name} ${n.textContent}`)).toEqual(drawn.map((n) => `${n.type.name} ${n.textContent}`));
    drawn.forEach((block, i) => {
      const origin = originOf(block);
      const now = originOf(read.child(i))!;
      expect(read.child(i).type.name, out.slice(now.from, now.to)).toBe(block.type.name);
      if (origin) expect(now.source.text.slice(now.from, now.to)).toBe(source.text.slice(origin.from, origin.to));
    });
  });
});
