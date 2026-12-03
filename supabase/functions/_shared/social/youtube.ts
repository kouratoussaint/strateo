// Connecteur YouTube Data API v3 (ADR-0048) : recherche de chaînes et lecture des données publiques d'une chaîne.
// Fonctions pures (fetch injecté) testées dans packages/social-search. Les réponses de Google sont des données externes
// non fiables : chaînes nettoyées et bornées, nombres vérifiés (valeur absente ou masquée = null, jamais 0), rien n'est
// interprété comme une instruction.

/**
 * Erreurs communes aux connecteurs. expired : connexion Facebook expirée ou annulée (se reconnecter) ; forbidden :
 * Page inaccessible tant que Meta n'a pas validé l'application (ADR-0056) ; pending : connexion pas encore terminée.
 */
export type SocialErrorKind = 'invalid' | 'not_found' | 'quota' | 'unavailable' | 'upstream' | 'expired' | 'forbidden' | 'pending';

export class SocialError extends Error {
  constructor(readonly kind: SocialErrorKind) {
    super(kind);
    this.name = 'SocialError';
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Chaîne trouvée : de quoi la reconnaître avant de lancer l'audit. */
export type ChannelSummary = {
  readonly id: string;
  readonly name: string;
  readonly handle: string | null;
  readonly description: string;
  /** null : nombre masqué par la chaîne ou absent. */
  readonly subscribers: number | null;
  readonly videos: number | null;
};

export type ChannelProfile = ChannelSummary & {
  readonly url: string;
  readonly country: string | null;
  readonly views: number | null;
  readonly keywords: readonly string[];
  /** Bannière présente ; null si la réponse ne permet pas de le savoir. */
  readonly bannerPresent: boolean | null;
};

export type ChannelVideo = {
  readonly id: string;
  readonly url: string;
  /** Horodatage ISO 8601 (UTC). */
  readonly publishedAt: string;
  readonly title: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly durationSeconds: number | null;
  readonly views: number | null;
  /** null : mentions « J'aime » masquées par la chaîne. */
  readonly likes: number | null;
  /** null : commentaires désactivés ou nombre absent. */
  readonly comments: number | null;
};

export type ChannelRead = {
  readonly profile: ChannelProfile;
  /** Vidéos publiées dans la période (à un jour près : le client applique le fuseau de l'espace). */
  readonly videos: readonly ChannelVideo[];
  /** Toutes les vidéos de la période ont été lues (sinon : limite atteinte, échantillon). */
  readonly complete: boolean;
  readonly fetchedAt: string;
};

export const YOUTUBE_LIMITS = {
  queryMin: 2,
  queryMax: 100,
  searchResults: 8,
  /** Pages de 50 vidéos parcourues au plus dans la liste des mises en ligne. */
  maxPages: 4,
  maxVideos: 200,
  periodMaxDays: 400,
  timeoutMs: 8000,
  maxResponseBytes: 2 * 1024 * 1024,
} as const;

const API = 'https://www.googleapis.com/youtube/v3';
const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const HANDLE = /^[A-Za-z0-9._-]{3,30}$/;
const DAY_MS = 86_400_000;

export type ChannelQuery =
  | { readonly kind: 'id'; readonly id: string }
  | { readonly kind: 'handle'; readonly handle: string }
  | { readonly kind: 'text'; readonly text: string };

// Caractères de contrôle (sauf saut de ligne) et de remplacement retirés.
// deno-lint-ignore no-control-regex
const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f�​-‏‪-‮⁦-⁩]/g;

/** Texte externe nettoyé : normalisé, sans caractère de contrôle ni d'orientation, borné. */
export function cleanText(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  return v.normalize('NFC').replace(/\r\n?/g, '\n').replace(CONTROL, '').trim().slice(0, max).trim();
}

/** Nombre entier positif fourni en texte par l'API ; null si absent ou invalide (jamais 0 par défaut). */
export function countOf(v: unknown): number | null {
  if (typeof v !== 'string' || !/^\d{1,15}$/.test(v)) return null;
  return Number(v);
}

/** Durée ISO 8601 (PT1H2M3S, P1DT…) en secondes ; null si illisible. */
export function durationSeconds(v: unknown): number | null {
  if (typeof v !== 'string') return null;
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v);
  if (!m || v === 'P' || v.endsWith('T')) return null;
  const [d, h, min, s] = [m[1], m[2], m[3], m[4]].map((x) => (x === undefined ? 0 : Number(x)));
  return (d as number) * 86400 + (h as number) * 3600 + (min as number) * 60 + (s as number);
}

/**
 * Ce que la personne a saisi : adresse de chaîne (youtube.com/channel/UC…, youtube.com/@nom), identifiant UC…,
 * nom de la chaîne (@nom) ou texte libre (recherche). null si la saisie est vide, trop courte ou trop longue.
 */
export function parseChannelQuery(raw: string): ChannelQuery | null {
  const q = raw.normalize('NFC').replace(CONTROL, '').trim();
  if (q.length < YOUTUBE_LIMITS.queryMin || q.length > YOUTUBE_LIMITS.queryMax) return null;
  if (/^https?:\/\//i.test(q) || /^(www\.|m\.)?youtube\.com\//i.test(q)) {
    let url: URL;
    try {
      url = new URL(/^https?:\/\//i.test(q) ? q : `https://${q}`);
    } catch {
      return null;
    }
    if (!/^(www\.|m\.)?youtube\.com$/i.test(url.hostname)) return null;
    const [first, second] = url.pathname.split('/').filter(Boolean);
    if (first === 'channel' && second && CHANNEL_ID.test(second)) return { kind: 'id', id: second };
    if (first?.startsWith('@') && HANDLE.test(decodeURIComponent(first.slice(1)))) {
      return { kind: 'handle', handle: decodeURIComponent(first.slice(1)) };
    }
    return null;
  }
  if (CHANNEL_ID.test(q)) return { kind: 'id', id: q };
  if (q.startsWith('@')) return HANDLE.test(q.slice(1)) ? { kind: 'handle', handle: q.slice(1) } : null;
  return /[\p{L}\p{N}]/u.test(q) ? { kind: 'text', text: q } : null;
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

async function apiGet(path: string, params: Record<string, string>, key: string, fetchFn: FetchLike): Promise<Json> {
  const url = `${API}/${path}?${new URLSearchParams({ ...params, key }).toString()}`;
  let res: Response;
  try {
    res = await fetchFn(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(YOUTUBE_LIMITS.timeoutMs) });
  } catch {
    throw new SocialError('upstream');
  }
  const text = await res.text().catch(() => '');
  if (text.length > YOUTUBE_LIMITS.maxResponseBytes) throw new SocialError('upstream');
  let body: Json = {};
  try {
    body = obj(JSON.parse(text));
  } catch {
    if (res.ok) throw new SocialError('upstream');
  }
  if (res.ok) return body;
  const reasons = arr(obj(body.error).errors).map((e) => obj(e).reason);
  if (reasons.some((r) => r === 'quotaExceeded' || r === 'dailyLimitExceeded' || r === 'rateLimitExceeded' || r === 'userRateLimitExceeded')) {
    throw new SocialError('quota');
  }
  if (reasons.some((r) => r === 'keyInvalid' || r === 'accessNotConfigured' || r === 'forbidden' || r === 'ipRefererBlocked')) {
    throw new SocialError('unavailable');
  }
  if (res.status === 404) throw new SocialError('not_found');
  if (res.status === 400) throw new SocialError('invalid');
  throw new SocialError('upstream');
}

function summaryOf(item: unknown): ChannelSummary | null {
  const c = obj(item);
  const id = typeof c.id === 'string' && CHANNEL_ID.test(c.id) ? c.id : null;
  if (!id) return null;
  const snippet = obj(c.snippet);
  const stats = obj(c.statistics);
  const custom = cleanText(snippet.customUrl, 40);
  return {
    id,
    name: cleanText(snippet.title, 200) || id,
    handle: custom.startsWith('@') && HANDLE.test(custom.slice(1)) ? custom : null,
    description: cleanText(snippet.description, 5000),
    subscribers: stats.hiddenSubscriberCount === true ? null : countOf(stats.subscriberCount),
    videos: countOf(stats.videoCount),
  };
}

/** Chaînes correspondant à la saisie ; « searched » : la recherche par texte (quota dédié de Google) a été utilisée. */
export async function searchChannels(
  query: ChannelQuery,
  key: string,
  fetchFn: FetchLike,
): Promise<{ results: ChannelSummary[]; searched: boolean }> {
  let ids: string[];
  let searched = false;
  if (query.kind === 'text') {
    const found = await apiGet(
      'search',
      { part: 'snippet', type: 'channel', q: query.text, maxResults: String(YOUTUBE_LIMITS.searchResults) },
      key,
      fetchFn,
    );
    searched = true;
    ids = arr(found.items)
      .map((i) => obj(obj(i).id).channelId)
      .filter((id): id is string => typeof id === 'string' && CHANNEL_ID.test(id));
    if (ids.length === 0) return { results: [], searched };
  } else {
    ids = [];
  }
  const params: Record<string, string> = { part: 'snippet,statistics', maxResults: String(YOUTUBE_LIMITS.searchResults) };
  if (query.kind === 'id') params.id = query.id;
  else if (query.kind === 'handle') params.forHandle = `@${query.handle}`;
  else params.id = [...new Set(ids)].join(',');
  const channels = await apiGet('channels', params, key, fetchFn);
  const byId = new Map(
    arr(channels.items)
      .map(summaryOf)
      .filter((s): s is ChannelSummary => s !== null)
      .map((s) => [s.id, s]),
  );
  // Ordre de pertinence de la recherche conservé ; une chaîne supprimée entre-temps disparaît.
  const order = query.kind === 'text' ? ids : [...byId.keys()];
  return { results: [...new Set(order)].map((id) => byId.get(id)).filter((s): s is ChannelSummary => s !== undefined), searched };
}

/** Période « AAAA-MM-JJ » valide, dans l'ordre, au plus YOUTUBE_LIMITS.periodMaxDays jours. */
export function parsePeriod(since: unknown, until: unknown): { sinceMs: number; untilMs: number } | null {
  if (typeof since !== 'string' || typeof until !== 'string') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since) || !/^\d{4}-\d{2}-\d{2}$/.test(until)) return null;
  const sinceMs = Date.parse(`${since}T00:00:00Z`);
  const untilMs = Date.parse(`${until}T00:00:00Z`);
  if (Number.isNaN(sinceMs) || Number.isNaN(untilMs) || untilMs < sinceMs) return null;
  if (new Date(sinceMs).toISOString().slice(0, 10) !== since || new Date(untilMs).toISOString().slice(0, 10) !== until) return null;
  if ((untilMs - sinceMs) / DAY_MS > YOUTUBE_LIMITS.periodMaxDays) return null;
  return { sinceMs, untilMs };
}

function videoOf(item: unknown): ChannelVideo | null {
  const v = obj(item);
  const id = typeof v.id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(v.id) ? v.id : null;
  const snippet = obj(v.snippet);
  const publishedAt = typeof snippet.publishedAt === 'string' && !Number.isNaN(Date.parse(snippet.publishedAt)) ? snippet.publishedAt : null;
  if (!id || !publishedAt) return null;
  const stats = obj(v.statistics);
  return {
    id,
    url: `https://www.youtube.com/watch?v=${id}`,
    publishedAt: new Date(Date.parse(publishedAt)).toISOString(),
    title: cleanText(snippet.title, 200),
    description: cleanText(snippet.description, 5000),
    tags: arr(snippet.tags)
      .map((t) => cleanText(t, 100))
      .filter(Boolean)
      .slice(0, 30),
    durationSeconds: durationSeconds(obj(v.contentDetails).duration),
    views: countOf(stats.viewCount),
    likes: countOf(stats.likeCount),
    comments: countOf(stats.commentCount),
  };
}

/**
 * Données publiques d'une chaîne : profil et vidéos de la période (marge d'un jour de part et d'autre : le client
 * applique le fuseau de l'espace). Parcourt la liste des mises en ligne, de la plus récente à la plus ancienne.
 */
export async function readChannel(
  id: string,
  period: { sinceMs: number; untilMs: number },
  key: string,
  fetchFn: FetchLike,
  now: () => Date = () => new Date(),
): Promise<ChannelRead> {
  if (!CHANNEL_ID.test(id)) throw new SocialError('invalid');
  const channels = await apiGet('channels', { part: 'snippet,statistics,contentDetails,brandingSettings', id }, key, fetchFn);
  const item = arr(channels.items)[0];
  const summary = summaryOf(item);
  if (!summary) throw new SocialError('not_found');
  const c = obj(item);
  const branding = obj(c.brandingSettings);
  const keywords = cleanText(obj(branding.channel).keywords, 500);
  const banner = obj(branding.image).bannerExternalUrl;
  const profile: ChannelProfile = {
    ...summary,
    url: summary.handle ? `https://www.youtube.com/${summary.handle}` : `https://www.youtube.com/channel/${summary.id}`,
    country: /^[A-Z]{2}$/.test(String(obj(c.snippet).country ?? '')) ? String(obj(c.snippet).country) : null,
    views: countOf(obj(c.statistics).viewCount),
    keywords: (keywords.match(/"[^"]+"|[^\s"]+/g) ?? [])
      .map((k) => k.replace(/"/g, '').trim())
      .filter(Boolean)
      .slice(0, 30),
    bannerPresent: Object.keys(branding).length === 0 ? null : typeof banner === 'string' && banner.length > 0,
  };

  const uploads = obj(obj(c.contentDetails).relatedPlaylists).uploads;
  const from = period.sinceMs - DAY_MS;
  const to = period.untilMs + 2 * DAY_MS;
  const ids: string[] = [];
  let complete = true;
  if (typeof uploads === 'string' && uploads.length > 0) {
    let pageToken: string | undefined;
    let reachedStart = false;
    for (let page = 0; page < YOUTUBE_LIMITS.maxPages && !reachedStart; page++) {
      const params: Record<string, string> = { part: 'contentDetails', playlistId: uploads, maxResults: '50' };
      if (pageToken) params.pageToken = pageToken;
      let list: Json;
      try {
        list = await apiGet('playlistItems', params, key, fetchFn);
      } catch (e) {
        // Chaîne sans aucune vidéo : liste des mises en ligne introuvable.
        if (e instanceof SocialError && e.kind === 'not_found' && page === 0) break;
        throw e;
      }
      for (const it of arr(list.items)) {
        const details = obj(obj(it).contentDetails);
        const videoId = details.videoId;
        const at = Date.parse(String(details.videoPublishedAt ?? ''));
        if (typeof videoId !== 'string' || Number.isNaN(at)) continue;
        if (at < from) {
          reachedStart = true;
          continue;
        }
        if (at < to && ids.length < YOUTUBE_LIMITS.maxVideos) ids.push(videoId);
      }
      pageToken = typeof list.nextPageToken === 'string' ? list.nextPageToken : undefined;
      if (!pageToken) break;
      if (page === YOUTUBE_LIMITS.maxPages - 1 && !reachedStart) complete = false;
    }
    if (ids.length >= YOUTUBE_LIMITS.maxVideos) complete = false;
  }

  const videos: ChannelVideo[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const batch = await apiGet(
      'videos',
      { part: 'snippet,statistics,contentDetails', id: ids.slice(i, i + 50).join(','), maxResults: '50' },
      key,
      fetchFn,
    );
    for (const item2 of arr(batch.items)) {
      const v = videoOf(item2);
      if (v && Date.parse(v.publishedAt) >= from && Date.parse(v.publishedAt) < to) videos.push(v);
    }
  }
  videos.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  return { profile, videos, complete, fetchedAt: now().toISOString() };
}
