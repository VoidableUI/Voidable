// SPDX-License-Identifier: MIT
//
// Reads an STL or OBJ, a large one in a worker. Imported when the first one is loaded.
import type { VoidModelMeshData } from './mesh.js';
import { inWorker } from './run-worker.js';

/** Smaller files are read in the page: starting a worker takes longer than they do. */
export const WORKER_BYTES = 1 << 20;

/** `buffer` is handed over: do not use it afterwards. */
export async function readMesh(format: 'stl' | 'obj', buffer: ArrayBuffer, signal: AbortSignal): Promise<VoidModelMeshData> {
  if (buffer.byteLength >= WORKER_BYTES) {
    const data = await inWorker(() => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), { format, buffer }, [buffer], signal);
    if (data) return data;
  }
  return (await import('./parse-mesh.js')).parseMesh(format, buffer);
}
