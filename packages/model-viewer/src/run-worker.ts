// SPDX-License-Identifier: MIT
//
// One request to one worker, which is ended afterwards.
import { ModelError, type VoidModelErrorCode } from './format.js';
import { buffersOf, dataOf, measure, type ParsedModel, type VoidModelMeshData } from './mesh.js';

/** What the workers send: `ready` once their script has run, then one answer. */
export type WorkerReply = { ready: true } | { model: ParsedModel } | { code: VoidModelErrorCode; message: string };

/**
 * Sends `request` and resolves to what it reads, or to null when the worker cannot start (a Content Security
 * Policy, a bundler that did not emit the worker file): the caller then parses in the page. `transfer` is
 * handed over only once the worker is running, so after null the caller still has its buffer.
 */
export function inWorker(start: () => Worker, request: unknown, transfer: ArrayBuffer[], signal: AbortSignal): Promise<VoidModelMeshData | null> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    let worker: Worker;
    try {
      worker = start();
    } catch {
      resolve(null);
      return;
    }
    let running = false;
    const stop = (): void => {
      worker.terminate();
      signal.removeEventListener('abort', onAbort);
    };
    const onAbort = (): void => {
      stop();
      reject(signal.reason as Error);
    };
    signal.addEventListener('abort', onAbort);
    worker.onerror = (event) => {
      // Handled here: the page's own error handler has nothing to do with it.
      event.preventDefault();
      stop();
      if (running) reject(new ModelError('PARSE_FAILED', event.message || 'The worker failed.'));
      else resolve(null);
    };
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if ('ready' in data) {
        running = true;
        worker.postMessage(request, transfer);
        return;
      }
      stop();
      if ('model' in data) resolve(dataOf(data.model));
      else reject(new ModelError(data.code, data.message));
    };
  });
}

/** The worker's side: says it is ready, answers one request with `parse`, and makes the triangles ready to draw. */
export function answer<T>(parse: (request: T) => VoidModelMeshData | Promise<VoidModelMeshData>): void {
  const scope = globalThis as unknown as { postMessage(reply: WorkerReply, transfer?: ArrayBuffer[]): void; onmessage: ((event: MessageEvent<T>) => void) | null };
  scope.onmessage = async ({ data }) => {
    try {
      const model = measure(await parse(data), true);
      scope.postMessage({ model }, buffersOf(model));
    } catch (error) {
      scope.postMessage({ code: error instanceof ModelError ? error.code : 'PARSE_FAILED', message: error instanceof Error ? error.message : String(error) });
    }
  };
  scope.postMessage({ ready: true });
}
