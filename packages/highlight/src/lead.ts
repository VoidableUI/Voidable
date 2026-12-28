// SPDX-License-Identifier: MIT
import type { HighlightLanguage } from './languages.js';

/** Languages with block comments between these marks. */
const BLOCK_COMMENTS: readonly HighlightLanguage[] = [
  'css',
  'go',
  'javascript',
  'php',
  'protobuf',
  'rust',
  'sql',
  'tsx',
  'typescript',
];

/** The first of these marks in the text. */
const first = (source: string, marks: RegExp): string | undefined => marks.exec(source)?.[0];

/**
 * A hunk starts in the middle of a file. Where its own text shows what it starts in (it ends a comment or a block
 * that it did not begin), this is the code to read before it; otherwise nothing.
 */
export function leadOf(language: HighlightLanguage, source: string, fileName = ''): string {
  let lead = '';
  if (language === 'php') {
    // PHP is only PHP after its opening tag. A Blade template is HTML until it says otherwise.
    if (!/\.blade\.php$/i.test(fileName) && !first(source, /<\?|\?>/)?.startsWith('<')) lead = '<?php ';
  } else if (language === 'json') {
    // A key needs its object, and so do those of the objects around it.
    if (/^\s*"(?:[^"\\]|\\.)*"\s*:/.test(source)) lead = '{"":'.repeat(8) + '{';
  } else if (language === 'css') {
    const brace = first(source, /[{}]/);
    if (brace === '}' || (!brace && /^\s*[\w-]+\s*:.*;/m.test(source))) lead = 'a{';
  }
  if (BLOCK_COMMENTS.includes(language)) {
    // The line that ends the comment ends with the mark: the text `**\/` of a path does not.
    const line = source.split('\n').find((one) => /\/\*|\*\//.test(one));
    if (line && !line.includes('/*') && line.trimEnd().endsWith('*/')) lead += '/*';
  }
  return lead;
}
