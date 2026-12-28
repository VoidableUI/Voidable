// SPDX-License-Identifier: MIT
import type { IRawTheme } from '@shikijs/vscode-textmate';

/**
 * What a piece of code is. Each has a class, `void-tok-<kind>`, that styles.css colours with a token of the theme.
 * Text of no kind has none and keeps the colour of the code.
 */
export type HighlightKind =
  | 'keyword'
  | 'string'
  | 'comment'
  | 'number'
  | 'function'
  | 'type'
  | 'operator'
  | 'punctuation'
  | 'inserted'
  | 'deleted';

/** The scopes of the grammars that mean each kind. The longest match wins, and an inner scope over an outer one. */
const SCOPES: Record<HighlightKind | 'plain', readonly string[]> = {
  // Code inside a string, and names: the colour of the text.
  plain: [
    'variable',
    'meta.embedded',
    'meta.interpolation',
    'meta.template.expression',
    'punctuation.definition.variable',
    'source.ruby.embedded',
    'source.elixir.embedded',
    'constant.other.database-name',
    'constant.other.table-name',
  ],
  keyword: [
    'keyword',
    'storage',
    'variable.language',
    'entity.name.tag',
    'markup.heading',
    'keyword.operator.expression',
    'keyword.operator.new',
    'keyword.operator.word',
    'keyword.operator.logical.python',
    'punctuation.definition.heading',
  ],
  string: [
    'string',
    'constant.character',
    'constant.other.symbol',
    'punctuation.definition.string',
    'constant.language.symbol',
    'punctuation.definition.constant.hashkey',
    'punctuation.definition.constant.ruby',
    'punctuation.definition.constant.elixir',
    'punctuation.definition.raw',
    'markup.inline.raw',
    'markup.underline.link',
  ],
  comment: ['comment', 'punctuation.definition.comment', 'markup.quote', 'meta.diff.header'],
  number: [
    'constant',
    'constant.character.entity',
    'keyword.other.unit',
    'punctuation.definition.constant',
    'punctuation.definition.entity.html',
    'storage.type.number',
    'support.constant',
  ],
  function: [
    'entity.name.function',
    'entity.name.command',
    'meta.function-call.generic',
    'support.function',
    'support.macro',
    'variable.function',
  ],
  type: [
    'entity.name.type',
    'entity.name.class',
    'entity.name.namespace',
    'entity.name.tag.yaml',
    'entity.other.attribute-name',
    'entity.other.inherited-class',
    'support.class',
    'support.type',
    'punctuation.support.type',
    'variable.other.key.toml',
    'meta.diff.range',
  ],
  operator: ['keyword.operator'],
  punctuation: ['punctuation', 'meta.brace', 'meta.delimiter'],
  inserted: ['markup.inserted', 'punctuation.definition.inserted'],
  deleted: ['markup.deleted', 'punctuation.definition.deleted'],
};

const names = Object.keys(SCOPES) as (keyof typeof SCOPES)[];

/** The tokenizer only knows colours, so each kind goes in as one, `#000001` onwards. */
const color = (index: number): string => `#${(index + 1).toString(16).padStart(6, '0')}`;

export const theme: IRawTheme = {
  name: 'void',
  settings: [
    { settings: { foreground: color(0), background: '#FFFFFF' } },
    ...names.map((name, i) => ({ scope: [...SCOPES[name]], settings: { foreground: color(i) } })),
  ],
};

/** The kind for each colour id of the tokenizer. */
export function kindsOf(colorMap: readonly string[]): (HighlightKind | null)[] {
  return colorMap.map((value) => {
    const name = value ? names[parseInt(value.slice(1), 16) - 1] : undefined;
    return !name || name === 'plain' ? null : name;
  });
}
