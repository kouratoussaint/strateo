import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defaultClientConditions, defaultServerConditions, loadEnv } from 'vite';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { strateoOcrAssets } from './pwa/ocr-assets';
import { strateoServiceWorker } from './pwa/plugin';

/** Configuration PUBLIQUE du projet Supabase (URL + clé publishable, ADR-0008) : valeur par défaut des builds. */
const publicSupabase = JSON.parse(readFileSync(new URL('../../config/supabase.public.json', import.meta.url), 'utf8')) as {
  url: string;
  publishableKey: string;
};

/**
 * Empreinte de la couche de données (src/data, hors tests) : la copie des données sur l'appareil (ADR-0031) écrite
 * par une version dont la forme des données diffère est ignorée. Inchangée d'une version à l'autre sinon.
 */
const appVersion = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version;

function dataSchema(): string {
  const dir = new URL('./src/data/', import.meta.url);
  const hash = createHash('sha256');
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.ts') && !n.endsWith('.test.ts')).sort()) {
    hash.update(name).update('\0').update(readFileSync(new URL(name, dir))).update('\0');
  }
  return hash.digest('hex').slice(0, 16);
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Lecture de texte (OCR, ADR-0044) : moteur et données servis par l'application, jamais par un CDN.
      strateoOcrAssets(),
      // Application chargeable sans réseau (ADR-0030) : service worker généré au build.
      strateoServiceWorker({
        publicDir: fileURLToPath(new URL('./public', import.meta.url)),
        template: fileURLToPath(new URL('./pwa/sw-template.js', import.meta.url)),
        // Rapport PDF (moteur de rendu et polices), alphabets non latins et logo horizontal (non affiché par
        // l'application) : mis en cache à la première utilisation plutôt qu'à l'installation (données mobiles).
        // Lecture de texte (OCR) : module, moteur et données de langue, à la première lecture d'une capture.
        onDemandModules: [/\/src\/report\/download\.ts$/, /[\\/]tesseract\.js[\\/]/],
        onDemandPaths: [/^\/pdf\//, /^\/ocr\//, /^\/assets\/inter-(cyrillic|cyrillic-ext|greek|greek-ext|vietnamese)-/, /^\/brand\/logo_horizontal/],
        // Sons désactivés par défaut : téléchargés seulement s'ils sont activés (ADR-0028), jamais par le worker.
        ignoredPaths: [/^\/sounds\//],
      }),
    ],
    resolve: {
      // Les paquets du monorepo exposent leur source TypeScript sous la condition « strateo-source » :
      // pas de compilation préalable des moteurs pour le développement, les tests et le build Web.
      conditions: ['strateo-source', ...defaultClientConditions],
    },
    // Même règle pour les tests exécutés dans l'environnement Node (rendu PDF) : source des moteurs, pas de dist.
    ssr: { resolve: { conditions: ['strateo-source', ...defaultServerConditions], externalConditions: ['strateo-source'] } },
    // Les tests n'utilisent jamais le projet distant : les services y sont remplacés par des doubles.
    define: {
      // Version de l'application (package.json), comparée aux versions publiées par l'administration (ADR-0038).
      'import.meta.env.VITE_APP_VERSION': JSON.stringify(appVersion),
      ...(mode === 'test'
        ? {}
        : {
            'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(env.VITE_SUPABASE_URL || publicSupabase.url),
            'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(
              env.VITE_SUPABASE_PUBLISHABLE_KEY || publicSupabase.publishableKey,
            ),
            'import.meta.env.VITE_DATA_SCHEMA': JSON.stringify(dataSchema()),
          }),
    },
    build: {
      target: 'es2022',
      sourcemap: true,
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}', 'pwa/**/*.test.ts'],
      // Parcours complets (plusieurs écrans chargés à la demande) : marge pour les machines chargées.
      testTimeout: 30000,
    },
  };
});
