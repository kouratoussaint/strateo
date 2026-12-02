import type { Worker } from 'tesseract.js';
import { OcrError, ocrBlocksFromTesseract, type OcrEngine } from './ocr';

/** Emplacement des fichiers OCR servis par l'application (pwa/ocr-assets.ts), jamais un CDN. */
const OCR_BASE = '/ocr';

let worker: Promise<Worker> | null = null;

/** Moteur Tesseract (LSTM, français), créé au premier usage puis réutilisé. */
function getWorker(): Promise<Worker> {
  worker ??= (async () => {
    const { createWorker, OEM } = await import('tesseract.js');
    return createWorker('fra', OEM.LSTM_ONLY, {
      workerPath: `${OCR_BASE}/worker.min.js`,
      corePath: OCR_BASE,
      langPath: `${OCR_BASE}/lang`,
      workerBlobURL: false,
      gzip: true,
    });
  })().catch((e: unknown) => {
    worker = null;
    throw e;
  });
  return worker;
}

/** Lecture sur l'appareil avec tesseract.js (ADR-0044). */
export const tesseractOcr: OcrEngine = {
  async recognize(image, page) {
    let w: Worker;
    try {
      w = await getWorker();
    } catch {
      throw new OcrError('unavailable');
    }
    try {
      const { data } = await w.recognize(image, {}, { text: false, blocks: true });
      return ocrBlocksFromTesseract(data, page);
    } catch {
      throw new OcrError('unreadable');
    }
  },
};
