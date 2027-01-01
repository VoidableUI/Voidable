// SPDX-License-Identifier: MIT
//
// Everything that touches three.js and the GPU. Imported when the first model is shown. It draws when told
// to and never schedules a frame itself.
import {
  AlwaysStencilFunc,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  CullFaceBack,
  CullFaceFront,
  CullFaceNone,
  DataTexture,
  DecrementWrapStencilOp,
  DirectionalLight,
  DoubleSide,
  EqualStencilFunc,
  FloatType,
  FrontSide,
  Group,
  HemisphereLight,
  IncrementWrapStencilOp,
  InstancedBufferAttribute,
  KeepStencilOp,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NotEqualStencilFunc,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Ray,
  Raycaster,
  ReplaceStencilOp,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  type Intersection,
  type Material,
} from 'three';
import { axes, eye, type CameraState } from './camera.js';
import { ModelError } from './format.js';
import { layersOf } from './layers.js';
import { MERGE_FROM, type Batch } from './merge.js';
import { plateOf, sphereOf, type ParsedMesh, type ParsedModel, type Placement, type Triple } from './mesh.js';
import { FloorShadow } from './shadow.js';
import type { ModelColors, Rgba } from './theme.js';

const paint = (color: Color, [r, g, b]: Rgba): Color => color.setRGB(r, g, b, SRGBColorSpace);

/** The mean of the vertex colours: a cap has one colour. */
function averageOf(colors: Float32Array): Color {
  const sum = [0, 0, 0];
  for (let i = 0; i < colors.length; i++) sum[i % 3]! += colors[i]!;
  return new Color().setRGB(...(sum.map((v) => (v * 3) / colors.length) as Triple));
}

/** How long the context of a view that is gone waits for the next view. */
const SPARE_MS = 5000;
/** How many wait at most: as many lazy views as leave the viewport together, and fewer than a page has contexts. */
const MAX_SPARES = 6;

/**
 * What differs from part to part is in a texture, so that parts are drawn together whatever their colours, and a change
 * of colour, selection or height touches no geometry. Three texels for each part:
 * its colour and opacity; what it shows of its vertices (1: their colours, 2: no normals, 3: both), whether it is
 * selected, the layer it is closed in at the cut (0: it is not), and what of it shows (1: what is built, 2: the ghost,
 * 3: both); the colour of its cap.
 */
const TEXELS = 3;
/** Parts in one row of the texture. */
const ROW = 512;
const PART_HEAD = `
  attribute float part;
  uniform highp sampler2D parts;
  uniform vec3 plain;
  uniform vec3 chosen;
  uniform float layer;
  flat varying vec4 vPaint;
  flat varying float vFlat;
  vec4 partTexel(int texel) {
    int id = int(part + 0.5);
    return texelFetch(parts, ivec2((id % ${ROW}) * ${TEXELS} + texel, id / ${ROW}), 0);
  }`;
/** How each kind of material paints a part, and which parts it leaves out. `about` is the second texel. */
const PAINTS = {
  solid: { paint: 'partTexel(0)', without: 'mod(about.w, 2.0) < 0.5' },
  wire: { paint: 'vec4(about.y > 0.5 ? chosen : plain, 1.0)', without: 'mod(about.w, 2.0) < 0.5' },
  ghost: { paint: 'vec4(about.y > 0.5 ? chosen : plain, 1.0)', without: 'about.w < 1.5' },
  count: { paint: 'vec4(1.0)', without: 'abs(about.z - layer) > 0.5' },
  cap: { paint: 'partTexel(2)', without: 'abs(about.z - layer) > 0.5' },
} as const;
type Paint = keyof typeof PAINTS;
type Uniforms = Record<string, { value: unknown }>;

/** Before and after a vertex is placed. What is left out goes to one point outside the picture. */
const aboutPart = (paint: Paint): string => `
  vec4 about = partTexel(1);
  vPaint = ${PAINTS[paint].paint};
  vFlat = step(1.5, about.x);`;
const leaveOut = (paint: Paint): string => `
  if (${PAINTS[paint].without}) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`;

/** Makes one of three.js's own materials paint each part as the texture says. */
function byPart<T extends Material>(material: T, paint: Paint, uniforms: Uniforms): T {
  const after = (source: string, chunk: string, code: string): string => source.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);
  material.customProgramCacheKey = () => paint;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    let { vertexShader: vertex, fragmentShader: fragment } = shader;
    vertex = after(vertex, 'common', PART_HEAD);
    vertex = after(vertex, 'color_vertex', `${aboutPart(paint)}
      #ifdef USE_COLOR
        if (mod(about.x, 2.0) < 0.5) vColor = vec4(1.0);
      #endif`);
    // Where lines of two parts lie on each other, those of the selected one show.
    vertex = after(vertex, 'project_vertex', `${paint === 'wire' ? 'gl_Position.z -= about.y * 1e-6 * gl_Position.w;' : ''}${leaveOut(paint)}`);
    fragment = after(fragment, 'common', 'flat varying vec4 vPaint;\nflat varying float vFlat;');
    fragment = after(fragment, 'color_fragment', 'diffuseColor *= vPaint;');
    // The same as three.js does for a mesh without normals.
    fragment = after(fragment, 'normal_fragment_begin', `
      #if !defined(FLAT_SHADED)
        if (vFlat > 0.5) normal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
      #endif`);
    Object.assign(shader, { vertexShader: vertex, fragmentShader: fragment });
  };
  return material;
}

/**
 * The surface that is not built yet: one colour, fainter where it faces the camera and stronger where it turns
 * away, so that edges and curves show without light. With one colour, the triangles blend to the same picture in
 * any order: nothing is sorted, and one pass is enough.
 */
const ghostSurface = (below: Plane[], uniforms: Uniforms): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: { ...uniforms, opacity: { value: 1 } },
    vertexShader: `
      #include <clipping_planes_pars_vertex>
      ${PART_HEAD}
      varying vec3 vView;
      void main() {
        ${aboutPart('ghost')}
        #include <begin_vertex>
        #include <project_vertex>
        ${leaveOut('ghost')}
        #include <clipping_planes_vertex>
        vView = -mvPosition.xyz;
      }`,
    fragmentShader: `
      uniform float opacity;
      flat varying vec4 vPaint;
      varying vec3 vView;
      #include <clipping_planes_pars_fragment>
      void main() {
        #include <clipping_planes_fragment>
        vec3 across = cross(dFdx(vView), dFdy(vView));
        float facing = abs(dot(across, normalize(vView))) / max(length(across), 1e-20);
        gl_FragColor = vec4(vPaint.rgb, opacity * mix(2.0, 0.6, facing));
        #include <colorspace_fragment>
      }`,
    clipping: true,
    clippingPlanes: below,
    side: DoubleSide,
    forceSinglePass: true,
    transparent: true,
    depthWrite: false,
  });

/** How far the floor reaches, in radii of the part. All of it stays between the near and the far plane of `render`. */
const FLOOR = 2.8;
/**
 * How far apart the lines of the floor are, in pixels of the page where the part is: every one of them shows from the
 * second number on, and only every fifth up to the first.
 */
const LINES = [20, 26] as const;
/**
 * The floor under the part: its fill, its lines and the shadow in one square, whose shader lets all run out before its
 * edge and before the edge of the view. Lines are as wide on the screen near and far. Which of them show is the same
 * all over the floor; where those come too close to be told apart, they are an even tone, which does not flicker. From
 * below there are only lines: a fill would hide the underside of the part.
 */
const floorSurface = (shade: { value: unknown }): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: {
      line: { value: new Vector4() },
      fill: { value: new Vector4() },
      /** The cells along the square, and where in five cells its middle is. */
      cells: { value: 1 },
      offset: { value: new Vector2() },
      /** The plate right under the part, as a share of the square: from below, the floor covers no more than that. */
      plate: { value: new Vector2(1, 1) },
      /** Width of a line, in pixels of the canvas. */
      wide: { value: 1 },
      /** How much there is of the lines between every fifth. */
      fine: { value: 1 },
      dark: { value: new Vector4() },
      /** 0 leaves the shadow out. */
      shady: { value: 1 },
      shade,
      /** The square in sides of the picture of the shadow. */
      shaded: { value: new Vector2(1, 1) },
    },
    vertexShader: `
      uniform float cells;
      uniform vec2 offset;
      varying vec2 vAt;
      varying vec2 vCell;
      varying vec3 vEye;
      varying vec3 vClip;
      void main() {
        vAt = position.xy * 2.0;
        vCell = position.xy * cells + offset;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vEye = cameraPosition - world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
        vClip = gl_Position.xyw;
      }`,
    fragmentShader: `
      uniform vec4 line;
      uniform vec4 fill;
      uniform vec2 plate;
      uniform float wide;
      uniform float fine;
      uniform vec4 dark;
      uniform float shady;
      uniform sampler2D shade;
      uniform vec2 shaded;
      varying vec2 vAt;
      varying vec2 vCell;
      varying vec3 vEye;
      varying vec3 vClip;
      void main() {
        // Cells in one pixel, across the lines of each direction.
        vec2 pixel = max(vec2(length(vec2(dFdx(vCell.x), dFdy(vCell.x))), length(vec2(dFdx(vCell.y), dFdy(vCell.y)))), 1e-6);
        float width = gl_FrontFacing ? wide : 1.0;
        vec2 away = (0.5 - abs(fract(vCell) - 0.5)) / pixel;
        vec2 awayFifth = (2.5 - abs(mod(vCell, 5.0) - 2.5)) / pixel;
        vec2 fifth = mix(clamp(width * 0.5 + 0.5 - awayFifth, 0.0, 1.0), min(width * pixel / 5.0, 0.35), smoothstep(1.0, 2.5, pixel));
        vec2 all = mix(clamp(width * 0.5 + 0.5 - away, 0.0, 1.0), min(width * pixel, 0.35), smoothstep(0.2, 0.5, pixel));
        vec2 lines = max(all * fine, fifth);
        float lined = line.a * (1.0 - (1.0 - lines.x) * (1.0 - lines.y));

        float fade = 1.0 - smoothstep(0.3, 1.0, length(gl_FrontFacing ? vAt : vAt / plate));
        // Seen along the floor, all of it would be one hard line.
        fade *= smoothstep(0.0, 0.06, abs(vEye.z) / length(vEye));
        // A rounded shape in the view, gone before its edge.
        vec2 square = vClip.xy * vClip.xy / (vClip.z * vClip.z);
        fade *= 1.0 - smoothstep(0.5, 0.97, sqrt(length(square)));
        // The colours are those of the page, and are blended as the page does.
        float filled = gl_FrontFacing ? fill.a * (1.0 - lined) : 0.0;
        vec4 lit = vec4(line.rgb, 1.0) * lined + vec4(fill.rgb, 1.0) * filled;
        // The shadow lies on both. Where its picture ends there is nothing left of it.
        vec2 soft = texture2D(shade, vAt * shaded * 0.5 + 0.5).rg;
        float shadow = gl_FrontFacing ? dark.a * shady * (1.0 - (1.0 - 0.6 * soft.r) * (1.0 - soft.g) * (1.0 - soft.g)) : 0.0;
        gl_FragColor = (lit * (1.0 - shadow) + vec4(dark.rgb, 1.0) * shadow) * fade;
      }`,
    side: DoubleSide,
    forceSinglePass: true,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
  });

/** The same triangles, already on the GPU, of which another range can be drawn. */
function share(geometry: BufferGeometry): BufferGeometry {
  const other = new BufferGeometry().setIndex(geometry.index);
  for (const [name, attribute] of Object.entries(geometry.attributes)) other.setAttribute(name, attribute);
  return other;
}

/** What is drawn at once: one mesh of the model, or many. */
interface Drawn {
  batch: Batch;
  mesh: Mesh<BufferGeometry, Material>;
  geometry: BufferGeometry;
  /** What `mesh` draws as a surface: `geometry`, or none of it for many see-through parts, which `_drawInOrder` draws. */
  surface: BufferGeometry;
  solid: Material;
  open: boolean;
  /** Its place among the others, below 1. */
  order: number;
  /** What only a view with `built-height` draws, made when it first does. */
  ghost?: Mesh<BufferGeometry, Material>;
  front?: Mesh;
  /** What counts the surfaces of its parts, for each layer it has parts in. */
  counts: Map<number, Mesh[]>;
}

/** The stencil: what is counted for one layer, and where a solid cap was drawn in any of them. */
const COUNT = 0x7f;
const CLOSED = 0x80;

/** The parts closed at once: what counts their surfaces, then the caps of the solid and of the see-through ones. */
interface Layer {
  counters: MeshBasicMaterial[];
  caps: Array<Mesh<BufferGeometry, MeshLambertMaterial>>;
}

/** The box of a part seen from above, in the view: `[x0, y0, x1, y1]`. */
const flatBox = ({ min, max }: ParsedMesh, scale: number, up: Placement['up']): [number, number, number, number] =>
  up === 'y' ? [min[0] * scale, -max[2] * scale, max[0] * scale, -min[2] * scale] : [min[0] * scale, min[1] * scale, max[0] * scale, max[1] * scale];

/** A rectangle over the box of every closed part, solid or see-through; which of them are drawn is up to the texture. */
function capsOf(meshes: readonly ParsedMesh[], seeThrough: boolean, scale: number, up: Placement['up'], hair: number): BufferGeometry {
  const [positions, parts]: [number[], number[]] = [[], []];
  meshes.forEach((mesh, part) => {
    if (mesh.open || (mesh.opacity !== undefined) !== seeThrough) return;
    const [x0, y0, x1, y1] = flatBox(mesh, scale, up);
    const [a, b, c, d] = [x0 - hair, y0 - hair, x1 + hair, y1 + hair];
    positions.push(a, b, 0, c, b, 0, c, d, 0, a, b, 0, c, d, 0, a, d, 0);
    parts.push(part, part, part, part, part, part);
  });
  const normals = new Float32Array(positions.length);
  for (let i = 2; i < normals.length; i += 3) normals[i] = 1;
  return new BufferGeometry()
    .setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
    .setAttribute('normal', new BufferAttribute(normals, 3))
    .setAttribute('part', new BufferAttribute(new Uint16Array(parts), 1));
}

/** How far along the ray, in lengths of its direction, it enters the box of a part, or null when it goes past. */
function enters({ origin, direction }: Ray, { min, max }: ParsedMesh): number | null {
  const [o, d] = [origin.toArray(), direction.toArray()];
  let [near, far] = [0, Infinity];
  for (let i = 0; i < 3; i++) {
    // Room for rounding: a box can be flat.
    const room = (Math.abs(min[i]!) + Math.abs(max[i]!) + Math.abs(o[i]!)) * 1e-6;
    const [low, high] = [min[i]! - room - o[i]!, max[i]! + room - o[i]!];
    if (!d[i]) {
      if (low > 0 || high < 0) return null;
      continue;
    }
    near = Math.max(near, Math.min(low / d[i]!, high / d[i]!));
    far = Math.min(far, Math.max(low / d[i]!, high / d[i]!));
  }
  return near <= far ? near : null;
}

interface Spare {
  scene: ModelScene;
  timer: ReturnType<typeof setTimeout>;
}

export class ModelScene {
  /** The views last removed from each document, emptied, for the next ones there. */
  private static readonly _spares = new WeakMap<Document, Spare[]>();

  /**
   * A scene to draw in, on a spare context if there is one. That one brings its own canvas, with the attributes
   * of the one given: put it in its place.
   */
  static open(canvas: HTMLCanvasElement, onLost: () => void, onRestored: () => void): ModelScene {
    const spares = ModelScene._spares.get(canvas.ownerDocument);
    for (let spare = spares?.pop(); spare; spare = spares?.pop()) {
      const { scene, timer } = spare;
      clearTimeout(timer);
      if (scene.lost) {
        scene._dispose();
        continue;
      }
      const own = scene.canvas;
      const kept = (name: string) => name === 'width' || name === 'height';
      for (const name of own.getAttributeNames()) if (!kept(name)) own.removeAttribute(name);
      for (const name of canvas.getAttributeNames()) if (!kept(name)) own.setAttribute(name, canvas.getAttribute(name)!);
      scene._onLost = onLost;
      scene._onRestored = onRestored;
      return scene;
    }
    return new ModelScene(canvas, onLost, onRestored);
  }

  private readonly _gl: WebGL2RenderingContext;
  private readonly _renderer: WebGLRenderer;
  private readonly _scene = new Scene();
  private readonly _camera = new PerspectiveCamera();
  private readonly _light = new DirectionalLight(0xffffff, 2.1);
  private readonly _group = new Group();
  /** The texture, and the colours all parts share, by whether they are selected. */
  private readonly _parts = { value: null as DataTexture | null };
  private readonly _lines = { parts: this._parts, plain: { value: new Color() }, chosen: { value: new Color() } };
  private readonly _faint = { parts: this._parts, plain: { value: new Color() }, chosen: { value: new Color() } };
  private readonly _wires = byPart(new MeshBasicMaterial({ wireframe: true, side: DoubleSide }), 'wire', this._lines);
  /** Of the surfaces, by what differs between them. Kept, because three.js drops a shader with its last material. */
  private readonly _solids = new Map<string, Material>();
  /** Finds the triangle under a point: both sides, so that a click finds what a line is drawn for. */
  private readonly _probe = new Mesh<BufferGeometry, Material>(new BufferGeometry(), new MeshBasicMaterial({ side: DoubleSide }));
  private readonly _square = new PlaneGeometry(1, 1);
  private readonly _shadow = new FloorShadow(PART_HEAD, this._parts, this._square);
  private readonly _floor = new Mesh(this._square, floorSurface(this._shadow.shade));
  /** Keep what is below and above the built height; both in the view, where z is up. */
  private readonly _below = new Plane(new Vector3(0, 0, -1));
  private readonly _above = new Plane(new Vector3(0, 0, 1));
  /** Keeps a flat top at the height itself, for open meshes: no cap takes its place. */
  private readonly _belowOpen = new Plane(new Vector3(0, 0, -1));
  private readonly _ghost = ghostSurface([this._above], this._faint);
  private readonly _ghostWires = byPart(
    new MeshBasicMaterial({ wireframe: true, side: DoubleSide, transparent: true, depthWrite: false, clippingPlanes: [this._above] }),
    'ghost',
    this._faint,
  );
  /** Finds the front of an open mesh's ghost, whose many strands behind each other would add up to a solid. */
  private readonly _fronts = ghostSurface([this._above], this._faint);
  private readonly _layers: Layer[] = [];
  /**
   * The depth of all solid caps, when there are several layers. They lie in one plane, where rounding would decide
   * which of two that overlap is nearer: they are drawn over each other without it, and this follows.
   */
  private readonly _lid = new Mesh(
    this._square,
    new MeshBasicMaterial({ transparent: true, colorWrite: false, stencilWrite: true, stencilRef: CLOSED, stencilFuncMask: CLOSED, stencilWriteMask: 0, stencilFunc: EqualStencilFunc }),
  );
  /** Where the caps in `_layers` were made for. */
  private _capped = '';
  private _model: ParsedModel | null = null;
  private _drawn: Drawn[] = [];
  /** Something changed that the texture and the meshes do not show yet. */
  private _stale = false;
  /** Where the model is cut, as a height in the view. Null: it is not. */
  private _cut: number | null = null;
  private _colors: ModelColors | null = null;
  /** The application's colours, by the name of the mesh. */
  private _given: Readonly<Record<string, string>> | null = null;
  /** The mean of the vertex colours of a part, once a cap needed it. */
  private _averages = new Map<ParsedMesh, Color>();
  private _selection: ReadonlySet<string> = new Set();
  private _placement: Placement | null = null;
  /** The cells of the floor, in millimetres. */
  private _cell = 1;
  private _wireframe = false;

  private constructor(
    readonly canvas: HTMLCanvasElement,
    private _onLost: () => void,
    private _onRestored: () => void,
  ) {
    // Asked for here rather than by three.js, which writes to the console when there is none.
    let reason = '';
    const refused = (event: Event) => (reason = (event as WebGLContextEvent).statusMessage);
    canvas.addEventListener('webglcontextcreationerror', refused);
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, depth: true, stencil: true });
    canvas.removeEventListener('webglcontextcreationerror', refused);
    if (!gl) throw new ModelError('WEBGL_UNAVAILABLE', `WebGL 2 is not available.${reason && ` ${reason}`}`);
    this._gl = gl;
    this._renderer = new WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true, stencil: true });
    this._renderer.localClippingEnabled = true;
    this._renderer.setClearColor(0x000000, 0);
    const lost = () => {
      // Now, while deleting does nothing: once the context is back, it refuses what was made before, with an error.
      // three.js makes it all again when it next draws.
      this._freeBuffers();
      this._square.dispose();
      this._shadow.free();
      this._onLost();
    };
    const restored = () => {
      this._shadow.renew();
      this._onRestored();
    };
    canvas.addEventListener('webglcontextlost', lost);
    // After three.js's own listener, which sets the context up again.
    canvas.addEventListener('webglcontextrestored', restored);
    this._stop = () => {
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
    };
    this._group.matrixAutoUpdate = false;
    this._fronts.colorWrite = false;
    this._fronts.depthWrite = true;
    this._floor.renderOrder = 1;
    this._floor.frustumCulled = false;
    // After the caps and before all else that is see-through.
    this._lid.renderOrder = -1;
    this._lid.frustumCulled = this._lid.visible = false;
    const sky = new HemisphereLight(0xffffff, 0x8a8a8a, 1.5);
    sky.position.set(0, 0, 1);
    this._scene.add(this._group, this._lid, this._floor, sky, this._light);
  }

  private readonly _stop: () => void;

  setModel(model: ParsedModel | null): void {
    this._clear();
    if (!model) return;
    this._model = model;
    this._shadow.renew();
    const count = model.meshes.length;
    const rows = Math.ceil(count / ROW);
    const across = Math.min(count, ROW) * TEXELS;
    this._parts.value = new DataTexture(new Float32Array(across * rows * 4), across, rows, undefined, FloatType);
    for (const [place, batch] of model.batches.entries()) {
      const { positions, normals, colors, indices, parts, members } = batch;
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(positions, 3));
      if (normals) geometry.setAttribute('normal', new BufferAttribute(normals, 3));
      if (colors) geometry.setAttribute('color', new BufferAttribute(colors, 3));
      if (indices) geometry.setIndex(new BufferAttribute(indices, 1));
      // One number for all vertices when there is one part.
      geometry.setAttribute('part', parts ? new BufferAttribute(parts, 1) : new InstancedBufferAttribute(new Uint16Array(members), 1));
      const { opacity, open } = model.meshes[members[0]!]!;
      const seeThrough = opacity !== undefined;
      const sorted = seeThrough && members.length > 1;
      const solid = this._solid(!normals, !!colors, !!open, seeThrough, sorted);
      const surface = sorted ? share(geometry) : geometry;
      const mesh = new Mesh<BufferGeometry, Material>(surface, solid);
      // One model fills the view, so there is nothing to cull, and three.js would measure it again to try.
      mesh.frustumCulled = false;
      this._group.add(mesh);
      const drawn: Drawn = { batch, mesh, geometry, surface, solid, open: !!open, order: place / model.batches.length, counts: new Map() };
      if (sorted) {
        surface.setDrawRange(0, 0);
        mesh.onAfterRender = () => { if (mesh.geometry === surface) this._drawInOrder(drawn); };
      }
      this._drawn.push(drawn);
    }
    this._stale = true;
  }

  private _solid(flat: boolean, vertexColors: boolean, open: boolean, seeThrough: boolean, sorted: boolean): Material {
    const key = [flat, vertexColors, open, seeThrough, sorted].join();
    let solid = this._solids.get(key);
    if (!solid) {
      // Printed parts are often not watertight: a hole shows the inside, not the page behind.
      solid = byPart(new MeshLambertMaterial({ side: DoubleSide, flatShading: flat, vertexColors, transparent: seeThrough, forceSinglePass: sorted }), 'solid', { parts: this._parts });
      solid.userData = { open };
      this._solids.set(key, solid);
    }
    return solid;
  }

  /**
   * Draws see-through parts from the back to the front, of each the back before the front: what three.js does with a
   * mesh for each, without what that costs it. Right after it has drawn nothing of them, with all else set up.
   */
  private _drawInOrder({ batch: { members, starts, indices } }: Drawn): void {
    const { meshes } = this._model!;
    const gl = this._gl;
    const { state } = this._renderer;
    const data = this._parts.value!.image.data as Float32Array;
    const [x, y, z] = new Vector3(0, 0, -1).transformDirection(this._camera.matrixWorld).transformDirection(this._group.matrixWorld.clone().invert()).toArray();
    const depths = Float64Array.from(members, (part) => {
      const { min, max } = meshes[part]!;
      return (min[0] + max[0]) * x + (min[1] + max[1]) * y + (min[2] + max[2]) * z;
    });
    const order = Uint32Array.from(members.keys()).sort((a, b) => depths[b]! - depths[a]! || a - b);
    const [type, size] = indices instanceof Uint32Array ? [gl.UNSIGNED_INT, 4] : [gl.UNSIGNED_SHORT, 2];
    for (const i of order) {
      if (!(data[members[i]! * TEXELS * 4 + 7]! & 1)) continue;
      const [start, count] = [starts[i]!, starts[i + 1]! - starts[i]!];
      for (const culled of [CullFaceFront, CullFaceBack]) {
        state.setCullFace(culled);
        if (indices) gl.drawElements(gl.TRIANGLES, count, type, start * size);
        else gl.drawArrays(gl.TRIANGLES, start, count);
      }
    }
    state.setCullFace(CullFaceNone);
  }

  /** Places the model and draws the floor under it; `cell` is that of its lines in millimetres, 0 for no floor. */
  setPlacement(placement: Placement | null, cell: number): void {
    this._placement = placement;
    this._stale = true;
    this._floor.visible = !!placement && cell > 0;
    if (!placement) return;
    const { scale, up, min } = placement;
    this._group.matrix.makeScale(scale, scale, scale);
    if (up === 'y') this._group.matrix.premultiply(new Matrix4().makeRotationX(Math.PI / 2));
    this._group.matrixWorldNeedsUpdate = true;
    if (!(cell > 0)) return;
    const { x0, x1, y0, y1, cell: step } = plateOf(placement, cell);
    const { center: [x, y], radius } = sphereOf(placement);
    const size = 2 * FLOOR * radius;
    // A hair below the part, whose flat bottom would otherwise flicker with it.
    this._floor.position.set(x, y, min[2] - radius * 0.002);
    this._floor.scale.set(size, size, 1);
    this._shadow.place(placement);
    const { cells, offset, plate, shaded } = this._floor.material.uniforms;
    this._cell = step;
    cells!.value = size / step;
    // The lines are at whole cells of the file's own grid. Without the whole fives, which cost the shader its precision.
    offset!.value.set((x / step) % 5, (y / step) % 5);
    plate!.value.set((x1 - x0) / size, (y1 - y0) / size);
    shaded!.value.set(size, size).divide(this._shadow.size);
  }

  /**
   * Draws what is below this height of the view solid and what is above it as a ghost; null draws all of it solid.
   * Only planes and flags change. The cut goes through a hair below the height and the ghost starts a hair above:
   * a flat top at exactly this height is then neither solid here and ghost there, nor drawn twice.
   */
  setCut(height: number | null): void {
    this._cut = height;
    if (height !== null) {
      const hair = this._placement ? sphereOf(this._placement).radius * 5e-5 : 0;
      this._below.constant = height - hair;
      this._above.constant = -(height + hair);
      this._belowOpen.constant = height + hair;
    }
    this._stale = true;
  }

  setColors(colors: ModelColors, given = this._given): void {
    this._colors = colors;
    this._given = given;
    this._stale = true;
    paint(this._lines.plain.value, colors.edge);
    paint(this._lines.chosen.value, colors.selected);
    paint(this._faint.plain.value, colors.ghost);
    paint(this._faint.chosen.value, colors.selected);
    this._ghost.uniforms['opacity']!.value = this._ghostWires.opacity = colors.ghost[3];
    const { line, fill, dark } = this._floor.material.uniforms;
    line!.value.set(...colors.grid);
    fill!.value.set(...colors.plate);
    dark!.value.set(...colors.shadow);
  }

  setWireframe(on: boolean): void {
    this._wireframe = on;
    // One looks through the part: a shadow would look like a solid bottom.
    this._floor.material.uniforms['shady']!.value = on ? 0 : 1;
    this._stale = true;
  }

  /** The names of the meshes to highlight. */
  setSelection(names: ReadonlySet<string>): void {
    this._selection = names;
    this._stale = true;
  }

  /**
   * Writes the texture, and gives every mesh the material for the wireframe and the cut; hides what has nothing to
   * draw. Once before a frame, however much has changed.
   */
  private _dress(): void {
    this._stale = false;
    const model = this._model;
    const colors = this._colors;
    const texture = this._parts.value;
    if (!model || !colors || !texture) return;
    const placement = this._placement;
    const cut = placement ? this._cut : null;
    const axis = placement?.up === 'y' ? 1 : 2;
    const scale = placement?.scale ?? 1;
    const data = texture.image.data as Float32Array;
    const own = new Map<string, Color>();
    const colorOf = (css: string): Color => {
      let color = own.get(css);
      if (!color) own.set(css, (color = paint(new Color(), colors.own.get(css) ?? colors.body)));
      return color;
    };
    const [body, chosen, white, mixed] = [paint(new Color(), colors.body), paint(new Color(), colors.selected), new Color(0xffffff), new Color()];
    const given = this._given;
    /** Those that the cut goes through, and that have an inside. Lines have none to close. */
    const through: number[] = [];
    model.meshes.forEach((from, i) => {
      const name = from.name ?? '';
      const selected = !!name && this._selection.has(name);
      const css = given && Object.hasOwn(given, name) ? given[name]! : from.color;
      const vertices = !!from.colors && !selected && css === from.color;
      const color = selected ? chosen : typeof css === 'string' ? colorOf(css) : css ? mixed.setRGB(...css) : from.colors ? white : body;
      const built = cut === null || cut > from.min[axis] * scale;
      const whole = cut === null || cut >= from.max[axis] * scale;
      const closed = built && !whole && !from.open && !this._wireframe;
      if (closed) through.push(i);
      const at = i * TEXELS * 4;
      const opacity = from.opacity ?? 1;
      data[at] = color.r;
      data[at + 1] = color.g;
      data[at + 2] = color.b;
      data[at + 3] = opacity;
      data[at + 4] = vertices ? 1 : 0;
      data[at + 5] = selected ? 1 : 0;
      data[at + 6] = 0;
      data[at + 7] = (built ? 1 : 0) + (whole ? 0 : 2);
      if (!closed) return;
      const cap = vertices ? this._average(from) : color;
      data[at + 8] = cap.r;
      data[at + 9] = cap.g;
      data[at + 10] = cap.b;
      data[at + 11] = opacity;
    });

    for (const drawn of this._drawn) {
      const { batch, mesh, geometry, surface, solid, open, order } = drawn;
      const shows = (what: number): boolean => batch.members.some((part) => data[part * TEXELS * 4 + 7]! & what);
      mesh.material = this._wireframe ? this._wires : solid;
      mesh.geometry = this._wireframe ? geometry : surface;
      // In the order of the file: of two surfaces at the same depth the later one shows. All before the floor. What is
      // see-through is drawn from the back to the front instead.
      mesh.renderOrder = solid.transparent && !this._wireframe ? 0 : order;
      mesh.visible = shows(1);
      const rest = shows(2);
      if (rest && !drawn.ghost) {
        drawn.ghost = this._add(geometry, this._ghost, 3);
        if (open) drawn.front = this._add(geometry, this._fronts, 2.5);
      }
      if (drawn.ghost) {
        drawn.ghost.visible = rest;
        drawn.ghost.material = this._wireframe ? this._ghostWires : this._ghost;
      }
      if (drawn.front) drawn.front.visible = rest && !this._wireframe;
    }
    for (const { batch } of this._drawn) for (const part of batch.flat ?? []) data[part * TEXELS * 4 + 4]! += 2;
    const planes = cut === null ? null : [this._below];
    this._wires.clippingPlanes = planes;
    for (const solid of this._solids.values()) solid.clippingPlanes = planes && solid.userData['open'] ? [this._belowOpen] : planes;
    this._close(through, data);
    texture.needsUpdate = true;
  }

  /** Another mesh of the same geometry, so nothing goes to the GPU again. */
  private _add(geometry: BufferGeometry, material: Material, order: number): Mesh<BufferGeometry, Material> {
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    this._group.add(mesh);
    return mesh;
  }

  private _average(mesh: ParsedMesh): Color {
    let average = this._averages.get(mesh);
    if (!average) this._averages.set(mesh, (average = averageOf(mesh.colors!)));
    return average;
  }

  /**
   * Closes these parts at the cut. Each has a colour of its own, and where two reach into each other the later one
   * shows: only those beside each other are counted and closed at once.
   */
  private _close(through: readonly number[], data: Float32Array): void {
    for (const { counts } of this._drawn) for (const pair of counts.values()) for (const each of pair) each.visible = false;
    for (const { caps } of this._layers) for (const cap of caps) cap.visible = false;
    this._lid.visible = false;
    if (!through.length) return;
    const { meshes } = this._model!;
    const { scale, up, min, max } = this._placement!;
    const { radius } = sphereOf(this._placement!);
    const boxes = new Float64Array(through.length * 4);
    through.forEach((part, i) => boxes.set(flatBox(meshes[part]!, scale, up), i * 4));
    // Few parts are closed in the order of the file, as many layers as that takes.
    const layers = layersOf(boxes, radius * 1e-5, meshes.length < MERGE_FROM ? Infinity : undefined);
    through.forEach((part, i) => { data[part * TEXELS * 4 + 6] = layers[i]!; });
    const last = layers.reduce((a, b) => Math.max(a, b));
    while (this._layers.length < last) this._layers.push(this._makeLayer(this._layers.length + 1));

    const key = [scale, up, ...min, ...max].join();
    if (this._capped !== key) {
      this._capped = key;
      // A hair larger than the part, whose edge would otherwise be the edge of the cap.
      const made = [false, true].map((seeThrough) => capsOf(meshes, seeThrough, scale, up, radius * 2e-6));
      this._layers[0]!.caps.forEach((cap) => cap.geometry.dispose());
      for (const { caps } of this._layers) caps.forEach((cap, i) => { cap.geometry = made[i]!; });
    }
    this._lid.visible = last > 1;
    // Larger than the model, whose edge would otherwise be the edge of the lid.
    this._lid.scale.set((max[0] - min[0]) * 1.01 || 1, (max[1] - min[1]) * 1.01 || 1, 1);
    this._lid.position.set((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, this._below.constant);
    for (const { caps } of this._layers) caps[0]!.material.depthWrite = last === 1;
    for (const part of through) {
      const cap = this._layers[data[part * TEXELS * 4 + 6]! - 1]!.caps[meshes[part]!.opacity === undefined ? 0 : 1]!;
      cap.visible = true;
      cap.position.z = this._below.constant;
    }

    for (const drawn of this._drawn) {
      const { members, starts } = drawn.batch;
      /** The corners from the first to the last part of a layer. */
      const ranges = new Map<number, [number, number]>();
      members.forEach((part, i) => {
        const layer = data[part * TEXELS * 4 + 6]!;
        if (layer) ranges.set(layer, [ranges.get(layer)?.[0] ?? starts[i]!, starts[i + 1]!]);
      });
      for (const [layer, [start, end]] of ranges) {
        let pair = drawn.counts.get(layer);
        if (!pair) {
          // Before the floor, and the ghost after it: a see-through surface does not hide the floor behind it.
          pair = this._layers[layer - 1]!.counters.map((material) => this._add(members.length > 1 ? share(drawn.geometry) : drawn.geometry, material, layer * 2 - 1e9));
          drawn.counts.set(layer, pair);
        }
        for (const each of pair) {
          each.visible = true;
          if (members.length > 1) each.geometry.setDrawRange(start, end - start);
        }
      }
    }
  }

  private _makeLayer(number: number): Layer {
    const uniforms = { parts: this._parts, layer: { value: number } };
    /**
     * Count, in the stencil, the surfaces left behind the cut: more backs than fronts where it goes through the
     * inside. In the list of what is see-through, like the caps, which are drawn right after them.
     */
    const counters = ([[BackSide, IncrementWrapStencilOp], [FrontSide, DecrementWrapStencilOp]] as const).map(([side, op]) =>
      byPart(
        new MeshBasicMaterial({
          side,
          colorWrite: false,
          depthWrite: false,
          depthTest: false,
          transparent: true,
          clippingPlanes: [this._below],
          stencilWrite: true,
          stencilFunc: AlwaysStencilFunc,
          stencilZPass: op,
          stencilWriteMask: COUNT,
        }),
        'count',
        uniforms,
      ),
    );
    const caps = [true, false].map((solid) => {
      const material = new MeshLambertMaterial({
        transparent: true,
        depthWrite: false,
        stencilWrite: true,
        stencilRef: CLOSED,
        stencilFuncMask: COUNT,
        stencilWriteMask: CLOSED,
        stencilFunc: NotEqualStencilFunc,
        stencilZPass: solid ? ReplaceStencilOp : KeepStencilOp,
      });
      const cap = new Mesh(this._layers[0]?.caps[solid ? 0 : 1]!.geometry ?? new BufferGeometry(), byPart(material, 'cap', uniforms));
      cap.renderOrder = number * 2 + (solid ? 1 : 1.5) - 1e9;
      cap.frustumCulled = cap.visible = false;
      this._scene.add(cap);
      return cap;
    });
    // The next layer counts from none.
    const recount = (): void => {
      this._renderer.state.buffers.stencil.setMask(COUNT);
      this._gl.clear(this._gl.STENCIL_BUFFER_BIT);
    };
    caps[0]!.onAfterRender = () => { if (!caps[1]!.visible) recount(); };
    caps[1]!.onAfterRender = recount;
    return { counters, caps };
  }

  /** The nearest mesh at a point of the view (-1 to 1 each way, y up), as it was last drawn. */
  pick(x: number, y: number): { mesh: ParsedMesh; point: Triple } | null {
    if (!this._model) return null;
    // What is not built yet counts too: it is drawn there.
    const caster = new Raycaster();
    caster.setFromCamera(new Vector2(x, y), this._camera);
    const { meshes } = this._model;
    const probe = this._probe;
    probe.matrixWorld.copy(this._group.matrixWorld);
    const ray = new Ray().copy(caster.ray).applyMatrix4(probe.matrixWorld.clone().invert());
    // Only the parts whose box the line goes through, the nearest box first.
    const boxes: Array<{ part: number; near: number; geometry: BufferGeometry; start: number; end: number }> = [];
    for (const { batch: { members, starts }, geometry } of this._drawn) {
      members.forEach((part, i) => {
        const near = enters(ray, meshes[part]!);
        if (near !== null) boxes.push({ part, near, geometry, start: starts[i]!, end: starts[i + 1]! });
      });
    }
    boxes.sort((a, b) => a.near - b.near || a.part - b.part);
    // From the unit of the file to that of the view.
    const scale = this._group.matrixWorld.getMaxScaleOnAxis();
    let found: { part: number; hit: Intersection } | null = null;
    for (const { part, near, geometry, start, end } of boxes) {
      if (found && near * scale > found.hit.distance * (1 + 1e-6)) break;
      probe.geometry = geometry;
      geometry.setDrawRange(start, end - start);
      const hits: Intersection[] = [];
      probe.raycast(caster, hits);
      geometry.setDrawRange(0, Infinity);
      for (const hit of hits) if (!found || hit.distance < found.hit.distance || (hit.distance === found.hit.distance && part < found.part)) found = { part, hit };
    }
    return found && { mesh: meshes[found.part]!, point: found.hit.point.toArray() as Triple };
  }

  setSize(width: number, height: number, ratio: number): void {
    this._renderer.setPixelRatio(ratio);
    this._renderer.setSize(width, height, false);
    this._floor.material.uniforms['wide']!.value = Math.max(1, ratio);
    this._camera.aspect = width / height;
  }

  /** Sets which lines the floor shows, by the size of a cell at the middle of the part in a view this tall. */
  private _rule(state: CameraState, height: number): void {
    if (!this._placement) return;
    const { center, radius } = sphereOf(this._placement);
    const { back } = axes(state);
    const depth = eye(state).reduce((sum, v, i) => sum + (v - center[i]!) * back[i]!, 0);
    const pixels = (this._cell * height) / (2 * Math.max(depth, radius / 1000) * Math.tan(state.fov / 2));
    this._floor.material.uniforms['fine']!.value = MathUtils.smoothstep(pixels, ...LINES);
  }

  render(state: CameraState, lines: readonly [CameraState, number] = [state, this._renderer.getSize(new Vector2()).y]): void {
    if (this._stale) this._dress();
    if (this._floor.visible && this._model) {
      this._rule(...lines);
      if (!this._wireframe) {
        this._shadow.cut(this._cut === null || !this._placement ? null : this._cut - this._placement.min[2]);
        this._shadow.make(this._renderer, this._camera, this._drawn.map(({ geometry }) => geometry), this._group.matrix);
      }
    }
    const camera = this._camera;
    const { back, right, up } = axes(state);
    const [b, r, u] = [new Vector3(...back), new Vector3(...right), new Vector3(...up)];
    camera.position.set(...eye(state));
    camera.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(r, u, b));
    if (this._placement) {
      const { center, radius } = sphereOf(this._placement);
      const reach = radius * 3;
      const depth = b.dot(camera.position.clone().sub(new Vector3(...center)));
      camera.near = Math.max(depth - reach, state.distance / 100, radius / 1000);
      camera.far = Math.max(depth + reach, camera.near * 2);
    }
    camera.fov = (state.fov * 180) / Math.PI;
    camera.updateProjectionMatrix();
    // The light goes with the camera, above its left shoulder, so no side of the part is ever black.
    this._light.position.copy(b).addScaledVector(r, -0.45).addScaledVector(u, 0.65);
    this._renderer.render(this._scene, camera);
  }

  /**
   * A copy of the view at another size, over these colours, or null when the browser cannot draw one that large.
   * Drawn, read and put back (as seen from `now`) in one task: the page never shows it, and the drawing buffer
   * need not be kept. The floor has the lines of the view at `seen`, or its own where there is no view.
   */
  picture(state: CameraState, width: number, height: number, behind: readonly string[], now: CameraState, seen: CameraState | null): HTMLCanvasElement | null {
    const size = this._renderer.getSize(new Vector2());
    const ratio = this._renderer.getPixelRatio();
    const { aspect } = this._camera;
    const copy = this.canvas.ownerDocument.createElement('canvas');
    copy.width = width;
    copy.height = height;
    const ctx = copy.getContext('2d');
    try {
      this.setSize(width, height, 1);
      // Lines as wide as in the view, for a picture of its size.
      this._floor.material.uniforms['wide']!.value = Math.max(1, Math.min(ratio, height / size.y));
      if (!ctx || this._gl.drawingBufferWidth !== width || this._gl.drawingBufferHeight !== height) return null;
      this.render(state, seen ? [seen, size.y] : undefined);
      for (const color of behind) {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, width, height);
      }
      ctx.drawImage(this.canvas, 0, 0);
      return copy;
    } finally {
      this.setSize(size.x, size.y, ratio);
      this._camera.aspect = aspect;
      this.render(now);
    }
  }

  get lost(): boolean {
    return this._gl.isContextLost();
  }

  /** What the model has on the graphics card. */
  private _freeBuffers(): void {
    for (const { mesh, geometry, surface, counts } of this._drawn) {
      for (const each of new Set([mesh.geometry, geometry, surface, ...[...counts.values()].flat().map((count) => count.geometry)])) each.dispose();
    }
    // One geometry for all layers.
    for (const cap of this._layers[0]?.caps ?? []) cap.geometry.dispose();
    this._parts.value?.dispose();
  }

  private _clear(): void {
    this._freeBuffers();
    for (const { caps } of this._layers) for (const cap of caps) cap.visible = false;
    this._lid.visible = false;
    this._capped = '';
    this._parts.value = null;
    this._drawn = [];
    this._model = null;
    this._averages.clear();
    this._probe.geometry = new BufferGeometry();
    this._group.clear();
  }

  /**
   * Frees the model and gives the context back: a page only has about sixteen. The last few are kept a moment for
   * the next views, because WebKit counts a context that was given back until its garbage collector runs, and
   * would take that of a view still on the page. The canvas belongs to the scene from here on.
   */
  close(): void {
    const { ownerDocument } = this.canvas;
    let spares = ModelScene._spares.get(ownerDocument);
    if (!spares) ModelScene._spares.set(ownerDocument, (spares = []));
    if (this.lost || spares.length >= MAX_SPARES) {
      this._dispose();
      return;
    }
    this._onLost = this._onRestored = () => {};
    this._selection = new Set();
    this._cut = null;
    this._given = null;
    this.setModel(null);
    this.setPlacement(null, 0);
    this._shadow.free();
    // The drawing buffer too, and the picture in it.
    this.setSize(1, 1, 1);
    const spare: Spare = {
      scene: this,
      timer: setTimeout(() => {
        spares.splice(spares.indexOf(spare), 1);
        this._dispose();
      }, SPARE_MS),
    };
    spares.push(spare);
  }

  /** The canvas cannot be used again. */
  private _dispose(): void {
    this._stop();
    this._clear();
    const caps = this._layers.flatMap(({ counters, caps }) => [...counters, ...caps.map((cap) => cap.material)]);
    for (const material of [this._wires, this._ghost, this._ghostWires, this._fronts, this._lid.material, this._probe.material, ...this._solids.values(), ...caps]) material.dispose();
    this._square.dispose();
    this._shadow.dispose();
    this._floor.material.dispose();
    this._renderer.dispose();
    if (!this.lost) this._gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
