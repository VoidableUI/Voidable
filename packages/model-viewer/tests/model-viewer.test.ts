import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actionFor } from '@voidable/ui/keys';
import { modelViewerKeys, registerModelViewerMessages, VoidModelViewer } from '../src/index.js';
import { binaryStl, text } from './files.js';

// happy-dom has no WebGL: a model that is read ends in WEBGL_UNAVAILABLE here. What is drawn, and the controls,
// are tested in real browsers (tests/browser/specs/model-viewer.spec.ts).
const events: Array<{ type: string } & Record<string, unknown>> = [];
const record = (e: Event) => events.push({ type: e.type, ...(e as CustomEvent).detail });
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

async function mount(html: string): Promise<VoidModelViewer> {
  document.body.innerHTML = html;
  await settled();
  return document.querySelector('void-model-viewer')!;
}
const canvas = (el: Element) => el.querySelector('canvas')!;

beforeEach(() => {
  events.length = 0;
  document.addEventListener('void-load', record);
  document.addEventListener('void-error', record);
});
afterEach(() => {
  document.body.innerHTML = '';
  document.removeEventListener('void-load', record);
  document.removeEventListener('void-error', record);
  vi.unstubAllGlobals();
});

describe('<void-model-viewer>', () => {
  it('writes its nodes before the author\'s and leaves those alone', async () => {
    const el = await mount('<void-model-viewer><void-model-viewer-caption>Bracket</void-model-viewer-caption></void-model-viewer>');
    expect([...el.children].map((n) => n.getAttribute('data-void-model-viewer') ?? n.localName)).toEqual(['canvas', 'problem', 'size', 'void-model-viewer-caption']);
    expect(el.getAttribute('state')).toBe('empty');
    expect(canvas(el).getAttribute('role')).toBe('img');
    expect(canvas(el).tabIndex).toBe(0);
    expect(events).toEqual([]);
  });

  it('is named by aria-label, else by the caption, else in the language of the page', async () => {
    registerModelViewerMessages('fr', { model: 'Modèle 3D' });
    const el = await mount('<div lang="fr-CA"><void-model-viewer></void-model-viewer></div>');
    expect(canvas(el).getAttribute('aria-label')).toBe('Modèle 3D');

    const caption = document.createElement('void-model-viewer-caption');
    caption.textContent = 'Bracket';
    el.append(caption);
    await settled();
    expect(canvas(el).getAttribute('aria-labelledby')).toBe(caption.id);
    expect(canvas(el).hasAttribute('aria-label')).toBe(false);

    el.setAttribute('aria-label', 'Front');
    await settled();
    expect(canvas(el).getAttribute('aria-label')).toBe('Front');
    expect(canvas(el).hasAttribute('aria-labelledby')).toBe(false);

    el.setAttribute('aria-label', '');
    await settled();
    expect(canvas(el).getAttribute('aria-labelledby')).toBe(caption.id);
    expect(canvas(el).hasAttribute('aria-label')).toBe(false);
  });

  it('fetches with the credentials crossorigin asks for, and says when it cannot', async () => {
    const get = vi.fn(async () => new Response('', { status: 404 }));
    vi.stubGlobal('fetch', get);
    const el = await mount('<void-model-viewer src="/a.stl" crossorigin="use-credentials"></void-model-viewer>');
    expect(get).toHaveBeenCalledWith('/a.stl', expect.objectContaining({ credentials: 'include' }));
    expect(events).toEqual([{ type: 'void-error', code: 'FETCH_FAILED', message: expect.stringContaining('404') }]);
    expect(el.getAttribute('state')).toBe('error');
    expect(el.querySelector('[role="status"]')!.textContent).toBe('Could not load this model.');
    el.crossOrigin = null;
    el.src = '/b.stl';
    await settled();
    expect(get).toHaveBeenLastCalledWith('/b.stl', expect.objectContaining({ credentials: 'same-origin' }));
  });

  it('gives up a load when another starts', async () => {
    const signals: AbortSignal[] = [];
    vi.stubGlobal('fetch', (_: string, { signal }: { signal: AbortSignal }) => {
      signals.push(signal);
      return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    });
    const el = await mount('<void-model-viewer src="/a.stl"></void-model-viewer>');
    el.src = '/b.stl';
    await settled();
    expect(signals.map((s) => s.aborted)).toEqual([true, false]);
    el.remove();
    await settled();
    expect(signals[1]!.aborted).toBe(true);
    expect(events).toEqual([]);
  });

  it('reads a model the application has, and leaves its buffer alone', async () => {
    const el = await mount('<void-model-viewer></void-model-viewer>');
    const buffer = binaryStl(2);
    el.model = buffer;
    await vi.waitFor(() => expect(events).toHaveLength(1));
    expect(events[0]).toMatchObject({ code: 'WEBGL_UNAVAILABLE' });
    expect(buffer.byteLength).toBe(184);

    el.model = new Blob([text('<html>')]);
    await vi.waitFor(() => expect(events).toHaveLength(2));
    expect(events[1]).toMatchObject({ code: 'UNSUPPORTED_FORMAT' });

    el.model = new File([text('ISO-10303-21;')], 'part.stp');
    await vi.waitFor(() => expect(events).toHaveLength(3));
    expect(events[2]).toMatchObject({ code: 'UNSUPPORTED_FORMAT' });

    el.model = null;
    await settled();
    expect(el.state).toBe('empty');
    expect(el.querySelector('[role="status"]')!.textContent).toBe('');
  });

  it('reads a registered format, and gives its load up when a newer one starts', async () => {
    const load = vi.fn((_buffer: ArrayBuffer, _signal: AbortSignal) => ({ meshes: [] }));
    VoidModelViewer.registerFormat({ name: 'mine', extensions: ['mine'], load });
    const el = await mount('<void-model-viewer></void-model-viewer>');
    el.model = new File([text('hello')], 'a.mine');
    await vi.waitFor(() => expect(events).toHaveLength(1));
    expect(events[0]).toMatchObject({ code: 'EMPTY_MODEL' });
    expect(new TextDecoder().decode(load.mock.calls[0]![0])).toBe('hello');

    VoidModelViewer.registerFormat({ name: 'mine', extensions: ['mine'], load: () => Promise.reject(new Error('page 3 is missing')) });
    el.model = new File([text('hello')], 'b.mine');
    await vi.waitFor(() => expect(events).toHaveLength(2));
    expect(events[1]).toEqual({ type: 'void-error', code: 'PARSE_FAILED', message: 'page 3 is missing' });

    let signal!: AbortSignal;
    VoidModelViewer.registerFormat({ name: 'mine', extensions: ['mine'], load: (_, s) => { signal = s; return new Promise(() => {}); } });
    el.model = new File([text('hello')], 'c.mine');
    await vi.waitFor(() => expect(signal).toBeDefined());
    el.model = null;
    await settled();
    expect(signal.aborted).toBe(true);
    expect(events).toHaveLength(2);
  });

  it('takes a camera before there is a model, and refuses one that is none', async () => {
    const el = await mount('<void-model-viewer></void-model-viewer>');
    expect(el.camera).toBeNull();
    el.camera = { position: { x: 0, y: -10, z: 0 }, target: { x: 0, y: 0, z: 0 } };
    expect(el.camera).toMatchObject({ position: { y: expect.closeTo(-10) }, up: { z: expect.closeTo(1) }, fov: expect.closeTo(30) });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    el.camera = { fov: 500 };
    expect(el.camera!.fov).toBeCloseTo(30);
    warn.mockRestore();
  });

  it('runs the actions of its own buttons, unless the click was cancelled', async () => {
    const el = await mount('<void-model-viewer><void-model-viewer-actions><button data-action="wireframe">W</button></void-model-viewer-actions></void-model-viewer>');
    const button = el.querySelector('button')!;
    expect(button.getAttribute('aria-pressed')).toBe('false');
    button.click();
    await settled();
    expect(el.wireframe).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    button.addEventListener('click', (e) => e.preventDefault());
    button.click();
    expect(el.wireframe).toBe(true);
  });

  it('waits with loading="lazy", keeps its line, and starts when it no longer is', async () => {
    const get = vi.fn(async () => new Response('', { status: 404 }));
    vi.stubGlobal('fetch', get);
    const el = await mount('<void-model-viewer src="/a.stl" loading="lazy"></void-model-viewer>');
    expect(el.state).toBe('waiting');
    expect(el.querySelector('[data-void-model-viewer="size"]')!.hasAttribute('hidden')).toBe(false);
    expect(get).not.toHaveBeenCalled();
    await expect(el.toBlob()).rejects.toMatchObject({ name: 'InvalidStateError', message: expect.stringContaining('loading="lazy"') });
    el.loading = 'eager';
    await settled();
    expect(get).toHaveBeenCalledOnce();
    expect(el.state).toBe('error');
    expect(el.getAttribute('loading')).toBe('eager');
  });

  it('writes no loading attribute, and gives no picture of nothing', async () => {
    const el = await mount('<void-model-viewer></void-model-viewer>');
    expect(el.loading).toBe('eager');
    expect(el.hasAttribute('loading')).toBe(false);
    await expect(el.toBlob()).rejects.toMatchObject({ name: 'InvalidStateError' });
    await expect(el.toBlob({ width: Number.NaN })).rejects.toBeInstanceOf(RangeError);
  });

  it('carries its nodes and the caption id into a morph', async () => {
    const markup = '<void-model-viewer><void-model-viewer-caption>Bracket</void-model-viewer-caption></void-model-viewer>';
    const el = await mount(markup);
    const incoming = new DOMParser().parseFromString(markup, 'text/html').querySelector('void-model-viewer')!;
    el.voidBeforeMorph(incoming);
    el.voidBeforeMorph(incoming);
    expect([...incoming.children].map((n) => n.localName)).toEqual(['canvas', 'div', 'div', 'void-model-viewer-caption']);
    expect(incoming.lastElementChild!.id).toBe(el.lastElementChild!.id);
  });
});

describe('the keys', () => {
  const press = (el: HTMLElement, key: string, init: KeyboardEventInit = {}) => actionFor(el, new KeyboardEvent('keydown', { key, ...init }));

  it('turn, move, zoom and reset, and leave the browser its own', async () => {
    const el = await mount('<void-model-viewer></void-model-viewer>');
    expect(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', 'Home', 'a', 'Tab', ' '].map((key) => press(el, key))).toEqual([
      'orbitLeft', 'orbitRight', 'orbitUp', 'orbitDown', 'zoomIn', 'zoomIn', 'zoomOut', 'reset', undefined, undefined, undefined,
    ]);
    expect(press(el, 'ArrowLeft', { shiftKey: true })).toBe('panLeft');
    expect(press(el, '+', { shiftKey: true })).toBe('zoomIn');
    expect(press(el, '+', { ctrlKey: true })).toBeUndefined();
    expect(press(el, 'ArrowLeft', { altKey: true })).toBeUndefined();
  });

  it('are rebound and turned off with the keys attribute', async () => {
    const el = await mount(`<void-model-viewer keys='{"reset":["0"],"orbitLeft":null}'></void-model-viewer>`);
    expect([press(el, '0'), press(el, 'Home'), press(el, 'ArrowLeft')]).toEqual(['reset', undefined, undefined]);
    expect(Object.keys(modelViewerKeys)).toContain('reset');
  });
});
