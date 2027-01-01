// SPDX-License-Identifier: MIT
//
// A Vite plugin that writes down which files a browser bundle is made from, for scripts/licenses/site.mjs.
// A minified chunk does not say where its code came from; the bundler still knows while it writes the chunks.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

/** The files behind a bundle: the modules with code left in a chunk, the style sheets, and the files copied as assets. */
export function bundledFiles(bundle, root = process.cwd()) {
  const files = new Set();
  for (const item of Object.values(bundle)) {
    if (item.type === 'chunk') {
      for (const [id, { renderedLength }] of Object.entries(item.modules)) {
        const file = id.split('?')[0];
        // `\0…` are helpers the bundler makes up. A style sheet leaves no JavaScript, but its rules are in the site.
        if (!file.startsWith('/')) continue;
        if (renderedLength > 0 || file.endsWith('.css')) files.add(file);
      }
    } else {
      for (const file of item.originalFileNames ?? []) files.add(resolve(root, file));
    }
  }
  return [...files].sort();
}

/** Writes the files of every browser bundle of the build to `out`, as a JSON array. */
export function recordBundledFiles(out) {
  const all = new Set();
  let root;
  return {
    name: 'voidable:bundled-files',
    apply: 'build',
    configResolved(config) {
      root = config.root;
    },
    generateBundle(_options, bundle) {
      // Astro also builds the code that writes the pages; that one is not published.
      if (this.environment && this.environment.name !== 'client') return;
      for (const file of bundledFiles(bundle, root)) all.add(file);
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, `${JSON.stringify([...all].sort(), null, 1)}\n`);
    },
  };
}
