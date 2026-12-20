import { html, nothing, type TemplateResult } from 'lit';

/*
 * The simple Markdown of an A2UI Text: paragraphs, headings, lists, code, bold and italic. It makes Lit templates,
 * never HTML from the text. As the A2UI conformance suite asks, raw HTML stays text, an image becomes its alternative
 * text, and a link its text: a card must not send the reader to an address it does not show.
 */

export type MarkdownBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'heading'; level: number; text: string }
  | { type: 'code'; text: string }
  | { type: 'list'; ordered: boolean; start: number; items: string[] };

const FENCE = /^ {0,3}(```+|~~~+)/;
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*)$/;
const ITEM = /^ {0,3}(?:([-*+])|(\d{1,9})[.)])[ \t]+(.*)$/;

/** Splits Markdown into blocks, in one pass over the lines. */
export function markdownBlocks(source: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let paragraph: string[] = [];
  let list: Extract<MarkdownBlock, { type: 'list' }> | null = null;
  let code: { marker: string; lines: string[] } | null = null;

  const endParagraph = () => {
    if (paragraph.length) blocks.push({ type: 'paragraph', text: paragraph.join('\n') });
    paragraph = [];
  };

  for (const line of source.replace(/\r\n?/g, '\n').split('\n')) {
    if (code) {
      if (line.trim().startsWith(code.marker)) {
        blocks.push({ type: 'code', text: code.lines.join('\n') });
        code = null;
      } else {
        code.lines.push(line);
      }
      continue;
    }
    const fence = FENCE.exec(line);
    if (fence) {
      endParagraph();
      list = null;
      code = { marker: fence[1], lines: [] };
      continue;
    }
    if (!line.trim()) {
      endParagraph();
      list = null;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      endParagraph();
      list = null;
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2].trim().replace(/[ \t]#+$/, '') });
      continue;
    }
    const item = ITEM.exec(line);
    // Inside a paragraph only "1." starts a numbered list, so a sentence that wraps before "2026." stays one.
    if (item && !(paragraph.length && item[2] && item[2] !== '1')) {
      endParagraph();
      const ordered = item[2] !== undefined;
      if (!list || list.ordered !== ordered) {
        list = { type: 'list', ordered, start: ordered ? Number(item[2]) : 1, items: [] };
        blocks.push(list);
      }
      list.items.push(item[3]);
      continue;
    }
    if (list) list.items[list.items.length - 1] += `\n${line.trim()}`;
    else paragraph.push(line.trim());
  }
  if (code) blocks.push({ type: 'code', text: code.lines.join('\n') });
  endParagraph();
  return blocks;
}

const MARKED = /[\\`*_[!\n]/;
const ESCAPABLE = /[!-/:-@[-`{-~]/;
const WORD = /[\p{L}\p{N}]/u;
const MAX_NESTING = 6;

/** Renders the inline Markdown of one block: bold, italic, code, escapes and line breaks. */
export function renderInline(text: string, depth = 0): unknown {
  if (!MARKED.test(text)) return text;
  const out: unknown[] = [];
  let plain = '';
  // Once a marker has no closing one, it has none further on either: each is searched for once.
  const missing = new Set<string>();
  const push = (part: unknown) => {
    if (plain) out.push(plain);
    plain = '';
    out.push(part);
  };

  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\' && ESCAPABLE.test(text[i + 1] ?? '')) {
      plain += text[i + 1];
      i += 2;
      continue;
    }
    if (ch === '\n') {
      push(html`<br />`);
      i += 1;
      continue;
    }
    if (ch === '`') {
      let run = 1;
      while (text[i + run] === '`') run += 1;
      const marker = '`'.repeat(run);
      const end = missing.has(marker) ? -1 : text.indexOf(marker, i + run);
      if (end > 0) {
        push(html`<code>${text.slice(i + run, end).trim()}</code>`);
        i = end + run;
      } else {
        missing.add(marker);
        plain += marker;
        i += run;
      }
      continue;
    }
    if (ch === '*' || ch === '_') {
      const marker = text[i + 1] === ch ? ch + ch : ch;
      const end = depth < MAX_NESTING && !missing.has(marker) ? closing(text, i, marker) : -1;
      if (end > 0) {
        const inner = renderInline(text.slice(i + marker.length, end), depth + 1);
        push(marker.length === 2 ? html`<strong>${inner}</strong>` : html`<em>${inner}</em>`);
        i = end + marker.length;
      } else {
        if (end === -2) missing.add(marker);
        plain += marker;
        i += marker.length;
      }
      continue;
    }
    if (ch === '[' || (ch === '!' && text[i + 1] === '[')) {
      const link = LINK.exec(text.slice(i, i + MAX_LINK));
      if (link) {
        push(renderInline(link[1], depth + 1));
        i += link[0].length;
        continue;
      }
    }
    plain += ch;
    i += 1;
  }
  if (plain) out.push(plain);
  return out;
}

const MAX_LINK = 2048;
const LINK = /^!?\[([^[\]]*)\]\([^()\s]*(?:\([^()\s]*\)[^()\s]*)*(?:[ \t]+"[^"]*")?\)/;

/** Where the emphasis opened at `start` ends; -1 when nothing opens there, -2 when it is never closed. */
function closing(text: string, start: number, marker: string): number {
  const from = start + marker.length;
  const next = text[from];
  if (!next || /\s/.test(next)) return -1;
  const underscore = marker[0] === '_';
  if (underscore && WORD.test(text[start - 1] ?? '')) return -1;
  let at = text.indexOf(marker, from + 1);
  while (at > 0) {
    const doubled = marker.length === 1 && text[at + 1] === marker;
    if (doubled) {
      // The marker of a bold part inside: skip it.
      at = text.indexOf(marker, at + 2);
      continue;
    }
    const closes =
      !/\s/.test(text[at - 1]) && text[at - 1] !== '\\' && !(underscore && WORD.test(text[at + marker.length] ?? ''));
    if (closes) return at;
    at = text.indexOf(marker, at + marker.length);
  }
  return -2;
}

function renderHeading(level: number, content: unknown): TemplateResult {
  switch (level) {
    case 1:
      return html`<h1>${content}</h1>`;
    case 2:
      return html`<h2>${content}</h2>`;
    case 3:
      return html`<h3>${content}</h3>`;
    case 4:
      return html`<h4>${content}</h4>`;
    case 5:
      return html`<h5>${content}</h5>`;
    default:
      return html`<h6>${content}</h6>`;
  }
}

export function renderMarkdownBlocks(blocks: MarkdownBlock[]): unknown {
  return blocks.map((block) => {
    switch (block.type) {
      case 'heading':
        return renderHeading(block.level, renderInline(block.text));
      case 'code':
        return html`<pre tabindex="0"><code>${block.text}</code></pre>`;
      case 'list': {
        const items = block.items.map((item) => html`<li>${renderInline(item)}</li>`);
        return block.ordered
          ? html`<ol start=${block.start === 1 ? nothing : block.start}>${items}</ol>`
          : html`<ul>${items}</ul>`;
      }
      default:
        return html`<p>${renderInline(block.text)}</p>`;
    }
  });
}
