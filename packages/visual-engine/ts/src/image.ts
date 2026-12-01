import { contrastRatio, deltaE2000, parseHex, rgbToLab, SRGB_TO_LINEAR, toHex, VisualInputError, type Rgb } from './color.ts';
import { RATIO_TOLERANCE, RECOMMENDED_FORMATS } from './formats.g.ts';

/** Image décodée par l'application : RGBA 8 bits, alpha NON prémultiplié, lignes de haut en bas. */
export interface RgbaImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array | Uint8ClampedArray | readonly number[];
}

export const MAX_SIDE = 8192;
export const MAX_PIXELS = 40_000_000;
/** Côté maximal de l'image réduite sur laquelle portent les mesures globales. */
export const DEFAULT_ANALYSIS_SIDE = 512;
export const DEFAULT_PALETTE_SIZE = 6;
export const MAX_PALETTE_SIZE = 12;
/** Écart CIEDE2000 en deçà duquel une couleur est jugée « proche » d'une couleur de marque (convention à calibrer). */
export const DEFAULT_BRAND_DELTA_E = 10;
/** Seuils d'écrêtage sur la luminance 8 bits (convention : 8 niveaux à chaque extrémité). */
export const DARK_CLIP_MAX = 7;
export const LIGHT_CLIP_MIN = 248;
export const MAX_REGION_PIXELS = 4_000_000;

export interface PaletteColor {
  readonly hex: string;
  /** Part des pixels opaques (%). */
  readonly share: number;
}

export interface BrandMatch extends PaletteColor {
  readonly nearestBrand: string;
  readonly deltaE: number;
}

export interface FormatMatch {
  readonly id: string;
  readonly platform: string;
  readonly usage: string;
  /** Les deux côtés atteignent la taille recommandée. */
  readonly meetsRecommendedSize: boolean;
}

export type Orientation = 'square' | 'portrait' | 'landscape';

export interface ImageAnalysis {
  readonly width: number;
  readonly height: number;
  readonly aspectRatio: number;
  readonly orientation: Orientation;
  readonly megapixels: number;
  readonly analyzedWidth: number;
  readonly analyzedHeight: number;
  /** Pixels non totalement opaques (%), sur l'image d'origine. */
  readonly transparentShare: number;
  /** Moyenne de la luminance relative WCAG × 100. */
  readonly meanLuminance: number;
  /** Écart type de la luminance relative × 100 (contraste global RMS). */
  readonly rmsContrast: number;
  readonly darkClipping: number;
  readonly lightClipping: number;
  /** Variance du laplacien de la luminance 8 bits (netteté) ; null si l'image réduite fait moins de 3 px de côté. */
  readonly sharpness: number | null;
  /** Indice de Hasler et Süsstrunk (2003). */
  readonly colorfulness: number;
  readonly palette: readonly PaletteColor[];
  /** null sans couleurs de marque fournies. */
  readonly brandMatches: readonly BrandMatch[] | null;
  /** Part de la palette proche d'une couleur de marque (%), null sans couleurs de marque. */
  readonly brandCoverage: number | null;
  readonly formats: readonly FormatMatch[];
}

export interface ImageAnalysisOptions {
  /** Fond de composition des pixels transparents (défaut blanc). */
  readonly background?: string;
  readonly paletteSize?: number;
  readonly brandColors?: readonly string[];
  readonly brandDeltaE?: number;
  readonly analysisSide?: number;
}

export interface Region {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface RegionContrast {
  /** false si la zone est uniforme (une seule classe de luminance). */
  readonly separable: boolean;
  /** Rapport WCAG entre les couleurs moyennes des deux classes (1 si uniforme). */
  readonly ratio: number;
  readonly dark: string;
  readonly light: string;
  /** Part des pixels de la classe sombre (%). */
  readonly darkShare: number;
  /** Seuil d'Otsu sur la luminance 8 bits. */
  readonly threshold: number;
}

/** Luminance 8 bits entière (coefficients BT.601 arrondis), identique en Dart. */
export const luma8 = (r: number, g: number, b: number): number => (77 * r + 150 * g + 29 * b + 128) >> 8;

function checkImage(image: RgbaImage): void {
  const { width, height, data } = image;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > MAX_SIDE || height > MAX_SIDE) {
    throw new VisualInputError(`dimensions invalides : ${width}×${height}`);
  }
  if (width * height > MAX_PIXELS) throw new VisualInputError('image trop grande');
  if (data.length !== width * height * 4) throw new VisualInputError('taille des données RGBA incohérente');
  if (!(data instanceof Uint8Array) && !(data instanceof Uint8ClampedArray)) {
    for (const v of data) {
      if (!Number.isInteger(v) || v < 0 || v > 255) throw new VisualInputError('composante hors de 0–255');
    }
  }
}

/** Composition sur le fond (arrondi entier) : c' = (c·a + fond·(255 − a) + 127) ÷ 255. */
const over = (c: number, a: number, bg: number): number => Math.floor((c * a + bg * (255 - a) + 127) / 255);
const roundDiv = (sum: number, n: number): number => Math.floor((2 * sum + n) / (2 * n));

interface Reduced {
  readonly width: number;
  readonly height: number;
  /** RGB composé, 3 octets par pixel. */
  readonly rgb: Uint8Array;
  /** Alpha moyen par pixel. */
  readonly alpha: Uint8Array;
}

/** Réduction par moyenne de blocs f×f (f entier), arithmétique entière. */
function reduce(image: RgbaImage, bg: Rgb, side: number): Reduced {
  const { width, height, data } = image;
  const f = Math.max(1, Math.ceil(Math.max(width, height) / side));
  const ow = Math.ceil(width / f);
  const oh = Math.ceil(height / f);
  const rgb = new Uint8Array(ow * oh * 3);
  const alpha = new Uint8Array(ow * oh);
  for (let oy = 0; oy < oh; oy++) {
    for (let ox = 0; ox < ow; ox++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sa = 0;
      let n = 0;
      const yEnd = Math.min(height, (oy + 1) * f);
      const xEnd = Math.min(width, (ox + 1) * f);
      for (let y = oy * f; y < yEnd; y++) {
        for (let x = ox * f; x < xEnd; x++) {
          const i = (y * width + x) * 4;
          const a = data[i + 3]!;
          sr += over(data[i]!, a, bg[0]);
          sg += over(data[i + 1]!, a, bg[1]);
          sb += over(data[i + 2]!, a, bg[2]);
          sa += a;
          n++;
        }
      }
      const o = oy * ow + ox;
      rgb[o * 3] = roundDiv(sr, n);
      rgb[o * 3 + 1] = roundDiv(sg, n);
      rgb[o * 3 + 2] = roundDiv(sb, n);
      alpha[o] = roundDiv(sa, n);
    }
  }
  return { width: ow, height: oh, rgb, alpha };
}

interface Box {
  readonly bins: number[];
  readonly count: number;
}

const BIN_SHIFTS = [10, 5, 0] as const;
const binChannel = (bin: number, c: number): number => (bin >> BIN_SHIFTS[c]!) & 31;

/** Palette dominante par coupe médiane sur un histogramme 5 bits par canal (pixels d'alpha ≥ 128). */
function medianCut(img: Reduced, size: number): PaletteColor[] {
  const count = new Float64Array(32768);
  const sums = new Float64Array(32768 * 3);
  let total = 0;
  const n = img.width * img.height;
  for (let p = 0; p < n; p++) {
    if (img.alpha[p]! < 128) continue;
    const r = img.rgb[p * 3]!;
    const g = img.rgb[p * 3 + 1]!;
    const b = img.rgb[p * 3 + 2]!;
    const bin = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    count[bin]! += 1;
    sums[bin * 3]! += r;
    sums[bin * 3 + 1]! += g;
    sums[bin * 3 + 2]! += b;
    total++;
  }
  if (total === 0) return [];
  const all: number[] = [];
  for (let bin = 0; bin < 32768; bin++) if (count[bin]! > 0) all.push(bin);
  const boxes: Box[] = [{ bins: all, count: total }];

  const range = (bins: readonly number[], c: number): number => {
    let lo = 31;
    let hi = 0;
    for (const bin of bins) {
      const v = binChannel(bin, c);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    return hi - lo;
  };

  while (boxes.length < size) {
    let pick = -1;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i]!.bins.length < 2) continue;
      if (pick === -1 || boxes[i]!.count > boxes[pick]!.count) pick = i;
    }
    if (pick === -1) break;
    const box = boxes[pick]!;
    let channel = 0;
    let best = -1;
    for (let c = 0; c < 3; c++) {
      const r = range(box.bins, c);
      if (r > best) {
        best = r;
        channel = c;
      }
    }
    const sorted = [...box.bins].sort((a, b) => {
      const d = binChannel(a, channel) - binChannel(b, channel);
      return d !== 0 ? d : a - b;
    });
    let acc = 0;
    let cut = 0;
    while (cut < sorted.length && acc * 2 < box.count) {
      acc += count[sorted[cut]!]!;
      cut++;
    }
    cut = Math.min(Math.max(cut, 1), sorted.length - 1);
    const left = sorted.slice(0, cut);
    const right = sorted.slice(cut);
    let leftCount = 0;
    for (const bin of left) leftCount += count[bin]!;
    boxes.splice(pick, 1, { bins: left, count: leftCount }, { bins: right, count: box.count - leftCount });
  }

  const colors = boxes.map((box) => {
    let r = 0;
    let g = 0;
    let b = 0;
    for (const bin of box.bins) {
      r += sums[bin * 3]!;
      g += sums[bin * 3 + 1]!;
      b += sums[bin * 3 + 2]!;
    }
    return { hex: toHex([roundDiv(r, box.count), roundDiv(g, box.count), roundDiv(b, box.count)]), count: box.count };
  });
  colors.sort((a, b) => (a.count !== b.count ? b.count - a.count : a.hex < b.hex ? -1 : a.hex > b.hex ? 1 : 0));
  return colors.map((c) => ({ hex: c.hex, share: (c.count / total) * 100 }));
}

/** Formats recommandés dont le rapport largeur/hauteur correspond (tolérance relative du référentiel). */
export function matchFormats(width: number, height: number): FormatMatch[] {
  const ratio = width / height;
  const out: FormatMatch[] = [];
  for (const f of RECOMMENDED_FORMATS) {
    const target = f.width / f.height;
    if (Math.abs(ratio - target) / target <= RATIO_TOLERANCE + 1e-9) {
      out.push({ id: f.id, platform: f.platform, usage: f.usage, meetsRecommendedSize: width >= f.width && height >= f.height });
    }
  }
  return out;
}

function checkOptions(options: ImageAnalysisOptions): { bg: Rgb; size: number; side: number; brand: string[] | null; maxDeltaE: number } {
  const size = options.paletteSize ?? DEFAULT_PALETTE_SIZE;
  if (!Number.isInteger(size) || size < 1 || size > MAX_PALETTE_SIZE) throw new VisualInputError('taille de palette invalide');
  const side = options.analysisSide ?? DEFAULT_ANALYSIS_SIDE;
  if (!Number.isInteger(side) || side < 16 || side > 2048) throw new VisualInputError('côté d’analyse invalide');
  const maxDeltaE = options.brandDeltaE ?? DEFAULT_BRAND_DELTA_E;
  if (!Number.isFinite(maxDeltaE) || maxDeltaE <= 0 || maxDeltaE > 100) throw new VisualInputError('seuil ΔE invalide');
  const brand = options.brandColors === undefined ? null : options.brandColors.map((h) => toHex(parseHex(h)));
  if (brand !== null && (brand.length === 0 || brand.length > 24)) throw new VisualInputError('1 à 24 couleurs de marque');
  return { bg: parseHex(options.background ?? '#FFFFFF'), size, side, brand, maxDeltaE };
}

/** Mesures déterministes d'une image (aucune note, aucune appréciation esthétique). */
export function analyzeImage(image: RgbaImage, options: ImageAnalysisOptions = {}): ImageAnalysis {
  checkImage(image);
  const { bg, size, side, brand, maxDeltaE } = checkOptions(options);
  const { width, height, data } = image;

  let transparent = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i]! < 255) transparent++;

  const img = reduce(image, bg, side);
  const n = img.width * img.height;
  const lum = new Float64Array(n);
  const y8 = new Uint8Array(n);
  let lumSum = 0;
  let dark = 0;
  let light = 0;
  let rgSum = 0;
  let ybSum = 0;
  for (let p = 0; p < n; p++) {
    const r = img.rgb[p * 3]!;
    const g = img.rgb[p * 3 + 1]!;
    const b = img.rgb[p * 3 + 2]!;
    const l = 0.2126 * SRGB_TO_LINEAR[r]! + 0.7152 * SRGB_TO_LINEAR[g]! + 0.0722 * SRGB_TO_LINEAR[b]!;
    lum[p] = l;
    lumSum += l;
    const y = luma8(r, g, b);
    y8[p] = y;
    if (y <= DARK_CLIP_MAX) dark++;
    if (y >= LIGHT_CLIP_MIN) light++;
    rgSum += r - g;
    ybSum += 0.5 * (r + g) - b;
  }
  const lumMean = lumSum / n;
  const rgMean = rgSum / n;
  const ybMean = ybSum / n;
  let lumVar = 0;
  let rgVar = 0;
  let ybVar = 0;
  for (let p = 0; p < n; p++) {
    const r = img.rgb[p * 3]!;
    const g = img.rgb[p * 3 + 1]!;
    const b = img.rgb[p * 3 + 2]!;
    const dl = lum[p]! - lumMean;
    const drg = r - g - rgMean;
    const dyb = 0.5 * (r + g) - b - ybMean;
    lumVar += dl * dl;
    rgVar += drg * drg;
    ybVar += dyb * dyb;
  }
  lumVar /= n;
  rgVar /= n;
  ybVar /= n;

  let sharpness: number | null = null;
  if (img.width >= 3 && img.height >= 3) {
    let s = 0;
    let sq = 0;
    let m = 0;
    for (let y = 1; y < img.height - 1; y++) {
      for (let x = 1; x < img.width - 1; x++) {
        const o = y * img.width + x;
        const v = 4 * y8[o]! - y8[o - 1]! - y8[o + 1]! - y8[o - img.width]! - y8[o + img.width]!;
        s += v;
        sq += v * v;
        m++;
      }
    }
    const mean = s / m;
    sharpness = sq / m - mean * mean;
  }

  const palette = medianCut(img, size);
  let brandMatches: BrandMatch[] | null = null;
  let brandCoverage: number | null = null;
  if (brand !== null) {
    const brandLabs = brand.map((h) => rgbToLab(parseHex(h)));
    brandMatches = palette.map((c) => {
      const lab = rgbToLab(parseHex(c.hex));
      let best = 0;
      let bestDe = deltaE2000(lab, brandLabs[0]!);
      for (let i = 1; i < brandLabs.length; i++) {
        const de = deltaE2000(lab, brandLabs[i]!);
        if (de < bestDe) {
          bestDe = de;
          best = i;
        }
      }
      return { ...c, nearestBrand: brand[best]!, deltaE: bestDe };
    });
    brandCoverage = 0;
    for (const m of brandMatches) if (m.deltaE <= maxDeltaE) brandCoverage += m.share;
  }

  const aspectRatio = width / height;
  return {
    width,
    height,
    aspectRatio,
    orientation: Math.abs(aspectRatio - 1) <= RATIO_TOLERANCE ? 'square' : aspectRatio < 1 ? 'portrait' : 'landscape',
    megapixels: (width * height) / 1_000_000,
    analyzedWidth: img.width,
    analyzedHeight: img.height,
    transparentShare: (transparent / (width * height)) * 100,
    meanLuminance: lumMean * 100,
    rmsContrast: Math.sqrt(lumVar) * 100,
    darkClipping: (dark / n) * 100,
    lightClipping: (light / n) * 100,
    sharpness,
    colorfulness: Math.sqrt(rgVar + ybVar) + 0.3 * Math.sqrt(rgMean * rgMean + ybMean * ybMean),
    palette,
    brandMatches,
    brandCoverage,
    formats: matchFormats(width, height),
  };
}

/**
 * Contraste d'une zone où se trouve du texte (zone fournie par l'utilisateur ou l'OCR) :
 * seuil d'Otsu sur la luminance 8 bits, puis rapport WCAG entre les couleurs moyennes des deux classes.
 */
export function regionContrast(image: RgbaImage, region: Region, options: { readonly background?: string } = {}): RegionContrast {
  checkImage(image);
  const bg = parseHex(options.background ?? '#FFFFFF');
  const { x, y, width: rw, height: rh } = region;
  for (const v of [x, y, rw, rh]) if (!Number.isInteger(v)) throw new VisualInputError('zone invalide');
  if (x < 0 || y < 0 || rw < 1 || rh < 1 || x + rw > image.width || y + rh > image.height) {
    throw new VisualInputError('zone hors de l’image');
  }
  if (rw * rh > MAX_REGION_PIXELS) throw new VisualInputError('zone trop grande');
  const hist = new Float64Array(256);
  const n = rw * rh;
  const ys = new Uint8Array(n);
  const rgb = new Uint8Array(n * 3);
  let k = 0;
  for (let yy = y; yy < y + rh; yy++) {
    for (let xx = x; xx < x + rw; xx++) {
      const i = (yy * image.width + xx) * 4;
      const a = image.data[i + 3]!;
      const r = over(image.data[i]!, a, bg[0]);
      const g = over(image.data[i + 1]!, a, bg[1]);
      const b = over(image.data[i + 2]!, a, bg[2]);
      rgb[k * 3] = r;
      rgb[k * 3 + 1] = g;
      rgb[k * 3 + 2] = b;
      const l = luma8(r, g, b);
      ys[k] = l;
      hist[l]! += 1;
      k++;
    }
  }
  let sumAll = 0;
  for (let t = 0; t < 256; t++) sumAll += t * hist[t]!;
  let w0 = 0;
  let sum0 = 0;
  let bestVar = 0;
  let threshold = -1;
  for (let t = 0; t < 255; t++) {
    w0 += hist[t]!;
    sum0 += t * hist[t]!;
    const w1 = n - w0;
    if (w0 === 0 || w1 === 0) continue;
    const d = sum0 / w0 - (sumAll - sum0) / w1;
    const between = w0 * w1 * d * d;
    if (between > bestVar) {
      bestVar = between;
      threshold = t;
    }
  }
  const mean = (pred: (l: number) => boolean): { rgb: Rgb; count: number } => {
    let r = 0;
    let g = 0;
    let b = 0;
    let c = 0;
    for (let p = 0; p < n; p++) {
      if (!pred(ys[p]!)) continue;
      r += rgb[p * 3]!;
      g += rgb[p * 3 + 1]!;
      b += rgb[p * 3 + 2]!;
      c++;
    }
    return { rgb: [roundDiv(r, c), roundDiv(g, c), roundDiv(b, c)], count: c };
  };
  if (threshold === -1) {
    const all = mean(() => true);
    const hex = toHex(all.rgb);
    return { separable: false, ratio: 1, dark: hex, light: hex, darkShare: 100, threshold: 255 };
  }
  const darkClass = mean((l) => l <= threshold);
  const lightClass = mean((l) => l > threshold);
  return {
    separable: true,
    ratio: contrastRatio(darkClass.rgb, lightClass.rgb),
    dark: toHex(darkClass.rgb),
    light: toHex(lightClass.rgb),
    darkShare: (darkClass.count / n) * 100,
    threshold,
  };
}

