import { unzipSync, type UnzipFileInfo } from 'fflate';
import { finishTable, ImportError, LIMITS, type ImportedTable } from './table';

/**
 * Lecture minimale d'un classeur XLSX (Office Open XML) : première feuille, valeurs affichables.
 * Pas de formules recalculées (valeur mise en cache par Excel), pas de macros, aucune ressource externe.
 * Archive contrôlée avant décompression (nombre d'entrées, taille déclarée) contre les « bombes zip ».
 */
export function readXlsx(bytes: Uint8Array): ImportedTable {
  let entries = 0;
  let declared = 0;
  const wanted = (f: UnzipFileInfo) => {
    entries += 1;
    if (entries > LIMITS.maxZipEntries) throw new ImportError('malformed', 'archive trop fragmentée');
    const keep =
      f.name === 'xl/workbook.xml' ||
      f.name === 'xl/_rels/workbook.xml.rels' ||
      f.name === 'xl/sharedStrings.xml' ||
      f.name === 'xl/styles.xml' ||
      /^xl\/worksheets\/sheet\d+\.xml$/.test(f.name);
    if (keep) {
      declared += f.originalSize;
      if (declared > LIMITS.maxUncompressedBytes) throw new ImportError('too_large', 'contenu décompressé trop volumineux');
    }
    return keep;
  };
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: wanted });
  } catch (e) {
    if (e instanceof ImportError) throw e;
    throw new ImportError('malformed');
  }
  const xml = (name: string): Document | null => {
    const data = files[name];
    if (!data) return null;
    const doc = new DOMParser().parseFromString(new TextDecoder('utf-8').decode(data), 'application/xml');
    if (doc.getElementsByTagName('parsererror').length > 0) throw new ImportError('malformed');
    return doc;
  };

  const workbook = xml('xl/workbook.xml');
  if (!workbook) throw new ImportError('unsupported');
  const sheetEl = workbook.getElementsByTagName('sheet')[0];
  if (!sheetEl) throw new ImportError('empty');
  const sheetName = sheetEl.getAttribute('name') ?? 'Feuille 1';
  const relId = sheetEl.getAttribute('r:id') ?? sheetEl.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const rels = xml('xl/_rels/workbook.xml.rels');
  if (rels && relId) {
    for (const r of Array.from(rels.getElementsByTagName('Relationship'))) {
      if (r.getAttribute('Id') === relId) {
        const target = (r.getAttribute('Target') ?? '').replace(/^\/?xl\//, '').replace(/^\//, '');
        sheetPath = `xl/${target}`;
      }
    }
  }
  const sheet = xml(sheetPath);
  if (!sheet) throw new ImportError('malformed');
  const date1904 = workbook.getElementsByTagName('workbookPr')[0]?.getAttribute('date1904') === '1';

  const shared: string[] = [];
  const sst = xml('xl/sharedStrings.xml');
  if (sst) {
    for (const si of Array.from(sst.getElementsByTagName('si'))) {
      shared.push(Array.from(si.getElementsByTagName('t')).map((t) => t.textContent ?? '').join(''));
    }
  }
  const dateStyles = readDateStyles(xml('xl/styles.xml'));

  const rows: string[][] = [];
  for (const rowEl of Array.from(sheet.getElementsByTagName('row'))) {
    if (rows.length > LIMITS.maxRows + 1) throw new ImportError('too_many_rows');
    const row: string[] = [];
    for (const c of Array.from(rowEl.getElementsByTagName('c'))) {
      const col = columnIndex(c.getAttribute('r'));
      if (col === null || col >= LIMITS.maxColumns) {
        if (col !== null) throw new ImportError('too_many_columns');
        continue;
      }
      const type = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      let value: string;
      if (type === 's') value = shared[Number(v)] ?? '';
      else if (type === 'inlineStr') value = Array.from(c.getElementsByTagName('t')).map((t) => t.textContent ?? '').join('');
      else if (type === 'b') value = v === '1' ? 'VRAI' : 'FAUX';
      else if (type === 'e') value = '';
      else if (type === 'str') value = v;
      else if (v !== '' && dateStyles.has(Number(c.getAttribute('s') ?? '0'))) value = serialToIso(Number(v), date1904);
      else value = v;
      while (row.length < col) row.push('');
      row[col] = value;
    }
    rows.push(row);
  }
  return finishTable(rows, `Excel, feuille « ${sheetName} »`);
}

/** Index de colonne à partir d'une référence « AB12 » (A = 0). */
export function columnIndex(ref: string | null): number | null {
  const m = /^([A-Z]{1,3})\d+$/.exec(ref ?? '');
  if (!m) return null;
  let n = 0;
  for (const ch of m[1] as string) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

/** Styles de cellule dont le format est une date ou une heure (formats intégrés ou personnalisés). */
export function readDateStyles(styles: Document | null): Set<number> {
  const result = new Set<number>();
  if (!styles) return result;
  const custom = new Map<number, string>();
  for (const f of Array.from(styles.getElementsByTagName('numFmt'))) {
    custom.set(Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') ?? '');
  }
  const xfs = styles.getElementsByTagName('cellXfs')[0];
  if (!xfs) return result;
  Array.from(xfs.getElementsByTagName('xf')).forEach((xf, i) => {
    const id = Number(xf.getAttribute('numFmtId') ?? '0');
    const code = custom.get(id);
    const isDate = BUILTIN_DATE_FORMATS.has(id) || (code !== undefined && /[dmyhs]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')));
    if (isDate) result.add(i);
  });
  return result;
}

/** Numéro de série Excel → « AAAA-MM-JJ » ou « AAAA-MM-JJ HH:MM » (heure du classeur, sans fuseau). */
export function serialToIso(serial: number, date1904 = false): string {
  if (!Number.isFinite(serial)) return '';
  // Système 1900 : jour 1 = 1900-01-01, avec le 29/02/1900 fictif d'Excel (époque effective 1899-12-30).
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const ms = Math.round(serial * 86_400_000 / 60_000) * 60_000;
  const d = new Date(epoch + ms);
  const iso = d.toISOString();
  const time = iso.slice(11, 16);
  return time === '00:00' && Number.isInteger(serial) ? iso.slice(0, 10) : `${iso.slice(0, 10)} ${time}`;
}
