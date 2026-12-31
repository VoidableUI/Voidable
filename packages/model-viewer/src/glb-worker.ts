// SPDX-License-Identifier: MIT
import { parseGlb } from './parse-glb.js';
import { answer } from './run-worker.js';

answer(({ buffer }: { buffer: ArrayBuffer }) => parseGlb(buffer));
