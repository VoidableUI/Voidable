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
  DecrementWrapStencilOp,
  DirectionalLight,
  DoubleSide,
  FrontSide,
  Group,
  HemisphereLight,
  IncrementWrapStencilOp,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NotEqualStencilFunc,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Raycaster,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
} from 'three';
import { axes, eye, type CameraState } from './camera.js';
import { ModelError } from './format.js';
import { plateOf, sphereOf, type ParsedMesh, type ParsedModel, type Placement, type Triple, type VoidModelMesh } from './mesh.js';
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
 * The surface that is not built yet: one colour, fainter where it faces the camera and stronger where it turns
 * away, so that edges and curves show without light. With one colour, the triangles blend to the same picture in
 * any order: nothing is sorted, and one pass is enough.
 */
const ghostSurface = (below: Plane[]): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: { color: { value: new Color() }, opacity: { value: 1 } },
    vertexShader: `
      #include <clipping_planes_pars_vertex>
      varying vec3 vView;
      void main() {
        #include <begin_vertex>
        #include <project_vertex>
        #include <clipping_planes_vertex>
        vView = -mvPosition.xyz;
      }`,
    fragmentShader: `
      uniform vec3 color;
      uniform float opacity;
      varying vec3 vView;
      #include <clipping_planes_pars_fragment>
      void main() {
        #include <clipping_planes_fragment>
        vec3 across = cross(dFdx(vView), dFdy(vView));
        float facing = abs(dot(across, normalize(vView))) / max(length(across), 1e-20);
        gl_FragColor = vec4(color, opacity * mix(2.0, 0.6, facing));
        #include <colorspace_fragment>
      }`,
    clipping: true,
    clippingPlanes: below,
    side: DoubleSide,
    forceSinglePass: true,
    transparent: true,
    depthWrite: false,
  });

/** One mesh of the model, with its own material and what it was made from. */
interface Part {
  mesh: Mesh<BufferGeometry, Material>;
  solid: MeshLambertMaterial;
  from: ParsedMesh;
  /** What only a view with `built-height` draws, made when it first does. */
  cut?: { ghost: Mesh<BufferGeometry, Material>; front?: Mesh; count: Mesh[]; cap?: Mesh<PlaneGeometry, MeshLambertMaterial>; average?: Color };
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
  private readonly _model = new Group();
  // Both sides, so that a click finds what a line is drawn for.
  private readonly _wires = new MeshBasicMaterial({ wireframe: true, side: DoubleSide });
  private readonly _selectedWires = new MeshBasicMaterial({ wireframe: true, side: DoubleSide });
  private readonly _grid = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ transparent: true, depthWrite: false }));
  private readonly _plate = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide }));
  /** Keep what is below and above the built height; both in the view, where z is up. */
  private readonly _below = new Plane(new Vector3(0, 0, -1));
  private readonly _above = new Plane(new Vector3(0, 0, 1));
  /** Keeps a flat top at the height itself, for open meshes: no cap takes its place. */
  private readonly _belowOpen = new Plane(new Vector3(0, 0, -1));
  /** A ghost as surfaces and as lines, and those of the selected meshes. */
  private readonly _ghosts = [0, 1].map(() => ({
    surface: ghostSurface([this._above]),
    wires: new MeshBasicMaterial({ wireframe: true, side: DoubleSide, transparent: true, depthWrite: false, clippingPlanes: [this._above] }),
  }));
  /**
   * Count, in the stencil, the surfaces left behind the cut: more backs than fronts where it goes through the
   * inside. In the list of what is see-through, like the cap, which is drawn right after them.
   */
  private readonly _counters = ([[BackSide, IncrementWrapStencilOp], [FrontSide, DecrementWrapStencilOp]] as const).map(
    ([side, op]) =>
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
      }),
  );
  /** Finds the front of an open mesh's ghost, whose many strands behind each other would add up to a solid. */
  private readonly _fronts = ghostSurface([this._above]);
  private _parts: Part[] = [];
  /**
   * The materials of the model before, until the next is drawn. three.js drops a shader with its last material, and
   * would compile the same one again for every revision of a design.
   */
  private _retired: Material[] = [];
  /** Where the model is cut, as a height in the view. Null: it is not. */
  private _cut: number | null = null;
  private _colors: ModelColors | null = null;
  /** The application's colours, by the name of the mesh. */
  private _given: Readonly<Record<string, string>> | null = null;
  private _selection: ReadonlySet<string> = new Set();
  private _placement: Placement | null = null;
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
    const lost = () => this._onLost();
    const restored = () => this._onRestored();
    canvas.addEventListener('webglcontextlost', lost);
    // After three.js's own listener, which sets the context up again.
    canvas.addEventListener('webglcontextrestored', restored);
    this._stop = () => {
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
    };
    this._model.matrixAutoUpdate = false;
    this._fronts.colorWrite = false;
    this._fronts.depthWrite = true;
    this._plate.renderOrder = 1;
    this._grid.renderOrder = 2;
    const sky = new HemisphereLight(0xffffff, 0x8a8a8a, 1.5);
    sky.position.set(0, 0, 1);
    this._scene.add(this._model, this._plate, this._grid, sky, this._light);
  }

  private readonly _stop: () => void;

  setModel(model: ParsedModel | null): void {
    this._clear();
    for (const part of model?.meshes ?? []) {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(part.positions, 3));
      if (part.normals) geometry.setAttribute('normal', new BufferAttribute(part.normals, 3));
      if (part.colors) geometry.setAttribute('color', new BufferAttribute(part.colors, 3));
      if (part.indices) geometry.setIndex(new BufferAttribute(part.indices, 1));
      // Printed parts are often not watertight: a hole shows the inside, not the page behind.
      const solid = new MeshLambertMaterial({
        side: DoubleSide,
        flatShading: !part.normals,
        vertexColors: !!part.colors,
        opacity: part.opacity ?? 1,
        transparent: part.opacity !== undefined,
      });
      const mesh = new Mesh(geometry, solid);
      // One model fills the view, so there is nothing to cull, and three.js would measure it again to try.
      mesh.frustumCulled = false;
      this._model.add(mesh);
      this._parts.push({ mesh, solid, from: part });
    }
    this._dress();
  }

  /** Places the model and draws the plate under it; `cell` is the grid's in millimetres, 0 for no grid. */
  setPlacement(placement: Placement | null, cell: number): void {
    this._placement = placement;
    this._grid.visible = this._plate.visible = !!placement && cell > 0;
    if (!placement) return;
    const { scale, up, min } = placement;
    this._model.matrix.makeScale(scale, scale, scale);
    if (up === 'y') this._model.matrix.premultiply(new Matrix4().makeRotationX(Math.PI / 2));
    this._model.matrixWorldNeedsUpdate = true;
    if (!(cell > 0)) return;
    const { x0, x1, y0, y1, cell: step } = plateOf(placement, cell);
    // A hair below the part, whose flat bottom would otherwise flicker with it.
    const z = min[2] - sphereOf(placement).radius * 0.002;
    const points: number[] = [];
    const lines = (from: number, to: number): number[] => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);
    for (const x of lines(x0, x1)) points.push(x, y0, z, x, y1, z);
    for (const y of lines(y0, y1)) points.push(x0, y, z, x1, y, z);
    this._grid.geometry.dispose();
    this._grid.geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
    this._grid.frustumCulled = false;
    this._plate.scale.set(x1 - x0, y1 - y0, 1);
    this._plate.position.set((x0 + x1) / 2, (y0 + y1) / 2, z);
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
    this._dress();
  }

  setColors(colors: ModelColors, given = this._given): void {
    this._colors = colors;
    this._given = given;
    for (const part of this._parts) {
      const { solid, from } = part;
      const selected = this._selected(from);
      const name = from.name ?? '';
      const color = given && Object.hasOwn(given, name) ? given[name]! : from.color;
      const own = !!from.colors && !selected && color === from.color;
      if (solid.vertexColors !== own) {
        solid.vertexColors = !solid.vertexColors;
        solid.needsUpdate = true;
      }
      if (selected) paint(solid.color, colors.selected);
      else if (typeof color === 'string') paint(solid.color, colors.own.get(color) ?? colors.body);
      else if (color) solid.color.setRGB(...color);
      else if (from.colors) solid.color.set(0xffffff);
      else paint(solid.color, colors.body);
      if (part.cut?.cap) part.cut.cap.material.color.copy(solid.vertexColors ? (part.cut.average ??= averageOf(from.colors!)) : solid.color);
    }
    for (const [i, { surface, wires }] of this._ghosts.entries()) {
      const [r, g, b] = i ? colors.selected : colors.ghost;
      const color: Rgba = [r, g, b, colors.ghost[3]];
      paint(surface.uniforms['color']!.value, color);
      paint(wires.color, color);
      surface.uniforms['opacity']!.value = wires.opacity = color[3];
    }
    paint(this._wires.color, colors.edge);
    paint(this._selectedWires.color, colors.selected);
    for (const [material, color] of [[this._grid.material, colors.grid], [this._plate.material, colors.plate]] as const) {
      paint(material.color, color);
      material.opacity = color[3];
    }
  }

  private _selected = ({ name }: VoidModelMesh): boolean => !!name && this._selection.has(name);

  setWireframe(on: boolean): void {
    this._wireframe = on;
    this._dress();
  }

  /** Gives every mesh the materials for the wireframe, the selection and the cut, and hides what has nothing to draw. */
  private _dress(): void {
    const cut = this._cut;
    const planes = cut === null ? null : [this._below];
    this._wires.clippingPlanes = this._selectedWires.clippingPlanes = planes;
    let made = false;
    for (const part of this._parts) {
      const { mesh, solid, from } = part;
      const selected = this._selected(from);
      mesh.material = !this._wireframe ? solid : selected ? this._selectedWires : this._wires;
      solid.clippingPlanes = planes && from.open ? [this._belowOpen] : planes;
      mesh.visible = true;
      if (cut === null || !this._placement) {
        if (part.cut) for (const each of [part.cut.ghost, part.cut.front, part.cut.cap, ...part.cut.count]) if (each) each.visible = false;
        continue;
      }
      const { scale, up, min, max } = this._placement;
      const axis = up === 'y' ? 1 : 2;
      const built = cut > from.min[axis] * scale;
      const whole = cut >= from.max[axis] * scale;
      if (!part.cut) {
        part.cut = this._makeCut(part);
        made = true;
      }
      const { ghost, front, count, cap } = part.cut;
      const look = this._ghosts[selected ? 1 : 0]!;
      ghost.material = this._wireframe ? look.wires : look.surface;
      mesh.visible = built;
      ghost.visible = !whole;
      if (front) front.visible = !whole && !this._wireframe;
      if (!cap) continue;
      // Lines have no inside to close.
      cap.visible = built && !whole && !this._wireframe;
      for (const each of count) each.visible = cap.visible;
      // Larger than the model, whose edge would otherwise be the edge of the cap.
      cap.scale.set((max[0] - min[0]) * 1.01 || 1, (max[1] - min[1]) * 1.01 || 1, 1);
      cap.position.set((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, this._below.constant);
    }
    if (made && this._colors) this.setColors(this._colors);
  }

  /** The meshes a cut adds to one of the model. They share its geometry, so nothing goes to the GPU again. */
  private _makeCut({ mesh, solid, from }: Part): NonNullable<Part['cut']> {
    const ghost = new Mesh<BufferGeometry, Material>(mesh.geometry, this._ghosts[0]!.surface);
    ghost.renderOrder = 3;
    ghost.frustumCulled = false;
    this._model.add(ghost);
    if (from.open) {
      const front = new Mesh(mesh.geometry, this._fronts);
      front.renderOrder = 2.5;
      front.frustumCulled = false;
      this._model.add(front);
      return { ghost, front, count: [] };
    }
    const count = this._counters.map((material) => new Mesh(mesh.geometry, material));
    const cap = new Mesh(
      this._plate.geometry,
      new MeshLambertMaterial({
        opacity: solid.opacity,
        transparent: true,
        depthWrite: !solid.transparent,
        stencilWrite: true,
        stencilRef: 0,
        stencilFunc: NotEqualStencilFunc,
      }),
    );
    // Each mesh is counted and closed on its own, because each has its own colour.
    cap.onAfterRender = (renderer) => (renderer as WebGLRenderer).clearStencil();
    // Before the plate, and the ghost after it: a see-through surface does not hide the plate behind it.
    const order = (from.index + 1) * 2;
    for (const each of count) each.renderOrder = order - 1e9;
    cap.renderOrder = order + 1 - 1e9;
    for (const each of [cap, ...count]) each.frustumCulled = false;
    this._model.add(...count);
    this._scene.add(cap);
    return { ghost, count, cap };
  }

  /** The names of the meshes to highlight. Set the colours afterwards. */
  setSelection(names: ReadonlySet<string>): void {
    this._selection = names;
    this._dress();
  }

  /** The nearest mesh at a point of the view (-1 to 1 each way, y up), as it was last drawn. */
  pick(x: number, y: number): { mesh: VoidModelMesh & { index: number }; point: Triple } | null {
    // What is not built yet counts too: it is drawn there.
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(x, y), this._camera);
    const hit = ray.intersectObjects(this._parts.map((part) => part.mesh), false)[0];
    const part = hit && this._parts.find(({ mesh }) => mesh === hit.object);
    return part ? { mesh: part.from, point: hit.point.toArray() as Triple } : null;
  }

  setSize(width: number, height: number, ratio: number): void {
    this._renderer.setPixelRatio(ratio);
    this._renderer.setSize(width, height, false);
    this._camera.aspect = width / height;
  }

  render(state: CameraState): void {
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
    this._retire();
  }

  private _retire(): void {
    for (const material of this._retired.splice(0)) material.dispose();
  }

  /**
   * A copy of the view at another size, over these colours, or null when the browser cannot draw one that large.
   * Drawn, read and put back (as seen from `now`) in one task: the page never shows it, and the drawing buffer
   * need not be kept.
   */
  picture(state: CameraState, width: number, height: number, behind: readonly string[], now: CameraState): HTMLCanvasElement | null {
    const size = this._renderer.getSize(new Vector2());
    const ratio = this._renderer.getPixelRatio();
    const { aspect } = this._camera;
    const copy = this.canvas.ownerDocument.createElement('canvas');
    copy.width = width;
    copy.height = height;
    const ctx = copy.getContext('2d');
    try {
      this.setSize(width, height, 1);
      if (!ctx || this._gl.drawingBufferWidth !== width || this._gl.drawingBufferHeight !== height) return null;
      this.render(state);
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

  private _clear(): void {
    this._retire();
    for (const { mesh, solid, cut } of this._parts) {
      mesh.geometry.dispose();
      this._retired.push(solid);
      if (cut?.cap) this._retired.push(cut.cap.material);
      cut?.cap?.removeFromParent();
    }
    this._parts = [];
    this._model.clear();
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
    this._retire();
    this.setPlacement(null, 0);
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
    this._retire();
    this._wires.dispose();
    this._selectedWires.dispose();
    for (const { surface, wires } of this._ghosts) for (const material of [surface, wires]) material.dispose();
    for (const material of [this._fronts, ...this._counters]) material.dispose();
    for (const object of [this._grid, this._plate]) {
      object.geometry.dispose();
      object.material.dispose();
    }
    this._renderer.dispose();
    if (!this.lost) this._gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
