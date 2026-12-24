// SPDX-License-Identifier: MIT
//
// Bundles the fixture apps, one classic script per framework, with each
// framework's own compiler behind esbuild. Called by scripts/build.mjs.
import { transformAsync } from '@babel/core';
import solid from 'babel-preset-solid-1';
import * as esbuild from 'esbuild';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from 'svelte/compiler';
import { compileScript, parse } from 'vue/compiler-sfc';

const root = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

/** An esbuild plugin that turns files matching `filter` into JavaScript. */
const loader = (name, filter, transform) => ({
  name,
  setup: (build) => build.onLoad({ filter }, async ({ path }) => transform(await readFile(path, 'utf8'), path)),
});

const vue = loader('vue', /\.vue$/, (source, filename) => {
  const { descriptor } = parse(source, { filename, templateParseOptions: { isCustomElement: (tag) => tag.startsWith('void-') } });
  return { contents: compileScript(descriptor, { id: 'app', inlineTemplate: true }).content, loader: 'ts' };
});

const svelte = loader('svelte', /\.svelte$/, (source, filename) => ({ contents: compile(source, { filename, generate: 'client' }).js.code, loader: 'js' }));

const solidJsx = loader('solid', /\/solid\/.*\.tsx$/, async (source, filename) => {
  const { code } = await esbuild.transform(source, { loader: 'tsx', jsx: 'preserve' });
  const out = await transformAsync(code, { filename, babelrc: false, configFile: false, presets: [[solid, { generate: 'dom' }]] });
  return { contents: out.code, loader: 'js' };
});

/** One React, as in an installed app (see scripts/build.mjs). */
const oneReact = Object.fromEntries(['react', 'react-dom'].map((p) => [p, dirname(require.resolve(`${p}/package.json`))]));

export const apps = {
  react: { entry: 'react/app.tsx', jsx: 'automatic', alias: oneReact },
  'react-wrappers': { entry: 'react-wrappers/app.tsx', jsx: 'automatic', alias: oneReact },
  vue: { entry: 'vue/main.ts', plugins: [vue], define: { __VUE_OPTIONS_API__: 'false', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false' } },
  svelte: { entry: 'svelte/main.ts', plugins: [svelte], conditions: ['svelte', 'browser'] },
  // Solid 1, installed under a name of its own so that `solid-js` stays free for Solid 2.
  solid: { entry: 'solid/app.tsx', plugins: [solidJsx], conditions: ['browser'], alias: { 'solid-js': 'solid-js-1' } },
  angular: { entry: 'angular/app.ts', tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false } } },
};

export const buildApps = (common, out) =>
  Promise.all(
    Object.entries(apps).map(([name, { entry, define, ...options }]) =>
      esbuild.build({
        ...common,
        ...options,
        define: { ...common.define, ...define },
        format: 'iife',
        entryPoints: [join(root, entry)],
        outfile: join(out, `cee-${name}.js`),
      }),
    ),
  );
