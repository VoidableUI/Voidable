#!/usr/bin/env node
// Generates packages/ui/src/emoji-catalog.data.ts, the packed emoji catalog behind `@voidable/ui/emoji-data`,
// from the official Unicode `emoji-test.txt` and the CLDR English annotations. No dependencies.
//
//   node packages/ui/scripts/generate-emoji-data.mjs                      # downloads the latest data
//   node packages/ui/scripts/generate-emoji-data.mjs --emoji-test emoji-test.txt --cldr-en en.xml \
//        --cldr-en-derived en-derived.xml                                  # local files
//
// Every fully-qualified emoji of the nine Unicode groups is included, in the order of `emoji-test.txt`; nothing
// is filtered. Skin-tone variants are not separate entries: an entry whose five single-tone variants exist is
// marked toneable, and `applySkinTone` builds the variant. The output is committed, so the build never fetches.

import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const DEFAULTS = {
  'emoji-test': 'https://unicode.org/Public/emoji/latest/emoji-test.txt',
  'cldr-en': 'https://raw.githubusercontent.com/unicode-org/cldr/main/common/annotations/en.xml',
  'cldr-en-derived': 'https://raw.githubusercontent.com/unicode-org/cldr/main/common/annotationsDerived/en.xml',
  out: resolve(here, '../src/emoji-catalog.data.ts'),
};

const GROUPS = {
  'Smileys & Emotion': 'smileys',
  'People & Body': 'people',
  'Animals & Nature': 'animals',
  'Food & Drink': 'food',
  'Travel & Places': 'travel',
  Activities: 'activities',
  Objects: 'objects',
  Symbols: 'symbols',
  Flags: 'flags',
};
const SKIPPED_GROUPS = new Set(['Component']);

const TONES = [0x1f3fb, 0x1f3fc, 0x1f3fd, 0x1f3fe, 0x1f3ff];
const LIGHT = String.fromCodePoint(TONES[0]);
const FE0F = 0xfe0f;
// Separators of the packed format; the generator fails if any appears in the data.
const RECORD = '~';
const FIELD = '|';
const KEYWORD = ',';

function parseArgs(argv) {
  const args = { ...DEFAULTS };
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([a-z-]+)(?:=(.*))?$/.exec(argv[i]);
    if (!m || !(m[1] in DEFAULTS)) throw new Error(`Unknown argument ${argv[i]}`);
    args[m[1]] = m[2] ?? argv[++i];
  }
  return args;
}

async function load(source) {
  if (/^https?:\/\//.test(source)) {
    const res = await fetch(source);
    if (!res.ok) throw new Error(`${source}: HTTP ${res.status}`);
    return res.text();
  }
  return readFile(source, 'utf8');
}

const unescapeXml = (s) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

/** CLDR annotations: cp → { tts, keywords }. Comments are removed first (en.xml has commented-out entries). */
function parseCldr(xml, into) {
  const body = xml.replace(/<!--[\s\S]*?-->/g, '');
  const re = /<annotation cp="([^"]+)"( type="tts")?>([^<]*)<\/annotation>/g;
  for (let m; (m = re.exec(body)); ) {
    const cp = unescapeXml(m[1]);
    const rec = into.get(cp) ?? {};
    const text = unescapeXml(m[3]).trim();
    if (m[2]) rec.tts ??= text;
    else rec.keywords ??= text.split('|').map((k) => k.trim()).filter(Boolean);
    into.set(cp, rec);
  }
  return into;
}

function parseEmojiTest(text) {
  const rows = [];
  let group = '';
  let version = '';
  for (const line of text.split('\n')) {
    const g = /^# group: (.+)$/.exec(line);
    if (g) {
      group = g[1].trim();
      continue;
    }
    const v = /^# Version: (.+)$/.exec(line);
    if (v) version = v[1].trim();
    const m = /^([0-9A-F ]+);\s*([a-z-]+)\s*#\s*\S+\s+E[\d.]+\s+(.+)$/.exec(line);
    if (!m) continue;
    const cps = m[1].trim().split(/\s+/).map((h) => parseInt(h, 16));
    rows.push({ cps, status: m[2], name: m[3].trim(), group });
  }
  return { rows, version };
}

const str = (cps) => String.fromCodePoint(...cps);
const isTone = (cp) => cp >= 0x1f3fb && cp <= 0x1f3ff;

/** Every way of removing the tone modifiers of a toned sequence: each one is dropped or becomes U+FE0F. */
function baseCandidates(cps) {
  let out = [[]];
  for (const cp of cps) {
    if (!isTone(cp)) out = out.map((c) => [...c, cp]);
    else out = out.flatMap((c) => [c, [...c, FE0F]]);
  }
  return out;
}

/** The simple rule `applySkinTone` uses when no template is stored: the tone goes after the first code point. */
function simpleToned(base, tone) {
  const cps = [...base].map((c) => c.codePointAt(0));
  const rest = cps.slice(1);
  if (rest[0] === FE0F) rest.shift();
  return str([cps[0], tone, ...rest]);
}

function build({ rows, version }, cldr) {
  const fully = new Set(rows.filter((r) => r.status === 'fully-qualified').map((r) => str(r.cps)));
  const groupsSeen = new Set();
  const bases = [];
  const byEmoji = new Map();
  for (const r of rows) {
    if (r.status !== 'fully-qualified' || SKIPPED_GROUPS.has(r.group)) continue;
    const category = GROUPS[r.group];
    if (!category) throw new Error(`Unknown Unicode group "${r.group}": map it in GROUPS`);
    groupsSeen.add(r.group);
    if (r.cps.some(isTone)) continue;
    const entry = { emoji: str(r.cps), name: r.name, category, toned: null };
    bases.push(entry);
    byEmoji.set(entry.emoji, entry);
  }
  for (const g of Object.keys(GROUPS)) if (!groupsSeen.has(g)) throw new Error(`Group "${g}" missing from emoji-test.txt`);

  // Single-tone variants: every modifier in the sequence is the same tone.
  const tonedOf = new Map(); // base emoji -> Map(tone -> toned string)
  for (const r of rows) {
    if (r.status !== 'fully-qualified' || SKIPPED_GROUPS.has(r.group)) continue;
    const mods = r.cps.filter(isTone);
    if (!mods.length || new Set(mods).size !== 1) continue;
    const matches = baseCandidates(r.cps).map(str).filter((s) => byEmoji.has(s));
    if (matches.length !== 1) throw new Error(`Cannot find the base of ${str(r.cps)} (${r.name}): ${matches.length} candidates`);
    const per = tonedOf.get(matches[0]) ?? new Map();
    if (per.has(mods[0])) throw new Error(`${matches[0]} has two variants for one tone`);
    per.set(mods[0], str(r.cps));
    tonedOf.set(matches[0], per);
  }
  let simple = 0;
  let templated = 0;
  for (const [emoji, per] of tonedOf) {
    if (per.size !== TONES.length) continue; // not every tone exists: not toneable
    const light = per.get(TONES[0]);
    for (const t of TONES) {
      const want = per.get(t);
      if (light.split(LIGHT).join(String.fromCodePoint(t)) !== want) throw new Error(`Variants of ${emoji} differ in more than the tone`);
      if (!fully.has(want)) throw new Error(`${want} is not fully-qualified`);
    }
    const entry = byEmoji.get(emoji);
    if (TONES.every((t) => simpleToned(emoji, t) === per.get(t))) {
      entry.toned = '1';
      simple++;
    } else {
      entry.toned = light;
      templated++;
    }
  }

  const lookup = (emoji) => cldr.get(emoji) ?? cldr.get(emoji.replace(/\uFE0F/g, ''));
  const byCategory = new Map(Object.values(GROUPS).map((c) => [c, []]));
  const bad = new RegExp(`[${RECORD}${FIELD}\\n]`);
  for (const e of bases) {
    const ann = lookup(e.emoji);
    const label = ann?.tts ?? e.name;
    const lower = label.toLowerCase();
    const keywords = [...new Set((ann?.keywords ?? []).map((k) => k.toLowerCase()))].filter((k) => !lower.includes(k));
    for (const piece of [label, ...keywords]) {
      if (bad.test(piece) || (piece !== label && piece.includes(KEYWORD))) throw new Error(`Separator character in "${piece}" (${e.emoji})`);
    }
    if (/[~|\n]/.test(e.emoji)) throw new Error(`Separator character in ${e.emoji}`);
    const fields = [e.emoji, label, keywords.join(KEYWORD), e.toned ?? ''];
    while (fields.length > 2 && fields[fields.length - 1] === '') fields.pop();
    byCategory.get(e.category).push(fields.join(FIELD));
  }
  return { version, byCategory, count: bases.length, simple, templated };
}

function render({ version, byCategory, count }) {
  const lines = [
    '// Generated by packages/ui/scripts/generate-emoji-data.mjs from the Unicode emoji-test.txt and the CLDR English',
    '// annotations (Unicode License v3). Do not edit by hand: run the script to regenerate.',
    '//',
    `// Unicode Emoji ${version}: ${count} fully-qualified emojis. Per category, records are separated by "${RECORD}" and`,
    `// fields by "${FIELD}": emoji, CLDR short name, CLDR keywords not already in the name (separated by "${KEYWORD}"), and`,
    '// the skin tone: absent (no tones), "1" (the tone follows the first code point, replacing U+FE0F) or a template',
    '// holding U+1F3FB wherever the tone goes.',
    '',
    `export const EMOJI_VERSION = ${JSON.stringify(version)};`,
    '',
    'export const PACKED: Readonly<Record<string, string>> = {',
  ];
  for (const [cat, records] of byCategory) lines.push(`  ${cat}: ${JSON.stringify(records.join(RECORD))},`);
  lines.push('};', '');
  return lines.join('\n');
}

const args = parseArgs(process.argv.slice(2));
const [testText, cldrText, derivedText] = await Promise.all([
  load(args['emoji-test']),
  load(args['cldr-en']),
  load(args['cldr-en-derived']),
]);
// Base annotations win over derived ones.
const cldr = parseCldr(derivedText, parseCldr(cldrText, new Map()));
const result = build(parseEmojiTest(testText), cldr);
await writeFile(args.out, render(result));
console.log(
  `Wrote ${args.out}: Unicode Emoji ${result.version}, ${result.count} emojis ` +
    `(${[...result.byCategory].map(([c, r]) => `${c} ${r.length}`).join(', ')}); ` +
    `${result.simple + result.templated} toneable (${result.templated} by template)`,
);
