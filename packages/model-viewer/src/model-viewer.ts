// SPDX-License-Identifier: MIT
import { VoidElement } from '@voidable/ui/base';
import { builtConverter, builtHeightOf, readBuilt } from './built.js';
import { actionFor, keysConverter, type KeyMap, type KeyOverrides } from '@voidable/ui/keys';
import { between, frame, fromCamera, HOME, orbit, outline, outside, pan, point, same, toCamera, widen, zoom, type CameraState, type Outline, type Point, type VoidModelViewerCamera } from './camera.js';
import { ModelError, unitScale, type VoidModelErrorCode } from './format.js';
import { modelViewerKeys, type ModelViewerAction } from './keymap.js';
import { isMeshData, measure, place, sphereOf, toFile, type ParsedModel, type Placement, type UpAxis, type VoidModelMeshData } from './mesh.js';
import { langOf, modelViewerMsg } from './messages.js';
import { findFormat, formatByName, registerFormat, type VoidModelFormat } from './registry.js';
import type { ModelScene } from './scene.js';
import { readColors, resolveColors, watchTheme } from './theme.js';

const CAPTION = 'void-model-viewer-caption';
const POSTER = 'void-model-viewer-poster';
const ACTIONS = 'void-model-viewer-actions';
/** Marks the nodes the component writes itself, in the order they stand before the author's parts. */
const OWN = 'data-void-model-viewer';
const OWN_NODES = ['canvas', 'problem', 'size'] as const;
type OwnNode = (typeof OWN_NODES)[number];

/** How far one key press turns (radians), moves (pixels) and zooms. */
const KEY_TURN = Math.PI / 12;
const KEY_PAN = 32;
const KEY_ZOOM = 1.2;
/** Milliseconds to move the camera to another view, before the theme's animation scale. */
const MOVE_MS = 260;
/** A load that takes longer says so. */
const SLOW_MS = 400;
/** Pixels a press may move and still be a click. */
const CLICK_PX = 4;
/** How long the browser has to return a lost context before the view asks for a new one. */
const RESTORE_MS = 1000;
/**
 * New contexts a view asks for in a row. More visible views than the browser has contexts take them from each
 * other, and have to stop at some point; a view that comes into sight, or was fine for a while, starts over.
 */
const MAX_RENEWALS = 5;
const RENEWALS_FORGOTTEN_MS = 60_000;
/** How often a `live` view looks at most whether some of the part is out of the picture: a large one has many points. */
const LOOK_MS = 100;

/** How far outside the viewport (or a scroller) a view with `loading="lazy"` starts. */
const NEAR = '200px';
/** Pixels each way of a picture of a view that has no size on the page. */
const PICTURE_PX = 512;

/** `empty`: no model to show. `waiting`: there is one, and `loading="lazy"` leaves it until the view is near the viewport. */
export type VoidModelViewerState = 'empty' | 'waiting' | 'loading' | 'rendered' | 'error';

export interface VoidModelViewerLoadDetail {
  /** The name of the format, or `mesh` for mesh data. */
  format: string;
  triangles: number;
  /**
   * The bounding box in millimetres, along the file's own axes. For G-code, its width and depth leave out what the slicer
   * names as skirt, brim, prime tower or wipe tower; its height is that of the whole print.
   */
  size: { x: number; y: number; z: number };
  /** What could not be read and is missing from the view, for example faces of a STEP file. Empty when nothing is. */
  warnings: readonly string[];
  /**
   * For G-code: the height of each layer's top above the plate, in millimetres and in the order of the print, so that
   * `builtHeight = layers[44]` shows 45 layers built. Absent for files without layers.
   */
  layers?: readonly number[];
  /** With `live`: the `src` of the revision that is shown, when it came from there. */
  src?: string;
  /** With `live`: the `model` that is shown, the same object that was set. */
  model?: ArrayBuffer | Blob | VoidModelMeshData;
}

export interface VoidModelViewerErrorDetail {
  code: VoidModelErrorCode;
  message: string;
  /** With `live`: the `src` of the revision that cannot be shown, when it came from there. */
  src?: string;
  /** With `live`: the `model` that cannot be shown, the same object that was set. */
  model?: ArrayBuffer | Blob | VoidModelMeshData;
}

/** What one load reads, as it was set: with `live`, newer ones can arrive meanwhile. */
type Revision = Pick<VoidModelViewer, 'src' | 'model' | 'format' | 'mtl'>;

export interface VoidModelViewerCameraChangeDetail {
  camera: VoidModelViewerCamera;
}

export interface VoidModelViewerSelectDetail {
  /** The name of the mesh, empty when it has none. */
  value: string;
  /** `index` is the place of the mesh in the model, `point` where it was hit: millimetres in the file's own axes. */
  item: { name: string; index: number; point: Point };
}

/** What `toBlob()` makes. */
export interface VoidModelViewerPictureOptions {
  /** `image/webp` (the default), `image/png` or `image/jpeg`. A browser that cannot write it makes a PNG. */
  type?: string;
  /** 0 to 1, for WebP and JPEG. */
  quality?: number;
  /** Pixels. With one of the two, the other follows from the shape of the view; with neither, the view's own pixels. */
  width?: number;
  height?: number;
  /** A CSS colour behind the part, or `transparent`. Otherwise what is behind it on the page. */
  background?: string;
}

const round = (value: number): number => Math.round(value * 1000) / 1000;

/**
 * A 3D view of a part from an STL, 3MF, OBJ, STEP, GLB or G-code file, on a build plate, with its dimensions as text. Drag to turn it,
 * drag with the right button or Shift to move it, and scroll to zoom once the view has the focus. A new `src` (or
 * `model`) replaces the part and leaves the camera where it is. When some of a file cannot be read, the view says so
 * and `void-load` lists it in `warnings`.
 *
 * With `live`, a design can be watched while it is made: a revision that cannot be shown leaves the last good one in
 * view (`data-failed`), revisions that come faster than they are read are shown as far as there is time, always the
 * newest in the end, and the view zooms out when the part outgrows it, until somebody moves the camera. When some of
 * the part is then out of the picture, the element has `data-outside`.
 *
 * Optional parts: `<void-model-viewer-caption>` names the view and shows below it, and
 * `<void-model-viewer-actions>` holds your own buttons; one with `data-action="reset"`, `"frame"` or
 * `"wireframe"` does that to this view. With `data-when="outside"` a button shows over the view, and only while a
 * `live` view has `data-outside`. `<void-model-viewer-poster>` holds your `<img>`, shown while no part is.
 *
 * three.js is imported when the first model is shown. `VoidModelViewer.registerFormat` adds a file format, and
 * `model` also takes triangles an application already has. `toBlob` gives a picture of the view.
 *
 * @fires {CustomEvent<VoidModelViewerLoadDetail>} void-load - A model is shown.
 * @fires {CustomEvent<VoidModelViewerErrorDetail>} void-error - A model cannot be shown.
 * @fires {CustomEvent<VoidModelViewerSelectDetail>} void-select - A mesh was clicked.
 * @fires {CustomEvent<VoidModelViewerCameraChangeDetail>} void-camera-change - The camera moved, at most once a frame; not when `camera` was set. Does not bubble.
 */
export class VoidModelViewer extends VoidElement {
  static override properties = {
    src: { type: String },
    model: { attribute: false },
    format: { type: String },
    mtl: { type: String },
    crossOrigin: { type: String, attribute: 'crossorigin' },
    loading: { type: String, reflect: true, useDefault: true },
    live: { type: Boolean, reflect: true },
    units: { type: String },
    up: { type: String },
    wireframe: { type: Boolean, reflect: true },
    hideGrid: { type: Boolean, reflect: true, attribute: 'hide-grid' },
    hideDimensions: { type: Boolean, reflect: true, attribute: 'hide-dimensions' },
    gridCell: { type: Number, attribute: 'grid-cell' },
    builtHeight: { attribute: 'built-height', converter: builtConverter },
    selection: { attribute: false },
    colors: { attribute: false },
    camera: { attribute: false, noAccessor: true },
    keys: { attribute: 'keys', converter: keysConverter },
  };

  static keyMap: KeyMap = modelViewerKeys;
  static override labelTarget = `:scope > [${OWN}="canvas"]`;
  /** Adds a file format for every view of the document, or replaces the one of the same name. */
  static registerFormat(format: VoidModelFormat): void {
    registerFormat(format);
  }

  /** The address of the model. A change loads it in place and keeps the camera. */
  declare src: string | null;
  /**
   * The model itself, shown instead of `src`: a file the application already has, or its triangles. Mesh data
   * of fewer than 100 parts is not copied; to show a change, set a new object.
   */
  declare model: ArrayBuffer | Blob | VoidModelMeshData | null;
  /** `stl`, `3mf`, `obj`, `step`, `glb`, `gcode` or a registered format, when neither the name nor the content of the file says. */
  declare format: string | null;
  /** The address of an OBJ's MTL file, for its colours. */
  declare mtl: string | null;
  /** `use-credentials` sends cookies to another origin. */
  declare crossOrigin: string | null;
  /**
   * `lazy` loads nothing, three.js included, until the view is near the viewport, and gives its WebGL context back
   * when it is far from it again; `eager` (the default) loads at once.
   */
  declare loading: string;
  /**
   * For a model that is replaced again and again while it is designed. The last good part stays when a revision cannot
   * be shown; one that is being read is finished, and of those that arrive meanwhile the newest is next; the view zooms
   * out when the part no longer fits, until the camera is moved, and again after `reset()` or `frame()`.
   */
  declare live: boolean;
  /** The unit an STL or OBJ is written in: `mm`, `cm`, `m`, `in`, `um` or `ft`. */
  declare units: string;
  /** The axis of the file that points up: `z` or `y`. Not used for a GLB, whose own rule is followed. */
  declare up: string;
  /** Draws the edges of the triangles only. */
  declare wireframe: boolean;
  /** Leaves out the build plate. */
  declare hideGrid: boolean;
  /** Leaves out the dimensions. */
  declare hideDimensions: boolean;
  /** Size of the plate's cells in millimetres. */
  declare gridCell: number;
  /**
   * How far the part is built, as a print in progress: solid up to here, a ghost above. Millimetres above the plate,
   * or a share of the part's height such as `38%`. Null: all of it is solid. A change draws one frame and loads nothing.
   */
  declare builtHeight: number | string | null;
  /** The names of the meshes to highlight. */
  declare selection: readonly string[] | null;
  /** CSS colours for meshes by their name, instead of the file's and the theme's: `{ T0: 'orange' }` for the first tool of G-code. */
  declare colors: Readonly<Record<string, string>> | null;
  /** Rebinds or turns off key actions (see `modelViewerKeys`). */
  declare keys: KeyOverrides | null;

  private _state: VoidModelViewerState = 'empty';
  private _problem: VoidModelErrorCode | null = null;
  private _slow = false;
  /** Whether a part is on the canvas: the poster shows until then. */
  private _drawn = false;
  /** The view had the focus when the poster took its place. */
  private _refocus = false;
  /** Tells a lazy view whether it is near the viewport. */
  private _sight: IntersectionObserver | null = null;
  private _near = false;
  private _load: AbortController | null = null;
  private _shown: { model: ParsedModel; format: string; revision: Revision } | null = null;
  /** The newest revision, until it was read or could not be. */
  private _due: Revision | null = null;
  /** Why the last revision that was read is not shown. */
  private _failed: VoidModelErrorCode | null = null;
  /** With `live`: some of the part is out of the picture. */
  private _outside = false;
  private _looking: ReturnType<typeof setTimeout> | undefined;
  private _placement: Placement | null = null;
  private _canvas: HTMLCanvasElement | null = null;
  private _listeners: AbortController | null = null;
  private _scene: ModelScene | null = null;
  private _camera: CameraState | null = null;
  /** What the camera was fitted to, until the user moves it: a resize fits it again. */
  private _fitted: Outline | null = null;
  private _aspect = 1;
  private _frame = 0;
  private _move: { from: CameraState; to: CameraState; start: number; ms: number; done: number } | null = null;
  private _pointers = new Map<number, { x: number; y: number }>();
  private _panning = false;
  /** Whether the press moved, or was more than one finger: then its click picks nothing. */
  private _pressAt: { x: number; y: number } | null = null;
  private _dragged = false;
  /** The camera the application knows: the last it was told of, or the one it set. */
  private _told: CameraState | null = null;
  private _rightPress = false;
  private _queued = false;
  private _observer: MutationObserver | null = null;
  private _resize: ResizeObserver | null = null;
  private _stopTheme: (() => void) | null = null;
  /** Ends the wait for a lost context. */
  private _stopWaiting: (() => void) | null = null;
  private _renewals = 0;
  private _renewedAt = 0;
  /** The names this component gave the canvas, to tell them from the author's. */
  private _ownLabel: string | null = null;
  private _ownLabelledBy: string | null = null;

  constructor() {
    super();
    this.src = this.model = this.format = this.mtl = this.crossOrigin = this.builtHeight = this.selection = this.colors = this.keys = null;
    this.loading = 'eager';
    this.units = 'mm';
    this.up = 'z';
    this.live = this.wireframe = this.hideGrid = this.hideDimensions = false;
    this.gridCell = 10;
  }

  /** `empty`, `waiting`, `loading`, `rendered` or `error`; written as the `state` attribute. */
  get state(): VoidModelViewerState {
    return this._state;
  }

  /**
   * Where the camera is, in millimetres in the file's own axes; null before the first model. Set it to move the
   * camera at once, all of it or some of its fields; before the first model, the part then shows from there.
   */
  get camera(): VoidModelViewerCamera | null {
    return this._camera && toCamera(this._camera, this._axis);
  }

  set camera(value: Partial<VoidModelViewerCamera> | null) {
    if (!value) return;
    const camera = fromCamera(value, this.camera, this._axis);
    if (!camera) {
      this.reportDev('model-camera', 'camera', `<${this.localName}> camera: \`position\` and \`target\` are two different points { x, y, z }, \`up\` is a direction and \`fov\` is between 0 and 180 degrees. The camera was not moved.`);
      return;
    }
    this._look((this._told = camera));
  }

  private get _axis(): UpAxis {
    return this._shown?.model.up ?? (this.up === 'y' ? 'y' : 'z');
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('click', this._onClick);
    this._observer ??= new MutationObserver(this._onMutations);
    this._observer.observe(this, { subtree: true, childList: true });
    this._stopTheme = watchTheme(this, () => this._schedule());
    this._schedule();
    if (this.hasUpdated) this._watchSight();
    // Back in the page after a removal, which freed the view.
    if (this.hasUpdated && !this._scene) this._start();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('click', this._onClick);
    this._observer?.disconnect();
    this._stopTheme?.();
    this._stopTheme = null;
    this._stopSight();
    // A move within the page disconnects and connects at once: only a removal frees the view.
    queueMicrotask(() => {
      if (!this.isConnected) this._release();
    });
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    if (changed.has('builtHeight')) {
      const value = this.builtHeight;
      if (value !== null && value !== undefined && !readBuilt(value)) {
        this.reportDev('model-built-height', 'built-height', `<${this.localName}> built-height is millimetres above the plate, such as 12.4, or a share of the height, such as 38%; got "${value}". The whole part is shown as built.`);
      }
      // As often as a slider moves: only the cut and the text change.
      if (changed.size === 1 && this._shown) {
        this._cut();
        this._wire();
        this._invalidate();
        return;
      }
    }
    if (this._lazy !== !!this._sight) this._watchSight();
    if (['src', 'model', 'format', 'mtl'].some((name) => changed.has(name))) {
      this._due = this.model || this.src ? { src: this.src, model: this.model, format: this.format, mtl: this.mtl } : null;
      if (!this.live || !this._due) this._shown = null;
      // A live view that is reading goes on with the newest when it is done.
      if (!this.live || !this._due || !this._load || this._load.signal.aborted) this._start();
      if (this.live) this._arrange();
    } else if (this._shown) {
      this._arrange();
    }
    if (changed.has('live') && !this.live) this._setOutside(false);
    if (changed.has('selection')) this._scene?.setSelection(new Set(this.selection ?? []));
    this._schedule();
  }

  /** Focus goes to the view, where the keys work. */
  override focus(options?: FocusOptions): void {
    (this._canvas ?? this._own('canvas')).focus(options);
  }

  /** Looks at the whole part from the starting angle. */
  reset(): void {
    this._fit({ ...HOME, fov: this._camera?.fov });
  }

  /** Looks at the whole part from the current angle. */
  frame(): void {
    if (this._camera) this._fit(this._camera);
  }

  /**
   * A still picture of the view, by default as WebP with what is behind the part on the page. The view does not have
   * to be in sight, but a part has to be shown (after `void-load`): otherwise, or when the context is lost, it
   * rejects with an `InvalidStateError`. A camera on its way (`reset()`) is taken where it ends.
   */
  async toBlob({ type = 'image/webp', quality, width, height, background }: VoidModelViewerPictureOptions = {}): Promise<Blob> {
    const name = `<${this.localName}> toBlob()`;
    for (const side of [width, height]) {
      if (side !== undefined && !(Number.isFinite(side) && side >= 1)) throw new RangeError(`${name}: width and height are pixels, 1 or more; got ${side}.`);
    }
    if (background !== undefined && !CSS.supports('color', background)) throw new TypeError(`${name}: background is a CSS colour; got "${background}".`);
    // What was set just before counts.
    await this.updateComplete;
    const scene = this._scene;
    if (this._problem === 'CONTEXT_LOST' || scene?.lost) throw new DOMException(`${name}: the browser took the WebGL context away. Try again after the next void-load.`, 'InvalidStateError');
    if (this._state !== 'rendered' || !scene || !this._camera || !this._placement) {
      const why = {
        empty: 'there is no model. Set src or model and wait for void-load.',
        waiting: 'the model is not loaded, because loading="lazy" waits until the view is near the viewport. Leave it out to load now.',
        loading: 'the model is still loading. Wait for void-load.',
        error: 'the model could not be shown. void-error says why.',
        rendered: 'the element is not in the page.',
      }[this._state];
      throw new DOMException(`${name}: ${why}`, 'InvalidStateError');
    }
    const canvas = this._canvas!;
    const laidOut = canvas.clientWidth > 0 && canvas.clientHeight > 0;
    const shape = laidOut ? this._aspect : 1;
    const w = Math.max(1, Math.round(width ?? (height ? height * shape : laidOut ? canvas.width : PICTURE_PX)));
    const h = Math.max(1, Math.round(height ?? (width ? width / shape : laidOut ? canvas.height : PICTURE_PX)));
    this._colour();
    const now = this._camera;
    const camera = this._move?.to ?? now;
    const behind = resolveColors(canvas, background === undefined ? ['var(--void-color-bg, transparent)', getComputedStyle(this).backgroundColor] : [background]);
    const picture = scene.picture(this._fitted ? frame(camera, this._outline(camera)!, w / h) : widen(camera, shape, w / h), w, h, behind, now, laidOut ? camera : null);
    if (!picture) throw new RangeError(`${name}: ${w} × ${h} pixels is more than this browser can draw.`);
    const blob = await new Promise<Blob | null>((resolve) => picture.toBlob(resolve, type, quality));
    if (!blob) throw new DOMException(`${name}: the browser could not write the picture.`, 'EncodingError');
    return blob;
  }

  // ── Loading ───────────────────────────────────────────────────────────────

  /** Shows what there is: the model already read (after a reconnection), or the one to load. */
  private _start(): void {
    this._load?.abort();
    this._load = null;
    if (!this.model && !this.src) {
      this._due = this._failed = null;
      this._clear();
      this._enter('empty', null);
      return;
    }
    if (this._lazy && !this._near) {
      this._wait();
      return;
    }
    if (!this._shown) this._due ??= { src: this.src, model: this.model, format: this.format, mtl: this.mtl };
    void this._work((this._load = new AbortController()));
  }

  /** Reads and shows one revision after the other until none is due. Only a `live` view has more than one. */
  private async _work(load: AbortController): Promise<void> {
    const { signal } = load;
    let again = false;
    do {
      const alive = !!this._shown && !!this._scene && !this._scene.lost;
      // A part that was read before, and whose context is gone, comes first.
      again = !!this._shown && !alive && !again;
      const revision = again ? this._shown!.revision : this._due;
      if (!revision) break;
      if (!alive) this._enter('loading', null);
      const slow = setTimeout(() => {
        this._slow = this._state === 'loading';
        this._wire();
      }, SLOW_MS);
      try {
        if (!again) {
          const read = await this._read(revision, signal);
          signal.throwIfAborted();
          this._shown = { ...read, revision };
          if (this._due === revision) this._due = null;
        }
        await this._show(signal);
        if (signal.aborted) return;
        if (!again) this._failed = null;
        this._enter('rendered', null);
        this._loaded();
      } catch (error) {
        if (signal.aborted) return;
        if (this._due === revision) this._due = null;
        const { code, message } = error instanceof ModelError ? error : new ModelError('PARSE_FAILED', error instanceof Error ? error.message : String(error));
        this._fail(code, message, revision);
      } finally {
        clearTimeout(slow);
        if (this._load === load) {
          this._slow = false;
          this._wire();
        }
      }
    } while (this._due && !signal.aborted);
    if (this._load === load) this._load = null;
  }

  private get _lazy(): boolean {
    return this.loading === 'lazy';
  }

  /** Follows whether a lazy view is near the viewport; an eager one does not wait. */
  private _watchSight(): void {
    this._stopSight();
    if (!this._lazy) {
      if (this._state === 'waiting') this._start();
      return;
    }
    // `scrollMargin` also reaches into a scroller. Together with `rootMargin` it would count twice on the page.
    const options: IntersectionObserverInit & { scrollMargin?: string } = 'scrollMargin' in IntersectionObserver.prototype ? { scrollMargin: NEAR } : { rootMargin: NEAR };
    this._sight = new IntersectionObserver((entries) => {
      this._near = entries.at(-1)!.isIntersecting;
      if (!this._near) this._leave();
      else if (this._state === 'waiting') this._start();
    }, options);
    this._sight.observe(this);
  }

  private _stopSight(): void {
    this._sight?.disconnect();
    this._sight = null;
    this._near = false;
  }

  /** Out of sight, a lazy view keeps its model and its camera. What cannot be shown is not tried again. */
  private _leave(): void {
    if (this._state === 'empty' || this._state === 'waiting') return;
    if (this._state === 'error' && this._problem !== 'CONTEXT_LOST') this._release();
    else this._wait();
  }

  private _wait(): void {
    this._release();
    this._enter('waiting', null);
  }

  private async _read({ src, model: source, format: named, mtl: materials }: Revision, signal: AbortSignal): Promise<{ model: ParsedModel; format: string }> {
    if (isMeshData(source)) return { model: measure(source), format: 'mesh' };
    const name = source instanceof Blob ? ((source as Partial<File>).name ?? null) : source ? null : src;
    const pieces = formatByName(named, name);
    if (pieces?.loadBlob) {
      const file = source instanceof Blob ? source : source ? new Blob([source]) : await (await this._fetch(src!, signal)).blob();
      signal.throwIfAborted();
      const data = await pieces.loadBlob(file, signal);
      signal.throwIfAborted();
      return { model: measure(data), format: pieces.name };
    }
    let buffer: ArrayBuffer;
    if (source instanceof Blob) {
      buffer = await source.arrayBuffer();
    } else if (source) {
      // A copy: reading hands the buffer to a worker, and this one is the application's.
      buffer = (ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength).slice().buffer : source.slice(0)) as ArrayBuffer;
    } else {
      buffer = await (await this._fetch(src!, signal)).arrayBuffer();
    }
    signal.throwIfAborted();
    const format = findFormat(named, name, buffer);
    const [data, mtl] = await Promise.all([format.load(buffer, signal), format.name === 'obj' && materials ? this._materials(materials, signal) : null]);
    signal.throwIfAborted();
    if (mtl !== null) (await import('./parse-mtl.js')).applyMtl(data, mtl);
    signal.throwIfAborted();
    return { model: measure(data), format: format.name };
  }

  private async _fetch(url: string, signal: AbortSignal): Promise<Response> {
    try {
      const response = await fetch(url, { signal, credentials: this.crossOrigin === 'use-credentials' ? 'include' : 'same-origin' });
      if (!response.ok) throw new Error(`the server answered ${response.status}`);
      return response;
    } catch (error) {
      signal.throwIfAborted();
      throw new ModelError('FETCH_FAILED', `${url}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** An MTL that cannot be loaded costs the colours, not the model. */
  private async _materials(url: string, signal: AbortSignal): Promise<string | null> {
    try {
      return await (await this._fetch(url, signal)).text();
    } catch (error) {
      signal.throwIfAborted();
      this.reportDev('model-materials', 'mtl', `<${this.localName}> mtl: ${(error as Error).message}. The model is shown without its colours.`);
      return null;
    }
  }

  private _loaded(): void {
    const detail = this._detail();
    if (!detail) return;
    const { scale } = this._placement!;
    const { layers } = this._shown!.model;
    this._emit('void-load', { ...detail, ...(layers.length ? { layers: layers.map((top) => round(top * scale)) } : {}), ...this._which(this._shown!.revision) });
  }

  /** With `live`, the events say which revision they are about. */
  private _which({ src, model }: Revision): Pick<VoidModelViewerLoadDetail, 'src' | 'model'> {
    return !this.live ? {} : model ? { model } : { src: src! };
  }

  private _detail(): VoidModelViewerLoadDetail | null {
    if (!this._shown || !this._placement) return null;
    const { model, format } = this._shown;
    const { min, max } = model.part;
    const [x, y, z] = [0, 1, 2].map((i) => round((max[i]! - min[i]!) * this._placement!.scale));
    return { format, triangles: model.triangles, size: { x: x!, y: y!, z: z! }, warnings: model.warnings };
  }

  private _fail(code: VoidModelErrorCode, message: string, revision: Revision): void {
    this._failed = code;
    // The last good part stays, also while it waits for a lost context.
    if (this.live && this._shown && this._scene && this._state !== 'loading') this._wire();
    else {
      this._clear();
      this._enter('error', code);
    }
    this._emit('void-error', { code, message, ...this._which(revision) });
  }

  /** Takes the part away; the camera stays for the next one. */
  private _clear(): void {
    this._setOutside(false);
    this._shown = this._placement = null;
    this._scene?.setModel(null);
    this._scene?.setPlacement(null, 0);
    this._invalidate();
  }

  // ── Drawing ───────────────────────────────────────────────────────────────

  private async _show(signal: AbortSignal): Promise<void> {
    const { ModelScene } = await import('./scene.js');
    signal.throwIfAborted();
    // Nothing can be drawn there any more, and the browser may never return it.
    if (this._scene?.lost) this._free();
    this._wire();
    if (!this._scene) {
      const canvas = this._canvas!;
      const scene = ModelScene.open(canvas, this._onLost, this._onRestored);
      if (scene.canvas !== canvas) {
        const focused = canvas.matches(':focus');
        canvas.replaceWith(scene.canvas);
        this._adopt(scene.canvas);
        if (focused) this.focus({ preventScroll: true });
      }
      this._scene = scene;
      this._resize = new ResizeObserver(() => this._measure());
      this._resize.observe(scene.canvas);
    }
    this._scene.setModel(this._shown!.model);
    this._scene.setSelection(new Set(this.selection ?? []));
    // A live view that was empty begins another design: only the angle is kept, unless the camera was moved.
    const anew = this.live && !this._placement && !!this._fitted;
    if (anew) this._move = this._fitted = null;
    this._arrange();
    if (!this._camera || anew) {
      const angle = this._camera ?? HOME;
      this._fitted = this._outline(angle)!;
      this._camera = frame(angle, this._fitted, this._aspect);
    }
    this._measure();
  }

  /** Applies the attributes that do not need the file again. */
  private _arrange(): void {
    if (!this._shown) return;
    const { model } = this._shown;
    this._placement = place(model, unitScale(model.units ?? this.units), this._axis);
    this._scene?.setPlacement(this._placement, this.hideGrid ? 0 : this.gridCell > 0 ? this.gridCell : 10);
    this._scene?.setWireframe(this.wireframe);
    this._cut();
    this._colour();
    this._follow();
    this._invalidate();
  }

  /** How much is built, in millimetres, or null without `built-height`. */
  private get _built(): { height: number; total: number } | null {
    const { min, max } = this._placement ?? {};
    return min && max ? builtHeightOf(this.builtHeight, max[2] - min[2]) : null;
  }

  private _cut(): void {
    const built = this._built;
    // Built to the top is drawn as a part without the attribute is, and costs the same.
    this._scene?.setCut(built && built.height < built.total ? this._placement!.min[2] + built.height : null);
  }

  private _colour(): void {
    const named = [...(this._shown?.model.meshes ?? []).flatMap(({ color }) => (typeof color === 'string' ? [color] : [])), ...Object.values(this.colors ?? {})];
    const colors = this._scene && this._canvas && readColors(this._canvas, new Set(named));
    if (colors) this._scene!.setColors(colors, this.colors);
  }

  /** Follows the size of the canvas; draws at once, since a new size clears it. */
  private _measure(): void {
    const canvas = this._canvas;
    if (!canvas || !this._scene || !canvas.clientWidth || !canvas.clientHeight) return;
    this._aspect = canvas.clientWidth / canvas.clientHeight;
    this._scene.setSize(canvas.clientWidth, canvas.clientHeight, Math.min(window.devicePixelRatio || 1, 2));
    if (this._fitted && this._camera && !this._move) this._camera = frame(this._camera, this._fitted, this._aspect);
    else if (this._fitted && this._move) this._move.to = frame(this._move.to, this._fitted, this._aspect);
    this._follow();
    this._draw();
  }

  /** One frame, and only when something changed. */
  private _invalidate(): void {
    if (this._scene) this._frame ||= requestAnimationFrame(this._draw);
  }

  private _draw = (now = performance.now()): void => {
    cancelAnimationFrame(this._frame);
    this._frame = 0;
    if (this._move) {
      const { from, to, start, ms, done } = this._move;
      // The time of a frame can be before that of a drawing outside of one: the camera does not go back for it.
      const t = (this._move.done = Math.min(1, Math.max(done, (now - start) / ms)));
      this._camera = t < 1 ? between(from, to, 1 - (1 - t) ** 3) : to;
      if (t < 1) this._invalidate();
      else this._move = null;
    }
    if (this._scene && this._camera && this._canvas?.clientWidth) this._scene.render(this._camera);
    if (this._camera && !same(this._camera, this._told)) {
      this._told = this._camera;
      this.dispatchEvent(new CustomEvent<VoidModelViewerCameraChangeDetail>('void-camera-change', { detail: { camera: this.camera! } }));
    }
    if (this.live) this._looking ??= setTimeout(() => {
      this._looking = undefined;
      this._setOutside(this.live && this._leaves());
    }, LOOK_MS);
  };

  /** Whether some of the part is out of the picture, or will be where the camera is going. */
  private _leaves(): boolean {
    return !!this._camera && !!this._shown && !!this._placement && outside(this._move?.to ?? this._camera, this._aspect, this._shown.model, this._placement);
  }

  /** Zooms a live view out when the part no longer fits, as long as nobody has moved the camera; never in. */
  private _follow(): void {
    if (!this.live || !this._fitted || !this._leaves()) return;
    const now = this._move?.to ?? this._camera!;
    const grown = this._outline(now)!;
    this._fit(now, { ...grown, away: Math.max(1, now.distance / frame(now, grown, this._aspect).distance) });
  }

  private _setOutside(on: boolean): void {
    if (on === this._outside) return;
    this._outside = on;
    // The button that goes had the focus: it stays in the view.
    if (!on && this.querySelector(`:scope > ${ACTIONS} [data-when="outside"]:focus-within`)) this.focus({ preventScroll: true });
    this.setHostAttribute('data-outside', on);
  }

  /** Moves the camera where the user put it. */
  private _look(camera: CameraState): void {
    this._move = this._fitted = null;
    this._camera = camera;
    this._invalidate();
  }

  /** What the part looks like from there. */
  private _outline(angle: Parameters<typeof outline>[0]): Outline | null {
    return this._shown && this._placement && outline(angle, this._shown.model, this._placement);
  }

  private _fit(angle: Parameters<typeof frame>[0], seen = this._outline(angle)): void {
    if (!this._camera || !seen) return;
    const to = frame(angle, seen, this._aspect);
    const scale = parseFloat(getComputedStyle(this).getPropertyValue('--void-anim-scale'));
    const ms = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : MOVE_MS * (Number.isFinite(scale) ? scale : 1);
    if (ms > 0) this._move = { from: this._camera, to, start: performance.now(), ms, done: 0 };
    else {
      this._move = null;
      this._camera = to;
    }
    this._fitted = seen;
    this._setOutside(false);
    this._invalidate();
  }

  private _onLost = (): void => {
    // The load under way gets a new context when it has something to show.
    if (this._state === 'loading') return;
    this._enter('error', 'CONTEXT_LOST');
    this._emit('void-error', { code: 'CONTEXT_LOST', message: 'The WebGL context was lost.' });
    this._awaitContext();
  };

  private _onRestored = (): void => {
    if (this._problem !== 'CONTEXT_LOST') return;
    this._stopWaiting?.();
    this._enter(this._shown ? 'rendered' : 'empty', null);
    this._invalidate();
    this._loaded();
  };

  /**
   * The browser returns a context it lost to a driver reset, but not always one it took for another view: then
   * this view takes a new one, once it is in sight. WebKit counts the contexts of removed views until its garbage
   * collector runs, so this can happen on pages that never show many at once.
   */
  private _awaitContext(): void {
    this._stopWaiting?.();
    if (performance.now() - this._renewedAt > RENEWALS_FORGOTTEN_MS) this._renewals = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver((entries) => {
      clearTimeout(timer);
      if (!entries.at(-1)!.isIntersecting) this._renewals = 0;
      else if (this._renewals < MAX_RENEWALS) timer = setTimeout(() => this._renew(), RESTORE_MS);
    });
    observer.observe(this);
    this._stopWaiting = () => {
      clearTimeout(timer);
      observer.disconnect();
      this._stopWaiting = null;
    };
  }

  private _renew(): void {
    this._renewals++;
    this._renewedAt = performance.now();
    const focused = !!this._canvas?.matches(':focus');
    this._release();
    if (focused) this.focus({ preventScroll: true });
    this._start();
  }

  /** Ends all work and gives the context and the memory back. The model stays, so a reconnection draws it without loading. */
  private _release(): void {
    this._load?.abort();
    this._free();
  }

  private _free(): void {
    this._stopWaiting?.();
    this._resize?.disconnect();
    this._resize = null;
    cancelAnimationFrame(this._frame);
    this._frame = 0;
    clearTimeout(this._looking);
    this._looking = undefined;
    this._move = null;
    this._pointers.clear();
    if (!this._scene) return;
    // The canvas goes with its context, which may serve another view.
    this._listeners?.abort();
    this._scene.close();
    this._scene = null;
    const canvas = this._canvas!;
    if (canvas.parentNode === this) canvas.replaceWith(canvas.cloneNode());
    this._canvas = null;
  }

  // ── Structure ─────────────────────────────────────────────────────────────

  private _onMutations = (records: MutationRecord[]): void => {
    if (records.some(({ target }) => !(target as Element).closest?.(`[${OWN}]`))) this._schedule();
  };

  private _schedule(): void {
    if (this._queued) return;
    this._queued = true;
    queueMicrotask(() => {
      this._queued = false;
      if (!this.isConnected) return;
      this._wire();
      this._colour();
      this._invalidate();
      this._observer?.takeRecords();
    });
  }

  /** The node of this kind the component writes, adopted when the markup already has one. */
  private _own(kind: OwnNode): HTMLElement {
    const find = (name: OwnNode) => this.querySelector<HTMLElement>(`:scope > [${OWN}="${name}"]`);
    const found = find(kind);
    if (found) return found;
    const node = this.ownerDocument.createElement(kind === 'canvas' ? 'canvas' : 'div');
    node.setAttribute(OWN, kind);
    if (kind === 'canvas') {
      node.setAttribute('role', 'img');
      node.setAttribute('tabindex', '0');
    } else if (kind === 'problem') {
      node.setAttribute('role', 'status');
    } else {
      node.dir = 'ltr';
    }
    let before: Element | null = null;
    for (const name of OWN_NODES.slice(0, OWN_NODES.indexOf(kind))) before = find(name) ?? before;
    this.insertBefore(node, before ? before.nextSibling : this.firstChild);
    return node;
  }

  /** Writes state, names and text; safe to run any number of times. */
  private _wire(): void {
    const set = (el: Element, name: string, value: string | null): void => {
      if (value === null) {
        if (el.hasAttribute(name)) el.removeAttribute(name);
      } else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
    };
    const write = (el: Element, text: string): void => {
      if (el.textContent !== text) el.textContent = text;
    };

    const canvas = this._own('canvas') as HTMLCanvasElement;
    const problem = this._own('problem');
    const size = this._own('size');
    if (canvas !== this._canvas) this._adopt(canvas);

    this.setHostAttribute('state', this._state);
    this._setDrawn(canvas);
    // A part with a hole in it must not pass for the whole.
    const incomplete = !this._problem && !!this._shown?.model.warnings.length;
    this.setHostAttribute('data-incomplete', incomplete);
    this.setHostAttribute('data-failed', this.live ? this._failed : null);
    const message = this._problem ?? (this._slow ? 'loading' : incomplete ? 'incomplete' : null);
    write(problem, message ? modelViewerMsg(this, message) : '');

    const shown = this._detail();
    const box = shown && [shown.size.x, shown.size.y, shown.size.z];
    this.setHostAttribute('data-size', box ? box.join('x') : null);
    const built = box && this._built;
    const text = box ? [`${box.map((v) => this._number(v)).join(' × ')} mm`] : [];
    if (built) text.push(modelViewerMsg(this, 'built').replace('{height}', this._number(built.height)).replace('{total}', this._number(built.total)));
    write(size, text.join(' · '));
    // Without a part there is nothing to say, but where the element promises to keep its height the line stays.
    const kept = this._lazy || !!this.querySelector(`:scope > ${POSTER}`);
    set(size, 'hidden', (box || kept) && !this.hideDimensions ? null : '');
    if (!size.id) size.id = this._id('size');
    set(canvas, 'aria-describedby', box ? size.id : null);
    this._name(canvas, set);

    for (const button of this.querySelectorAll(`:scope > ${ACTIONS} [data-action="wireframe"]`)) set(button, 'aria-pressed', String(this.wireframe));
    this._observer?.takeRecords();
  }

  /**
   * Whether a part is on the canvas, which is when the poster goes. One that is replaced stays until the next is
   * drawn. The theme hides the canvas behind a poster, and with it goes the focus: it comes back with the part.
   */
  private _setDrawn(canvas: HTMLCanvasElement): void {
    const drawn = this._state === 'rendered' || (this._state === 'loading' && this._drawn && !!this._scene);
    if (drawn === this._drawn) return;
    if (!drawn) this._refocus = canvas.matches(':focus') && !!this.querySelector(`:scope > ${POSTER}`);
    this._drawn = drawn;
    this.setHostAttribute('data-drawn', drawn);
    const { activeElement, body } = this.ownerDocument;
    if (drawn && this._refocus && (!activeElement || activeElement === body)) canvas.focus({ preventScroll: true });
    if (drawn) this._refocus = false;
  }

  /** The author's `aria-label` or `aria-labelledby` (which the base class moves here), else the caption, else "3D model". */
  private _name(canvas: HTMLElement, set: (el: Element, name: string, value: string | null) => void): void {
    const label = canvas.getAttribute('aria-label');
    const labelledBy = canvas.getAttribute('aria-labelledby');
    const named = (label !== null && label !== this._ownLabel) || (labelledBy !== null && labelledBy !== this._ownLabelledBy);
    const caption = named ? null : this.querySelector(`:scope > ${CAPTION}`);
    if (caption && !caption.id) caption.id = this._id('caption');
    if (labelledBy === null || labelledBy === this._ownLabelledBy) set(canvas, 'aria-labelledby', (this._ownLabelledBy = caption?.id ?? null));
    if (label === null || label === this._ownLabel) set(canvas, 'aria-label', (this._ownLabel = named || caption ? null : modelViewerMsg(this, 'model')));
  }

  override attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (value !== null && (name === 'aria-label' || name === 'aria-labelledby')) {
      // The author's name replaces ours; the base class leaves names on the canvas it did not write.
      const canvas = this._canvas;
      if (canvas && this._ownLabelledBy !== null && canvas.getAttribute('aria-labelledby') === this._ownLabelledBy) canvas.removeAttribute('aria-labelledby');
      if (canvas && this._ownLabel !== null && canvas.getAttribute('aria-label') === this._ownLabel) canvas.removeAttribute('aria-label');
      this._ownLabel = this._ownLabelledBy = null;
    }
    super.attributeChangedCallback(name, old, value);
    if (name === 'aria-label' || name === 'aria-labelledby') this._schedule();
  }

  private _id(part: string): string {
    return `void-model-viewer-${part}-${Math.random().toString(36).slice(2, 10)}`;
  }

  private _number(value: number): string {
    const digits = { maximumFractionDigits: 2, useGrouping: false };
    try {
      return value.toLocaleString(langOf(this), digits);
    } catch {
      return value.toLocaleString('en', digits);
    }
  }

  /** Takes a canvas into use: the first, or the one that replaced ours. */
  private _adopt(canvas: HTMLCanvasElement): void {
    const replaced = !!this._scene;
    if (replaced) this._release();
    this._canvas = canvas;
    this._listeners?.abort();
    const { signal } = (this._listeners = new AbortController());
    canvas.addEventListener('keydown', this._onKeyDown, { signal });
    canvas.addEventListener('wheel', this._onWheel, { passive: false, signal });
    canvas.addEventListener('click', this._onPick, { signal });
    canvas.addEventListener('dblclick', this._onDoubleClick, { signal });
    canvas.addEventListener('contextmenu', this._onContextMenu, { signal });
    canvas.addEventListener('pointerdown', this._onPointerDown, { signal });
    canvas.addEventListener('pointermove', this._onPointerMove, { signal });
    canvas.addEventListener('pointerup', this._onPointerEnd, { signal });
    canvas.addEventListener('pointercancel', this._onPointerEnd, { signal });
    if (replaced) this._start();
  }

  private _enter(state: VoidModelViewerState, problem: VoidModelErrorCode | null): void {
    this._state = state;
    this._problem = problem;
    this._wire();
  }

  private _emit(type: string, detail: object): void {
    this.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail }));
  }

  /** A morph's server markup has none of the nodes written here: carry them over. */
  override voidBeforeMorph(incoming?: Element | null): boolean {
    if (incoming && incoming !== this) {
      const missing = OWN_NODES.filter((kind) => !incoming.querySelector(`:scope > [${OWN}="${kind}"]`))
        .map((kind) => this.querySelector(`:scope > [${OWN}="${kind}"]`)?.cloneNode(true))
        .filter((node) => !!node);
      incoming.prepend(...missing);
      const caption = this.querySelector(`:scope > ${CAPTION}`);
      const theirs = incoming.querySelector(`:scope > ${CAPTION}`);
      if (caption && theirs && !theirs.id && caption.id === this._ownLabelledBy) theirs.id = caption.id;
    }
    return super.voidBeforeMorph(incoming);
  }

  // ── Controls ──────────────────────────────────────────────────────────────

  private _onClick = (event: Event): void => {
    const button = (event.target as Element | null)?.closest(`${ACTIONS} [data-action]`);
    if (event.defaultPrevented || !button || button.closest(ACTIONS)?.parentElement !== this) return;
    const action = button.getAttribute('data-action');
    if (action === 'reset') this.reset();
    else if (action === 'frame') this.frame();
    else if (action === 'wireframe') this.wireframe = !this.wireframe;
  };

  private _onKeyDown = (event: KeyboardEvent): void => {
    const action = actionFor(this, event) as ModelViewerAction | undefined;
    if (!action || !this._camera || !this._placement) return;
    event.preventDefault();
    const camera = this._camera;
    const { radius } = sphereOf(this._placement);
    const height = this._canvas!.clientHeight;
    switch (action) {
      case 'orbitLeft': return this._look(orbit(camera, -KEY_TURN, 0));
      case 'orbitRight': return this._look(orbit(camera, KEY_TURN, 0));
      case 'orbitUp': return this._look(orbit(camera, 0, -KEY_TURN));
      case 'orbitDown': return this._look(orbit(camera, 0, KEY_TURN));
      case 'panLeft': return this._look(pan(camera, -KEY_PAN, 0, height));
      case 'panRight': return this._look(pan(camera, KEY_PAN, 0, height));
      case 'panUp': return this._look(pan(camera, 0, -KEY_PAN, height));
      case 'panDown': return this._look(pan(camera, 0, KEY_PAN, height));
      case 'zoomIn': return this._look(zoom(camera, 1 / KEY_ZOOM, 0, 0, radius));
      case 'zoomOut': return this._look(zoom(camera, KEY_ZOOM, 0, 0, radius));
      case 'reset': return this.reset();
    }
  };

  /** A point of the page in units of half the view's height from its centre. */
  private _point(x: number, y: number): [number, number] {
    const box = this._canvas!.getBoundingClientRect();
    const half = box.height / 2 || 1;
    return [(x - box.left - box.width / 2) / half, -(y - box.top - half) / half];
  }

  private _onWheel = (event: WheelEvent): void => {
    // Only for a view in use (pressing it focuses it): otherwise the page scrolls past.
    if (event.defaultPrevented || !this._camera || !this._placement || !this.contains(this.ownerDocument.activeElement)) return;
    event.preventDefault();
    const lines = event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 400 : 1;
    const delta = Math.min(240, Math.max(-240, event.deltaY * lines));
    // A trackpad pinch arrives as a wheel with Control and small steps.
    this._look(zoom(this._camera, Math.exp(delta * (event.ctrlKey ? 0.01 : 0.0015)), ...this._point(event.clientX, event.clientY), sphereOf(this._placement).radius));
  };

  private _onDoubleClick = (event: MouseEvent): void => {
    if (!event.defaultPrevented) this.frame();
  };

  private _onPick = (event: MouseEvent): void => {
    const canvas = this._canvas;
    if (event.defaultPrevented || this._dragged || !this._scene || !this._placement || !canvas?.clientWidth) return;
    const [x, y] = this._point(event.clientX, event.clientY);
    const hit = this._scene.pick(x / this._aspect, y);
    if (!hit) return;
    const name = hit.mesh.name ?? '';
    const detail: VoidModelViewerSelectDetail = { value: name, item: { name, index: hit.mesh.index, point: point(toFile(hit.point, this._axis)) } };
    this._emit('void-select', detail);
  };

  private _onContextMenu = (event: MouseEvent): void => {
    // The right button moves the part. The menu key still opens the menu.
    if (this._rightPress) event.preventDefault();
    this._rightPress = false;
  };

  private _onPointerDown = (event: PointerEvent): void => {
    if (event.defaultPrevented || (event.button !== 0 && event.button !== 2)) return;
    this._rightPress = event.button === 2;
    this._panning = event.button === 2 || event.shiftKey;
    this._pressAt = { x: event.clientX, y: event.clientY };
    this._dragged = this._panning || this._pointers.size > 0;
    this._pointers.set(event.pointerId, this._pressAt);
    try {
      this._canvas!.setPointerCapture(event.pointerId);
    } catch {
      // The pointer is already gone.
    }
    // A finger may be about to scroll the page: it focuses the view when it was not (see the end of the press).
    if (event.pointerType !== 'touch') this._canvas!.focus({ preventScroll: true });
  };

  private _onPointerMove = (event: PointerEvent): void => {
    const last = this._pointers.get(event.pointerId);
    if (this._pressAt && last && Math.hypot(event.clientX - this._pressAt.x, event.clientY - this._pressAt.y) > CLICK_PX) this._dragged = true;
    if (!last || !this._camera || !this._placement) return;
    const now = { x: event.clientX, y: event.clientY };
    const height = this._canvas!.clientHeight || 1;
    let camera = this._camera;
    if (this._pointers.size === 2) {
      const other = [...this._pointers].find(([id]) => id !== event.pointerId)![1];
      const apart = (p: { x: number; y: number }) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
      camera = pan(camera, (now.x - last.x) / 2, (now.y - last.y) / 2, height);
      camera = zoom(camera, apart(last) / apart(now), ...this._point((now.x + other.x) / 2, (now.y + other.y) / 2), sphereOf(this._placement).radius);
    } else if (this._pointers.size === 1) {
      const [dx, dy] = [now.x - last.x, now.y - last.y];
      const turn = (2 * Math.PI) / height;
      camera = this._panning ? pan(camera, dx, dy, height) : orbit(camera, dx * turn, dy * turn);
    }
    this._pointers.set(event.pointerId, now);
    if (camera !== this._camera && (now.x !== last.x || now.y !== last.y)) this._look(camera);
  };

  private _onPointerEnd = (event: PointerEvent): void => {
    if (!this._pointers.delete(event.pointerId)) return;
    if (event.type === 'pointerup' && event.pointerType === 'touch') this._canvas?.focus({ preventScroll: true });
  };
}

if (!customElements.get('void-model-viewer')) {
  customElements.define('void-model-viewer', VoidModelViewer);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-model-viewer': VoidModelViewer;
  }
}
