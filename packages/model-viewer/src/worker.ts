// SPDX-License-Identifier: MIT
import { parseMesh } from './parse-mesh.js';
import { answer } from './run-worker.js';

answer(({ format, buffer }: { format: 'stl' | 'obj'; buffer: ArrayBuffer }) => parseMesh(format, buffer));
