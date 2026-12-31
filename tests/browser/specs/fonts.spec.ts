// SPDX-License-Identifier: MIT
//
// The optional typefaces, @voidable/theme/fonts.css, as an application gets them: from the packed package, linked as
// from a CDN and built with Vite, under a policy that allows fonts from the page's own origin only. The specs have a
// server of their own because they hold font files back and count downloads, which needs the browser's cache: the
// suite's server forbids caching and request interception turns it off.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { build } from 'vite';
import { test as base, expect, expectedFailure, type Page } from '../helpers/test';

const POLICY = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'";
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2' };
const THEME = join(import.meta.dirname, '../../../packages/theme');
const UI = join(import.meta.dirname, '../.build/ui.js');

const BODY = `<main>
<h1 data-void-type="title">Recent transactions and invoices</h1>
<h2 data-void-type="heading">Team members and billing settings</h2>
<h2 data-void-type="heading">Deploy your first service</h2>
<void-table><table>
<thead><tr><th>Customer</th><th>Status</th><th>Amount</th><th>Date</th></tr></thead>
<tbody>
<tr><td>Ada Lovelace</td><td>Paid</td><td>$1,250.00</td><td>12 March 2026</td></tr>
<tr><td>Grace Hopper</td><td>Pending</td><td>$980.50</td><td>3 April 2026</td></tr>
<tr><td>Alan Turing</td><td>Overdue</td><td>$12,400.00</td><td>28 February 2026</td></tr>
</tbody></table></void-table>
<void-button>Save changes</void-button> <void-button variant="outline">Invite member</void-button>
<void-button variant="outline">Export report</void-button> <void-button variant="ghost">Delete project</void-button>
<code data-void-type="code">npm install</code>
</main>`;
const page = (styles: string[]) => `<!doctype html><html lang="en" data-theme="light"><head><meta charset="utf-8"><title>Fonts</title>
${styles.map((href) => `<link rel="stylesheet" href="${href}">`).join('\n')}
<script defer src="/ui.js"></script></head><body>${BODY}</body></html>`;

// On Linux, Chromium rounds each letter to whole pixels when it hints fonts, which hides how wide the fonts are.
const test = base.extend({
  launchOptions: [async ({ browserName, launchOptions }, use) => {
    await use(browserName === 'chromium' ? { ...launchOptions, args: [...(launchOptions.args ?? []), '--font-render-hinting=none'] } : launchOptions);
  }, { scope: 'worker' }],
});

let dir: string;
let pkg: string;
let server: Server;
let origin: string;
/** Font files asked for since the test began. */
let fonts: string[] = [];
/** While set, font files wait for it. */
let hold: Promise<void> | undefined;

test.beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'void-fonts-'));
  execFileSync('pnpm', ['pack', '--pack-destination', dir], { cwd: THEME, stdio: 'pipe' });
  const app = join(dir, 'app');
  pkg = join(app, 'node_modules/@voidable/theme');
  mkdirSync(pkg, { recursive: true });
  execFileSync('tar', ['-xzf', join(dir, readdirSync(dir).find((f) => f.endsWith('.tgz'))!), '--strip-components=1', '-C', pkg]);

  const files: Record<string, string> = {
    'plain.html': page(['/node_modules/@voidable/theme/dist/void.min.css']),
    'linked.html': page(['/node_modules/@voidable/theme/dist/fonts.min.css', '/node_modules/@voidable/theme/dist/void.min.css']),
    // A shell and an application inside it, each with its own import.
    'twice.html': page([1, 2].flatMap((n) => [`/node_modules/@voidable/theme/dist/void.min.css?copy=${n}`, `/node_modules/@voidable/theme/dist/fonts.min.css?copy=${n}`])),
    'index.html': page([]).replace('</head>', '<script type="module" src="/main.js"></script></head>').replace('<script defer src="/ui.js"></script>', ''),
    'main.js': "import '@voidable/theme';\nimport '@voidable/theme/fonts.css';\n",
  };
  for (const [name, text] of Object.entries(files)) writeFileSync(join(app, name), text);
  // Vite's defaults, which write small files into the stylesheet.
  await build({ configFile: false, root: app, base: '/dist/', logLevel: 'error' });

  server = createServer(async (req, res) => {
    const path = new URL(req.url!, 'http://localhost').pathname;
    const file = path === '/ui.js' ? UI : normalize(join(app, path));
    if (path !== '/ui.js' && !file.startsWith(app) || !existsSync(file)) return void res.writeHead(404).end();
    if (path.endsWith('.woff2')) {
      fonts.push(path);
      await hold;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=600', 'content-security-policy': POLICY });
    res.end(readFileSync(file));
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test.afterAll(async () => {
  server?.closeAllConnections();
  await new Promise((ok) => (server ? server.close(ok) : ok(null)));
  rmSync(dir, { recursive: true, force: true });
});

test.beforeEach(() => {
  fonts = [];
  hold = undefined;
});

const loaded = (p: Page) => p.evaluate(async () => {
  await document.fonts.ready;
  return [...document.fonts].filter((f) => f.status === 'loaded' && !f.family.includes('Fallback')).map((f) => f.family.replace(/["']/g, '')).sort();
});
const names = () => fonts.map((f) => f.split('/').pop()!.replace(/-wght-normal.*$/, '')).sort();

for (const [how, path] of [['linked', '/linked.html'], ['built with Vite', '/dist/index.html']] as const) {
  test(`FontsEntryLoadsBothTypefaces, ${how}`, async ({ page: p }) => {
    await p.goto(origin + path);
    // Only the Latin files: the page shows no other script.
    await expect.poll(() => loaded(p)).toEqual(['Inter', 'JetBrains Mono']);
    expect(names()).toEqual(['inter-latin', 'jetbrains-mono-latin']);

    // The smallest file of all, which a bundler would write into the stylesheet and the policy would then block
    // (a blocked font is a console error, and those fail the test).
    await p.evaluate(() => { document.querySelector('code')!.textContent = '\u0460'; });
    await expect.poll(names).toContain('jetbrains-mono-cyrillic-ext');
    await expect.poll(() => loaded(p)).toEqual(['Inter', 'JetBrains Mono', 'JetBrains Mono']);
  });
}

test('two copies from one address load each font file once', async ({ page: p }) => {
  await p.goto(`${origin}/twice.html`);
  await expect.poll(() => loaded(p)).toContain('JetBrains Mono');
  expect(names()).toEqual(['inter-latin', 'jetbrains-mono-latin']);
});

test('ThemeWithoutFontsEntryRequestsNoFont', async ({ page: p }) => {
  await p.goto(`${origin}/plain.html`);
  await p.waitForFunction(() => document.querySelector('void-button:defined'));
  expect(await p.evaluate(async () => (await document.fonts.ready).size), 'typefaces the theme declares').toBe(0);
  expect(fonts).toEqual([]);
  const rest = readdirSync(join(pkg, 'dist'), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.css') && !/^fonts(\.min)?\.css$/.test(f));
  expect(rest.length).toBeGreaterThan(100);
  expect(rest.filter((f) => /@font-face|\.woff2|fonts\.css/.test(readFileSync(join(pkg, 'dist', f), 'utf8'))), 'other stylesheets that load a font').toEqual([]);
});

test('FontSwapDoesNotShiftLayout', async ({ page: p }) => {
  expectedFailure('untracked:firefox-local-fallback', 'text is not drawn in the scaled font while Inter loads', { browsers: ['firefox'] });
  let release!: () => void;
  hold = new Promise((ok) => { release = ok; });
  await p.goto(`${origin}/linked.html`, { waitUntil: 'commit' });
  await p.waitForFunction(() => document.querySelector('void-button:defined'));
  await expect.poll(names).toEqual(['inter-latin', 'jetbrains-mono-latin']);
  const widths = () => p.evaluate(() => Object.entries({ headings: 'h1, h2', table: 'th, td', buttons: 'void-button', code: 'code' }).map(([kind, selector]) => ({
    kind,
    parts: [...document.querySelectorAll(selector)].map((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return { text: el.textContent!.trim(), width: range.getBoundingClientRect().width };
    }),
  })));
  const before = await widths();
  expect(await p.evaluate(() => [...document.fonts].some((f) => f.status === 'loaded' && !f.family.includes('Fallback'))), 'a font arrived too early').toBe(false);
  release();
  await expect.poll(() => loaded(p)).toEqual(['Inter', 'JetBrains Mono']);
  const after = await widths();

  // One scale fits the letters of a language on average, not each word: the headings, the table and the buttons are each
  // held to 1 px per 100 px over their text, and a single text to twice that, or 2 px when it is short.
  const sum = (list: { width: number }[]) => list.reduce((n, x) => n + x.width, 0);
  const kinds = after.map(({ kind, parts }, i) => ({ kind, per100: +(100 * (sum(before[i]!.parts) / sum(parts) - 1)).toFixed(2) }));
  expect(kinds.filter((k) => Math.abs(k.per100) > 1), 'text of a kind that moves by more than 1 px in 100').toEqual([]);
  const texts = after.flatMap(({ parts }, i) => parts.map(({ text, width }, j) => ({ text, width, px: +(before[i]!.parts[j]!.width - width).toFixed(2) })));
  expect(texts.filter((x) => Math.abs(x.px) > Math.max(2, x.width / 50)), 'a single text that moves by more than 2 px in 100').toEqual([]);
});

test('FontsPackageHoldsItsLicences', () => {
  for (const [file, holder] of [['LICENSE-Inter.txt', 'The Inter Project Authors'], ['LICENSE-JetBrains-Mono.txt', 'The JetBrains Mono Project Authors']] as const) {
    const text = readFileSync(join(pkg, 'dist/fonts', file), 'utf8');
    expect(text).toContain(holder);
    expect(text).toContain('SIL OPEN FONT LICENSE Version 1.1');
  }
});
