// SPDX-License-Identifier: MIT
//
// Bundles the BUILT packages (packages/*/dist, resolved through the workspace
// links in node_modules) into classic scripts the test pages load. Nothing
// here reads packages/*/src: the suite tests what is published.
//
// Output goes to tests/browser/.build/, served at /build/. Its directory `baseline` holds the same bundles of
// the published release that specs/perf.spec.ts compares them with (../baseline/package.json).
import * as esbuild from 'esbuild';
import { build as viteBuild } from 'vite';
import { transformAsync } from '@babel/core';
import { compile } from 'svelte/compiler';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApps } from '../conformance/cee/build.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, '.build');
const require = createRequire(join(root, 'package.json'));

const uiDist = require.resolve('@voidable/ui');
if (!existsSync(uiDist)) {
  console.error('packages/ui/dist is missing: run `mise run build` first.');
  process.exit(1);
}

const themeDist = dirname(require.resolve('@voidable/theme'));

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const common = {
  bundle: true,
  absWorkingDir: root,
  logLevel: 'warning',
  legalComments: 'none',
  define: { 'process.env.NODE_ENV': '"production"' },
};

/** An entry given as source text, so each global is spelled out here. */
const iife = (name, contents, resolveDir = root, dir = out) =>
  esbuild.build({
    ...common,
    format: 'iife',
    stdin: { contents, resolveDir, loader: 'js' },
    outfile: join(dir, `${name}.js`),
  });

/** What a page of the performance budgets loads, from the packages that `from` (a directory) resolves, into `dir`. */
const measured = (from, dir) => {
  const { resolve } = createRequire(join(from, 'package.json'));
  return [
    // The root entry, as a consumer importing '@voidable/ui' gets it.
    // The shipped languages register themselves; a page uses one through its lang (specs/i18n.spec.ts).
    iife('ui', `import * as ui from '@voidable/ui'; import '@voidable/ui/messages/fr'; import '@voidable/ui/messages/ar'; window.VoidUI = ui;`, from, dir),
    // The opt-in model viewer as an application's bundler builds it: ES modules in chunks, with the worker beside
    // them (`new URL('./worker.js', import.meta.url)`), so that three.js loads with the first model.
    esbuild.build({
      ...common,
      format: 'esm',
      splitting: true,
      minify: true,
      entryPoints: ['index', 'worker', 'step-worker', 'gcode-worker', 'glb-worker'].map((name) => join(dirname(resolve('@voidable/model-viewer')), `${name}.js`)),
      outdir: join(dir, 'model-viewer'),
    }),
    esbuild.build({ ...common, entryPoints: [resolve('@voidable/theme')], outfile: join(dir, 'theme.css') }),
    iife('hotwire', `import { VoidTurbo } from '@voidable/ui-hotwire'; window.VoidTurbo = VoidTurbo;`, from, dir),
  ];
};

/** Compiles src/*-lists.jsx (Solid 2) and src/*.svelte with each framework's own compiler. */
const frameworks = {
  name: 'frameworks',
  setup(build) {
    build.onLoad({ filter: /src[\\/]solid-.*\.jsx$/ }, async ({ path }) => {
      const presets = [[require.resolve('babel-preset-solid'), { generate: 'dom' }]];
      const { code } = await transformAsync(readFileSync(path, 'utf8'), { filename: path, presets, babelrc: false, configFile: false });
      return { contents: code, loader: 'js' };
    });
    build.onLoad({ filter: /\.svelte$/ }, ({ path }) => ({
      contents: compile(readFileSync(path, 'utf8'), { filename: path, generate: 'client' }).js.code,
      loader: 'js',
    }));
  },
};

await Promise.all([
  ...measured(root, out),
  ...measured(join(root, 'baseline'), join(out, 'baseline')),
  // The opt-in Mermaid element, with mermaid bundled in, and its stylesheet.
  iife('mermaid', `import '@voidable/mermaid';`),
  // The Markdown editor with its engine, its stylesheet, and the page around it, which the story shows too.
  iife('editor', `import * as editor from '@voidable/editor'; window.VoidEditor = editor;`),
  esbuild.build({
    ...common,
    entryPoints: [require.resolve('@voidable/editor/styles.css')],
    outfile: join(out, 'editor.css'),
  }),
  esbuild.build({
    ...common,
    format: 'iife',
    entryPoints: { 'editor-page': join(root, 'src/editor-page.js'), 'editor-page-styles': join(root, '../../packages/storybook/stories/editor/page.css') },
    loader: { '.md': 'text' },
    outdir: out,
  }),
  // Its sanitizer on its own (a built module of the package, not an export), for direct tests in a real browser.
  iife('mermaid-sanitize', `import { sanitizeSvg } from '../../packages/mermaid/dist/sanitize.js'; window.voidSanitizeSvg = (svg) => { const host = document.createElement('div'); host.append(sanitizeSvg(svg)); return host.innerHTML; };`),
  esbuild.build({
    ...common,
    entryPoints: [require.resolve('@voidable/mermaid/styles.css')],
    outfile: join(out, 'mermaid.css'),
  }),
  // The opt-in highlighter, in chunks as an application's bundler makes them: the engine and each grammar load when
  // a block needs them. It holds its own copy of <void-code>, for pages with and without /build/ui.js.
  esbuild.build({
    ...common,
    format: 'esm',
    splitting: true,
    minify: true,
    chunkNames: '[name]-[hash]',
    entryPoints: { highlight: require.resolve('@voidable/highlight'), styles: require.resolve('@voidable/highlight/styles.css') },
    outdir: join(out, 'highlight'),
  }),
  // The A2UI surface renderer and its stylesheet: specs/a2ui.spec.ts.
  // window.VoidA2ui is what an app's own renderer needs (the renderer hook).
  iife('a2ui', `import { defaultRenderers, readProps, unwrapString } from '@voidable/a2ui'; import { html, nothing, render } from '../../packages/a2ui/node_modules/lit/index.js'; import { AgentFunction } from '../../packages/a2ui/node_modules/@a2ui/web_core/src/index.js'; import { basicCatalog } from '../../packages/a2ui/node_modules/@a2ui/web_core/src/v1_0/index.js'; window.VoidA2ui = { AgentFunction, basicCatalog, defaultRenderers, readProps, unwrapString, html, nothing, render };`),
  esbuild.build({
    ...common,
    entryPoints: [require.resolve('@voidable/a2ui/styles.css')],
    outfile: join(out, 'a2ui.css'),
  }),
  // The knob runtime, as published (@voidable/theme/knobs.js): specs/theme-knobs.spec.ts.
  iife('theme-knobs', `import { parseKnobs, applyKnobs } from '@voidable/theme/knobs.js'; window.VoidKnobs = { parseKnobs, applyKnobs };`),
  // The testing entry, as a test build would load it: it starts the data-void-ready watcher.
  iife('testing', `import '@voidable/ui/testing';`),
  // Every theme and skin the package ships, as /build/<name>.css: a page that sets data-void-theme or
  // data-void-skin must load its stylesheet too, theme.css holds neither.
  ...['themes', 'skins'].flatMap((kind) =>
    readdirSync(join(themeDist, kind)).filter((f) => f.endsWith('.css') && !f.endsWith('.min.css')).map((f) =>
      esbuild.build({ ...common, entryPoints: [join(themeDist, kind, f)], outfile: join(out, f) }),
    ),
  ),
  // Turbo 8 starts Turbo Drive on import and sets window.Turbo.
  iife('turbo', `import '@hotwired/turbo';`),
  iife('morphdom', `import morphdom from 'morphdom'; window.morphdom = morphdom;`),
  iife('liveview', `import { VoidDOM, VoidHooks } from '@voidable/ui-liveview'; window.VoidLV = { VoidDOM, VoidHooks };`),
  // Alpine is not started here: the page registers hooks first.
  iife(
    'alpine',
    `import Alpine from 'alpinejs'; import morph from '@alpinejs/morph';
     import { VoidableAlpine, registerLivewireHooks } from '@voidable/ui-alpine';
     Alpine.plugin(morph); window.Alpine = Alpine; window.VoidAlpine = { VoidableAlpine, registerLivewireHooks };`,
  ),
  // Keyed lists per framework, on the same page: specs/framework-lists.spec.ts.
  ...['solid-lists.jsx', 'vue-lists.js', 'react-lists.tsx'].map((f) =>
    esbuild.build({
      ...common,
      format: 'iife',
      define: { ...common.define, __VUE_OPTIONS_API__: 'false', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false' },
      entryPoints: [join(root, 'src', f)],
      outfile: join(out, f.replace(/\.\w+$/, '.js')),
      plugins: [frameworks],
    }),
  ),
  esbuild.build({
    ...common,
    format: 'iife',
    stdin: {
      contents: `import { mount, unmount, flushSync } from 'svelte'; import Lists from './src/svelte-lists.svelte';
        window.mountList = (target, view, initial) => {
          const app = mount(Lists, { target, props: { view, initial } });
          flushSync();
          return { set: (next) => { app.set(next); flushSync(); }, dispose: () => unmount(app) };
        };`,
      resolveDir: root,
      loader: 'js',
    },
    outfile: join(out, 'svelte-lists.js'),
    plugins: [frameworks],
  }),
  esbuild.build({
    ...common,
    format: 'iife',
    entryPoints: [join(root, 'src/react-app.tsx')],
    outfile: join(out, 'react-app.js'),
    jsx: 'automatic',
    // One React, as in an installed app: the workspace-linked wrapper would
    // otherwise resolve its own development copy.
    alias: Object.fromEntries(['react', 'react-dom'].map((p) => [p, dirname(require.resolve(`${p}/package.json`))])),
  }),
  // An application built with Vite on its default settings, whose CSS step rewrites selectors for older
  // browsers: specs/vite-app.spec.ts. Set no target and no CSS option here; the defaults are the test.
  viteBuild({
    configFile: false,
    root: join(root, 'src/vite-app'),
    base: '/build/vite-app/',
    logLevel: 'error',
    build: { outDir: join(out, 'vite-app'), chunkSizeWarningLimit: 5000 },
  }),
  // The fixture apps of the Custom Elements Everywhere cases: conformance/specs/custom-elements-everywhere.spec.ts.
  buildApps(common, out),
]);

// Its STEP reader, where the bundled code looks for it.
copyFileSync(join(root, '../../packages/model-viewer/dist/step.wasm.gz'), join(out, 'model-viewer/step.wasm.gz'));
copyFileSync(require.resolve('axe-core/axe.min.js'), join(out, 'axe.js'));
copyFileSync(join(root, 'src/harness.js'), join(out, 'harness.js'));
copyFileSync(join(root, 'src/morph-harness.js'), join(out, 'morph-harness.js'));
console.log('browser test bundles written to', out);
