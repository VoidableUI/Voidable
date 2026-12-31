import { describe, expect, it, vi } from 'vitest';
import { measure, place, plateOf, sphereOf, toFile, toView, type VoidModelMeshData } from '../src/mesh.js';
import { parse3mf } from '../src/parse-3mf.js';
import { parseMesh } from '../src/parse-mesh.js';
import { applyMtl } from '../src/parse-mtl.js';
import { answer, inWorker } from '../src/run-worker.js';
import { asciiStl, binaryStl, text, threeMf } from './files.js';

const code = (value: string) => expect.objectContaining({ code: value });
const signal = () => new AbortController().signal;

describe('STL', () => {
  it('reads binary and text', () => {
    expect(measure(parseMesh('stl', binaryStl(5)))).toMatchObject({ triangles: 5, min: [0, 0, 0], max: [1, 1, 4], units: undefined });
    expect(measure(parseMesh('stl', asciiStl))).toMatchObject({ triangles: 1, max: [2, 3, 4] });
  });

  it('refuses a binary file cut short, without allocating what its header asks for', () => {
    const cut = binaryStl(5).slice(0, 200);
    new DataView(cut).setUint32(80, 0xffffffff, true);
    expect(() => parseMesh('stl', cut)).toThrow(code('PARSE_FAILED'));
  });

  it('says when a file is empty', () => {
    expect(() => measure(parseMesh('stl', binaryStl(0)))).toThrow(code('EMPTY_MODEL'));
  });
});

describe('OBJ', () => {
  const obj = 'o Lid\nv 0 0 0\nv 4 0 0\nv 4 2 0\nv 0 2 0\nusemtl a\nf 1 2 3 4\nusemtl b\nf 1 2 3\nl 1 2\n';

  it('is one part per material, coloured by the MTL without loading its textures', () => {
    const model = parseMesh('obj', text(obj));
    expect(measure(model)).toMatchObject({ triangles: 3, max: [4, 2, 0] });
    expect(model.meshes.map((m) => m.name)).toEqual(['Lid', 'Lid']);
    expect(model.meshes.map((p) => p.material)).toEqual(['a', 'b']);
    const image = vi.spyOn(document, 'createElementNS');
    applyMtl(model, 'newmtl a\nKd 1 0 0\nd 0.5\nmap_Kd texture.png\n');
    expect(model.meshes.map((p) => p.color)).toEqual([[1, 0, 0], undefined]);
    expect(model.meshes.map((p) => p.opacity)).toEqual([0.5, undefined]);
    expect(image).not.toHaveBeenCalled();
    image.mockRestore();
  });
});

describe('3MF', () => {
  it('places every build item, and keeps the colours the file gives', () => {
    const model = parse3mf(threeMf('millimeter'));
    expect(measure(model)).toMatchObject({ triangles: 8, min: [0, 0, 0], max: [11, 1, 1], units: 'mm' });
    expect(model.meshes.map((m) => m.name)).toEqual(['Tetra', undefined]);
    expect(model.meshes.map((p) => p.color)).toEqual([[1, 0, 0], undefined]);
  });

  it('is in the unit the file names', () => {
    expect(parse3mf(threeMf('inch')).units).toBe('in');
    expect(parse3mf(threeMf('micron')).units).toBe('um');
  });
});

describe('mesh data', () => {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 3]);

  it('is counted and measured, and its arrays are not copied', () => {
    const model = measure({ units: 'cm', meshes: [{ positions: new Float32Array() }, { name: 'a', positions, indices: new Uint16Array([0, 1, 2, 0, 2, 3]) }] });
    expect(model).toMatchObject({ units: 'cm', triangles: 2, min: [0, 0, 0], max: [1, 2, 3], meshes: [{ name: 'a', index: 1 }] });
    expect(model.meshes[0]!.positions).toBe(positions);
  });

  it('is refused with the reason when it is not what it should be', () => {
    const refused = (data: unknown, reason: string) => expect(() => measure(data as VoidModelMeshData), reason).toThrow(expect.objectContaining({ code: 'PARSE_FAILED', message: expect.stringContaining(reason) }));
    refused(null, 'meshes');
    refused({ meshes: [{ positions: [0, 0, 0] }] }, 'positions');
    refused({ meshes: [{ positions, indices: [0, 1, 2] }] }, 'indices');
    refused({ meshes: [{ positions, indices: new Uint32Array([0, 1, 4]) }] }, 'vertex 4 of 4');
    refused({ meshes: [{ positions, normals: new Float32Array(3) }] }, 'normals');
    refused({ meshes: [{ positions: new Float32Array([0, 0, 0, Infinity, 0, 0, 0, 1, 0]) }] }, 'numbers');
    expect(() => measure({ meshes: [] })).toThrow(code('EMPTY_MODEL'));
  });
});

describe('what stands on the plate', () => {
  const model = measure({ meshes: [{ positions: new Float32Array([0, 0, 0, 1, 0, 0, 1, 2, 3]) }] });

  it('is measured in millimetres, with the axis of the file that points up', () => {
    expect(place(model, 10, 'z')).toMatchObject({ min: [0, 0, 0], max: [10, 20, 30] });
    expect(place(model, 1, 'y')).toMatchObject({ min: [0, -3, 0], max: [1, -0, 2] });
    expect(sphereOf(place(model, 1, 'z'))).toEqual({ center: [0.5, 1, 1.5], radius: Math.hypot(1, 2, 3) / 2 });
  });

  it('has points in the axes of the file and of the view', () => {
    expect(toView([1, 2, 3], 'y')).toEqual([1, -3, 2]);
    expect(toFile([1, -3, 2], 'y')).toEqual([1, 2, 3]);
    expect(toFile([1, 2, 3], 'z')).toEqual([1, 2, 3]);
  });

  it('gets whole cells around it, larger ones under a large part', () => {
    expect(plateOf({ min: [0, 0, 0], max: [25, 12, 5] }, 10)).toEqual({ x0: -10, x1: 40, y0: -10, y1: 30, cell: 10 });
    expect(plateOf({ min: [0, 0, 0], max: [2000, 10, 10] }, 10).cell).toBe(100);
  });
});

describe('a worker', () => {
  class FakeWorker {
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;
    sent: unknown[] = [];
    ended = false;
    postMessage(message: unknown): void {
      this.sent.push(message);
    }
    terminate(): void {
      this.ended = true;
    }
  }
  const start = (worker: FakeWorker) => () => worker as unknown as Worker;

  it('gets the file only once it runs, so one that cannot start leaves it to the page', async () => {
    const worker = new FakeWorker();
    const result = inWorker(start(worker), 'request', [], signal());
    expect(worker.sent).toEqual([]);
    worker.onerror!({ preventDefault() {}, message: 'no such file' });
    expect(await result).toBeNull();
    expect(await inWorker(() => { throw new Error('blocked'); }, 'request', [], signal())).toBeNull();
  });

  it('answers once and is ended, also when the load is given up', async () => {
    const worker = new FakeWorker();
    const result = inWorker(start(worker), 'request', [], signal());
    worker.onmessage!({ data: { ready: true } });
    expect(worker.sent).toEqual(['request']);
    worker.onmessage!({ data: { code: 'PARSE_FAILED', message: '' } });
    await expect(result).rejects.toEqual(code('PARSE_FAILED'));
    expect(worker.ended).toBe(true);

    const other = new FakeWorker();
    const load = new AbortController();
    const given = inWorker(start(other), 'request', [], load.signal);
    load.abort();
    await expect(given).rejects.toMatchObject({ name: 'AbortError' });
    expect(other.ended).toBe(true);
  });

  it('sends the model or the reason back', async () => {
    const post = vi.fn();
    vi.stubGlobal('postMessage', post);
    answer((count: number) => parseMesh('stl', count ? binaryStl(count) : text('no model')));
    expect(post).toHaveBeenLastCalledWith({ ready: true });
    await (globalThis as unknown as { onmessage(event: object): Promise<void> }).onmessage({ data: 0 });
    expect(post).toHaveBeenLastCalledWith({ code: 'PARSE_FAILED', message: expect.any(String) });
    await (globalThis as unknown as { onmessage(event: object): Promise<void> }).onmessage({ data: 2 });
    expect(post).toHaveBeenLastCalledWith({ model: expect.objectContaining({ triangles: 2, meshes: [expect.objectContaining({ positions: expect.any(Float32Array) })] }) }, [expect.any(ArrayBuffer)]);
    vi.unstubAllGlobals();
  });
});
