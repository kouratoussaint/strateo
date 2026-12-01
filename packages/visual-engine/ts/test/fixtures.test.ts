import { describe, expect, it } from 'vitest';
import {
  analyzeImage,
  contrastRatioHex,
  deltaE2000,
  deltaE2000Hex,
  matchFormats,
  parseHex,
  regionContrast,
  rgbToLab,
  VisualInputError,
  type ImageAnalysisOptions,
  type Lab,
  type Region,
} from '../src/index.ts';
import { decode, diff, readJson } from './helpers.ts';

interface Cases {
  images: {
    id: string;
    width: number;
    height: number;
    rgba: string;
    options: ImageAnalysisOptions;
    expected: Record<string, unknown>;
    regions: { region: Region; expected: Record<string, unknown> }[];
  }[];
  colors: { a: string; b: string; contrast: number; deltaE: number }[];
  labs: { hex: string; lab: number[] }[];
  sharma: { lab1: number[]; lab2: number[]; deltaE: number }[];
  formats: { width: number; height: number; expected: unknown[] }[];
  errors: { id: string; width: number; height: number; length: number; options?: ImageAnalysisOptions; region?: Region }[];
}
const cases = readJson<Cases>('tests/fixtures/visual/cases.json');

describe('analyzeImage — oracle numpy', () => {
  for (const c of cases.images) {
    it(c.id, () => {
      const image = { width: c.width, height: c.height, data: decode(c.rgba) };
      expect(diff(analyzeImage(image, c.options), c.expected)).toBeNull();
      for (const r of c.regions) {
        const opts = c.options.background === undefined ? {} : { background: c.options.background };
        expect(diff(regionContrast(image, r.region, opts), r.expected), JSON.stringify(r.region)).toBeNull();
      }
    });
  }
});

describe('couleurs — oracle scikit-image', () => {
  it('contraste WCAG exact', () => {
    for (const c of cases.colors) expect(diff(contrastRatioHex(c.a, c.b), c.contrast), `${c.a}/${c.b}`).toBeNull();
    expect(contrastRatioHex('#FFFFFF', '#000000')).toBe(21);
  });
  it('CIELAB (constantes CIE exactes contre 7,787 dans scikit-image : écart < 1e-3)', () => {
    for (const l of cases.labs) expect(diff(rgbToLab(parseHex(l.hex)), l.lab, 1e-3), l.hex).toBeNull();
  });
  it('CIEDE2000 entre couleurs hexadécimales', () => {
    for (const c of cases.colors) expect(diff(deltaE2000Hex(c.a, c.b), c.deltaE, 1e-3), `${c.a}/${c.b}`).toBeNull();
  });
  it('CIEDE2000 sur les paires publiées de Sharma et al. (2005)', () => {
    for (const s of cases.sharma) expect(diff(deltaE2000(s.lab1 as unknown as Lab, s.lab2 as unknown as Lab), s.deltaE, 1e-9)).toBeNull();
  });
});

describe('formats recommandés', () => {
  for (const f of cases.formats) {
    it(`${f.width}×${f.height}`, () => {
      expect(matchFormats(f.width, f.height)).toEqual(f.expected);
    });
  }
});

describe('entrées invalides rejetées', () => {
  for (const e of cases.errors) {
    it(e.id, () => {
      const image = { width: e.width, height: e.height, data: new Uint8Array(e.length) };
      const run = () => (e.region === undefined ? analyzeImage(image, e.options) : regionContrast(image, e.region));
      expect(run).toThrow(VisualInputError);
    });
  }
  it('composante hors de 0–255 dans un tableau ordinaire', () => {
    expect(() => analyzeImage({ width: 1, height: 1, data: [0, 0, 256, 255] })).toThrow(VisualInputError);
  });
});
