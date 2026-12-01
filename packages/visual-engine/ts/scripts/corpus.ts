import { analyzeImage, contrastRatioHex, deltaE2000Hex, rgbToLab, parseHex, regionContrast, toHex, type ImageAnalysisOptions, type Region } from '../src/index.ts';
import { int, mulberry32, pick } from './random.ts';

export const PARITY_SEED = 20261201;
export const IMAGE_CASES = 80;
export const COLOR_CASES = 150;

const BRAND = ['#041B3D', '#4699F5', '#6540F5', '#59DFBE', '#FFFFFF', '#000000', '#D5283B', '#FFC857'];

/** Images synthétiques variées : bruit, aplats, dégradés, transparence, texte simulé. */
export function randomImage(rand: () => number): { width: number; height: number; data: Uint8Array } {
  const width = int(rand, 1, 40);
  const height = int(rand, 1, 30);
  const data = new Uint8Array(width * height * 4);
  const kind = int(rand, 0, 4);
  const colors = Array.from({ length: int(rand, 1, 6) }, () => [int(rand, 0, 255), int(rand, 0, 255), int(rand, 0, 255)]);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      let c: number[];
      if (kind === 0) c = [int(rand, 0, 255), int(rand, 0, 255), int(rand, 0, 255)];
      else if (kind === 1) c = colors[Math.floor((x * colors.length) / width)]!;
      else if (kind === 2) c = colors[0]!.map((v) => Math.min(255, v + Math.floor((x * 255) / Math.max(1, width - 1)) / 2));
      else if (kind === 3) c = (x + y) % 3 === 0 ? colors[0]! : colors[colors.length - 1]!;
      else c = rand() < 0.2 ? [0, 0, 0] : [255, 255, 255];
      data[i] = c[0]!;
      data[i + 1] = c[1]!;
      data[i + 2] = c[2]!;
      data[i + 3] = rand() < 0.7 ? 255 : int(rand, 0, 255);
    }
  }
  return { width, height, data };
}

function randomOptions(rand: () => number): ImageAnalysisOptions {
  return {
    ...(rand() < 0.5 ? { paletteSize: int(rand, 1, 12) } : {}),
    ...(rand() < 0.6 ? { analysisSide: int(rand, 16, 48) } : {}),
    ...(rand() < 0.3 ? { background: toHex([int(rand, 0, 255), int(rand, 0, 255), int(rand, 0, 255)]) } : {}),
    ...(rand() < 0.5 ? { brandColors: BRAND.filter(() => rand() < 0.5).concat([pick(rand, BRAND)]) } : {}),
    ...(rand() < 0.2 ? { brandDeltaE: 2 + rand() * 20 } : {}),
  };
}

function randomRegion(rand: () => number, width: number, height: number): Region {
  const x = int(rand, 0, width - 1);
  const y = int(rand, 0, height - 1);
  return { x, y, width: int(rand, 1, width - x), height: int(rand, 1, height - y) };
}

export function buildCorpus() {
  const rand = mulberry32(PARITY_SEED);
  const images = Array.from({ length: IMAGE_CASES }, (_, id) => {
    const img = randomImage(rand);
    const options = randomOptions(rand);
    const region = randomRegion(rand, img.width, img.height);
    const bg = options.background === undefined ? {} : { background: options.background };
    return {
      id,
      width: img.width,
      height: img.height,
      rgba: Buffer.from(img.data).toString('base64'),
      options,
      region,
      expected: analyzeImage(img, options),
      expectedRegion: regionContrast(img, region, bg),
    };
  });
  const colors = Array.from({ length: COLOR_CASES }, (_, id) => {
    const a = toHex([int(rand, 0, 255), int(rand, 0, 255), int(rand, 0, 255)]);
    const b = rand() < 0.2 ? a : toHex([int(rand, 0, 255), int(rand, 0, 255), int(rand, 0, 255)]);
    return { id, a, b, contrast: contrastRatioHex(a, b), deltaE: deltaE2000Hex(a, b), labA: rgbToLab(parseHex(a)) };
  });
  return { generator: 'mulberry32', seed: PARITY_SEED, images, colors };
}
