// @vitest-environment node
import { unzlibSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { crc32, encodeGrayPng, jpegWithOrientation, pageImageFile } from './page-image';

const ascii = (b: Uint8Array) => String.fromCharCode(...b);
const u32 = (b: Uint8Array, o: number) =>
  ((b[o] as number) << 24) | ((b[o + 1] as number) << 16) | ((b[o + 2] as number) << 8) | (b[o + 3] as number);

/** Morceaux d'un PNG : type, données, CRC vérifié. */
function chunks(png: Uint8Array): { type: string; data: Uint8Array }[] {
  const out: { type: string; data: Uint8Array }[] = [];
  for (let o = 8; o < png.length;) {
    const len = u32(png, o);
    const type = ascii(png.subarray(o + 4, o + 8));
    const data = png.subarray(o + 8, o + 8 + len);
    expect(u32(png, o + 8 + len) >>> 0).toBe(crc32(png.subarray(o + 4, o + 8 + len)));
    out.push({ type, data });
    o += 12 + len;
  }
  return out;
}

describe('image d’une page de PDF scanné (ADR-0047)', () => {
  it('CRC-32 : valeurs de référence', () => {
    expect(crc32(new TextEncoder().encode('IEND'))).toBe(0xae426082);
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('PNG en niveaux de gris : signature, en-tête, pixels retrouvés à l’identique', () => {
    const gray = Uint8Array.from({ length: 5 * 3 }, (_, i) => (i * 17) % 256);
    const png = encodeGrayPng(5, 3, gray);
    expect(Array.from(png.subarray(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const parts = chunks(png);
    expect(parts.map((c) => c.type)).toEqual(['IHDR', 'IDAT', 'IEND']);
    expect(Array.from(parts[0]?.data ?? [])).toEqual([0, 0, 0, 5, 0, 0, 0, 3, 8, 0, 0, 0, 0]);
    const raw = unzlibSync(parts[1]?.data ?? new Uint8Array());
    expect(raw.length).toBe(3 * 6);
    for (let y = 0; y < 3; y++) {
      expect(raw[y * 6]).toBe(0);
      expect(Array.from(raw.subarray(y * 6 + 1, y * 6 + 6))).toEqual(Array.from(gray.subarray(y * 5, y * 5 + 5)));
    }
    expect(() => encodeGrayPng(4, 4, gray)).toThrow();
  });

  it('JPEG : orientation EXIF en tête (1, 6, 3, 8), données d’origine intactes', () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x02, 0xff, 0xd9]);
    for (const [rotation, value] of [
      [0, 1],
      [90, 6],
      [180, 3],
      [270, 8],
    ] as const) {
      const out = jpegWithOrientation(jpeg, rotation);
      expect(Array.from(out.subarray(0, 4))).toEqual([0xff, 0xd8, 0xff, 0xe1]);
      expect(ascii(out.subarray(6, 12))).toBe('Exif\u0000\u0000');
      // Motif lu par tesseract.js : étiquette 0x0112, type SHORT, une valeur.
      expect(Array.from(out.subarray(22, 32))).toEqual([1, 18, 0, 3, 0, 0, 0, 1, 0, value]);
      expect(Array.from(out.subarray(out.length - 6))).toEqual(Array.from(jpeg.subarray(2)));
    }
    const notJpeg = Uint8Array.from([1, 2, 3]);
    expect(jpegWithOrientation(notJpeg, 90)).toBe(notJpeg);
  });

  it('fichier de la page : JPEG orienté ou PNG', () => {
    const jpeg = pageImageFile({ page: 1, kind: 'jpeg', width: 1, height: 1, rotation: 90, data: Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]) });
    expect(jpeg.type).toBe('image/jpeg');
    expect(jpeg.bytes[31]).toBe(6);
    const png = pageImageFile({ page: 1, kind: 'gray', width: 2, height: 1, rotation: 0, data: Uint8Array.from([0, 255]) });
    expect(png.type).toBe('image/png');
    expect(ascii(png.bytes.subarray(1, 4))).toBe('PNG');
  });
});
