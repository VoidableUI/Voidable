// SPDX-License-Identifier: MIT
import { parseGcode } from './parse-gcode.js';
import { answer } from './run-worker.js';

answer(({ file }: { file: Blob }) => parseGcode(file));
