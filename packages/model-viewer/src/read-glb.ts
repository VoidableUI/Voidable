// SPDX-License-Identifier: MIT
//
// Reads a GLB in a worker, or in the page where no worker starts. Imported when the first one is loaded.
import type { VoidModelMeshData } from './mesh.js';
import { inWorker } from './run-worker.js';

/** `buffer` is handed over: do not use it afterwards. */
export async function readGlb(buffer: ArrayBuffer, signal: AbortSignal): Promise<VoidModelMeshData> {
  const data = await inWorker(() => new Worker(new URL('./glb-worker.js', import.meta.url), { type: 'module' }), { buffer }, [buffer], signal);
  return data ?? (await import('./parse-glb.js')).parseGlb(buffer);
}
