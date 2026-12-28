// SPDX-License-Identifier: MIT
import { parseStep } from './parse-step.js';
import { answer } from './run-worker.js';

answer(({ module, buffer }: { module: WebAssembly.Module; buffer: ArrayBuffer }) => parseStep(module, buffer));
