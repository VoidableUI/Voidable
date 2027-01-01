#!/usr/bin/env node
// SPDX-License-Identifier: MIT
//
// Token export (`pnpm build` in packages/theme, part of `mise run build`).
// Resolves every --void-* custom property for each shipped theme and skin,
// in both colour schemes, and writes to dist/:
//
//   dtcg/<theme>.<scheme>.tokens.json   Design Tokens Community Group format
//                                       (Format Module 2025.10), self-contained
//   dtcg/voidable.resolver.json         a resolver document naming those files
//   json/<theme>.<scheme>.json          { "--void-color-bg": "#000000", … }
//   knobs.json                          the knobs as data: ranges, defaults,
//                                       every theme's values, the builder URL
//   component-tokens.json               the component tokens, grouped by component: name,
//                                       default, what it styles; and the role tokens
//   names.js, names.d.ts                token, knob, theme and skin names
//   skin.js, skin.d.ts                  the skin expander (build/skins.js), for a skin of your own
//   knobs.js, knobs.d.ts                the knob data and link reader (build/knobs.js) with
//                                       parseKnobs/applyKnobs (build/knobs-runtime.js)
//   version.js, version.d.ts            the release and the oldest compatible one (build/version.js)
//
// The values are computed by build/css-eval.js, not by a browser, so the
// build needs nothing but Node. test/chromium.test.mjs proves they equal
// what Chromium computes from the same CSS.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILDER_URL, fontStacks, groups, knobs, skins } from '../build/knobs.js';
import { byComponent, readComponentTokens } from '../build/component-tokens.js';
import { PARTS, PROPERTIES, ROLES, STATES, scopes } from '../build/skins.js';
import { PAGE_SETTINGS, environment, readSkin, readSource, readTheme, resolve, resolverDocument, toDtcg, toFlat } from '../build/tokens.js';
import * as L from './lib.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'src');
const DIST = join(ROOT, 'dist');
const read = (f) => readFileSync(join(SRC, f), 'utf8');

/** Everything the export is computed from, read once. Shared with the tests. */
export function load() {
  const source = readSource({ primitives: read('primitives.css'), knobs: read('knobs.css'), tokens: read('tokens.css') });
  const list = (dir) => readdirSync(join(SRC, dir)).filter((f) => f.endsWith('.css')).sort();
  const themes = Object.fromEntries(list('themes').map((f) => [basename(f, '.css'), readTheme(read(`themes/${f}`))]));
  // "/* Dune — warm, rounded, comfortable." is the first line of every theme file.
  const themeDescriptions = Object.fromEntries(list('themes').map((f) => {
    const m = /^\/\*\s*\S+\s+—\s+([^\n]+?)\.?\s*$/m.exec(read(`themes/${f}`));
    if (!m) throw new Error(`themes/${f} must start with "/* Name — one line."`);
    return [basename(f, '.css'), m[1]];
  }));
  const skinTokens = Object.fromEntries(list('skins').map((f) => [basename(f, '.css'), readSkin(read(`skins/${f}`))]));
  const { tokens: componentTokens, problems } = readComponentTokens(L.tokenFiles(), { owners: L.tokenOwners(), runtime: [...L.runtimeProperties()], defined: [...L.declaredTokens()] });
  return { source, themes, themeDescriptions, skinTokens, componentTokens, problems };
}

/** The role tokens: the derived tokens named --void-<role>-<property>, with their defaults. */
export function roleTokens(source) {
  return Object.entries(source.derived)
    .filter(([name]) => new RegExp(`^--void-(${ROLES.join('|')})(-|$)`).test(name) && !/^--void-control-(height|least|padding|text)/.test(name))
    .map(([name, value]) => ({ name, role: /^--void-([a-z]+)/.exec(name)[1], default: value }));
}

/** What dist/knobs.json holds. The reference in @voidable/ui (cem/reference.js) reads it from here too. */
export function knobsData({ source, themes, themeDescriptions, skinTokens }) {
  return {
    builder: BUILDER_URL,
    groups,
    knobs: knobs.map((k) => ({ ...k, default: source.knobs[k.name] })),
    fontStacks,
    themes,
    themeDescriptions,
    skins: skins.filter((s) => s.id in skinTokens),
  };
}

/** Tokens grouped by component, with the fields that are published. */
export const componentTokensOf = (grouped) => Object.fromEntries(Object.entries(grouped).map(([c, list]) => [c, list.map(({ name, part, property, state, setting, default: d, description }) => ({ name, part, property, state, ...(setting ? { setting: true } : {}), default: d, description }))]));

/** What dist/component-tokens.json holds. */
export function componentTokensData({ source, componentTokens }) {
  return {
    $description: 'Component tokens of @voidable/theme: per-component override points, read from the CSS source. The theme never declares them; each defaults to a role or semantic token. Set one on :root, on a subtree or on an element.',
    grammar: { pattern: '--void-<component>-<part?>-<property>-<state?>', roles: ROLES, parts: PARTS, properties: PROPERTIES, states: STATES },
    roles: roleTokens(source),
    components: componentTokensOf(byComponent(componentTokens)),
  };
}

/** Every exported configuration: each theme, then each skin on the default knobs, in dark and light. */
export function configurations({ themes, skinTokens }) {
  const out = [];
  for (const scheme of ['dark', 'light']) {
    for (const [name, values] of Object.entries(themes)) out.push({ id: name, kind: 'theme', scheme, knobs: values, skin: {} });
    for (const [name, tokens] of Object.entries(skinTokens)) out.push({ id: name, kind: 'skin', scheme, knobs: {}, skin: tokens, skinName: name });
  }
  return out;
}

export function build() {
  const loaded = load();
  const { source, themes, skinTokens, componentTokens, problems } = loaded;
  if (problems.length) throw new Error(`component tokens:\n  ${problems.join('\n  ')}`);
  for (const f of ['dtcg', 'json', 'knobs.json', 'component-tokens.json', 'names.js', 'names.d.ts', 'skin.js', 'skin.d.ts', 'knobs.js', 'knobs.d.ts', 'version.js', 'version.d.ts']) rmSync(join(DIST, f), { recursive: true, force: true });
  mkdirSync(join(DIST, 'dtcg'), { recursive: true });
  mkdirSync(join(DIST, 'json'), { recursive: true });
  const json = (file, data) => writeFileSync(join(DIST, file), `${JSON.stringify(data, null, 2)}\n`);

  const files = [];
  let names = [];
  for (const cfg of configurations(loaded)) {
    const env = environment(source, cfg);
    const resolved = resolve(env);
    if (cfg.kind === 'theme') names = [...resolved.keys(), ...PAGE_SETTINGS];
    const stem = `${cfg.id}.${cfg.scheme}`;
    json(`dtcg/${stem}.tokens.json`, toDtcg(resolved, {
      description: `Voidable ${cfg.kind} "${cfg.id}", ${cfg.scheme} colour scheme: every token, resolved.`,
      extension: { [cfg.kind]: cfg.id, scheme: cfg.scheme },
    }, { componentTokens, env }));
    json(`json/${stem}.json`, toFlat(resolved));
    files.push({ context: `${cfg.id}-${cfg.scheme}`, file: `${stem}.tokens.json` });
  }
  json('dtcg/voidable.resolver.json', resolverDocument(files, 'void-dark'));

  json('knobs.json', knobsData(loaded));
  json('component-tokens.json', componentTokensData(loaded));
  const roles = roleTokens(source);

  const themeNames = Object.keys(themes);
  const componentNames = componentTokens.map((t) => t.name);
  const roleNames = roles.map((r) => r.name);
  const skinNames = Object.keys(skinTokens);
  const knobNames = knobs.map((k) => k.name);
  const arr = (list) => `[\n${list.map((n) => `  '${n}',`).join('\n')}\n]`;
  // The skin expander, published: build/ is not in the package, and a skin
  // written outside it needs the same expansion over the same list of scopes.
  writeFileSync(join(DIST, 'skin.js'), `// Generated by scripts/export-tokens.mjs from build/skins.js. Do not edit.
${readFileSync(join(DIST, '..', 'build', 'skins.js'), 'utf8')}
/** The scopes of this version of the theme, read from its tokens.css at build time. */
export const themeScopes = ${JSON.stringify(scopes(readFileSync(join(DIST, '..', 'src', 'tokens.css'), 'utf8')))};

/** A skin source (one rule of token assignments) written out for every scope of the theme. */
export const expandSkin = (css, name) => skinCss(readSkin(css, name), themeScopes);
`);
  writeFileSync(join(DIST, 'skin.d.ts'), `// Generated by scripts/export-tokens.mjs. Do not edit.
export interface Skin { name: string; declarations: [string, string][] }
export interface Scopes { page: string[]; surface: string[]; float: string; floatTokens: Record<string, string>; notice: string; noticeTokens: string[] }
/** Reads a skin source. Throws when it is anything but one rule of token assignments named for the skin. */
export function readSkin(css: string, expectedName?: string): Skin;
export function skinCss(skin: Skin, scope: Scopes): string;
export function scopes(tokensCss: string): Scopes;
export const themeScopes: Scopes;
/** A skin source (one rule of token assignments) written out for every scope of the theme. */
export function expandSkin(css: string, name?: string): string;
export const PROPERTIES: string[];
export const STATES: string[];
export const PARTS: string[];
export const ROLES: string[];
`);
  writeFileSync(join(DIST, 'knobs.js'), knobsModule(themeNames, skinNames));
  writeFileSync(join(DIST, 'knobs.d.ts'), KNOBS_DTS);
  copyFileSync(join(DIST, '..', 'build', 'version.js'), join(DIST, 'version.js'));
  writeFileSync(join(DIST, 'version.d.ts'), `// Generated by scripts/export-tokens.mjs. Do not edit.
/** The version of this release, for example \`1.2.3\`. \`0.0.0\` in a build that is not a release. */
export const version: string;
/** The oldest version whose documented API still works unchanged in this one: the last release with a breaking change. */
export const compatibleSince: string;
`);
  writeFileSync(join(DIST, 'names.js'), `// Generated by scripts/export-tokens.mjs from the theme's CSS. Do not edit.

/** Every custom property the theme defines. */
export const tokenNames = ${arr(names)};

/** The knobs: the inputs a theme sets. */
export const knobNames = ${arr(knobNames)};

/** The shipped themes: values of the data-void-theme attribute. */
export const themeNames = ${arr(themeNames)};

/** The shipped skins: values of the data-void-skin attribute. */
export const skinNames = ${arr(skinNames)};

/** The role tokens: what a kind of component is drawn with. A skin sets these first. */
export const roleTokenNames = ${arr(roleNames)};

/** The component tokens: per-component override points. Never declared by the theme; set one where you need it. */
export const componentTokenNames = ${arr(componentNames)};

/** The component tokens of each component. */
export const componentTokens = ${JSON.stringify(Object.fromEntries(Object.entries(byComponent(componentTokens)).map(([c, list]) => [c, list.map((t) => t.name)])), null, 2)};

/** \`var(--void-…)\` for a token name. */
export const cssVar = (name) => \`var(\${name})\`;
`);
  const union = (list) => list.map((n) => `'${n}'`).join(' | ') || 'never';
  writeFileSync(join(DIST, 'names.d.ts'), `// Generated by scripts/export-tokens.mjs from the theme's CSS. Do not edit.

/** Every custom property the theme defines. */
export type TokenName =
${names.map((n) => `  | '${n}'`).join('\n')};

/** The knobs: the inputs a theme sets. */
export type KnobName = ${union(knobNames)};

/** The shipped themes: values of the data-void-theme attribute. */
export type ThemeName = ${union(themeNames)};

/** The shipped skins: values of the data-void-skin attribute. */
export type SkinName = ${union(skinNames)};

/** The role tokens: what a kind of component is drawn with. */
export type RoleTokenName = ${union(roleNames)};

/** The component tokens: per-component override points. */
export type ComponentTokenName =
${componentNames.map((n) => `  | '${n}'`).join('\n')};

export declare const tokenNames: readonly TokenName[];
export declare const knobNames: readonly KnobName[];
export declare const themeNames: readonly ThemeName[];
export declare const skinNames: readonly SkinName[];
export declare const roleTokenNames: readonly RoleTokenName[];
export declare const componentTokenNames: readonly ComponentTokenName[];
export declare const componentTokens: Readonly<Record<string, readonly ComponentTokenName[]>>;

/** \`var(--void-…)\` for a token name. */
export declare function cssVar<T extends TokenName | ComponentTokenName>(name: T): \`var(\${T})\`;
`);
  return { files: files.length, tokens: names.length };
}

/**
 * `@voidable/theme/knobs.js`: build/knobs.js, the shipped theme and skin
 * names, and build/knobs-runtime.js, as one module with no imports.
 */
export function knobsModule(themeNames, skinNames) {
  const src = (f) => readFileSync(join(ROOT, 'build', f), 'utf8');
  const runtime = src('knobs-runtime.js').replace(/^import \{[^}]*\} from '\.\/knobs\.js';\n/m, '');
  if (/^import /m.test(runtime)) throw new Error('build/knobs-runtime.js may import only from ./knobs.js');
  return `// Generated by scripts/export-tokens.mjs from build/knobs.js and build/knobs-runtime.js. Do not edit.
${src('knobs.js')}
/** The shipped themes: values of the data-void-theme attribute. */
export const themeNames = Object.freeze(${JSON.stringify(themeNames)});

/** The shipped skins: values of the data-void-skin attribute. */
export const skinNames = Object.freeze(${JSON.stringify(skinNames)});

${runtime}
export const { parseKnobs, applyKnobs } = knobRuntime({ themes: themeNames, skins: skinNames });
`;
}

const KNOBS_DTS = `// Generated by scripts/export-tokens.mjs. Do not edit.
import type { KnobName, SkinName, ThemeName } from './names.js';

export interface Knob {
  name: KnobName;
  /** The builder link parameter: the name without --void-. */
  param: string;
  group: string;
  type: 'number' | 'dimension' | 'fontFamily';
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  /** Radius only: a value of \`from\` or more is the pill shape, written as \`value\`. */
  pill?: { from: number; value: number };
  label: string;
  description: string;
}

export const BUILDER_URL: string;
export const knobs: Knob[];
export const groups: { id: string; label: string }[];
export const fontStacks: Record<string, Record<string, { label: string; css: string }>>;
export const skins: { id: string; label: string; description: string }[];
export const themeNames: readonly ThemeName[];
export const skinNames: readonly SkinName[];

/** A font-family list of letters, digits, spaces, quotes, commas, hyphens and underscores only. */
export function isFontList(s: string): boolean;
/** One knob value as canonical CSS text, or undefined when it is not a value for that knob. Not clamped. */
export function parseKnob(knob: Knob, raw: unknown): string | undefined;
export function fontKey(name: string, css: string): string | undefined;
export function slug(s: string): string;
export function toParams(values: Record<string, string>, defaults: Record<string, string>, options?: { skin?: string; name?: string; view?: Record<string, string | undefined> }): URLSearchParams;
export function builderUrl(values: Record<string, string>, defaults: Record<string, string>, options?: { skin?: string; name?: string; view?: Record<string, string | undefined> }, base?: string): string;
export function fromParams(params: URLSearchParams | string, defaults: Record<string, string>, themes?: Record<string, Record<string, string>>): {
  values: Record<string, string>;
  theme?: string;
  skin?: string;
  name: string;
  view: { screen?: string; scheme?: string; device?: string };
};
export function themeCss(values: Record<string, string>, options?: { name?: string; skin?: string; comment?: string; skinCss?: string }): string;

/** What parseKnobs accepts: a builder link, its query, a URL, URLSearchParams, or an object. */
export type KnobInput =
  | string
  | URL
  | URLSearchParams
  | {
      theme?: string;
      skin?: string;
      /** Keyed by the link parameter (\`accent-hue\`) or the property (\`--void-accent-hue\`). */
      knobs?: Record<string, string | number>;
    }
  | null
  | undefined;

export interface RejectedKnob {
  /** The key as given: a link parameter, a knob name, or (input) for the whole input. */
  key: string;
  /** The value as given, as text, cut at 200 characters. */
  value: string;
  reason: string;
}

export interface ParsedKnobs {
  /** A theme that ships, or undefined. */
  theme: ThemeName | undefined;
  /** A skin that ships, or undefined. */
  skin: SkinName | undefined;
  /** Valid knobs only, by property name, as CSS text written by this module: clamped to the range, snapped to the step, with the unit. */
  knobs: Partial<Record<KnobName, string>>;
  /** Every entry that was dropped, with the reason. */
  rejected: RejectedKnob[];
}

/** Read untrusted theme configuration. Never throws and never passes raw CSS through. */
export function parseKnobs(input: KnobInput | unknown): ParsedKnobs;

/**
 * Set a configuration on an element: the knobs as inline --void-* properties,
 * data-void-theme (the name, or empty so the derived tokens recompute there)
 * and data-void-skin. It is validated again, so any KnobInput works. Applying
 * replaces what an earlier call set; an empty configuration removes the knobs
 * and both attributes. Returns the element.
 */
export function applyKnobs<E extends HTMLElement | SVGElement>(element: E, parsed: ParsedKnobs | KnobInput): E;
`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { files, tokens } = build();
  console.log(`@voidable/theme: ${tokens} tokens resolved for ${files} theme and scheme combinations`);
}
