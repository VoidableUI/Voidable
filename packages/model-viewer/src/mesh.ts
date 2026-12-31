// SPDX-License-Identifier: MIT
//
// What every format is read into: plain arrays, which a worker can hand over without copying.
import { ModelError, type VoidModelUnit } from './format.js';
import { batchesOf, type Batch } from './merge.js';

export type Triple = [number, number, number];

/** Triangles that belong together: one body, or one colour of it. */
export interface VoidModelMesh {
  /** Three coordinates for each vertex. */
  positions: Float32Array;
  /** Three for each vertex. Absent: the mesh is drawn with flat facets. */
  normals?: Float32Array;
  /** Three vertices for each triangle. Absent: every three vertices are one. */
  indices?: Uint32Array | Uint16Array;
  /** A CSS colour, or linear RGB from 0 to 1. Absent: the theme's. */
  color?: string | Triple;
  /** Linear RGB from 0 to 1 for each vertex. */
  colors?: Float32Array;
  opacity?: number;
  /** Not a closed body, such as the strands of a print: where `built-height` cuts it, its inside shows. */
  open?: boolean;
  /** What `void-select` and `selection` call it. Several meshes can share a name. */
  name?: string;
  /** An OBJ's material name, looked up in its MTL. */
  material?: string;
}

/** What every format is read into, and what `model` takes. The arrays are used as they are; those of 100 meshes or more are copied into a few large ones to draw. */
export interface VoidModelMeshData {
  meshes: VoidModelMesh[];
  /** The unit of the coordinates. Absent: the element's `units`. */
  units?: VoidModelUnit;
  /** The axis of the coordinates that points up. Absent: the element's `up`. */
  up?: UpAxis;
  /** What the file holds and the meshes lack, one text for each problem. The view then says that it is not complete. */
  warnings?: readonly string[];
  /** For a print: the height of each layer's top above the lowest point, in `units`. `void-load` reports them in millimetres. */
  layers?: readonly number[];
}

/**
 * The most parts of a model. Each has a name, a colour and a place in lists that a click, a selection and a theme go
 * through, and a small file can name millions of them. Two bytes also count them all.
 */
export const MAX_PARTS = 50_000;
/** Refuses a model with more parts than that, before anything is made of them. */
export function limitParts(count: number): void {
  if (count > MAX_PARTS) throw new ModelError('TOO_LARGE', `The model has more than ${MAX_PARTS} parts.`);
}

export type Bounds = { min: Triple; max: Triple };
/** Of data whose reader knows them: they are not looked for again. */
const measured = new WeakMap<VoidModelMeshData, { bounds: readonly Bounds[]; part?: Bounds }>();
/** `bounds` has one for each mesh; `part` is what the size is taken from, when that is not all of them. */
export function withBounds<T extends VoidModelMeshData>(data: T, bounds: readonly Bounds[], part?: Bounds): T {
  measured.set(data, { bounds, part });
  return data;
}
/** Of data that a worker has measured and put together. */
const ready = new WeakMap<VoidModelMeshData, ParsedModel>();
/** The data of a model that `measure` returns as it is. */
export function dataOf(model: ParsedModel): VoidModelMeshData {
  const { meshes, units, up, warnings, layers } = model;
  const data: VoidModelMeshData = { meshes, units, up, warnings, layers };
  ready.set(data, model);
  return data;
}
/** After a change to the meshes that decides which are drawn together: `measure` goes through them again. */
export const changed = (data: VoidModelMeshData): void => void ready.delete(data);

/** A mesh with its place in the data and its own bounds, in the file's unit and axes. */
export type ParsedMesh = VoidModelMesh & { index: number; min: Triple; max: Triple };

/** Mesh data that was checked and measured. */
export interface ParsedModel {
  /** Those that have triangles. Where many are drawn at once, `normals` and `indices` are only in `batches`. */
  meshes: ParsedMesh[];
  /** What to draw: every mesh is in one of them. */
  batches: Batch[];
  units?: VoidModelUnit;
  up?: UpAxis;
  /** What is missing. Empty: nothing that is known. */
  warnings: readonly string[];
  /** The top of each layer above the lowest point, in the file's unit. Empty: the file has none. */
  layers: readonly number[];
  triangles: number;
  /** Bounds in the file's own unit and axes. */
  min: Triple;
  max: Triple;
  /** The bounds the size is taken from: without what a print has beside the part. */
  part: Bounds;
}

const isArray = (value: unknown, ...types: string[]): boolean => types.includes(Object.prototype.toString.call(value).slice(8, -1));

export const isMeshData = (value: unknown): value is VoidModelMeshData => Array.isArray((value as VoidModelMeshData | null)?.meshes);

function boundsOf(positions: Float32Array): Bounds {
  let ax = Infinity, ay = Infinity, az = Infinity;
  let bx = -Infinity, by = -Infinity, bz = -Infinity;
  for (let i = 0; i + 2 < positions.length; i += 3) {
    const x = positions[i]!;
    const y = positions[i + 1]!;
    const z = positions[i + 2]!;
    if (x < ax) ax = x;
    if (x > bx) bx = x;
    if (y < ay) ay = y;
    if (y > by) by = y;
    if (z < az) az = z;
    if (z > bz) bz = z;
  }
  return { min: [ax, ay, az], max: [bx, by, bz] };
}

/**
 * Checks, counts and measures the meshes, and puts many small ones together. With `own`, nobody else needs the data:
 * it is emptied, so that no more than one batch is in memory twice.
 */
export function measure(data: VoidModelMeshData, own = false): ParsedModel {
  const known = ready.get(data);
  if (known) return known;
  const refuse = (what: string): never => {
    throw new ModelError('PARSE_FAILED', what);
  };
  if (!isMeshData(data)) refuse('The model has no `meshes`.');
  limitParts(data.meshes.length);
  const min: Triple = [Infinity, Infinity, Infinity];
  const max: Triple = [-Infinity, -Infinity, -Infinity];
  const seen = new Map<Float32Array, Bounds>();
  const { bounds, part = { min, max } } = measured.get(data) ?? {};
  const meshes: ParsedModel['meshes'] = [];
  let triangles = 0;
  data.meshes.forEach((mesh, index) => {
    const { positions, normals, colors, indices } = mesh;
    if (!isArray(positions, 'Float32Array')) refuse(`Mesh ${index}: \`positions\` is not a Float32Array.`);
    if (indices && !isArray(indices, 'Uint32Array', 'Uint16Array')) refuse(`Mesh ${index}: \`indices\` is not a Uint32Array or Uint16Array.`);
    for (const each of [normals, colors]) if (each && each.length !== positions.length) refuse(`Mesh ${index}: \`normals\` and \`colors\` are as long as \`positions\`.`);
    const count = Math.floor(indices ? indices.length / 3 : positions.length / 9);
    if (!count) return;
    if (indices && !bounds) {
      const vertices = positions.length / 3;
      for (let i = 0; i < indices.length; i++) if (indices[i]! >= vertices) refuse(`Mesh ${index}: \`indices\` names vertex ${indices[i]} of ${vertices}.`);
    }
    triangles += count;
    let box = seen.get(positions);
    if (!box) {
      box = bounds?.[index] ?? boundsOf(positions);
      seen.set(positions, box);
      for (let i = 0; i < 3; i++) {
        min[i] = Math.min(min[i]!, box.min[i]!);
        max[i] = Math.max(max[i]!, box.max[i]!);
      }
    }
    meshes.push({ ...mesh, index, ...box });
  });
  if (!triangles) throw new ModelError('EMPTY_MODEL', 'The model has no triangles.');
  if (![...min, ...max].every(Number.isFinite)) refuse('The model has coordinates that are not numbers.');
  seen.clear();
  if (own) data.meshes = [];
  return { batches: batchesOf(meshes), meshes, units: data.units, up: data.up, warnings: data.warnings ?? [], layers: data.layers ?? [], triangles, min, max, part };
}

/** Every buffer of the model once, to transfer rather than copy. */
export function buffersOf({ batches }: ParsedModel): ArrayBuffer[] {
  const buffers = new Set<ArrayBuffer>();
  for (const { positions, normals, colors, indices, parts } of batches) {
    for (const array of [positions, normals, colors, indices, parts]) if (array) buffers.add(array.buffer as ArrayBuffer);
  }
  return [...buffers];
}

/** Which axis of the file points up. The view itself is always Z-up. */
export type UpAxis = 'z' | 'y';

/** Where the model stands in the view, in millimetres. */
export interface Placement {
  scale: number;
  up: UpAxis;
  min: Triple;
  max: Triple;
}

/** Bounds in the view: scaled to millimetres and, for a Y-up file, turned a quarter around X. */
export function place(model: ParsedModel, scale: number, up: UpAxis): Placement {
  const [ax, ay, az] = model.min.map((v) => v * scale) as Triple;
  const [bx, by, bz] = model.max.map((v) => v * scale) as Triple;
  return up === 'y' ? { scale, up, min: [ax, -bz, ay], max: [bx, -az, by] } : { scale, up, min: [ax, ay, az], max: [bx, by, bz] };
}

/** A point of the view in the axes of the file, still in millimetres. */
export const toFile = ([x, y, z]: Readonly<Triple>, up: UpAxis): Triple => (up === 'y' ? [x, z, -y] : [x, y, z]);
/** And back. */
export const toView = ([x, y, z]: Readonly<Triple>, up: UpAxis): Triple => (up === 'y' ? [x, -z, y] : [x, y, z]);

/** The smallest sphere around the bounds: what the camera frames. */
export function sphereOf({ min, max }: Pick<Placement, 'min' | 'max'>): { center: Triple; radius: number } {
  const half = [0, 1, 2].map((i) => (max[i]! - min[i]!) / 2) as Triple;
  return { center: [min[0] + half[0], min[1] + half[1], min[2] + half[2]], radius: Math.hypot(...half) || 1 };
}

/** The plate under the part: whole cells of the file's own grid, with a margin around the part. */
export function plateOf({ min, max }: Pick<Placement, 'min' | 'max'>, cell: number): { x0: number; x1: number; y0: number; y1: number; cell: number } {
  const longest = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  // More lines than this read as a grey surface: a larger part gets cells ten times the size.
  while (longest / cell > 100) cell *= 10;
  const margin = Math.max(cell, longest * 0.15);
  const [low, high] = [(v: number) => Math.floor((v - margin) / cell) * cell, (v: number) => Math.ceil((v + margin) / cell) * cell];
  return { x0: low(min[0]), x1: high(max[0]), y0: low(min[1]), y1: high(max[1]), cell };
}
