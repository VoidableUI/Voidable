#!/usr/bin/env node
// SPDX-License-Identifier: MIT
//
// Collect the licence texts of software that is prebuilt into packages the sites use and is not installed here:
//
//   mise run licenses:update            # fetch what is missing, drop what is no longer used
//   mise run licenses:update -- --all   # fetch everything again
//
// Writes scripts/licenses/prebuilt.json, which is committed, so that a build of the sites needs no network for it.
// The prebuilt code names its packages without their versions. The text is taken from the newest version that was
// published when its host was, within the range the host's package.json asks for.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PREBUILT, ROOT, SITES, collect, installed } from './collect.mjs';
import { licenceFiles, sourceUrl } from './lib.mjs';

const semver = createRequire(join(installed(['packages/storybook', 'storybook']), 'package.json'))('semver');
const FONT = 'font:nunito-sans';
const RUST = 'rust:std';
const TOOLS = /^(esbuild|typescript$|tsx$|ava$|@types\/)/;
// Crates that run while the WebAssembly is compiled, and are not in it.
const AT_COMPILE_TIME = /macro|_derive$|^(rustversion|syn|quote|unicode-ident)$/;

// The permission of LICENSE.md, which is the MIT licence, without our copyright line.
const MIT = readFileSync(join(ROOT, 'LICENSE.md'), 'utf8').replace(/^[\s\S]*?(?=Permission is hereby granted)/, '').trim();

async function get(url, { optional = false } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (response.status === 404 && optional) return null;
      if (!response.ok) throw new Error(`${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (attempt === 3) throw new Error(`${url}: ${error.message}`);
    }
  }
}
const text = async (url, options) => (await get(url, options))?.toString('utf8') ?? null;
const metadata = new Map();
const npm = (name) => metadata.get(name) ?? metadata.set(name, text(`https://registry.npmjs.org/${name.replace('/', '%2f')}`).then(JSON.parse)).get(name);

/** The licence section of a README, when it holds the licence itself and not only its name. */
function licenceInReadme(readme) {
  const section = /^#+ *licen[cs]e\b.*\n([\s\S]*?)(?=^#+ |$(?![\s\S]))/im.exec(readme)?.[1].trim();
  return /copyright/i.test(section ?? '') && /permission|redistribution/i.test(section) ? section : null;
}

/** The licence in the first block comment of a source file. */
function licenceInComment(source) {
  const comment = /\/\*[\s\S]*?\*\//.exec(source)?.[0] ?? '';
  return /copyright/i.test(comment) && /permission|redistribution/i.test(comment) ? comment.replace(/^\/\*+\n?|\s*\*\/$/g, '').replace(/^ \* ?/gm, '') : null;
}

/** The licence files at the top of a published archive; without one, the licence its README or (a crate) its source prints. And its `manifest` file. */
async function textsInArchive(url, top, manifest) {
  const dir = mkdtempSync(join(tmpdir(), 'voidable-licence-'));
  try {
    writeFileSync(join(dir, 'archive.tgz'), await get(url));
    execFileSync('tar', ['-xzf', join(dir, 'archive.tgz'), '-C', dir, '--no-same-owner']);
    const root = existsSync(join(dir, top)) ? top : execFileSync('tar', ['-tzf', join(dir, 'archive.tgz')], { encoding: 'utf8' }).split('/')[0];
    const { licensed, texts } = licenceFiles(join(dir, root));
    const readme = readdirSync(join(dir, root)).find((name) => /^readme(\.md)?$/i.test(name));
    const crate = join(dir, root, 'src/lib.rs');
    const printed = licensed ? null : (readme && licenceInReadme(readFileSync(join(dir, root, readme), 'utf8'))) || (existsSync(crate) && licenceInComment(readFileSync(crate, 'utf8')));
    return { texts: licensed ? texts : [printed].filter(Boolean), manifest: readFileSync(join(dir, root, manifest), 'utf8') };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** A package without a licence file: the one of its repository. */
async function textInRepository(pkg, version) {
  const repository = /^https:\/\/github\.com\/([^/]+\/[^/#]+)/.exec(sourceUrl(pkg))?.[1];
  if (!repository) return [];
  for (const ref of [`v${version}`, version, 'HEAD']) {
    for (const file of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license', 'license.md', 'LICENCE']) {
      const found = await text(`https://raw.githubusercontent.com/${repository}/${ref}/${file}`, { optional: true });
      if (found) return [found];
    }
  }
  return [];
}

async function fromNpm(name, host) {
  const meta = await npm(name);
  const hostMeta = await npm(host.name);
  const hostPkg = hostMeta.versions[host.version];
  const range = name === host.name ? host.version : { ...hostPkg?.devDependencies, ...hostPkg?.dependencies }[name];
  const published = Date.parse(hostMeta.time[host.version]);
  const versions = Object.keys(meta.versions).filter((v) => Date.parse(meta.time[v]) <= published || v === range);
  const stable = versions.filter((v) => !semver.prerelease(v));
  const inRange = semver.validRange(range) ? semver.maxSatisfying(versions, range) : null;
  const version = inRange ?? semver.maxSatisfying(stable, '*') ?? semver.maxSatisfying(versions, '*', { includePrerelease: true });
  if (!version) throw new Error(`${name}: no version published before ${host.name} ${host.version}`);
  const pkg = meta.versions[version];
  let { texts } = await textsInArchive(pkg.dist.tarball, 'package', 'package.json');
  if (!texts.length) texts = await textInRepository(pkg, version);
  const licence = typeof pkg.license === 'string' ? pkg.license : pkg.license?.type ?? pkg.licenses?.map((l) => l.type).join(' OR ') ?? '';
  if (!texts.length && licence === 'MIT') {
    console.warn(`${name} ${version}: names the MIT licence and publishes no text; its notice gets the standard one`);
    texts = [`${name} names the MIT licence in its package.json, and publishes neither the text nor a copyright line.\nThe standard text:\n\n${MIT}`];
  }
  return { takenFrom: version, licence, url: sourceUrl(pkg), texts };
}

/** The parts of Pagefind's scripts and WebAssembly, from the manifests of that version's source. */
async function pagefindParts(version) {
  const source = `https://raw.githubusercontent.com/Pagefind/pagefind/v${version}`;
  const names = new Set([RUST]);
  for (const dir of ['pagefind_web_js', 'pagefind_ui/default', 'pagefind_ui/modular', 'pagefind_ui/component']) {
    const pkg = JSON.parse(await text(`${source}/${dir}/package.json`));
    for (const name of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) if (!TOOLS.test(name)) names.add(name);
  }
  const crates = new Map((await text(`${source}/pagefind_web/Cargo.lock`)).split('[[package]]').slice(1).map((block) => {
    const field = (key) => new RegExp(`^${key} = "(.+)"$`, 'm').exec(block)?.[1];
    return [field('name'), { version: field('version'), dependencies: [.../^dependencies = \[([^\]]*)\]/m.exec(block)?.[1].matchAll(/"([^" ]+)[^"]*"/g) ?? []].map((m) => m[1]) }];
  }));
  const walk = (name) => {
    for (const next of crates.get(name).dependencies) {
      if (AT_COMPILE_TIME.test(next) || names.has(`crate:${next}@${crates.get(next).version}`)) continue;
      names.add(`crate:${next}@${crates.get(next).version}`);
      walk(next);
    }
  };
  walk('pagefind_web');
  return { version, parts: [...names].sort() };
}

async function fetchEntry(name, host) {
  if (name === FONT) {
    const url = 'https://raw.githubusercontent.com/google/fonts/main/ofl/nunitosans/OFL.txt';
    return { label: 'Nunito Sans', licence: 'OFL-1.1', url: 'https://github.com/googlefonts/NunitoSans', texts: [await text(url)] };
  }
  if (name === RUST) {
    return { label: 'The Rust standard library', licence: 'MIT OR Apache-2.0', url: 'https://github.com/rust-lang/rust', texts: [await text('https://raw.githubusercontent.com/rust-lang/rust/HEAD/LICENSE-MIT')] };
  }
  const crate = /^crate:(.+)@(.+)$/.exec(name);
  if (!crate) return fromNpm(name, host);
  const [, id, version] = crate;
  const archive = await textsInArchive(`https://static.crates.io/crates/${id}/${id}-${version}.crate`, `${id}-${version}`, 'Cargo.toml');
  const field = (key) => new RegExp(`^${key} = "(.+)"$`, 'm').exec(archive.manifest)?.[1];
  const url = field('repository') ?? `https://crates.io/crates/${id}`;
  const texts = archive.texts.length ? archive.texts : await textInRepository({ repository: url }, version);
  return { label: `${id} ${version}`, licence: field('license') ?? '', url, texts };
}

const old = existsSync(PREBUILT) && !process.argv.includes('--all') ? JSON.parse(readFileSync(PREBUILT, 'utf8')) : { packages: {}, texts: {} };
const version = JSON.parse(readFileSync(join(installed(['docs', '@astrojs/starlight', 'pagefind']), 'package.json'), 'utf8')).version;
if (old.pagefind?.version !== version) old.pagefind = await pagefindParts(version);

const wanted = new Map(Object.keys(SITES).flatMap((site) => [...collect(site, old).wanted]));
const packages = {};
const texts = {};
const problems = [];
const queue = [...wanted].sort(([a], [b]) => (a < b ? -1 : 1));
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let next; (next = queue.shift());) {
    const [name, host] = next;
    try {
      const entry = old.packages[name] ? { ...old.packages[name], texts: old.packages[name].texts.map((id) => old.texts[id]) } : await fetchEntry(name, host);
      if (!entry.texts.length) throw new Error(`${name}: no licence text in the package or its repository`);
      entry.texts = entry.texts.map((t) => {
        const id = createHash('sha256').update(t).digest('hex').slice(0, 12);
        texts[id] = t;
        return id;
      });
      packages[name] = entry;
    } catch (error) {
      problems.push(error.message);
    }
  }
}));
const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
writeFileSync(PREBUILT, `${JSON.stringify({ pagefind: old.pagefind, packages: sorted(packages), texts: sorted(texts) }, null, 1)}\n`);
console.log(`scripts/licenses/prebuilt.json: ${Object.keys(packages).length} packages, ${Object.keys(texts).length} texts`);
if (problems.length) {
  console.error(problems.map((p) => `ERROR: ${p}`).join('\n'));
  process.exit(1);
}
