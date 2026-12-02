import { POST_FORMATS, type PostFormat } from '@strateo/analytics-engine';
import { parseFrenchNumber } from '../audit/numbers';
import type { PostDraft } from '../audit/draft';
import type { ImportedTable } from './table';

/** Champs d'une publication qu'une colonne peut alimenter. */
export const POST_FIELDS = ['date', 'time', 'format', 'caption', 'reactions', 'comments', 'shares', 'saves', 'reach'] as const;
export type PostField = (typeof POST_FIELDS)[number];
export type Mapping = Readonly<Record<PostField, number | null>>;

export const POST_FIELD_LABELS: Readonly<Record<PostField, string>> = {
  date: 'Date de publication',
  time: 'Heure (si colonne séparée)',
  format: 'Format',
  caption: 'Légende',
  reactions: 'Réactions',
  comments: 'Commentaires',
  shares: 'Partages',
  saves: 'Enregistrements',
  reach: 'Portée',
};

const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Intitulés courants des exports (Meta Business Suite, TikTok, LinkedIn…) en français et en anglais. */
const SYNONYMS: Readonly<Record<PostField, readonly string[]>> = {
  date: ['date', 'date de publication', 'heure de publication', 'publie le', 'publication date', 'publish time', 'published', 'date published', 'created', 'posted', 'date de creation'],
  time: ['heure', 'time', 'hour'],
  format: ['format', 'type', 'type de publication', 'post type', 'media type', 'type de contenu', 'content type'],
  caption: ['legende', 'description', 'texte', 'message', 'caption', 'titre', 'title', 'post text', 'contenu'],
  reactions: ['reactions', 'mentions j aime', 'j aime', 'likes', 'like', 'reactions mentions j aime'],
  comments: ['commentaires', 'comments', 'comment'],
  shares: ['partages', 'shares', 'share', 'reposts', 'retweets'],
  saves: ['enregistrements', 'saves', 'saved', 'sauvegardes'],
  reach: ['portee', 'couverture', 'reach', 'comptes touches', 'accounts reached', 'personnes touchees'],
};

/** Correspondance proposée : intitulé identique d'abord, puis intitulé qui commence par un synonyme. Chaque colonne sert une fois. */
export function guessMapping(headers: readonly string[]): Mapping {
  const norm = headers.map(normalize);
  const used = new Set<number>();
  const result = Object.fromEntries(POST_FIELDS.map((f) => [f, null])) as Record<PostField, number | null>;
  for (const pass of ['exact', 'prefix'] as const) {
    for (const field of POST_FIELDS) {
      if (result[field] !== null) continue;
      const i = norm.findIndex(
        (h, idx) => !used.has(idx) && SYNONYMS[field].some((s) => (pass === 'exact' ? h === s : h.startsWith(`${s} `) || h === s)),
      );
      if (i >= 0) {
        result[field] = i;
        used.add(i);
      }
    }
  }
  return result;
}

export type DateOrder = 'dmy' | 'mdy';

/** Ordre jour/mois déduit des valeurs (une partie > 12 tranche) ; par défaut jour/mois, usage francophone. */
export function guessDateOrder(values: readonly string[]): DateOrder {
  for (const v of values) {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-]\d{4}/.exec(v.trim());
    if (!m) continue;
    if (Number(m[1]) > 12) return 'dmy';
    if (Number(m[2]) > 12) return 'mdy';
  }
  return 'dmy';
}

const pad = (n: number) => String(n).padStart(2, '0');
const validDate = (y: number, mo: number, d: number) => {
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
};

/** Date et heure lues : « AAAA-MM-JJ[ T]HH:MM », « JJ/MM/AAAA HH:MM » ou « MM/JJ/AAAA » selon l'ordre ; null si illisible. */
export function parseDateTime(value: string, order: DateOrder): { date: string; time: string } | null {
  const v = value.trim();
  let y: number;
  let mo: number;
  let d: number;
  let rest: string;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(.*)$/.exec(v);
  if (m) {
    [y, mo, d, rest] = [Number(m[1]), Number(m[2]), Number(m[3]), m[4] as string];
  } else {
    m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(.*)$/.exec(v);
    if (!m) return null;
    const [a, b] = [Number(m[1]), Number(m[2])];
    [d, mo] = order === 'dmy' ? [a, b] : [b, a];
    y = Number(m[3]);
    rest = m[4] as string;
  }
  if (!validDate(y, mo, d)) return null;
  let time = '';
  const t = /^(?:[T ,]+|\s+à\s+)(\d{1,2})[:h](\d{2})(?::\d{2}(?:\.\d+)?)?\s*(am|pm)?/i.exec(rest);
  if (t) {
    let h = Number(t[1]);
    const min = Number(t[2]);
    const ap = t[3]?.toLowerCase();
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    if (h > 23 || min > 59) return null;
    time = `${pad(h)}:${pad(min)}`;
  } else if (rest.trim() !== '' && !/^[TZ\s]*$/.test(rest)) {
    return null;
  }
  return { date: `${y}-${pad(mo)}-${pad(d)}`, time };
}

/** Heure seule « 14:05 », « 14h05 », « 2:05 PM » ; null si illisible. */
export function parseTime(value: string): string | null {
  const t = /^(\d{1,2})[:h](\d{2})(?::\d{2})?\s*(am|pm)?$/i.exec(value.trim());
  if (!t) return null;
  let h = Number(t[1]);
  const ap = t[3]?.toLowerCase();
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  const min = Number(t[2]);
  return h > 23 || min > 59 ? null : `${pad(h)}:${pad(min)}`;
}

const FORMAT_SYNONYMS: readonly (readonly [PostFormat, readonly string[]])[] = [
  ['carousel', ['carrousel', 'carousel', 'album', 'diaporama']],
  ['reel', ['reel', 'reels', 'short', 'shorts', 'video courte', 'clip']],
  ['story', ['story', 'stories', 'statut']],
  ['video', ['video', 'live', 'direct']],
  ['image', ['image', 'photo', 'picture', 'img']],
  ['link', ['lien', 'link', 'article']],
  ['text', ['texte', 'text', 'statut texte', 'status']],
];

/** Format reconnu, sinon « Autre » (jamais un format deviné au hasard). */
export function parseFormat(value: string): PostFormat {
  const v = normalize(value);
  if ((POST_FORMATS as readonly string[]).includes(v)) return v as PostFormat;
  for (const [format, words] of FORMAT_SYNONYMS) if (words.some((w) => v === w || v.startsWith(`${w} `) || v.endsWith(` ${w}`))) return format;
  return 'other';
}

export type RowIssue = { readonly row: number; readonly field: PostField; readonly value: string };

export type PostsImport = {
  readonly posts: readonly PostDraft[];
  /** Valeurs illisibles : laissées vides (N/D), jamais 0. Numéro de ligne du fichier (en-tête = 1). */
  readonly issues: readonly RowIssue[];
  readonly withoutDate: number;
  readonly outsidePeriod: number;
};

const METRICS = ['reactions', 'comments', 'shares', 'saves', 'reach'] as const;

/**
 * Publications construites à partir du tableau et de la correspondance des colonnes. Une valeur vide ou illisible reste
 * vide (N/D) ; les lignes sans date lisible et hors de la période de l'audit sont écartées et comptées.
 */
export function rowsToPosts(
  table: ImportedTable,
  mapping: Mapping,
  options: { readonly order: DateOrder; readonly periodStart: string; readonly periodEnd: string; readonly keyPrefix: string },
): PostsImport {
  const posts: PostDraft[] = [];
  const issues: RowIssue[] = [];
  let withoutDate = 0;
  let outsidePeriod = 0;
  const cell = (row: readonly string[], f: PostField) => (mapping[f] === null ? '' : (row[mapping[f] as number] ?? '').trim());
  table.rows.forEach((row, i) => {
    const line = i + 2;
    const rawDate = cell(row, 'date');
    const parsed = rawDate === '' ? null : parseDateTime(rawDate, options.order);
    if (!parsed) {
      withoutDate += 1;
      if (rawDate !== '') issues.push({ row: line, field: 'date', value: rawDate });
      return;
    }
    if (parsed.date < options.periodStart || parsed.date > options.periodEnd) {
      outsidePeriod += 1;
      return;
    }
    let time = parsed.time;
    const rawTime = cell(row, 'time');
    if (rawTime !== '') {
      const t = parseTime(rawTime);
      if (t) time = t;
      else issues.push({ row: line, field: 'time', value: rawTime });
    }
    const metrics = Object.fromEntries(
      METRICS.map((f) => {
        const raw = cell(row, f);
        if (raw === '') return [f, ''];
        // Des comptes : entiers positifs seulement. « 1,234 » (séparateur anglais) ou « 12,5 » restent N/D plutôt que mal lus.
        const n = parseFrenchNumber(raw);
        if (n === undefined || Number.isNaN(n) || !Number.isInteger(n) || n < 0) {
          issues.push({ row: line, field: f, value: raw });
          return [f, ''];
        }
        return [f, String(n)];
      }),
    ) as Record<(typeof METRICS)[number], string>;
    posts.push({
      key: `${options.keyPrefix}-${line}`,
      date: parsed.date,
      time,
      format: mapping.format === null ? 'other' : parseFormat(cell(row, 'format')),
      caption: cell(row, 'caption').slice(0, 2200),
      ...metrics,
    });
  });
  return { posts, issues, withoutDate, outsidePeriod };
}

/** Empreinte SHA-256 (hexadécimal) du fichier, pour la traçabilité de la source sans conserver le fichier. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
