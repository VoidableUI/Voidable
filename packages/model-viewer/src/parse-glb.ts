// SPDX-License-Identifier: MIT
//
// Binary glTF 2.0, and its JSON form when that holds its buffers. Needs no DOM and no three.js: glb-worker.ts is
// this file and little else. Nothing is ever fetched, and no index of the file is trusted.
import { isBinaryGltf, ModelError } from './format.js';
import { limitParts, type Triple, type VoidModelMesh, type VoidModelMeshData } from './mesh.js';

interface Extensible {
  extensions?: Record<string, unknown>;
}
interface Sparse {
  count: number;
  indices: { bufferView: number; byteOffset?: number; componentType: number };
  values: { bufferView: number; byteOffset?: number };
}
interface Accessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  normalized?: boolean;
  count: number;
  type: string;
  sparse?: Sparse;
}
interface Primitive extends Extensible {
  attributes: Record<string, number>;
  indices?: number;
  material?: number;
  mode?: number;
}
interface GltfMesh {
  name?: string;
  primitives: Primitive[];
  weights?: number[];
}
interface GltfNode extends Extensible {
  name?: string;
  children?: number[];
  mesh?: number;
  skin?: number;
  weights?: number[];
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
}
interface Material {
  name?: string;
  pbrMetallicRoughness?: { baseColorFactor?: number[]; baseColorTexture?: object };
  alphaMode?: string;
}
interface Gltf {
  asset?: { version?: string };
  extensionsRequired?: string[];
  scene?: number;
  scenes?: Array<{ nodes?: number[] }>;
  nodes?: GltfNode[];
  meshes?: GltfMesh[];
  materials?: Material[];
  accessors?: Accessor[];
  bufferViews?: Array<{ buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }>;
  buffers?: Array<{ uri?: string; byteLength: number }>;
}

/** Three rows of four: a point is turned, scaled and mirrored by the first three columns and moved by the last. */
type Matrix = readonly number[];
type Numbers = Float32Array | Uint32Array | Uint16Array | Int16Array | Uint8Array | Int8Array;

const JSON_CHUNK = 0x4e4f534a;
const BINARY_CHUNK = 0x004e4942;
const DRACO = 'KHR_draco_mesh_compression';
/**
 * Extensions a file may require: the first is read, and the others change nothing that is drawn here, because they
 * are about light, reflections and textures.
 */
const READ = /^(KHR_mesh_quantization|KHR_texture_\w+|EXT_texture_\w+|KHR_lights_punctual|KHR_materials_(?!pbrSpecularGlossiness)\w+)$/;
/** Metres to millimetres, and Y up to Z up. */
const ROOT: Matrix = [1000, 0, 0, 0, 0, 0, -1000, 0, 0, 1000, 0, 0];
/**
 * Bytes the triangles may take. A small file can place one large mesh any number of times, and running out of
 * memory would end the page rather than the load.
 */
const MAX_BYTES = 2 ** 30;

const ARRAYS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array } as const;
const WIDTHS: Record<string, number> = { SCALAR: 1, VEC3: 3, VEC4: 4 };

const fail = (message: string): never => {
  throw new ModelError('PARSE_FAILED', message);
};

/** Entry `index` of a list of the file. */
function entry<T>(list: readonly T[] | undefined, index: number, what: string): T {
  return list?.[index] ?? fail(`The file refers to ${what} ${index}, which it does not have.`);
}

/** Whole, not negative and inside `limit`. */
const within = (value: number, limit: number): boolean => Number.isInteger(value) && value >= 0 && value <= limit;

/** The JSON of a file and, for a binary one, the bytes that follow it. */
function open(buffer: ArrayBuffer): { json: Gltf; binary?: Uint8Array } {
  let text: Uint8Array | undefined;
  let binary: Uint8Array | undefined;
  if (isBinaryGltf(buffer)) {
    if (buffer.byteLength < 12) fail('The file is cut short.');
    const view = new DataView(buffer);
    const [version, length] = [view.getUint32(4, true), view.getUint32(8, true)];
    if (version !== 2) fail(`The file is glTF ${version}. Version 2 is read.`);
    if (length > buffer.byteLength) fail(`The file is cut short: it has ${buffer.byteLength} of ${length} bytes.`);
    for (let at = 12; at + 8 <= length; ) {
      const [size, type] = [view.getUint32(at, true), view.getUint32(at + 4, true)];
      at += 8;
      if (size > length - at) fail('A chunk of the file is longer than the file.');
      if (type === JSON_CHUNK) text ??= new Uint8Array(buffer, at, size);
      // Moved to where numbers of four bytes can be read, should the JSON before it have an odd length.
      else if (type === BINARY_CHUNK) binary ??= at % 4 ? new Uint8Array(buffer.slice(at, at + size)) : new Uint8Array(buffer, at, size);
      at += size;
    }
    if (!text) fail('The file has no JSON.');
  }
  let json: Gltf | null;
  try {
    json = JSON.parse(new TextDecoder().decode(text ?? buffer)) as Gltf | null;
  } catch (error) {
    return fail(`The JSON of the file is broken: ${(error as Error).message}`);
  }
  if (!/^2(\.|$)/.test(String(json?.asset?.version))) fail('The file is not glTF 2.0.');
  return { json: json!, binary };
}

function embedded(uri: string): Uint8Array {
  const data = /^data:[^,]*;base64,/i.exec(uri.slice(0, 200));
  if (!data) fail(`The geometry is in ${/^data:/i.test(uri) ? 'a form that is not read here' : `another file, "${uri.slice(0, 80)}"`}. Export the model as GLB, which holds everything in one file.`);
  const text = atob(uri.slice(data![0].length));
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

/** `b` first, then `a`. */
function multiply(a: Matrix, b: Matrix): Matrix {
  const out: number[] = [];
  for (let row = 0; row < 12; row += 4) {
    for (let column = 0; column < 4; column++) {
      out.push(a[row]! * b[column]! + a[row + 1]! * b[column + 4]! + a[row + 2]! * b[column + 8]! + (column === 3 ? a[row + 3]! : 0));
    }
  }
  return out;
}

/** Where a node puts what is in it. */
function placeOf({ matrix: m, translation: t = [0, 0, 0], rotation: q = [0, 0, 0, 1], scale: s = [1, 1, 1] }: GltfNode): Matrix {
  // By columns in the file.
  if (m) return [0, 1, 2].flatMap((row) => [m[row]!, m[row + 4]!, m[row + 8]!, m[row + 12]!]);
  const [x, y, z, w] = q as [number, number, number, number];
  const [sx, sy, sz] = s as Triple;
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y - z * w) * sy, 2 * (x * z + y * w) * sz, t[0]!,
    2 * (x * y + z * w) * sx, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z - x * w) * sz, t[1]!,
    2 * (x * z - y * w) * sx, 2 * (y * z + x * w) * sy, (1 - 2 * (x * x + y * y)) * sz, t[2]!,
  ];
}

/** Moves points in place. */
function move(points: Float32Array, m: Matrix): void {
  const [a, b, c, d, e, f, g, h, i, j, k, l] = m as [number, number, number, number, number, number, number, number, number, number, number, number];
  for (let p = 0; p < points.length; p += 3) {
    const x = points[p]!;
    const y = points[p + 1]!;
    const z = points[p + 2]!;
    points[p] = a * x + b * y + c * z + d;
    points[p + 1] = e * x + f * y + g * z + h;
    points[p + 2] = i * x + j * y + k * z + l;
  }
}

/** What turns normals: they stay upright on a surface that is stretched. Not scaled to length 1. */
function forNormals([a, b, c, , e, f, g, , i, j, k]: Matrix, mirrored: boolean): Matrix {
  const s = mirrored ? -1 : 1;
  return [
    s * (f! * k! - g! * j!), s * (g! * i! - e! * k!), s * (e! * j! - f! * i!), 0,
    s * (c! * j! - b! * k!), s * (a! * k! - c! * i!), s * (b! * i! - a! * j!), 0,
    s * (b! * g! - c! * f!), s * (c! * e! - a! * g!), s * (a! * f! - b! * e!), 0,
  ];
}

const isMirrored = ([a, b, c, , e, f, g, , i, j, k]: Matrix): boolean => a! * (f! * k! - g! * j!) - b! * (e! * k! - g! * i!) + c! * (e! * j! - f! * i!) < 0;

function toLengthOne(vectors: Float32Array): void {
  for (let p = 0; p < vectors.length; p += 3) {
    const x = vectors[p]!;
    const y = vectors[p + 1]!;
    const z = vectors[p + 2]!;
    // Not Math.hypot, which is many times slower.
    const length = Math.sqrt(x * x + y * y + z * z) || 1;
    vectors[p] = x / length;
    vectors[p + 1] = y / length;
    vectors[p + 2] = z / length;
  }
}

/** The corners of a strip's or a fan's triangles, by their place in it. */
function unroll(length: number, fan: boolean): Uint32Array {
  const corners = new Uint32Array(Math.max(0, length - 2) * 3);
  for (let t = 0; t * 3 < corners.length; t++) {
    // Every second triangle of a strip runs the other way round.
    corners.set(fan ? [0, t + 1, t + 2] : t % 2 ? [t + 1, t, t + 2] : [t, t + 1, t + 2], t * 3);
  }
  return corners;
}

/** Names for a sentence: the first three and how many more. */
function list(names: ReadonlySet<string>): string {
  const [first, more] = [[...names].slice(0, 3).map((name) => `"${name}"`).join(', '), names.size - 3];
  return more > 0 ? `${first} and ${more} more` : first;
}

export function parseGlb(file: ArrayBuffer): VoidModelMeshData {
  const { json, binary } = open(file);
  const unread = (json.extensionsRequired ?? []).filter((name) => !READ.test(name));
  if (unread.length) fail(`The file needs ${unread.join(' and ')}, which is not read here. Export it without compression or extensions.`);

  const buffers = new Map<number, Uint8Array>();
  const bufferOf = (index: number): Uint8Array => {
    let bytes = buffers.get(index);
    if (bytes) return bytes;
    const { uri, byteLength } = entry(json.buffers, index, 'buffer');
    bytes = uri !== undefined ? embedded(uri) : index === 0 && binary ? binary : fail(`The data of buffer ${index} is not in the file.`);
    if (bytes.length < byteLength) fail(`Buffer ${index} is cut short: it has ${bytes.length} of ${byteLength} bytes.`);
    buffers.set(index, bytes);
    return bytes;
  };

  /** `count` elements of `width` numbers in a buffer view: the numbers from the first one on, and the steps between elements. */
  const numbers = (view: number, offset: number, componentType: number, width: number, count: number, what: string): { from: Numbers; step: number } => {
    const { buffer, byteOffset = 0, byteLength, byteStride } = entry(json.bufferViews, view, 'buffer view');
    const bytes = bufferOf(buffer);
    const Type = ARRAYS[componentType as keyof typeof ARRAYS] ?? fail(`${what} has numbers of an unknown type, ${componentType}.`);
    const size = Type.BYTES_PER_ELEMENT;
    const stride = byteStride ?? size * width;
    const start = bytes.byteOffset + byteOffset + offset;
    if (!within(byteOffset, bytes.length) || !within(byteLength, bytes.length - byteOffset)) fail(`Buffer view ${view} is outside its buffer.`);
    if (!within(offset, byteLength) || !Number.isInteger(stride) || stride < size * width || (count && stride * (count - 1) + size * width > byteLength - offset)) fail(`${what} is outside its buffer.`);
    if (start % size || stride % size) fail(`${what} does not start at a whole number.`);
    return { from: new Type(bytes.buffer as ArrayBuffer, start, count ? (stride / size) * (count - 1) + width : 0), step: stride / size };
  };

  let used = 0;
  const spend = (bytes: number): void => {
    used += bytes;
    if (used > MAX_BYTES) throw new ModelError('TOO_LARGE', 'The model has more triangles than can be drawn.');
  };

  const accessorOf = (index: number, types: readonly string[], what: string): Accessor => {
    const accessor = entry(json.accessors, index, 'accessor');
    if (!types.includes(accessor.type)) fail(`Accessor ${index} is ${accessor.type}, not ${types.join(' or ')} as ${what} are.`);
    if (!within(accessor.count, 2 ** 32)) fail(`Accessor ${index} has no usable count.`);
    return accessor;
  };

  /** The first `take` numbers of each element from `first` to `last`, into `out`. */
  const read = <T extends Float32Array | Uint32Array>(index: number, first: number, last: number, take: number, out: T): T => {
    const { bufferView, byteOffset = 0, componentType, normalized, count, type, sparse } = json.accessors![index]!;
    const width = WIDTHS[type]!;
    const what = `Accessor ${index}`;
    /** Whole numbers that stand for 0 to 1 or -1 to 1. */
    const most = normalized && componentType !== 5126 ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[componentType] ?? 1 : 1;
    const put = ({ from, step }: { from: Numbers; step: number }, element: number, to: number): void => {
      for (let c = 0; c < take; c++) {
        const value = from[element * step + c]!;
        out[to * take + c] = most === 1 ? value : Math.max(value / most, -1);
      }
    };
    // Without a buffer view all are 0.
    if (bufferView !== undefined) {
      const source = numbers(bufferView, byteOffset, componentType, width, count, what);
      for (let i = first; i <= last; i++) put(source, i, i - first);
    }
    if (sparse) {
      if (!within(sparse.count, count)) fail(`${what} replaces more elements than it has.`);
      const places = numbers(sparse.indices.bufferView, sparse.indices.byteOffset ?? 0, sparse.indices.componentType, 1, sparse.count, what);
      const values = numbers(sparse.values.bufferView, sparse.values.byteOffset ?? 0, componentType, width, sparse.count, what);
      for (let i = 0; i < sparse.count; i++) {
        const place = places.from[i * places.step]!;
        if (place >= first && place <= last) put(values, i, place - first);
      }
    }
    return out;
  };

  const meshes: VoidModelMesh[] = [];
  const missing = { textures: new Set<string>(), lines: new Set<string>(), poses: new Set<string>(), copies: new Set<string>() };

  const add = ({ attributes, indices, material, mode = 4, extensions }: Primitive, name: string | undefined, matrix: Matrix): void => {
    if (mode < 4) {
      missing.lines.add(name ?? 'a part without a name');
      return;
    }
    limitParts(meshes.length + 1);
    if (mode > 6) fail(`The file has a primitive of an unknown kind, ${mode}.`);
    if (attributes?.POSITION === undefined) return;
    const { POSITION, NORMAL, COLOR_0 } = attributes as { POSITION: number; NORMAL?: number; COLOR_0?: number };
    const { count, bufferView, sparse } = accessorOf(POSITION, ['VEC3'], 'positions');
    if (extensions?.[DRACO] && bufferView === undefined && !sparse) fail(`The file needs ${DRACO}, which is not read here. Export it without compression.`);
    for (const [index, types, what] of [[NORMAL, ['VEC3'], 'normals'], [COLOR_0, ['VEC3', 'VEC4'], 'colours']] as const) {
      if (index !== undefined && accessorOf(index, types, what).count !== count) fail(`Accessor ${index} is not as long as the positions it belongs to.`);
    }

    // Parts often share one long list of vertices: each takes only the stretch it uses.
    let corners: Uint32Array | undefined;
    let [first, last] = [0, count - 1];
    if (indices !== undefined) {
      const length = accessorOf(indices, ['SCALAR'], 'indices').count;
      spend(length * 4);
      corners = read(indices, 0, length - 1, 1, new Uint32Array(length));
      [first, last] = [Infinity, -1];
      for (let i = 0; i < length; i++) {
        const vertex = corners[i]!;
        if (vertex < first) first = vertex;
        if (vertex > last) last = vertex;
      }
      if (last >= count) fail(`Accessor ${indices} names vertex ${last} of ${count}.`);
    }
    if (last < first) return;
    const size = last - first + 1;
    spend(size * 12 * (1 + (NORMAL === undefined ? 0 : 1) + (COLOR_0 === undefined ? 0 : 1)));

    const mirrored = isMirrored(matrix);
    if (mode !== 4) {
      spend((corners?.length ?? size) * 12);
      const order = unroll(corners?.length ?? size, mode === 6);
      corners = corners ? order.map((place) => corners![place]!) : order;
    } else if (!corners && mirrored) {
      spend(size * 4);
      corners = Uint32Array.from({ length: size }, (_, i) => i);
    }
    const triangles = Math.floor((corners?.length ?? size) / 3);
    if (!triangles) return;
    // 65535 is not a vertex but the end of a strip, for the GPU.
    const compact = corners && new (size < 65535 ? Uint16Array : Uint32Array)(triangles * 3);
    if (corners && compact) {
      // Seen from outside, the corners run counter-clockwise: a mirror turns that round.
      const [second, third] = mirrored ? [2, 1] : [1, 2];
      for (let i = 0; i < compact.length; i += 3) {
        compact[i] = corners[i]! - first;
        compact[i + 1] = corners[i + second]! - first;
        compact[i + 2] = corners[i + third]! - first;
      }
    }

    const positions = read(POSITION, first, last, 3, new Float32Array(size * 3));
    move(positions, matrix);
    let normals: Float32Array | undefined;
    if (NORMAL !== undefined) {
      normals = read(NORMAL, first, last, 3, new Float32Array(size * 3));
      move(normals, forNormals(matrix, mirrored));
      toLengthOne(normals);
    }
    const colors = COLOR_0 === undefined ? undefined : read(COLOR_0, first, last, 3, new Float32Array(size * 3));

    const look = material === undefined ? undefined : entry(json.materials, material, 'material');
    const { baseColorFactor: [r, g, b, a] = [1, 1, 1, 1], baseColorTexture } = look?.pbrMetallicRoughness ?? {};
    if (baseColorTexture) missing.textures.add(look?.name ?? name ?? 'a part without a name');
    meshes.push({
      name,
      positions,
      normals,
      colors,
      indices: compact,
      color: look && ([r, g, b] as Triple),
      opacity: look?.alphaMode === 'BLEND' && a! < 1 ? a : undefined,
    });
  };

  const { nodes = [], scenes } = json;
  const children = new Set(scenes?.length ? [] : nodes.flatMap((node) => node.children ?? []));
  // A file without a scene is a library of parts: all of it is shown.
  const roots = scenes?.length ? (entry(scenes, json.scene ?? 0, 'scene').nodes ?? []) : [...nodes.keys()].filter((index) => !children.has(index));
  const loop = 'The nodes of the file are not a tree: one is inside itself or in two places.';
  if (nodes.length && !scenes?.length && !roots.length) fail(loop);
  const seen = new Set<number>();
  const waiting = [...roots].reverse().map((index) => ({ index, matrix: ROOT, inside: undefined as string | undefined }));
  for (let next = waiting.pop(); next; next = waiting.pop()) {
    const { index, inside } = next;
    // A node has one place. This also ends a loop.
    if (seen.has(index)) fail(loop);
    seen.add(index);
    const node = entry(nodes, index, 'node');
    const matrix = multiply(next.matrix, placeOf(node));
    let name = node.name || inside;
    if (node.mesh !== undefined) {
      const mesh = entry(json.meshes, node.mesh, 'mesh');
      name = node.name || mesh.name || inside;
      if (node.skin !== undefined || (node.weights ?? mesh.weights)?.some(Boolean)) missing.poses.add(name ?? 'a part without a name');
      if (node.extensions?.EXT_mesh_gpu_instancing) missing.copies.add(name ?? 'a part without a name');
      for (const primitive of mesh.primitives) add(primitive, name, matrix);
    }
    for (const child of [...(node.children ?? [])].reverse()) waiting.push({ index: child, matrix, inside: name });
  }

  const warnings: string[] = [];
  if (missing.textures.size) warnings.push(`Textures are not drawn, only the base colour: ${list(missing.textures)}`);
  if (missing.lines.size) warnings.push(`Lines and points are not drawn: ${list(missing.lines)}`);
  if (missing.poses.size) warnings.push(`Shown without the pose of a skeleton or morph targets: ${list(missing.poses)}`);
  if (missing.copies.size) warnings.push(`Shown once instead of many times (EXT_mesh_gpu_instancing): ${list(missing.copies)}`);
  return { meshes, units: 'mm', up: 'z', warnings };
}
