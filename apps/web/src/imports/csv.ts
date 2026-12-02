import { finishTable, ImportError, type ImportedTable } from './table';

const DELIMITERS = [';', ',', '\t'] as const;
const DELIMITER_LABELS: Readonly<Record<(typeof DELIMITERS)[number], string>> = { ';': 'point-virgule', ',': 'virgule', '\t': 'tabulation' };

/** Séparateur le plus fréquent dans la première ligne, hors guillemets (Excel en français : « ; »). */
export function detectDelimiter(text: string): (typeof DELIMITERS)[number] {
  const counts = new Map<string, number>(DELIMITERS.map((d) => [d, 0]));
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === '\n' || ch === '\r')) break;
    else if (!quoted && counts.has(ch)) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  let best: (typeof DELIMITERS)[number] = ',';
  let max = 0;
  for (const d of DELIMITERS) {
    const n = counts.get(d) ?? 0;
    if (n > max) {
      best = d;
      max = n;
    }
  }
  return best;
}

/** Lecture CSV (RFC 4180) : guillemets, guillemets doublés, retours à la ligne dans les champs, CRLF, BOM. */
export function parseCsv(input: string): ImportedTable {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  if (text.trim() === '') throw new ImportError('empty');
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] as string;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      if (rows.length > 5002) throw new ImportError('too_many_rows');
    } else field += ch;
  }
  if (quoted) throw new ImportError('malformed', 'guillemet non fermé');
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return finishTable(rows, `CSV, séparateur ${DELIMITER_LABELS[delimiter]}`);
}

/** Décodage : UTF-8 strict, sinon Windows-1252 (exports Excel anciens). */
export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}
