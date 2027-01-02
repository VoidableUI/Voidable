import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { load as parseYaml } from 'js-yaml';
import { describe, expect, it } from 'vitest';
import { runAccessibilityCase, runAdapterCase, runExample, type A11yCase, type AdapterCase, type Example } from './harness.js';
import { failing, skipped } from './skips.js';

const dir = process.cwd() + '/tests/conformance/';
const load = <T>(file: string) => parseYaml(readFileSync(dir + 'vendor/core/' + file, 'utf8')) as T[];

export type Status = 'passed' | 'skipped' | 'failing';
interface Result {
  suite: string;
  case: string;
  status: Status;
  reason?: string;
}
const results: Result[] = [];

function register<T extends { name: string }>(suite: string, cases: T[], run: (c: T) => Promise<void>) {
  describe(suite, () => {
    for (const c of cases) {
      it(c.name, async () => {
        const skip = skipped[c.name];
        if (skip) {
          results.push({ suite, case: c.name, status: 'skipped', reason: skip });
          return;
        }
        const known = failing[c.name];
        let error: unknown;
        try {
          await run(c);
        } catch (err) {
          error = err;
        }
        if (known) {
          results.push({ suite, case: c.name, status: 'failing', reason: known });
          expect(error, `"${c.name}" is in skips.ts as failing, but it passes: remove the entry`).toBeDefined();
          return;
        }
        if (error) throw error;
        results.push({ suite, case: c.name, status: 'passed' });
      });
    }
  });
}

const adapter = load<AdapterCase>('adapter_conformance.yaml');
const accessibility = load<A11yCase>('accessibility.yaml');

register('core/adapter_conformance.yaml', adapter, runAdapterCase);
register('core/accessibility.yaml', accessibility, runAccessibilityCase);

const examples = readdirSync(dir + 'vendor/examples')
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => ({ name: f, ...(JSON.parse(readFileSync(dir + 'vendor/examples/' + f, 'utf8')) as Omit<Example, 'name'>) }));
register('catalogs/basic/v1/examples', examples, runExample);

describe('skips.ts', () => {
  it('names only cases of the suite', () => {
    const names = new Set([...adapter, ...accessibility].map((c) => c.name));
    for (const name of [...Object.keys(skipped), ...Object.keys(failing)]) expect(names.has(name), name).toBe(true);
  });
});

describe('results.json', () => {
  // The last test of the file: the others have recorded their results by now.
  it('is what this run found (UPDATE_CONFORMANCE=1 writes it)', () => {
    const sorted = [...results].sort((a, b) => (a.suite + a.case).localeCompare(b.suite + b.case));
    const text = JSON.stringify(sorted, null, 2) + '\n';
    if (process.env.UPDATE_CONFORMANCE === '1') writeFileSync(dir + 'results.json', text);
    expect(readFileSync(dir + 'results.json', 'utf8'), 'tests/conformance/results.json is stale: run the tests with UPDATE_CONFORMANCE=1').toBe(text);
  });
});
