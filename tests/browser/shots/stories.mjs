// SPDX-License-Identifier: MIT
//
// The per-component stories, for regression only. Storybook is built for the
// checkout (`mise run storybook_build` -> storybook-static/), every story is
// photographed at 1440 and 390 px in dark and light in ONE look (the default
// theme), and the images join the capture as the `stories` group. The gallery
// keeps them out of its main view; the comparison counts them separately.
//
// Nothing here goes to the network: the preview's webfonts and icon font are
// requested from a CDN, so the requests are answered with the bundled fonts
// or refused.
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { HEIGHTS, SCHEMES, TOOLING_ROOT, WIDTHS, closeServer } from './lib.mjs';
import { MAX_TAKES, newContext, takeShot } from './browser.mjs';
import { safeName } from './names.mjs';
import { inShard } from './parts.mjs';
import { command } from './phases.mjs';

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.map': 'application/json' };

/**
 * Builds the checkout's Storybook, so the stories photographed are the ones of this checkout.
 * This is what `mise run storybook_build` runs after building the packages (which the callers
 * have done); it is not run through mise because a mise task started from inside a running mise
 * task of the same project can wait on it forever.
 */
export function buildStorybook(root, signal) {
  return command('pnpm', ['--filter', '@voidable/storybook', 'build'], { cwd: root, signal });
}

/** Serves a built Storybook. */
export async function serveStorybook(root) {
  const dir = join(root, 'storybook-static');
  if (!existsSync(join(dir, 'index.json'))) throw new Error(`${dir}/index.json is missing: run \`mise run storybook_build\` in ${root} first.`);
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const f = normalize(join(dir, path === '/' ? 'index.html' : path));
    if (!f.startsWith(dir) || !existsSync(f)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(readFileSync(f));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const stories = Object.values(JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')).entries).filter((e) => e.type === 'story');
  return { url: `http://127.0.0.1:${server.address().port}`, stories, close: () => closeServer(server) };
}

const fontFor = (url) => {
  const nm = join(TOOLING_ROOT, 'tests/browser/node_modules/@fontsource-variable');
  if (/inter/i.test(url)) return join(nm, 'inter/files/inter-latin-wght-normal.woff2');
  if (/jetbrains/i.test(url)) return join(nm, 'jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2');
  return null;
};

/**
 * Whether the story in the page is rendered and its `play` function has run, or it threw. Storybook shows a story before
 * it calls `play`, which may still open, fill in or load what the story is about. Runs in the page.
 */
function storyDone() {
  const { classList } = document.body;
  if (classList.contains('sb-show-errordisplay')) return true;
  // The phases after `play`. In "completing" Storybook waits up to five seconds for animations, which are off here. A
  // story whose `play` threw is "errored" until the error shows.
  const phase = window.__STORYBOOK_PREVIEW__?.currentRender?.phase;
  return classList.contains('sb-show-main') && ['played', 'completing', 'completed', 'afterEach', 'finished'].includes(phase);
}

/**
 * The shots of every story: [{ id, title, scheme, width, file }], written under outDir/stories/.
 * `shard` ({ index, count }) takes one shard of the stories (parts.mjs).
 * A shot is `unreliable` when every take of it went wrong and the last one was kept (`takeShot` in browser.mjs).
 * `broken` lists the ones not photographed because the story throws.
 * A retake names its images in `only` (a set of "<story id>.<scheme>.<width>") and photographs them `rounds`
 * times, each round under outDir/<round>/.
 */
export async function photographStories(browser, root, outDir, { look = 'void', jobs = 4, schemes = null, widths = null, prefixes = [], shard = null, only = null, rounds = 0, phases = null, signal = null } = {}) {
  const sb = await serveStorybook(root);
  const harness = readFileSync(join(TOOLING_ROOT, 'tests/browser/src/harness.js'), 'utf8');
  const { DETERMINISM_CSS } = await import('./lib.mjs');
  const shots = [];
  const failures = [];
  const broken = [];
  const all = sb.stories.filter((s) => inShard(s.id, shard) && (!prefixes.length || prefixes.some((p) => s.id.startsWith(p)))).flatMap((s) => SCHEMES.filter((x) => !schemes || schemes.has(x)).flatMap((scheme) => WIDTHS.filter((w) => !widths || widths.has(String(w))).map((width) => ({ s, scheme, width }))));
  const wanted = only ? all.filter(({ s, scheme, width }) => only.has(`${s.id}.${scheme}.${width}`)) : all;
  const queue = rounds ? Array.from({ length: rounds }, (_, i) => wanted.map((w) => ({ ...w, round: i + 1 }))).flat() : wanted;
  let next = 0;
  const contexts = new Map();
  const contextFor = async (scheme, width) => {
    const key = `${scheme}-${width}`;
    if (!contexts.has(key)) {
      const context = await newContext(browser, { width, scheme });
      await context.addInitScript(harness);
      await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => {
        const font = fontFor(route.request().url());
        return font ? route.fulfill({ status: 200, contentType: 'font/woff2', body: readFileSync(font) }) : route.abort();
      });
      contexts.set(key, context);
    }
    return contexts.get(key);
  };
  const worker = async () => {
    while (next < queue.length && !signal?.aborted) {
      const item = queue[next++];
      const { s, scheme, width, round, take = 1 } = item;
      const rel = `${round ? `${round}/` : ''}stories/${safeName(s.id)}/${look}.${scheme}.${width}.png`;
      const finished = phases?.start(rel);
      let page;
      try {
        page = await (await contextFor(scheme, width)).newPage();
        const url = `${sb.url}/iframe.html?id=${encodeURIComponent(s.id)}&viewMode=story&globals=${encodeURIComponent(`theme:${scheme};voidTheme:${look === 'void' ? 'void' : look}`)}`;
        await page.goto(url, { waitUntil: 'load' });
        await page.addStyleTag({ content: DETERMINISM_CSS });
        await page.waitForFunction(storyDone, null, { timeout: 15000 });
        // A story that throws shows Storybook's error screen. Its stack trace holds this server's port and hashed
        // file names, so a photograph of it differs on every run: it is reported, not photographed.
        const error = await page.evaluate(() => (document.body.classList.contains('sb-show-errordisplay') ? document.getElementById('error-message')?.textContent?.trim() || 'the story failed to render' : null));
        if (error) {
          broken.push(`${rel}: ${error.split('\n')[0]}`);
          continue;
        }
        await page.evaluate(async () => {
          await document.fonts.ready;
          if (window.__settle) await window.__settle(document);
        });
        const reliable = await takeShot(page, join(outDir, rel));
        if (!reliable && take < MAX_TAKES) {
          queue.push({ ...item, take: take + 1 });
          continue;
        }
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        shots.push({ page: `story:${s.id}`, look, scheme, width, file: rel, height, group: 'stories', title: s.title ? `${s.title} / ${s.name}` : s.id, ...(reliable ? {} : { unreliable: true }) });
      } catch (err) {
        failures.push(`${rel}: ${String(err.message).split('\n')[0]}`);
      } finally {
        await page?.close();
        finished?.();
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, jobs) }, worker));
  for (const c of contexts.values()) await c.close();
  await sb.close();
  return { shots, failures, broken, stories: sb.stories.map((s) => ({ id: `story:${s.id}`, title: s.title ? `${s.title} / ${s.name}` : s.id, group: 'stories' })), heights: HEIGHTS };
}
