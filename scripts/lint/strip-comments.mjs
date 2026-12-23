// SPDX-License-Identifier: MIT
//
// Source without its comments, for lints that look for text in code. It parses with the TypeScript compiler,
// because a regular expression cannot tell a comment from a string: the slash and star in accept="*/*" or
// 'image/*' open no comment, but a pattern would drop everything up to the end of the next one.
import { createRequire } from 'node:module';

// The root package has no typescript of its own; the core package does.
const ts = createRequire(new URL('../../packages/ui/package.json', import.meta.url))('typescript');

/** `file` gives the language by its extension (.ts, .tsx, .js, .jsx). */
export function stripComments(source, file) {
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  if (parsed.parseDiagnostics?.length) {
    const { start, messageText } = parsed.parseDiagnostics[0];
    const { line } = parsed.getLineAndCharacterOfPosition(start);
    throw new Error(`${file}:${line + 1}: ${ts.flattenDiagnosticMessageText(messageText, ' ')}`);
  }
  return ts.createPrinter({ removeComments: true }).printFile(parsed);
}
