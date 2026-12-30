import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../src/index.js';
import { COLOURING } from '../src/highlighter.js';
import { loadGrammars, type HighlightLanguage } from '../src/languages.js';
import { tokenize } from '../src/tokenize.js';

vi.mock('../src/languages.js', async (original) => {
  const real = await original<typeof import('../src/languages.js')>();
  return { ...real, loadGrammars: vi.fn(real.loadGrammars) };
});

type Grammars = Awaited<ReturnType<typeof loadGrammars>>;
const mock = vi.mocked(loadGrammars);
const real = mock.getMockImplementation()!;
const asked = (language: HighlightLanguage): number => mock.mock.calls.filter(([name]) => name === language).length;

/** Every language below is one that no other test here loads: what has loaded stays loaded. */
function without(language: HighlightLanguage, load: () => Promise<Grammars>): void {
  mock.mockImplementation((name) => (name === language ? load() : real(name)));
}
const rejects = (): Promise<Grammars> => Promise.reject(new Error('left out'));

/** What a module in the place of a grammar may hold. */
const EMPTY: [string, unknown][] = [
  ['undefined', undefined],
  ['null', null],
  ['{}', {}],
  ['[]', []],
  ['no patterns', { scopeName: 'source.ruby' }],
  ['empty patterns', { scopeName: 'source.ruby', patterns: [] }],
  ['no scopeName', { patterns: [{ match: 'a', name: 'keyword' }] }],
];

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  mock.mockClear();
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  mock.mockImplementation(real);
  warn.mockRestore();
  document.body.replaceChildren();
});

const warnings = (language: string): number => warn.mock.calls.filter((args: unknown[]) => String(args[0]).includes(`The ${language} grammar`)).length;

function add(source: string, language = 'bash'): { code: HTMLElement; node: Text } {
  const el = document.createElement('void-code');
  el.setAttribute('language', language);
  const code = document.createElement('code');
  const node = document.createTextNode(source);
  code.append(node);
  el.appendChild(document.createElement('pre')).append(code);
  document.body.append(el);
  return { code, node };
}
const tokens = (root: Element, kind: string): string[] => [...root.querySelectorAll(`.void-tok-${kind}`)].map((el) => el.textContent!);
/** Waits for what the load and compilation of a grammar lead to. Ends before the test's own limit, so that a failure names the check. */
const until = (check: () => void): Promise<void> => vi.waitFor(check, { timeout: 25_000 });
const turn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 2));

/** Adds lines one at a time, each in a turn of its own. */
async function grow(code: Element, node: Text, source: string, line: (i: number) => string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    source += `\n${line(i)}`;
    node.data = source;
    await turn();
    expect(code.textContent).toBe(source);
  }
  return source;
}

describe('the grammar of a heredoc that does not load', () => {
  it('is asked for once by an element, and again by the next', async () => {
    without('ruby', rejects);
    const start = 'ruby <<EOF\ndef a';
    const { code, node } = add(start);
    // Texts that come while it is loading, and after.
    const source = await grow(code, node, start, (i) => `def m${i}`);
    await until(() => expect(warnings('ruby')).toBe(1));
    await grow(code, node, source, (i) => `def n${i}`);
    expect(asked('ruby')).toBe(1);
    expect(warnings('ruby')).toBe(1);
    expect(tokens(code, 'function')).toEqual(['ruby']);
    expect(tokens(code, 'string').join('')).toContain('def n19');

    const next = add(start);
    await until(() => expect(warnings('ruby')).toBe(2));
    expect(asked('ruby')).toBe(2);
    // One that gets it colours the first as well, with its next text.
    mock.mockImplementation(real);
    const last = add(start);
    await until(() => expect(tokens(last.code, 'keyword')).toEqual(['def']));
    next.node.data = `${start}\ndef b`;
    await until(() => expect(tokens(next.code, 'keyword')).toEqual(['def', 'def']));
  });

  it('does not keep another from loading, at the same time or later', async () => {
    without('php', rejects);
    const start = 'php <<A\necho 1;\nA\npsql <<B\nSELECT 1\nB';
    const { code, node } = add(start);
    await until(() => expect(tokens(code, 'keyword')).toEqual(['SELECT']));
    await until(() => expect(warnings('php')).toBe(1));
    node.data = `${start}\ncat > a.go <<C\npackage main\nC`;
    await until(() => expect(tokens(code, 'keyword')).toEqual(['SELECT', 'package']));
    expect([asked('php'), asked('sql'), asked('go')]).toEqual([1, 1, 1]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('is asked for once by a diff, which reads two sides', async () => {
    without('elixir', rejects);
    const diff = document.createElement('void-diff');
    diff.setAttribute('language', 'sh');
    const hunk = diff.appendChild(document.createElement('void-diff-hunk'));
    const line = (text: string): void => void (hunk.appendChild(document.createElement('void-diff-line')).textContent = text);
    line('elixir <<EOF');
    line('def a');
    document.body.append(diff);
    await until(() => expect(warnings('elixir')).toBe(1));
    for (let i = 0; i < 10; i++) {
      line(`def m${i}`);
      await turn();
    }
    expect([asked('elixir'), warnings('elixir')]).toEqual([1, 1]);
    expect(tokens(diff, 'string')).toContain('def m9');
    expect(tokens(diff, 'function')).toEqual(['elixir']);
  });
});

it('the grammar of the block itself is asked for once, too', async () => {
  without('nix', rejects);
  const { code, node } = add('let a = 1;', 'nix');
  await until(() => expect(warnings('nix')).toBe(1));
  await grow(code, node, 'let a = 1;', (i) => `b${i} = 1;`);
  expect([asked('nix'), warnings('nix')]).toEqual([1, 1]);
  expect(code.children).toHaveLength(0);
});

describe('a module that holds no grammar is a failed load', () => {
  it.each(EMPTY)('%s', async (_, module) => {
    without('rust', () => Promise.resolve([module] as Grammars));
    const source = 'cat > a.rs <<EOF\nfn main() {}\nEOF\nls';
    const { language, lines } = await tokenize(source, { language: 'bash' });
    expect(language).toBe('bash');
    expect(lines[1]).toEqual([{ text: 'fn main() {}', kind: 'string' }]);
    expect(lines[3]).toEqual([{ text: 'ls', kind: 'function' }]);
    await expect(tokenize('fn main() {}', { language: 'rust' })).rejects.toThrow();

    const inner = add(source);
    const own = add('fn main() {}', 'rust');
    await until(() => expect(warnings('rust')).toBe(2));
    expect(tokens(inner.code, 'string')).toContain('fn main() {}');
    expect(own.code.innerHTML).toBe('fn main() {}');
  });
});

describe('while an element still has colours to come', () => {
  const colouring = (code: Element): unknown => (code.closest('void-code') as unknown as Record<symbol, unknown>)[COLOURING];

  it('says so until the last grammar of a heredoc has come', async () => {
    let come = (): void => {};
    const held = new Promise<void>((resolve) => (come = resolve));
    without('toml', () => held.then(() => real('toml')));
    const { code } = add('cat > a.toml <<EOF\na = true\nEOF');
    expect(colouring(code)).toBe(true);
    // Coloured as shell, with the body as a string.
    await until(() => expect(tokens(code, 'string').join()).toContain('a = true'));
    expect(colouring(code)).toBe(true);
    come();
    await until(() => expect(colouring(code)).toBe(false));
    expect(tokens(code, 'string').join()).not.toContain('a = true');
  });

  it('stops when the grammar does not load, or the element leaves the page', async () => {
    without('nix', rejects);
    const { code } = add('{ a = 1; }', 'nix');
    expect(colouring(code)).toBe(true);
    await until(() => expect(colouring(code)).toBe(false));

    without('php', () => new Promise(() => {}));
    const { code: gone } = add('<?php echo 1;', 'php');
    expect(colouring(gone)).toBe(true);
    const host = gone.closest('void-code')!;
    host.remove();
    expect(colouring(gone)).toBe(false);
  });
});
