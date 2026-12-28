// @vitest-environment node
/// <reference types="node" />
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { compileStep, parseStep } from '../src/parse-step.js';
import { measure, type VoidModelMesh } from '../src/mesh.js';
import { stepFormat } from '../src/step.js';

const read = (path: string) => readFileSync(new URL(path, import.meta.url));
const bufferOf = (bytes: Uint8Array | string): ArrayBuffer => new Uint8Array(typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes).buffer;
// Tests run after the build, which puts the reader there.
const shipped = read('../dist/step.wasm.gz');
const fixture = read('../../../docs/public/media/models/fixture.step').toString();

/** The volume its triangles enclose: right only when they are closed and face outwards. */
const volume = ({ positions: p, indices }: VoidModelMesh) => {
  let sum = 0;
  for (let i = 0; i < indices!.length; i += 3) {
    const [a, b, c] = [indices![i] * 3, indices![i + 1] * 3, indices![i + 2] * 3];
    sum += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return sum / 6;
};

describe('the reader in the package', () => {
  it('is the pinned one, with the licence and the notice of what is in it', () => {
    const { files } = JSON.parse(read('../step/reader.json').toString()) as { files: Record<string, string> };
    expect(Object.keys(files)).toEqual(['step.wasm.gz', 'THIRD-PARTY.txt']);
    for (const [name, sum] of Object.entries(files)) expect(createHash('sha256').update(read(`../dist/${name}`)).digest('hex'), name).toBe(sum);
    const notices = read('../dist/THIRD-PARTY.txt').toString();
    expect(notices).toContain('Apache License');
    expect(notices).toMatch(/solidcore, commit [0-9a-f]{40}/);
    expect(notices).not.toMatch(/GNU (LESSER )?GENERAL PUBLIC/i);
  });
});

describe('STEP', () => {
  let module: WebAssembly.Module;
  beforeAll(async () => { module = await WebAssembly.compile(gunzipSync(shipped)); }, 60_000);

  it('places the parts of an assembly, with their names and colours', async () => {
    const model = await parseStep(module, bufferOf(fixture));
    expect(model.units).toBe('mm');
    expect(model.warnings).toEqual([]);
    expect(model.meshes.map((m) => m.name).sort()).toEqual(['Pin', 'Pin', 'Plate']);
    expect(new Set(model.meshes.map((m) => m.color)).size).toBe(2);
    const { min, max } = measure(model);
    expect(max.map((v, i) => +(v - min[i]).toFixed(3))).toEqual([60, 30, 20]);
    // The plate with its two bores, and two pins: 17114.3 mm³.
    expect(Math.abs(model.meshes.reduce((sum, m) => sum + volume(m), 0) / 17114.336 - 1)).toBeLessThan(0.005);
  });

  // Written by a CAD system, unlike the sample: a public domain test part of NIST's (MBE PMI Validation and
  // Conformance Testing Project). OpenCascade gives it 5128.27 mm³.
  it('reads a turned part as a CAD system exports it', async () => {
    const model = await parseStep(module, bufferOf(read('../step/tests/nist_ftc_11_asme1_rb.stp')));
    expect(model.meshes.map((m) => m.name)).toEqual(['nist_ftc_11_asme1']);
    const { min, max } = measure(model);
    expect(max.map((v, i) => Math.round((v - min[i]) * 10) / 10)).toEqual([63, 63, 3]);
    expect(Math.abs(volume(model.meshes[0]) / 5128.27 - 1)).toBeLessThan(0.005);
  });

  // Beside the pin the file has a construction solid that no product uses and that cannot be read whole.
  it('says nothing about a solid it does not draw', async () => {
    const model = await parseStep(module, bufferOf(read('../step/tests/construction.step')));
    expect(model.meshes.map((m) => m.name)).toEqual(['Pin']);
    expect(model.warnings).toEqual([]);
  });

  it('is in the unit the file names', async () => {
    expect(fixture).toContain('.MILLI.');
    const { min, max } = measure(await parseStep(module, bufferOf(fixture.replaceAll('.MILLI.', '.CENTI.'))));
    expect(max.map((v, i) => +(v - min[i]).toFixed(2))).toEqual([600, 300, 200]);
  });

  it('leaves out a face it cannot read, not the solid, and says so', async () => {
    // One side of the plate, on a surface the file does not hold.
    const [face] = fixture.match(/ADVANCED_FACE\('',\([^)]*\),#\d+/)!;
    const [whole, broken] = await Promise.all([fixture, fixture.replace(face, face.replace(/#\d+$/, '#99999'))].map((file) => parseStep(module, bufferOf(file))));
    const plate = ({ meshes }: typeof whole) => meshes.find((m) => m.name === 'Plate')!.indices!.length / 3;
    expect(broken.meshes).toHaveLength(3);
    expect(plate(broken)).toBe(plate(whole) - 2);
    expect(broken.warnings).toEqual([expect.stringMatching(/is shown with 7 of its 8 faces/)]);
    expect(measure(broken).warnings).toEqual(broken.warnings);
  });

  it('says when a file is broken or has no shape', async () => {
    await expect(parseStep(module, bufferOf('ISO-10303-21;\nHEADER;\nnonsense'))).rejects.toMatchObject({ code: 'PARSE_FAILED' });
    const empty = 'ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((\'\'),\'2;1\');\nFILE_NAME(\'\',\'\',(\'\'),(\'\'),\'\',\'\',\'\');\nFILE_SCHEMA((\'AUTOMOTIVE_DESIGN\'));\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n';
    await expect(parseStep(module, bufferOf(empty)).then(measure)).rejects.toMatchObject({ code: expect.stringMatching(/^(EMPTY_MODEL|PARSE_FAILED)$/) });
  });
});

describe('fetching the reader', () => {
  // The smallest WebAssembly module.
  const tiny = new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]);

  it('takes it unpacked, and says which address failed', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch');
    fetched.mockResolvedValueOnce(new Response(tiny));
    await expect(compileStep('https://example.com/step.wasm')).resolves.toBeInstanceOf(WebAssembly.Module);
    fetched.mockResolvedValueOnce(new Response('', { status: 404 }));
    await expect(compileStep('https://example.com/gone.gz')).rejects.toMatchObject({ code: 'FETCH_FAILED', message: expect.stringContaining('https://example.com/gone.gz') });
    fetched.mockRestore();
  });

  it('is one download for the views that start together, which stops when the last gives up', async () => {
    vi.stubGlobal('document', { baseURI: 'https://example.com/app/' });
    const signals: AbortSignal[] = [];
    const answers: Array<(response: Response) => void> = [];
    const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation((_, init) => new Promise((resolve, reject) => {
      const signal = init!.signal!;
      signals.push(signal);
      signal.addEventListener('abort', () => reject(signal.reason));
      answers.push(resolve);
    }));
    const format = stepFormat({ wasmUrl: 'step.wasm' });
    const start = () => {
      const view = new AbortController();
      // The tiny module reads nothing: only how far a view gets counts here.
      const ended = Promise.resolve(format.load(new ArrayBuffer(0), view.signal)).then(() => 'read', (error: Error) => error.name);
      return { view, ended };
    };
    const [a, b] = [start(), start()];
    await vi.waitFor(() => expect(signals).toHaveLength(1));
    expect(fetched).toHaveBeenCalledWith('https://example.com/app/step.wasm', expect.anything());
    a.view.abort();
    expect(await a.ended).toBe('AbortError');
    expect(signals[0]!.aborted).toBe(false);
    b.view.abort();
    expect(await b.ended).toBe('AbortError');
    expect(signals[0]!.aborted).toBe(true);

    // The next one starts over, and what it compiled stays for others.
    const c = start();
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[1]!(new Response(tiny));
    expect(await c.ended).not.toBe('AbortError');
    await start().ended;
    expect(signals).toHaveLength(2);
    vi.unstubAllGlobals();
    fetched.mockRestore();
  });
});
