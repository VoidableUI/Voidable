#!/usr/bin/env node
import { runCli } from './index.js';

try {
  const code = await runCli(process.argv.slice(2));
  process.exitCode = code;
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`voidable: ${message}\n`);
  process.exitCode = 1;
}
