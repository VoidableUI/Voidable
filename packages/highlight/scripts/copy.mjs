// SPDX-License-Identifier: MIT
//
// Copies what tsc does not emit into dist/: the stylesheet and the generated grammars.
import { copyFileSync, cpSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
copyFileSync(join(root, 'src/styles.css'), join(root, 'dist/styles.css'));
cpSync(join(root, 'src/grammars'), join(root, 'dist/grammars'), { recursive: true });
