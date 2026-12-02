// @vitest-environment node
import { createWorker, OEM } from 'tesseract.js';
import { describe, expect, it } from 'vitest';
import { meanConfidence, ocrBlocksFromTesseract } from './ocr';
import { pageImageFile } from './page-image';
import { readPdfPageImages } from './pdf';

// Image en adresse « data: » (base64), comprise par tesseract.js sous Node ; aucun accès direct au disque ici.
const IMAGES = import.meta.glob<string>('../../../../tests/fixtures/imports/ocr/*.{png,pdf}', { eager: true, query: '?inline', import: 'default' });
const bytesOf = (dataUrl: string) => Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0));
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

  it('lit un PDF scanné : JPEG couché remis debout (EXIF), page en niveaux de gris tournée de 180° (ADR-0047)', async () => {
    const worker = await createWorker('fra', OEM.LSTM_ONLY, { langPath: LANG_PATH, gzip: true, cacheMethod: 'none' });
    try {
      const pdf = Object.entries(IMAGES).find(([path]) => path.endsWith('/scan.pdf'))?.[1];
      if (!pdf) throw new Error('PDF de référence absent');
      const scan = readPdfPageImages(bytesOf(pdf));
      expect(scan.images.map((i) => [i.page, i.kind, i.rotation])).toEqual([
        [1, 'jpeg', 90],
        [2, 'gray', 0],
      ]);
      const texts: string[] = [];
      for (const image of scan.images) {
        const { data } = await worker.recognize(pageImageFile(image).bytes, {}, { text: false, blocks: true });
        const blocks = ocrBlocksFromTesseract(data, image.page);
        expect(meanConfidence(blocks)).toBeGreaterThan(85);
        texts.push(...blocks.map((b) => `${b.page} ${b.text}`));
      }
      expect(texts).toEqual([
        '1 Pagnes tissés à Ouagadougou.\nCommandez sur WhatsApp.',
        '1 Livraison offerte le samedi.',
        '2 Boutique ouverte du lundi au samedi.',
        '2 Paiement à la livraison.',
      ]);
    } finally {
      await worker.terminate();
    }
  }, 90000);
});
