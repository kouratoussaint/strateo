import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';

const require = createRequire(import.meta.url);

/** Variantes du moteur Tesseract (LSTM seul) : la bonne est choisie selon le processeur (SIMD). */
export const OCR_CORE_FILES = ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'] as const;

/**
 * Fichiers de la lecture de texte (OCR, ADR-0044) servis par l'application elle-même, jamais par un CDN :
 * chemin servi (sans « / » initial) → fichier d'origine dans les dépendances.
 */
export function ocrAssetFiles(): ReadonlyMap<string, string> {
  const tesseract = dirname(require.resolve('tesseract.js/package.json'));
  const core = dirname(require.resolve('tesseract.js-core/package.json', { paths: [tesseract] }));
  const fra = dirname(require.resolve('@tesseract.js-data/fra/package.json'));
  return new Map<string, string>([
    ['ocr/worker.min.js', join(tesseract, 'dist/worker.min.js')],
    ...OCR_CORE_FILES.map((f): [string, string] => [`ocr/${f}`, join(core, f)]),
    ['ocr/lang/fra.traineddata.gz', join(fra, '4.0.0_best_int/fra.traineddata.gz')],
  ]);
}

/** Avis de licence (Apache-2.0) joints aux fichiers redistribués. */
function notice(): string {
  const tesseract = dirname(require.resolve('tesseract.js/package.json'));
  const core = dirname(require.resolve('tesseract.js-core/package.json', { paths: [tesseract] }));
  return [
    'Lecture de texte (OCR) de Stratéo : Tesseract (moteur et données de langue « fra », tessdata_best intégrées).',
    'tesseract.js et tesseract.js-core : https://github.com/naptha — licence Apache-2.0 ci-dessous.',
    'Données de langue : https://github.com/tesseract-ocr/tessdata_best (Apache-2.0), paquet @tesseract.js-data/fra (MIT).',
    '',
    '--- tesseract.js ---',
    readFileSync(join(tesseract, 'LICENSE.md'), 'utf8'),
    '--- tesseract.js-core ---',
    readFileSync(join(core, 'LICENSE'), 'utf8'),
  ].join('\n');
}

const contentType = (path: string) => (path.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');

/** Copie les fichiers OCR dans le build (dossier « ocr/ ») et les sert en développement. */
export function strateoOcrAssets(): Plugin {
  return {
    name: 'strateo-ocr-assets',
    generateBundle() {
      for (const [fileName, source] of ocrAssetFiles()) this.emitFile({ type: 'asset', fileName, source: readFileSync(source) });
      this.emitFile({ type: 'asset', fileName: 'ocr/NOTICE.txt', source: notice() });
    },
    configureServer(server) {
      const files = ocrAssetFiles();
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0]?.slice(1) ?? '';
        const file = files.get(path);
        if (!file) return next();
        res.setHeader('Content-Type', contentType(path));
        res.end(readFileSync(file));
      });
    },
  };
}
