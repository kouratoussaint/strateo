import { describe, expect, it } from 'vitest';
import expectedJson from '../../../../tests/fixtures/imports/pdf-images/expected.json';
import { PDF_ERROR_MESSAGES, PDF_SCAN_LIMITS, PdfError, readPdfPageImages, type PdfErrorKind } from './pdf';
import { sha256Hex } from './posts';

/** Jeux d'essai communs avec Android (tests/fixtures/imports/pdf-images, scripts/pdf/generer_fixtures_images.py). */
const FILES = import.meta.glob<string>('../../../../tests/fixtures/imports/pdf-images/*.pdf', {
  eager: true,
  query: '?inline',
  import: 'default',
});
const bytesOf = (dataUrl: string) => Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0));
const fixtureName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const fixture = (name: string) => {
  const entry = Object.entries(FILES).find(([path]) => fixtureName(path) === name);
  if (!entry) throw new Error(`jeu d’essai absent : ${name}`);
  return bytesOf(entry[1]);
};

type Expected =
  { pages: number; images: [number, string, number, number, number, string][]; missing: number[]; skipped: number } | { error: PdfErrorKind };
const expected = expectedJson as unknown as Record<string, Expected>;

function errorOf(fn: () => unknown): PdfErrorKind | null {
  try {
    fn();
    return null;
  } catch (e) {
    if (e instanceof PdfError) return e.kind;
    throw e;
  }
}

describe('images des pages d’un PDF scanné : jeux d’essai communs avec Android (ADR-0047)', () => {
  it('chaque fichier du dossier a un résultat attendu', () => {
    expect(Object.keys(FILES).map(fixtureName).sort()).toEqual(Object.keys(expected).sort());
  });

  for (const [name, want] of Object.entries(expected)) {
    it(name, async () => {
      const bytes = fixture(name);
      if ('error' in want) {
        expect(errorOf(() => readPdfPageImages(bytes))).toBe(want.error);
        return;
      }
      const got = readPdfPageImages(bytes);
      const images = await Promise.all(
        got.images.map(async (img) => [img.page, img.kind, img.width, img.height, img.rotation, await sha256Hex(img.data)]),
      );
      expect({ pages: got.pages, images, missing: got.missing, skipped: got.skipped }).toEqual(want);
    });
  }
});

describe('images des pages : limites et messages', () => {
  it('lit au plus le nombre de pages demandé', () => {
    const got = readPdfPageImages(fixture('many.pdf'), 3);
    expect(got.images.map((i) => i.page)).toEqual([1, 2, 3]);
    expect(got.skipped).toBe(9);
    expect(PDF_SCAN_LIMITS.maxPages).toBe(10);
  });

  it('les niveaux de gris ont une valeur par pixel, les JPEG restent tels quels', () => {
    const gray = readPdfPageImages(fixture('bilevel.pdf')).images[0];
    expect(gray?.data.length).toBe((gray?.width ?? 0) * (gray?.height ?? 0));
    const jpeg = readPdfPageImages(fixture('jpeg.pdf')).images[0];
    expect([jpeg?.data[0], jpeg?.data[1], jpeg?.data.at(-2), jpeg?.data.at(-1)]).toEqual([0xff, 0xd8, 0xff, 0xd9]);
  });

  it('PDF sans image lisible : message en français qui oriente vers les captures', () => {
    expect(PDF_ERROR_MESSAGES.no_image).toMatch(/captures ou saisissez le texte/);
  });
});
