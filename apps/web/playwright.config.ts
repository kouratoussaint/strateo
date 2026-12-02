import { defineConfig } from '@playwright/test';

/**
 * Mise en page (phase 10, WCAG 1.4.10), mouvement (phase 11) et démarrage (phase 12) dans un vrai navigateur : banc d'essai servi par Vite en développement, avec
 * les doubles de test (aucun accès au projet distant). Chromium de Playwright en CI ; ailleurs, `REFLOW_CHROME` peut
 * désigner un Chrome déjà installé.
 */
const port = 5179;

export default defineConfig({
  testDir: './reflow',
  testMatch: '*.e2e.ts',
  timeout: 60_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    launchOptions: process.env.REFLOW_CHROME ? { executablePath: process.env.REFLOW_CHROME } : {},
  },
  webServer: [
    {
      command: `pnpm exec vite --host 127.0.0.1 --port ${port} --strictPort`,
      url: `http://127.0.0.1:${port}/reflow/index.html`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    // Build de production (dist, à construire avant) pour la mesure du démarrage (ADR-0052).
    {
      command: 'pnpm exec vite preview --host 127.0.0.1 --port 5180 --strictPort',
      url: 'http://127.0.0.1:5180/',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
