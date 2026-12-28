import { describe, expect, it } from 'vitest';
import { leadOf } from '../src/lead.js';
import { LineTokenizer, loadTokenizer, type HighlightLanguage } from '../src/tokenize.js';

/** The kinds of a hunk's tokens, read after its lead. */
async function kinds(language: HighlightLanguage, source: string, fileName?: string): Promise<string[]> {
  const work = new LineTokenizer(await loadTokenizer(language), leadOf(language, source, fileName));
  work.set(source);
  await work.finish();
  expect(work.lines.map((line) => line.map((t) => t.text).join('')).join('\n')).toBe(source);
  return work.lines.flat().filter((t) => t.kind).map((t) => `${t.kind}:${t.text.trim()}`);
}

describe('what a hunk starts in', () => {
  it('a block comment that it ends', async () => {
    const found = await kinds('typescript', ' * for each item\n * return\n */\nconst a = 1;');
    expect(found[0]).toBe('comment:* for each item');
    expect(found).toContain('comment:*/');
    expect(found).toContain('keyword:const');
    expect(await kinds('css', '   old */\n.a { color: red; }')).toContain('comment:old */');
  });

  it('not a comment for the end mark of a path, or a comment it begins', () => {
    for (const source of ["glob('**/*.ts');", "glob('src/**/');", '/* a */', 'a();\n/* a\n b */', 'a * b']) {
      expect(leadOf('typescript', source), source).toBe('');
    }
    expect(leadOf('python', 'a */')).toBe('');
  });

  it('PHP, unless its tag is still to come or the file is a template', async () => {
    expect(await kinds('php', 'return "a"; // c')).toEqual(expect.arrayContaining(['keyword:return', 'string:"a"', 'comment:// c']));
    expect(leadOf('php', '?>\n<p>')).toBe('<?php ');
    expect(leadOf('php', '<?php\nreturn 1;')).toBe('');
    expect(leadOf('php', '<p>{{ $name }}</p>', 'views/a.blade.php')).toBe('');
  });

  it('the object of a JSON key, and the objects around it', async () => {
    const found = await kinds('json', '  "a": "b",\n  "c": 1\n},\n"d": {\n  "e": true');
    expect(found).toEqual(expect.arrayContaining(['type:"a"', 'string:"b"', 'type:"c"', 'type:"d"', 'type:"e"']));
    expect(leadOf('json', '"a",\n"b"')).toBe('');
  });

  it('the rule of a CSS declaration', async () => {
    expect(await kinds('css', '  color: red;\n  margin: 0;')).toContain('type:color');
    expect(await kinds('css', '  color: red;\n}\n\n.b {\n  margin: 0;')).toEqual(expect.arrayContaining(['type:color', 'type:margin']));
    expect(leadOf('css', '.a {\n  color: red;')).toBe('');
    expect(leadOf('css', '.a:hover,\n.b')).toBe('');
  });

  it('nothing for a whole file', () => {
    expect(leadOf('json', '{"a": 1}')).toBe('');
  });
});
