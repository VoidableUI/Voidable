// SPDX-License-Identifier: MIT
//
// Everything that touches three.js and the GPU. Imported when the first model is shown. It draws when told
// to and never schedules a frame itself.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { axes, eye, type CameraState } from './camera.js';
import { ModelError } from './format.js';
import { plateOf, sphereOf, type ParsedModel, type Placement, type Triple, type VoidModelMesh } from './mesh.js';
import type { ModelColors, Rgba } from './theme.js';

const paint = (color: Color, [r, g, b]: Rgba): Color => color.setRGB(r, g, b, SRGBColorSpace);

export class ModelScene {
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
  /** Each mesh with its own material and what it was made from. */
  private _parts: Array<{ mesh: Mesh; solid: MeshLambertMaterial; from: VoidModelMesh & { index: number } }> = [];
  private _selection: ReadonlySet<string> = new Set();
  private _placement: Placement | null = null;
  private _wireframe = false;

  constructor(
    readonly canvas: HTMLCanvasElement,
    onLost: () => void,
    onRestored: () => void,
  ) {
    // Asked for here rather than by three.js, which writes to the console when there is none.
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, depth: true });
    if (!gl) throw new ModelError('WEBGL_UNAVAILABLE', 'WebGL 2 is not available.');
    this._gl = gl;
    this._renderer = new WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
    this._renderer.setClearColor(0x000000, 0);
    canvas.addEventListener('webglcontextlost', onLost);
    // After three.js's own listener, which sets the context up again.
    canvas.addEventListener('webglcontextrestored', onRestored);
    this._stop = () => {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    };
    this._model.matrixAutoUpdate = false;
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
    this.setWireframe(this._wireframe);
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

  setColors(colors: ModelColors): void {
    for (const { solid, from } of this._parts) {
      const selected = this._selected(from);
      if (solid.vertexColors !== (!!from.colors && !selected)) {
        solid.vertexColors = !solid.vertexColors;
        solid.needsUpdate = true;
      }
      if (selected) paint(solid.color, colors.selected);
      else if (typeof from.color === 'string') paint(solid.color, colors.own.get(from.color) ?? colors.body);
      else if (from.color) solid.color.setRGB(...from.color);
      else if (from.colors) solid.color.set(0xffffff);
      else paint(solid.color, colors.body);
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
    for (const { mesh, solid, from } of this._parts) mesh.material = !on ? solid : this._selected(from) ? this._selectedWires : this._wires;
  }

  /** The names of the meshes to highlight. Set the colours afterwards. */
  setSelection(names: ReadonlySet<string>): void {
    this._selection = names;
    this.setWireframe(this._wireframe);
  }

  /** The nearest mesh at a point of the view (-1 to 1 each way, y up), as it was last drawn. */
  pick(x: number, y: number): { mesh: VoidModelMesh & { index: number }; point: Triple } | null {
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
  }

  private _clear(): void {
    for (const { mesh, solid } of this._parts) {
      mesh.geometry.dispose();
      solid.dispose();
    }
    this._parts = [];
    this._model.clear();
  }

  /** Frees the memory and gives the context back: a page only has about sixteen. The canvas cannot be used again. */
  dispose(): void {
    this._stop();
    this._clear();
    this._wires.dispose();
    this._selectedWires.dispose();
    for (const object of [this._grid, this._plate]) {
      object.geometry.dispose();
      object.material.dispose();
    }
    this._renderer.dispose();
    this._gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
