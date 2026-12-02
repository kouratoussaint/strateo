import { MAX_SIDE, type RgbaImage } from '@strateo/visual-engine';
import { exceedsImageLimits, readImageHeader } from '../lib/image-header';

export type ImageDecoder = (file: Blob) => Promise<RgbaImage>;

export class ImageDecodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageDecodeError';
  }
}

/**
 * Décode une image dans le navigateur, sans envoi réseau : orientation EXIF appliquée,
 * pixels RGBA 8 bits non prémultipliés (getImageData), comme l'attend visual-engine.
 */
/** Fichier image accepté pour l'analyse (au-delà : refusé avant toute lecture des pixels). */
export const IMAGE_MAX_BYTES = 30 * 1024 * 1024;

const unreadable = () => new ImageDecodeError('Ce fichier n’a pas pu être lu comme une image (formats courants : JPEG, PNG, WebP).');
const tooLarge = (w: number, h: number) => new ImageDecodeError(`Image trop grande (${w} × ${h} px) : ${MAX_SIDE} px de côté au plus.`);

export const decodeImageInBrowser: ImageDecoder = async (file) => {
  if (file.size > IMAGE_MAX_BYTES) throw new ImageDecodeError('Image trop lourde (30 Mo au plus).');
  // Dimensions lues dans l'en-tête avant tout décodage (ADR-0052) : une petite image peut annoncer des milliards de
  // pixels.
  const header = readImageHeader(new Uint8Array(await file.arrayBuffer()));
  if (header === null) throw unreadable();
  if (exceedsImageLimits(header)) throw tooLarge(header.width, header.height);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image', premultiplyAlpha: 'none', colorSpaceConversion: 'default' });
  } catch {
    throw unreadable();
  }
  try {
    const { width, height } = bitmap;
    if (exceedsImageLimits({ width, height })) throw tooLarge(width, height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
    if (ctx === null) throw new ImageDecodeError('Le navigateur ne permet pas de lire les pixels de cette image.');
    ctx.drawImage(bitmap, 0, 0);
    const { data } = ctx.getImageData(0, 0, width, height);
    return { width, height, data };
  } finally {
    bitmap.close();
  }
};
