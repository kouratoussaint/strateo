// Traitement d'une requête de l'Edge Function social-search (ADR-0048, ADR-0056), indépendant de Deno pour être testé :
// validation stricte, quotas consommés avant tout appel au réseau (par personne puis au total), erreurs explicites.
import {
  exchangeCode,
  loginDialogUrl,
  managedPages,
  newNonce,
  openToken,
  type PageRead,
  type PageSummary,
  parseFacebookPeriod,
  parsePageQuery,
  readPage,
  resolvePage,
  sealToken,
  signState,
  verifyState,
} from './facebook.ts';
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
  | { readonly action: 'search'; readonly platform: 'YouTube' | 'Facebook'; readonly query: string }
  | {
      readonly action: 'read';
      readonly platform: 'YouTube' | 'Facebook';
      readonly id: string;
      readonly since: string;
      readonly until: string;
      /** Facebook : remise de la Page connectée ; absente : données publiques. */
      readonly connection?: string;
    }
  | { readonly action: 'connect'; readonly platform: 'Facebook'; readonly origin: string | null }
  | { readonly action: 'pages'; readonly platform: 'Facebook'; readonly connection: string }
  | { readonly action: 'disconnect'; readonly platform: 'Facebook'; readonly connection: string };

export type Connector = 'youtube_search' | 'youtube_read' | 'facebook_connect' | 'facebook_search' | 'facebook_read';

/** Limites quotidiennes (jour UTC). Google : 100 recherches par jour, 10 000 unités ; Meta : limites par application. */
export const CONNECTOR_LIMITS: Readonly<Record<Connector, { readonly user: number; readonly global: number }>> = {
  youtube_search: { user: 20, global: 90 },
  youtube_read: { user: 40, global: 800 },
  facebook_connect: { user: 20, global: 500 },
  facebook_search: { user: 40, global: 1000 },
  facebook_read: { user: 60, global: 1500 },
};

/** Durée de vie d'une connexion Facebook : le temps de choisir la Page et de lancer l'audit. */
export const CONNECTION_TTL_MS = 15 * 60_000;
/** Délai pour se connecter dans la fenêtre de Facebook. */
export const LOGIN_TTL_MS = 10 * 60_000;

export type FacebookConfig = {
  readonly appId: string | undefined;
  readonly appSecret: string | undefined;
  readonly configId: string | undefined;
  /** Adresse de l'Edge Function facebook-callback (déclarée dans l'application Meta). */
  readonly redirectUri: string;
};

/** Remises temporaires (table facebook_handoffs, serveur seulement). */
export type HandoffStore = {
  get(nonce: string, user: string): Promise<{ readonly sealed: string; readonly expiresAt: number } | null>;
  put(nonce: string, user: string, sealed: string, expiresAt: number): Promise<void>;
  remove(nonce: string, user: string): Promise<void>;
};

export type SocialDeps = {
  readonly apiKey: string | undefined;
  readonly fetch: FetchLike;
  /** Consommation atomique d'une unité ; false si la limite du jour serait dépassée. */
  readonly consume: (connector: Connector, scope: 'user' | 'global', limit: number) => Promise<boolean>;
  readonly now?: () => Date;
  readonly user?: string;
  readonly facebook?: FacebookConfig;
  readonly handoffs?: HandoffStore;
  /** Origines Web autorisées (retour après la connexion Facebook). */
  readonly allowedOrigins?: readonly string[];
};

type Ok =
  | { readonly results: readonly (ChannelSummary | PageSummary)[] }
  | ChannelRead
  | PageRead
  | { readonly url: string; readonly connection: string }
  | { readonly done: true };

export type SocialResponse =
  | { readonly status: 200; readonly body: Ok }
  | { readonly status: 400 | 401 | 403 | 404 | 409 | 429 | 502 | 503; readonly body: { readonly error: SocialErrorKind } };

const STATUS: Readonly<Record<SocialErrorKind, 400 | 401 | 403 | 404 | 409 | 429 | 502 | 503>> = {
  invalid: 400,
  not_found: 404,
  quota: 429,
  unavailable: 503,
  upstream: 502,
  expired: 401,
  forbidden: 403,
  pending: 409,
};

const MAX_FIELD = 200;
const CONNECTION = /^[A-Za-z0-9_-]{32}$/;

/** Requête reçue (JSON non fiable) → requête typée, ou null. */
export function parseSocialRequest(body: unknown): SocialRequest | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  const keys = Object.keys(b).sort().join(',');
  const platform = b.platform;
  if (platform !== 'YouTube' && platform !== 'Facebook') return null;
  if (b.action === 'search' && keys === 'action,platform,query' && typeof b.query === 'string' && b.query.length <= MAX_FIELD) {
    return { action: 'search', platform, query: b.query };
  }
  if (b.action === 'read' && typeof b.id === 'string' && typeof b.since === 'string' && typeof b.until === 'string' && b.id.length <= MAX_FIELD) {
    if (keys === 'action,id,platform,since,until') return { action: 'read', platform, id: b.id, since: b.since, until: b.until };
    if (platform === 'Facebook' && keys === 'action,connection,id,platform,since,until' && typeof b.connection === 'string' && CONNECTION.test(b.connection)) {
      return { action: 'read', platform, id: b.id, since: b.since, until: b.until, connection: b.connection };
    }
    return null;
  }
  if (platform !== 'Facebook') return null;
  if (b.action === 'connect' && (keys === 'action,platform' || keys === 'action,origin,platform')) {
    const origin = b.origin === undefined || b.origin === null ? null : b.origin;
    if (origin !== null && (typeof origin !== 'string' || origin.length > MAX_FIELD)) return null;
    return { action: 'connect', platform, origin };
  }
  if ((b.action === 'pages' || b.action === 'disconnect') && keys === 'action,connection,platform' && typeof b.connection === 'string' && CONNECTION.test(b.connection)) {
    return { action: b.action, platform, connection: b.connection };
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

const nowMs = (deps: SocialDeps) => (deps.now ?? (() => new Date()))().getTime();

/** Jeton d'utilisateur Facebook de la remise ; erreur « pending » tant que la connexion n'est pas terminée. */
async function userToken(deps: SocialDeps, secret: string, connection: string): Promise<string> {
  if (!deps.handoffs || !deps.user) throw new SocialError('unavailable');
  const h = await deps.handoffs.get(connection, deps.user);
  if (!h) throw new SocialError('pending');
  if (h.expiresAt < nowMs(deps)) {
    await deps.handoffs.remove(connection, deps.user);
    throw new SocialError('expired');
  }
  const token = await openToken(h.sealed, connection, secret);
  if (!token) throw new SocialError('expired');
  return token;
}

async function handleFacebook(request: SocialRequest, deps: SocialDeps): Promise<SocialResponse> {
  const fb = deps.facebook;
  if (!fb?.appId || !fb.appSecret || !fb.configId) return failure('unavailable');
  const secret = fb.appSecret;
  switch (request.action) {
    case 'connect': {
      if (!deps.user) return failure('unavailable');
      const origin = request.origin !== null && (deps.allowedOrigins ?? []).includes(request.origin) ? request.origin : null;
      if (request.origin !== null && origin === null) return failure('invalid');
      if (!(await allowed(deps, 'facebook_connect'))) return failure('quota');
      const connection = newNonce();
      const state = await signState({ user: deps.user, nonce: connection, origin, exp: nowMs(deps) + LOGIN_TTL_MS }, secret);
      return { status: 200, body: { url: loginDialogUrl(fb.appId, fb.configId, fb.redirectUri, state), connection } };
    }
    case 'pages': {
      const token = await userToken(deps, secret, request.connection);
      const pages = await managedPages(token, secret, deps.fetch);
      return { status: 200, body: { results: pages.map((p) => p.summary) } };
    }
    case 'disconnect': {
      if (!deps.handoffs || !deps.user) return failure('unavailable');
      await deps.handoffs.remove(request.connection, deps.user);
      return { status: 200, body: { done: true } };
    }
    case 'search': {
      const query = parsePageQuery(request.query);
      if (!query) return failure('invalid');
      if (!(await allowed(deps, 'facebook_search'))) return failure('quota');
      return { status: 200, body: { results: await resolvePage(query, `${fb.appId}|${secret}`, deps.fetch) } };
    }
    case 'read': {
      const period = parseFacebookPeriod(request.since, request.until);
      if (!period || !/^\d{5,25}$/.test(request.id)) return failure('invalid');
      let token: { value: string; kind: 'page' | 'app' } = { value: `${fb.appId}|${secret}`, kind: 'app' };
      if (request.connection) {
        const pages = await managedPages(await userToken(deps, secret, request.connection), secret, deps.fetch);
        const page = pages.find((p) => p.summary.id === request.id);
        // Page non gérée par la personne connectée : pas de lecture avec ses droits.
        if (!page) return failure('forbidden');
        token = { value: page.token, kind: 'page' };
      }
      if (!(await allowed(deps, 'facebook_read'))) return failure('quota');
      return { status: 200, body: await readPage(request.id, period, token, secret, deps.fetch, deps.now) };
    }
  }
}

export async function handleSocialRequest(request: SocialRequest, deps: SocialDeps): Promise<SocialResponse> {
  try {
    if (request.platform === 'Facebook') return await handleFacebook(request, deps);
    if (!deps.apiKey) return failure('unavailable');
    if (request.action === 'search') {
      const query = parseChannelQuery(request.query);
      if (!query) return failure('invalid');
      // Recherche par texte : quota dédié de Google (100 par jour) ; nom exact ou adresse : simple lecture.
      if (!(await allowed(deps, query.kind === 'text' ? 'youtube_search' : 'youtube_read'))) return failure('quota');
      const { results } = await searchChannels(query, deps.apiKey, deps.fetch);
      return { status: 200, body: { results } };
    }
    if (request.action !== 'read') return failure('invalid');
    const period = parsePeriod(request.since, request.until);
    if (!period || !/^UC[A-Za-z0-9_-]{22}$/.test(request.id)) return failure('invalid');
    if (!(await allowed(deps, 'youtube_read'))) return failure('quota');
    return { status: 200, body: await readChannel(request.id, period, deps.apiKey, deps.fetch, deps.now) };
  } catch (e) {
    return failure(e instanceof SocialError ? e.kind : 'upstream');
  }
}

export type CallbackResult = { readonly location: string | null; readonly ok: boolean };

/**
 * Retour de Facebook (Edge Function facebook-callback, sans compte Stratéo : l'état signé désigne la personne) :
 * code échangé contre un jeton, chiffré dans une remise de 15 minutes. Web : retour à la page /facebook-connecte de
 * l'origine signée. Android (sans origine) : simple message ; l'application détecte seule la connexion (elle
 * interroge « pages »), sans lien profond qui ferait perdre l'audit en cours.
 */
export async function handleFacebookCallback(
  params: URLSearchParams,
  deps: { facebook: FacebookConfig; handoffs: HandoffStore; fetch: FetchLike; now?: () => Date },
): Promise<CallbackResult> {
  const fb = deps.facebook;
  const now = (deps.now ?? (() => new Date()))().getTime();
  if (!fb.appId || !fb.appSecret) return { location: null, ok: false };
  const state = await verifyState(params.get('state') ?? '', fb.appSecret, now);
  if (!state) return { location: null, ok: false };
  const back = (ok: boolean) => {
    const status = ok ? 'ok' : 'annule';
    return state.origin ? `${state.origin}/facebook-connecte?statut=${status}` : null;
  };
  const code = params.get('code');
  if (!code || params.has('error')) return { location: back(false), ok: false };
  try {
    const token = await exchangeCode(code, fb.redirectUri, fb.appId, fb.appSecret, deps.fetch);
    await deps.handoffs.put(state.nonce, state.user, await sealToken(token, state.nonce, fb.appSecret), now + CONNECTION_TTL_MS);
    return { location: back(true), ok: true };
  } catch {
    return { location: back(false), ok: false };
  }
}
