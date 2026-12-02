/** Tableau lu dans un fichier importé : en-têtes et lignes de texte brut (aucune interprétation à ce stade). */
export type ImportedTable = {
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
  /** Feuille lue (XLSX) ou séparateur détecté (CSV), pour l'affichage. */
  readonly detail: string;
};

/** Limites appliquées avant toute lecture (fichiers volumineux ou piégés refusés). */
export const LIMITS = {
  maxBytes: 10 * 1024 * 1024,
  maxRows: 5000,
  maxColumns: 200,
  maxCellLength: 10_000,
  /** XLSX : taille décompressée totale déclarée et nombre d'entrées de l'archive. */
  maxUncompressedBytes: 50 * 1024 * 1024,
  maxZipEntries: 2000,
} as const;

export type ImportErrorKind = 'too_large' | 'empty' | 'unsupported' | 'malformed' | 'too_many_rows' | 'too_many_columns';

export class ImportError extends Error {
  constructor(
    readonly kind: ImportErrorKind,
    message?: string,
  ) {
    super(message ?? kind);
  }
}

export const IMPORT_ERROR_MESSAGES: Readonly<Record<ImportErrorKind, string>> = {
  too_large: 'Fichier trop volumineux : 10 Mo au maximum.',
  empty: 'Le fichier ne contient aucune ligne de données.',
  unsupported: 'Format non pris en charge : utilisez un fichier CSV ou XLSX (Excel).',
  malformed: 'Le fichier est illisible ou endommagé.',
  too_many_rows: 'Trop de lignes : 5 000 au maximum par import.',
  too_many_columns: 'Trop de colonnes : 200 au maximum.',
};

/** Normalise un tableau : cellules tronquées, lignes vides retirées, colonnes complétées, limites vérifiées. */
export function finishTable(raw: string[][], detail: string): ImportedTable {
  const clean = raw
    .map((r) => r.map((c) => (c.length > LIMITS.maxCellLength ? c.slice(0, LIMITS.maxCellLength) : c).trim()))
    .filter((r) => r.some((c) => c !== ''));
  if (clean.length < 2) throw new ImportError('empty');
  const width = Math.max(...clean.map((r) => r.length));
  if (width > LIMITS.maxColumns) throw new ImportError('too_many_columns');
  if (clean.length - 1 > LIMITS.maxRows) throw new ImportError('too_many_rows');
  const pad = (r: string[]) => [...r, ...Array<string>(width - r.length).fill('')];
  const [head = [], ...rows] = clean.map(pad);
  return { headers: head.map((h, i) => h || `Colonne ${i + 1}`), rows, detail };
}
