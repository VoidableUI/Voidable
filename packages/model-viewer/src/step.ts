// SPDX-License-Identifier: MIT
//
// The STEP format. What reads it, 7 MB of WebAssembly, is fetched when the first STEP file is loaded.
import { isStep } from './format.js';
import type { VoidModelFormat } from './registry.js';

export interface VoidModelStepOptions {
  /** Where `step.wasm.gz` is served. By default beside this package's own files, where a bundler puts it. */
  wasmUrl?: string | URL;
}

/** How long the compiled reader stays after the last file that needed it. */
const KEEP_MS = 60_000;

/** Settles as `promise` does, or rejects as soon as the signal is aborted. */
function unlessAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const onAbort = (): void => reject(signal.reason as Error);
    if (signal.aborted) onAbort();
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/** The STEP format, for `VoidModelViewer.registerFormat` when the reader is served from another address. */
export function stepFormat({ wasmUrl }: VoidModelStepOptions = {}): VoidModelFormat {
  /** For the files that follow. Not a WeakRef: WebKit collects the module between one file and the next. */
  let kept: WebAssembly.Module | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const keep = (module: WebAssembly.Module): void => {
    kept = module;
    clearTimeout(timer);
    timer = setTimeout(() => { kept = null; }, KEEP_MS);
  };
  /** The download under way: views that start together share it, and it stops when the last of them gives up. */
  let coming: { module: Promise<WebAssembly.Module>; stop: AbortController; users: number } | null = null;

  async function reader(signal: AbortSignal): Promise<WebAssembly.Module> {
    const { compileStep } = await import('./parse-step.js');
    signal.throwIfAborted();
    if (kept) {
      keep(kept);
      return kept;
    }
    if (!coming) {
      const url = wasmUrl ? new URL(wasmUrl, document.baseURI) : new URL('./step.wasm.gz', import.meta.url);
      const stop = new AbortController();
      const module = compileStep(url.href, stop.signal);
      module.then(keep, () => {});
      coming = { module, stop, users: 0 };
    }
    const mine = coming;
    mine.users++;
    try {
      return await unlessAborted(mine.module, signal);
    } finally {
      if (!--mine.users) {
        mine.stop.abort();
        if (coming === mine) coming = null;
      }
    }
  }

  return {
    name: 'step',
    extensions: ['step', 'stp'],
    sniff: isStep,
    async load(buffer, signal) {
      const module = await reader(signal);
      return (await import('./parse-step.js')).readStep(module, buffer, signal);
    },
  };
}
