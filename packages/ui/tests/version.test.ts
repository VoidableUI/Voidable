import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as entry from '../src/version.js';

describe('@voidable/ui/version', () => {
  it('exports the two placeholders in a checkout that is not a release', () => {
    expect({ ...entry }).toEqual({ version: '0.0.0', compatibleSince: '0.0.0' });
  });

  it('is imported by no other module, so no page pays for it unasked', () => {
    const src = resolve(__dirname, '../src');
    const importers = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts'))
      .filter((file) => /['"](?:\.\.?\/)+version(?:\.js)?['"]/.test(readFileSync(resolve(src, file), 'utf8')));
    expect(importers).toEqual([]);
  });
});
