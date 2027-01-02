// SPDX-License-Identifier: MIT
import { EditorState, TextSelection } from 'prosemirror-state';
import { history, undo } from 'prosemirror-history';
import { describe, expect, it } from 'vitest';
import { isDangerous, linkTarget, pictureTarget } from '../src/address.js';
import { bareAddresses } from '../src/bare.js';
import { parseMarkdown } from '../src/parse.js';
import { decide, type PictureAnswer } from '../src/pictures.js';
import { schema } from '../src/schema.js';
import { writeMarkdown } from '../src/serialize.js';

describe('addresses that could run something', () => {
  const bad = [
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    '  javascript:alert(1)',
    'java\tscript:alert(1)',
    'java\nscript:alert(1)',
    '\u0001javascript:alert(1)',
    'java\u0000script:alert(1)',
    'javascript\u200b:alert(1)',
    'javascript&colon;alert(1)',
    'javascript&#58;alert(1)',
    '&#x6A;avascript:alert(1)',
    'vbscript:msgbox(1)',
    'VBScript :msgbox(1)',
    'data:text/html,<script>alert(1)</script>',
    'DATA:text/html;base64,PHN2Zz4=',
    'da\tta:text/html,x',
    'data:image/svg+xml,<svg/>',
    'data:image/SVG+xml;base64,PHN2Zz4=',
    ' data:image/svg+xml,<svg/>',
    'data:image/svg%2Bxml,<svg/>',
    'data:,x',
  ];
  it.each(bad)('%j is neither a link nor a picture, whatever the application answers', (url) => {
    expect(isDangerous(url)).toBe(true);
    expect(linkTarget(url)).toBeNull();
    expect(pictureTarget(url)).toBeNull();
    for (const answer of ['ask', 'dont-load', { load: 'https://example.com/a.png' }] as PictureAnswer[]) expect(decide(url, answer)).toEqual({ kind: 'blocked' });
    expect(decide('https://example.com/a.png', { load: url })).toEqual({ kind: 'blocked' });
  });

  it('lets the others through', () => {
    for (const url of ['https://example.com/a?b=javascript:c', '/a.png', 'a b.png', '#part', './javascript', 'HTTP://example.com']) {
      expect(linkTarget(url), url).toBe(url);
      expect(pictureTarget(url), url).toBe(url);
    }
    expect(linkTarget('mailto:a@example.com')).not.toBeNull();
    expect(pictureTarget('mailto:a@example.com')).toBeNull();
    expect(pictureTarget('blob:https://example.com/1')).not.toBeNull();
    expect(pictureTarget('data:image/png;base64,AA==')).not.toBeNull();
    expect(linkTarget('data:image/png;base64,AA==')).toBeNull();
    // An application's own short form is not dangerous, and nothing a browser could load.
    expect(isDangerous('attachment:12')).toBe(false);
    expect(pictureTarget('attachment:12')).toBeNull();
  });
});

describe('what is drawn for an answer', () => {
  const kind = (address: string, answer: unknown) => decide(address, answer as PictureAnswer).kind;
  const host = (address: string) => (decide(address, 'ask') as { url: URL }).url.host;

  it('offers "Show picture" only for https and without a user in the address', () => {
    expect(kind('https://example.com/a.png', 'ask')).toBe('ask');
    expect(kind('http://example.com/a.png', 'ask')).toBe('link');
    expect(kind('https://example.com@other.site/a.png', 'ask')).toBe('link');
    expect(kind('https://a:b@other.site/a.png', 'ask')).toBe('link');
    expect(kind('https://:b@other.site/a.png', 'ask')).toBe('link');
  });

  it('names the site that would be asked', () => {
    expect(host('https://example.com@other.site/')).toBe('other.site');
    expect(host('https:\\\\other.site\\@example.com')).toBe('other.site');
    expect(host('https://EXAMPLE.com:443/a')).toBe('example.com');
    expect(host('https://ex\u00e4mple.com/')).toBe('xn--exmple-cua.com');
    expect(host('https://\u0435xample.com/')).toMatch(/^xn--/);
  });

  it('gives no link for what is no address of the web', () => {
    expect(kind('attachment:12', 'ask')).toBe('blocked');
    expect(kind('attachment:12', 'dont-load')).toBe('blocked');
    expect(kind('https://', 'dont-load')).toBe('blocked');
    expect(kind('https://example.com/a.png', 'blocked')).toBe('blocked');
  });

  it.each([undefined, null, true, '', 'https://example.com/a.png', {}, { load: 1 }, []])('loads nothing when the answer is %j', (answer) => {
    expect(kind('https://example.com/a.png', answer)).toBe('blocked');
  });

  it('draws the box without a button for an address no browser can read', () => {
    for (const address of ['http://[', 'https://a b/c.png', '//']) expect(decide(address, { load: address }), address).toEqual({ kind: 'blocked' });
  });

  it('loads what the application has for its own short form', () => {
    expect(decide('attachment:12', { load: '/files/12', width: 20, height: 10 })).toEqual({ kind: 'load', src: '/files/12', width: 20, height: 10 });
  });
});

describe('a web address that stands in the text by itself', () => {
  const start = (text: string) => {
    const doc = parseMarkdown(text);
    return { doc, state: EditorState.create({ doc, plugins: [history(), bareAddresses] }) };
  };
  const links = (text: string) => {
    const out: string[] = [];
    parseMarkdown(text).descendants((node) => void node.marks.forEach((mark) => mark.type === schema.marks.link && out.push(`${node.text} ${mark.attrs.href}`)));
    return out;
  };

  it.each(['See https://example.com/b now.', 'www.example.com', 'a@example.org is it', '<https://example.com/a>', '- **https://example.com/b**', '| https://example.com/b |\n| --- |'])('%s: a letter anywhere in it adds that letter only', (text) => {
    const { doc, state } = start(text);
    let any = 0;
    doc.descendants((node, pos) => {
      const mark = node.marks.find((each) => each.type === schema.marks.link);
      if (!mark) return;
      for (let at = 1; at <= node.nodeSize; at++) {
        const next = state.apply(state.tr.insertText('x', pos + at));
        const offset = text.indexOf(node.text!) + at;
        // `httpsx://` is no address.
        const wanted = `${text.slice(0, offset)}x${text.slice(offset)}`;
        // At the end of `<address>` the letter is after the bracket.
        if (!links(wanted).length || (mark.attrs.open === '<' && at === node.nodeSize)) continue;
        expect(writeMarkdown(next.doc, doc)).toBe(wanted);
        any++;
      }
    });
    expect(any).toBeGreaterThan(5);
  });

  it('can be taken away at its end and written anew', () => {
    const { doc, state: first } = start('See https://example.com now.');
    let state = first;
    const end = 1 + 'See https://example.com'.length;
    for (let i = 0; i < 'example.com'.length; i++) state = state.apply(state.tr.delete(end - i - 1, end - i));
    let at = 1 + 'See https://'.length;
    for (const letter of 'other.org/a') {
      state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, at)).insertText(letter));
      at++;
    }
    expect(writeMarkdown(state.doc, doc)).toBe('See https://other.org/a now.');
    let href = '';
    state.doc.descendants((node) => void (href ||= node.marks[0]?.attrs.href ?? ''));
    expect(href).toBe('https://other.org/a');
  });

  it('is undone in one step', () => {
    const { doc, state: first } = start('https://example.com/b');
    let state = first.apply(first.tr.insertText('x', 10));
    undo(state, (tr) => (state = state.apply(tr)));
    expect(state.doc.eq(doc)).toBe(true);
    expect(writeMarkdown(state.doc, doc)).toBe('https://example.com/b');
  });

  it('leaves a link with words of its own alone', () => {
    const { doc, state } = start('[https://example.com/a](https://example.com/b)');
    expect(writeMarkdown(state.apply(state.tr.insertText('x', 9)).doc, doc)).toBe('[https://xexample.com/a](https://example.com/b)');
  });
});
