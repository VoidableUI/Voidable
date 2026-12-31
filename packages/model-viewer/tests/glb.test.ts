import { describe, expect, it, vi } from 'vitest';
import { boardGlb, GlbWriter } from '../scripts/glb.js';
import { isBinaryStl } from '../src/format.js';
import { measure, type VoidModelMesh } from '../src/mesh.js';
import { parseGlb } from '../src/parse-glb.js';
import { findFormat } from '../src/registry.js';
import { binaryStl, text } from './files.js';

const failed = (reason: string, code = 'PARSE_FAILED') => expect.objectContaining({ code, message: expect.stringContaining(reason) });
const rounded = (values: Iterable<number>) => [...values].map((v) => Math.round(v * 1e4) / 1e4 + 0);

/** The corners and quads of a block between two points, seen from outside. */
const CORNERS = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const QUADS = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 4, 7, 3]];
const BLOCK = new Float32Array(CORNERS.flat());
const BLOCK_INDICES = new Uint16Array(QUADS.flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!]));

/** A file with one block of 1 x 1 x 1 as mesh 0, placed by these nodes. */
function blocks(nodes: object[], primitive: object = {}, more: object = {}): GlbWriter {
  const file = new GlbWriter();
  const attributes = { POSITION: file.accessor(BLOCK, 'VEC3') };
  const indices = file.accessor(BLOCK_INDICES, 'SCALAR');
  Object.assign(file.json, { scene: 0, scenes: [{ nodes: [0] }], nodes, meshes: [{ name: 'Block', primitives: [{ attributes, indices, ...primitive }] }] }, more);
  return file;
}
/** A file with one triangle mesh of these corners, not indexed. */
function points(positions: number[], primitive: object = {}): GlbWriter {
  const file = new GlbWriter();
  const POSITION = file.accessor(new Float32Array(positions), 'VEC3');
  Object.assign(file.json, { scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION }, ...primitive }] }] });
  return file;
}
const read = (file: GlbWriter) => measure(parseGlb(file.glb()));
/** Positive when the triangles are seen from outside. */
function volume({ positions: p, indices }: VoidModelMesh): number {
  let sum = 0;
  for (let i = 0; i < indices!.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => p.subarray(indices![i + k]! * 3, indices![i + k]! * 3 + 3));
    sum += (a![0]! * (b![1]! * c![2]! - b![2]! * c![1]!) - a![1]! * (b![0]! * c![2]! - b![2]! * c![0]!) + a![2]! * (b![0]! * c![1]! - b![1]! * c![0]!)) / 6;
  }
  return sum;
}

describe('GLB, the format', () => {
  it('goes by the extension or the content, and a binary STL stays one whatever its header says', () => {
    const file = blocks([{ mesh: 0 }]);
    for (const name of ['board.glb', 'Board.GLTF?v=2']) expect(findFormat(null, name, new ArrayBuffer(0)).name).toBe('glb');
    expect(findFormat('glb', null, new ArrayBuffer(0)).name).toBe('glb');
    expect(findFormat(null, null, file.glb()).name).toBe('glb');
    expect(findFormat(null, null, file.gltf()).name).toBe('glb');
    const stl = binaryStl(2, 'glTF');
    expect([isBinaryStl(stl), findFormat(null, null, stl).name]).toEqual([true, 'stl']);
    expect(() => findFormat(null, null, text('{"assets":[1]}'))).toThrow(failed('no known format', 'UNSUPPORTED_FORMAT'));
  });
});

describe('GLB, what is read', () => {
  it('is in millimetres and stands up: metres with Y up in the file', () => {
    // 40 mm wide, 30 mm high, 20 mm deep, toward the viewer.
    const model = read(blocks([{ mesh: 0, scale: [0.04, 0.03, 0.02] }]));
    expect(model).toMatchObject({ units: 'mm', up: 'z', triangles: 12, warnings: [] });
    expect([rounded(model.min), rounded(model.max)]).toEqual([[0, -20, 0], [40, 0, 30]]);
    expect(volume(model.meshes[0]!)).toBeCloseTo(24000, 0);
  });

  it('puts every instance where its nodes say, one mesh for each, named after its node or its mesh', () => {
    const half = Math.SQRT1_2;
    const { meshes } = read(blocks([
      { name: 'Board', translation: [1, 0, 0], children: [1, 2, 3] },
      { name: 'U1', mesh: 0 },
      // A quarter around Y, twice as large, then moved.
      { mesh: 0, rotation: [0, half, 0, half], scale: [2, 2, 2], translation: [0, 5, 0] },
      { name: 'U3', children: [4] },
      { mesh: 0, matrix: [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 3, 1] },
    ]));
    expect(meshes.map(({ name, min, max }) => [name, rounded(min), rounded(max)])).toEqual([
      ['U1', [1000, -1000, 0], [2000, 0, 1000]],
      ['Block', [1000, 0, 5000], [3000, 2000, 7000]],
      ['Block', [0, -4000, 0], [1000, -3000, 1000]],
    ]);
  });

  it('turns normals with the part, and keeps a mirrored part the right way out', () => {
    const file = blocks([{ mesh: 0, scale: [-2, 1, 1] }]);
    file.json.meshes[0].primitives[0].attributes.NORMAL = file.accessor(new Float32Array(Array(8).fill([1, 1, 0]).flat()), 'VEC3');
    const [mesh] = read(file).meshes;
    expect(volume(mesh!)).toBeGreaterThan(0);
    // Upright on the stretched surface, of length 1.
    expect(rounded(mesh!.normals!.subarray(0, 3))).toEqual([-0.4472, 0, 0.8944]);
    delete file.json.meshes[0].primitives[0].indices;
    expect(read(file).meshes[0]!.indices!.slice(0, 6)).toEqual(new Uint16Array([0, 2, 1, 3, 5, 4]));
  });

  it('reads plain triangles, strips and fans', () => {
    const square = [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0];
    expect(read(points([...square.slice(0, 9)])).meshes[0]!.indices).toBeUndefined();
    expect([...read(points(square, { mode: 5 })).meshes[0]!.indices!]).toEqual([0, 1, 2, 2, 1, 3]);
    expect([...read(points(square, { mode: 6 })).meshes[0]!.indices!]).toEqual([0, 1, 2, 0, 2, 3]);
    const strip = points(square, { mode: 5 });
    strip.json.meshes[0].primitives[0].indices = strip.accessor(new Uint8Array([3, 2, 1, 0]), 'SCALAR');
    expect([...read(strip).meshes[0]!.indices!]).toEqual([3, 2, 1, 1, 2, 0]);
  });

  it('takes from a list of vertices that parts share only what each uses', () => {
    const file = points([...Array(300).keys()]);
    const { primitives } = file.json.meshes[0];
    primitives[0].indices = file.accessor(new Uint32Array([50, 51, 52, 51, 53, 52]), 'SCALAR');
    const [mesh] = read(file).meshes;
    expect(mesh!.positions).toHaveLength(12);
    expect(rounded(mesh!.positions.subarray(0, 3))).toEqual([150000, -152000, 151000]);
    expect([...mesh!.indices!]).toEqual([0, 1, 2, 1, 3, 2]);
  });

  it('reads interleaved, whole-number and sparse vertices', () => {
    const file = points([0, 0, 0, 9, 9, 9, 1, 0, 0, 9, 9, 9, 0, 1, 0, 9, 9, 9]);
    file.json.bufferViews[0].byteStride = 24;
    file.json.accessors[0].count = 3;
    expect(rounded(read(file).max)).toEqual([1000, 0, 1000]);

    file.json.extensionsRequired = ['KHR_mesh_quantization'];
    file.json.meshes[0].primitives[0].attributes.POSITION = file.accessor(new Int16Array([0, 0, 0, 0, 32767, 0, 0, 0, 0, -32767, 0, 0]), 'VEC4', { type: 'VEC3', count: 3, normalized: true });
    file.json.bufferViews.at(-1).byteStride = 8;
    expect(rounded(read(file).max)).toEqual([1000, 0, 0]);
    expect(rounded(read(file).min)).toEqual([0, 0, -1000]);

    const sparse = points([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    sparse.accessor(new Uint16Array([1]), 'SCALAR');
    sparse.accessor(new Float32Array([4, 0, 0]), 'VEC3');
    sparse.json.accessors[0].sparse = { count: 1, indices: { bufferView: 1, componentType: 5123 }, values: { bufferView: 2 } };
    expect(rounded(read(sparse).max)).toEqual([4000, 0, 1000]);
  });

  it('keeps the base colour, transparency where the material asks for it, and the colours of vertices', () => {
    const file = blocks([{ mesh: 0 }], { material: 0 }, {
      materials: [
        { alphaMode: 'BLEND', pbrMetallicRoughness: { baseColorFactor: [1, 0.5, 0, 0.25] } },
        { pbrMetallicRoughness: { baseColorFactor: [0, 0, 1, 0.25] } },
        {},
      ],
    });
    const { primitives } = file.json.meshes[0];
    primitives.push({ ...primitives[0], material: 1 }, { ...primitives[0], material: 2 }, { ...primitives[0], material: undefined });
    primitives[3].attributes = { ...primitives[0].attributes, COLOR_0: file.accessor(new Uint8Array(8 * 4).fill(255).fill(0, 1, 2), 'VEC4', { normalized: true }) };
    const { meshes } = read(file);
    expect(meshes.map((m) => m.color)).toEqual([[1, 0.5, 0], [0, 0, 1], [1, 1, 1], undefined]);
    expect(meshes.map((m) => m.opacity)).toEqual([0.25, undefined, undefined, undefined]);
    expect(new Set(meshes.map((m) => m.name))).toEqual(new Set(['Block']));
    expect([...meshes[3]!.colors!.subarray(0, 6)]).toEqual([1, 0, 1, 1, 1, 1]);
  });

  it('says what it leaves out', () => {
    const file = blocks([{ name: 'A', mesh: 0, children: [1], skin: 0 }, { name: 'Silk', mesh: 1 }], { material: 0 }, { materials: [{ name: 'Label', pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }] });
    file.json.meshes.push({ primitives: [0, 1, 2, 3].map((mode) => ({ attributes: { POSITION: 0 }, mode })) });
    const { warnings, meshes } = read(file);
    expect(meshes.map((m) => m.name)).toEqual(['A']);
    expect(warnings).toEqual([
      expect.stringMatching(/^Textures.*"Label"$/),
      expect.stringMatching(/^Lines and points.*"Silk"$/),
      expect.stringMatching(/skeleton.*"A"$/),
    ]);
    file.json.scenes = [{ nodes: [1] }];
    expect(() => read(file)).toThrow(failed('no triangles', 'EMPTY_MODEL'));
  });

  it('reads JSON with its buffer inside, and shows all of a file without a scene', () => {
    const file = blocks([{ children: [1] }, { mesh: 0 }, { mesh: 0 }]);
    delete file.json.scene;
    delete file.json.scenes;
    expect(measure(parseGlb(file.gltf())).triangles).toBe(24);
  });

  it('reads the board the measurements are made with', () => {
    const model = measure(parseGlb(boardGlb(40, 60, true)));
    expect(model.meshes).toHaveLength(41);
    expect(model.max[0]! - model.min[0]!).toBeCloseTo(160, 0);
    for (const mesh of model.meshes) expect(volume(mesh), mesh.name).toBeGreaterThan(0);
  });
});

describe('GLB, what cannot be read', () => {
  const refused = (file: GlbWriter | ArrayBuffer, reason: string, code?: string) => expect(() => measure(parseGlb(file instanceof GlbWriter ? file.glb() : file)), reason).toThrow(failed(reason, code));
  const one = (change: (json: GlbWriter['json']) => void) => {
    const file = blocks([{ mesh: 0 }]);
    change(file.json);
    return file;
  };

  it('names the extension it lacks', () => {
    for (const name of ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_materials_pbrSpecularGlossiness']) refused(one((json) => { json.extensionsRequired = ['KHR_texture_transform', name]; }), name);
    expect(read(one((json) => { json.extensionsRequired = ['KHR_materials_unlit', 'KHR_texture_basisu']; })).triangles).toBe(12);
    // Compressed, and not listed as required.
    refused(one((json) => { delete json.accessors[0].bufferView; json.meshes[0].primitives[0].extensions = { KHR_draco_mesh_compression: {} }; }), 'KHR_draco_mesh_compression');
  });

  it('asks for a GLB when the geometry is in another file, and fetches nothing', () => {
    const fetched = vi.spyOn(globalThis, 'fetch');
    refused(blocks([{ mesh: 0 }]).gltf('board.bin'), '"board.bin". Export the model as GLB');
    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
  });

  it('ends at any length a file is cut to', () => {
    const whole = blocks([{ mesh: 0 }]).glb();
    refused(whole.slice(0, whole.byteLength - 1), 'cut short');
    for (let length = 0; length < whole.byteLength; length += 7) expect(() => parseGlb(whole.slice(0, length)), String(length)).toThrow(failed(''));
    // Also when the header is changed to fit.
    for (let length = 12; length < whole.byteLength; length += 4) {
      const cut = whole.slice(0, length);
      new DataView(cut).setUint32(8, length, true);
      expect(() => parseGlb(cut), String(length)).toThrow(failed(''));
    }
    refused(text('{"asset":{"version":"1.0"}}'), 'not glTF 2.0');
  });

  it('refuses what is outside its list or its buffer', () => {
    refused(one((json) => { json.accessors[0].count = 9; }), 'Accessor 0 is outside its buffer');
    refused(one((json) => { json.accessors[0].count = 2 ** 31; }), 'Accessor 0 is outside its buffer', 'PARSE_FAILED');
    refused(one((json) => { json.accessors[0].count = -1; }), 'count');
    refused(one((json) => { json.accessors[0].byteOffset = 4; }), 'Accessor 0 is outside its buffer');
    refused(one((json) => { json.bufferViews[0].byteStride = 0; }), 'Accessor 0 is outside its buffer');
    refused(one((json) => { json.bufferViews[1].byteLength = 1e6; }), 'Buffer view 1 is outside its buffer');
    refused(one((json) => { json.buffers[0].byteLength = 1e6; }), 'Buffer 0 is cut short');
    refused(one((json) => { json.accessors[0].count = 7; }), 'names vertex 7 of 7');
    refused(one((json) => { json.accessors[0].type = 'VEC2'; }), 'VEC2');
    refused(one((json) => { json.accessors[0].componentType = 1; }), 'unknown type');
    refused(one((json) => { json.nodes[0].mesh = 3; }), 'mesh 3');
    refused(one((json) => { json.nodes[0].children = [8]; }), 'node 8');
    refused(one((json) => { json.meshes[0].primitives[0].material = 0; }), 'material 0');
  });

  it('ends a loop in the nodes, and a node in two places', () => {
    refused(one((json) => { json.nodes = [{ children: [1] }, { children: [0], mesh: 0 }]; }), 'not a tree');
    refused(one((json) => { json.nodes = [{ children: [0] }]; delete json.scenes; }), 'not a tree');
    // Two paths to each node: 2^60 of them at the end.
    refused(one((json) => { json.nodes = Array.from({ length: 60 }, (_, i) => (i < 59 ? { children: [i + 1, i + 1] } : { mesh: 0 })); }), 'not a tree');
  });

  it('stops before a small file fills the memory', () => {
    const file = points([0, 0, 0]);
    file.json.accessors.push({ componentType: 5126, count: 5e7, type: 'VEC3' });
    file.json.meshes[0].primitives[0].attributes.POSITION = 1;
    file.json.nodes = [{ children: [1, 2] }, { mesh: 0 }, { mesh: 0 }];
    file.json.accessors[1].count = 4e8;
    refused(file, 'more triangles', 'TOO_LARGE');
  });
});
