// SPDX-License-Identifier: MIT
//
// `@voidable/model-viewer`: real files in real WebGL, the pointer, the wheel and the keys, and what it gives back.
import { test as base, expect, type Page } from '../helpers/test';
import { addAxe } from '../helpers/axe';
import { boardGlb } from '../../../packages/model-viewer/scripts/glb';

/**
 * Firefox has no WebGL on a machine without a GPU unless it is told to draw in software, through EGL
 * (libEGL and Mesa's driver, which `mise run test:browser:install -- --with-deps` adds on Debian and Ubuntu).
 */
const softwareWebGL = (browserName: string) =>
  browserName === 'firefox' && process.platform === 'linux'
    ? { env: { ...process.env, MOZ_WEBGL_FORCE_EGL: '1' } as Record<string, string>, firefoxUserPrefs: { 'webgl.force-enabled': true } }
    : {};

/**
 * Draws one point on a bare canvas before the first test of each worker. The first WebGL context of a browser
 * loads the graphics driver and starts its shader compiler, and the page is blocked meanwhile: on a busy machine
 * for longer than an assertion waits. `timeout` gives this its own time, so none of it counts against a test.
 */
const test = base.extend<{}, { webGLStarted: void }>({
  webGLStarted: [async ({ browser }, use) => {
    const page = await browser.newPage();
    await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2', { alpha: true, antialias: true, depth: true });
      // No WebGL here: the tests say so, with the viewer's own message.
      if (!gl) return;
      const program = gl.createProgram()!;
      for (const [type, source] of [
        [gl.VERTEX_SHADER, 'void main() { gl_Position = vec4(0, 0, 0, 1); gl_PointSize = 1.0; }'],
        [gl.FRAGMENT_SHADER, 'void main() { gl_FragColor = vec4(1); }'],
      ] as const) {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      gl.useProgram(program);
      gl.drawArrays(gl.POINTS, 0, 1);
      // Reading a pixel back waits until it is drawn.
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    });
    await page.close();
    await use();
  }, { scope: 'worker', auto: true, timeout: 60_000 }],
});
test.use({
  launchOptions: [async ({ browserName, launchOptions }, use) => { await use({ ...launchOptions, ...softwareWebGL(browserName) }); }, { scope: 'worker' }],
});

const cube = '#cube';
const view = (id = 'cube') => `#${id} > canvas`;

type ModelEvent = { type: string; id: string; format?: string; triangles?: number; size?: object; code?: string; warnings?: string[]; layers?: number[] };
type Camera = { target: number[]; distance: number; azimuth: number; polar: number };

const events = (page: Page, id: string): Promise<ModelEvent[]> => page.evaluate((i) => (window as any).modelEvents.filter((e: any) => e.id === i), id);
/** The public camera, as angles around the target. */
const camera = (page: Page, id = 'cube'): Promise<Camera> =>
  page.evaluate((i) => {
    const { position: p, target: t } = (document.getElementById(i) as any).camera;
    const away = [p.x - t.x, p.y - t.y, p.z - t.z];
    const distance = Math.hypot(...away);
    // Without the last digits, which the way through the position costs.
    const tidy = (v: number) => Math.round(v * 1e6) / 1e6 + 0;
    return { target: [t.x, t.y, t.z], distance: tidy(distance), azimuth: tidy(Math.atan2(away[1], away[0])), polar: tidy(Math.acos(away[2] / distance)) };
  }, id);
type Reach = { left: number; right: number; down: number; up: number };
/**
 * How far the corners of the part's box reach from the middle of the picture, from the public camera: 1 is its edge, and
 * a corner behind the camera is infinitely far out. `box`: of something else than the whole part.
 */
const reach = (page: Page, id = 'cube', box?: { min: number[]; max: number[] }): Promise<Reach> => page.evaluate(([i, bounds]) => {
  const el = document.getElementById(i as string) as any;
  const { position: p, target: t, up: u, fov } = el.camera;
  const { min, max } = (bounds ?? el._shown.model) as { min: number[]; max: number[] };
  const canvas = el.querySelector('canvas');
  const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const ahead = [t.x - p.x, t.y - p.y, t.z - p.z].map((v, _, all) => v / Math.hypot(...all));
  const up = [u.x, u.y, u.z];
  const right = [ahead[1]! * up[2]! - ahead[2]! * up[1]!, ahead[2]! * up[0]! - ahead[0]! * up[2]!, ahead[0]! * up[1]! - ahead[1]! * up[0]!];
  const tall = Math.tan((fov * Math.PI) / 360);
  const wide = (tall * canvas.clientWidth) / canvas.clientHeight;
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => {
    const d = [(c & 1 ? max : min)[0] - p.x, (c & 2 ? max : min)[1] - p.y, (c & 4 ? max : min)[2] - p.z];
    const depth = dot(d, ahead);
    return depth > 0 ? [dot(d, right) / depth / wide, dot(d, up) / depth / tall] : [Infinity, Infinity];
  });
  const [x, y] = [0, 1].map((axis) => corners.map((c) => c[axis]!));
  return { left: -Math.min(...x!), right: Math.max(...x!), down: -Math.min(...y!), up: Math.max(...y!) };
}, [id, box] as const);
/** How many times as far away the camera is as the closest it comes to a part it frames. `box`: as in `reach`. */
const closeness = (page: Page, id: string, box?: { min: number[]; max: number[] }): Promise<number> => page.evaluate(([i, bounds]) => {
  const el = document.getElementById(i as string) as any;
  const { position: p, target: t, fov } = el.camera;
  const { min, max } = (bounds ?? el._shown.model) as { min: number[]; max: number[] };
  const canvas = el.querySelector('canvas');
  const half = Math.atan(Math.tan((fov * Math.PI) / 360) * Math.min(1, canvas.clientWidth / canvas.clientHeight));
  const radius = Math.hypot(...[0, 1, 2].map((axis) => max[axis]! - min[axis]!)) / 2;
  return Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z) / ((0.6 * radius) / 0.87 / Math.sin(half));
}, [id, box] as const);
/**
 * All of the part is in the picture and the space is even on both sides. It fills the direction that has less room, or
 * the camera is exactly as close as it comes: `limited` says which of the two it has to be, where that is known.
 */
async function expectFramed(page: Page, id: string, named: string, limited?: boolean): Promise<void> {
  const { left, right, down, up } = await reach(page, id);
  expect(Math.max(left, right, down, up), `${named}: in the picture, with a space around it`).toBeLessThan(0.875);
  const close = await closeness(page, id);
  expect(close, `${named}: no closer than the camera comes`).toBeGreaterThan(1 - 1e-4);
  const atLimit = close < 1 + 1e-4;
  if (limited !== undefined) expect(atLimit, `${named}: as close as the camera comes`).toBe(limited);
  if (!atLimit) expect(Math.max(left + right, down + up) / 2, `${named}: fills the picture`).toBeGreaterThan(0.84);
  expect(Math.abs(left - right), `${named}: as much space left as right`).toBeLessThan(0.03);
  expect(Math.abs(down - up), `${named}: as much space below as above`).toBeLessThan(0.03);
}
const draws = (page: Page): Promise<number> => page.evaluate(() => (window as any).gpu.draws);
const frames = (page: Page, n = 3) => page.evaluate(async (count) => { for (let i = 0; i < count; i++) await new Promise((r) => requestAnimationFrame(r)); }, n);

/** Where the page is scrolled to, once it has stopped: a wheel may scroll it smoothly, over several frames. */
const scrollStopped = (page: Page) => page.evaluate(async () => {
  let [at, still] = [scrollY, 0];
  while (still < 20) {
    await new Promise((r) => requestAnimationFrame(r));
    still = scrollY === at ? still + 1 : 0;
    at = scrollY;
  }
  return at;
});

async function open(page: Page, query = ''): Promise<void> {
  // Framing is animated otherwise; one test below looks at that.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/model-viewer${query}`);
  await expect(page.locator(cube)).toHaveAttribute('state', /^(rendered|error)$/);
  // Fails here with the viewer's own code and message, rather than waiting for a part that will not show.
  expect((await events(page, 'cube')).filter(({ type }) => type === 'void-error'), 'the viewer could not show its part').toEqual([]);
  await expect(page.locator(cube)).toHaveAttribute('state', 'rendered');
}

/** Adds a viewer with these attributes and waits for its first event. */
async function add(page: Page, id: string, attributes: Record<string, string>): Promise<ModelEvent> {
  await page.evaluate(([i, attrs]) => {
    const el = document.createElement('void-model-viewer');
    el.id = i as string;
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    document.getElementById('extra')!.append(el);
  }, [id, attributes] as const);
  await expect.poll(async () => (await events(page, id)).length).toBeGreaterThan(0);
  return (await events(page, id))[0];
}

/** The share of the view that is drawn on, and the colours of the most saturated pixels. */
const pixels = (page: Page, id: string) =>
  page.evaluate(async (i) => {
    const el = document.getElementById(i) as any;
    const canvas = el.querySelector('canvas') as HTMLCanvasElement;
    const copy = document.createElement('canvas');
    copy.width = canvas.width;
    copy.height = canvas.height;
    const ctx = copy.getContext('2d')!;
    // The drawing buffer is only there until the frame ends.
    el.wireframe = !el.wireframe;
    el.wireframe = !el.wireframe;
    el.setAttribute('grid-cell', String(10 + Math.random() / 1e6));
    await el.updateComplete;
    await new Promise<void>((r) => requestAnimationFrame(() => { ctx.drawImage(canvas, 0, 0); r(); }));
    const { data } = ctx.getImageData(0, 0, copy.width, copy.height);
    let drawn = 0;
    const seen = { blue: 0, orange: 0, green: 0, grey: 0 };
    for (let p = 0; p < data.length; p += 4) {
      const [r, g, b, a] = data.slice(p, p + 4);
      if (a < 250) continue;
      drawn++;
      if (b > r + 60 && b > g + 30) seen.blue++;
      else if (r > g + 40 && g > b + 30) seen.orange++;
      else if (g > r + 40 && g > b + 10) seen.green++;
      else if (Math.abs(r - g) < 12 && Math.abs(g - b) < 12) seen.grey++;
    }
    return { drawn: drawn / (data.length / 4), ...seen };
  }, id);

/** Presses at the middle of the view, moves by (dx, dy) and releases. */
async function drag(page: Page, dx: number, dy: number, options: { button?: 'left' | 'right'; shift?: boolean } = {}): Promise<void> {
  const box = (await page.locator(view()).boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  if (options.shift) await page.keyboard.down('Shift');
  await page.mouse.move(x, y);
  await page.mouse.down({ button: options.button });
  await page.mouse.move(x + dx / 2, y + dy / 2);
  await page.mouse.move(x + dx, y + dy);
  await page.mouse.up({ button: options.button });
  if (options.shift) await page.keyboard.up('Shift');
}

test('STL: the part, its size as text and its name', async ({ page }) => {
  await open(page);
  expect(await events(page, 'cube')).toEqual([{ type: 'void-load', id: 'cube', format: 'stl', triangles: 280, size: { x: 20, y: 20, z: 20 }, warnings: [] }]);
  await expect(page.locator(cube)).toHaveAttribute('data-size', '20x20x20');
  const img = page.getByRole('img', { name: 'Calibration cube' });
  await expect(img).toBeVisible();
  await expect(img).toHaveAccessibleDescription('20 × 20 × 20 mm');
  const shown = await pixels(page, 'cube');
  expect(shown.drawn).toBeGreaterThan(0.1);
  expect(shown.grey).toBeGreaterThan(5000);
});

test('3MF: two objects where the build items put them, in their own colours', async ({ page }) => {
  await open(page);
  expect(await add(page, 'dial', { src: '/models/dial.3mf' })).toEqual({ type: 'void-load', id: 'dial', format: '3mf', triangles: 204, size: { x: 40, y: 40, z: 9 }, warnings: [] });
  const shown = await pixels(page, 'dial');
  expect(shown.blue).toBeGreaterThan(5000);
  expect(shown.orange).toBeGreaterThan(300);
});

test('OBJ: up axis, unit and the colours of its MTL', async ({ page }) => {
  await open(page);
  expect(await add(page, 'clip', { src: '/models/clip.obj', mtl: '/models/clip.mtl', up: 'y', units: 'cm' })).toEqual({ type: 'void-load', id: 'clip', format: 'obj', triangles: 28, size: { x: 240, y: 160, z: 100 }, warnings: [] });
  await expect(page.locator('#clip')).toHaveAttribute('data-size', '240x160x100');
  expect((await pixels(page, 'clip')).green).toBeGreaterThan(3000);
});

test('STEP: an assembly, read in a worker by a module that loads with the first file', async ({ page }) => {
  const fetched: string[] = [];
  page.on('request', (request) => { if (/step/.test(request.url())) fetched.push(new URL(request.url()).pathname); });
  await open(page);
  await add(page, 'dial', { src: '/models/dial.3mf' });
  expect(fetched).toEqual([]);

  const worker = page.waitForEvent('worker');
  expect(await add(page, 'step', { src: '/models/fixture.step' })).toMatchObject({ type: 'void-load', format: 'step', size: { x: 60, y: 30, z: 20 } });
  expect((await worker).url()).toContain('step-worker');
  const shown = await pixels(page, 'step');
  expect(shown.blue).toBeGreaterThan(3000);
  expect(shown.orange).toBeGreaterThan(300);

  // The module stays for the next file.
  await add(page, 'again', { src: '/models/fixture.step' });
  expect(fetched.filter((path) => path.endsWith('.wasm.gz'))).toHaveLength(1);
});

test('STEP: the reader from an address the application gives, and one that is not there', async ({ page }) => {
  await open(page);
  await page.route('**/elsewhere/reader.gz', async (route) => route.fulfill({ response: await route.fetch({ url: new URL('/build/model-viewer/step.wasm.gz', page.url()).href }) }));
  await page.route('**/gone/reader.gz', (route) => route.fulfill({ status: 404, body: '' }));
  const from = (wasmUrl: string) => page.evaluate(async (url) => {
    const { stepFormat, VoidModelViewer } = await import('/build/model-viewer/index.js' as string);
    VoidModelViewer.registerFormat(stepFormat({ wasmUrl: url }));
  }, wasmUrl);
  await from('/gone/reader.gz');
  expect(await add(page, 'gone', { src: '/models/fixture.step' })).toMatchObject({ type: 'void-error', code: 'FETCH_FAILED' });
  await from('/elsewhere/reader.gz');
  expect(await add(page, 'elsewhere', { src: '/models/fixture.step' })).toMatchObject({ type: 'void-load', format: 'step' });
});

/**
 * Keeps the next worker reading for as long as it lives: it runs, but the file sent to it does not arrive. Without
 * this a small file can be read before the test has done anything about it. The workers after it are left alone.
 * Returns a wait for the moment the file is sent.
 */
async function neverFinishReading(page: Page): Promise<() => Promise<void>> {
  await page.evaluate(() => {
    const { postMessage } = Worker.prototype;
    (window as any).fileSent = new Promise<void>((resolve) => {
      Worker.prototype.postMessage = () => {
        Worker.prototype.postMessage = postMessage;
        resolve();
      };
    });
  });
  return () => page.evaluate(() => (window as any).fileSent);
}

test('STEP: another part takes the place of one that is still being read', async ({ page }) => {
  await open(page);
  const fileSent = await neverFinishReading(page);
  const worker = page.waitForEvent('worker');
  await page.evaluate(() => {
    const el = document.createElement('void-model-viewer');
    el.id = 'swapped';
    el.setAttribute('src', '/models/fixture.step');
    document.getElementById('extra')!.append(el);
  });
  await worker;
  await fileSent();
  await page.locator('#swapped').evaluate((el) => el.setAttribute('src', '/models/dial.3mf'));
  await expect.poll(() => page.workers().length, 'the worker is closed').toBe(0);
  await expect(page.locator('#swapped')).toHaveAttribute('state', 'rendered');
  await frames(page);
  expect((await events(page, 'swapped')).map(({ type, format }) => [type, format])).toEqual([['void-load', '3mf']]);
});

/** Serves the sample with one side of its plate on a surface the file does not hold. */
const breakStep = (page: Page) =>
  page.route('**/broken.step', async (route) => {
    const file = await (await route.fetch({ url: new URL('/models/fixture.step', page.url()).href })).text();
    await route.fulfill({ body: file.replace(/(ADVANCED_FACE\('',\([^)]*\),)#\d+/, '$1#99999') });
  });

test('STEP: a part with a face missing says so, in the event, in the view and as an attribute', async ({ page }) => {
  await open(page);
  await breakStep(page);
  const loaded = await add(page, 'broken', { src: '/broken.step' });
  expect(loaded).toMatchObject({ type: 'void-load', format: 'step', warnings: [expect.stringMatching(/shown with 7 of its 8 faces/)] });
  const el = page.locator('#broken');
  const status = el.getByRole('status');
  await expect(status).toHaveText('Some of this model could not be read.');
  await expect(status).toBeVisible();
  await expect(el).toHaveAttribute('data-incomplete', '');
  await expect(el).toHaveAttribute('state', 'rendered');
  expect((await pixels(page, 'broken')).blue).toBeGreaterThan(1000);

  // Next to the dimensions too, where a lazy view or one with a poster keeps one line; and without them.
  for (const change of [{ loading: 'lazy' }, { 'hide-dimensions': '' }]) {
    await el.evaluate((e, attributes) => { for (const [name, value] of Object.entries(attributes)) e.setAttribute(name, value); }, change);
    await expect(el).toHaveAttribute('state', 'rendered');
    await expect(status).toBeVisible();
  }

  // The whole file takes it back.
  await el.evaluate((e) => e.setAttribute('src', '/models/fixture.step'));
  await expect.poll(async () => (await events(page, 'broken')).at(-1)).toMatchObject({ type: 'void-load', warnings: [] });
  await expect(status).toHaveText('');
  await expect(el).not.toHaveAttribute('data-incomplete');
});

test('STEP: a still of it, also of a view that is not on the page', async ({ page }) => {
  await open(page);
  const seen = await page.evaluate(async () => {
    const el = document.createElement('void-model-viewer') as any;
    el.hidden = true;
    el.model = new File([await (await fetch('/models/fixture.step')).arrayBuffer()], 'fixture.step');
    document.getElementById('extra')!.append(el);
    await new Promise((resolve, reject) => { el.addEventListener('void-load', resolve); el.addEventListener('void-error', (e: CustomEvent) => reject(new Error(e.detail.message))); });
    const picture = await createImageBitmap(await el.toBlob({ type: 'image/png', width: 320, height: 240, background: 'transparent' }));
    const ctx = Object.assign(document.createElement('canvas'), { width: 320, height: 240 }).getContext('2d')!;
    ctx.drawImage(picture, 0, 0);
    const { data } = ctx.getImageData(0, 0, 320, 240);
    const counts = { width: picture.width, height: picture.height, blue: 0, orange: 0 };
    for (let p = 0; p < data.length; p += 4) {
      const [r, g, b, a] = data.slice(p, p + 4);
      if (a < 250) continue;
      if (b > r + 60 && b > g + 30) counts.blue++;
      else if (r > g + 40 && g > b + 30) counts.orange++;
    }
    return counts;
  });
  expect(seen).toMatchObject({ width: 320, height: 240 });
  expect(seen.blue).toBeGreaterThan(3000);
  expect(seen.orange).toBeGreaterThan(300);
});

test('STEP, lazy with a poster: no reader and no worker before it is near, and none left when it goes', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => { if (/step/.test(request.url())) asked.push(new URL(request.url()).pathname); });
  // The reader is slow, so that the view leaves while it comes.
  let go!: () => void;
  const slow = new Promise<void>((resolve) => { go = resolve; });
  let held = true;
  await page.route('**/step.wasm.gz', async (route) => { if (held) await slow; await route.continue().catch(() => {}); });
  await page.goto('/model-viewer-lazy?only=far');
  const far = page.locator('#far');
  await far.evaluate((el) => {
    el.setAttribute('src', '/models/fixture.step');
    el.insertAdjacentHTML('beforeend', '<void-model-viewer-poster><img alt="A still" src="data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'400\' height=\'300\'/%3E"></void-model-viewer-poster>');
  });
  await frames(page, 10);
  await expect(far).toHaveAttribute('state', 'waiting');
  expect(asked).toEqual([]);
  expect(page.workers()).toEqual([]);

  // Out of sight while the reader comes: the download stops.
  const stopped = page.waitForEvent('requestfailed', (request) => request.url().endsWith('/step.wasm.gz'));
  const started = page.waitForRequest('**/step.wasm.gz');
  await far.evaluate((el) => el.scrollIntoView());
  await started;
  await expect(far.getByRole('img', { name: 'A still' })).toBeVisible();
  await page.evaluate(() => scrollTo(0, 0));
  await expect(far).toHaveAttribute('state', 'waiting');
  await stopped;
  held = false;
  go();

  // Out of sight while the worker reads: the worker ends.
  const fileSent = await neverFinishReading(page);
  const worker = page.waitForEvent('worker');
  await far.evaluate((el) => el.scrollIntoView());
  await worker;
  await fileSent();
  await page.evaluate(() => scrollTo(0, 0));
  await expect(far).toHaveAttribute('state', 'waiting');
  await expect.poll(() => page.workers().length, 'the worker is closed').toBe(0);

  // And it still loads, once it stays.
  await far.evaluate((el) => el.scrollIntoView());
  await expect(far).toHaveAttribute('state', 'rendered');
  await expect(far.getByRole('img', { name: 'A still' })).toBeHidden();
  await expect(far).toHaveAttribute('data-size', '60x30x20');
  expect(await page.evaluate(() => (window as any).lostEvents)).toBe(0);
});

test("STEP: under a Content Security Policy, with 'wasm-unsafe-eval' and without it", async ({ page, allowPageErrors }) => {
  // Firefox logs the refusal.
  allowPageErrors.value = true;
  let sources = "'wasm-unsafe-eval'";
  await page.route('**/{model-viewer,build/**/step-worker.js}', async (route) => {
    const response = await route.fetch();
    // 'unsafe-inline' is for the script of this page, and allows no WebAssembly.
    await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': `script-src 'self' 'unsafe-inline' ${sources}` } });
  });
  await open(page);
  expect(await add(page, 'allowed', { src: '/models/fixture.step' })).toMatchObject({ type: 'void-load', format: 'step' });
  sources = '';
  await open(page);
  expect(await add(page, 'refused', { src: '/models/fixture.step' })).toMatchObject({ type: 'void-error', code: 'PARSE_FAILED' });
});

/** How far down the view the orange and the blue pixels are on average, from 0 to 1. */
const heights = (page: Page, id: string) =>
  page.evaluate(async (i) => {
    const picture = await createImageBitmap(await (document.getElementById(i) as any).toBlob({ type: 'image/png', background: 'white', width: 400, height: 300 }));
    const ctx = Object.assign(document.createElement('canvas'), { width: 400, height: 300 }).getContext('2d')!;
    ctx.drawImage(picture, 0, 0);
    const { data } = ctx.getImageData(0, 0, 400, 300);
    const [orange, blue] = [[0, 0], [0, 0]];
    for (let p = 0; p < data.length; p += 4) {
      const [r, g, b] = data.slice(p, p + 3);
      const seen = r > g + 40 && g > b + 30 ? orange : b > r + 60 && b > g + 30 ? blue : null;
      if (!seen) continue;
      seen[0]++;
      seen[1] += Math.floor(p / 1600) / 300;
    }
    return { orange: orange[1] / orange[0], blue: blue[1] / blue[0] };
  }, id);

test('GlbFromAddress: parts in their own colours, the right way up, read in a worker that loads with the first file', async ({ page }) => {
  const fetched: string[] = [];
  page.on('request', (request) => { if (/glb/.test(request.url())) fetched.push(new URL(request.url()).pathname); });
  await open(page);
  await add(page, 'dial', { src: '/models/dial.3mf' });
  expect(fetched).toEqual([]);

  const worker = page.waitForEvent('worker');
  // Millimetres, and as high as the pins are, without `units` or `up`; and `up` does not tip it over.
  for (const [id, up] of [['glb', {}], ['tipped', { up: 'y' }]] as const) {
    expect(await add(page, id, { src: '/models/fixture.glb', ...up })).toEqual({ type: 'void-load', id, format: 'glb', triangles: 1160, size: { x: 60, y: 30, z: 20 }, warnings: [] });
    await expect(page.locator(`#${id}`)).toHaveAttribute('data-size', '60x30x20');
    const shown = await pixels(page, id);
    expect(shown.blue).toBeGreaterThan(3000);
    expect(shown.orange).toBeGreaterThan(300);
    const { orange, blue } = await heights(page, id);
    expect(orange, 'the pins stand on the plate').toBeLessThan(blue - 0.05);
  }
  expect((await worker).url()).toContain('glb-worker');
  expect(fetched.some((path) => path.endsWith('/glb-worker.js'))).toBe(true);
  expect(page.workers()).toHaveLength(0);
});

test('GlbReplacesStep: the same part stands in the same place, under the same camera', async ({ page }) => {
  await open(page);
  await page.locator(cube).evaluate((el) => el.setAttribute('src', '/models/fixture.step'));
  await expect.poll(async () => (await events(page, 'cube')).length).toBe(2);
  await drag(page, 50, 20);
  const [before, stood] = [await camera(page), await heights(page, 'cube')];
  await page.locator(cube).evaluate((el) => el.setAttribute('src', '/models/fixture.glb'));
  await expect.poll(async () => (await events(page, 'cube')).length).toBe(3);
  const [step, glb] = (await events(page, 'cube')).slice(1);
  expect([step.format, glb.format]).toEqual(['step', 'glb']);
  expect(glb.size).toEqual(step.size);
  expect(await camera(page)).toEqual(before);
  const stands = await heights(page, 'cube');
  expect(stands.orange).toBeCloseTo(stood.orange, 2);
  expect(stands.blue).toBeCloseTo(stood.blue, 2);
});

test('GlbSelect: a click names the part, and selection highlights it', async ({ page }) => {
  await open(page);
  await add(page, 'glb', { src: '/models/fixture.glb' });
  await page.evaluate(() => {
    const el = document.getElementById('glb') as any;
    el.addEventListener('void-select', (e: CustomEvent) => { (window as any).picked = e.detail; });
    // Straight down on the plate, between the pins.
    el.camera = { position: { x: 30, y: 14.9, z: 200 }, target: { x: 30, y: 15, z: 8 } };
  });
  await frames(page);
  await page.locator(view('glb')).click();
  await expect.poll(() => page.evaluate(() => (window as any).picked)).toMatchObject({ value: 'Plate' });
  const { point } = await page.evaluate(() => (window as any).picked.item);
  expect(point.z).toBeCloseTo(8, 1);
  const before = await pixels(page, 'glb');
  await page.evaluate(() => { (document.getElementById('glb') as any).selection = ['Pin 1', 'Pin 2']; });
  await frames(page);
  expect((await pixels(page, 'glb')).orange).toBeLessThan(before.orange / 2);
});

test('GlbBroken: bytes from the application, cut short, and a part in another file', async ({ page }) => {
  await open(page);
  const load = async (how: 'whole' | 'cut' | 'elsewhere') => {
    const n = (await events(page, 'cube')).length;
    await page.evaluate(async (which) => {
      const bytes = await (await fetch('/models/fixture.glb')).arrayBuffer();
      const other = JSON.stringify({ asset: { version: '2.0' }, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }], bufferViews: [{ buffer: 0, byteLength: 36 }], buffers: [{ uri: 'part.bin', byteLength: 36 }] });
      (document.getElementById('cube') as any).model = which === 'whole' ? bytes : which === 'cut' ? bytes.slice(0, 9000) : new File([other], 'part.gltf');
    }, how);
    await expect.poll(async () => (await events(page, 'cube')).length).toBe(n + 1);
    return (await events(page, 'cube')).at(-1);
  };
  expect(await load('cut')).toMatchObject({ type: 'void-error', code: 'PARSE_FAILED', message: expect.stringContaining('cut short') });
  expect(await load('whole')).toMatchObject({ type: 'void-load', format: 'glb' });
  expect(await load('elsewhere')).toMatchObject({ type: 'void-error', code: 'PARSE_FAILED', message: expect.stringContaining('Export the model as GLB') });
});

test('a format it does not read says so', async ({ page }) => {
  await open(page);
  await page.route('**/bracket.sldprt', (route) => route.fulfill({ body: 'something else entirely' }));
  expect(await add(page, 'other', { src: '/models/bracket.sldprt' })).toMatchObject({ type: 'void-error', code: 'UNSUPPORTED_FORMAT' });
  await expect(page.locator('#other').getByRole('status')).toHaveText('This kind of file cannot be shown here.');
});

test('a file that is not a model says so, and the next one shows', async ({ page }) => {
  await open(page);
  expect(await add(page, 'bad', { src: '/models/clip.mtl', format: 'stl' })).toMatchObject({ type: 'void-error', code: 'PARSE_FAILED' });
  await expect(page.locator('#bad').getByRole('status')).toHaveText('Could not read this model.');
  expect(await add(page, 'zip', { src: '/models/clip.mtl', format: '3mf' })).toMatchObject({ type: 'void-error', code: 'PARSE_FAILED' });
  await page.locator('#bad').evaluate((el) => { el.removeAttribute('format'); el.setAttribute('src', '/models/clip.obj'); });
  await expect(page.locator('#bad[state="rendered"]')).toHaveCount(1);
  await expect(page.locator('#bad').getByRole('status')).toHaveText('');
});

test('without WebGL it says so, and does not keep loading', async ({ page }) => {
  await page.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: any[]) {
      if (!String(args[0]).startsWith('webgl')) return (getContext as any).apply(this, args);
      this.dispatchEvent(new WebGLContextEvent('webglcontextcreationerror', { statusMessage: 'No driver.' }));
      return null;
    } as any;
  });
  await page.goto('/model-viewer');
  await expect(page.locator(cube)).toHaveAttribute('state', 'error');
  const status = page.locator(cube).getByRole('status');
  await expect(status).toBeVisible();
  await expect(status).toHaveText('This browser cannot show 3D graphics.');
  await expect(page.getByText('Calibration cube')).toBeVisible();
  expect(await events(page, 'cube')).toEqual([{ type: 'void-error', id: 'cube', code: 'WEBGL_UNAVAILABLE', message: 'WebGL 2 is not available. No driver.' }]);
});

test('dragging turns the part; the right button and Shift move it', async ({ page }) => {
  await open(page);
  const start = await camera(page);
  await drag(page, 80, 40);
  const turned = await camera(page);
  expect(turned.azimuth).toBeLessThan(start.azimuth);
  expect(turned.polar).toBeLessThan(start.polar);
  expect(turned.target).toEqual(start.target);

  await drag(page, 60, 0, { button: 'right' });
  const moved = await camera(page);
  expect(moved.target).not.toEqual(turned.target);
  expect([moved.azimuth, moved.polar]).toEqual([turned.azimuth, turned.polar]);

  await drag(page, -60, 0, { shift: true });
  const back = await camera(page);
  back.target.forEach((v, i) => expect(v).toBeCloseTo(turned.target[i], 5));

  await page.locator(view()).dblclick();
  const framed = await camera(page);
  await expectFramed(page, 'cube', 'after a double-click', false);
  expect(framed.azimuth).toBeCloseTo(turned.azimuth);
  await page.getByRole('button', { name: 'Reset view' }).click();
  expect(await camera(page)).toEqual(start);
});

test('the wheel scrolls the page until the view is in use, then zooms', async ({ page }) => {
  await open(page);
  const start = await camera(page);
  const box = (await page.locator(view()).boundingBox())!;
  await page.mouse.move(box.x + 100, box.y + 100);
  await page.mouse.wheel(0, 40);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  expect(await camera(page)).toEqual(start);

  await page.mouse.click(box.x + 100, box.y + 100);
  const scrolled = await scrollStopped(page);
  await page.mouse.wheel(0, -100);
  await expect.poll(async () => (await camera(page)).distance).toBeLessThan(start.distance);
  expect((await camera(page)).target).not.toEqual(start.target);
  expect(await scrollStopped(page)).toBe(scrolled);
});

test('the keys, and an application that takes one', async ({ page }) => {
  await open(page);
  const canvas = page.locator(view());
  await page.locator(cube).evaluate((el: HTMLElement) => el.focus());
  await expect(canvas).toBeFocused();
  const start = await camera(page);
  const after = async (key: string) => { await canvas.press(key); return camera(page); };
  expect((await after('ArrowRight')).azimuth).toBeLessThan(start.azimuth);
  expect((await after('ArrowLeft')).azimuth).toBeCloseTo(start.azimuth);
  expect((await after('ArrowDown')).polar).toBeLessThan(start.polar);
  expect((await after('Shift+ArrowUp')).target).not.toEqual(start.target);
  expect((await after('+')).distance).toBeLessThan(start.distance);
  expect((await after('-')).distance).toBeCloseTo(start.distance);
  expect(await after('Home')).toEqual(start);
  expect(await page.evaluate(() => scrollY)).toBe(0);

  await page.locator(cube).evaluate((el) => el.addEventListener('keydown', (e) => e.preventDefault(), { capture: true }));
  expect(await after('ArrowRight')).toEqual(start);
});

test('another src takes the place of the part and leaves the camera', async ({ page }) => {
  await open(page);
  await drag(page, 50, 20);
  const before = await camera(page);
  await page.locator(cube).evaluate((el) => el.setAttribute('src', '/models/clip.obj'));
  await expect.poll(async () => (await events(page, 'cube')).length).toBe(2);
  expect((await events(page, 'cube'))[1]).toMatchObject({ type: 'void-load', format: 'obj' });
  expect(await camera(page)).toEqual(before);
  await expect(page.locator(cube)).toHaveAttribute('data-size', '24x16x10');
});

test('a file from the application, and one large enough for the worker', async ({ page }) => {
  await open(page);
  const workers: string[] = [];
  page.on('worker', (w) => workers.push(w.url()));
  await page.evaluate(async () => {
    const el = document.getElementById('cube') as any;
    el.model = new File([await (await fetch('/models/dial.3mf')).arrayBuffer()], 'dial.3mf');
  });
  await expect.poll(async () => (await events(page, 'cube')).at(-1)).toMatchObject({ format: '3mf' });
  expect(workers).toEqual([]);
  await page.evaluate(() => {
    const count = 30_000;
    const view = new DataView(new ArrayBuffer(84 + 50 * count));
    view.setUint32(80, count, true);
    for (let i = 0; i < count; i++) [i % 100, 0, 0, i % 100, 5, 0, i % 100, 0, 5].forEach((v, j) => view.setFloat32(96 + 50 * i + 4 * j, v, true));
    (document.getElementById('cube') as any).model = view.buffer;
  });
  await expect.poll(async () => (await events(page, 'cube')).at(-1)).toMatchObject({ format: 'stl', triangles: 30_000, size: { x: 99, y: 5, z: 5 } });
  expect(workers).toEqual([expect.stringContaining('/worker.js')]);
});

test('draws only when something changed', async ({ page }) => {
  await open(page);
  await frames(page, 5);
  const idle = await draws(page);
  await frames(page, 30);
  expect(await draws(page)).toBe(idle);
  await page.locator(view()).press('ArrowLeft');
  await expect.poll(() => draws(page)).toBeGreaterThan(idle);
});

test('follows the theme of any ancestor, and wireframe and hide-* need no reload', async ({ page }) => {
  await open(page);
  const before = await draws(page);
  await page.evaluate(() => document.querySelector('main')!.setAttribute('style', '--void-model-viewer-body-surface: rgb(20, 60, 230)'));
  await expect.poll(() => draws(page)).toBeGreaterThan(before);
  expect((await pixels(page, 'cube')).blue).toBeGreaterThan(5000);

  const wire = page.getByRole('button', { name: 'Wireframe' });
  await wire.click();
  await expect(wire).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator(cube)).toHaveAttribute('wireframe', '');
  expect((await pixels(page, 'cube')).blue).toBe(0);
  await page.locator(cube).evaluate((el) => el.setAttribute('hide-dimensions', ''));
  await expect(page.getByText('20 × 20 × 20 mm')).toBeHidden();
  expect(await events(page, 'cube')).toHaveLength(1);
});

test('moves to a view over a few frames, unless motion is reduced', async ({ page }) => {
  await open(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const start = await camera(page);
  await drag(page, 90, 0);
  const turned = await camera(page);
  await page.getByRole('button', { name: 'Reset view' }).click();
  await expect.poll(async () => (await camera(page)).azimuth).toBe(start.azimuth);
  expect(turned.azimuth).not.toBe(start.azimuth);
  await frames(page, 3);
  const idle = await draws(page);
  await frames(page, 10);
  expect(await draws(page)).toBe(idle);
});

/** A box as an application's own kernel would hand it over. */
const boxes = () => {
  const box = (x: number, name: string, color?: string) => {
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [x + (i & 1 ? 10 : 0), i & 2 ? 10 : 0, i & 4 ? 10 : 0]);
    const indices = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
    return { name, color, positions: new Float32Array(corners), indices: new Uint16Array(indices) };
  };
  return { units: 'mm', meshes: [box(0, 'Left', 'rgb(20, 60, 230)'), box(30, 'Right', 'rgb(240, 130, 20)')] };
};
const front = { position: { x: 20, y: -150, z: 5 }, target: { x: 20, y: 5, z: 5 }, up: { x: 0, y: 0, z: 1 }, fov: 30 };

test('triangles from the application, replaced under a camera it set', async ({ page }) => {
  await open(page);
  await page.evaluate(([make, view]) => {
    const el = document.getElementById('cube') as any;
    el.camera = view;
    el.model = new Function(`return (${make})()`)();
  }, [boxes.toString(), front] as const);
  await expect.poll(async () => (await events(page, 'cube')).at(-1)).toEqual({ type: 'void-load', id: 'cube', format: 'mesh', triangles: 24, size: { x: 40, y: 10, z: 10 }, warnings: [] });
  const shown = await pixels(page, 'cube');
  expect(shown.blue).toBeGreaterThan(1000);
  expect(shown.orange).toBeGreaterThan(1000);

  const kept = await camera(page);
  await page.locator(cube).evaluate((el: any) => { el.model = { units: 'cm', meshes: [{ positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]) }] }; });
  await expect.poll(async () => (await events(page, 'cube')).at(-1)).toMatchObject({ triangles: 1, size: { x: 10, y: 0, z: 10 } });
  expect(await camera(page)).toEqual(kept);
});

test('a click names the mesh under it, a drag does not, and selection highlights', async ({ page }) => {
  await open(page);
  await page.evaluate(([make, view]) => {
    const el = document.getElementById('cube') as any;
    (window as any).picked = [];
    document.addEventListener('void-select', (e) => (window as any).picked.push((e as CustomEvent).detail));
    el.setAttribute('style', '--void-model-viewer-body-surface-selected: rgb(20, 160, 60)');
    el.camera = view;
    el.model = new Function(`return (${make})()`)();
  }, [boxes.toString(), front] as const);
  await expect.poll(async () => (await events(page, 'cube')).length).toBe(2);
  const picked = () => page.evaluate(() => (window as any).picked);
  const box = (await page.locator(view()).boundingBox())!;
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  // The boxes are 15 mm to either side of the middle of the view, whose height shows 2 * 150 * tan(15deg) mm of their front.
  const aside = (15 * box.height) / (2 * 150 * Math.tan(Math.PI / 12));
  await page.mouse.click(middle.x + aside, middle.y);
  expect(await picked()).toEqual([{ value: 'Right', item: { name: 'Right', index: 1, point: { x: expect.closeTo(35, 0), y: expect.closeTo(0, 3), z: expect.closeTo(5, 0) } } }]);
  await page.mouse.click(middle.x, middle.y);
  expect(await picked()).toHaveLength(1);

  await page.locator(cube).evaluate((el: any) => { el.selection = ['Right']; });
  const shown = await pixels(page, 'cube');
  expect(shown.green).toBeGreaterThan(1000);
  expect(shown.orange).toBe(0);
  expect(shown.blue).toBeGreaterThan(1000);
  await page.locator(cube).evaluate((el: any) => { el.selection = null; });
  expect((await pixels(page, 'cube')).orange).toBeGreaterThan(1000);

  await page.mouse.move(middle.x - aside, middle.y);
  await page.mouse.down();
  await page.mouse.move(middle.x - aside + 8, middle.y);
  await page.mouse.move(middle.x - aside, middle.y);
  await page.mouse.up();
  expect(await picked()).toHaveLength(1);
});

test('two views follow each other, once a frame and without an echo', async ({ page }) => {
  await open(page);
  await add(page, 'other', { src: '/models/clip.obj', up: 'y' });
  await page.evaluate(() => {
    const [a, b] = ['cube', 'other'].map((id) => document.getElementById(id) as any);
    const seen = ((window as any).seen = { cube: 0, other: 0, bubbled: 0 });
    a.addEventListener('void-camera-change', (e: CustomEvent) => { seen.cube++; b.camera = e.detail.camera; });
    b.addEventListener('void-camera-change', (e: CustomEvent) => { seen.other++; a.camera = e.detail.camera; });
    document.addEventListener('void-camera-change', () => seen.bubbled++);
  });
  const seen = () => page.evaluate(() => (window as any).seen);
  // Several moves in one frame are one event.
  await page.evaluate(() => {
    const canvas = document.querySelector('#cube > canvas')!;
    for (let i = 0; i < 5; i++) canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  });
  await frames(page, 10);
  expect(await seen()).toEqual({ cube: 1, other: 0, bubbled: 0 });
  const both = await page.evaluate(() => ['cube', 'other'].map((id) => (document.getElementById(id) as any).camera));
  for (const key of ['position', 'target', 'up'] as const) for (const axis of ['x', 'y', 'z']) expect(both[1][key][axis], `${key}.${axis}`).toBeCloseTo(both[0][key][axis], 6);

  await page.locator(view('other')).press('+');
  await frames(page, 10);
  expect(await seen()).toEqual({ cube: 1, other: 1, bubbled: 0 });
});

test('a format the application registers', async ({ page }) => {
  await open(page);
  await page.route('**/part.tri', (route) => route.fulfill({ body: '0 0 0 4 0 0 0 0 2' }));
  await page.evaluate(() => {
    (customElements.get('void-model-viewer') as any).registerFormat({
      name: 'tri',
      extensions: ['tri'],
      load: async (buffer: ArrayBuffer) => ({ units: 'cm', meshes: [{ name: 'Only', positions: new Float32Array(new TextDecoder().decode(buffer).split(' ').map(Number)) }] }),
    });
  });
  expect(await add(page, 'tri', { src: '/part.tri' })).toEqual({ type: 'void-load', id: 'tri', format: 'tri', triangles: 1, size: { x: 40, y: 0, z: 20 }, warnings: [] });
});

test('a lost context says so and comes back', async ({ page, browserName }) => {
  await open(page);
  await page.evaluate(() => {
    const gl = document.querySelector<HTMLCanvasElement>('#cube > canvas')!.getContext('webgl2')!;
    const ext = ((window as any).lose = gl.getExtension('WEBGL_lose_context')!);
    ext.loseContext();
  });
  await expect(page.locator(`${cube}[state="error"]`)).toHaveCount(1);
  expect((await events(page, 'cube')).at(-1)).toMatchObject({ type: 'void-error', code: 'CONTEXT_LOST' });
  await expect(page.locator(cube).getByRole('status')).not.toHaveText('');
  await page.evaluate(() => (window as any).lose.restoreContext());
  await expect(page.locator(`${cube}[state="rendered"]`)).toHaveCount(1);
  if (browserName !== 'webkit') expect((await pixels(page, 'cube')).grey).toBeGreaterThan(5000);
});

test('a view whose context the browser took for others draws again by itself', async ({ page, browserName, allowPageErrors, pageErrors }) => {
  // WebKit writes that it takes a context; anything else is still an error.
  allowPageErrors.value = true;
  await open(page);
  await drag(page, 40, 0);
  const before = await camera(page);
  await page.locator(view()).focus();
  // More contexts than any browser keeps, so that the oldest, the view's, goes. Firefox has a limit of its own.
  const taken = await page.evaluate(async () => {
    const own = document.querySelector<HTMLCanvasElement>('#cube > canvas')!;
    const gl = own.getContext('webgl2')!;
    const others = ((window as any).others = [] as WebGL2RenderingContext[]);
    for (let i = 0; i < 40 && !gl.isContextLost(); i++) others.push(document.createElement('canvas').getContext('webgl2')!);
    return gl.isContextLost();
  });
  // Where the browser takes none, the page does, and never returns it: the view cannot tell.
  if (!taken) await page.evaluate(() => document.querySelector<HTMLCanvasElement>('#cube > canvas')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext());
  if (browserName !== 'firefox') expect(taken).toBe(true);
  await expect.poll(async () => (await events(page, 'cube')).map(({ type, code }) => code ?? type)).toEqual(['void-load', 'CONTEXT_LOST', 'void-load']);
  await expect(page.locator(cube)).toHaveAttribute('state', 'rendered');
  expect(await page.evaluate(() => document.querySelector<HTMLCanvasElement>('#cube > canvas')!.getContext('webgl2')!.isContextLost())).toBe(false);
  await expect(page.locator(view())).toHaveCount(1);
  await expect(page.locator(view())).toBeFocused();
  expect(await camera(page)).toEqual(before);
  expect((await pixels(page, 'cube')).grey).toBeGreaterThan(5000);
  expect(pageErrors.filter((e) => !e.includes('There are too many active WebGL contexts'))).toEqual([]);
});

test('a new file is drawn when the context is gone', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const el = document.getElementById('cube') as any;
    el.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext();
    el.src = '/models/calibration-cube.stl?2';
  });
  await expect.poll(async () => (await events(page, 'cube')).filter(({ type }) => type === 'void-load').length).toBe(2);
  await expect(page.locator(cube)).toHaveAttribute('state', 'rendered');
  expect((await pixels(page, 'cube')).grey).toBeGreaterThan(5000);
});

test('fifty viewers come and go without taking the context of the first', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page);
  const contexts = await page.evaluate(async () => {
    const extra = document.getElementById('extra')!;
    const made = new Set<unknown>();
    const { getContext } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: any[]) {
      const context = (getContext as any).apply(this, args);
      if (args[0] === 'webgl2') made.add(context);
      return context;
    } as any;
    for (let i = 0; i < 50; i++) {
      const el = document.createElement('void-model-viewer');
      el.setAttribute('src', '/models/calibration-cube.stl');
      const loaded = new Promise((resolve, reject) => { el.addEventListener('void-load', resolve); el.addEventListener('void-error', (e) => reject(new Error((e as CustomEvent).detail.code))); });
      extra.append(el);
      await loaded;
      el.remove();
    }
    return made.size;
  });
  // Each uses the one of the last: WebKit counts those given back until it collects garbage.
  expect(contexts).toBe(1);
  await expect(page.locator(cube)).toHaveAttribute('state', 'rendered');
  expect(await page.evaluate(() => document.querySelector<HTMLCanvasElement>('#cube > canvas')!.getContext('webgl2')!.isContextLost())).toBe(false);
});

test('a removed view leaves its context to the next one, and nothing else', async ({ page }) => {
  await open(page);
  await add(page, 'first', { src: '/models/calibration-cube.stl', 'aria-label': 'First' });
  await page.evaluate(() => {
    const first = document.getElementById('first') as any;
    Object.assign(window, { first, canvas: first.querySelector('canvas') });
    first.wireframe = true;
    first.selection = [''];
    first.remove();
  });
  await add(page, 'second', { src: '/models/calibration-cube.stl', 'aria-label': 'Second' });
  expect(await page.evaluate(() => document.querySelector('#second > canvas') === (window as any).canvas)).toBe(true);
  await expect(page.locator(view('second'))).toHaveAttribute('aria-label', 'Second');
  expect((await pixels(page, 'second')).grey).toBeGreaterThan(5000);
  const camera = () => page.evaluate(() => [(window as any).first, document.getElementById('second')].map((el: any) => JSON.stringify(el.camera)));
  const before = await camera();
  await page.locator(view('second')).press('ArrowLeft');
  const after = await camera();
  expect(after[0]).toBe(before[0]);
  expect(after[1]).not.toBe(before[1]);

  // Nobody takes it now: it is given back.
  await page.evaluate(() => document.getElementById('second')!.remove());
  await expect.poll(() => page.evaluate(() => (window as any).canvas.getContext('webgl2').isContextLost()), { timeout: 10_000 }).toBe(true);
  await expect(page.locator(cube)).toHaveAttribute('state', 'rendered');
});

test('taken out and put back, it shows the same part from the same place without loading', async ({ page }) => {
  await open(page);
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await drag(page, 40, 0);
  const before = await camera(page);
  await page.evaluate(async () => {
    const el = document.getElementById('cube')!;
    el.remove();
    await new Promise((r) => setTimeout(r));
    document.getElementById('extra')!.append(el);
  });
  await expect(page.locator(`${cube}[state="rendered"]`)).toHaveCount(1);
  await expect(page.locator(view())).toHaveCount(1);
  expect(await camera(page)).toEqual(before);
  expect((await pixels(page, 'cube')).grey).toBeGreaterThan(5000);
  expect(requests).toEqual([]);
});

type Picture = { type: string; width: number; height: number; corner: number[]; seen: number; grey: number };
/** Calls `toBlob` and decodes what it gives: its size, its first pixel and how much of the part is in it. */
const picture = (page: Page, id: string, options: object = {}): Promise<Picture> =>
  page.evaluate(async ([i, o]) => {
    const blob: Blob = await (document.getElementById(i as string) as any).toBlob(o);
    const image = await createImageBitmap(blob);
    const copy = document.createElement('canvas');
    [copy.width, copy.height] = [image.width, image.height];
    const ctx = copy.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, copy.width, copy.height);
    let [seen, grey] = [0, 0];
    for (let p = 0; p < data.length; p += 4) {
      if (data[p + 3] > 250) seen++;
      if (data[p + 3] > 250 && data[p] > 60 && data[p] < 200 && Math.abs(data[p] - data[p + 1]) < 12) grey++;
    }
    return { type: blob.type, width: image.width, height: image.height, corner: [...data.slice(0, 4)], seen: seen / (data.length / 4), grey: grey / (data.length / 4) };
  }, [id, options] as const);
const refusal = (page: Page, id: string, options: object = {}): Promise<string> =>
  page.evaluate(([i, o]) => (document.getElementById(i as string) as any).toBlob(o).then(() => 'a picture', (e: Error) => `${e.name}: ${e.message}`), [id, options] as const);

test('a picture of the view: its size, its kind and what is behind the part', async ({ page, browserName }) => {
  await open(page, '?theme=light');
  const own = await page.locator(view()).evaluate((c: HTMLCanvasElement) => [c.width, c.height]);
  const plain = await picture(page, 'cube');
  // WebKit writes no WebP on every platform.
  if (browserName === 'webkit') expect(['image/webp', 'image/png']).toContain(plain.type);
  else expect(plain.type).toBe('image/webp');
  expect([plain.width, plain.height]).toEqual(own);
  expect(plain.grey).toBeGreaterThan(0.05);
  // The page is white, and so is the picture around the part.
  expect(plain.seen).toBe(1);
  expect(Math.min(...plain.corner)).toBeGreaterThan(240);

  const clear = await picture(page, 'cube', { type: 'image/png', width: 320, height: 240, background: 'transparent' });
  expect(clear).toMatchObject({ type: 'image/png', width: 320, height: 240, corner: [0, 0, 0, 0] });
  expect(clear.grey).toBeGreaterThan(0.05);
  expect(await picture(page, 'cube', { type: 'image/png', width: 64, background: 'rgb(255, 0, 0)' })).toMatchObject({ width: 64, height: Math.round((64 * own[1]) / own[0]), corner: [255, 0, 0, 255] });
  expect((await picture(page, 'cube', { type: 'image/none' })).type).toBe('image/png');

  // The view is as it was, without a frame of anything else.
  expect(await page.locator(view()).evaluate((c: HTMLCanvasElement) => [c.width, c.height])).toEqual(own);
  expect((await pixels(page, 'cube')).grey).toBeGreaterThan(5000);
});

test('a picture shows what was set just before it, and where the camera is going', async ({ page }) => {
  await open(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const same = await page.evaluate(async () => {
    const el = document.getElementById('cube') as any;
    const png = async () => [...new Uint8Array(await (await el.toBlob({ type: 'image/png', width: 200, height: 200 })).arrayBuffer())].join();
    const home = await png();
    el.camera = { position: { x: 60, y: 60, z: 90 } };
    const moved = await png();
    el.reset();
    const reset = await png();
    el.wireframe = true;
    return { moved: moved === home, reset: reset === home, wireframe: (await png()) === home };
  });
  expect(same).toEqual({ moved: false, reset: true, wireframe: false });
});

test('a picture of a view that is not in sight, or not drawn on the page at all', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    for (const [id, style] of [['far', 'margin-block-start: 5000px'], ['none', 'display: none']]) {
      const el = Object.assign(document.createElement('void-model-viewer'), { id, src: '/models/dial.3mf' });
      el.setAttribute('style', style);
      document.getElementById('extra')!.append(el);
    }
    document.getElementById('extra')!.append(Object.assign(document.createElement('void-model-viewer'), { id: 'hidden', hidden: true, src: '/models/calibration-cube.stl' }));
  });
  for (const id of ['far', 'none', 'hidden']) await expect(page.locator(`#${id}`)).toHaveAttribute('state', 'rendered');
  await expect(page.locator('#hidden')).toBeHidden();
  expect((await picture(page, 'far', { width: 300, height: 300, background: 'transparent' })).seen).toBeGreaterThan(0.1);
  expect(await picture(page, 'none')).toMatchObject({ width: 512, height: 512 });
  expect((await picture(page, 'hidden', { width: 200 })).grey).toBeGreaterThan(0.05);
});

test('no picture: nothing loaded, not a size, too large, a lost context', async ({ page }) => {
  await open(page);
  await add(page, 'bad', { src: '/models/none.stl' });
  await page.evaluate(() => {
    const empty = Object.assign(document.createElement('void-model-viewer'), { id: 'empty' });
    document.getElementById('extra')!.append(empty);
  });
  expect(await refusal(page, 'empty')).toMatch(/^InvalidStateError: .*there is no model/);
  expect(await refusal(page, 'bad')).toMatch(/^InvalidStateError: .*could not be shown/);
  expect(await page.evaluate(() => { const el = document.getElementById('empty') as any; el.src = '/models/dial.3mf'; return el.toBlob().catch((e: Error) => e.message); })).toContain('still loading');
  expect(await refusal(page, 'cube', { width: 0 })).toMatch(/^RangeError/);
  expect(await refusal(page, 'cube', { width: 200_000, height: 10 })).toMatch(/^RangeError: .*more than this browser can draw/);
  expect(await refusal(page, 'cube', { background: 'nonsense' })).toMatch(/^TypeError/);
  expect((await pixels(page, 'cube')).grey).toBeGreaterThan(5000);
  await page.evaluate(() => document.querySelector<HTMLCanvasElement>('#cube > canvas')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext());
  expect(await refusal(page, 'cube')).toMatch(/^InvalidStateError: .*WebGL context/);
});

// ── framing ─────────────────────────────────────────────────────────────────

/** In a view as wide as 1344 × 384, the camera comes as close as it may to the flat and the long part. */
const FRAMED = { flat: [100, 60, 2], tall: [20, 20, 120], long: [300, 20, 20] } as const;
for (const [shape, width] of [['wide', 1344], ['square', 384], ['narrow', 240]] as const) test(`FramedPartFillsTheView, ${shape}: at first, from another angle, after reset() and in a view of another size`, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await open(page);
  for (const [name, size] of Object.entries(FRAMED)) {
    const limited = shape === 'wide' ? name !== 'tall' : shape === 'narrow' && name === 'tall';
    await page.evaluate(([id, w]) => {
      const el = document.createElement('void-model-viewer') as any;
      el.id = id;
      el.live = true;
      el.style.inlineSize = `${w}px`;
      document.querySelector('main')!.style.maxWidth = 'none';
      document.getElementById('extra')!.append(el);
    }, [name, width] as const);
    await show(page, name, [[-40, 7, 3, ...size]]);
    await expectFramed(page, name, `${name}, at first`, limited);
    const first = await camera(page, name);

    for (const key of ['ArrowLeft', 'ArrowLeft', 'ArrowUp']) await page.locator(view(name)).press(key);
    await page.locator(`#${name}`).evaluate((el: any) => el.frame());
    await expectFramed(page, name, `${name}, turned`);
    expect((await camera(page, name)).azimuth).not.toBe(first.azimuth);
    await page.locator(`#${name}`).evaluate((el: any) => el.reset());
    expect(await camera(page, name), name).toEqual(first);

    const drawn = await page.locator(`#${name}`).evaluate((el) => { el.style.inlineSize = '500px'; return el.querySelector('canvas')!.width; });
    await expect.poll(() => page.locator(`#${name} > canvas`).evaluate((el: HTMLCanvasElement) => el.width)).not.toBe(drawn);
    await expectFramed(page, name, `${name}, resized`);
    await looked(page);
    await expect(page.locator(`#${name}`)).not.toHaveAttribute('data-outside');
  }
});

test('FramedStill: a picture of any shape is framed as a view of that shape is', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await open(page);
  await page.evaluate(() => { document.querySelector('main')!.style.maxWidth = 'none'; });
  for (const [name, size] of Object.entries(FRAMED)) {
    await show(page, 'cube', [[0, 0, 0, ...size]]);
    await page.locator(cube).evaluate((el: any) => el.reset());
    for (const [width, height] of [[900, 250], [300, 300], [200, 500]] as const) {
      await page.locator(cube).evaluate((el) => { el.style.inlineSize = ''; });
      const [left, right, top, bottom] = await page.evaluate(async ([w, h]) => {
        const image = await createImageBitmap(await (document.getElementById('cube') as any).toBlob({ type: 'image/png', width: w, height: h, background: 'transparent' }));
        const ctx = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d')!;
        ctx.drawImage(image, 0, 0);
        const { data } = ctx.getImageData(0, 0, w!, h!);
        const at = [w!, 0, h!, 0];
        for (let p = 3; p < data.length; p += 4) if (data[p]! > 100) {
          const [x, y] = [((p - 3) / 4) % w!, Math.floor((p - 3) / 4 / w!)];
          [at[0], at[1], at[2], at[3]] = [Math.min(at[0]!, x), Math.max(at[1]!, x + 1), Math.min(at[2]!, y), Math.max(at[3]!, y + 1)];
        }
        // The space on each side, and how much of the picture is between.
        return [at[0]! / w!, 1 - at[1]! / w!, at[2]! / h!, 1 - at[3]! / h!];
      }, [width, height] as const) as [number, number, number, number];
      const named = `${name}, ${width} × ${height}`;
      const share = Math.max(1 - left - right, 1 - top - bottom);
      // The camera comes as close as it may to these, and the part fills less.
      const limited = name === 'tall' ? width / height < 0.5 : width / height > 3;
      if (!limited) expect(share, named).toBeGreaterThan(0.84);
      expect(Math.min(left, right, top, bottom), named).toBeGreaterThan(0.05);
      expect(Math.abs(left - right), named).toBeLessThan(0.03);
      expect(Math.abs(top - bottom), named).toBeLessThan(0.03);
      // The view itself in that shape shows the part as large.
      await page.locator(cube).evaluate((el, ratio) => { el.style.inlineSize = `${el.querySelector('canvas')!.clientHeight * ratio}px`; }, width / height);
      await expect.poll(async () => {
        const view = await reach(page);
        return Math.abs(Math.max(view.left + view.right, view.down + view.up) / 2 - share);
      }, { message: `${named}: as large as in the view` }).toBeLessThan(0.015);
    }
  }
});

// ── the floor ───────────────────────────────────────────────────────────────

/** Red lines on a green floor under a blue part, so that a still says which of them a pixel shows. */
const FLOOR_COLORS = '--void-model-viewer-grid-border: rgb(255 0 0); --void-model-viewer-plate-surface: rgb(0 255 0); --void-model-viewer-body-surface: rgb(0 0 255)';
type Floor = { width: number; height: number; share: number; border: number; step: number; blue: number; lines: number; fill: number };
/**
 * A still as large as the view, on nothing. `share`: of the picture, how much shows the floor. `border`: the strongest
 * alpha in its outer three pixels. `step`: the largest change of alpha from a pixel to the next, both without the part.
 * `lines` and `fill`: how many pixels show more of the one than of the other.
 */
const floorOf = (page: Page): Promise<Floor> => page.evaluate(async () => {
  const image = await createImageBitmap(await (document.getElementById('cube') as any).toBlob({ type: 'image/png', background: 'transparent' }));
  const { width, height } = image;
  const ctx = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')!;
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, width, height);
  const seen = { width, height, share: 0, border: 0, step: 0, blue: 0, lines: 0, fill: 0 };
  const isPart = (p: number) => data[p + 2] > 40 && data[p + 3] > 8;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = (y * width + x) * 4;
    const alpha = data[p + 3];
    // A turned part may reach out of the view: only the floor must not.
    if (!isPart(p) && Math.min(x, y, width - 1 - x, height - 1 - y) < 3) seen.border = Math.max(seen.border, alpha);
    if (alpha > 200 && data[p + 2] > 100 && data[p] < 60 && data[p + 1] < 60) seen.blue++;
    if (isPart(p)) continue;
    if (alpha > 8) seen.share += 1 / (width * height);
    if (alpha > 60 && data[p] > data[p + 1]) seen.lines++;
    if (alpha > 8 && data[p + 1] > data[p]) seen.fill++;
    for (const next of [x + 1 < width ? p + 4 : p, y + 1 < height ? p + width * 4 : p]) if (!isPart(next)) seen.step = Math.max(seen.step, Math.abs(alpha - data[next + 3]));
  }
  return seen;
});

for (const width of [1440, 390]) test(`FloorRunsOutSoftly at ${width}px: flat, tall and long, at the first camera position and turned`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await open(page);
  await page.locator(cube).evaluate((el, style) => { el.closest('main')!.style.maxWidth = 'none'; el.setAttribute('style', style); }, FLOOR_COLORS);
  for (const size of [[100, 60, 2], [20, 20, 120], [300, 20, 20]] as const) {
    await show(page, 'cube', [[0, 0, 0, ...size]]);
    await page.locator(cube).evaluate((el: any) => { el.hideGrid = false; el.reset(); });
    await frames(page);
    const { azimuth } = await camera(page);
    for (const turn of [0, 1, 2]) {
      if (turn) await page.locator(view()).evaluate((el) => { for (let i = 0; i < 4; i++) el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); });
      await frames(page);
      expect(Math.abs((await camera(page)).azimuth - azimuth) > 0.1).toBe(turn > 0);
      const floor = await floorOf(page);
      const named = `${size.join(' × ')}, turned ${turn} times`;
      expect(floor.share, `${named}: a floor`).toBeGreaterThan(0.1);
      expect(floor.lines, `${named}: with lines`).toBeGreaterThan(100);
      expect(floor.border, `${named}: nothing at the edge of the view`).toBeLessThanOrEqual(1);
      // The fill is opaque here, and so are the lines: a step is where the floor ends.
      expect(floor.step, `${named}: no step where it ends`).toBeLessThan(24);
    }
  }
});

test('FloorFromBelow: only lines, no wider than the plate under the part, and hide-grid removes all of it', async ({ page }) => {
  await open(page);
  await page.locator(cube).evaluate((el, style) => el.setAttribute('style', style), FLOOR_COLORS);
  await show(page, 'cube', [[0, 0, 0, 60, 30, 20]]);
  const look = (z: number) => page.locator(cube).evaluate((el: any, up) => {
    el.reset();
    const { target: t } = el.camera;
    el.camera = { target: t, position: { x: t.x + 60, y: t.y - 90, z: t.z + up } };
  }, z);
  const grid = (on: boolean) => page.locator(cube).evaluate((el: any, shown) => { el.hideGrid = !shown; return el.updateComplete; }, on);
  await look(-80);
  const bare = await floorOf(page);
  expect(bare.share).toBe(0);
  expect(bare.lines).toBe(0);
  await grid(true);
  const below = await floorOf(page);
  expect(below.lines).toBeGreaterThan(100);
  expect(below.fill).toBe(0);
  // Only lines are in front of the part.
  expect(below.blue).toBeGreaterThan(bare.blue * 0.6);
  await look(80);
  const above = await floorOf(page);
  expect(above.share).toBeGreaterThan(below.share * 2);
  expect(above.fill).toBeGreaterThan(1000);
  await grid(false);
  // The part in front of the floor is all there.
  expect(Math.abs((await floorOf(page)).blue - above.blue)).toBeLessThan(above.blue * 0.02);
});

test('FloorKeepsItsCells: the lines are grid-cell apart, on whole cells of the file; where they are close, only every fifth, all over the floor', async ({ page }) => {
  await open(page);
  await page.locator(cube).evaluate((el, style) => el.setAttribute('style', style), FLOOR_COLORS);
  /** Where lines cross a row beside a part of 40 × 40 mm at `x0`, `y0`, in millimetres of the file, seen from above. */
  const lines = (x0: number, y0: number, cell: number, beside: number) => page.evaluate(async ([left, front, c, y]) => {
    const el = document.getElementById('cube') as any;
    Object.assign(el, { hideGrid: false, gridCell: c });
    el.reset();
    const [midX, midY] = [left! + 20, front! + 20];
    el.camera = { target: { x: midX, y: midY, z: 0 }, position: { x: midX, y: midY, z: 3000 }, up: { x: 0, y: 1, z: 0 }, fov: 2.4 };
    await el.updateComplete;
    const size = 1000;
    const image = await createImageBitmap(await el.toBlob({ type: 'image/png', width: size, height: size, background: 'transparent' }));
    const ctx = Object.assign(document.createElement('canvas'), { width: size, height: size }).getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    // A square picture shows all of the width of the view.
    const { clientWidth, clientHeight } = el.querySelector('canvas');
    const wide = (2 * 3000 * Math.tan((1.2 * Math.PI) / 180) * clientWidth) / clientHeight;
    const row = Math.round(size / 2 - ((y! - midY) / wide) * size);
    const { data } = ctx.getImageData(0, row, size, 1);
    const red = (x: number) => (data[x * 4 + 3]! > 30 ? data[x * 4]! - data[x * 4 + 1]! : -255);
    const found: number[] = [];
    // A line between two pixels is half of it in each.
    for (let x = 1; x < size - 1; x++) if (red(x) > -100 && red(x) >= red(x - 1) && red(x) > red(x + 1)) found.push(((x + 0.5) / size - 0.5) * wide + midX);
    return found;
  }, [x0, y0, cell, beside]);
  // Parts that are not on a whole cell, on both sides of zero: the lines stay where the file has them.
  for (const [x0, y0] of [[3, 4], [-62, -57]] as const) {
    await show(page, 'cube', [[x0, y0, 0, 40, 40, 0.1]]);
    // Each row is beside the part, in the middle between two lines the other way. A millimetre is 3 pixels wide: up to 20 pixels only every fifth shows, from 26 on all do.
    for (const [cell, apart, beside] of [[10, 10, 45], [20, 20, 45], [9, 9, 45], [6, 30, 45], [3, 15, 45], [1, 5, 43.5]] as const) {
      const y = (Math.floor((y0 + beside) / apart) + 0.5) * apart;
      const found = await lines(x0, y0, cell, y);
      const named = `cells of ${cell} mm, part at ${x0}`;
      expect(found.length, named).toBeGreaterThan(2);
      for (const x of found) expect(Math.abs(x / apart - Math.round(x / apart)) * apart, `${named}: a line at ${x}`).toBeLessThan(0.4);
      for (const [i, x] of found.slice(1).entries()) expect(Math.round((x - found[i]!) / apart), named).toBe(1);
    }
  }
});

for (const width of [1440, 390]) test(`FloorHasOneKindOfCells at ${width}px: the long part has only the wide ones, the others all`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await open(page);
  await page.locator(cube).evaluate((el, style) => { el.closest('main')!.style.maxWidth = 'none'; el.setAttribute('style', style); }, FLOOR_COLORS);
  /** How many pixels differ between the floor with cells of 10 mm and one with cells of 50 mm. */
  const finer = () => page.locator(cube).evaluate(async (el: any) => {
    el.reset();
    const look = async (cell: number) => {
      Object.assign(el, { hideGrid: false, gridCell: cell });
      const image = await createImageBitmap(await el.toBlob({ type: 'image/png', background: 'white' }));
      const ctx = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, image.width, image.height).data;
    };
    const [all, wide] = [await look(10), await look(50)];
    let differ = 0;
    for (let p = 0; p < all.length; p += 4) if (Math.abs(all[p]! - wide[p]!) > 40) differ++;
    return differ;
  });
  await show(page, 'cube', [[0, 0, 0, 300, 20, 20]]);
  expect(await finer(), 'long').toBe(0);
  // At 390px a cell is 24 pixels for the plate: its narrow lines are there, a little fainter than the others.
  for (const size of [[40, 40, 9], [100, 60, 2], [20, 20, 120]] as const) {
    await show(page, 'cube', [[0, 0, 0, ...size]]);
    expect(await finer(), size.join(' × ')).toBeGreaterThan(1000);
  }
  // A plate with two pins, 60 × 30 × 20 mm.
  const loads = (await events(page, 'cube')).length;
  await page.locator(cube).evaluate((el: any) => { el.model = null; el.setAttribute('src', '/models/fixture.step'); });
  await expect.poll(async () => (await events(page, 'cube')).length, { timeout: 20_000 }).toBe(loads + 1);
  expect(await finer(), 'with two pins').toBeGreaterThan(1000);
});

// ── the shadow ──────────────────────────────────────────────────────────────

/**
 * The floor at these points of the file, seen from straight above (or below) the first one: its brightness, 0 to 255
 * and without what it is blended with, and its alpha. In the view itself, or in a still of the same size.
 */
const floorAt = (page: Page, points: ReadonlyArray<readonly [number, number]>, { from = 1, view = false } = {}): Promise<Array<{ light: number; alpha: number }>> =>
  page.evaluate(async ([list, side, live]) => {
    const el = document.getElementById('cube') as any;
    el.style.setProperty('--void-model-viewer-grid-border', 'transparent');
    const [x, y] = list[0]!;
    el.camera = { target: { x, y, z: 0 }, position: { x, y, z: 3000 * side }, up: { x: 0, y: 1, z: 0 }, fov: 4 };
    const canvas = el.querySelector('canvas') as HTMLCanvasElement;
    const { width, height } = canvas;
    const ctx = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')!;
    await el.updateComplete;
    // The drawing buffer is only there until the frame ends.
    if (live) await new Promise<void>((done) => requestAnimationFrame(() => { ctx.drawImage(canvas, 0, 0); done(); }));
    else ctx.drawImage(await createImageBitmap(await el.toBlob({ type: 'image/png', background: 'transparent' })), 0, 0);
    const perMm = height / (2 * 3000 * Math.tan((2 * Math.PI) / 180));
    return list.map(([px, py]) => {
      const [r, g, b, alpha] = ctx.getImageData(Math.round(width / 2 + (px - x) * perMm * side), Math.round(height / 2 - (py - y) * perMm), 1, 1).data;
      return { light: (r! + g! + b!) / 3, alpha: alpha! };
    });
  }, [points, from, view] as const);
const withFloor = (page: Page, on = true) => page.locator(cube).evaluate((el: any, shown) => { el.hideGrid = !shown; return el.updateComplete; }, on);

for (const theme of ['dark', 'light']) test(`ShadowUnderThePart in ${theme}: darker beside the foot than far away, in the view and in a still, and none with hide-grid`, async ({ page }) => {
  await open(page, `?theme=${theme}`);
  // Of each part: its box, a point beside its foot and one far from it.
  for (const [box, foot, far] of [
    [[0, 0, 0, 100, 60, 2], [50, -2], [50, -45]],
    [[0, 0, 0, 20, 20, 60], [10, -2], [10, -45]],
    [[0, 0, 0, 120, 10, 10], [60, -2], [60, -50]],
  ] as const) {
    const named = box.slice(3).join(' × ');
    await show(page, 'cube', [[...box]]);
    await withFloor(page);
    for (const view of [false, true]) {
      const [near, away] = await floorAt(page, [foot, far], { view });
      expect(away!.alpha, `${named}: a floor`).toBeGreaterThan(60);
      expect(near!.light, `${named}${view ? ' in the view' : ''}: a shadow`).toBeLessThan(away!.light * 0.92);
    }
    await withFloor(page, false);
    expect((await floorAt(page, [foot]))[0]!.alpha, named).toBe(0);
  }
  // From below there is no fill and no shadow.
  await withFloor(page);
  expect((await floorAt(page, [[60, -2]], { from: -1 }))[0]!.alpha).toBe(0);
});

test('ShadowOfAPoint: darker near where the part touches the floor', async ({ page }) => {
  await open(page);
  await page.locator(cube).evaluate((el, style) => el.setAttribute('style', style), FLOOR_COLORS);
  await page.locator(cube).evaluate(async (el: any) => {
    // A pyramid on its tip.
    const [a, b, c, d] = [[-20, -20, 12], [20, -20, 12], [20, 20, 12], [-20, 20, 12]];
    const loaded = new Promise((done) => el.addEventListener('void-load', done, { once: true }));
    el.model = { meshes: [{ positions: new Float32Array([a, b, b, c, c, d, d, a].flatMap((p, i) => (i % 2 ? [...p!] : [0, 0, 0, ...p!]))) }] };
    await loaded;
  });
  const [beside, away] = await floorAt(page, [[0, -22], [0, -50]]);
  expect(beside!.light).toBeLessThan(away!.light * 0.95);
});

test('ShadowFollowsThePart: another model, the cut, see-through parts and a selection', async ({ page }) => {
  await open(page);
  await page.locator(cube).evaluate((el, style) => { el.setAttribute('style', style); el.setAttribute('live', ''); }, FLOOR_COLORS);
  const light = async (x: number, y = -2): Promise<number> => (await floorAt(page, [[x, y]]))[0]!.light;
  const set = (values: Record<string, unknown>) => page.locator(cube).evaluate((el: any, all) => { Object.assign(el, all); return el.updateComplete; }, values);
  // One part on the floor, and one beside it that starts at 10 mm. The bounds stay the same throughout.
  await show(page, 'cube', [[0, 0, 0, 20, 20, 30], [60, 0, 10, 20, 20, 20, undefined, 'high']]);
  await withFloor(page);
  const [low, high, clear] = [await light(10), await light(70), await light(40)];
  expect(low).toBeLessThan(high - 3);
  expect(high).toBeLessThan(clear - 3);
  await set({ selection: ['high'] });
  expect(await light(70), 'a selected part').toBe(high);
  await set({ selection: [], builtHeight: 8 });
  expect(await light(70), 'the ghost').toBeGreaterThan(high + 3);
  expect(await light(10), 'what is built').toBe(low);
  await set({ builtHeight: 0 });
  expect(await light(10), 'nothing is built').toBeGreaterThan(clear - 2);
  await set({ builtHeight: null });
  expect(await light(70)).toBe(high);
  // The same boxes the other way round.
  await show(page, 'cube', [[60, 0, 0, 20, 20, 30], [0, 0, 10, 20, 20, 20]]);
  await withFloor(page);
  expect(Math.abs((await light(70)) - low)).toBeLessThan(3);
  expect(Math.abs((await light(10)) - high)).toBeLessThan(3);
  // See-through as much as it is: between none and all.
  await page.locator(cube).evaluate(async (el: any) => {
    const loaded = new Promise((done) => el.addEventListener('void-load', done, { once: true }));
    el.model = { meshes: el.model.meshes.map((mesh: object, i: number) => (i ? mesh : { ...mesh, opacity: 0.4 })) };
    await loaded;
  });
  const faint = await light(70);
  expect(faint).toBeGreaterThan(low + 3);
  expect(faint).toBeLessThan(clear - 3);
});

test('ShadowNotInWireframe: none in the view and in a still, and back at once without being made again', async ({ page }) => {
  await open(page);
  await show(page, 'cube', [[0, 0, 0, 40, 40, 20]]);
  await withFloor(page);
  const wire = (on: boolean) => page.locator(cube).evaluate((el: any, to) => { el.wireframe = to; return el.updateComplete; }, on);
  // Beside the part's foot, and where no shadow reaches.
  const spots = [[20, -2], [20, -30]] as const;
  for (const view of [false, true]) {
    const before = await floorAt(page, spots, { view });
    expect(before[0]!.light, 'a shadow').toBeLessThan(before[1]!.light * 0.92);
    await wire(true);
    const [near, away] = await floorAt(page, spots, { view });
    expect(away!.alpha, 'a floor').toBeGreaterThan(60);
    expect(Math.abs(near!.light - away!.light), 'no shadow').toBeLessThan(3);
    await wire(false);
    expect(await floorAt(page, spots, { view }), 'the shadow is back').toEqual(before);
  }
  // Each change draws the part and the floor, and nothing for the shadow.
  for (const on of [true, false]) {
    await frames(page);
    const before = await draws(page);
    await wire(on);
    await frames(page);
    expect((await draws(page)) - before).toBe(2);
  }
  // A model that comes while there are only lines has its own shadow afterwards.
  await wire(true);
  await show(page, 'cube', [[60, 0, 0, 40, 40, 20]]);
  await withFloor(page);
  await wire(false);
  const [near, away] = await floorAt(page, [[80, -2], [80, -30]]);
  expect(near!.light).toBeLessThan(away!.light * 0.92);
});

test('ShadowSurvivesLostContext', async ({ page }) => {
  await open(page);
  await show(page, 'cube', [[0, 0, 0, 40, 40, 20]]);
  await withFloor(page);
  const spots = [[20, -2], [20, -30]] as const;
  const before = await floorAt(page, spots);
  expect(before[0]!.light).toBeLessThan(before[1]!.light * 0.92);
  await page.evaluate(() => ((window as any).lose = document.querySelector<HTMLCanvasElement>('#cube > canvas')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!).loseContext());
  await expect(page.locator(`${cube}[state="error"]`)).toHaveCount(1);
  await page.evaluate(() => (window as any).lose.restoreContext());
  await expect(page.locator(`${cube}[state="rendered"]`)).toHaveCount(1);
  expect(await floorAt(page, spots)).toEqual(before);
});

test('ShadowIsMadeOnce: turning draws the part and the floor; fifty models leave nothing behind', async ({ page }) => {
  await page.addInitScript(() => {
    const alive = ((window as any).alive = { Texture: 0, Framebuffer: 0, Renderbuffer: 0 }) as Record<string, number>;
    const gl = WebGL2RenderingContext.prototype as any;
    for (const kind of Object.keys(alive)) for (const [does, by] of [['create', 1], ['delete', -1]] as const) {
      const call = gl[does + kind];
      gl[does + kind] = function (...args: unknown[]) { alive[kind]! += by; return call.apply(this, args); };
    }
  });
  await open(page);
  const boxes = (i: number): Parameters<typeof show>[2] => [[0, 0, 0, 20 + i, 20, 20]];
  await show(page, 'cube', boxes(0));
  await withFloor(page);
  await frames(page);
  const before = await draws(page);
  await page.locator(view()).evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })));
  await frames(page);
  expect((await draws(page)) - before).toBe(2);
  const alive = () => page.evaluate(() => ({ ...(window as any).alive }));
  const first = await alive();
  for (let i = 1; i <= 50; i++) {
    await show(page, 'cube', boxes(i));
    await withFloor(page);
    await frames(page, 1);
  }
  expect(await alive()).toEqual(first);
});

test('FloorSurvivesLostContext', async ({ page, browserName }) => {
  await open(page);
  await page.locator(cube).evaluate((el, style) => el.setAttribute('style', style), FLOOR_COLORS);
  await frames(page);
  const before = await floorOf(page);
  expect(before.share).toBeGreaterThan(0.1);
  await page.evaluate(() => {
    const ext = ((window as any).lose = document.querySelector<HTMLCanvasElement>('#cube > canvas')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!);
    ext.loseContext();
  });
  await expect(page.locator(`${cube}[state="error"]`)).toHaveCount(1);
  await page.evaluate(() => (window as any).lose.restoreContext());
  await expect(page.locator(`${cube}[state="rendered"]`)).toHaveCount(1);
  if (browserName !== 'webkit') expect(await floorOf(page)).toEqual(before);
});

test('RemovalAfterLostContextIsQuiet', async ({ page, pageErrors }) => {
  // Every warning too: browsers differ in how they report an object of a context that was lost.
  const messages: string[] = [];
  page.on('console', (m) => { if (['warning', 'error'].includes(m.type())) messages.push(m.text()); });
  await open(page);
  await show(page, 'cube', [[0, 0, 0, 40, 40, 20]]);
  await withFloor(page);
  const shadow = async () => {
    const [near, away] = await floorAt(page, [[20, -2], [20, -30]], { view: true });
    expect(away!.alpha, 'a floor').toBeGreaterThan(60);
    expect(near!.light, 'a shadow').toBeLessThan(away!.light * 0.92);
  };
  await shadow();
  // The cut and the wireframe have buffers of their own.
  await page.locator(cube).evaluate((el) => { el.setAttribute('built-height', '50%'); el.setAttribute('wireframe', ''); });
  await frames(page);
  await page.evaluate(() => {
    const held = ((window as any).held = new Set<object>());
    const gl = WebGL2RenderingContext.prototype as any;
    for (const kind of ['Buffer', 'VertexArray', 'Program', 'Texture', 'Framebuffer', 'Renderbuffer']) {
      const [create, remove] = [gl[`create${kind}`], gl[`delete${kind}`]];
      gl[`create${kind}`] = function () { const made = create.call(this); if (made) held.add(made); return made; };
      gl[`delete${kind}`] = function (object: object) { held.delete(object); remove.call(this, object); };
    }
    const canvas = document.querySelector<HTMLCanvasElement>('#cube > canvas')!;
    Object.assign(window, { canvas, lose: canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')! });
    // three.js's own empty textures and framebuffers, made before anything is drawn. They only go with the context.
    canvas.addEventListener('webglcontextrestored', () => held.clear(), { once: true });
    (window as any).lose.loseContext();
  });
  await expect(page.locator(`${cube}[state="error"]`)).toHaveCount(1);
  await page.evaluate(() => (window as any).lose.restoreContext());
  await expect(page.locator(`${cube}[state="rendered"]`)).toHaveCount(1);
  await frames(page);
  // A wireframe has no shadow to make: the floor is drawn without the textures that were let go of.
  expect(await page.evaluate(() => (window as any).canvas.getContext('webgl2').getError()), 'a floor without its shadow').toBe(0);
  // The shadow is made again when the wireframe goes.
  await page.locator(cube).evaluate((el) => el.removeAttribute('wireframe'));
  await shadow();
  expect(await page.evaluate(() => (window as any).held.size), 'drawn again, with new buffers').toBeGreaterThan(0);

  messages.length = 0;
  const glError = await page.evaluate(async () => {
    const gl = (window as any).canvas.getContext('webgl2') as WebGL2RenderingContext;
    while (gl.getError());
    document.getElementById('cube')!.remove();
    await new Promise((r) => setTimeout(r));
    return gl.getError();
  });
  expect(glError).toBe(0);
  // The context waits a moment for another view, then it goes too.
  await expect.poll(() => page.evaluate(() => (window as any).canvas.getContext('webgl2').isContextLost()), { timeout: 10_000 }).toBe(true);
  expect(await page.evaluate(() => (window as any).held.size), 'buffers, programs and textures left').toBe(0);
  // Firefox writes that the context went, which it did on purpose.
  expect(messages.filter((text) => !text.includes('WebGL context was lost.'))).toEqual([]);
  expect(pageErrors).toEqual([]);
});

// ── built-height ────────────────────────────────────────────────────────────

/** Replaces the part by boxes `[x, y, z, wide, deep, high, colour, name]`, seen from the front, far away, without the plate. */
async function show(page: Page, id: string, boxes: Array<[number, number, number, number, number, number, string?, string?]>): Promise<void> {
  const loads = (await events(page, id)).length;
  await page.evaluate(([i, list]) => {
    const el = document.getElementById(i as string) as any;
    el.hideGrid = true;
    el.model = {
      meshes: (list as any[]).map(([x, y, z, w, d, h, color, name]) => ({
        color,
        name,
        positions: new Float32Array([0, 1, 2, 3, 4, 5, 6, 7].flatMap((c) => [x + (c & 1 ? w : 0), y + (c & 2 ? d : 0), z + (c & 4 ? h : 0)])),
        indices: new Uint16Array([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]),
      })),
    };
  }, [id, boxes] as const);
  await expect.poll(async () => (await events(page, id)).length).toBe(loads + 1);
}
/** Looks at the middle of the part from a direction, from so far away that the lines of sight are nearly parallel. */
const lookFrom = (page: Page, id: string, x: number, y: number, z: number) =>
  page.evaluate(([i, ...d]) => {
    const el = document.getElementById(i as string) as any;
    el.reset();
    // The middle of the part, which is not exactly the middle of the picture.
    const { min, max } = el._shown.model;
    const [x, y, z] = [0, 1, 2].map((axis) => ((min[axis] + max[axis]) / 2) * el._placement.scale) as [number, number, number];
    const t = { x, y, z };
    const [dx, dy, dz] = d as number[];
    el.camera = { position: { x: t.x + dx * 2000, y: t.y + dy * 2000, z: t.z + dz * 2000 }, target: t, fov: 2 };
  }, [id, x, y, z] as const);
type Still = { solid: number; ghost: number; share: number; center: number[]; data: Uint8Array };
/** What a still holds: its opaque and its see-through pixels, and the opaque share of the column in the middle. */
const still = async (page: Page, id: string): Promise<Still> => {
  const { text, ...seen } = await page.evaluate(async (i) => {
    const blob: Blob = await (document.getElementById(i) as any).toBlob({ type: 'image/png', width: 200, height: 200, background: 'transparent' });
    const image = await createImageBitmap(blob);
    const copy = Object.assign(document.createElement('canvas'), { width: 200, height: 200 });
    const ctx = copy.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, 200, 200);
    const count = (step: number, from: number) => {
      let [solid, ghost] = [0, 0];
      for (let p = from; p < data.length; p += step) {
        if (data[p + 3] > 250) solid++;
        else if (data[p + 3] > 8) ghost++;
      }
      return { solid, ghost };
    };
    const all = count(4, 0);
    const column = count(800, 400);
    const center = (100 * 200 + 100) * 4;
    // As one text: a list of 160,000 numbers takes some browsers seconds to hand over.
    let bytes = '';
    for (let p = 0; p < data.length; p += 8000) bytes += String.fromCharCode(...data.subarray(p, p + 8000));
    return { ...all, share: column.solid / (column.solid + column.ghost), center: [...data.slice(center, center + 4)], text: btoa(bytes) };
  }, id);
  return { ...seen, data: Buffer.from(text, 'base64') };
};
const build = (page: Page, id: string, value: unknown) => page.evaluate(async ([i, v]) => {
  const el = document.getElementById(i as string) as any;
  el.builtHeight = v;
  await el.updateComplete;
}, [id, value] as const);
/** Pixels that differ visibly between two stills; with `inside`, only those whose neighbours do too, which leaves out edges. */
const different = (a: Still, b: Still, inside = false): number => {
  const differs = (p: number) => [0, 1, 2, 3].some((c) => Math.abs((a.data[p + c] ?? 0) - (b.data[p + c] ?? 0)) > 24);
  let n = 0;
  for (let p = 0; p < a.data.length; p += 4) if (differs(p) && (!inside || [-4, 4, -800, 800].every((d) => differs(p + d)))) n++;
  return n;
};

test('BuiltHeightCutsAtMillimetres', async ({ page }) => {
  await open(page);
  await show(page, 'cube', [[0, 0, 5, 20, 20, 40, 'rgb(20, 60, 230)']]);
  await lookFrom(page, 'cube', 0, -1, 0);
  const whole = await still(page, 'cube');
  // The edge is smoothed: one see-through pixel at each end.
  expect(whole.share).toBeGreaterThan(0.95);
  await page.locator(cube).evaluate((el) => el.setAttribute('built-height', '10'));
  // Above the plate, which is under the part: this one starts at 5 mm in its file.
  expect((await still(page, 'cube')).share).toBeCloseTo(0.25, 1);
  await expect(page.locator(cube)).toContainText('20 × 20 × 40 mm · Built to 10 of 40 mm');
  await build(page, 'cube', 30);
  expect((await still(page, 'cube')).share).toBeCloseTo(0.75, 1);
  for (const none of [0, -3]) {
    await build(page, 'cube', none);
    const ghost = await still(page, 'cube');
    expect(ghost.solid).toBe(0);
    expect(ghost.ghost).toBeGreaterThan(1000);
  }
  await expect(page.locator(cube)).toContainText('Built to 0 of 40 mm');
  for (const all of [40, 999]) {
    await build(page, 'cube', all);
    expect(different(await still(page, 'cube'), whole)).toBe(0);
  }
  await expect(page.locator(cube)).toContainText('Built to 40 of 40 mm');
  for (const nothing of ['soon', null]) {
    await build(page, 'cube', nothing);
    expect(different(await still(page, 'cube'), whole)).toBe(0);
    await expect(page.locator(cube)).not.toContainText('Built');
  }
});

test('BuiltHeightTakesPercentage', async ({ page }) => {
  await open(page);
  await show(page, 'cube', [[0, 0, 0, 20, 20, 40]]);
  await lookFrom(page, 'cube', 0, -1, 0);
  await page.locator(cube).evaluate((el) => el.setAttribute('built-height', '31%'));
  expect((await still(page, 'cube')).share).toBeCloseTo(0.31, 1);
  await expect(page.locator(cube)).toContainText('Built to 12.4 of 40 mm');
  const share = await still(page, 'cube');
  await build(page, 'cube', 12.4);
  expect(different(await still(page, 'cube'), share)).toBe(0);
  await build(page, 'cube', '100%');
  expect((await still(page, 'cube')).share).toBeGreaterThan(0.95);
});

test('BuiltHeightFollowsUpAxisAndUnits', async ({ page }) => {
  await open(page);
  await page.locator(cube).evaluate((el) => { el.setAttribute('up', 'y'); el.setAttribute('units', 'in'); });
  // Two inches along the file's Y.
  await show(page, 'cube', [[0, 1, 0, 1, 2, 1]]);
  await page.evaluate(() => {
    const el = document.getElementById('cube') as any;
    const { target: t } = el.camera;
    el.camera = { position: { x: t.x, y: t.y, z: t.z + 2000 }, target: t, up: { x: 0, y: 1, z: 0 }, fov: 3 };
  });
  await page.locator(cube).evaluate((el) => el.setAttribute('built-height', '12.7'));
  const seen = await still(page, 'cube');
  expect(seen.share).toBeCloseTo(0.25, 1);
  // From the ground: the built part is at the bottom of the picture.
  const row = (y: number) => seen.data[(y * 200 + 100) * 4 + 3];
  const rows = Array.from({ length: 200 }, (_, y) => row(y));
  expect(rows.indexOf(255)).toBeGreaterThan(rows.findIndex((a) => a > 8) + 20);
  await expect(page.locator(cube)).toContainText('Built to 12.7 of 50.8 mm');
});

test('BuiltHeightLooksClosed', async ({ page }) => {
  await open(page);
  await page.locator(cube).evaluate((el) => el.setAttribute('style', '--void-model-viewer-ghost-surface: transparent'));
  const [blue, orange] = ['rgb(20, 60, 230)', 'rgb(240, 130, 20)'];
  // A box cut in half looks like one of half the height, from above too: also with another body inside or beside it.
  const parts = (high: number): Parameters<typeof show>[2] => [[0, 0, 0, 20, 20, high, blue], [5, 5, 2, 5, 5, high - 3, blue], [30, 0, 0, 10, 20, high, orange]];
  await show(page, 'cube', parts(10));
  await lookFrom(page, 'cube', 0.5, -0.6, 0.6);
  const pose = await page.evaluate(() => (document.getElementById('cube') as any).camera);
  const half = await still(page, 'cube');
  expect(half.solid).toBeGreaterThan(2000);
  await show(page, 'cube', parts(20));
  await page.evaluate((c) => { (document.getElementById('cube') as any).camera = c; }, pose);
  expect(different(await still(page, 'cube'), half, true)).toBeGreaterThan(1000);
  await build(page, 'cube', 10);
  expect(different(await still(page, 'cube'), half, true)).toBe(0);
});

test('BuiltHeightKeepsCameraAndModel', async ({ page }) => {
  await open(page);
  await drag(page, 40, 20);
  await page.locator(cube).evaluate((el) => el.setAttribute('built-height', '5'));
  await frames(page, 5);
  const before = await camera(page);
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  const uploads = await page.evaluate(async () => {
    const proto = WebGL2RenderingContext.prototype as any;
    const { bufferData } = proto;
    let count = 0;
    proto.bufferData = function (...args: any[]) { count++; return bufferData.apply(this, args); };
    const el = document.getElementById('cube') as any;
    for (const value of [8, '50%', 12, 0, 20, null, 3]) {
      el.builtHeight = value;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    proto.bufferData = bufferData;
    return count;
  });
  expect(uploads, 'geometry sent to the GPU again').toBe(0);
  expect(await camera(page)).toEqual(before);
  expect(requests).toEqual([]);
  expect(await events(page, 'cube')).toHaveLength(1);
});

test('BuiltHeightDrawsNothingWhileIdle', async ({ page }) => {
  await open(page);
  await page.locator(cube).evaluate((el) => { el.setAttribute('hide-grid', ''); el.setAttribute('built-height', '5'); });
  await frames(page, 10);
  const idle = await draws(page);
  await frames(page, 30);
  expect(await draws(page)).toBe(idle);
  // One frame for each change: the solid, the ghost, two counts and the cap.
  await build(page, 'cube', 7);
  await frames(page, 10);
  expect(await draws(page)).toBe(idle + 5);
  // All built: nothing but the part.
  await build(page, 'cube', '100%');
  await frames(page, 10);
  expect(await draws(page)).toBe(idle + 6);
});

test('BuiltHeightInStill', async ({ page }) => {
  await open(page);
  await show(page, 'cube', [[0, 0, 0, 20, 20, 20]]);
  await lookFrom(page, 'cube', 0, -1, 0);
  // Set just before, and not drawn on the page yet.
  await page.evaluate(() => { (document.getElementById('cube') as any).builtHeight = '50%'; });
  expect((await still(page, 'cube')).share).toBeCloseTo(0.5, 1);
  await page.evaluate(() => {
    const el = Object.assign(document.createElement('void-model-viewer'), { id: 'away', hidden: true, builtHeight: 0, hideGrid: true, src: '/models/dial.3mf' });
    document.getElementById('extra')!.append(el);
  });
  await expect(page.locator('#away')).toHaveAttribute('state', 'rendered');
  const away = await still(page, 'away');
  expect(away.solid).toBe(0);
  expect(away.ghost).toBeGreaterThan(1000);
});

test('BuiltHeightWithSelectionAndWireframe', async ({ page }) => {
  await open(page);
  await page.locator(cube).evaluate((el) => el.setAttribute('style', '--void-model-viewer-body-surface-selected: rgb(20, 160, 60); --void-model-viewer-body-border: rgb(230, 20, 20)'));
  await show(page, 'cube', [[0, 0, 0, 20, 20, 20, 'rgb(20, 60, 230)', 'Box']]);
  await lookFrom(page, 'cube', 0, -1, 0.02);
  await build(page, 'cube', '60%');
  expect((await still(page, 'cube')).center[2]).toBeGreaterThan(100);
  await page.evaluate(() => { (document.getElementById('cube') as any).selection = ['Box']; });
  const selected = await still(page, 'cube');
  expect(selected.center[1]).toBeGreaterThan(selected.center[2] + 40);
  expect(selected.share).toBeCloseTo(0.6, 1);
  // Its ghost is in the colour of the selection too.
  const ghost = (await build(page, 'cube', 0).then(() => still(page, 'cube'))).center;
  expect(ghost[3]).toBeLessThan(250);
  expect(ghost[1]).toBeGreaterThan(ghost[0] + 40);

  const surface = selected.solid;
  await page.evaluate(() => { const el = document.getElementById('cube') as any; el.selection = null; el.builtHeight = '60%'; el.wireframe = true; });
  const lines = await still(page, 'cube');
  expect(lines.solid + lines.ghost).toBeGreaterThan(200);
  expect(lines.solid).toBeLessThan(surface / 4);
});

test('BuiltHeightSurvivesLostContext', async ({ page }) => {
  await open(page);
  await show(page, 'cube', [[0, 0, 0, 20, 20, 20]]);
  await lookFrom(page, 'cube', 0, -1, 0);
  await build(page, 'cube', '50%');
  const before = await still(page, 'cube');
  await page.evaluate(async () => {
    const lose = document.querySelector<HTMLCanvasElement>('#cube > canvas')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!;
    lose.loseContext();
    await new Promise((r) => setTimeout(r, 100));
    lose.restoreContext();
  });
  await expect(page.locator(cube)).toHaveAttribute('state', 'rendered');
  expect(different(await still(page, 'cube'), before)).toBe(0);
});

test('BuiltHeightSurvivesRemoval', async ({ page }) => {
  await open(page);
  await show(page, 'cube', [[0, 0, 0, 20, 20, 20]]);
  await lookFrom(page, 'cube', 0, -1, 0);
  await build(page, 'cube', '50%');
  const before = await still(page, 'cube');
  // Taken out, which gives the context back, and put in again: the next view gets another one or a used one.
  await page.evaluate(async () => {
    const el = document.getElementById('cube')!;
    el.remove();
    await new Promise((r) => setTimeout(r));
    document.getElementById('extra')!.append(el);
  });
  await expect(page.locator(`${cube}[state="rendered"]`)).toHaveCount(1);
  expect(different(await still(page, 'cube'), before)).toBe(0);
});

const lazy = (page: Page) => page.goto('/model-viewer-lazy');
const states = (page: Page): Promise<string[]> => page.evaluate(() => [...document.querySelectorAll('#list > void-model-viewer')].map((el) => el.getAttribute('state')!));
/** Which of the list are within 200px of the viewport, and which have a context that works. */
const near = (page: Page): Promise<boolean[]> => page.evaluate(() => [...document.querySelectorAll('#list > void-model-viewer')].map((el) => { const b = el.getBoundingClientRect(); return b.bottom > -200 && b.top < innerHeight + 200; }));
const live = (page: Page): Promise<number> => page.evaluate(() => (window as any).liveContexts());

// ── G-code ──────────────────────────────────────────────────────────────────

const BOX = '/models/box.gcode';

test('GcodeFromAddress: its tools, layers and size, read in a worker that loads with the first file', async ({ page }) => {
  const fetched: string[] = [];
  page.on('request', (request) => { if (/gcode/.test(request.url())) fetched.push(new URL(request.url()).pathname); });
  await open(page);
  expect(fetched).toEqual([]);
  await page.locator(cube).evaluate((el, src) => el.setAttribute('src', src), BOX);
  await expect.poll(async () => (await events(page, 'cube')).length).toBe(2);
  const [, load] = await events(page, 'cube') as [ModelEvent, ModelEvent & { layers: number[] }];
  expect(load).toMatchObject({ type: 'void-load', format: 'gcode', warnings: [] });
  expect(load.layers).toHaveLength(40);
  expect(load.layers.slice(0, 2)).toEqual([0.25, 0.5]);
  // The line that primes the nozzle, beside the box, is not in its size.
  await expect(page.locator(cube)).toContainText(/40\.\d+ × 30\.\d+ × 10 mm/);
  await expect(page.locator(cube)).not.toHaveAttribute('data-incomplete');
  expect(fetched.some((path) => path.endsWith('/gcode-worker.js'))).toBe(true);
  expect(page.workers()).toHaveLength(0);
});

test('GcodeSkirt: not in the size, but in the first view; the height is of the whole print', async ({ page }) => {
  const ring = (from: number, to: number) => [`G0 X${from} Y${from}`, ...[[to, from], [to, to], [from, to], [from, from]].map(([x, y]) => `G1 X${x} Y${y} E2`)];
  const lines = ['G90', 'M83'];
  // The tower goes on for ten layers above the part.
  for (let l = 1; l <= 20; l++) {
    lines.push(';LAYER_CHANGE', `G0 Z${l}`);
    if (l === 1) lines.push(';TYPE:Skirt', ...ring(0, 85));
    if (l <= 10) lines.push(';TYPE:External perimeter', ...ring(10, 75));
    lines.push(';TYPE:Prime tower', ...ring(78, 82));
  }
  await page.route('**/skirt.gcode', (route) => route.fulfill({ body: lines.join('\n') }));
  await open(page);
  const { size, layers } = await add(page, 'skirt', { src: '/skirt.gcode', 'built-height': '50%' }) as ModelEvent & { size: { x: number; y: number; z: number }; layers: number[] };
  for (const side of [size.x, size.y]) {
    expect(side).toBeGreaterThan(65);
    expect(side).toBeLessThan(67);
  }
  expect(size.z).toBe(20);
  expect(layers.at(-1)).toBe(20);
  await expect(page.locator('#skirt')).toContainText('Built to 10 of 20 mm');
  // All that is drawn is in the picture, with the space around it, and the camera is as close as it comes to all of it.
  const skirt = await reach(page, 'skirt', { min: [0, 0, 0], max: [85, 85, 1] });
  expect(Math.max(...Object.values(skirt))).toBeLessThan(0.88);
  expect(Math.abs((await closeness(page, 'skirt', { min: [0, 0, 0], max: [85, 85, 20] })) - 1)).toBeLessThan(0.02);
});

test('GcodeFromApplication: a file by its name, bytes by their content', async ({ page }) => {
  await open(page);
  await page.evaluate(async (src) => {
    const bytes = await (await fetch(src)).arrayBuffer();
    const el = document.getElementById('cube') as any;
    const loaded = () => new Promise((resolve) => el.addEventListener('void-load', resolve, { once: true }));
    let load = loaded();
    el.model = new File([bytes], 'job.gco');
    await load;
    load = loaded();
    el.model = bytes;
    await load;
  }, BOX);
  expect((await events(page, 'cube')).slice(1).map(({ type, format }) => [type, format])).toEqual([['void-load', 'gcode'], ['void-load', 'gcode']]);
});

test('GcodeReplacedWhileLoading: a newer model ends the worker, and only its own part shows', async ({ page }) => {
  await open(page);
  await page.evaluate(async (src) => {
    const box = await (await fetch(src)).text();
    // The box a thousand times over: long enough to be under way when the next model comes.
    const el = document.getElementById('cube') as any;
    const { terminate } = Worker.prototype;
    (window as any).ended = 0;
    Worker.prototype.terminate = function () { (window as any).ended++; return terminate.call(this); };
    el.model = new File(Array(1000).fill(box), 'long.gcode');
    await el.updateComplete;
    const { postMessage } = Worker.prototype;
    await new Promise<void>((resolve) => { Worker.prototype.postMessage = function (...args: any) { (postMessage as any).apply(this, args); resolve(); }; });
    el.model = null;
    el.src = '/models/dial.3mf';
  }, BOX);
  await expect.poll(async () => (await events(page, 'cube')).length).toBe(2);
  expect((await events(page, 'cube'))[1]).toMatchObject({ type: 'void-load', format: '3mf' });
  expect(await page.evaluate(() => (window as any).ended)).toBe(1);
  expect(page.workers()).toHaveLength(0);
});

test('GcodeBroken: not readable, nothing to draw, partly readable', async ({ page }) => {
  await open(page);
  const give = (text: string) => page.evaluate((t) => { (document.getElementById('cube') as any).model = new File([t], 'a.gcode'); }, text);
  await give('<title>Not found</title>');
  await expect(page.locator(cube)).toContainText('Could not read this model.');
  await give('G28\nG0 X10\n');
  await expect(page.locator(cube)).toContainText('This model has nothing in it.');
  await give('M83\nG0 Z0.2\nG1 X10 E1\nG1 Xten E1\n');
  await expect(page.locator(cube)).toHaveAttribute('data-incomplete');
  await expect(page.locator(cube)).toContainText('Some of this model could not be read.');
  expect((await events(page, 'cube')).slice(1).map(({ code, warnings }) => code ?? warnings)).toEqual(['PARSE_FAILED', 'EMPTY_MODEL', ['Line 4: a move that cannot be read was left out.']]);
});

test('GcodeTooLarge: says so instead of drawing', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const lines = ['M83\nG0 Z0.2\n'];
    for (let i = 0; i < 1_000_100; i++) lines.push(i & 1 ? 'G1 X1 E1\n' : 'G1 X0 Y9 E1\n');
    (document.getElementById('cube') as any).model = new File([lines.join('')], 'large.gcode');
  });
  await expect(page.locator(cube)).toContainText('This file is too large to show here.', { timeout: 20_000 });
  expect((await events(page, 'cube'))[1]).toMatchObject({ type: 'void-error', code: 'TOO_LARGE' });
});

test('GcodeColors: a mesh for each tool, in the colours the application gives', async ({ page }) => {
  await open(page);
  await page.locator(cube).evaluate((el, src) => { el.setAttribute('hide-grid', ''); el.setAttribute('src', src); }, BOX);
  await expect.poll(async () => (await events(page, 'cube')).length).toBe(2);
  await lookFrom(page, 'cube', 0, 0, 1);
  const lid = async () => (await still(page, 'cube')).center;
  const spread = ([r, g, b]: number[]) => Math.max(r!, g!, b!) - Math.min(r!, g!, b!);
  expect(spread(await lid())).toBeLessThan(40);
  await page.locator(cube).evaluate((el: any) => { el.colors = { T0: 'rgb(20, 60, 230)', T1: 'rgb(230, 60, 20)' }; });
  let [r, , b] = await lid();
  expect(r).toBeGreaterThan(b! + 80);
  await lookFrom(page, 'cube', 0, -1, 0);
  [r, , b] = await lid();
  expect(b).toBeGreaterThan(r! + 80);
  await page.locator(cube).evaluate((el: any) => { el.colors = null; });
  expect(spread(await lid())).toBeLessThan(40);
  expect(await events(page, 'cube'), 'no load').toHaveLength(2);
});

test('GcodeBuiltHeight: solid up to a layer, a ghost of one surface above', async ({ page }) => {
  await open(page);
  await page.locator(cube).evaluate((el, src) => { el.setAttribute('hide-grid', ''); el.setAttribute('src', src); }, BOX);
  await expect.poll(async () => (await events(page, 'cube')).length).toBe(2);
  await lookFrom(page, 'cube', 0, -1, 0);
  // Closer: the box is low, and its first and last row of pixels are smoothed.
  await page.locator(cube).evaluate((el: any) => { el.camera = { fov: 1.25 }; });
  expect((await still(page, 'cube')).share).toBeGreaterThan(0.9);
  await page.locator(cube).evaluate((el: any) => { el.builtHeight = (window as any).modelEvents.at(-1).layers[19]; });
  await expect(page.locator(cube)).toContainText('Built to 5 of 10 mm');
  const half = await still(page, 'cube');
  expect(half.share).toBeCloseTo(0.5, 1);
  // A line of sight goes through dozens of strands: they must not add up to a solid.
  await build(page, 'cube', 0);
  const none = await still(page, 'cube');
  expect(none.solid).toBe(0);
  expect(none.center[3]).toBeLessThan(150);
  // From above, the filling shows at the cut, not a flat surface over it.
  await build(page, 'cube', 5);
  await lookFrom(page, 'cube', 0.5, -0.6, 0.8);
  /** Pixels around the middle that are clearly darker or lighter than those of a flat top. */
  const uneven = ({ data }: Still, flat: number): number => {
    let n = 0;
    for (let y = 85; y < 105; y++) for (let x = 80; x < 120; x++) if (Math.abs(data[(y * 200 + x) * 4] - flat) > 12) n++;
    return n;
  };
  const cut = await still(page, 'cube');
  await build(page, 'cube', null);
  const top = await still(page, 'cube');
  expect(uneven(top, top.center[0])).toBeLessThan(200);
  expect(uneven(cut, top.center[0])).toBeGreaterThan(300);
  await lookFrom(page, 'cube', 0, -0.05, 1);
  const lid = await still(page, 'cube');
  // One layer built: the top of its strands is there, although the cut goes exactly through it.
  await build(page, 'cube', 0.25);
  const first = await still(page, 'cube');
  expect(first.solid).toBeGreaterThan(lid.solid * 0.95);
});

// ── Many parts ──────────────────────────────────────────────────────────────

/** Serves a board with this many components, named `U1` and up in rows from one corner, and shows it. */
async function showBoard(page: Page, parts: number, triangles = 12): Promise<void> {
  const body = Buffer.from(boardGlb(parts, triangles, true));
  await page.route('/models/board.glb', (route) => route.fulfill({ body }));
  const loads = (await events(page, 'cube')).length;
  await page.locator(cube).evaluate((el) => { el.setAttribute('hide-grid', ''); el.setAttribute('src', '/models/board.glb'); });
  await expect.poll(async () => (await events(page, 'cube')).length, { timeout: 20_000 }).toBe(loads + 1);
}
/** Looks straight down at component `i` of a board of `parts`, close enough that it fills the middle of the view. */
const lookAtPart = (page: Page, parts: number, i: number) =>
  page.evaluate(([n, index]) => {
    const rows = Math.ceil(Math.sqrt(n!));
    const cell = 150.4 / rows;
    const [x, y] = [((index! - 1) % rows + 0.5) * cell - 75.2, -((Math.floor((index! - 1) / rows) + 0.5) * cell - 75.2)];
    (document.getElementById('cube') as any).camera = { position: { x, y: y - 0.001, z: 60 }, target: { x, y, z: 0 }, fov: 1 };
  }, [parts, i]);

test('ManyPartsAreFewDrawCalls', async ({ page }) => {
  await open(page);
  await showBoard(page, 2000);
  expect((await events(page, 'cube')).at(-1)).toMatchObject({ type: 'void-load', format: 'glb', triangles: 32_196 });
  const calls = () => page.evaluate(() => (document.getElementById('cube') as any)._scene._renderer.info.render.calls);
  await frames(page);
  expect(await calls()).toBeLessThanOrEqual(3);
  // Selected, coloured, cut and as lines: a few more, and none for each part.
  await page.locator(cube).evaluate((el: any) => { el.selection = ['U1', 'U77']; el.colors = { U5: 'red', U6: 'blue' }; el.builtHeight = '60%'; });
  await frames(page);
  expect(await calls()).toBeLessThanOrEqual(12);
  await page.locator(cube).evaluate((el: any) => { el.wireframe = true; });
  await frames(page);
  expect(await calls()).toBeLessThanOrEqual(6);
});

test('SelectInAMergedModel', async ({ page }) => {
  await open(page);
  await showBoard(page, 2000);
  await page.locator(cube).evaluate((el) => {
    el.setAttribute('style', '--void-model-viewer-body-surface-selected: rgb(20, 160, 60)');
    (window as any).picked = [];
    el.addEventListener('void-select', (e) => (window as any).picked.push((e as CustomEvent).detail));
  });
  for (const part of [1, 1234, 2000]) {
    await lookAtPart(page, 2000, part);
    await frames(page);
    await page.locator(view()).click();
    // Its place in the file: the board itself comes first.
    await expect.poll(() => page.evaluate(() => (window as any).picked.at(-1))).toMatchObject({ value: `U${part}`, item: { name: `U${part}`, index: part } });
  }
  // The last one is in the middle of the view: only it changes, and changes back.
  const green = async () => { const [r, g, b] = (await still(page, 'cube')).center; return g! > r! + 40 && g! > b! + 40; };
  expect(await green()).toBe(false);
  await page.locator(cube).evaluate((el: any) => { el.selection = ['U1234']; });
  expect(await green()).toBe(false);
  await page.locator(cube).evaluate((el: any) => { el.selection = ['U2000']; });
  expect(await green()).toBe(true);
  await page.locator(cube).evaluate((el: any) => { el.selection = null; });
  expect(await green()).toBe(false);
});

test('ColoursChangeWithoutARebuild', async ({ page }) => {
  await open(page);
  await showBoard(page, 10_000);
  await lookAtPart(page, 10_000, 4321);
  await frames(page);
  const { uploads, geometries } = await page.evaluate(async () => {
    const el = document.getElementById('cube') as any;
    const count = () => el._scene._renderer.info.memory.geometries;
    const before = count();
    const proto = WebGL2RenderingContext.prototype as any;
    const kept = { bufferData: proto.bufferData, bufferSubData: proto.bufferSubData };
    let uploads = 0;
    for (const name of Object.keys(kept) as Array<keyof typeof kept>) proto[name] = function (...args: any[]) { uploads++; return kept[name].apply(this, args); };
    for (const change of [{ selection: ['U1'] }, { colors: { U2: 'red' } }, { selection: null }, { colors: { U4321: 'rgb(20, 60, 230)' } }]) {
      Object.assign(el, change);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    Object.assign(proto, kept);
    return { uploads, geometries: count() - before };
  });
  expect([uploads, geometries], 'geometry sent to the GPU again, or made').toEqual([0, 0]);
  const [r, , b] = (await still(page, 'cube')).center;
  expect(b).toBeGreaterThan(r! + 80);
  expect(await events(page, 'cube'), 'no load').toHaveLength(2);
});

test('TooManyPartsEndsWithTooLarge', async ({ page }) => {
  await open(page);
  // 5 MB for 50,001 parts, and one more: the board.
  const body = Buffer.from(boardGlb(50_000, 12, true));
  await page.route('/models/board.glb', (route) => route.fulfill({ body }));
  await page.locator(cube).evaluate((el) => el.setAttribute('src', '/models/board.glb'));
  await expect(page.locator(cube)).toContainText('This file is too large to show here.', { timeout: 20_000 });
  expect((await events(page, 'cube')).at(-1)).toMatchObject({ type: 'void-error', code: 'TOO_LARGE', message: 'The model has more than 50000 parts.' });
  // And so does an application's own data; the next model shows.
  await page.locator(cube).evaluate((el: any) => { el.model = { meshes: Array(60_000).fill({ positions: new Float32Array(9) }) }; });
  await expect.poll(async () => (await events(page, 'cube')).length).toBe(3);
  expect((await events(page, 'cube')).at(-1)).toMatchObject({ type: 'void-error', code: 'TOO_LARGE' });
  await show(page, 'cube', [[0, 0, 0, 20, 20, 20]]);
  await expect(page.locator(cube)).toHaveAttribute('state', 'rendered');
});

test('MergedLooksLikeSeparate: colours, see-through parts behind each other, open ones, a cut and lines', async ({ page }) => {
  await open(page);
  // 99 boxes, which are drawn one by one, and the same with a hundredth that is a single point in the first, so that
  // it shows nowhere, not even as lines. These are drawn together.
  const give = async (count: number) => {
    const loads = (await events(page, 'cube')).length;
    await page.evaluate((n) => {
      let seed = 7;
      const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const box = (x: number, y: number, z: number, w: number, d: number, h: number) => new Float32Array([0, 1, 2, 3, 4, 5, 6, 7].flatMap((c) => [x + (c & 1 ? w : 0), y + (c & 2 ? d : 0), z + (c & 4 ? h : 0)]));
      const indices = new Uint16Array([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]);
      const meshes = Array.from({ length: 99 }, (_, i) => ({
        name: `B${i}`,
        indices,
        positions: i ? box(random() * 60, random() * 60, random() * 20, 4 + random() * 20, 4 + random() * 20, 4 + random() * 20) : box(0, 0, 0, 80, 80, 4),
        color: i % 5 === 1 ? undefined : i % 2 ? `rgb(${(i * 37) % 255}, ${(i * 91) % 255}, 120)` : [random(), random(), random()],
        colors: i % 5 === 1 ? Float32Array.from({ length: 24 }, random) : undefined,
        normals: i % 3 === 1 ? new Float32Array(24).fill(Math.sqrt(1 / 3)) : undefined,
        opacity: i % 4 === 2 ? 0.5 : undefined,
        open: i % 13 === 3 || undefined,
      }));
      const el = document.getElementById('cube') as any;
      el.hideGrid = true;
      el.model = { meshes: [...meshes, { name: 'Hidden', indices, positions: box(1, 1, 1, 0, 0, 0) }].slice(0, n) };
    }, count);
    await expect.poll(async () => (await events(page, 'cube')).length).toBe(loads + 1);
  };
  const looks = [{}, { selection: ['B2', 'B40', 'B41'], colors: { B7: 'rgb(255, 0, 200)', B10: 'lime' } }, { builtHeight: '53%', selection: ['B2', 'B40'] }, { wireframe: true, builtHeight: '53%', selection: ['B2', 'B40'] }];
  const stills = async () => {
    const all: Still[] = [];
    for (const [x, y, z] of [[0.6, -0.6, 0.5], [-0.3, 0.8, 0.6]] as const) {
      await lookFrom(page, 'cube', x, y, z);
      for (const look of looks) {
        await page.locator(cube).evaluate((el, set) => { Object.assign(el, { selection: null, colors: null, builtHeight: null, wireframe: false }, set); }, look);
        all.push(await still(page, 'cube'));
      }
    }
    return all;
  };
  await give(99);
  const separate = await stills();
  await give(100);
  const merged = await stills();
  expect(await page.evaluate(() => (document.getElementById('cube') as any)._scene._drawn.length), 'one for each kind').toBeLessThanOrEqual(10);
  expect(separate[0]!.solid).toBeGreaterThan(5000);
  expect(different(separate[0]!, separate[1]!)).toBeGreaterThan(100);
  expect(merged.map((one, i) => different(one, separate[i]!, true))).toEqual(separate.map(() => 0));
});

test('thirty lazy viewers: only those near the viewport load and have a context', async ({ page }) => {
  test.setTimeout(90_000);
  const files = new Set<string>();
  page.on('request', (r) => { if (r.url().includes('/models/')) files.add(new URL(r.url()).search); });
  await lazy(page);
  const settledList = async () => {
    await expect.poll(async () => {
      const [state, close] = [await states(page), await near(page)];
      return state.every((s, i) => s === (close[i] ? 'rendered' : 'waiting'));
    }, { timeout: 20_000 }).toBe(true);
    return (await near(page)).filter(Boolean).length;
  };
  const first = await settledList();
  expect(first).toBeGreaterThan(0);
  expect(first).toBeLessThan(10);
  expect(files.size).toBe(first);
  expect(await live(page)).toBe(first);

  // Through the whole list and back: what is out of sight has no context.
  for (let i = 0; i < 30; i += 3) {
    await page.locator('#list > void-model-viewer').nth(i).evaluate((el) => el.scrollIntoView());
    const shown = await settledList();
    expect(await live(page)).toBe(shown);
  }
  await page.evaluate(() => scrollTo(0, 0));
  await settledList();
  // The views take over each other's: a browser that has to drop one could take that of a view in sight.
  expect(await page.evaluate(() => (window as any).madeContexts())).toBeLessThan(16);
  // Read once each, also those shown twice.
  expect(files.size).toBe(30);
  expect(await page.evaluate(() => (window as any).loads)).toBe(30);
  expect(await page.evaluate(() => (window as any).lostEvents)).toBe(0);
});

test('lazy: no three.js, no file and no context until it is near; eager loads at once', async ({ page }) => {
  const urls: string[] = [];
  page.on('request', (r) => urls.push(r.url()));
  await page.goto('/model-viewer-lazy?only=far');
  await expect(page.locator('#far')).toHaveAttribute('state', 'waiting');
  await frames(page, 10);
  expect(urls.filter((u) => /\/models\/|scene/.test(u))).toEqual([]);
  expect(await live(page)).toBe(0);
  expect(await refusal(page, 'far')).toMatch(/^InvalidStateError: .*loading="lazy"/);
  await page.locator('#far').evaluate((el) => el.setAttribute('loading', 'eager'));
  await expect(page.locator('#far')).toHaveAttribute('state', 'rendered');
  await page.locator('#far').evaluate((el) => el.setAttribute('loading', 'lazy'));
  await expect(page.locator('#far')).toHaveAttribute('state', 'waiting');
});

test('lazy: it comes back with its camera, and what cannot be shown is tried once', async ({ page }) => {
  await page.goto('/model-viewer-lazy?only=far');
  await page.locator('#far').scrollIntoViewIfNeeded();
  await expect(page.locator('#far')).toHaveAttribute('state', 'rendered');
  await page.locator(view('far')).press('ArrowLeft');
  const before = await camera(page, 'far');
  await page.evaluate(() => scrollTo(0, 0));
  await expect(page.locator('#far')).toHaveAttribute('state', 'waiting');
  await page.evaluate(() => document.getElementById('far')!.scrollIntoView());
  await expect(page.locator('#far')).toHaveAttribute('state', 'rendered');
  expect(await camera(page, 'far')).toEqual(before);
  await page.locator('#far').evaluate((el) => el.setAttribute('src', '/models/none.stl'));
  await expect(page.locator('#far')).toHaveAttribute('state', 'error');
  await page.evaluate(() => scrollTo(0, 0));
  await frames(page, 10);
  await expect(page.locator('#far')).toHaveAttribute('state', 'error');
});

test('lazy in a dialog: loads when it opens and gives the context back when it closes', async ({ page }) => {
  await page.goto('/model-viewer-lazy?only=dialog');
  await expect(page.locator('#inside')).toHaveAttribute('state', 'waiting');
  await page.getByRole('button', { name: 'Show in 3D' }).click();
  await expect(page.locator('#inside')).toHaveAttribute('state', 'rendered');
  await page.keyboard.press('Escape');
  await expect(page.locator('#inside')).toHaveAttribute('state', 'waiting');
});

test('the poster shows until the part is drawn and when it fails, in the same place', async ({ page }) => {
  await page.goto('/model-viewer-lazy?only=poster');
  const el = page.locator('#poster');
  const image = el.getByRole('img', { name: 'Cube, a still' });
  const box = () => el.evaluate((e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; });
  await expect(el).toHaveAttribute('state', 'empty');
  await expect(image).toBeVisible();
  // Nothing to press or to read behind it.
  await expect(el.getByRole('img')).toHaveCount(1);
  const [before, still] = [await box(), await image.boundingBox()];

  let go!: () => void;
  const asked = new Promise<void>((r) => { go = r; });
  await page.route('**/slow.stl', async (route) => { await asked; await route.fulfill({ path: `${import.meta.dirname}/../../../docs/public/media/models/calibration-cube.stl` }); });
  await el.evaluate((e) => e.setAttribute('src', '/slow.stl'));
  await expect(el.getByRole('status')).toHaveText('Loading model…');
  await expect(image).toBeVisible();
  expect(await box()).toEqual(before);
  go();
  await expect(el).toHaveAttribute('state', 'rendered');
  await expect(image).toBeHidden();
  expect(await box()).toEqual(before);
  expect(await page.locator(view('poster')).boundingBox()).toEqual(still);
  expect((await pixels(page, 'poster')).drawn).toBeGreaterThan(0.1);

  // Another part takes its place without the poster in between; a file that is none brings the poster back.
  await page.locator(view('poster')).focus();
  await el.evaluate((e) => {
    (window as any).flashed = false;
    new MutationObserver(() => { if (!e.hasAttribute('data-drawn')) (window as any).flashed = true; }).observe(e, { attributes: true });
    e.setAttribute('src', '/models/dial.3mf');
  });
  await expect(el).toHaveAttribute('data-size', '40x40x9');
  expect(await page.evaluate(() => (window as any).flashed)).toBe(false);
  await expect(page.locator(view('poster'))).toBeFocused();
  await el.evaluate((e) => e.setAttribute('src', '/models/none.stl'));
  await expect(el.getByRole('status')).toHaveText('Could not load this model.');
  await expect(image).toBeVisible();
  expect(await box()).toEqual(before);
  await el.evaluate((e) => e.setAttribute('src', '/models/calibration-cube.stl'));
  await expect(el).toHaveAttribute('state', 'rendered');
  await expect(page.locator(view('poster'))).toBeFocused();
});

test('a poster and a lazy view measure the same before the script has loaded', async ({ page }) => {
  await page.goto('/model-viewer-lazy?only=poster&script=later');
  const boxes = () => page.evaluate(() => ['poster', 'far'].map((id) => { const b = document.getElementById(id)!.getBoundingClientRect(); return [b.width, b.height]; }));
  const before = await boxes();
  expect(before[0][1]).toBeGreaterThan(300);
  await page.evaluate(() => (window as any).loadViewer());
  await expect(page.locator('#far')).toHaveAttribute('state', 'waiting');
  expect(await boxes()).toEqual(before);
  await page.locator('#far').evaluate((el) => el.scrollIntoView());
  await expect(page.locator('#far')).toHaveAttribute('state', 'rendered');
  expect(await boxes()).toEqual(before);
});

// ── `live`: a model that is replaced while it is designed ────────────────────

/** Adds a live view with a "Show all" button, and `revise(size, more?)` on the page, which sets a box of that many millimetres. */
async function addLive(page: Page, attributes: Record<string, string> = {}): Promise<void> {
  await open(page);
  await page.evaluate((attrs) => {
    const el = document.createElement('void-model-viewer') as any;
    el.id = 'live';
    el.live = true;
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    el.innerHTML = '<void-model-viewer-caption>Design</void-model-viewer-caption><void-model-viewer-actions><button type="button" data-action="reset">Start</button><button type="button" data-action="frame" data-when="outside">Show all</button></void-model-viewer-actions>';
    document.getElementById('extra')!.append(el);
    (window as any).revise = ([x, y, z]: number[], more: object[] = []) => {
      const positions = new Float32Array([0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? x! : 0, i & 2 ? y! : 0, i & 4 ? z! : 0]));
      const indices = new Uint16Array([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]);
      const loaded = new Promise((resolve) => el.addEventListener('void-load', resolve, { once: true }));
      el.model = { units: 'mm', meshes: [{ name: 'Box', positions, indices }, ...more] };
      return loaded;
    };
  }, attributes);
}
const revise = (page: Page, ...size: number[]) => page.evaluate((s) => (window as any).revise(s).then(() => {}), size);
const liveView = '#live';
const showAll = (page: Page) => page.locator(liveView).getByRole('button', { name: 'Show all' });
/** Whether every corner of the box is in the picture. */
const inPicture = async (page: Page) => Object.values(await reach(page, 'live')).every((v) => v <= 1);
/** Longer than the view takes to look whether the part is in the picture, for what must not happen. */
const looked = (page: Page) => page.evaluate(() => new Promise((r) => setTimeout(r, 250)));

test('BrokenRevisionKeepsTheLastGoodPart', async ({ page }) => {
  await addLive(page);
  const el = page.locator(liveView);
  // Without a good part yet, an error is shown as in any view.
  await el.evaluate((v) => { v.setAttribute('format', 'stl'); v.setAttribute('src', '/models/clip.mtl'); });
  await expect(el).toHaveAttribute('state', 'error');
  await expect(el.getByRole('status')).toHaveText('Could not read this model.');
  await expect(el).toHaveAttribute('data-failed', 'PARSE_FAILED');

  await el.evaluate((v) => { v.removeAttribute('format'); v.setAttribute('src', '/models/calibration-cube.stl'); });
  await expect(el).toHaveAttribute('state', 'rendered');
  await expect(el).not.toHaveAttribute('data-failed');
  const before = (await pixels(page, 'live')).drawn;

  const states = await el.evaluate((v) => {
    const seen = ((window as any).states = [] as (string | null)[]);
    new MutationObserver(() => seen.push(v.getAttribute('state'))).observe(v, { attributeFilter: ['state'] });
    v.setAttribute('src', '/models/gone.stl');
    return seen;
  });
  expect(states).toEqual([]);
  await expect(el).toHaveAttribute('data-failed', 'FETCH_FAILED');
  expect((await events(page, 'live')).at(-1)).toMatchObject({ type: 'void-error', code: 'FETCH_FAILED', src: '/models/gone.stl' });
  await expect(el).toHaveAttribute('state', 'rendered');
  await expect(el).toHaveAttribute('data-size', '20x20x20');
  await expect(el.getByRole('status')).toHaveText('');
  expect((await pixels(page, 'live')).drawn).toBeCloseTo(before, 2);
  // It is still a view to use, and to take a picture of.
  const start = await camera(page, 'live');
  await page.locator(view('live')).press('ArrowLeft');
  await page.locator(view('live')).press('+');
  const moved = await camera(page, 'live');
  expect(moved.azimuth).not.toBe(start.azimuth);
  expect(moved.distance).toBeLessThan(start.distance);
  expect(await el.evaluate(async (v: any) => (await v.toBlob()).size)).toBeGreaterThan(0);

  // The next good one takes its place.
  await el.evaluate((v) => v.setAttribute('src', '/models/dial.3mf'));
  await expect(el).toHaveAttribute('data-size', '40x40x9');
  await expect(el).not.toHaveAttribute('data-failed');
  expect((await events(page, 'live')).at(-1)).toMatchObject({ type: 'void-load', src: '/models/dial.3mf' });
  expect(await page.evaluate(() => (window as any).states)).toEqual([]);

  // Nothing still empties the view.
  await el.evaluate((v) => v.removeAttribute('src'));
  await expect(el).toHaveAttribute('state', 'empty');
  await expect(el).not.toHaveAttribute('data-size');
});

test('FastRevisionsAreShown', async ({ page }) => {
  await addLive(page);
  const result = await page.evaluate(async () => {
    const el = document.getElementById('live') as any;
    let [reading, most, cancelled] = [0, 0, 0];
    let started = () => {};
    (customElements.get('void-model-viewer') as any).registerFormat({
      name: 'slow',
      extensions: ['slow'],
      load: async (buffer: ArrayBuffer, signal: AbortSignal) => {
        most = Math.max(most, ++reading);
        signal.addEventListener('abort', () => cancelled++);
        started();
        await new Promise((r) => setTimeout(r, 120));
        reading--;
        return { units: 'mm', meshes: [{ positions: new Float32Array(buffer) }] };
      },
    });
    const shown: Blob[] = [];
    const revisions: File[] = [];
    el.addEventListener('void-load', (e: CustomEvent) => shown.push(e.detail.model));
    const first = new Promise<void>((resolve) => { started = resolve; });
    for (let i = 1; i <= 20; i++) {
      const file = new File([new Float32Array([0, 0, 0, i, 0, 0, 0, 0, i])], `${i}.slow`);
      revisions.push(file);
      el.model = file;
      // Each comes while an earlier one is read.
      if (i === 1) await first;
      else await new Promise((r) => setTimeout(r, 30));
    }
    await new Promise<void>((resolve) => {
      const done = () => (shown.at(-1) === revisions.at(-1) ? resolve() : el.addEventListener('void-load', done, { once: true }));
      done();
    });
    return { most, cancelled, shown: shown.map((file) => revisions.indexOf(file as File) + 1) };
  });
  expect(result.most).toBe(1);
  expect(result.cancelled).toBe(0);
  // The first is finished, some follow in order, each once, and the last is there.
  expect(result.shown[0]).toBe(1);
  expect(result.shown.at(-1)).toBe(20);
  expect(result.shown.length).toBeGreaterThan(2);
  expect(result.shown.length).toBeLessThan(20);
  expect([...new Set(result.shown)].sort((a, b) => a - b)).toEqual(result.shown);
  await expect(page.locator(liveView)).toHaveAttribute('data-size', '20x0x20');
});

test('GrowingModelStaysInThePicture', async ({ page }) => {
  await addLive(page);
  await revise(page, 4, 4, 10);
  const start = await camera(page, 'live');
  let last = start.distance;
  for (const size of [[8, 4, 10], [60, 4, 10], [60, 90, 10], [60, 90, 200]]) {
    await revise(page, ...size);
    expect(await inPicture(page), size.join('x')).toBe(true);
    const now = await camera(page, 'live');
    expect([now.azimuth, now.polar]).toEqual([start.azimuth, start.polar]);
    expect(now.distance).toBeGreaterThanOrEqual(last);
    last = now.distance;
  }
  expect(last).toBeGreaterThan(start.distance * 5);
  // In a narrower view it fits as well.
  await page.locator(liveView).evaluate((el) => { el.style.inlineSize = '180px'; });
  await expect.poll(() => inPicture(page)).toBe(true);
  await looked(page);
  await expect(page.locator(liveView)).not.toHaveAttribute('data-outside');

  // With motion the camera takes a few frames.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const steps = await page.evaluate(async () => {
    const el = document.getElementById('live') as any;
    const seen: number[] = [];
    el.addEventListener('void-camera-change', (e: CustomEvent) => {
      const { position: p, target: t } = e.detail.camera;
      seen.push(Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z));
    });
    await (window as any).revise([60, 90, 900]);
    await new Promise((r) => setTimeout(r, 600));
    return seen;
  });
  expect(steps.length).toBeGreaterThan(1);
  expect(steps[0]).toBeLessThan(steps.at(-1)! * 0.9);
  expect([...steps].sort((a, b) => a - b)).toEqual(steps);
  expect(await inPicture(page)).toBe(true);
});

test('ShrinkingModelDoesNotZoomIn', async ({ page }) => {
  await addLive(page);
  await revise(page, 80, 80, 80);
  const start = await camera(page, 'live');
  for (const size of [40, 10, 60, 80]) {
    await revise(page, size, size, size);
    expect(await camera(page, 'live')).toEqual(start);
  }
  // An emptied view starts anew.
  await page.locator(liveView).evaluate((el: any) => { el.model = null; });
  await expect(page.locator(liveView)).toHaveAttribute('state', 'empty');
  await revise(page, 8, 8, 8);
  expect((await camera(page, 'live')).distance).toBeCloseTo(start.distance / 10, 3);
});

test('MovedCameraStays', async ({ page }) => {
  await addLive(page);
  const el = page.locator(liveView);
  await revise(page, 10, 10, 10);
  await page.locator(view('live')).press('ArrowLeft');
  const moved = await camera(page, 'live');
  await revise(page, 100, 10, 10);
  expect(await camera(page, 'live')).toEqual(moved);
  await expect(el).toHaveAttribute('data-outside', '');
  await revise(page, 10, 10, 10);
  expect(await camera(page, 'live')).toEqual(moved);
  await expect(el).not.toHaveAttribute('data-outside');

  // The application moves it too.
  await page.getByRole('button', { name: 'Start' }).click();
  const set = await el.evaluate((v: any) => {
    v.camera = { position: { x: 5, y: -60, z: 5 }, target: { x: 5, y: 5, z: 5 } };
    return v.camera;
  });
  await revise(page, 200, 10, 10);
  expect(await el.evaluate((v: any) => v.camera)).toEqual(set);
  await expect(el).toHaveAttribute('data-outside', '');
  // Only a live view says so.
  await el.evaluate((v: any) => { v.live = false; });
  await expect(el).not.toHaveAttribute('data-outside');
});

test('ShowAllAppearsOnlyWhenSomethingIsOutside', async ({ page }) => {
  await addLive(page);
  await revise(page, 10, 10, 10);
  await looked(page);
  await expect(page.locator(liveView).locator('[data-when]')).toBeHidden();
  await page.locator(view('live')).press('ArrowLeft');
  await looked(page);
  await expect(page.locator(liveView).locator('[data-when]')).toBeHidden();
  for (let i = 0; i < 8; i++) await page.locator(view('live')).press('+');
  await expect(showAll(page)).toBeVisible();

  // Over the bottom of the view, in the middle, as high as a normal button.
  const [button, canvas] = [(await showAll(page).boundingBox())!, (await page.locator(view('live')).boundingBox())!];
  expect(button.y + button.height).toBeLessThan(canvas.y + canvas.height);
  expect(button.y).toBeGreaterThan(canvas.y + canvas.height * 0.8);
  expect(Math.abs(button.x + button.width / 2 - canvas.x - canvas.width / 2)).toBeLessThan(2);
  expect(button.height).toBeCloseTo(36, 0);

  // By keyboard, and the focus stays in the view when the button goes.
  await page.getByRole('button', { name: 'Start' }).focus();
  await page.locator(liveView).evaluate((el) => el.querySelector<HTMLElement>('[data-when]')!.focus());
  await expect(showAll(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator(liveView).locator('[data-when]')).toBeHidden();
  await expect(page.locator(view('live'))).toBeFocused();
  expect(await inPicture(page)).toBe(true);

  // Also when a revision fits again without it.
  for (let i = 0; i < 8; i++) await page.locator(view('live')).press('+');
  await showAll(page).focus();
  await revise(page, 0.5, 0.5, 0.5);
  await page.locator(liveView).evaluate((el: any) => { el.camera = { target: { x: 0, y: 0, z: 0 }, position: { x: 0, y: -50, z: 0 } }; });
  await expect(page.locator(liveView).locator('[data-when]')).toBeHidden();
  await expect(page.locator(view('live'))).toBeFocused();
});

test('ShowAllAndResetFollowAgain', async ({ page }) => {
  await addLive(page);
  await revise(page, 10, 10, 10);
  let size = 10;
  for (const name of ['Show all', 'Start']) {
    await page.locator(view('live')).press('ArrowLeft');
    const moved = await camera(page, 'live');
    await revise(page, (size *= 4), 10, 10);
    await expect(showAll(page)).toBeVisible();
    await page.locator(liveView).getByRole('button', { name }).click();
    expect(await inPicture(page)).toBe(true);
    if (name === 'Show all') expect((await camera(page, 'live')).azimuth).toBe(moved.azimuth);
    await revise(page, (size *= 4), 10, 10);
    expect(await inPicture(page), `after ${name}`).toBe(true);
    await looked(page);
    await expect(page.locator(liveView)).not.toHaveAttribute('data-outside');
  }
});

test('live: the selection, the colours and the built height stay with the parts', async ({ page }) => {
  await addLive(page, { 'built-height': '50%' });
  await revise(page, 20, 20, 20);
  await page.locator(liveView).evaluate((el: any) => { el.selection = ['Box']; el.style.setProperty('--void-model-viewer-body-surface-selected', 'rgb(20, 60, 230)'); });
  await expect.poll(async () => (await pixels(page, 'live')).blue).toBeGreaterThan(1000);
  await revise(page, 20, 20, 24);
  expect((await pixels(page, 'live')).blue).toBeGreaterThan(1000);
  await expect(page.locator(liveView)).toContainText('Built to 12 of 24 mm');
  await page.locator(liveView).evaluate((el: any) => { el.selection = null; el.builtHeight = null; el.colors = { Box: 'rgb(240, 130, 20)' }; });
  await revise(page, 20, 20, 22);
  const shown = await pixels(page, 'live');
  expect(shown.orange).toBeGreaterThan(1000);
  expect(shown.blue).toBe(0);
});

test('live: from one GLB with colours to another, with a broken one in between', async ({ page }) => {
  await addLive(page);
  const el = page.locator(liveView);
  // The next revision of the fixture: its blue plate is green. And one that is cut short.
  const file = await (await page.request.get('/models/fixture.glb')).body();
  const long = file.readUInt32LE(12);
  const json = JSON.parse(file.toString('utf8', 20, 20 + long));
  const plate = json.materials.find((m: any) => { const [r, , b] = m.pbrMetallicRoughness.baseColorFactor; return b > r; });
  plate.pbrMetallicRoughness.baseColorFactor = [0.02, 0.5, 0.06, 1];
  const text = Buffer.from(JSON.stringify(json));
  const chunk = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, ' ')]);
  const head = Buffer.from(file.subarray(0, 20));
  head.writeUInt32LE(file.length - long + chunk.length, 8);
  head.writeUInt32LE(chunk.length, 12);
  const green = Buffer.concat([head, chunk, file.subarray(20 + long)]);
  await page.route('**/revisions/green.glb', (route) => route.fulfill({ body: green }));
  await page.route('**/revisions/broken.glb', (route) => route.fulfill({ body: green.subarray(0, 9000) }));

  await el.evaluate((v) => v.setAttribute('src', '/models/fixture.glb'));
  await expect(el).toHaveAttribute('state', 'rendered');
  const first = await pixels(page, 'live');
  expect(first.blue).toBeGreaterThan(1000);
  expect(first.orange).toBeGreaterThan(100);
  expect(first.green).toBe(0);

  await el.evaluate((v) => v.setAttribute('src', '/revisions/broken.glb'));
  await expect(el).toHaveAttribute('data-failed', 'PARSE_FAILED');
  await expect(el).toHaveAttribute('state', 'rendered');
  const { blue, orange, green: none } = await pixels(page, 'live');
  expect({ blue, orange, none }).toEqual({ blue: first.blue, orange: first.orange, none: 0 });

  await el.evaluate((v) => v.setAttribute('src', '/revisions/green.glb'));
  await expect.poll(async () => (await events(page, 'live')).at(-1)).toMatchObject({ type: 'void-load', format: 'glb', src: '/revisions/green.glb' });
  await expect(el).not.toHaveAttribute('data-failed');
  const next = await pixels(page, 'live');
  expect(next.green).toBeGreaterThan(1000);
  expect(next.orange).toBeGreaterThan(100);
  expect(next.blue).toBe(0);
});

test('live: a lost context shows the last good part again, and the revision that was being read', async ({ page }) => {
  await addLive(page);
  await revise(page, 20, 20, 20);
  let answer = () => {};
  const held = new Promise<void>((resolve) => { answer = resolve; });
  await page.route('**/held.stl', async (route) => { await held; await route.fulfill({ response: await route.fetch({ url: new URL('/models/calibration-cube.stl', page.url()).href }) }); });
  const asked = page.waitForRequest('**/held.stl');
  await page.locator(liveView).evaluate((el: any) => { el.model = null; el.src = '/held.stl'; });
  await asked;
  await expect(page.locator(liveView)).toHaveAttribute('state', 'rendered');
  await page.locator(liveView).evaluate((el: any) => el.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await expect(page.locator(liveView)).toHaveAttribute('state', 'error');
  answer();
  await expect.poll(async () => (await events(page, 'live')).at(-1)).toMatchObject({ type: 'void-load', src: '/held.stl', triangles: 280 });
  await expect(page.locator(liveView)).toHaveAttribute('state', 'rendered');
  expect((await pixels(page, 'live')).grey).toBeGreaterThan(1000);
});

test('live: two hundred revisions leave nothing behind', async ({ page }) => {
  test.setTimeout(120_000);
  // Small, because it is drawn in software here.
  await addLive(page, { 'built-height': '50%', style: 'inline-size: 120px; --void-model-viewer-height: 60px' });
  const used = await page.evaluate(async () => {
    const el = document.getElementById('live') as any;
    let running = 0;
    let started = 0;
    const { terminate, postMessage } = Worker.prototype;
    Worker.prototype.postMessage = function (...args: any) { running++; started++; return (postMessage as any).apply(this, args); };
    Worker.prototype.terminate = function () { running--; return terminate.call(this); };
    // Large enough for the worker.
    const count = 21_000;
    const file = (n: number) => {
      const data = new DataView(new ArrayBuffer(84 + 50 * count));
      data.setUint32(80, count, true);
      for (let i = 0; i < 60; i++) [i % 10, 0, 0, i % 10, 5, 0, i % 10, 0, 5 + n / 100].forEach((v, j) => data.setFloat32(96 + 50 * i + 4 * j, v, true));
      return data.buffer;
    };
    const next = (n: number) => new Promise((resolve, reject) => {
      el.addEventListener('void-load', resolve, { once: true });
      el.addEventListener('void-error', reject, { once: true });
      el.model = file(n);
    });
    const now = () => ({ ...el._scene._renderer.info.memory, programs: el._scene._renderer.info.programs.length, running });
    await next(0);
    const first = now();
    for (let n = 1; n < 200; n++) await next(n);
    return { first, last: now(), started };
  });
  expect(used.last).toEqual(used.first);
  expect(used.last.running).toBe(0);
  expect(used.started).toBe(200);
  await expect.poll(() => page.workers().length).toBe(0);
});

test('has no axe violations in either scheme', async ({ page }) => {
  for (const theme of ['dark', 'light']) {
    await open(page, `?theme=${theme}`);
    await add(page, 'gone', { src: '/models/none.stl' });
    await page.evaluate(() => { document.getElementById('gone')!.insertAdjacentHTML('beforeend', '<void-model-viewer-poster><img src="/models/none.png" alt="Bracket"></void-model-viewer-poster>'); });
    await addAxe(page);
    const violations = await page.evaluate(async () => {
      const result = await (window as any).axe.run(document.querySelector('main'));
      return result.violations.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.target).join(' ')}`);
    });
    expect(violations).toEqual([]);
  }
});

const touch = test.extend({
  context: async ({ browser, browserName, playwright, baseURL }, use) => {
    const options = { baseURL, hasTouch: true, viewport: { width: 1000, height: 800 }, ...(browserName === 'firefox' ? {} : { isMobile: true }) };
    if (browserName === 'firefox') {
      const webgl = softwareWebGL(browserName);
      const own = await playwright.firefox.launch({ ...webgl, firefoxUserPrefs: { ...webgl.firefoxUserPrefs, 'ui.primaryPointerCapabilities': 1, 'ui.allPointerCapabilities': 1 } });
      const context = await own.newContext(options);
      await use(context);
      await context.close();
      await own.close();
      return;
    }
    const context = await browser.newContext(options);
    await use(context);
    await context.close();
  },
});

touch('coarse pointer: a tap above or below a button reaches it', async ({ page }) => {
  await open(page);
  // Drawn as for a mouse, so that the area lies outside the box.
  await page.evaluate(() => document.documentElement.style.setProperty('--void-touch-height', '0px'));
  const button = page.getByRole('button', { name: 'Reset view' });
  const box = (await button.boundingBox())!;
  for (const y of [box.y - 5, box.y + box.height + 5]) {
    const hit = await page.evaluate(([x, top]) => document.elementFromPoint(x, top)?.closest('[data-action]')?.getAttribute('data-action'), [box.x + box.width / 2, y]);
    expect(hit).toBe('reset');
  }
});

touch('two fingers zoom and move; one scrolls the page past a view that is not in use', async ({ page }) => {
  await open(page);
  await expect(page.locator(view())).toHaveCSS('touch-action', 'pan-y');
  const start = await camera(page);
  // The events two fingers make: Playwright has no multi-touch in every engine.
  await page.locator(view()).evaluate((canvas) => {
    const box = canvas.getBoundingClientRect();
    const send = (type: string, pointerId: number, x: number, y: number) =>
      canvas.dispatchEvent(new PointerEvent(type, { pointerId, pointerType: 'touch', button: type === 'pointermove' ? -1 : 0, clientX: box.x + x, clientY: box.y + y, bubbles: true, cancelable: true }));
    send('pointerdown', 11, 200, 200);
    send('pointerdown', 12, 300, 200);
    send('pointermove', 11, 150, 200);
    send('pointermove', 12, 350, 200);
    send('pointerup', 11, 150, 200);
    send('pointerup', 12, 350, 200);
  });
  const after = await camera(page);
  expect(after.distance).toBeCloseTo(start.distance / 2);
  expect([after.azimuth, after.polar]).toEqual([start.azimuth, start.polar]);
  await expect(page.locator(view())).toBeFocused();
  await expect(page.locator(view())).toHaveCSS('touch-action', 'none');
});
