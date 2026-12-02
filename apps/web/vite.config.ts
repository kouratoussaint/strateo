import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defaultClientConditions, defaultServerConditions, loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

/** Configuration PUBLIQUE du projet Supabase (URL + clé publishable, ADR-0008) : valeur par défaut des builds. */
const publicSupabase = JSON.parse(readFileSync(new URL('../../config/supabase.public.json', import.meta.url), 'utf8')) as {
  url: string;
  publishableKey: string;
};

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      // Les paquets du monorepo exposent leur source TypeScript sous la condition « strateo-source » :
      // pas de compilation préalable des moteurs pour le développement, les tests et le build Web.
      conditions: ['strateo-source', ...defaultClientConditions],
    },
    // Même règle pour les tests exécutés dans l'environnement Node (rendu PDF) : source des moteurs, pas de dist.
    ssr: { resolve: { conditions: ['strateo-source', ...defaultServerConditions], externalConditions: ['strateo-source'] } },
    // Les tests n'utilisent jamais le projet distant : les services y sont remplacés par des doubles.
    define:
      mode === 'test'
        ? {}
        : {
            'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(env.VITE_SUPABASE_URL || publicSupabase.url),
            'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(
              env.VITE_SUPABASE_PUBLISHABLE_KEY || publicSupabase.publishableKey,
            ),
          },
    build: {
      target: 'es2022',
      sourcemap: true,
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      // Parcours complets (plusieurs écrans chargés à la demande) : marge pour les machines chargées.
      testTimeout: 30000,
    },
  };
});
