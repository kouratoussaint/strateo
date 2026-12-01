import { defineConfig } from 'vitest/config';

// Moteurs du monorepo lus depuis leur source TypeScript (condition « strateo-source »), sans compilation préalable.
const conditions = ['strateo-source', 'module', 'node', 'import', 'default'];

export default defineConfig({
  resolve: { conditions },
  ssr: { resolve: { conditions, externalConditions: ['strateo-source'] } },
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
  },
});
