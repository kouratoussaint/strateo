import { MAX_PIXELS, MAX_SIDE, type RgbaImage } from '@strateo/visual-engine';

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
export const decodeImageInBrowser: ImageDecoder = async (file) => {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image', premultiplyAlpha: 'none', colorSpaceConversion: 'default' });
  } catch {
    throw new ImageDecodeError('Ce fichier n’a pas pu être lu comme une image (formats courants : JPEG, PNG, WebP).');
  }
  try {
    const { width, height } = bitmap;
    if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) {
      throw new ImageDecodeError(`Image trop grande (${width} × ${height} px) : ${MAX_SIDE} px de côté au plus.`);
    }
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
