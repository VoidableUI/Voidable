// SPDX-License-Identifier: MIT
//
// Reads G-code in a worker, which a newer model ends. Imported when the first one is loaded.
import { withBounds, type VoidModelMeshData } from './mesh.js';
import type { GcodeData } from './parse-gcode.js';
import { inWorker } from './run-worker.js';

export async function readGcode(file: Blob, signal: AbortSignal): Promise<VoidModelMeshData> {
  const data = (await inWorker(() => new Worker(new URL('./gcode-worker.js', import.meta.url), { type: 'module' }), { file }, [], signal)) ?? (await (await import('./parse-gcode.js')).parseGcode(file, signal));
  const { bounds, part } = data as GcodeData;
  return withBounds(data, bounds, part);
}
