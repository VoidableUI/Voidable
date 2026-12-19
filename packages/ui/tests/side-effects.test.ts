// Every built file that registers a custom element must be listed in package.json `sideEffects`, or a bundler
// that honours the field (Rolldown, Rollup, esbuild, webpack) drops it from `import '@voidable/ui'` and the
// element is never defined. Vite puts a component module into a shared chunk (dist/chunks/) when another entry
// imports it too, so the chunks are side-effectful as well; dist/base.js installs the projection hook when loaded. The first block checks the field against dist/; the
// second bundles real consumer entries with Vite and looks at what survives.
import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';

const pkgDir = resolve(__dirname, '..');
const dist = resolve(pkgDir, 'dist');
const built = existsSync(resolve(dist, 'index.js')) && existsSync(resolve(dist, 'custom-elements.json'));
const pkg = JSON.parse(readFileSync(resolve(pkgDir, 'package.json'), 'utf8')) as { sideEffects: string[] };

/** The `sideEffects` patterns as regular expressions over `./`-relative paths (`*` within one segment, `**` across). */
const patterns = pkg.sideEffects.map((glob) => {
  const source = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^/]*')
    .replace(/\u0000/g, '.*');
  return new RegExp(`^${source}$`);
});
const declaredSideEffectful = (file: string) => {
  const path = `./${relative(pkgDir, file).split(sep).join('/')}`;
  return patterns.some((re) => re.test(path));
};

function jsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return jsFiles(path);
    return entry.name.endsWith('.js') ? [path] : [];
  });
}

const manifestTags = (): string[] => {
  const manifest = JSON.parse(readFileSync(resolve(dist, 'custom-elements.json'), 'utf8'));
  const tags = new Set<string>();
  for (const mod of manifest.modules ?? []) {
    for (const decl of mod.declarations ?? []) if (decl.tagName) tags.add(decl.tagName);
  }
  return [...tags].sort();
};

const definedTags = (code: string) =>
  new Set([...code.matchAll(/customElements\.define\(\s*["'`](void-[a-z0-9-]+)["'`]/g)].map((m) => m[1]));

describe.skipIf(!built)('package.json sideEffects against dist/', () => {
  it('lists every built file that calls customElements.define', () => {
    const registering = jsFiles(dist).filter((file) => readFileSync(file, 'utf8').includes('customElements.define('));
    expect(registering.length).toBeGreaterThan(0);
    const missing = registering.filter((file) => !declaredSideEffectful(file)).map((file) => relative(pkgDir, file));
    expect(missing).toEqual([]);
  });

  it('registers every manifest tag with a literal name somewhere in dist/', () => {
    // The bundle checks below find registrations by their literal tag; a computed name would escape them.
    const defined = new Set<string>();
    for (const file of jsFiles(dist)) for (const tag of definedTags(readFileSync(file, 'utf8'))) defined.add(tag);
    expect(manifestTags().filter((tag) => !defined.has(tag))).toEqual([]);
  });
});

describe.skipIf(!built)('a consumer bundle built with Vite', () => {
  /** Bundles `source` as an application entry that depends on @voidable/ui and returns all emitted JavaScript. */
  async function bundle(source: string): Promise<string> {
    const { build } = await import('vite');
    const root = mkdtempSync(join(tmpdir(), 'voidable-side-effects-'));
    try {
      // A real node_modules link, so the package resolves through its exports and its own package.json is read.
      mkdirSync(join(root, 'node_modules', '@voidable'), { recursive: true });
      symlinkSync(pkgDir, join(root, 'node_modules', '@voidable', 'ui'), 'dir');
      writeFileSync(join(root, 'main.js'), source);
      const result = await build({
        configFile: false,
        root,
        logLevel: 'silent',
        build: {
          write: false,
          minify: false,
          rollupOptions: { input: join(root, 'main.js') },
        },
      });
      const outputs = (Array.isArray(result) ? result : [result]) as Array<{ output: Array<{ type: string; code?: string }> }>;
      return outputs
        .flatMap((r) => r.output)
        .filter((chunk) => chunk.type === 'chunk')
        .map((chunk) => chunk.code ?? '')
        .join('\n');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }

  it("keeps every manifest element for a bare import '@voidable/ui'", async () => {
    const defined = definedTags(await bundle("import '@voidable/ui';\n"));
    expect(defined.has('void-drawer')).toBe(true);
    expect(manifestTags().filter((tag) => !defined.has(tag))).toEqual([]);
  }, 120_000);

  it("keeps void-drawer for a bare import '@voidable/ui/components/drawer'", async () => {
    const defined = definedTags(await bundle("import '@voidable/ui/components/drawer';\n"));
    expect(defined.has('void-drawer')).toBe(true);
  }, 120_000);

  it("keeps only the button for a bare import '@voidable/ui/components/button'", async () => {
    const defined = definedTags(await bundle("import '@voidable/ui/components/button';\n"));
    expect(defined.has('void-button')).toBe(true);
    expect(defined.has('void-drawer')).toBe(false);
    expect([...defined].filter((tag) => !tag.startsWith('void-button'))).toEqual([]);
  }, 120_000);

  it("keeps the projection hook of '@voidable/ui/base'", async () => {
    // dist/base.js re-exports VoidElement from a shared chunk and calls useProjection(); without the entry in
    // sideEffects a bundler resolves the export straight to the chunk and drops the call with all projection code.
    const code = await bundle("import { VoidElement } from '@voidable/ui/base';\nwindow.Base = VoidElement;\n");
    expect(code).toContain('/void-projection');
  }, 120_000);
});
