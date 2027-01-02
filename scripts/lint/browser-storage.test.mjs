// SPDX-License-Identifier: MIT
//
// Proves that the search for browser storage (browser-storage.mjs) fails on each of the APIs, and on nothing else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { APIS, EXCEPTIONS, RUBY_APIS, findUses, judge, searchRepository } from './browser-storage.mjs';

const names = (file, source) => findUses(file, source).map((use) => use.api);

const samples = {
  localStorage: ["localStorage.setItem('a', 'b')", "window['localStorage']", 'kept in `localStorage`'],
  sessionStorage: ['window.sessionStorage.getItem(key)'],
  indexedDB: ["indexedDB.open('a')"],
  openDatabase: ["window.openDatabase('a')"],
  cookieStore: ["await cookieStore.get('a')"],
  'document.cookie': ["document.cookie = 'a=b'", 'document?.cookie'],
  'navigator.storage': ['navigator.storage.persist()'],
  caches: ["caches.open('v1')", "caches.match(request)", 'window.caches'],
  'serviceWorker.register': ["navigator.serviceWorker.register('/sw.js')", "navigator.serviceWorker?.register('/sw.js')"],
  syncKey: ['<Tabs syncKey="markup">'],
};
const rubySamples = {
  'cookies[]=': ['cookies[:layout] = "sidebar"', 'cookies[:a] ||= 1'],
  'cookies.permanent': ['x = cookies.signed', 'cookies.encrypted.delete(:a)'],
  'session[]=': ['session[:layout] = "sidebar"'],
};

test('each API is found, in code and in prose', () => {
  assert.deepEqual(Object.keys(samples), APIS.map((a) => a.name));
  for (const [name, sources] of Object.entries(samples))
    for (const source of sources) for (const file of ['docs/a.mdx', 'a.js', 'a.html.erb', 'a.json']) assert.deepEqual(names(file, source), [name], `${file}: ${source}`);
});

test('a cookie or the session written from Ruby is found in the gem, and only there', () => {
  assert.deepEqual(Object.keys(rubySamples), RUBY_APIS.map((a) => a.name));
  for (const [name, sources] of Object.entries(rubySamples))
    for (const source of sources) {
      assert.deepEqual(names('packages/hotwire/gem/lib/a.rb.tt', source), [name], source);
      assert.deepEqual(names('packages/hotwire/demo/a.rb', source), [], source);
    }
  for (const name of ['permanent', 'signed', 'encrypted']) assert.ok(names('packages/hotwire/gem/a.rb', `cookies.${name}[:a] = 1`).includes('cookies.permanent'), name);
});

test('English words, reading a cookie in Ruby and comparisons are not', () => {
  for (const source of ['The browser caches. Open the page again.', 'It caches the image', 'local storage of water', 'a cookie', "serviceWorkers: 'block'", 'storage/development.sqlite3'])
    assert.deepEqual(names('docs/a.mdx', source), [], source);
  for (const source of ['cookies[:layout] == "a"', 'session[:layout] == "sidebar"', 'cookies[:layout] || "topbar"']) assert.deepEqual(names('packages/hotwire/gem/a.rb', source), [], source);
});

test('an exception covers its file and its APIs, and one that covers nothing is reported', () => {
  const uses = [...findUses('a.js', 'localStorage.x; indexedDB.open()'), ...findUses('b.js', 'localStorage.x')];
  const only = { file: 'a.js', apis: ['localStorage'], why: 'a reason' };
  const stale = { file: 'c.js', why: 'a reason' };
  const result = judge(uses, [only, stale]);
  assert.deepEqual(result.left.map((use) => `${use.file} ${use.api}`), ['a.js indexedDB', 'b.js localStorage']);
  assert.deepEqual(result.stale, [stale]);
  for (const e of EXCEPTIONS) assert.ok(e.why.length > 10, `${e.file} has a reason`);
});

test('a repository with a use in a new file is found; an ignored and a binary file are left out', () => {
  const root = mkdtempSync(join(tmpdir(), 'browser-storage-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: root });
    mkdirSync(join(root, 'docs'));
    writeFileSync(join(root, '.gitignore'), 'dist\n');
    writeFileSync(join(root, 'docs/new.mdx'), 'fine\n\nconst a = localStorage.a;\n');
    writeFileSync(join(root, 'dist'), 'localStorage');
    writeFileSync(join(root, 'image.bin'), Buffer.from('\0localStorage'));
    assert.deepEqual(searchRepository(root).uses.map((use) => `${use.file}:${use.line}`), ['docs/new.mdx:3']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
