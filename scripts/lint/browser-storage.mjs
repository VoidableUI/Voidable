// SPDX-License-Identifier: MIT
//
// `mise run lint:browser-storage`: nothing in this repository uses browser storage or shows how to, in code,
// docs, templates and examples. Applications built with the library keep nothing in the browser: it can be
// cleared at any time and is not there on the person's other devices. What has to last is in the application's
// database, and the server writes it into the page.
//
// It searches every tracked file (and new ones that are not ignored). tests/browser/helpers/browser-storage.ts
// watches the same APIs in the pages of the browser tests.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** What may not appear. The English words "caches", "storage" and "cookie" are none of these. */
export const APIS = [
  { name: 'localStorage', pattern: /\blocalStorage\b/ },
  { name: 'sessionStorage', pattern: /\bsessionStorage\b/ },
  { name: 'indexedDB', pattern: /\bindexedDB\b/ },
  { name: 'openDatabase', pattern: /\bopenDatabase\b/ },
  { name: 'cookieStore', pattern: /\bcookieStore\b/ },
  { name: 'document.cookie', pattern: /\bdocument\s*\??\.\s*cookie\b/ },
  { name: 'navigator.storage', pattern: /\bnavigator\s*\??\.\s*storage\b/ },
  { name: 'caches', pattern: /\bcaches\s*\??\.\s*(?:open|match|has|keys|delete)\s*\(|\b(?:window|self|globalThis)\s*\??\.\s*caches\b/ },
  { name: 'serviceWorker.register', pattern: /\bserviceWorker\s*\??\.\s*register\b/ },
  // Starlight's tabs with a syncKey keep the chosen tab in the browser.
  { name: 'syncKey', pattern: /<Tabs\b[^>]*\bsyncKey\b/ },
];

/** What the Rails package and its templates may not do either: set a cookie, or the session, which is a cookie by default. */
export const RUBY_APIS = [
  { name: 'cookies[]=', pattern: /\bcookies(?:\s*\.\s*(?:permanent|signed|encrypted))*\s*\[[^\]]*\]\s*(?:\|\|)?=(?!=)/ },
  { name: 'cookies.permanent', pattern: /\bcookies\s*\.\s*(?:permanent|signed|encrypted)\b/ },
  { name: 'session[]=', pattern: /\bsession\s*\[[^\]]*\]\s*(?:\|\|)?=(?!=)/ },
];
const ruby = (file) => file.startsWith('packages/hotwire/gem/') && /\.(rb|erb|tt|mdx?)$/.test(file);

/** The places that may, each with its reason. One that matches nothing any more fails the run: delete it. */
export const EXCEPTIONS = [
  { file: 'scripts/lint/browser-storage.mjs', why: 'this search names what it looks for' },
  { file: 'scripts/lint/browser-storage.test.mjs', why: 'proves that the search finds each of them' },
  { file: 'tests/browser/helpers/browser-storage.ts', why: 'replaces them in the pages of the browser tests, to record a use' },
  { file: 'tests/browser/specs/browser-storage.spec.ts', why: 'proves that a use of each fails a browser test' },
  { file: 'tests/browser/server/shared.ts', why: 'names what Turbo and LiveView do by themselves, so that the guard can leave it out' },
  { file: 'tools/voidable/internal/domain/storage.go', why: 'the rule of `voidable check` that warns about them' },
  { file: 'tools/voidable/internal/infra/scan/storage_test.go', why: 'the test of that rule' },
  { file: 'tools/voidable/internal/cli/cli_test.go', why: 'the test of that rule on the command line' },
  {
    file: 'packages/hotwire/gem/lib/generators/voidable/install/templates/settings_controller.rb.tt',
    apis: ['session[]='],
    why: 'the layout switch of an application without accounts: there is no person to save the layout for',
  },
];

/**
 * Uses outside these files, for the record: the search cannot see them.
 *   - The light and dark menu of the docs website is part of Starlight and keeps the choice in the browser. The
 *     website has no accounts and no database, so there is nowhere else to keep it. Its navigation keeps which
 *     groups are open and how far it is scrolled, until the tab is closed.
 *   - Storybook's own interface keeps its panels and its last story there.
 */
export const NOT_OURS = ['Starlight (the light and dark menu and the navigation of the docs website)', "Storybook's own interface"];

/** The uses in one file: [{ file, line, api, text }]. */
export function findUses(file, source) {
  const apis = ruby(file) ? [...APIS, ...RUBY_APIS] : APIS;
  const found = [];
  source.split('\n').forEach((text, i) => {
    for (const { name, pattern } of apis) if (pattern.test(text)) found.push({ file, line: i + 1, api: name, text: text.trim().slice(0, 160) });
  });
  return found;
}

/** Splits the uses into those no exception covers, and the exceptions that cover none. */
export function judge(uses, exceptions = EXCEPTIONS) {
  const used = new Set();
  const left = uses.filter((use) => {
    const exception = exceptions.find((e) => e.file === use.file && (!e.apis || e.apis.includes(use.api)));
    if (exception) used.add(exception);
    return !exception;
  });
  return { left, stale: exceptions.filter((e) => !used.has(e)) };
}

export function searchRepository(root) {
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0').filter(Boolean);
  const uses = [];
  for (const file of new Set(files)) {
    let source;
    try {
      source = readFileSync(join(root, file));
    } catch (e) {
      // Deleted and not committed yet, or a link to a directory.
      if (e.code === 'ENOENT' || e.code === 'EISDIR') continue;
      throw e;
    }
    // A binary file.
    if (source.subarray(0, 8000).includes(0)) continue;
    uses.push(...findUses(file, source.toString('utf8')));
  }
  return { files: files.length, uses };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const { files, uses } = searchRepository(root);
  const { left, stale } = judge(uses);
  for (const use of left) console.error(`${use.file}:${use.line}: ${use.api}: ${use.text}`);
  for (const e of stale) console.error(`scripts/lint/browser-storage.mjs: the exception for ${e.file} matches nothing, delete it`);
  if (left.length) console.error('\nApplications keep nothing in the browser. Save it in the database and let the server write it into the page; with no server, keep it until the page is closed or in the address.');
  if (left.length || stale.length) process.exit(1);
  console.log(`No browser storage in ${files} files (${EXCEPTIONS.length} exceptions, each with its reason in scripts/lint/browser-storage.mjs)`);
}
