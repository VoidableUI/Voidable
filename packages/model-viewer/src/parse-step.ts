// SPDX-License-Identifier: MIT
//
// Reads a STEP file with the WebAssembly module in `step.wasm.gz` (its source is `step/` in the repository).
// Imported when the first STEP file is loaded; the module is fetched then too.
import { ModelError } from './format.js';
import { limitParts, type VoidModelMesh, type VoidModelMeshData } from './mesh.js';
import { inWorker } from './run-worker.js';

/** What the module exports. Every file gets an instance of its own: a trap leaves nothing behind. */
interface StepModule {
  memory: WebAssembly.Memory;
  /** Room for a file of this many bytes. */
  alloc(bytes: number): number;
  /** Leaves out the solid with this entity id. */
  skip(item: number): void;
  /** Reads the solids one after another, so that `current` can tell which one failed. */
  careful(): void;
  /** The solid being read when the module trapped, or 0. */
  current(): number;
  /** Reads the file and returns the length of the answer. */
  read(): number;
  answer(): number;
}

interface Head {
  error?: string;
  /** What is missing from the meshes, and why. */
  notes?: string[];
  meshes?: Array<{ name: string; color: string | null; opacity: number; positions: number; normals: number; indices: number }>;
}

/** Solids that may bring the reader down before the file counts as unreadable. */
const MAX_FAILURES = 20;

/**
 * The module as it is served: gzipped, as this package ships it, or not, when the server unpacks `.gz` files with
 * a `Content-Encoding` or the application has unpacked it.
 */
async function unpack(bytes: ArrayBuffer): Promise<ArrayBuffer> {
  const [a, b] = new Uint8Array(bytes);
  if (a !== 0x1f || b !== 0x8b) return bytes;
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

/** Fetches and compiles the module, with any content type. */
export async function compileStep(url: string, signal?: AbortSignal): Promise<WebAssembly.Module> {
  let bytes: ArrayBuffer;
  try {
    const response = await fetch(url, { signal, credentials: 'same-origin' });
    if (!response.ok) throw new Error(`the server answered ${response.status}`);
    bytes = await response.arrayBuffer();
  } catch (error) {
    signal?.throwIfAborted();
    throw new ModelError('FETCH_FAILED', `The STEP reader ${url}: ${error instanceof Error ? error.message : String(error)}`);
  }
  try {
    return await WebAssembly.compile(await unpack(bytes));
  } catch (error) {
    // Also what a Content Security Policy without 'wasm-unsafe-eval' ends in.
    throw new ModelError('PARSE_FAILED', `The STEP reader ${url} did not start: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** Copies the answer out of the module's memory. */
function take({ memory, answer }: StepModule, length: number): VoidModelMeshData {
  const start = answer() >>> 0;
  const headLength = new DataView(memory.buffer).getUint32(start, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(memory.buffer, start + 4, headLength))) as Head;
  if (head.error !== undefined) throw new ModelError('PARSE_FAILED', head.error);
  let at = start + 4 + headLength;
  if ((length >>> 0) < 4 + headLength) throw new ModelError('PARSE_FAILED', 'The STEP reader gave no answer.');
  limitParts(head.meshes!.length);
  const next = (count: number): ArrayBuffer => memory.buffer.slice(at, (at += count * 4)) as ArrayBuffer;
  const meshes = head.meshes!.map((m): VoidModelMesh => {
    const positions = new Float32Array(next(m.positions));
    const normals = m.normals ? new Float32Array(next(m.normals)) : undefined;
    const indices = new Uint32Array(next(m.indices));
    return { name: m.name || undefined, positions, normals, indices, color: m.color ?? undefined, opacity: m.opacity < 1 ? m.opacity : undefined };
  });
  return { meshes, units: 'mm', warnings: head.notes };
}

/** Reads a file. A solid that brings the reader down is left out, and the others are read again. */
export async function parseStep(module: WebAssembly.Module, buffer: ArrayBuffer): Promise<VoidModelMeshData> {
  const skipped: number[] = [];
  let careful = false;
  for (;;) {
    const reader = (await WebAssembly.instantiate(module, {})).exports as unknown as StepModule;
    try {
      // First, because growing the memory detaches its buffer.
      const start = reader.alloc(buffer.byteLength) >>> 0;
      new Uint8Array(reader.memory.buffer, start, buffer.byteLength).set(new Uint8Array(buffer));
      if (careful) reader.careful();
      for (const item of skipped) reader.skip(item);
      return take(reader, reader.read());
    } catch (error) {
      if (error instanceof ModelError) throw error;
      const item = reader.current();
      if (item) skipped.push(item);
      // Trapped twice outside any solid, or in too many of them.
      if ((!item && careful) || skipped.length > MAX_FAILURES) throw new ModelError('PARSE_FAILED', `The STEP reader failed: ${error instanceof Error ? error.message : String(error)}`);
      careful = true;
    }
  }
}

/** Reads a file in a worker, or in the page where no worker starts. `buffer` is handed over: do not use it afterwards. */
export async function readStep(module: WebAssembly.Module, buffer: ArrayBuffer, signal: AbortSignal): Promise<VoidModelMeshData> {
  const data = await inWorker(() => new Worker(new URL('./step-worker.js', import.meta.url), { type: 'module' }), { module, buffer }, [buffer], signal);
  return data ?? parseStep(module, buffer);
}
