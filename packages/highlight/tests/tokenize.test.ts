import { describe, expect, it } from 'vitest';
import { detectLanguage, HIGHLIGHT_LANGUAGES, LineTokenizer, resolveLanguage, tokenize, type HighlightLanguage, type Tokenizer } from '../src/tokenize.js';

/** `kind:text` of every token that has a kind. */
const kinds = async (source: string, language: string): Promise<string[]> =>
  (await tokenize(source, { language })).lines.flat().filter((t) => t.kind).map((t) => `${t.kind}:${t.text.trim()}`);

const SAMPLES: Record<HighlightLanguage, [source: string, ...expected: string[]]> = {
  bash: ['# hi\nif [ -f "$1" ]; then echo "a"; fi', 'comment:# hi', 'keyword:if', 'function:echo', 'string:"a"'],
  sh: ['for f in *; do rm "$f"; done', 'keyword:for', 'function:rm'],
  zsh: ['local x=1 # c', 'keyword:local', 'comment:# c'],
  fish: ['function hi\n  echo "a" # c\nend', 'keyword:function', 'string:"a"', 'comment:# c', 'keyword:end'],
  python: ['def f(x):\n    return "a" + 1  # c', 'keyword:def', 'function:f', 'string:"a"', 'number:1', 'comment:# c'],
  go: ['func main() { x := "a" } // c', 'keyword:func', 'function:main', 'string:"a"', 'comment:// c'],
  rust: ['fn main() { let x = 1; } // c', 'keyword:fn', 'function:main', 'number:1', 'comment:// c'],
  typescript: ['const x: Foo = "a"; // c', 'keyword:const', 'type:Foo', 'string:"a"', 'comment:// c'],
  tsx: ['const x = <div id="a">b</div>;', 'keyword:const', 'keyword:div', 'type:id', 'string:"a"'],
  javascript: ['function f() { return 1; }', 'keyword:function', 'function:f', 'number:1'],
  json: ['{"a": [1, "b", true]}', 'type:"a"', 'number:1', 'string:"b"', 'number:true'],
  yaml: ['a: "b" # c', 'type:a', 'string:"b"', 'comment:# c'],
  toml: ['[a]\nb = "c" # d', 'string:"c"', 'comment:# d'],
  html: ['<!-- c --><p class="a">b</p><script>const x = 1</script>', 'comment:<!-- c -->', 'keyword:p', 'type:class', 'string:"a"', 'keyword:const'],
  css: ['.a { color: red; margin: 1px } /* c */', 'type:color', 'number:1px', 'comment:/* c */'],
  sql: ["SELECT a FROM b WHERE c = 'd' -- e", 'keyword:SELECT', "string:'d'", 'comment:-- e'],
  dockerfile: ['# c\nFROM node:24\nRUN echo "a"', 'comment:# c', 'keyword:FROM', 'keyword:RUN', 'string:"a"'],
  diff: ['@@ -1 +1 @@\n-a\n+b', 'deleted:-a', 'inserted:+b'],
  markdown: ['# Title\n\nSome `code`.', 'string:`code`'],
  protobuf: ['message A { string b = 1; } // c', 'keyword:message', 'number:1', 'comment:// c'],
  elixir: ['def f(x), do: "a" # c', 'keyword:def', 'function:f', 'string:"a"', 'comment:# c'],
  ruby: ['def f\n  puts "a" # c\nend', 'keyword:def', 'function:f', 'string:"a"', 'comment:# c'],
  php: ['<?php function f() { return "a"; } // c', 'keyword:function', 'function:f', 'string:"a"', 'comment:// c'],
  nix: ['{ a = "b"; } # c', 'string:"b"', 'comment:# c'],
};

describe('tokenize', () => {
  it.each(HIGHLIGHT_LANGUAGES)('%s: tells the parts apart and loses no character', async (language) => {
    const [source, ...expected] = SAMPLES[language];
    const found = await kinds(source, language);
    for (const one of expected) expect(found).toContain(one);
    const { lines } = await tokenize(source, { language });
    expect(lines.map((line) => line.map((t) => t.text).join('')).join('\n')).toBe(source);
  });

  it('leaves the names inside a string in the colour of the text', async () => {
    const { lines } = await tokenize('echo "a $HOME b"', { language: 'bash' });
    expect(lines[0]!.find((t) => t.text.includes('HOME'))?.kind).toBeNull();
  });

  it('tries a line again while a slow machine compiles the patterns, but not for ever', () => {
    /** The lines done and the calls made with a grammar that runs out of time for its first `slow` calls. */
    const run = (slow: number, source: string): [lines: number, calls: number] => {
      let calls = 0;
      const tokenizeLine2 = () => ({ tokens: new Uint32Array([0, 1 << 15]), ruleStack: null, stoppedEarly: ++calls <= slow });
      const work = new LineTokenizer({ grammar: { tokenizeLine2 }, initial: null, kinds: [null, 'keyword'] } as unknown as Tokenizer);
      work.set(source);
      while (!work.run(1000)) { /* until every line is done */ }
      return [work.lines.length, calls];
    };
    expect(run(0, 'a\nb')).toEqual([2, 2]);
    expect(run(5, 'a\nb')).toEqual([2, 7]);
    // Never in time: 12 more tries for the language, then one for each line.
    expect(run(Infinity, 'a\nb\nc')).toEqual([3, 15]);
  });

  it('carries what is open from one line to the next', async () => {
    const { lines } = await tokenize('/* a\nb */ x', { language: 'css' });
    expect(lines[1]![0]).toEqual({ text: 'b */', kind: 'comment' });
  });

  it('looks the same whichever languages were loaded before', async () => {
    const alone = await tokenize('```python\ndef f(): pass\n```', { language: 'markdown' });
    await tokenize('def f(): pass', { language: 'python' });
    expect((await tokenize('```python\ndef f(): pass\n```', { language: 'markdown' })).lines).toEqual(alone.lines);
  });

  it('gives plain text for an unknown language, without guessing from the content', async () => {
    for (const options of [{ language: 'klingon' }, {}, { fileName: 'notes' }]) {
      expect(await tokenize('def f():\n\n  pass', options)).toEqual({
        language: null,
        lines: [[{ text: 'def f():', kind: null }], [], [{ text: '  pass', kind: null }]],
      });
    }
    // A name the author gave is final: the #! line does not overrule it.
    expect((await tokenize('#!/bin/sh', { language: 'klingon' })).language).toBeNull();
  });

  it('leaves a source over the limit, and a very long line, plain', async () => {
    expect((await tokenize('const a = 1', { language: 'js', maxChars: 5 })).language).toBeNull();
    const { lines } = await tokenize(`const a = 1\nvar x="${'y'.repeat(3000)}"\nconst b = 2`, { language: 'js' });
    expect(lines.map((line) => line.length > 1)).toEqual([true, false, true]);
  });
});

describe('detectLanguage', () => {
  it.each([
    ['#!/bin/bash', 'bash'],
    ['#!/bin/sh -e', 'sh'],
    ['#! /usr/bin/zsh', 'zsh'],
    ['#!/usr/bin/env fish', 'fish'],
    ['#!/usr/bin/env python3', 'python'],
    ['#!/usr/local/bin/python3.12', 'python'],
    ['#!/usr/bin/env -S uv run --script', 'python'],
    ['#!/usr/bin/env -S FOO=1 node --test', 'javascript'],
    ['#!/usr/bin/env ruby\r', 'ruby'],
    ['#!/usr/bin/env nix-shell\n#! nix-shell -i python3 -p python3', 'python'],
    ['#!/usr/bin/awk -f', null],
    ['#!/usr/bin/env', null],
    ['#!', null],
    [' #!/bin/bash', null],
    ['echo\n#!/bin/bash', null],
  ])('%j is %s', (source, language) => {
    expect(detectLanguage(source)).toBe(language);
  });

  it.each([
    ['src/app.py', 'python'],
    ['C:\\work\\Main.TS', 'typescript'],
    ['Dockerfile', 'dockerfile'],
    ['Dockerfile.dev', 'dockerfile'],
    ['.zshrc', 'zsh'],
    [' config.fish ', 'fish'],
    ['Gemfile', 'ruby'],
    ['a.constructor', null],
    ['README', null],
    ['Python', null],
    ['', null],
  ])('a file named %j is %s', (name, language) => {
    expect(detectLanguage('', name)).toBe(language);
  });

  it('takes the #! line over the name', () => {
    expect(detectLanguage('#!/usr/bin/env python3', 'run.sh')).toBe('python');
    expect(detectLanguage('#!/opt/thing', 'run.sh')).toBe('sh');
  });

  it('knows the usual short names', () => {
    expect(['py', 'JS', 'yml', 'proto', 'docker', 'golang', 'toString'].map(resolveLanguage)).toEqual([
      'python', 'javascript', 'yaml', 'protobuf', 'dockerfile', 'go', null,
    ]);
  });
});
