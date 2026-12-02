import { zlibSync } from 'fflate';
import type { PdfPageImage, PdfRotation } from './pdf';

/**
 * Image d'une page de PDF scanné prête pour la reconnaissance de texte (ADR-0047) : niveaux de gris encodés en PNG,
 * JPEG transmis tel quel avec son orientation indiquée en tête (EXIF), que Tesseract applique sans rogner l'image.
 */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = (CRC_TABLE[(c ^ b) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function u32(n: number): number[] {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const body = new Uint8Array(4 + data.length);
  for (let i = 0; i < 4; i++) body[i] = type.charCodeAt(i);
  body.set(data, 4);
  const out = new Uint8Array(12 + data.length);
  out.set(u32(data.length), 0);
  out.set(body, 4);
  out.set(u32(crc32(body)), 8 + data.length);
  return out;
}

/** PNG en niveaux de gris 8 bits (sans filtre de ligne), une valeur par pixel. */
export function encodeGrayPng(width: number, height: number, gray: Uint8Array): Uint8Array {
  if (gray.length !== width * height) throw new Error('taille de l’image incohérente');
  const raw = new Uint8Array((width + 1) * height);
  for (let y = 0; y < height; y++) raw.set(gray.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  const ihdr = Uint8Array.from([...u32(width), ...u32(height), 8, 0, 0, 0, 0]);
  const parts = [
    Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlibSync(raw)),
    chunk('IEND', new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Valeur EXIF « Orientation » pour une rotation horaire à appliquer : 0 → 1, 90 → 6, 180 → 3, 270 → 8. */
const EXIF_ORIENTATION: Readonly<Record<PdfRotation, number>> = { 0: 1, 90: 6, 180: 3, 270: 8 };

/**
 * JPEG précédé d'un segment EXIF (gros-boutiste) qui indique sa rotation. Toujours ajouté, même sans rotation : il
 * l'emporte sur une orientation déjà présente dans le fichier, que les lecteurs de PDF ignorent.
 */
export function jpegWithOrientation(jpeg: Uint8Array, rotation: PdfRotation): Uint8Array {
  if (jpeg.length < 2 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return jpeg;
  const tiff = [
    0x4d,
    0x4d,
    0x00,
    0x2a,
    ...u32(8),
    0x00,
    0x01,
    0x01,
    0x12,
    0x00,
    0x03,
    ...u32(1),
    0x00,
    EXIF_ORIENTATION[rotation],
    0x00,
    0x00,
    ...u32(0),
  ];
  const payload = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, ...tiff];
  const length = payload.length + 2;
  const segment = [0xff, 0xe1, (length >> 8) & 0xff, length & 0xff, ...payload];
  const out = new Uint8Array(jpeg.length + segment.length);
  out.set(jpeg.subarray(0, 2), 0);
  out.set(segment, 2);
  out.set(jpeg.subarray(2), 2 + segment.length);
  return out;
}

/** Fichier image de la page, lu ensuite sur l'appareil par le moteur de reconnaissance. */
export function pageImageFile(img: PdfPageImage): { bytes: Uint8Array; type: 'image/jpeg' | 'image/png' } {
  return img.kind === 'jpeg'
    ? { bytes: jpegWithOrientation(img.data, img.rotation), type: 'image/jpeg' }
    : { bytes: encodeGrayPng(img.width, img.height, img.data), type: 'image/png' };
}
