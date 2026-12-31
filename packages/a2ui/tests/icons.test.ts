// @vitest-environment node
import { readFileSync, realpathSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_A2UI_ICONS } from '../src/icons.js';
import { sanitizeSvgPath } from '../src/security.js';
// @ts-expect-error a build script, without types
import { TABLER, iconPathsSource, tablerPath } from '../scripts/icons.mjs';

const read = (file: string) => readFileSync(`${process.cwd()}/${file}`, 'utf8');
const catalog = JSON.parse(
  readFileSync(`${realpathSync(`${process.cwd()}/node_modules/@a2ui/web_core`)}/src/v1_0/schemas/catalogs/basic/catalog.json`, 'utf8'),
);
const names: string[] = catalog.components.Icon.properties.name.oneOf[0].enum;

describe('default icons', () => {
  it('has one for every name of the A2UI 1.0 catalog, and no other', () => {
    expect(Object.keys(DEFAULT_A2UI_ICONS).sort()).toEqual([...names].sort());
  });

  it.each(names)('%s passes the check of svgPath', (name) => {
    expect(sanitizeSvgPath(DEFAULT_A2UI_ICONS[name])).toBe(DEFAULT_A2UI_ICONS[name]);
  });

  it('is what scripts/icons.mjs writes', () => {
    expect(read('src/icon-paths.ts')).toBe(iconPathsSource());
  });

  it('draws pause as two lines, centred', () => {
    expect(DEFAULT_A2UI_ICONS.pause).toBe('M9 5v14M15 5v14');
    expect(TABLER).not.toHaveProperty('pause');
  });

  it("ships Tabler's licence", () => {
    expect(read('THIRD-PARTY.txt')).toContain('Copyright (c) 2020-2026 Paweł Kuna');
    expect(JSON.parse(read('package.json')).files).toContain('THIRD-PARTY.txt');
  });

  it.each(['README.md', 'llms.txt', '../../docs/src/content/docs/guides/a2ui.mdx'])("%s: the examples are Tabler's", (file) => {
    const text = read(file);
    for (const icon of ['key', 'compass', 'external-link']) expect(text).toContain(tablerPath(icon));
  });
});
