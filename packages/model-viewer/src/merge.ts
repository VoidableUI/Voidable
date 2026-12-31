// SPDX-License-Identifier: MIT
//
// Puts many small meshes into a few large ones, so that the view needs a few draw calls instead of thousands.
// Needs no DOM and no three.js: the workers do it, and the page for what is read or handed over there.
import type { ParsedMesh } from './mesh.js';

/**
 * From this many parts on they are put together. With fewer, a draw call for each costs less than a millisecond of
 * script per frame, and the arrays are used as they are, without a copy.
 */
export const MERGE_FROM = 100;
/** The most vertices in one of solid parts: numbers of two bytes reach them all, and 65535 is not a vertex but the end of a strip. */
const MAX_VERTICES = 65535;

/** What is drawn at once: one part, or many of one kind. The arrays are those of a `VoidModelMesh`. */
export interface Batch {
  positions: Float32Array;
  normals?: Float32Array;
  colors?: Float32Array;
  indices?: Uint32Array | Uint16Array;
  /** The part each vertex belongs to, as its place in the model's `meshes`. Absent: there is only one. */
  parts?: Uint16Array;
  /** Those of `members` that have no normals although the others do: they are drawn with flat facets. */
  flat?: number[];
  /** The parts in here, by their place in the model's `meshes`, and in that order. */
  members: number[];
  /** The first corner of each, and the end of the last. */
  starts: number[];
}

/** The vertices one part uses: a stretch of its arrays, or, when that has many others in it, a list. */
interface Used {
  part: number;
  first: number;
  size: number;
  corners: number;
  list?: Uint32Array;
}

const cornersOf = ({ indices, positions }: ParsedMesh): number => Math.floor(indices ? indices.length / 3 : positions.length / 9) * 3;

function usedBy(mesh: ParsedMesh, part: number): Used {
  const { indices } = mesh;
  const corners = cornersOf(mesh);
  if (!indices) return { part, first: 0, size: corners, corners };
  let [first, last] = [Infinity, 0];
  for (let i = 0; i < corners; i++) {
    const vertex = indices[i]!;
    if (vertex < first) first = vertex;
    if (vertex > last) last = vertex;
  }
  const size = last - first + 1;
  if (size <= corners) return { part, first, size, corners };
  // Parts can share one long list of vertices: a copy of all of it for each would not end.
  const list = new Uint32Array(new Set(indices.subarray(0, corners))).sort();
  return { part, first, size: list.length, corners, list };
}

const alone = (mesh: ParsedMesh, part: number): Batch => {
  const { positions, normals, colors, indices } = mesh;
  return { positions, normals, colors, indices, members: [part], starts: [0, cornersOf(mesh)] };
};

/** Puts these parts into one. Each keeps a view of its own vertices, so that nothing is there twice. */
function join(meshes: ParsedMesh[], used: readonly Used[]): Batch {
  const some = (what: 'normals' | 'colors' | 'indices'): boolean => used.some(({ part }) => !!meshes[part]![what]);
  const [vertices, corners] = used.reduce(([v, c], { size, corners }) => [v + size, c + corners], [0, 0]);
  const positions = new Float32Array(vertices * 3);
  const normals = some('normals') ? new Float32Array(vertices * 3) : undefined;
  const colors = some('colors') ? new Float32Array(vertices * 3) : undefined;
  const indices = some('indices') ? new (vertices > MAX_VERTICES ? Uint32Array : Uint16Array)(corners) : undefined;
  const parts = new Uint16Array(vertices);
  const starts = [0];
  const flat = normals && used.map(({ part }) => part).filter((part) => !meshes[part]!.normals);
  let [vertex, corner] = [0, 0];
  for (const { part, first, size, corners: count, list } of used) {
    const mesh = meshes[part]!;
    const put = (from: Float32Array, to: Float32Array): void => {
      if (!list) to.set(from.subarray(first * 3, (first + size) * 3), vertex * 3);
      else for (let i = 0; i < size; i++) for (let c = 0; c < 3; c++) to[(vertex + i) * 3 + c] = from[list[i]! * 3 + c]!;
    };
    put(mesh.positions, positions);
    if (mesh.normals) put(mesh.normals, normals!);
    if (mesh.colors) put(mesh.colors, colors!);
    if (indices) {
      const places = list && new Map(Array.from(list, (from, to) => [from, to]));
      for (let i = 0; i < count; i++) {
        const from = mesh.indices ? mesh.indices[i]! : i;
        indices[corner + i] = vertex + (places ? places.get(from)! : from - first);
      }
    }
    parts.fill(part, vertex, vertex + size);
    const { normals: own, indices: _, ...rest } = mesh;
    const [from, to] = [vertex * 3, (vertex + size) * 3];
    meshes[part] = { ...rest, positions: positions.subarray(from, to), colors: mesh.colors && colors!.subarray(from, to) };
    // An MTL, which is read after an OBJ, can have these put together again: they need their normals then.
    if (own && mesh.material !== undefined) meshes[part]!.normals = normals!.subarray(from, to);
    starts.push((corner += count));
    vertex += size;
  }
  return { positions, normals, colors, indices, parts, flat: flat?.length ? flat : undefined, members: used.map(({ part }) => part), starts };
}

/**
 * What to draw for these meshes. From `MERGE_FROM` on those of one kind are put together, and their entries in `meshes`
 * replaced by ones without `indices`, and without `normals` unless a material can still change how they are drawn.
 * Colours are not part of the kind: the view looks them up.
 */
export function batchesOf(meshes: ParsedMesh[], from = MERGE_FROM): Batch[] {
  if (meshes.length < from) return meshes.map(alone);
  const batches: Batch[] = [];
  const open = new Map<string, { used: Used[]; vertices: number }>();
  const close = (kind: string): void => {
    const used = open.get(kind)?.used;
    open.delete(kind);
    if (used) batches.push(used.length > 1 ? join(meshes, used) : alone(meshes[used[0]!.part]!, used[0]!.part));
  };
  for (let part = 0; part < meshes.length; part++) {
    const mesh = meshes[part]!;
    // See-through parts are drawn from the back to the front, across all of them: they are in one, whatever they have.
    const seeThrough = mesh.opacity !== undefined;
    const kind = seeThrough ? `see-through,${!!mesh.open}` : [!!mesh.open, !!mesh.normals, !!mesh.colors, !!mesh.indices].join();
    const used = usedBy(mesh, part);
    if (used.size > MAX_VERTICES && !seeThrough) {
      batches.push(alone(mesh, part));
      continue;
    }
    let waiting = open.get(kind);
    if (waiting && waiting.vertices + used.size > MAX_VERTICES && !seeThrough) {
      close(kind);
      waiting = undefined;
    }
    if (!waiting) open.set(kind, (waiting = { used: [], vertices: 0 }));
    waiting.used.push(used);
    waiting.vertices += used.size;
  }
  for (const kind of [...open.keys()]) close(kind);
  // In the order of the file, which decides between surfaces at the same depth.
  return batches.sort((a, b) => a.members[0]! - b.members[0]!);
}
