import { FunctionsFetchError, FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js';
import type { Platform } from './social';

/**
 * Recherche d'un profil et lecture de ses données publiques par l'API officielle du réseau (ADR-0048), via l'Edge
 * Function social-search : la clé d'API reste sur le serveur. Les réponses sont revérifiées ici (forme et bornes).
 */

/** Réseaux dont un profil peut être recherché par son nom (les autres : saisie, capture ou export). */
export const SEARCHABLE_PLATFORMS: readonly Platform[] = ['YouTube'];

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

export type SocialSearchErrorKind = 'invalid' | 'not_found' | 'quota' | 'unavailable' | 'upstream' | 'network' | 'auth';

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
};

export interface SocialSearchRepository {
  search(platform: Platform, query: string): Promise<SocialChannel[]>;
  read(platform: Platform, id: string, since: string, until: string): Promise<SocialRead>;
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

export function parseSocialResults(v: unknown): SocialChannel[] | null {
  const r = row(v);
  if (!Array.isArray(r.results)) return null;
  return r.results.map(channelOf).filter((c): c is SocialChannel => c !== null);
}

const KINDS = new Set<SocialSearchErrorKind>(['invalid', 'not_found', 'quota', 'unavailable', 'upstream']);

async function errorOf(error: unknown): Promise<SocialSearchError> {
  if (error instanceof FunctionsHttpError) {
    const res = error.context as Response | undefined;
    if (res?.status === 401) return new SocialSearchError('auth');
    try {
      const kind = row(await res?.json()).error;
      if (typeof kind === 'string' && KINDS.has(kind as SocialSearchErrorKind)) return new SocialSearchError(kind as SocialSearchErrorKind);
    } catch {
      // corps illisible
    }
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
      if (!SEARCHABLE_PLATFORMS.includes(platform)) throw new SocialSearchError('unavailable');
      const results = parseSocialResults(await invoke({ action: 'search', platform, query }));
      if (!results) throw new SocialSearchError('upstream');
      return results;
    },
    async read(platform, id, since, until) {
      if (!SEARCHABLE_PLATFORMS.includes(platform)) throw new SocialSearchError('unavailable');
      const read = parseSocialRead(await invoke({ action: 'read', platform, id, since, until }));
      if (!read) throw new SocialSearchError('upstream');
      return read;
    },
  };
}
