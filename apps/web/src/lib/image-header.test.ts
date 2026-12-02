import { describe, expect, it } from 'vitest';
import { prepareLogo } from '../brand/logo';
import { decodeImageInBrowser } from '../lab/decode-image';
import { FakeLogoCodec } from '../test/fakes';
import { exceedsImageLimits, readImageHeader } from './image-header';

/** Images réelles communes avec Android (tests/fixtures/images), intégrées par Vite en URL data: (base64). */
const FILES = import.meta.glob<string>('../../../../tests/fixtures/images/*.{png,jpg,webp,gif}', { eager: true, query: '?inline', import: 'default' });
const bytesOf = (dataUrl: string) => Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0));

const be16 = (v: number) => [(v >>> 8) & 0xff, v & 0xff];
const be32 = (v: number) => [...be16(v >>> 16), ...be16(v)];
const le16 = (v: number) => [v & 0xff, (v >>> 8) & 0xff];
const le24 = (v: number) => [...le16(v), (v >>> 16) & 0xff];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** « Bombes » : en-têtes seuls, quelques dizaines d'octets, qui annoncent des milliards de pixels. */
const PNG_BOMB = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...be32(13), ...ascii('IHDR'), ...be32(30000), ...be32(30000), 8, 6, 0, 0, 0]);
const JPEG_BOMB = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...be16(16), ...new Array<number>(14).fill(0), 0xff, 0xc0, ...be16(17), 8, ...be16(60000), ...be16(60000), 3]);
const WEBP_BOMB = Uint8Array.from([...ascii('RIFF'), ...le24(30), 0, ...ascii('WEBP'), ...ascii('VP8X'), ...le24(10), 0, 0, 0, 0, 0, ...le24(16383), ...le24(16383)]);
const GIF_BOMB = Uint8Array.from([...ascii('GIF89a'), ...le16(65535), ...le16(65535), 0, 0, 0]);

describe('dimensions lues dans l’en-tête (ADR-0052)', () => {
  it('images réelles : PNG, JPEG (de base, progressif après 3 Ko d’EXIF), WebP (VP8, VP8L, VP8X), GIF', () => {
    const read = Object.fromEntries(Object.entries(FILES).map(([path, url]) => [path.split('/').pop(), readImageHeader(bytesOf(url))]));
    expect(read).toEqual({
      'gif-37x23.gif': { format: 'gif', width: 37, height: 23 },
      'jpeg-37x23.jpg': { format: 'jpeg', width: 37, height: 23 },
      'jpeg-progressif-exif-37x23.jpg': { format: 'jpeg', width: 37, height: 23 },
      'png-37x23.png': { format: 'png', width: 37, height: 23 },
      'webp-alpha-37x23.webp': { format: 'webp', width: 37, height: 23 },
      'webp-avec-perte-37x23.webp': { format: 'webp', width: 37, height: 23 },
      'webp-sans-perte-37x23.webp': { format: 'webp', width: 37, height: 23 },
    });
  });

  it('bombes de décompression reconnues sans décodage ; limites 8 192 px de côté et 40 mégapixels', () => {
    expect(readImageHeader(PNG_BOMB)).toEqual({ format: 'png', width: 30000, height: 30000 });
    expect(readImageHeader(JPEG_BOMB)).toEqual({ format: 'jpeg', width: 60000, height: 60000 });
    expect(readImageHeader(WEBP_BOMB)).toEqual({ format: 'webp', width: 16384, height: 16384 });
    expect(readImageHeader(GIF_BOMB)).toEqual({ format: 'gif', width: 65535, height: 65535 });
    for (const bomb of [PNG_BOMB, JPEG_BOMB, WEBP_BOMB, GIF_BOMB]) expect(exceedsImageLimits(readImageHeader(bomb) as { width: number; height: number })).toBe(true);
    expect(exceedsImageLimits({ width: 8192, height: 4882 })).toBe(false);
    expect(exceedsImageLimits({ width: 8192, height: 4883 })).toBe(true);
    expect(exceedsImageLimits({ width: 8193, height: 10 })).toBe(true);
  });

  it('fichiers tronqués, inconnus ou incohérents : null', () => {
    expect(readImageHeader(new Uint8Array(0))).toBeNull();
    expect(readImageHeader(PNG_BOMB.subarray(0, 20))).toBeNull();
    expect(readImageHeader(Uint8Array.from(ascii('%PDF-1.7 ...............................')))).toBeNull();
    // JPEG : données d'image avant toute dimension, segment de longueur nulle, octet hors marqueur.
    expect(readImageHeader(Uint8Array.from([0xff, 0xd8, 0xff, 0xda, 0, 8, 0, 0, 0, 0, 0, 0]))).toBeNull();
    expect(readImageHeader(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]))).toBeNull();
    expect(readImageHeader(Uint8Array.from([0xff, 0xd8, 0x00, 0xe0, 0, 4, 0, 0]))).toBeNull();
    // Dimensions nulles.
    const zero = PNG_BOMB.slice();
    zero.set(be32(0), 16);
    expect(readImageHeader(zero)).toBeNull();
    // Octets au hasard (graine fixe) : jamais d'exception.
    let seed = 42;
    for (let n = 0; n < 500; n++) {
      const random = Uint8Array.from({ length: 64 }, () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) & 0xff);
      random[0] = [0x89, 0xff, 0x52, 0x47][n % 4] as number;
      expect(() => readImageHeader(random)).not.toThrow();
    }
  });

  it('visuel et logo : bombe refusée avant tout décodage', async () => {
    await expect(decodeImageInBrowser(new Blob([PNG_BOMB]))).rejects.toThrow('Image trop grande (30000 × 30000 px)');
    await expect(decodeImageInBrowser(new Blob([Uint8Array.from(ascii('pas une image'))]))).rejects.toThrow('n’a pas pu être lu');
    const codec = new FakeLogoCodec();
    await expect(prepareLogo(PNG_BOMB, codec)).rejects.toMatchObject({ kind: 'input_too_big' });
    await expect(prepareLogo(JPEG_BOMB, codec)).rejects.toMatchObject({ kind: 'input_too_big' });
    expect(codec.calls).toEqual([]);
  });
});
