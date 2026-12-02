import { analyzeImage } from '@strateo/visual-engine';
import { sha256Hex } from '../brand/logo';
import type { ImageDecoder } from '../lab/decode-image';
import type { ImageDraft } from './draft';

/** Nombre maximal de visuels par audit (analyse sur l'appareil). */
export const MAX_AUDIT_IMAGES = 20;

/**
 * Analyse d'un visuel publié sur l'appareil (ADR-0035) : pixels lus localement, mesures du moteur visuel avec les
 * couleurs du kit de marque. Ni le fichier ni ses pixels ne sont conservés : seulement son nom, son empreinte et les
 * mesures utiles à l'audit.
 */
export async function analyzeAuditImage(
  file: File,
  decode: ImageDecoder,
  brandColors: readonly string[],
  key: string,
): Promise<ImageDraft> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const image = await decode(file);
  const a = analyzeImage(image, brandColors.length > 0 ? { brandColors } : {});
  return {
    key,
    name: file.name,
    sha256: await sha256Hex(bytes),
    width: a.width,
    height: a.height,
    brandCoverage: a.brandCoverage,
    darkClipping: a.darkClipping,
    lightClipping: a.lightClipping,
    formats: a.formats.map((f) => ({ platform: f.platform, meetsRecommendedSize: f.meetsRecommendedSize })),
  };
}
