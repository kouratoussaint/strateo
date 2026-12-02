/**
 * Lecture du texte d'une image (OCR, ADR-0044) : types communs et conversion des résultats de Tesseract.
 * Le moteur lui-même (tesseract.js) est chargé à la demande dans ocr-tesseract.ts.
 */

/** Paragraphe lu : texte normalisé, confiance de Tesseract (0–100), position dans l'image (pixels). */
export type OcrBlock = {
  readonly text: string;
  readonly page: number;
  readonly confidence: number;
  readonly bbox: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };
};

export interface OcrEngine {
  /** Paragraphes lus dans l'image, dans l'ordre de lecture ; l'image ne quitte pas l'appareil. */
  recognize(image: Blob, page: number): Promise<OcrBlock[]>;
}

/** En dessous : paragraphe signalé « à vérifier attentivement ». */
export const OCR_LOW_CONFIDENCE = 70;

/** Limites : taille du fichier et nombre de paragraphes proposés. */
export const OCR_LIMITS = { maxBytes: 10 * 1024 * 1024, maxBlocks: 200 } as const;

export class OcrError extends Error {
  constructor(readonly kind: 'too_large' | 'unreadable' | 'unavailable' | 'no_text') {
    super(kind);
    this.name = 'OcrError';
  }
}

export const OCR_ERROR_MESSAGES: Readonly<Record<OcrError['kind'], string>> = {
  too_large: 'Image trop lourde : 10 Mo au maximum.',
  unreadable: 'Cette image n’a pas pu être lue (formats acceptés : PNG, JPEG, WebP).',
  unavailable: 'Le module de lecture n’a pas pu être chargé. Vérifiez votre connexion (il est téléchargé au premier usage) puis réessayez.',
  no_text: 'Aucun texte n’a été reconnu dans cette image.',
};

type Bbox = OcrBlock['bbox'];
type TesseractLine = { readonly text: string; readonly confidence: number; readonly bbox: Bbox };

/** Structure minimale des résultats de Tesseract utilisée ici (blocs → paragraphes → lignes). */
export type TesseractParagraphs = {
  readonly blocks?:
    | readonly {
        readonly paragraphs?: readonly {
          readonly text: string;
          readonly confidence: number;
          readonly bbox: Bbox;
          readonly lines?: readonly TesseractLine[];
        }[];
      }[]
    | null;
};

/** Texte d'un paragraphe : lignes conservées, espaces superflus retirés, lignes vides supprimées. */
export function normalizeOcrText(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .filter((line) => line !== '')
    .join('\n');
}

/**
 * Écart vertical (rapporté à la hauteur des lignes) au-delà duquel deux lignes d'un même paragraphe de Tesseract sont
 * séparées : Tesseract regroupe souvent des paragraphes espacés (bio, puis mentions) en un seul.
 */
export const OCR_PARAGRAPH_GAP = 0.75;

/** Découpe les lignes d'un paragraphe de Tesseract aux grands écarts verticaux. */
function splitLines(lines: readonly TesseractLine[]): TesseractLine[][] {
  const groups: TesseractLine[][] = [];
  let current: TesseractLine[] = [];
  let previous: TesseractLine | null = null;
  for (const line of lines) {
    if (previous) {
      const gap = line.bbox.y0 - previous.bbox.y1;
      const height = (line.bbox.y1 - line.bbox.y0 + previous.bbox.y1 - previous.bbox.y0) / 2;
      if (height > 0 && gap > OCR_PARAGRAPH_GAP * height) {
        groups.push(current);
        current = [];
      }
    }
    current.push(line);
    previous = line;
  }
  if (current.length > 0) groups.push(current);
  return groups;
}

function merge(lines: readonly TesseractLine[]): { text: string; confidence: number; bbox: Bbox } {
  return {
    text: lines.map((l) => l.text).join('\n'),
    confidence: meanConfidence(lines.map((l) => ({ text: l.text.trim(), confidence: l.confidence }))) ?? 0,
    bbox: {
      x0: Math.min(...lines.map((l) => l.bbox.x0)),
      y0: Math.min(...lines.map((l) => l.bbox.y0)),
      x1: Math.max(...lines.map((l) => l.bbox.x1)),
      y1: Math.max(...lines.map((l) => l.bbox.y1)),
    },
  };
}

/** Paragraphes non vides, dans l'ordre de lecture, au plus OCR_LIMITS.maxBlocks. */
export function ocrBlocksFromTesseract(data: TesseractParagraphs, page: number): OcrBlock[] {
  const out: OcrBlock[] = [];
  for (const block of data.blocks ?? []) {
    for (const p of block.paragraphs ?? []) {
      const parts = p.lines && p.lines.length > 0 ? splitLines(p.lines).map(merge) : [p];
      for (const part of parts) {
        const text = normalizeOcrText(part.text);
        // Un paragraphe sans lettre ni chiffre (bruit, traits, icônes) n'est pas proposé.
        if (!/[\p{L}\p{N}]/u.test(text)) continue;
        out.push({ text, page, confidence: Math.max(0, Math.min(100, part.confidence)), bbox: part.bbox });
        if (out.length >= OCR_LIMITS.maxBlocks) return out;
      }
    }
  }
  return out;
}

/** Confiance moyenne pondérée par la longueur du texte (0–100), null sans paragraphe. */
export function meanConfidence(blocks: readonly Pick<OcrBlock, 'text' | 'confidence'>[]): number | null {
  let weight = 0;
  let sum = 0;
  for (const b of blocks) {
    weight += b.text.length;
    sum += b.confidence * b.text.length;
  }
  return weight === 0 ? null : sum / weight;
}
