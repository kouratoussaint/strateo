import { exceedsImageLimits, readImageHeader } from '../lib/image-header';

/**
 * Logos (ADR-0033) : l'image choisie est réduite sur l'appareil à 400 px au plus de côté, réencodée en PNG (ce qui
 * supprime ses métadonnées, dont une éventuelle position GPS) et refusée au-delà de 200 Ko. Rien n'est envoyé avant.
 */

/** Côté maximal du logo réduit, en pixels (jamais agrandi). */
export const LOGO_MAX_SIDE = 400;
/** Poids maximal du PNG réduit (contrôlé aussi par le serveur : private.is_logo_png). */
export const LOGO_MAX_BYTES = 200 * 1024;
/** Poids maximal du fichier choisi, avant réduction. */
export const LOGO_INPUT_MAX_BYTES = 10 * 1024 * 1024;

export type Logo = {
  /** PNG en base64 (sans préfixe « data: »). */
  readonly png: string;
  readonly sha256: string;
};

export type LogoErrorKind = 'type' | 'input_too_big' | 'unreadable' | 'too_big';

export class LogoError extends Error {
  constructor(readonly kind: LogoErrorKind) {
    super(kind);
    this.name = 'LogoError';
  }
}

export const LOGO_ERROR_MESSAGES: Readonly<Record<LogoErrorKind, string>> = {
  type: 'Format non pris en charge : choisissez une image PNG, JPEG ou WebP.',
  input_too_big: 'Image trop lourde ou trop grande (10 Mo et 8 192 px de côté au plus).',
  unreadable: 'Image illisible : le fichier est peut-être endommagé.',
  too_big: 'Logo trop détaillé, même réduit à 400 px (200 Ko au plus) : essayez une version plus simple du logo.',
};

export type ImageFormat = 'png' | 'jpeg' | 'webp';

/** Format reconnu par la signature du fichier (jamais par son nom ou son type déclaré). */
export function sniffImage(bytes: Uint8Array): ImageFormat | null {
  const at = (i: number) => bytes[i] ?? -1;
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => at(i) === b)) return 'png';
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return 'jpeg';
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  return null;
}

/** Dimensions réduites (proportions conservées, jamais agrandies). */
export function fitWithin(width: number, height: number, max = LOGO_MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Adresse affichable d'un logo (aperçu à l'écran). */
export const logoDataUrl = (logo: Logo): string => `data:image/png;base64,${logo.png}`;

/** Décodage et réduction de l'image (remplaçable en test : jsdom ne dessine pas). */
export interface LogoCodec {
  /** Image décodée, réduite à `max` px au plus de côté, réencodée en PNG. Rejette si l'image est illisible. */
  toPng(bytes: Uint8Array, format: ImageFormat, max: number): Promise<Uint8Array>;
}

/** Navigateur : décodage natif, dessin sur un canevas, export PNG (transparence conservée). */
export const browserLogoCodec: LogoCodec = {
  async toPng(bytes, format, max) {
    const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: `image/${format}` }));
    try {
      const size = fitWithin(bitmap.width, bitmap.height, max);
      const canvas = document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('canevas indisponible');
      context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, 0, 0, size.width, size.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('export PNG impossible');
      return new Uint8Array(await blob.arrayBuffer());
    } finally {
      bitmap.close();
    }
  },
};

/** Prépare un logo à partir du fichier choisi : contrôles, réduction, empreinte. */
export async function prepareLogo(bytes: Uint8Array, codec: LogoCodec): Promise<Logo> {
  if (bytes.length > LOGO_INPUT_MAX_BYTES) throw new LogoError('input_too_big');
  const format = sniffImage(bytes);
  if (!format) throw new LogoError('type');
  // Dimensions lues dans l'en-tête avant tout décodage (ADR-0052).
  const header = readImageHeader(bytes);
  if (header === null) throw new LogoError('unreadable');
  if (exceedsImageLimits(header)) throw new LogoError('input_too_big');
  let png: Uint8Array;
  try {
    png = await codec.toPng(bytes, format, LOGO_MAX_SIDE);
  } catch {
    throw new LogoError('unreadable');
  }
  if (sniffImage(png) !== 'png') throw new LogoError('unreadable');
  if (png.length > LOGO_MAX_BYTES) throw new LogoError('too_big');
  return { png: toBase64(png), sha256: await sha256Hex(png) };
}
