// Traitement d'une requête de l'Edge Function social-search (ADR-0048), indépendant de Deno pour être testé :
// validation stricte, quotas consommés avant tout appel à Google (par personne puis au total), erreurs explicites.
import {
  type ChannelRead,
  type ChannelSummary,
  type FetchLike,
  parseChannelQuery,
  parsePeriod,
  readChannel,
  searchChannels,
  SocialError,
  type SocialErrorKind,
} from './youtube.ts';

export type SocialRequest =
  | { readonly action: 'search'; readonly platform: 'YouTube'; readonly query: string }
  | { readonly action: 'read'; readonly platform: 'YouTube'; readonly id: string; readonly since: string; readonly until: string };

export type Connector = 'youtube_search' | 'youtube_read';

/** Limites quotidiennes (jour UTC). Google : 100 recherches par jour pour l'application, quota général de 10 000 unités. */
export const CONNECTOR_LIMITS: Readonly<Record<Connector, { readonly user: number; readonly global: number }>> = {
  youtube_search: { user: 20, global: 90 },
  youtube_read: { user: 40, global: 800 },
};

export type SocialDeps = {
  readonly apiKey: string | undefined;
  readonly fetch: FetchLike;
  /** Consommation atomique d'une unité ; false si la limite du jour serait dépassée. */
  readonly consume: (connector: Connector, scope: 'user' | 'global', limit: number) => Promise<boolean>;
  readonly now?: () => Date;
};

export type SocialResponse =
  | { readonly status: 200; readonly body: { readonly results: readonly ChannelSummary[] } | ChannelRead }
  | { readonly status: 400 | 404 | 429 | 502 | 503; readonly body: { readonly error: SocialErrorKind } };

const STATUS: Readonly<Record<SocialErrorKind, 400 | 404 | 429 | 502 | 503>> = {
  invalid: 400,
  not_found: 404,
  quota: 429,
  unavailable: 503,
  upstream: 502,
};

const MAX_FIELD = 200;

/** Requête reçue (JSON non fiable) → requête typée, ou null. */
export function parseSocialRequest(body: unknown): SocialRequest | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  const keys = Object.keys(b).sort().join(',');
  if (b.platform !== 'YouTube') return null;
  if (b.action === 'search' && keys === 'action,platform,query' && typeof b.query === 'string' && b.query.length <= MAX_FIELD) {
    return { action: 'search', platform: 'YouTube', query: b.query };
  }
  if (
    b.action === 'read' &&
    keys === 'action,id,platform,since,until' &&
    typeof b.id === 'string' &&
    typeof b.since === 'string' &&
    typeof b.until === 'string' &&
    b.id.length <= MAX_FIELD
  ) {
    return { action: 'read', platform: 'YouTube', id: b.id, since: b.since, until: b.until };
  }
  return null;
}

async function allowed(deps: SocialDeps, connector: Connector): Promise<boolean> {
  const limits = CONNECTOR_LIMITS[connector];
  return (await deps.consume(connector, 'user', limits.user)) && (await deps.consume(connector, 'global', limits.global));
}

function failure(kind: SocialErrorKind): SocialResponse {
  return { status: STATUS[kind], body: { error: kind } };
}

export async function handleSocialRequest(request: SocialRequest, deps: SocialDeps): Promise<SocialResponse> {
  if (!deps.apiKey) return failure('unavailable');
  try {
    if (request.action === 'search') {
      const query = parseChannelQuery(request.query);
      if (!query) return failure('invalid');
      // Recherche par texte : quota dédié de Google (100 par jour) ; nom exact ou adresse : simple lecture.
      if (!(await allowed(deps, query.kind === 'text' ? 'youtube_search' : 'youtube_read'))) return failure('quota');
      const { results } = await searchChannels(query, deps.apiKey, deps.fetch);
      return { status: 200, body: { results } };
    }
    const period = parsePeriod(request.since, request.until);
    if (!period || !/^UC[A-Za-z0-9_-]{22}$/.test(request.id)) return failure('invalid');
    if (!(await allowed(deps, 'youtube_read'))) return failure('quota');
    return { status: 200, body: await readChannel(request.id, period, deps.apiKey, deps.fetch, deps.now) };
  } catch (e) {
    return failure(e instanceof SocialError ? e.kind : 'upstream');
  }
}
