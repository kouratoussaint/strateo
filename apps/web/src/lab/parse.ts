import type { PostFormat, PostInput } from '@strateo/analytics-engine';

/** Ligne séparant deux légendes dans la zone de texte du laboratoire. */
export const CAPTION_SEPARATOR = '---';

/** Découpe un collage de légendes sur les lignes « --- » ; les segments vides sont ignorés. */
export function splitCaptions(text: string): string[] {
  const out: string[] = [];
  let current: string[] = [];
  const flush = () => {
    const caption = current.join('\n').trim();
    if (caption.length > 0) out.push(caption);
    current = [];
  };
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === CAPTION_SEPARATOR) flush();
    else current.push(line);
  }
  flush();
  return out;
}

/** Liste saisie librement : virgules, points-virgules ou retours à la ligne. */
export function parseList(text: string): string[] {
  return text
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export type Parsed<T> = { readonly value: T; readonly error: null } | { readonly value: null; readonly error: string };

const SPACES = /[\s\u00a0\u202f]/g;

/** Nombre décimal à la française (« 12,5 », « 1 200 ») ou à point ; vide = N/D (null), jamais 0. */
export function parseDecimal(raw: string): Parsed<number | null> {
  const s = raw.replace(SPACES, '').replace(',', '.');
  if (s.length === 0) return { value: null, error: null };
  if (!/^-?\d+(\.\d+)?$/.test(s)) return { value: null, error: 'Nombre attendu, par exemple 12,5.' };
  return { value: Number(s), error: null };
}

/** Effectif : entier positif ou nul ; vide = N/D. */
export function parseCount(raw: string): Parsed<number | null> {
  const s = raw.replace(SPACES, '');
  if (s.length === 0) return { value: null, error: null };
  if (!/^\d+$/.test(s)) return { value: null, error: 'Nombre entier positif attendu.' };
  return { value: Number(s), error: null };
}

const FORMAT_ALIASES: Readonly<Record<string, PostFormat>> = {
  image: 'image',
  photo: 'image',
  carrousel: 'carousel',
  carousel: 'carousel',
  album: 'carousel',
  video: 'video',
  reel: 'reel',
  reels: 'reel',
  story: 'story',
  stories: 'story',
  texte: 'text',
  text: 'text',
  statut: 'text',
  lien: 'link',
  link: 'link',
  autre: 'other',
  other: 'other',
};

const fold = (s: string): string =>
  s
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');

export function parseFormat(raw: string): PostFormat | null {
  return FORMAT_ALIASES[fold(raw)] ?? null;
}

export interface LocalDateTime {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  /** null si l'heure n'est pas indiquée. */
  readonly hour: number | null;
  readonly minute: number | null;
}

const ISO_DATE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2})[:h](\d{2}))?$/;
const FR_DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2})[:h](\d{2}))?$/;

/** « AAAA-MM-JJ », « JJ/MM/AAAA », heure facultative « HH:MM » ou « HHhMM ». Rejette les dates inexistantes. */
export function parseLocalDateTime(raw: string): LocalDateTime | null {
  const s = raw.trim();
  let parts: (string | undefined)[] | null = null;
  const iso = ISO_DATE.exec(s);
  if (iso) parts = [iso[1], iso[2], iso[3], iso[4], iso[5]];
  const fr = iso ? null : FR_DATE.exec(s);
  if (fr) parts = [fr[3], fr[2], fr[1], fr[4], fr[5]];
  if (parts === null) return null;
  const [year, month, day] = parts.slice(0, 3).map(Number) as [number, number, number];
  const hour = parts[3] === undefined ? null : Number(parts[3]);
  const minute = parts[4] === undefined ? null : Number(parts[4]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  if (hour !== null && (hour > 23 || (minute ?? 0) > 59)) return null;
  return { year, month, day, hour, minute };
}

/** Heure locale de l'espace (décalage fixe en minutes) → horodatage UTC en millisecondes. */
export function toUtcMs(t: LocalDateTime, utcOffsetMinutes: number): number {
  return Date.UTC(t.year, t.month - 1, t.day, t.hour ?? 0, t.minute ?? 0) - utcOffsetMinutes * 60_000;
}

export interface PostLineError {
  readonly line: number;
  readonly message: string;
}

export interface ParsedPosts {
  readonly posts: PostInput[];
  readonly errors: PostLineError[];
  /** false si au moins une publication datée n'a pas d'heure : la répartition horaire ne doit pas être affichée. */
  readonly allTimed: boolean;
}

export const POST_COLUMNS = ['date', 'format', 'réactions', 'commentaires', 'partages', 'enregistrements', 'portée'] as const;
const METRIC_KEYS = ['reactions', 'comments', 'shares', 'saves', 'reach'] as const;

function splitFields(line: string): string[] {
  const sep = line.includes(';') ? ';' : line.includes('\t') ? '\t' : ',';
  return line.split(sep).map((f) => f.trim());
}

/**
 * Une publication par ligne : date ; format ; réactions ; commentaires ; partages ; enregistrements ; portée.
 * Les colonnes de mesures absentes ou vides sont N/D. Une ligne d'en-tête commençant par « date » est ignorée,
 * ainsi que les lignes vides ou commençant par « # ».
 */
export function parsePosts(text: string, utcOffsetMinutes = 0): ParsedPosts {
  const posts: PostInput[] = [];
  const errors: PostLineError[] = [];
  let allTimed = true;
  let seenData = false;
  text.split(/\r?\n/).forEach((rawLine, index) => {
    const line = index + 1;
    const trimmed = rawLine.trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) return;
    const fields = splitFields(trimmed);
    if (!seenData && fold(fields[0] ?? '').startsWith('date')) {
      seenData = true;
      return;
    }
    seenData = true;
    if (fields.length > POST_COLUMNS.length) {
      errors.push({ line, message: `${fields.length} colonnes au lieu de ${POST_COLUMNS.length} au plus.` });
      return;
    }
    const [dateRaw = '', formatRaw = '', ...metricRaw] = fields;
    let publishedAtMs: number | null = null;
    if (dateRaw.length > 0) {
      const t = parseLocalDateTime(dateRaw);
      if (t === null) {
        errors.push({ line, message: `Date invalide « ${dateRaw} » : utilisez AAAA-MM-JJ ou JJ/MM/AAAA, heure facultative.` });
        return;
      }
      if (t.hour === null) allTimed = false;
      publishedAtMs = toUtcMs(t, utcOffsetMinutes);
    }
    const format = parseFormat(formatRaw);
    if (format === null) {
      errors.push({
        line,
        message: `Format « ${formatRaw} » inconnu : image, carrousel, vidéo, reel, story, texte, lien ou autre.`,
      });
      return;
    }
    const metrics: Record<(typeof METRIC_KEYS)[number], number | null> = {
      reactions: null,
      comments: null,
      shares: null,
      saves: null,
      reach: null,
    };
    for (const [i, key] of METRIC_KEYS.entries()) {
      const parsed = parseCount(metricRaw[i] ?? '');
      if (parsed.error !== null) {
        errors.push({ line, message: `Colonne « ${POST_COLUMNS[i + 2]} » : ${parsed.error}` });
        return;
      }
      metrics[key] = parsed.value;
    }
    posts.push({ id: `ligne-${line}`, publishedAtMs, format, metrics });
  });
  return { posts, errors, allTimed };
}
