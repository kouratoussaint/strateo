// Connecteur Facebook (Graph API, ADR-0056) : lecture d'une Page et de ses publications, connexion de la Page par
// Facebook Login for Business, résolution d'une Page par son adresse. Fonctions pures (fetch et horloge injectés),
// testées dans packages/social-search. Les réponses de Meta sont des données externes non fiables : textes nettoyés et
// bornés, nombres vérifiés (absent ou masqué = null, jamais 0), rien n'est interprété comme une instruction.
import { cleanText, type FetchLike, SocialError } from './youtube.ts';

export const GRAPH_VERSION = 'v27.0';
const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;
const DIALOG = `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`;
const DAY_MS = 86_400_000;

export const FACEBOOK_LIMITS = {
  queryMin: 2,
  queryMax: 200,
  /** Pages de 50 publications parcourues au plus. */
  maxPages: 5,
  maxPosts: 250,
  maxManagedPages: 50,
  periodMaxDays: 400,
  timeoutMs: 8000,
  maxResponseBytes: 2 * 1024 * 1024,
} as const;

/** Page trouvée ou gérée : de quoi la reconnaître avant de lancer l'audit. */
export type PageSummary = {
  readonly id: string;
  readonly name: string;
  readonly username: string | null;
  readonly category: string | null;
  readonly about: string;
  /** Abonnés de la Page ; null si absent (jamais 0 par défaut). */
  readonly followers: number | null;
};

export type PageProfile = PageSummary & {
  readonly url: string;
  readonly website: string | null;
  /** Photo de couverture présente ; null si la réponse ne permet pas de le savoir. */
  readonly coverPresent: boolean | null;
  /** Photo de profil présente (pas la silhouette par défaut) ; null si inconnu. */
  readonly picturePresent: boolean | null;
};

export type PostFormat = 'text' | 'photo' | 'video' | 'carousel' | 'link';

export type PagePost = {
  readonly id: string;
  readonly url: string | null;
  /** Horodatage ISO 8601 (UTC). */
  readonly publishedAt: string;
  readonly message: string;
  readonly format: PostFormat | null;
  readonly reactions: number | null;
  readonly comments: number | null;
  readonly shares: number | null;
  /** Personnes uniques ayant vu le contenu (« vues uniques » de Meta, Page connectée seulement) ; null sinon. */
  readonly viewers: number | null;
};

export type PageRead = {
  readonly profile: PageProfile;
  /** Publications de la période (à un jour près : le client applique le fuseau de l'espace). */
  readonly posts: readonly PagePost[];
  readonly complete: boolean;
  /** Statistiques de la Page lues (Page connectée) ; false : données publiques seulement. */
  readonly insights: boolean;
  readonly fetchedAt: string;
};

export type PageQuery = { readonly kind: 'id'; readonly id: string } | { readonly kind: 'username'; readonly username: string };

const PAGE_ID = /^\d{5,25}$/;
const USERNAME = /^[A-Za-z0-9.]{5,50}$/;
const POST_ID = /^\d{5,25}_\d{5,25}$/;
// deno-lint-ignore no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g;
const RESERVED = new Set(['profile.php', 'pages', 'people', 'groups', 'events', 'watch', 'marketplace', 'share', 'sharer', 'login']);

/**
 * Adresse ou nom d'une Page : facebook.com/nom, facebook.com/profile.php?id=…, facebook.com/pages/…/id, @nom, nom
 * ou identifiant numérique. Le texte libre n'est pas accepté : la recherche par nom de Meta demande une validation
 * de l'application (ADR-0056). null si la saisie est vide, trop longue ou illisible.
 */
export function parsePageQuery(raw: string): PageQuery | null {
  const q = raw.normalize('NFC').replace(CONTROL, '').trim();
  if (q.length < FACEBOOK_LIMITS.queryMin || q.length > FACEBOOK_LIMITS.queryMax) return null;
  if (/^https?:\/\//i.test(q) || /^(www\.|m\.|web\.)?(facebook|fb)\.com\//i.test(q)) {
    let url: URL;
    try {
      url = new URL(/^https?:\/\//i.test(q) ? q : `https://${q}`);
    } catch {
      return null;
    }
    if (!/^((www|m|web|business)\.)?(facebook|fb)\.com$/i.test(url.hostname)) return null;
    const parts = url.pathname.split('/').filter(Boolean).map((p) => decodeURIComponent(p));
    const [first] = parts;
    if (first === 'profile.php') {
      const id = url.searchParams.get('id') ?? '';
      return PAGE_ID.test(id) ? { kind: 'id', id } : null;
    }
    if (first === 'pages') {
      const last = parts[parts.length - 1] ?? '';
      return PAGE_ID.test(last) ? { kind: 'id', id: last } : null;
    }
    if (!first || RESERVED.has(first.toLowerCase())) return null;
    if (PAGE_ID.test(first)) return { kind: 'id', id: first };
    return USERNAME.test(first) ? { kind: 'username', username: first } : null;
  }
  const bare = q.startsWith('@') ? q.slice(1) : q;
  if (PAGE_ID.test(bare)) return { kind: 'id', id: bare };
  return USERNAME.test(bare) ? { kind: 'username', username: bare } : null;
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Entier positif fourni en nombre par Meta ; null si absent ou invalide (jamais 0 par défaut). */
export function graphCount(v: unknown): number | null {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null;
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

/** Preuve du secret de l'application (recommandée par Meta pour les jetons d'utilisateur et de Page). */
export async function appSecretProof(token: string, appSecret: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(appSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(token)));
}

/** Erreur de Meta → erreur Stratéo (codes documentés de la Graph API). */
export function graphError(status: number, body: Json): SocialError {
  const e = obj(body.error);
  const code = typeof e.code === 'number' ? e.code : -1;
  const sub = typeof e.error_subcode === 'number' ? e.error_subcode : -1;
  if ([4, 17, 32, 613, 80001, 80004].includes(code)) return new SocialError('quota');
  if (code === 190 || code === 102) return new SocialError('expired');
  if (code === 803 || (code === 100 && sub === 33) || status === 404) return new SocialError('not_found');
  if (code === 10 || code === 200 || (code >= 200 && code <= 299)) return new SocialError('forbidden');
  if (code === 100) return new SocialError('invalid');
  return new SocialError('upstream');
}

async function graphGet(path: string, params: Record<string, string>, token: string, appSecret: string | null, fetchFn: FetchLike): Promise<Json> {
  const query: Record<string, string> = token === '' ? { ...params } : { ...params, access_token: token };
  if (appSecret && token !== '') query.appsecret_proof = await appSecretProof(token, appSecret);
  const url = path.startsWith('https://') ? path : `${GRAPH}/${path}?${new URLSearchParams(query).toString()}`;
  let res: Response;
  try {
    res = await fetchFn(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(FACEBOOK_LIMITS.timeoutMs) });
  } catch {
    throw new SocialError('upstream');
  }
  const text = await res.text().catch(() => '');
  if (text.length > FACEBOOK_LIMITS.maxResponseBytes) throw new SocialError('upstream');
  let body: Json = {};
  try {
    body = obj(JSON.parse(text));
  } catch {
    if (res.ok) throw new SocialError('upstream');
  }
  if (res.ok && !body.error) return body;
  throw graphError(res.status, body);
}

const PROFILE_FIELDS = 'id,name,username,category,about,description,link,website,followers_count,cover{source},picture{is_silhouette}';

function summaryOf(v: unknown): PageSummary | null {
  const p = obj(v);
  const id = typeof p.id === 'string' && PAGE_ID.test(p.id) ? p.id : null;
  if (!id) return null;
  const username = typeof p.username === 'string' && USERNAME.test(p.username) ? p.username : null;
  return {
    id,
    name: cleanText(p.name, 200) || id,
    username,
    category: cleanText(p.category, 100) || null,
    about: cleanText(p.about, 1000) || cleanText(p.description, 5000),
    followers: graphCount(p.followers_count),
  };
}

function profileOf(v: unknown): PageProfile | null {
  const s = summaryOf(v);
  if (!s) return null;
  const p = obj(v);
  const website = cleanText(p.website, 300);
  const cover = obj(p.cover);
  const picture = obj(obj(p.picture).data);
  return {
    ...s,
    url: s.username ? `https://www.facebook.com/${s.username}` : `https://www.facebook.com/${s.id}`,
    website: website === '' ? null : website,
    coverPresent: 'cover' in p ? typeof cover.source === 'string' && cover.source.length > 0 : null,
    picturePresent: typeof picture.is_silhouette === 'boolean' ? !picture.is_silhouette : null,
  };
}

/** Page désignée par son adresse ou son identifiant (données publiques : jeton de l'application). */
export async function resolvePage(query: PageQuery, appToken: string, fetchFn: FetchLike): Promise<PageSummary[]> {
  const ref = query.kind === 'id' ? query.id : query.username;
  const page = await graphGet(ref, { fields: PROFILE_FIELDS }, appToken, null, fetchFn);
  const s = summaryOf(page);
  return s ? [s] : [];
}

/** Période « AAAA-MM-JJ » valide, dans l'ordre, au plus FACEBOOK_LIMITS.periodMaxDays jours. */
export function parseFacebookPeriod(since: unknown, until: unknown): { sinceMs: number; untilMs: number } | null {
  if (typeof since !== 'string' || typeof until !== 'string') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since) || !/^\d{4}-\d{2}-\d{2}$/.test(until)) return null;
  const sinceMs = Date.parse(`${since}T00:00:00Z`);
  const untilMs = Date.parse(`${until}T00:00:00Z`);
  if (Number.isNaN(sinceMs) || Number.isNaN(untilMs) || untilMs < sinceMs) return null;
  if (new Date(sinceMs).toISOString().slice(0, 10) !== since || new Date(untilMs).toISOString().slice(0, 10) !== until) return null;
  if ((untilMs - sinceMs) / DAY_MS > FACEBOOK_LIMITS.periodMaxDays) return null;
  return { sinceMs, untilMs };
}

/** Format d'une publication d'après sa pièce jointe principale ; null si inconnu. */
export function formatOf(post: Json): PostFormat | null {
  const att = obj(arr(obj(post.attachments).data)[0]);
  const type = String(att.media_type ?? att.type ?? '').toLowerCase();
  if (type.includes('album') || type.includes('carousel') || arr(obj(att.subattachments).data).length > 1) return 'carousel';
  if (type.includes('video') || type === 'reel') return 'video';
  if (type.includes('photo') || type === 'image') return 'photo';
  if (type.includes('link') || type === 'share') return 'link';
  if (Object.keys(att).length === 0) return typeof post.message === 'string' ? 'text' : null;
  return null;
}

function viewersOf(post: Json): number | null {
  for (const m of arr(obj(post.insights).data)) {
    const metric = obj(m);
    if (metric.name !== 'post_total_media_view_unique') continue;
    return graphCount(obj(arr(metric.values)[0]).value);
  }
  return null;
}

function postOf(v: unknown, withViewers: boolean): PagePost | null {
  const p = obj(v);
  const id = typeof p.id === 'string' && POST_ID.test(p.id) ? p.id : null;
  const at = typeof p.created_time === 'string' ? Date.parse(p.created_time) : Number.NaN;
  if (!id || Number.isNaN(at)) return null;
  const permalink = typeof p.permalink_url === 'string' && /^https:\/\/(www\.)?facebook\.com\//.test(p.permalink_url) ? p.permalink_url.slice(0, 300) : null;
  return {
    id,
    url: permalink,
    publishedAt: new Date(at).toISOString(),
    message: cleanText(p.message, 5000),
    format: formatOf(p),
    reactions: graphCount(obj(obj(p.reactions).summary).total_count),
    comments: graphCount(obj(obj(p.comments).summary).total_count),
    // Aucun partage : Meta omet le champ ; il n'est compté 0 que si la publication est lisible (champ « shares » absent).
    shares: 'shares' in p ? graphCount(obj(p.shares).count) : 0,
    viewers: withViewers ? viewersOf(p) : null,
  };
}

const POST_FIELDS = [
  'id',
  'created_time',
  'message',
  'permalink_url',
  'shares',
  'reactions.summary(total_count).limit(0)',
  'comments.summary(total_count).limit(0)',
  'attachments{media_type,type,subattachments.limit(2)}',
];

/**
 * Données d'une Page : profil et publications de la période (marge d'un jour de part et d'autre). Avec un jeton de
 * Page (Page connectée), les vues uniques de chaque publication sont lues ; si Meta refuse la statistique, la lecture
 * continue sans elle (insights: false). Jeton de l'application : données publiques seulement.
 */
export async function readPage(
  id: string,
  period: { sinceMs: number; untilMs: number },
  token: { readonly value: string; readonly kind: 'page' | 'app' },
  appSecret: string,
  fetchFn: FetchLike,
  now: () => Date = () => new Date(),
): Promise<PageRead> {
  if (!PAGE_ID.test(id)) throw new SocialError('invalid');
  const proof = token.kind === 'page' ? appSecret : null;
  const profile = profileOf(await graphGet(id, { fields: PROFILE_FIELDS }, token.value, proof, fetchFn));
  if (!profile) throw new SocialError('not_found');

  const from = period.sinceMs - DAY_MS;
  const to = period.untilMs + 2 * DAY_MS;
  let insights = token.kind === 'page';
  const fields = () => [...POST_FIELDS, ...(insights ? ['insights.metric(post_total_media_view_unique){name,values}'] : [])].join(',');
  const first = { fields: fields(), since: String(Math.floor(from / 1000)), until: String(Math.floor(to / 1000)), limit: '50' };
  let page: Json;
  try {
    page = await graphGet(`${id}/posts`, first, token.value, proof, fetchFn);
  } catch (e) {
    // Statistique refusée (droit read_insights absent, métrique retirée) : publications lues sans les vues.
    if (!(insights && e instanceof SocialError && (e.kind === 'invalid' || e.kind === 'forbidden'))) throw e;
    insights = false;
    page = await graphGet(`${id}/posts`, { ...first, fields: fields() }, token.value, proof, fetchFn);
  }
  const posts: PagePost[] = [];
  let complete = true;
  for (let n = 0; ; n++) {
    for (const item of arr(page.data)) {
      const post = postOf(item, insights);
      if (!post) continue;
      const at = Date.parse(post.publishedAt);
      if (at >= from && at < to && posts.length < FACEBOOK_LIMITS.maxPosts) posts.push(post);
    }
    const next = obj(page.paging).next;
    if (typeof next !== 'string' || posts.length >= FACEBOOK_LIMITS.maxPosts) {
      if (typeof next === 'string') complete = false;
      break;
    }
    if (n + 1 >= FACEBOOK_LIMITS.maxPages) {
      complete = false;
      break;
    }
    // Page suivante : seule l'adresse donnée par Meta est suivie, sur l'hôte de la Graph API.
    let url: URL;
    try {
      url = new URL(next);
    } catch {
      complete = false;
      break;
    }
    if (url.hostname !== 'graph.facebook.com') {
      complete = false;
      break;
    }
    page = await graphGet(url.toString(), {}, token.value, proof, fetchFn);
  }
  posts.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  return { profile, posts, complete, insights, fetchedAt: now().toISOString() };
}

/** Pages gérées par la personne connectée, avec leur jeton (jamais renvoyé au client). */
export async function managedPages(
  userToken: string,
  appSecret: string,
  fetchFn: FetchLike,
): Promise<{ summary: PageSummary; token: string }[]> {
  const body = await graphGet(
    'me/accounts',
    { fields: 'id,name,username,category,about,followers_count,access_token', limit: String(FACEBOOK_LIMITS.maxManagedPages) },
    userToken,
    appSecret,
    fetchFn,
  );
  const out: { summary: PageSummary; token: string }[] = [];
  for (const item of arr(body.data)) {
    const s = summaryOf(item);
    const token = obj(item).access_token;
    if (s && typeof token === 'string' && token.length > 20 && token.length < 1000) out.push({ summary: s, token });
  }
  return out;
}

/** Adresse de la fenêtre de connexion Facebook Login for Business. */
export function loginDialogUrl(appId: string, configId: string, redirectUri: string, state: string): string {
  const q = new URLSearchParams({ client_id: appId, config_id: configId, redirect_uri: redirectUri, state, response_type: 'code' });
  return `${DIALOG}?${q.toString()}`;
}

/** Code d'autorisation → jeton d'utilisateur (côté serveur, avec le secret de l'application). */
export async function exchangeCode(code: string, redirectUri: string, appId: string, appSecret: string, fetchFn: FetchLike): Promise<string> {
  if (!/^[A-Za-z0-9_#-]{10,1000}$/.test(code)) throw new SocialError('invalid');
  const body = await graphGet('oauth/access_token', { client_id: appId, client_secret: appSecret, redirect_uri: redirectUri, code }, '', null, fetchFn).catch(
    (e: unknown) => {
      throw e instanceof SocialError && e.kind === 'invalid' ? new SocialError('expired') : e;
    },
  );
  const token = body.access_token;
  if (typeof token !== 'string' || token.length < 20 || token.length > 1000) throw new SocialError('upstream');
  return token;
}

// ——— Jeton de connexion : état signé et remise chiffrée ———

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function fromB64url(s: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

function hmacKey(secret: string, purpose: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', new TextEncoder().encode(`strateo:${purpose}:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export type LoginState = {
  /** Personne Stratéo qui a demandé la connexion. */
  readonly user: string;
  /** Identifiant de la remise (aléatoire, 32 caractères). */
  readonly nonce: string;
  /** Origine Web où revenir ; null : application Android. */
  readonly origin: string | null;
  /** Expiration (millisecondes depuis l'époque). */
  readonly exp: number;
};

/** État transmis à Facebook et rendu au retour : signé, il ne peut être ni forgé ni modifié. */
export async function signState(state: LoginState, secret: string): Promise<string> {
  const payload = b64url(new TextEncoder().encode(JSON.stringify(state)));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(secret, 'facebook-state'), new TextEncoder().encode(payload)));
  return `${payload}.${b64url(sig)}`;
}

export async function verifyState(raw: string, secret: string, nowMs: number): Promise<LoginState | null> {
  if (raw.length > 1000) return null;
  const [payload, sig] = raw.split('.');
  if (!payload || !sig) return null;
  const sigBytes = fromB64url(sig);
  if (!sigBytes) return null;
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret, 'facebook-state'), sigBytes, new TextEncoder().encode(payload));
  if (!ok) return null;
  const bytes = fromB64url(payload);
  if (!bytes) return null;
  let s: Json;
  try {
    s = obj(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return null;
  }
  if (typeof s.user !== 'string' || typeof s.nonce !== 'string' || typeof s.exp !== 'number') return null;
  if (!/^[0-9a-f-]{36}$/.test(s.user) || !/^[A-Za-z0-9_-]{32}$/.test(s.nonce) || s.exp < nowMs) return null;
  const origin = typeof s.origin === 'string' && /^https?:\/\/[A-Za-z0-9.:-]+$/.test(s.origin) ? s.origin : null;
  return { user: s.user, nonce: s.nonce, origin, exp: s.exp };
}

export function newNonce(): string {
  return b64url(crypto.getRandomValues(new Uint8Array(24)));
}

async function aesKey(secret: string) {
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`strateo:facebook-handoff:${secret}`));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** Jeton chiffré (AES-GCM) pour la remise temporaire en base ; lié à la remise par les données associées. */
export async function sealToken(token: string, nonce: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(nonce) }, await aesKey(secret), new TextEncoder().encode(token)),
  );
  return `${b64url(iv)}.${b64url(ct)}`;
}

export async function openToken(sealed: string, nonce: string, secret: string): Promise<string | null> {
  const [ivs, cts] = sealed.split('.');
  const iv = fromB64url(ivs ?? '');
  const ct = fromB64url(cts ?? '');
  if (!iv || !ct || iv.length !== 12) return null;
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(nonce) }, await aesKey(secret), ct);
    return new TextDecoder().decode(pt);
  } catch {
    return null;
  }
}
