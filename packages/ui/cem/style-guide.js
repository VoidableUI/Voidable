// SPDX-License-Identifier: MIT
//
// The style guide's rules, as data and as Markdown. Their one source is
// tools/voidable/.../supplement/style-guide.json, which the `voidable` tool
// embeds for its skill and for design-check. The docs site (the Style guide
// page and /llms.txt) and cem/reference.js (the package's llms.txt) read it here.
import { readFileSync } from 'node:fs';

const FILE = new URL('../../../tools/voidable/internal/infra/embedded/data/supplement/style-guide.json', import.meta.url);

/** `{ url, advice, groups: [{ id, title, rules: [{ id, rule, more, link }] }] }` */
export const loadStyleGuide = (file = FILE) => JSON.parse(readFileSync(file, 'utf8'));

/** That the rules are advice, then the rules as one Markdown list per group. */
export const styleGuideMarkdown = (guide) =>
  [guide.advice, ...guide.groups.map((g) => [`**${g.title}**`, '', ...g.rules.map((r) => `- ${[r.rule, r.more].filter(Boolean).join(' ')}`)].join('\n'))].join('\n\n');
