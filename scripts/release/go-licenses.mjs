// SPDX-License-Identifier: MIT
//
// The licences of the Go code in a `voidable` executable: the modules linked into it and the standard library.
// The list differs by target (cobra links one module more on Windows), so each archive gets its own text.
import { existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { licenceFiles, noticesText } from '../licenses/lib.mjs';

/** `go list -deps -f GO_LIST_FORMAT`: one line per package of a module, the program's own left out. */
export const GO_LIST_FORMAT = '{{with .Module}}{{if not .Main}}{{.Path}}\t{{.Version}}\t{{.Dir}}\t{{$.Dir}}{{end}}{{end}}';

/** The modules `go version -m <executable>` names as linked: path -> version. */
export function linkedModules(info) {
  return new Map([...info.matchAll(/^\tdep\t(\S+)\t(\S+)/gm)].map(([, path, version]) => [path, version]));
}

/** The directories from the package up to its module: a directory of its own origin can hold a licence of its own. */
function upTo(moduleDir, packageDir) {
  const dirs = [];
  for (let dir = packageDir; !relative(moduleDir, dir).startsWith('..'); dir = dirname(dir)) dirs.push(dir);
  return dirs;
}

/**
 * The notices of one executable. `list`: output of `go list -deps`; `info`: output of `go version -m` for the built
 * file, which decides what is linked. Throws when a linked module, or Go itself, has no licence text.
 */
export function goNotices({ list, info, goroot, goVersion }) {
  const modules = new Map();
  for (const line of list.split('\n').filter(Boolean)) {
    const [path, version, moduleDir, packageDir] = line.split('\t');
    const entry = modules.get(path) ?? { version, moduleDir, dirs: new Set([moduleDir]) };
    for (const dir of upTo(moduleDir, packageDir)) entry.dirs.add(dir);
    modules.set(path, entry);
  }
  const linked = linkedModules(info);
  if (!linked.size) throw new Error('go version -m names no module in the executable');
  const problems = [];
  const entries = [];
  for (const [path, version] of linked) {
    const found = modules.get(path);
    if (!found || found.version !== version) {
      problems.push(`${path} ${version} is linked, but go list does not know where it is`);
      continue;
    }
    const files = [...found.dirs].filter((dir) => existsSync(dir)).map(licenceFiles);
    // The module's own licence, not only one of a directory in it.
    if (!licenceFiles(found.moduleDir).licensed) problems.push(`${path} ${version} is linked, but holds no licence text`);
    entries.push({ name: path, version, url: `https://pkg.go.dev/${path}@${version}`, texts: files.flatMap((f) => f.texts) });
  }
  const go = licenceFiles(goroot);
  if (!go.licensed) problems.push(`no licence text of Go in ${goroot}`);
  entries.push({ name: 'The Go standard library and runtime', version: goVersion, url: 'https://go.dev', texts: go.texts });
  if (problems.length) throw new Error(`licences of the Go modules:\n${problems.join('\n')}`);
  return noticesText('THIRD-PARTY NOTICES OF THE voidable EXECUTABLE\n\nThe Go code of other projects that is compiled into it:', entries);
}

/** Runs Go for `goNotices`. `go(args)` returns the output of the Go command in the module's directory, for the target. */
export function goNoticesOf(executable, go, tags) {
  return goNotices({
    list: go(['list', '-deps', '-tags', tags, '-f', GO_LIST_FORMAT, '.']),
    info: go(['version', '-m', executable]),
    goroot: go(['env', 'GOROOT']).trim(),
    goVersion: go(['env', 'GOVERSION']).trim(),
  });
}
