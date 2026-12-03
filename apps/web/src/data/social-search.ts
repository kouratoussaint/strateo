import { FunctionsFetchError, FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js';
import type { Platform } from './social';

/**
 * Recherche d'un profil et lecture de ses données publiques par l'API officielle du réseau (ADR-0048), via l'Edge
 * Function social-search : la clé d'API reste sur le serveur. Les réponses sont revérifiées ici (forme et bornes).
 */

/** Réseaux lus automatiquement (les autres : saisie, capture ou export). Facebook : ADR-0056. */
export const SEARCHABLE_PLATFORMS: readonly Platform[] = ['YouTube', 'Facebook'];

export type SocialChannel = {
  readonly id: string;
  readonly name: string;
  readonly handle: string | null;
  readonly description: string;
  /** null : nombre masqué par le profil (N/D). */
  readonly subscribers: number | null;
  readonly videos: number | null;
};

export type SocialVideo = {
  readonly id: string;
  readonly publishedAt: string;
  readonly title: string;
  readonly description: string;
  readonly likes: number | null;
  readonly comments: number | null;
  readonly views: number | null;
};

export type SocialRead = {
  readonly profile: SocialChannel & { readonly url: string; readonly bannerPresent: boolean | null };
  readonly videos: readonly SocialVideo[];
  readonly complete: boolean;
  readonly fetchedAt: string;
};

export type SocialSearchErrorKind =
  | 'invalid'
  | 'not_found'
  | 'quota'
  | 'unavailable'
  | 'upstream'
  | 'network'
  | 'auth'
  | 'expired'
  | 'forbidden'
  | 'pending';

export class SocialSearchError extends Error {
  constructor(readonly kind: SocialSearchErrorKind) {
    super(kind);
    this.name = 'SocialSearchError';
  }
}

export const SOCIAL_SEARCH_MESSAGES: Readonly<Record<SocialSearchErrorKind, string>> = {
  invalid: 'Saisissez au moins 2 caractères : un nom, @nom ou l’adresse du profil.',
  not_found: 'Ce profil est introuvable (supprimé, privé ou adresse inexacte).',
  quota: 'Limite de recherches du jour atteinte. Réessayez demain, ou saisissez @nom ou l’adresse exacte du profil.',
  unavailable: 'La recherche automatique n’est pas encore activée sur ce serveur. Continuez avec la saisie ou une capture.',
  upstream: 'Le réseau n’a pas répondu correctement. Réessayez dans un instant.',
  network: 'Pas de connexion : la recherche demande Internet.',
  auth: 'Votre session a expiré : reconnectez-vous.',
  expired: 'La connexion Facebook a expiré ou a été annulée. Reconnectez la Page.',
  forbidden:
    'Facebook refuse l’accès à cette Page. Tant que Meta n’a pas validé l’application Stratéo, seules les Pages dont l’administrateur est testeur de l’application sont accessibles : connectez la Page avec son compte administrateur.',
  pending: 'Connexion Facebook en attente : terminez-la dans la fenêtre de Facebook.',
};

/** Messages propres à Facebook (adresse au lieu du nom). */
export const FACEBOOK_MESSAGES: Partial<Record<SocialSearchErrorKind, string>> = {
  invalid: 'Saisissez l’adresse de la Page (facebook.com/…), son @nom ou son identifiant. La recherche par nom attend la validation de Meta.',
  unavailable: 'Facebook n’est pas encore activé sur ce serveur (application Meta à configurer). Continuez avec la saisie ou une capture.',
  not_found: 'Cette Page est introuvable (supprimée, non publiée ou adresse inexacte).',
};

export const socialSearchMessage = (platform: Platform, kind: SocialSearchErrorKind) =>
  (platform === 'Facebook' ? FACEBOOK_MESSAGES[kind] : undefined) ?? SOCIAL_SEARCH_MESSAGES[kind];

/** Page Facebook trouvée ou gérée (ADR-0056). */
export type FacebookPage = {
  readonly id: string;
  readonly name: string;
  readonly username: string | null;
  readonly category: string | null;
  readonly about: string;
  /** null : nombre absent (N/D). */
  readonly followers: number | null;
};

export type FacebookPost = {
  readonly id: string;
  readonly publishedAt: string;
  readonly message: string;
  readonly format: 'text' | 'photo' | 'video' | 'carousel' | 'link' | null;
  readonly reactions: number | null;
  readonly comments: number | null;
  readonly shares: number | null;
  /** Vues uniques (Meta), Page connectée seulement ; null sinon. */
  readonly viewers: number | null;
};

export type FacebookRead = {
  readonly profile: FacebookPage & {
    readonly url: string;
    readonly website: string | null;
    readonly coverPresent: boolean | null;
    readonly picturePresent: boolean | null;
  };
  readonly posts: readonly FacebookPost[];
  readonly complete: boolean;
  /** Statistiques de la Page lues (Page connectée). */
  readonly insights: boolean;
  readonly fetchedAt: string;
};

/** Connexion Facebook en cours : adresse de la fenêtre de Facebook et identifiant de la connexion. */
export type FacebookLogin = { readonly url: string; readonly connection: string };

export interface FacebookRepository {
  connect(origin: string | null): Promise<FacebookLogin>;
  /** Pages gérées par la personne connectée ; erreur « pending » tant que la connexion n'est pas terminée. */
  pages(connection: string): Promise<FacebookPage[]>;
  disconnect(connection: string): Promise<void>;
  search(query: string): Promise<FacebookPage[]>;
  read(id: string, since: string, until: string, connection: string | null): Promise<FacebookRead>;
}

export interface SocialSearchRepository {
  search(platform: Platform, query: string): Promise<SocialChannel[]>;
  read(platform: Platform, id: string, since: string, until: string): Promise<SocialRead>;
  readonly facebook: FacebookRepository;
}

type Row = Record<string, unknown>;
const row = (v: unknown): Row => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : {});
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const count = (v: unknown) => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null);

function channelOf(v: unknown): SocialChannel | null {
  const c = row(v);
  if (typeof c.id !== 'string' || !/^UC[A-Za-z0-9_-]{22}$/.test(c.id)) return null;
  return {
    id: c.id,
    name: str(c.name, 200) || c.id,
    handle: typeof c.handle === 'string' && /^@[A-Za-z0-9._-]{3,30}$/.test(c.handle) ? c.handle : null,
    description: str(c.description, 5000),
    subscribers: count(c.subscribers),
    videos: count(c.videos),
  };
}

/** Réponse de lecture revérifiée ; null si sa forme est inattendue. */
export function parseSocialRead(v: unknown): SocialRead | null {
  const r = row(v);
  const profile = channelOf(r.profile);
  if (!profile || typeof r.complete !== 'boolean' || !Array.isArray(r.videos) || Number.isNaN(Date.parse(str(r.fetchedAt, 40)))) return null;
  const p = row(r.profile);
  const videos: SocialVideo[] = [];
  for (const item of r.videos.slice(0, 200)) {
    const x = row(item);
    if (typeof x.id !== 'string' || Number.isNaN(Date.parse(str(x.publishedAt, 40)))) continue;
    videos.push({
      id: x.id.slice(0, 20),
      publishedAt: str(x.publishedAt, 40),
      title: str(x.title, 200),
      description: str(x.description, 5000),
      likes: count(x.likes),
      comments: count(x.comments),
      views: count(x.views),
    });
  }
  return {
    profile: {
      ...profile,
      url: str(p.url, 200),
      bannerPresent: typeof p.bannerPresent === 'boolean' ? p.bannerPresent : null,
    },
    videos,
    complete: r.complete,
    fetchedAt: str(r.fetchedAt, 40),
  };
}

const PAGE_ID = /^\d{5,25}$/;

function pageOf(v: unknown): FacebookPage | null {
  const p = row(v);
  if (typeof p.id !== 'string' || !PAGE_ID.test(p.id)) return null;
  return {
    id: p.id,
    name: str(p.name, 200) || p.id,
    username: typeof p.username === 'string' && /^[A-Za-z0-9.]{5,50}$/.test(p.username) ? p.username : null,
    category: str(p.category, 100) || null,
    about: str(p.about, 5000),
    followers: count(p.followers),
  };
}

export function parseFacebookPages(v: unknown): FacebookPage[] | null {
  const r = row(v);
  if (!Array.isArray(r.results)) return null;
  return r.results
    .slice(0, 50)
    .map(pageOf)
    .filter((p): p is FacebookPage => p !== null);
}

const FORMATS = new Set(['text', 'photo', 'video', 'carousel', 'link']);
const bool = (v: unknown) => (typeof v === 'boolean' ? v : null);

/** Lecture d'une Page revérifiée ; null si sa forme est inattendue. */
export function parseFacebookRead(v: unknown): FacebookRead | null {
  const r = row(v);
  const profile = pageOf(r.profile);
  if (!profile || typeof r.complete !== 'boolean' || typeof r.insights !== 'boolean' || !Array.isArray(r.posts)) return null;
  if (Number.isNaN(Date.parse(str(r.fetchedAt, 40)))) return null;
  const p = row(r.profile);
  const posts: FacebookPost[] = [];
  for (const item of r.posts.slice(0, 250)) {
    const x = row(item);
    if (typeof x.id !== 'string' || !/^\d{5,25}_\d{5,25}$/.test(x.id) || Number.isNaN(Date.parse(str(x.publishedAt, 40)))) continue;
    posts.push({
      id: x.id,
      publishedAt: str(x.publishedAt, 40),
      message: str(x.message, 5000),
      format: typeof x.format === 'string' && FORMATS.has(x.format) ? (x.format as FacebookPost['format']) : null,
      reactions: count(x.reactions),
      comments: count(x.comments),
      shares: count(x.shares),
      viewers: r.insights ? count(x.viewers) : null,
    });
  }
  const url = str(p.url, 200);
  return {
    profile: {
      ...profile,
      url: /^https:\/\/www\.facebook\.com\//.test(url) ? url : `https://www.facebook.com/${profile.id}`,
      website: str(p.website, 300) || null,
      coverPresent: bool(p.coverPresent),
      picturePresent: bool(p.picturePresent),
    },
    posts,
    complete: r.complete,
    insights: r.insights,
    fetchedAt: str(r.fetchedAt, 40),
  };
}

export function parseSocialResults(v: unknown): SocialChannel[] | null {
  const r = row(v);
  if (!Array.isArray(r.results)) return null;
  return r.results.map(channelOf).filter((c): c is SocialChannel => c !== null);
}

const KINDS = new Set<SocialSearchErrorKind>(['invalid', 'not_found', 'quota', 'unavailable', 'upstream', 'expired', 'forbidden', 'pending']);

async function errorOf(error: unknown): Promise<SocialSearchError> {
  if (error instanceof FunctionsHttpError) {
    const res = error.context as Response | undefined;
    try {
      const kind = row(await res?.clone().json()).error;
      if (typeof kind === 'string' && KINDS.has(kind as SocialSearchErrorKind)) return new SocialSearchError(kind as SocialSearchErrorKind);
    } catch {
      // corps illisible
    }
    if (res?.status === 401) return new SocialSearchError('auth');
    return new SocialSearchError(res?.status === 404 ? 'unavailable' : 'upstream');
  }
  if (error instanceof FunctionsFetchError) return new SocialSearchError('network');
  return new SocialSearchError('upstream');
}

export function createSupabaseSocialSearchRepository(client: SupabaseClient): SocialSearchRepository {
  const invoke = async (body: Row): Promise<unknown> => {
    let result: { data: unknown; error: unknown };
    try {
      result = await client.functions.invoke('social-search', { body });
    } catch {
      throw new SocialSearchError('network');
    }
    if (result.error) throw await errorOf(result.error);
    return result.data;
  };
  return {
    async search(platform, query) {
      if (platform !== 'YouTube') throw new SocialSearchError('unavailable');
      const results = parseSocialResults(await invoke({ action: 'search', platform, query }));
      if (!results) throw new SocialSearchError('upstream');
      return results;
    },
    async read(platform, id, since, until) {
      if (platform !== 'YouTube') throw new SocialSearchError('unavailable');
      const read = parseSocialRead(await invoke({ action: 'read', platform, id, since, until }));
      if (!read) throw new SocialSearchError('upstream');
      return read;
    },
    facebook: {
      async connect(origin) {
        const r = row(await invoke({ action: 'connect', platform: 'Facebook', ...(origin ? { origin } : {}) }));
        const url = str(r.url, 2000);
        if (!/^https:\/\/www\.facebook\.com\//.test(url) || typeof r.connection !== 'string' || !/^[A-Za-z0-9_-]{32}$/.test(r.connection)) {
          throw new SocialSearchError('upstream');
        }
        return { url, connection: r.connection };
      },
      async pages(connection) {
        const pages = parseFacebookPages(await invoke({ action: 'pages', platform: 'Facebook', connection }));
        if (!pages) throw new SocialSearchError('upstream');
        return pages;
      },
      async disconnect(connection) {
        await invoke({ action: 'disconnect', platform: 'Facebook', connection });
      },
      async search(query) {
        const pages = parseFacebookPages(await invoke({ action: 'search', platform: 'Facebook', query }));
        if (!pages) throw new SocialSearchError('upstream');
        return pages;
      },
      async read(id, since, until, connection) {
        const read = parseFacebookRead(
          await invoke({ action: 'read', platform: 'Facebook', id, since, until, ...(connection ? { connection } : {}) }),
        );
        if (!read) throw new SocialSearchError('upstream');
        return read;
      },
    },
  };
}
