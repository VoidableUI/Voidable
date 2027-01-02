// SPDX-License-Identifier: MIT
import { GFM, parser as base, type BlockContext, type Line, type MarkdownConfig } from '@lezer/markdown';

const FOOTNOTE = /^\[\^[^\]\s]+\]:/;

/** `---` or `+++` on the first line, up to the same line again. Not front matter without an end. */
function frontMatter(cx: BlockContext, line: Line): boolean {
  if (cx.lineStart !== 0 || cx.depth !== 1) return false;
  const fence = /^(---|\+\+\+)\s*$/.exec(line.text)?.[1];
  if (!fence) return false;
  // Look ahead before taking a line: a block parser cannot give lines back.
  const input = (cx as unknown as { input: { read(from: number, to: number): string; length: number } }).input;
  const text = input.read(0, input.length);
  const end = new RegExp(`\\n${fence === '---' ? '---' : '\\+\\+\\+'}[ \\t]*(?:\\n|$)`).exec(text);
  if (!end) return false;
  const last = end.index + 1;
  while (cx.nextLine() && cx.lineStart < last);
  cx.nextLine();
  cx.addElement(cx.elt('FrontMatter', 0, last + fence.length));
  return true;
}

/** A footnote's text: its lines, and the indented paragraphs after it. */
function footnote(cx: BlockContext, line: Line): boolean {
  if (!FOOTNOTE.test(line.text.slice(line.pos))) return false;
  const from = cx.lineStart + line.pos;
  const column = line.indent;
  let to = cx.lineStart + line.text.trimEnd().length;
  let blank = false;
  while (cx.nextLine() && (line as unknown as { depth: number }).depth >= cx.depth) {
    const rest = line.text.slice(line.pos);
    if (!rest.trim()) {
      blank = true;
      continue;
    }
    if (FOOTNOTE.test(rest)) break;
    if (blank && line.indent < column + 2) break;
    if (!blank && /^(#{1,6}\s|```|~~~|[-*+]\s|>|\d+[.)]\s)/.test(rest) && line.indent < column + 2) break;
    blank = false;
    to = cx.lineStart + line.text.trimEnd().length;
  }
  cx.addElement(cx.elt('FootnoteDefinition', from, to));
  return true;
}

const extra: MarkdownConfig = {
  defineNodes: [
    { name: 'FrontMatter', block: true },
    { name: 'FootnoteDefinition', block: true },
  ],
  parseBlock: [
    { name: 'FrontMatter', parse: frontMatter, before: 'HorizontalRule' },
    { name: 'FootnoteDefinition', parse: footnote, before: 'LinkReference' },
  ],
};

/** CommonMark, GitHub's tables, task lists, strikethrough and links, front matter and footnotes. */
export const markdownParser = base.configure([GFM, extra]);
