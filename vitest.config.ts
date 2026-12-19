import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './'),
      'cloudflare:workers': path.resolve(__dirname, './lib/cloudflare-workers-node.ts'),
    },
  },
  test: {
    environment: 'node',
    testTimeout: 20000,
    // `tests/runners/**` are operator runners (full archive import, repair pass,
    // live probes). They hit the network for hours and must be invoked
    // explicitly via `vitest.runners.config.ts`, never as part of `npm test`.
    exclude: ['node_modules/**', 'dist/**', '.astro/**', 'tests/runners/**', '.freebuff/**'],
  },
});
