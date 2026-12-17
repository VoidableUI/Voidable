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
    // The layer contract tests read stylesheets as text (`?raw`); Vitest empties CSS it does not include.
    css: { include: [/\.css\?raw$/] },
  },
});
