import { parseFrenchNumber } from '../audit/numbers';
import { addDays } from '../audit/time';
import { parseDateTime, type DateOrder } from './posts';
import type { ImportedTable } from './table';

/**
 * Statistiques du compte tirées d'un export quotidien (CSV ou XLSX) : abonnés au début et à la fin de la période (total
 * du jour), interactions de la période (somme des jours). Rien n'est estimé : une valeur qui ne peut pas être établie
 * exactement reste vide (N/D), avec sa raison. La portée n'est jamais importée : la portée quotidienne compte des
 * comptes uniques par jour, qui ne s'additionnent pas en portée de la période. Parité Dart (imports/account.dart).
 */
export const ACCOUNT_FIELDS = ['date', 'followers', 'interactions'] as const;
export type AccountField = (typeof ACCOUNT_FIELDS)[number];
export type AccountMapping = Readonly<Record<AccountField, number | null>>;

export const ACCOUNT_FIELD_LABELS: Readonly<Record<AccountField, string>> = {
  date: 'Date',
  followers: 'Abonnés (total du jour)',
  interactions: 'Interactions du jour',
};

const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Intitulés courants des exports quotidiens (Meta Business Suite, TikTok, LinkedIn…), en français et en anglais. */
const SYNONYMS: Readonly<Record<AccountField, readonly string[]>> = {
  date: ['date', 'jour', 'day'],
  followers: ['abonnes', 'nombre d abonnes', 'total abonnes', 'abonnes au total', 'followers', 'total followers', 'lifetime followers', 'fans', 'page followers'],
  interactions: ['interactions', 'interactions totales', 'total interactions', 'engagement', 'engagements', 'interactions avec le contenu', 'content interactions'],
};

/** Correspondance proposée : intitulé identique d'abord, puis intitulé qui commence par un synonyme. Chaque colonne sert une fois. */
export function guessAccountMapping(headers: readonly string[]): AccountMapping {
  const norm = headers.map(normalize);
  const used = new Set<number>();
  const result: Record<AccountField, number | null> = { date: null, followers: null, interactions: null };
  for (const pass of ['exact', 'prefix'] as const) {
    for (const field of ACCOUNT_FIELDS) {
      if (result[field] !== null) continue;
      const i = norm.findIndex((h, idx) => !used.has(idx) && SYNONYMS[field].some((s) => h === s || (pass === 'prefix' && h.startsWith(`${s} `))));
      if (i >= 0) {
        result[field] = i;
        used.add(i);
      }
    }
  }
  return result;
}

export type AccountRowIssue = { readonly row: number; readonly field: AccountField; readonly value: string };

/** Valeur établie, ou raison de son absence (N/D). */
export type Derived = { readonly value: number; readonly basis: string } | { readonly value: null; readonly reason: string };

export type AccountImport = {
  readonly followersStart: Derived;
  readonly followersEnd: Derived;
  readonly interactions: Derived;
  /** Jours de la période présents dans le fichier, sur le nombre de jours de la période. */
  readonly daysCovered: number;
  readonly periodDays: number;
  readonly issues: readonly AccountRowIssue[];
  readonly withoutDate: number;
  readonly duplicates: number;
};

const frDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** Nombre entier positif d'un compte ; « 1,234 » ou « 12,5 » restent illisibles plutôt que mal lus. */
function count(raw: string): number | null | undefined {
  if (raw === '') return undefined;
  const n = parseFrenchNumber(raw);
  return n === undefined || Number.isNaN(n) || !Number.isInteger(n) || n < 0 ? null : n;
}

export function rowsToAccountStats(
  table: ImportedTable,
  mapping: AccountMapping,
  options: { readonly order: DateOrder; readonly periodStart: string; readonly periodEnd: string },
): AccountImport {
  type Day = { followers?: number | null; interactions?: number | null };
  const days = new Map<string, Day>();
  const duplicated = new Set<string>();
  const issues: AccountRowIssue[] = [];
  let withoutDate = 0;
  const cell = (row: readonly string[], f: AccountField) => (mapping[f] === null ? '' : (row[mapping[f] as number] ?? '').trim());
  table.rows.forEach((row, i) => {
    const line = i + 2;
    const rawDate = cell(row, 'date');
    const parsed = rawDate === '' ? null : parseDateTime(rawDate, options.order);
    if (!parsed) {
      withoutDate += 1;
      if (rawDate !== '') issues.push({ row: line, field: 'date', value: rawDate });
      return;
    }
    if (days.has(parsed.date)) {
      duplicated.add(parsed.date);
      return;
    }
    const day: Day = {};
    for (const f of ['followers', 'interactions'] as const) {
      const raw = cell(row, f);
      const v = mapping[f] === null ? undefined : count(raw);
      if (v === null) issues.push({ row: line, field: f, value: raw });
      day[f] = v;
    }
    days.set(parsed.date, day);
  });
  // Une date en double rend ses valeurs incertaines : elle est écartée.
  for (const d of duplicated) days.set(d, { followers: null, interactions: null });

  const periodDays: string[] = [];
  for (let d = options.periodStart; d <= options.periodEnd && periodDays.length <= 400; d = addDays(d, 1)) periodDays.push(d);
  const followersOn = (date: string) => days.get(date)?.followers;

  let followersStart: Derived;
  const before = addDays(options.periodStart, -1);
  const beforeValue = followersOn(before);
  const firstValue = followersOn(options.periodStart);
  if (mapping.followers === null) followersStart = { value: null, reason: 'colonne des abonnés non choisie' };
  else if (typeof beforeValue === 'number') followersStart = { value: beforeValue, basis: `total du ${frDate(before)}, veille du début` };
  else if (typeof firstValue === 'number') followersStart = { value: firstValue, basis: `total du ${frDate(options.periodStart)}, premier jour` };
  else followersStart = { value: null, reason: `aucun total lisible au ${frDate(options.periodStart)} ni la veille` };

  let followersEnd: Derived;
  const lastValue = followersOn(options.periodEnd);
  if (mapping.followers === null) followersEnd = { value: null, reason: 'colonne des abonnés non choisie' };
  else if (typeof lastValue === 'number') followersEnd = { value: lastValue, basis: `total du ${frDate(options.periodEnd)}, dernier jour` };
  else followersEnd = { value: null, reason: `aucun total lisible au ${frDate(options.periodEnd)}` };

  const covered = periodDays.filter((d) => days.has(d)).length;
  let interactions: Derived;
  if (mapping.interactions === null) interactions = { value: null, reason: 'colonne des interactions non choisie' };
  else {
    const values = periodDays.map((d) => days.get(d)?.interactions);
    const missing = values.filter((v) => typeof v !== 'number').length;
    if (missing > 0) interactions = { value: null, reason: `${missing} jour(s) de la période sans valeur lisible : total non calculé` };
    else interactions = { value: (values as number[]).reduce((a, b) => a + b, 0), basis: `somme des ${periodDays.length} jours de la période` };
  }

  return {
    followersStart,
    followersEnd,
    interactions,
    daysCovered: covered,
    periodDays: periodDays.length,
    issues,
    withoutDate,
    duplicates: duplicated.size,
  };
}
