import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createJavaScriptRegexEngine } from '@shikijs/engine-javascript';
import { describe, expect, it } from 'vitest';
import { HIGHLIGHT_LANGUAGES, loadGrammars } from '../src/languages.js';

const root = join(import.meta.dirname, '..');
const files = readdirSync(join(root, 'src/grammars')).map((f) => f.replace('.grammar.js', ''));

/** THIRD-PARTY.txt: the licence of each grammar. */
const licences = new Map<string, string>();
for (const [, names, licence] of readFileSync(join(root, 'THIRD-PARTY.txt'), 'utf8').matchAll(/^Grammars: (.+)\nSource: .+\nLicence: +(.+)$/gm)) {
  for (const name of names!.split(', ')) licences.set(name, licence!);
}

const PERMISSIVE = ['MIT', 'Apache-2.0', 'LicenseRef-TextMate-Bundle'];

describe('grammars', () => {
  it.each(files)('%s: its licence is listed, and allowed', (name) => {
    expect(PERMISSIVE).toContain(licences.get(name));
  });

  it('lists no licence of a grammar that is not shipped', () => {
    expect([...licences.keys()].sort()).toEqual([...files].sort());
  });

  it('every pattern works in the JavaScript engine', async () => {
    const engine = createJavaScriptRegexEngine();
    const failed: string[] = [];
    const visit = (value: unknown, name: string): void => {
      if (!value || typeof value !== 'object') return;
      for (const [key, inner] of Object.entries(value)) {
        // An `end` or `while` may name groups of its `begin`, which are filled in when it is used.
        if (typeof inner !== 'string') visit(inner, name);
        else if (key === 'match' || key === 'begin') {
          try {
            engine.createScanner([inner]);
          } catch (error) {
            failed.push(`${name}: ${inner.slice(0, 60)}: ${(error as Error).message}`);
          }
        }
      }
    };
    for (const language of HIGHLIGHT_LANGUAGES) for (const grammar of await loadGrammars(language)) visit(grammar, grammar.scopeName);
    expect([...new Set(failed)]).toEqual([]);
  }, 60_000);
});
