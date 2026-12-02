import { MAX_PIXELS, MAX_SIDE } from '@strateo/visual-engine';

/**
 * Dimensions lues dans l'en-tête d'une image, sans la décoder (ADR-0052) : une image de quelques Ko peut annoncer
 * 30 000 × 30 000 pixels (« bombe de décompression ») et saturer la mémoire si on la décode d'abord. PNG, JPEG, WebP
 * (VP8, VP8L, VP8X) et GIF. Parité Android (lib/tools/image_header.dart).
 */
export type ImageHeader = { readonly format: 'png' | 'jpeg' | 'webp' | 'gif'; readonly width: number; readonly height: number };

const be16 = (b: Uint8Array, o: number) => ((b[o] as number) << 8) | (b[o + 1] as number);
const be32 = (b: Uint8Array, o: number) => ((be16(b, o) << 16) | be16(b, o + 2)) >>> 0;
const le16 = (b: Uint8Array, o: number) => (b[o] as number) | ((b[o + 1] as number) << 8);
const le24 = (b: Uint8Array, o: number) => le16(b, o) | ((b[o + 2] as number) << 16);
const ascii = (b: Uint8Array, o: number, s: string) => [...s].every((c, i) => b[o + i] === c.charCodeAt(0));

/** En-tête lu ; null si le format n'est pas reconnu ou si l'en-tête est tronqué ou incohérent. */
export function readImageHeader(b: Uint8Array): ImageHeader | null {
  if (b.length >= 24 && be32(b, 0) === 0x89504e47 && be32(b, 4) === 0x0d0a1a0a && ascii(b, 12, 'IHDR')) {
    return sized('png', be32(b, 16), be32(b, 20));
  }
  if (b.length >= 10 && (ascii(b, 0, 'GIF87a') || ascii(b, 0, 'GIF89a'))) return sized('gif', le16(b, 6), le16(b, 8));
  if (b.length >= 30 && ascii(b, 0, 'RIFF') && ascii(b, 8, 'WEBP')) {
    if (ascii(b, 12, 'VP8 ') && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) {
      return sized('webp', le16(b, 26) & 0x3fff, le16(b, 28) & 0x3fff);
    }
    if (ascii(b, 12, 'VP8L') && b[20] === 0x2f) {
      const bits = (le16(b, 21) | (le16(b, 23) << 16)) >>> 0;
      return sized('webp', (bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
    if (ascii(b, 12, 'VP8X')) return sized('webp', le24(b, 24) + 1, le24(b, 27) + 1);
    return null;
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let p = 2;
    while (p + 4 <= b.length) {
      if (b[p] !== 0xff) return null;
      const marker = b[p + 1] as number;
      if (marker === 0xff) {
        p += 1; // octet de remplissage
        continue;
      }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        p += 2;
        continue;
      }
      if (marker === 0xd9 || marker === 0xda) return null; // fin ou données avant toute dimension
      const length = be16(b, p + 2);
      if (length < 2) return null;
      const sof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (sof) return p + 9 <= b.length ? sized('jpeg', be16(b, p + 7), be16(b, p + 5)) : null;
      p += 2 + length;
    }
  }
  return null;
}

function sized(format: ImageHeader['format'], width: number, height: number): ImageHeader | null {
  return width > 0 && height > 0 ? { format, width, height } : null;
}

/** Vrai si l'image dépasse les limites d'analyse (8 192 px de côté, 40 mégapixels). */
export function exceedsImageLimits({ width, height }: { width: number; height: number }): boolean {
  return width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS;
}
