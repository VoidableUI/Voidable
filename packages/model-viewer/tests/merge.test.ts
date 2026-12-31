import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'three/addons/libs/fflate.module.js';
import { boardGlb } from '../scripts/glb.js';
import { layersOf } from '../src/layers.js';
import { batchesOf, MERGE_FROM } from '../src/merge.js';
import { buffersOf, dataOf, limitParts, MAX_PARTS, measure, type ParsedMesh, type VoidModelMesh } from '../src/mesh.js';
import { look3mf, parse3mf } from '../src/parse-3mf.js';
import { parseGlb } from '../src/parse-glb.js';
import { applyMtl } from '../src/parse-mtl.js';

const tooLarge = expect.objectContaining({ code: 'TOO_LARGE' });
/** A square of two triangles at x = `at`. */
const square = (at: number, more: Partial<VoidModelMesh> = {}): VoidModelMesh => ({
  name: `P${at}`,
  positions: new Float32Array([at, 0, 0, at + 1, 0, 0, at + 1, 1, 0, at, 1, 0]),
  indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
  ...more,
});
const squares = (count: number, more: (i: number) => Partial<VoidModelMesh> = () => ({})) => Array.from({ length: count }, (_, i) => square(i, more(i)));
/** The corners of each part, as they are drawn. */
function drawn(meshes: readonly VoidModelMesh[], from?: number): Map<number, number[]> {
  const model = measure({ meshes: [...meshes] });
  const corners = new Map<number, number[]>();
  // Compared once at the end: an expect() for each of 100,000 vertices takes longer than the drawing.
  const misplaced: number[] = [];
  for (const { positions, indices, members, starts, parts } of from ? batchesOf(model.meshes, from) : model.batches) {
    members.forEach((part, i) => {
      const at = Array.from({ length: starts[i + 1]! - starts[i]! }, (_, c) => (indices ? indices[starts[i]! + c]! : starts[i]! + c));
      if (parts && at.some((vertex) => parts[vertex] !== part)) misplaced.push(part);
      corners.set(part, at.flatMap((vertex) => [...positions.subarray(vertex * 3, vertex * 3 + 3)]));
    });
  }
  expect(misplaced, 'parts with a vertex that names another part').toEqual([]);
  return corners;
}
const alone = ({ positions, indices }: VoidModelMesh): number[] => (indices ? [...indices].flatMap((v) => [...positions.subarray(v * 3, v * 3 + 3)]) : [...positions]);

describe('many parts', () => {
  it('are put together, each with its triangles, its name, its place and its bounds', () => {
    const meshes = squares(300, (i) => ({ color: i % 2 ? 'red' : [0, 0, 1] }));
    const model = measure({ meshes });
    expect(model.batches).toHaveLength(1);
    expect(model.triangles).toBe(600);
    expect(model.meshes[7]).toMatchObject({ name: 'P7', index: 7, color: 'red', min: [7, 0, 0], max: [8, 1, 0] });
    // A view of what is drawn, not a copy.
    expect(model.meshes[7]!.positions.buffer).toBe(model.batches[0]!.positions.buffer);
    for (const [part, corners] of drawn(meshes)) expect(corners).toEqual(alone(meshes[part]!));
    expect(meshes[7], 'the application\'s own data').toHaveProperty('indices');
  });

  it('stay as they are when they are few: their arrays are not copied', () => {
    const meshes = squares(MERGE_FROM - 1);
    const { batches } = measure({ meshes });
    expect(batches).toHaveLength(MERGE_FROM - 1);
    expect(batches[5]!.positions).toBe(meshes[5]!.positions);
  });

  it('are apart by what one draw call cannot mix, and in the order of the file', () => {
    const normals = new Float32Array(12);
    const { batches } = measure({ meshes: squares(400, (i) => [{}, { normals }, { open: true }, { indices: undefined, positions: new Float32Array(9) }][i % 4]!) });
    expect(batches.map(({ members }) => members.slice(0, 2))).toEqual([[0, 4], [1, 5], [2, 6], [3, 7]]);
  });

  it('keep to numbers of two bytes, and one large part stays alone', () => {
    const large = { name: 'Large', positions: new Float32Array(70_000 * 9) };
    const { batches } = measure({ meshes: [...squares(40_000), large] });
    expect(batches.map(({ members }) => members.length)).toEqual([16383, 16383, 7234, 1]);
    for (const { indices } of batches.slice(0, 3)) expect(indices).toBeInstanceOf(Uint16Array);
    expect(batches[3]!.positions).toBe(large.positions);
  });

  it('that are see-through are in one, whatever they have: they are drawn by their distance', () => {
    const normals = new Float32Array(12).fill(1);
    const meshes = squares(24_000, (i) => ({ opacity: 0.5, normals: i % 2 ? normals.slice(0, i % 3 ? 12 : 9) : undefined, indices: i % 3 ? new Uint16Array([0, 1, 2]) : undefined, positions: i % 3 ? square(i).positions : new Float32Array(9).fill(i) }));
    const { batches } = measure({ meshes });
    expect(batches).toHaveLength(1);
    expect(batches[0]!.indices).toBeInstanceOf(Uint32Array);
    expect(batches[0]!.flat!.slice(0, 3)).toEqual([0, 2, 4]);
    const corners = drawn(meshes);
    for (const part of [0, 1, 2, 23_999]) expect(corners.get(part)).toEqual(alone(meshes[part]!));
  });

  it('that share one long list of vertices take only their own', () => {
    const positions = Float32Array.from({ length: 3000 * 3 }, (_, i) => i);
    const meshes = Array.from({ length: 1000 }, (_, i): VoidModelMesh => ({ positions, indices: new Uint32Array([i, i + 1000, i + 2000]) }));
    const { batches } = measure({ meshes });
    expect(batches[0]!.positions).toHaveLength(9000);
    expect(drawn(meshes).get(3)).toEqual(alone(meshes[3]!));
  });

  it('go from a worker to the page once: what it sends is what is drawn', () => {
    const model = measure(parseGlb(boardGlb(200, 12)), true);
    // Positions, normals, corners and the part of each vertex.
    expect(buffersOf(model)).toHaveLength(4 * model.batches.length);
    expect(measure(dataOf(model))).toBe(model);
    expect(model.meshes.map(({ name }) => name).slice(0, 3)).toEqual(['PCB', 'U1', 'U2']);
  });

  it('keep their normals when an MTL has them put together anew', () => {
    const up = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    const data = dataOf(measure({ meshes: squares(200, (i) => ({ indices: undefined, positions: new Float32Array(9).fill(i), normals: up, material: i % 2 ? 'glass' : 'steel' })) }, true));
    applyMtl(data, 'newmtl glass\nd 0.5\n');
    const { batches } = measure(data);
    expect(batches).toHaveLength(2);
    for (const { normals, flat } of batches) {
      expect(flat).toBeUndefined();
      expect([...normals!]).toEqual(Array.from({ length: 100 }, () => [...up]).flat());
    }
  });

  it('are put together anew when an MTL makes some of them see-through', () => {
    const model = measure({ meshes: squares(200, (i) => ({ indices: undefined, positions: new Float32Array(9).fill(i), material: i % 2 ? 'glass' : 'steel' })) });
    expect(model.batches).toHaveLength(1);
    const data = dataOf(model);
    applyMtl(data, 'newmtl steel\nKd 1 0 0\n');
    expect(measure(data)).toBe(model);
    applyMtl(data, 'newmtl glass\nKd 0 0 1\nd 0.5\n');
    const { batches, meshes } = measure(data);
    expect(batches.map(({ members }) => members.length)).toEqual([100, 100]);
    expect(meshes[3]).toMatchObject({ name: 'P3', index: 3, opacity: 0.5, color: [0, 0, 1], min: [3, 3, 3] });
  });
});

describe('too many parts', () => {
  it('end in TOO_LARGE, before anything is made of them', () => {
    expect(() => limitParts(MAX_PARTS)).not.toThrow();
    expect(() => measure({ meshes: Array(MAX_PARTS + 1).fill(square(0)) as ParsedMesh[] })).toThrow(tooLarge);
    expect(() => parseGlb(boardGlb(MAX_PARTS, 12, true))).toThrow(tooLarge);
  });

  it('of 3MF, although a few lines name them: assemblies of assemblies', () => {
    const mesh = '<mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh>';
    const nested = (levels: number) => {
      const objects = Array.from({ length: levels }, (_, i) => `<object id="${i + 2}" type="model"><components>${`<component objectid="${i + 1}"/>`.repeat(10)}</components></object>`);
      const model = `<model unit="inch"><resources><object id="1" type="model">${mesh}</object>${objects.join('')}</resources><build><item objectid="${levels + 1}"/></build></model>`;
      return zipSync({ '3D/3dmodel.model': strToU8(model) }).buffer as ArrayBuffer;
    };
    // Every object once, and the last of them again where the item puts it.
    expect(look3mf(nested(2))).toEqual({ unit: 'in', parts: 1 + 10 + 100 + 100 });
    expect(() => parse3mf(nested(12))).toThrow(tooLarge);
  });
});

describe('closing parts at a cut', () => {
  const layers = (boxes: number[][], ...more: number[]) => [...layersOf(new Float64Array(boxes.flat()), ...more)];

  it('is done at once for those beside each other', () => {
    const board = [[0, 0, 100, 100]];
    for (let i = 0; i < 400; i++) board.push([(i % 20) * 5, Math.floor(i / 20) * 5, (i % 20) * 5 + 5, Math.floor(i / 20) * 5 + 5]);
    const [first, ...others] = layers(board);
    expect([first, new Set(others)]).toEqual([1, new Set([2])]);
  });

  it('keeps the order of those that reach into each other', () => {
    expect(layers([[0, 0, 4, 4], [3, 0, 7, 4], [6, 0, 9, 4], [20, 0, 21, 4], [0, 0, 30, 4]])).toEqual([1, 2, 3, 1, 4]);
    expect(layers([[0, 0, 4, 4], [3.9, 0, 7, 4]], 0.2), 'no more than rounding').toEqual([1, 1]);
  });

  it('needs few layers for a long chain', () => {
    const chain = Array.from({ length: 5000 }, (_, i) => [i * 2, 0, i * 2 + 3, 1]);
    const found = layers(chain, 0, 8);
    expect(Math.max(...found)).toBe(8);
    for (let i = 1; i < found.length; i++) expect(found[i]).not.toBe(found[i - 1]);
  });
});
