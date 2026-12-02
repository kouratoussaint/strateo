import { describe, expect, it } from 'vitest';
import { FakeLogoCodec, TINY_PNG } from '../test/fakes';
import { fitWithin, fromBase64, LOGO_MAX_BYTES, LogoError, prepareLogo, sha256Hex, sniffImage, toBase64 } from './logo';

const JPEG = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0, 0x10);
const WEBP = new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ');

describe('logos : préparation sur l’appareil (ADR-0033)', () => {
  it('format reconnu par la signature du fichier, jamais par son nom', () => {
    expect(sniffImage(TINY_PNG)).toBe('png');
    expect(sniffImage(JPEG)).toBe('jpeg');
    expect(sniffImage(WEBP)).toBe('webp');
    expect(sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sniffImage(new Uint8Array())).toBeNull();
  });

  it('réduction à 400 px au plus, proportions conservées, jamais agrandie', () => {
    expect(fitWithin(1600, 800)).toEqual({ width: 400, height: 200 });
    expect(fitWithin(300, 1200)).toEqual({ width: 100, height: 400 });
    expect(fitWithin(120, 80)).toEqual({ width: 120, height: 80 });
    expect(fitWithin(5000, 2)).toEqual({ width: 400, height: 1 });
  });

  it('base64 sans perte, empreinte SHA-256', async () => {
    const big = Uint8Array.from({ length: 100_000 }, (_, i) => (i * 7) % 256);
    expect(fromBase64(toBase64(big))).toEqual(big);
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('PNG réduit et empreinte ; formats, poids et images illisibles refusés', async () => {
    const codec = new FakeLogoCodec();
    const logo = await prepareLogo(JPEG, codec);
    expect(codec.calls).toEqual([{ format: 'jpeg', max: 400 }]);
    expect(fromBase64(logo.png)).toEqual(TINY_PNG);
    expect(logo.sha256).toBe(await sha256Hex(TINY_PNG));

    const reject = (bytes: Uint8Array, c = codec) => prepareLogo(bytes, c).catch((e: LogoError) => e.kind);
    expect(await reject(new TextEncoder().encode('GIF89a'))).toBe('type');
    expect(await reject(new Uint8Array(10 * 1024 * 1024 + 1))).toBe('input_too_big');
    const broken = new FakeLogoCodec();
    broken.output = new Error('décodage impossible');
    expect(await reject(TINY_PNG, broken)).toBe('unreadable');
    const notPng = new FakeLogoCodec();
    notPng.output = JPEG;
    expect(await reject(TINY_PNG, notPng)).toBe('unreadable');
    const heavy = new FakeLogoCodec();
    heavy.output = new Uint8Array(LOGO_MAX_BYTES + 1);
    heavy.output.set(TINY_PNG.slice(0, 8));
    expect(await reject(TINY_PNG, heavy)).toBe('too_big');
  });
});
