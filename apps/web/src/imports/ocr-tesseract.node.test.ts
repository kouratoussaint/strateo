// @vitest-environment node
import { createWorker, OEM } from 'tesseract.js';
import { describe, expect, it } from 'vitest';
import { meanConfidence, ocrBlocksFromTesseract } from './ocr';

// Image en adresse « data: » (base64), comprise par tesseract.js sous Node ; aucun accès direct au disque ici.
const IMAGES = import.meta.glob<string>('../../../../tests/fixtures/imports/ocr/*.png', { eager: true, query: '?inline', import: 'default' });
// Données de langue du paquet installé (mêmes fichiers que ceux servis par l'application).
const LANG_PATH = decodeURIComponent(new URL('../../node_modules/@tesseract.js-data/fra/4.0.0_best_int', import.meta.url).pathname);

/**
 * Lecture réelle par Tesseract (ADR-0044), avec les données de langue servies par l'application
 * (@tesseract.js-data/fra, 4.0.0_best_int) : image de référence générée par scripts/ocr/generer_fixture_ocr.py.
 */
describe('Tesseract, lecture réelle (français)', () => {
  it('reconnaît les deux paragraphes d’une capture, accents compris, avec une confiance élevée', async () => {
    const worker = await createWorker('fra', OEM.LSTM_ONLY, { langPath: LANG_PATH, gzip: true, cacheMethod: 'none' });
    try {
      const image = Object.entries(IMAGES).find(([path]) => path.endsWith('/profil.png'))?.[1];
      if (!image) throw new Error('image de référence absente');
      const { data } = await worker.recognize(image, {}, { text: false, blocks: true });
      const blocks = ocrBlocksFromTesseract(data, 1);
      expect(blocks.map((b) => b.text)).toEqual(['Pagnes tissés à Ouagadougou.\nCommandez sur WhatsApp.', 'Livraison offerte le samedi.']);
      expect(blocks.every((b) => b.page === 1 && b.bbox.x1 > b.bbox.x0)).toBe(true);
      expect(meanConfidence(blocks)).toBeGreaterThan(85);
    } finally {
      await worker.terminate();
    }
  }, 60000);
});
