import { describe, expect, it } from 'vitest';
import { meanConfidence, normalizeOcrText, OCR_LIMITS, ocrBlocksFromTesseract } from './ocr';

const box = (y0: number, y1: number, x0 = 10, x1 = 400) => ({ x0, y0, x1, y1 });
const line = (text: string, y0: number, confidence = 90) => ({ text: `${text}\n`, confidence, bbox: box(y0, y0 + 40) });

describe('lecture du texte d’une image (OCR, ADR-0044)', () => {
  it('texte normalisé : lignes gardées, espaces superflus et lignes vides retirés', () => {
    expect(normalizeOcrText('  Pagnes   tissés\u00a0à  Ouaga \n\n Commandez\tsur WhatsApp \n')).toBe('Pagnes tissés à Ouaga\nCommandez sur WhatsApp');
  });

  it('paragraphes de Tesseract découpés aux grands écarts ; bruit écarté ; confiance pondérée et bornée', () => {
    const data = {
      blocks: [
        {
          paragraphs: [
            {
              text: 'ignoré : les lignes priment',
              confidence: 50,
              bbox: box(0, 300),
              lines: [line('Pagnes tissés à Ouagadougou.', 40, 96), line('Commandez sur WhatsApp.', 92, 90), line('Livraison offerte.', 204, 60)],
            },
            { text: '— — |', confidence: 30, bbox: box(320, 340) },
            { text: 'Sans lignes détaillées', confidence: 140, bbox: box(360, 400) },
          ],
        },
      ],
    };
    const blocks = ocrBlocksFromTesseract(data, 2);
    expect(blocks.map((b) => b.text)).toEqual(['Pagnes tissés à Ouagadougou.\nCommandez sur WhatsApp.', 'Livraison offerte.', 'Sans lignes détaillées']);
    expect(blocks[0]).toMatchObject({ page: 2, bbox: { x0: 10, y0: 40, x1: 400, y1: 132 } });
    // 28 caractères à 96, 23 à 90 → moyenne pondérée.
    expect(blocks[0]?.confidence).toBeCloseTo((28 * 96 + 23 * 90) / 51, 9);
    expect(blocks[1]?.confidence).toBe(60);
    expect(blocks[2]?.confidence).toBe(100);
    expect(ocrBlocksFromTesseract({ blocks: null }, 1)).toEqual([]);
  });

  it('au plus 200 paragraphes ; confiance moyenne pondérée, nulle sans texte', () => {
    const many = { blocks: [{ paragraphs: Array.from({ length: 250 }, (_, i) => ({ text: `Ligne ${i}`, confidence: 80, bbox: box(i * 50, i * 50 + 40) })) }] };
    expect(ocrBlocksFromTesseract(many, 1)).toHaveLength(OCR_LIMITS.maxBlocks);
    expect(meanConfidence([{ text: 'abcd', confidence: 90 }, { text: 'ab', confidence: 60 }])).toBe(80);
    expect(meanConfidence([])).toBeNull();
  });
});
