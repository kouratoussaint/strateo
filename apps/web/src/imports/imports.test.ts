// @vitest-environment jsdom
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { decodeText, detectDelimiter, parseCsv } from './csv';
import { guessDateOrder, guessMapping, parseDateTime, parseFormat, parseTime, rowsToPosts, sha256Hex } from './posts';
import { ImportError, LIMITS } from './table';
import { columnIndex, readXlsx, serialToIso } from './xlsx';

const kind = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof ImportError ? e.kind : 'autre';
  }
  return null;
};

describe('CSV', () => {
  it('séparateur détecté, guillemets, retours à la ligne dans un champ, CRLF, BOM', () => {
    const t = parseCsv('﻿Date;Légende;Mentions J’aime\r\n03/11/2026;"Nouveau ""pagne"";\ndisponible";1 234\r\n\r\n04/11/2026;Promo;12\r\n');
    expect(t.headers).toEqual(['Date', 'Légende', 'Mentions J’aime']);
    expect(t.rows).toEqual([
      ['03/11/2026', 'Nouveau "pagne";\ndisponible', '1 234'],
      ['04/11/2026', 'Promo', '12'],
    ]);
    expect(t.detail).toBe('CSV, séparateur point-virgule');
    expect(detectDelimiter('a,b,"c;d"\n')).toBe(',');
    expect(detectDelimiter('a\tb\tc')).toBe('\t');
  });

  it('colonnes complétées, intitulés vides nommés, cellules longues tronquées', () => {
    const t = parseCsv(`a,,c\n1,2\n${'x'.repeat(LIMITS.maxCellLength + 5)},5,6,7`);
    expect(t.headers).toEqual(['a', 'Colonne 2', 'c', 'Colonne 4']);
    expect(t.rows[0]).toEqual(['1', '2', '', '']);
    expect(t.rows[1]?.[0]).toHaveLength(LIMITS.maxCellLength);
  });

  it('refus : vide, en-tête seul, guillemet non fermé, trop de lignes ou de colonnes', () => {
    expect(kind(() => parseCsv('  '))).toBe('empty');
    expect(kind(() => parseCsv('a,b,c\n'))).toBe('empty');
    expect(kind(() => parseCsv('a,b\n"1,2\n'))).toBe('malformed');
    expect(kind(() => parseCsv(`a\n${'1\n'.repeat(LIMITS.maxRows + 1)}`))).toBe('too_many_rows');
    expect(kind(() => parseCsv(`${Array.from({ length: 201 }, (_, i) => `c${i}`).join(',')}\n1`))).toBe('too_many_columns');
  });

  it('encodage : UTF-8, sinon Windows-1252 (anciens exports Excel)', () => {
    expect(decodeText(new TextEncoder().encode('Légende'))).toBe('Légende');
    expect(decodeText(new Uint8Array([0x4c, 0xe9, 0x67, 0x65, 0x6e, 0x64, 0x65]))).toBe('Légende');
  });
});

/** Classeur XLSX minimal construit pour le test (mêmes parties qu'un fichier Excel). */
function xlsx(sheet: string, extra: Record<string, string> = {}): Uint8Array {
  return zipSync({
    '[Content_Types].xml': strToU8('<Types/>'),
    'xl/workbook.xml': strToU8(
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Publications" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml" Type="worksheet"/></Relationships>',
    ),
    'xl/sharedStrings.xml': strToU8('<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Date</t></si><si><t>Légende</t></si><si><r><t>Bon</t></r><r><t>jour</t></r></si><si><t>Réactions</t></si></sst>'),
    'xl/styles.xml': strToU8(
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts><numFmt numFmtId="164" formatCode="dd/mm/yyyy hh:mm"/><numFmt numFmtId="165" formatCode="0.00&quot; d&quot;"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="165"/></cellXfs></styleSheet>',
    ),
    'xl/worksheets/sheet1.xml': strToU8(`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheet}</sheetData></worksheet>`),
    ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, strToU8(v)])),
  });
}

describe('XLSX', () => {
  it('chaînes partagées et enrichies, dates (format intégré et personnalisé), nombres, cellules manquantes', () => {
    const t = readXlsx(
      xlsx(
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="s"><v>3</v></c></row>' +
          '<row r="2"><c r="A2" s="1"><v>46329</v></c><c r="B2" t="s"><v>2</v></c><c r="D2"><v>1234</v></c></row>' +
          '<row r="3"><c r="A3" s="2"><v>46330.5</v></c><c r="B3" t="inlineStr"><is><t>Promo</t></is></c><c r="C3" t="b"><v>1</v></c><c r="D3" s="3"><v>12</v></c></row>',
      ),
    );
    expect(t.detail).toBe('Excel, feuille « Publications »');
    expect(t.headers).toEqual(['Date', 'Légende', 'Colonne 3', 'Réactions']);
    expect(t.rows).toEqual([
      ['2026-11-03', 'Bonjour', '', '1234'],
      ['2026-11-04 12:00', 'Promo', 'VRAI', '12'],
    ]);
  });

  it('archive non Excel, endommagée ou trop volumineuse une fois décompressée : refusée', () => {
    expect(kind(() => readXlsx(zipSync({ 'a.txt': strToU8('x') })))).toBe('unsupported');
    expect(kind(() => readXlsx(new Uint8Array([0x50, 0x4b, 3, 4, 1, 2, 3])))).toBe('malformed');
    const bomb = zipSync({ 'xl/workbook.xml': new Uint8Array(LIMITS.maxUncompressedBytes + 1) }, { level: 9 });
    expect(bomb.length).toBeLessThan(200_000);
    expect(kind(() => readXlsx(bomb))).toBe('too_large');
  });

  it('références de colonnes et numéros de série Excel', () => {
    expect([columnIndex('A1'), columnIndex('Z9'), columnIndex('AA10'), columnIndex('x')]).toEqual([0, 25, 26, null]);
    expect(serialToIso(45658)).toBe('2025-01-01');
    expect(serialToIso(45658.75)).toBe('2025-01-01 18:00');
    expect(serialToIso(0, true)).toBe('1904-01-01');
  });
});

describe('publications importées', () => {
  it('correspondance proposée pour les exports français et anglais', () => {
    const fr = guessMapping(['Identifiant', 'Heure de publication', 'Type de publication', 'Description', 'Mentions J’aime', 'Commentaires', 'Partages', 'Enregistrements', 'Couverture']);
    expect(fr).toEqual({ date: 1, time: null, format: 2, caption: 3, reactions: 4, comments: 5, shares: 6, saves: 7, reach: 8 });
    const en = guessMapping(['Publish time', 'Post type', 'Title', 'Likes', 'Comments', 'Shares', 'Reach']);
    expect(en).toMatchObject({ date: 0, format: 1, caption: 2, reactions: 3, comments: 4, shares: 5, reach: 6, saves: null });
  });

  it('dates : ISO, jour/mois, mois/jour, heure, AM/PM ; impossibles refusées', () => {
    expect(parseDateTime('2026-11-03T14:05:00', 'dmy')).toEqual({ date: '2026-11-03', time: '14:05' });
    expect(parseDateTime('03/11/2026 14:05', 'dmy')).toEqual({ date: '2026-11-03', time: '14:05' });
    expect(parseDateTime('11/03/2026 2:05 PM', 'mdy')).toEqual({ date: '2026-11-03', time: '14:05' });
    expect(parseDateTime('03.11.2026', 'dmy')).toEqual({ date: '2026-11-03', time: '' });
    expect(parseDateTime('31/02/2026', 'dmy')).toBeNull();
    expect(parseDateTime('hier', 'dmy')).toBeNull();
    expect(parseDateTime('03/11/2026 25:00', 'dmy')).toBeNull();
    expect(guessDateOrder(['03/11/2026', '25/11/2026'])).toBe('dmy');
    expect(guessDateOrder(['11/25/2026'])).toBe('mdy');
    expect(parseTime('14h05')).toBe('14:05');
    expect(parseTime('12:30 am')).toBe('00:30');
  });

  it('formats reconnus, sinon « Autre »', () => {
    expect(['Photo', 'Carrousel', 'Reels', 'Vidéo', 'Story', 'Lien', 'IGTV mystère'].map(parseFormat)).toEqual([
      'image',
      'carousel',
      'reel',
      'video',
      'story',
      'link',
      'other',
    ]);
  });

  it('lignes hors période et sans date écartées ; valeurs illisibles laissées vides (N/D), jamais 0', () => {
    const table = parseCsv(
      [
        'Date;Type;Légende;J’aime;Commentaires;Portée',
        '03/11/2026 14:05;Photo;Nouveau pagne;1 234;;5000',
        '15/10/2026;Photo;Trop tôt;5;1;10',
        ';Photo;Sans date;5;1;10',
        'demain;Photo;Date illisible;5;1;10',
        '20/11/2026;Carrousel;Promo;1,234;-2;12,5',
      ].join('\n'),
    );
    const r = rowsToPosts(table, guessMapping(table.headers), { order: 'dmy', periodStart: '2026-11-01', periodEnd: '2026-11-30', keyPrefix: 'i' });
    expect(r.posts).toEqual([
      { key: 'i-2', date: '2026-11-03', time: '14:05', format: 'image', caption: 'Nouveau pagne', reactions: '1234', comments: '', shares: '', saves: '', reach: '5000' },
      { key: 'i-6', date: '2026-11-20', time: '', format: 'carousel', caption: 'Promo', reactions: '', comments: '', shares: '', saves: '', reach: '' },
    ]);
    expect(r.outsidePeriod).toBe(1);
    expect(r.withoutDate).toBe(2);
    expect(r.issues).toEqual([
      { row: 5, field: 'date', value: 'demain' },
      { row: 6, field: 'reactions', value: '1,234' },
      { row: 6, field: 'comments', value: '-2' },
      { row: 6, field: 'reach', value: '12,5' },
    ]);
  });

  it('format sans colonne : « Autre » ; empreinte SHA-256', async () => {
    const table = parseCsv('Date\n2026-11-03');
    const r = rowsToPosts(table, guessMapping(table.headers), { order: 'dmy', periodStart: '2026-11-01', periodEnd: '2026-11-30', keyPrefix: 'k' });
    expect(r.posts[0]?.format).toBe('other');
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
