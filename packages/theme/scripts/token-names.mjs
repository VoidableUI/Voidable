// Prints every --void-* property that exists, as JSON, for the `voidable`
// tool (tools/voidable, `mise run build:manifest` embeds the output):
//   tokens   what an application may set: knobs, semantic, role and component
//            tokens, and anything else the theme declares or reads;
//   runtime  what only a component sets, from TypeScript.
import path from 'node:path';
import * as L from './lib.mjs';

const css = ['', 'app-shell', 'components', 'media', 'narrow', 'patterns']
  .flatMap((dir) => L.listCss(dir))
  .map((file) => L.stripComments(L.read(path.join(L.SRC, file))));
const declared = L.declaredTokens();
const runtime = new Set([...L.runtimeProperties()].filter((n) => !declared.has(n)));
const tokens = new Set(declared);
for (const text of css) {
  for (const m of text.matchAll(/(?<![\w-])(--void-[a-z0-9-]*[a-z0-9])\s*:|var\(\s*(--void-[a-z0-9-]*[a-z0-9])(?![\w-])/g)) tokens.add(m[1] ?? m[2]);
}
for (const n of runtime) tokens.delete(n);
process.stdout.write(`${JSON.stringify({ tokens: [...tokens].sort(), runtime: [...runtime].sort() }, null, 2)}\n`);
