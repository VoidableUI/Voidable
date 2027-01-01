// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import '../src/components/diff.js';
import '../src/components/code.js';
import { rowEnds } from '../src/wrap-indent.js';
import type { VoidDiff } from '../src/components/diff.js';
import type { VoidCode } from '../src/components/code.js';

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

async function mount<T extends VoidDiff | VoidCode>(html: string): Promise<T> {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  const el = root.firstElementChild as T;
  await el.updateComplete;
  await tick();
  return el;
}

const diff = (lines: string, attrs = 'wrap') => mount<VoidDiff>(`<void-diff ${attrs}><void-diff-hunk>${lines}</void-diff-hunk></void-diff>`);
const indents = (el: Element, tag = 'void-diff-line') => Array.from(el.querySelectorAll<HTMLElement>(tag), (l) => l.style.getPropertyValue('--_void-indent'));

afterEach(() => {
  document.body.innerHTML = '';
});

// Where the rows are drawn is tested in real browsers (tests/browser/specs/wrap-indent.spec.ts); this is the counting.
describe('the indent of wrapped lines', () => {
  it('counts the white space before the first word, across elements, and leaves other lines alone', async () => {
    const el = await diff(
      '<void-diff-line>none</void-diff-line><void-diff-line>    four</void-diff-line><void-diff-line>  <ins>  four</ins></void-diff-line>' +
        '<void-diff-line>        </void-diff-line><void-diff-line></void-diff-line>',
    );
    expect(indents(el)).toEqual(['', '4', '4', '', '']);
    expect(el.querySelectorAll('[style]')).toHaveLength(2);
  });

  it('writes nothing without wrap, and takes it away with wrap', async () => {
    const el = await diff('<void-diff-line>    four</void-diff-line>', '');
    expect(indents(el)).toEqual(['']);
    el.wrap = true;
    await el.updateComplete;
    expect(indents(el)).toEqual(['4']);
    el.wrap = false;
    await el.updateComplete;
    expect(indents(el)).toEqual(['']);
  });

  it('follows new text and new lines, and leaves the text as it was written', async () => {
    const el = await diff('<void-diff-line>    four</void-diff-line>');
    const line = el.querySelector('void-diff-line')!;
    const text = line.firstChild as Text;
    text.data = '  two';
    line.insertAdjacentHTML('afterend', '<void-diff-line>   three</void-diff-line>');
    await tick();
    expect(indents(el)).toEqual(['2', '3']);
    expect(line.childNodes).toHaveLength(1);
    expect(line.firstChild).toBe(text);
    expect(line.textContent).toBe('  two');
  });

  it('counts the lines of a code block', async () => {
    const el = await mount<VoidCode>('<void-code wrap><pre><code><void-code-line>a</void-code-line><void-code-line>  b</void-code-line></code></pre></void-code>');
    expect(indents(el, 'void-code-line')).toEqual(['', '2']);
    expect(el.text).toBe('a\n  b');
  });
});

describe('where the rows of a line with a long first word end', () => {
  const rows = (text: string, first: number, rest = first) => {
    const out: string[] = [];
    let at = 0;
    for (const end of rowEnds(text, first, rest)) out.push(text.slice(at, (at += end)));
    return [...out, text.slice(at)];
  };

  it('ends a row after the last sign that fits, and inside a name only when there is none', () => {
    expect(rows('time.Sleep(backoff(attempt))', 14)).toEqual(['time.Sleep(', 'backoff(', 'attempt))']);
    expect(rows('aLongNameWithoutSigns(x)', 10)).toEqual(['aLongNameW', 'ithoutSign', 's(x)']);
    expect(rows('snake_case-name.next', 12)).toEqual(['snake_case-n', 'ame.next']);
  });

  it('prefers a space, and lets the spaces hang', () => {
    expect(rows('a.veryLongCall(one, two) three', 16)).toEqual(['a.veryLongCall(', 'one, two) three']);
    expect(rows('a.long(one, two) three', 12)).toEqual(['a.long(one, ', 'two) three']);
    expect(rows('abcdef   ghi', 6, 8)).toEqual(['abcdef   ', 'ghi']);
  });

  it('keeps signs together and numbers whole, and makes no row of signs alone', () => {
    expect(rows('call(one).then(two)', 9)).toEqual(['call(', 'one).', 'then(two)']);
    expect(rows('pi(3.14159)', 6)).toEqual(['pi(', '3.1415', '9)']);
    expect(rows('...argumentsOfThis', 8)).toEqual(['...argum', 'entsOfTh', 'is']);
  });

  it('stops at a character of unknown width, and where there is no room', () => {
    expect(rows('a.bcdef\u65e5\u672c.ghijkl', 6)).toEqual(['a.', 'bcdef\u65e5\u672c.ghijkl']);
    expect(rowEnds('a.bcdef\tghijkl.mnop', 20, 20)).toEqual([]);
    expect(rowEnds('abcdefghij', 0, 4)).toEqual([]);
    expect(rowEnds('ab.'.repeat(1000), 4, 4)).toHaveLength(40);
  });
});
