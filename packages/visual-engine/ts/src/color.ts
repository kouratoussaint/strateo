/** Couleurs : sRGB, luminance relative (WCAG), contraste, CIELAB D65, ΔE 2000. Miroir de color.dart. */

export type Rgb = readonly [number, number, number];

export class VisualInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VisualInputError';
  }
}

const HEX_RE = /^#([0-9a-fA-F]{6})$/;

/** « #RRGGBB » → [r, g, b] ; lève une erreur sinon. */
export function parseHex(hex: string): Rgb {
  const m = HEX_RE.exec(hex);
  if (m === null) throw new VisualInputError(`couleur invalide : ${hex}`);
  const v = Number.parseInt(m[1]!, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

const HEX_DIGITS = '0123456789ABCDEF';
export function toHex(rgb: Rgb): string {
  let s = '#';
  for (const c of rgb) s += HEX_DIGITS[c >> 4]! + HEX_DIGITS[c & 15]!;
  return s;
}

/** Composante sRGB 8 bits → valeur linéaire (seuil 0,04045, identique à WCAG pour 8 bits). */
export const SRGB_TO_LINEAR: readonly number[] = Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
});

/** Luminance relative WCAG (0–1). */
export function relativeLuminance(rgb: Rgb): number {
  return 0.2126 * SRGB_TO_LINEAR[rgb[0]]! + 0.7152 * SRGB_TO_LINEAR[rgb[1]]! + 0.0722 * SRGB_TO_LINEAR[rgb[2]]!;
}

/** Rapport de contraste WCAG (1–21), symétrique. */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const hi = la > lb ? la : lb;
  const lo = la > lb ? lb : la;
  return (hi + 0.05) / (lo + 0.05);
}

export function contrastRatioHex(a: string, b: string): number {
  return contrastRatio(parseHex(a), parseHex(b));
}

export type Lab = readonly [number, number, number];

const XN = 0.95047;
const YN = 1.0;
const ZN = 1.08883;
const DELTA = 6 / 29;
const DELTA3 = DELTA * DELTA * DELTA;

function labF(t: number): number {
  return t > DELTA3 ? Math.pow(t, 1 / 3) : t / (3 * DELTA * DELTA) + 4 / 29;
}

/** sRGB 8 bits → CIELAB (illuminant D65, observateur 2°). */
export function rgbToLab(rgb: Rgb): Lab {
  const r = SRGB_TO_LINEAR[rgb[0]]!;
  const g = SRGB_TO_LINEAR[rgb[1]]!;
  const b = SRGB_TO_LINEAR[rgb[2]]!;
  const x = 0.412453 * r + 0.35758 * g + 0.180423 * b;
  const y = 0.212671 * r + 0.71516 * g + 0.072169 * b;
  const z = 0.019334 * r + 0.119193 * g + 0.950227 * b;
  const fx = labF(x / XN);
  const fy = labF(y / YN);
  const fz = labF(z / ZN);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

const pow7 = (x: number): number => x * x * x * x * x * x * x;
const POW25_7 = 6103515625;
const DEG = Math.PI / 180;

function hueDeg(b: number, a: number): number {
  if (a === 0 && b === 0) return 0;
  const h = Math.atan2(b, a) / DEG;
  return h < 0 ? h + 360 : h;
}

/** Écart de couleur CIEDE2000 (Sharma, Wu, Dalal 2005), kL = kC = kH = 1. */
export function deltaE2000(lab1: Lab, lab2: Lab): number {
  const [l1, a1, b1] = lab1;
  const [l2, a2, b2] = lab2;
  const c1 = Math.sqrt(a1 * a1 + b1 * b1);
  const c2 = Math.sqrt(a2 * a2 + b2 * b2);
  const cBar7 = pow7((c1 + c2) / 2);
  const g = 0.5 * (1 - Math.sqrt(cBar7 / (cBar7 + POW25_7)));
  const a1p = (1 + g) * a1;
  const a2p = (1 + g) * a2;
  const c1p = Math.sqrt(a1p * a1p + b1 * b1);
  const c2p = Math.sqrt(a2p * a2p + b2 * b2);
  const h1p = hueDeg(b1, a1p);
  const h2p = hueDeg(b2, a2p);

  const dLp = l2 - l1;
  const dCp = c2p - c1p;
  let dhp = 0;
  if (c1p * c2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(c1p * c2p) * Math.sin((dhp / 2) * DEG);

  const lBarP = (l1 + l2) / 2;
  const cBarP = (c1p + c2p) / 2;
  let hBarP = h1p + h2p;
  if (c1p * c2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) hBarP = (h1p + h2p) / 2;
    else if (h1p + h2p < 360) hBarP = (h1p + h2p + 360) / 2;
    else hBarP = (h1p + h2p - 360) / 2;
  }
  const t =
    1 -
    0.17 * Math.cos((hBarP - 30) * DEG) +
    0.24 * Math.cos(2 * hBarP * DEG) +
    0.32 * Math.cos((3 * hBarP + 6) * DEG) -
    0.2 * Math.cos((4 * hBarP - 63) * DEG);
  const dTheta = 30 * Math.exp(-(((hBarP - 275) / 25) * ((hBarP - 275) / 25)));
  const cBarP7 = pow7(cBarP);
  const rc = 2 * Math.sqrt(cBarP7 / (cBarP7 + POW25_7));
  const lBar50 = (lBarP - 50) * (lBarP - 50);
  const sl = 1 + (0.015 * lBar50) / Math.sqrt(20 + lBar50);
  const sc = 1 + 0.045 * cBarP;
  const sh = 1 + 0.015 * cBarP * t;
  const rt = -Math.sin(2 * dTheta * DEG) * rc;
  const tl = dLp / sl;
  const tc = dCp / sc;
  const th = dHp / sh;
  return Math.sqrt(tl * tl + tc * tc + th * th + rt * tc * th);
}

export function deltaE2000Hex(a: string, b: string): number {
  return deltaE2000(rgbToLab(parseHex(a)), rgbToLab(parseHex(b)));
}
