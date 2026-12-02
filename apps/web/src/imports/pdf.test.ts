import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import regularUrl from '../../public/pdf/Inter-Regular.ttf?inline';
import expectedJson from '../../../../tests/fixtures/imports/pdf/expected.json';
import { glyphToUnicode, macRomanTable, standardTable, winAnsiTable } from './pdf-encodings';
import { PDF_ERROR_MESSAGES, PDF_LIMITS, PdfError, readPdfText, type PdfErrorKind } from './pdf';

/** Jeux d'essai communs avec Android (tests/fixtures/imports/pdf), intégrés par Vite en URL data: (base64). */
const FILES = import.meta.glob<string>('../../../../tests/fixtures/imports/pdf/*.pdf', { eager: true, query: '?inline', import: 'default' });
const bytesOf = (dataUrl: string) => Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0));
const fixtureName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const fixture = (name: string) => {
  const entry = Object.entries(FILES).find(([path]) => fixtureName(path) === name);
  if (!entry) throw new Error(`jeu d’essai absent : ${name}`);
  return bytesOf(entry[1]);
};

type Expected =
  | { pages: number; blocks: [number, string][]; incomplete: boolean; truncated: boolean }
  | { error: PdfErrorKind }
  | { summary: { pages: number; blocks: number; chars: number; truncated: boolean; lastEnd: string } };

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

describe('lecteur de PDF textuel : jeux d’essai communs avec Android (ADR-0036)', () => {
  it('chaque fichier du dossier a un résultat attendu', () => {
    expect(Object.keys(FILES).map(fixtureName).sort()).toEqual(Object.keys(expected).sort());
  });

  for (const [name, want] of Object.entries(expected)) {
    it(name, () => {
      const bytes = fixture(name);
      if ('error' in want) {
        expect(errorOf(() => readPdfText(bytes))).toBe(want.error);
        return;
      }
      const got = readPdfText(bytes);
      if ('summary' in want) {
        const chars = got.blocks.reduce((n, b) => n + b.text.length, 0);
        expect({
          pages: got.pages,
          blocks: got.blocks.length,
          chars,
          truncated: got.truncated,
          lastEnd: got.blocks.at(-1)?.text.slice(-30),
        }).toEqual(want.summary);
        return;
      }
      expect({ pages: got.pages, blocks: got.blocks.map((b) => [b.page, b.text]), incomplete: got.incomplete, truncated: got.truncated }).toEqual(
        want,
      );
    });
  }
});

describe('PDF produits par des outils courants', () => {
  it('police standard (pdf-lib), plusieurs lignes, flux d’objets', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);
    page.drawText('Nouvelle collection\nDisponible en boutique', { x: 50, y: 760, size: 12, font, lineHeight: 15 });
    page.drawText('#wax #mode', { x: 50, y: 680, size: 12, font });
    doc.addPage([595, 842]).drawText('Page deux', { x: 50, y: 760, size: 12, font });
    for (const useObjectStreams of [false, true]) {
      const got = readPdfText(await doc.save({ useObjectStreams }));
      expect(got.pages).toBe(2);
      expect(got.blocks).toEqual([
        { page: 1, text: 'Nouvelle collection\nDisponible en boutique' },
        { page: 1, text: '#wax #mode' },
        { page: 2, text: 'Page deux' },
      ]);
      expect(got.incomplete).toBe(false);
    }
  });

  it('police intégrée en sous-ensemble (Type0, table ToUnicode) : accents et ponctuation française', async () => {
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    const font = await doc.embedFont(bytesOf(regularUrl), { subset: true });
    const page = doc.addPage([595, 842]);
    page.drawText('Pagnes tissés à Ouagadougou — « qualité » garantie', { x: 50, y: 760, size: 11, font });
    page.drawText('Commandez sur WhatsApp : 70 00 00 00', { x: 50, y: 745, size: 11, font });
    const got = readPdfText(await doc.save());
    expect(got.blocks).toEqual([{ page: 1, text: 'Pagnes tissés à Ouagadougou — « qualité » garantie\nCommandez sur WhatsApp : 70 00 00 00' }]);
    expect(got.incomplete).toBe(false);
  });
});

describe('limites et erreurs', () => {
  it('fichier trop lourd refusé avant lecture ; en-tête PDF exigé ; arbre de pages vide', () => {
    expect(errorOf(() => readPdfText(new Uint8Array(PDF_LIMITS.maxBytes + 1)))).toBe('too_large');
    expect(errorOf(() => readPdfText(new TextEncoder().encode('bonjour')))).toBe('not_pdf');
    expect(errorOf(() => readPdfText(new TextEncoder().encode('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n')))).toBe('malformed');
  });

  it('messages en français pour chaque erreur', () => {
    for (const message of Object.values(PDF_ERROR_MESSAGES)) expect(message).toMatch(/^[A-ZÀ-Ý].+\.$/);
  });

  it('tables d’encodage et noms de glyphes', () => {
    expect(winAnsiTable()[0x80]).toBe('€');
    expect(winAnsiTable()[0x81]).toBeNull();
    expect(macRomanTable()[0x8d]).toBe('ç');
    expect(standardTable()[0x27]).toBe('’');
    expect(standardTable()[0xae]).toBe('fi');
    expect(glyphToUnicode('Ccedilla')).toBe('Ç');
    expect(glyphToUnicode('uni20AC')).toBe('€');
    expect(glyphToUnicode('u1F60A')).toBe('😊');
    expect(glyphToUnicode('f_f_i')).toBe('ffi');
    expect(glyphToUnicode('e.sc')).toBe('e');
    expect(glyphToUnicode('glyph42')).toBeNull();
    expect(glyphToUnicode('uniD800')).toBeNull();
  });
});
