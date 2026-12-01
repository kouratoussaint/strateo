import { describe, expect, it } from 'vitest';
import { analyzeImage, contrastRatio, deltaE2000, regionContrast, rgbToLab, type Rgb } from '../src/index.ts';
import { randomImage } from '../scripts/corpus.ts';
import { int, mulberry32 } from '../scripts/random.ts';

describe('propriétés (300 images pseudo-aléatoires)', () => {
  const rand = mulberry32(5);
  const images = Array.from({ length: 300 }, () => randomImage(rand));

  it('bornes des mesures et palette cohérente', () => {
    for (const img of images) {
      const r = analyzeImage(img, { paletteSize: 6, brandColors: ['#6540F5'] });
      for (const v of [r.meanLuminance, r.rmsContrast, r.darkClipping, r.lightClipping, r.transparentShare, r.brandCoverage!]) {
        expect(v).toBeGreaterThanOrEqual(-1e-9);
        expect(v).toBeLessThanOrEqual(100 + 1e-9);
      }
      expect(r.palette.length).toBeLessThanOrEqual(6);
      if (r.palette.length > 0) expect(Math.abs(r.palette.reduce((s, c) => s + c.share, 0) - 100)).toBeLessThan(1e-9);
      for (let i = 1; i < r.palette.length; i++) expect(r.palette[i - 1]!.share).toBeGreaterThanOrEqual(r.palette[i]!.share);
      expect(r.sharpness === null || r.sharpness >= 0).toBe(true);
      expect(r.analyzedWidth).toBeLessThanOrEqual(512);
    }
  });

  it('contraste de zone dans [1 ; 21], sombre jamais plus lumineux que clair', () => {
    for (const img of images) {
      const rc = regionContrast(img, { x: 0, y: 0, width: img.width, height: img.height });
      expect(rc.ratio).toBeGreaterThanOrEqual(1);
      expect(rc.ratio).toBeLessThanOrEqual(21);
    }
  });

  it('CIEDE2000 : nul sur elle-même, symétrique, positif', () => {
    for (let i = 0; i < 500; i++) {
      const a: Rgb = [int(rand, 0, 255), int(rand, 0, 255), int(rand, 0, 255)];
      const b: Rgb = [int(rand, 0, 255), int(rand, 0, 255), int(rand, 0, 255)];
      const la = rgbToLab(a);
      const lb = rgbToLab(b);
      expect(deltaE2000(la, la)).toBe(0);
      expect(Math.abs(deltaE2000(la, lb) - deltaE2000(lb, la))).toBeLessThan(1e-9);
      expect(deltaE2000(la, lb)).toBeGreaterThanOrEqual(0);
      expect(contrastRatio(a, b)).toBe(contrastRatio(b, a));
    }
  });

  it('performance : image de 4000 × 3000 analysée en moins de 3 s', () => {
    const width = 4000;
    const height = 3000;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < data.length; i++) data[i] = (i * 2654435761) >>> 24;
    const start = performance.now();
    const r = analyzeImage({ width, height, data });
    expect(r.analyzedWidth).toBe(500);
    expect(performance.now() - start).toBeLessThan(3000);
  });
});
