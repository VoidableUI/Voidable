import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      reporter: ['text-summary', 'json-summary', 'html'],
      reportsDirectory: 'coverage',
    },
    environment: 'happy-dom',
    // Without it a garbage collection ends happy-dom's mutation observers, and with them the colouring under test.
    setupFiles: ['../ui/tests/setup/happy-dom-mutation-observer.ts'],
    // The first test of a language loads its grammar and compiles its patterns: half a second of computing for the
    // large ones, and many times that on a busy machine. The limit is for a test that hangs.
    testTimeout: 30_000,
  },
});
