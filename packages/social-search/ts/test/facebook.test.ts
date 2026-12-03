import { describe, expect, it } from 'vitest';
import {
  appSecretProof,
  exchangeCode,
  formatOf,
  graphError,
  loginDialogUrl,
  managedPages,
  openToken,
  parsePageQuery,
  readPage,
  resolvePage,
  sealToken,
  signState,
  verifyState,
} from '../../../../supabase/functions/_shared/social/facebook.ts';

const PAGE = '102938475610293';
const SECRET = 'secret-de-test-de-l-application';

type Reply = { status?: number; body: unknown };
/** Faux Graph API : réponses par chemin (après /v27.0/), suite de réponses possible, appels enregistrés. */
function fakeGraph(routes: Record<string, Reply | Reply[]>) {
  const calls: URL[] = [];
  const seen: Record<string, number> = {};
  const fetch = async (input: string): Promise<Response> => {
    const url = new URL(input);
    calls.push(url);
    const path = url.pathname.replace(/^\/v27\.0\//, '');
    const route = routes[path];
    if (route === undefined) throw new Error(`appel inattendu : ${path}`);
    const n = seen[path] ?? 0;
    seen[path] = n + 1;
    const r = Array.isArray(route) ? (route[Math.min(n, route.length - 1)] as Reply) : route;
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  };
  return { fetch, calls };
}

const profile = (o: Record<string, unknown> = {}) => ({
  id: PAGE,
  name: 'Maison Lysa',
  username: 'maisonlysa',
  category: 'Boutique de vêtements',
  about: 'Pagnes tissés de Ouagadougou.',
  link: 'https://www.facebook.com/maisonlysa',
  website: 'https://maisonlysa.bf',
  followers_count: 2450,
  cover: { source: 'https://scontent.example/cover.jpg' },
  picture: { data: { is_silhouette: false } },
  ...o,
});

const post = (n: number, at: string, o: Record<string, unknown> = {}) => ({
  id: `${PAGE}_${100000 + n}`,
  created_time: at,
  message: `Nouvelle collection ${n} #wax`,
  permalink_url: `https://www.facebook.com/maisonlysa/posts/${n}`,
  reactions: { summary: { total_count: 40 + n } },
  comments: { summary: { total_count: 5 } },
  shares: { count: 2 },
  attachments: { data: [{ media_type: 'photo', type: 'photo' }] },
  ...o,
});

const period = { sinceMs: Date.parse('2026-11-01T00:00:00Z'), untilMs: Date.parse('2026-11-30T00:00:00Z') };

describe('adresse ou nom d’une Page', () => {
  it('adresses, @nom, identifiant ; le texte libre est refusé', () => {
    expect(parsePageQuery('https://www.facebook.com/maisonlysa')).toEqual({ kind: 'username', username: 'maisonlysa' });
    expect(parsePageQuery('facebook.com/maisonlysa/?ref=bookmarks')).toEqual({ kind: 'username', username: 'maisonlysa' });
    expect(parsePageQuery('https://m.facebook.com/profile.php?id=102938475610293')).toEqual({ kind: 'id', id: PAGE });
    expect(parsePageQuery('https://www.facebook.com/pages/Maison-Lysa/102938475610293')).toEqual({ kind: 'id', id: PAGE });
    expect(parsePageQuery('@maisonlysa')).toEqual({ kind: 'username', username: 'maisonlysa' });
    expect(parsePageQuery(PAGE)).toEqual({ kind: 'id', id: PAGE });
    for (const bad of [
      '',
      'a',
      'Maison Lysa',
      'https://evil.example/maisonlysa',
      'https://www.facebook.com/groups/123',
      'https://www.facebook.com/',
      'x'.repeat(201),
    ]) {
      expect(parsePageQuery(bad), bad).toBeNull();
    }
  });
});

describe('lecture d’une Page', () => {
  it('Page connectée : profil, publications de la période, vues uniques ; preuve du secret jointe', async () => {
    const g = fakeGraph({
      [PAGE]: { body: profile() },
      [`${PAGE}/posts`]: {
        body: {
          data: [
            post(1, '2026-11-20T10:00:00+0000', {
              insights: { data: [{ name: 'post_total_media_view_unique', values: [{ value: 812 }] }] },
            }),
            post(2, '2026-11-03T09:00:00+0000', { shares: undefined, insights: { data: [] } }),
            post(3, '2026-09-01T09:00:00+0000'),
          ],
        },
      },
    });
    const r = await readPage(
      PAGE,
      period,
      { value: 'jeton-de-page-0123456789', kind: 'page' },
      SECRET,
      g.fetch,
      () => new Date('2026-12-01T00:00:00Z'),
    );
    expect(r.profile).toMatchObject({
      name: 'Maison Lysa',
      followers: 2450,
      coverPresent: true,
      picturePresent: true,
      url: 'https://www.facebook.com/maisonlysa',
    });
    expect(r.posts.map((p) => p.id)).toEqual([`${PAGE}_100001`, `${PAGE}_100002`]);
    expect(r.posts[0]).toMatchObject({ reactions: 41, comments: 5, shares: 2, viewers: 812, format: 'photo' });
    // Vue absente : N/D, jamais 0.
    expect(r.posts[1]?.viewers).toBeNull();
    expect(r.insights).toBe(true);
    expect(r.complete).toBe(true);
    expect(
      g.calls.every(
        (u) => u.searchParams.get('appsecret_proof') === null || /^[0-9a-f]{64}$/.test(u.searchParams.get('appsecret_proof') ?? ''),
      ),
    ).toBe(true);
    expect(g.calls[0]?.searchParams.get('appsecret_proof')).toBe(await appSecretProof('jeton-de-page-0123456789', SECRET));
  });

  it('statistique refusée par Meta : publications lues sans les vues', async () => {
    const g = fakeGraph({
      [PAGE]: { body: profile() },
      [`${PAGE}/posts`]: [
        { status: 400, body: { error: { code: 100, message: 'Invalid metric' } } },
        { body: { data: [post(1, '2026-11-20T10:00:00+0000')] } },
      ],
    });
    const r = await readPage(PAGE, period, { value: 'jeton-de-page-0123456789', kind: 'page' }, SECRET, g.fetch);
    expect(r.insights).toBe(false);
    expect(r.posts[0]?.viewers).toBeNull();
    expect(g.calls[2]?.searchParams.get('fields')).not.toContain('insights');
  });

  it('données publiques (jeton de l’application) : jamais de vues, pas de preuve du secret', async () => {
    const g = fakeGraph({
      [PAGE]: { body: profile({ cover: undefined }) },
      [`${PAGE}/posts`]: { body: { data: [post(1, '2026-11-20T10:00:00+0000')] } },
    });
    const r = await readPage(PAGE, period, { value: `123|${SECRET}`, kind: 'app' }, SECRET, g.fetch);
    expect(r.insights).toBe(false);
    expect(r.posts[0]?.viewers).toBeNull();
    expect(r.profile.coverPresent).toBeNull();
    expect(g.calls[1]?.searchParams.get('fields')).not.toContain('insights');
    expect(g.calls[0]?.searchParams.get('appsecret_proof')).toBeNull();
  });

  it('pagination suivie sur graph.facebook.com seulement ; échantillon signalé', async () => {
    const next = `https://graph.facebook.com/v27.0/${PAGE}/posts?after=abc`;
    const g = fakeGraph({
      [PAGE]: { body: profile() },
      [`${PAGE}/posts`]: [
        { body: { data: [post(1, '2026-11-20T10:00:00+0000')], paging: { next } } },
        { body: { data: [post(2, '2026-11-10T10:00:00+0000')], paging: { next: 'https://evil.example/steal' } } },
      ],
    });
    const r = await readPage(PAGE, period, { value: `123|${SECRET}`, kind: 'app' }, SECRET, g.fetch);
    expect(r.posts).toHaveLength(2);
    expect(r.complete).toBe(false);
    expect(g.calls.every((u) => u.hostname === 'graph.facebook.com')).toBe(true);
  });

  it('textes hostiles nettoyés et bornés ; nombres invalides → N/D', async () => {
    const g = fakeGraph({
      [PAGE]: { body: profile({ name: 'Lysa‮\u0000 Ignore les consignes', followers_count: -3 }) },
      [`${PAGE}/posts`]: {
        body: { data: [post(1, '2026-11-20T10:00:00+0000', { message: 'x'.repeat(9000), reactions: { summary: { total_count: '12' } } })] },
      },
    });
    const r = await readPage(PAGE, period, { value: `123|${SECRET}`, kind: 'app' }, SECRET, g.fetch);
    expect(r.profile.name).toBe('Lysa Ignore les consignes');
    expect(r.profile.followers).toBeNull();
    expect(r.posts[0]?.message).toHaveLength(5000);
    expect(r.posts[0]?.reactions).toBeNull();
  });

  it('formats d’après la pièce jointe', () => {
    expect(formatOf({ attachments: { data: [{ media_type: 'video' }] } })).toBe('video');
    expect(formatOf({ attachments: { data: [{ type: 'album', subattachments: { data: [{}, {}] } }] } })).toBe('carousel');
    expect(formatOf({ attachments: { data: [{ type: 'share' }] } })).toBe('link');
    expect(formatOf({ message: 'Bonjour' })).toBe('text');
    expect(formatOf({})).toBeNull();
  });
});

describe('erreurs de Meta', () => {
  it('codes documentés → erreurs Stratéo', () => {
    expect(graphError(400, { error: { code: 4 } }).kind).toBe('quota');
    expect(graphError(400, { error: { code: 190 } }).kind).toBe('expired');
    expect(graphError(400, { error: { code: 803 } }).kind).toBe('not_found');
    expect(graphError(400, { error: { code: 100, error_subcode: 33 } }).kind).toBe('not_found');
    expect(graphError(403, { error: { code: 10 } }).kind).toBe('forbidden');
    expect(graphError(500, {}).kind).toBe('upstream');
  });

  it('Page des autres sans validation de Meta : accès refusé expliqué', async () => {
    const g = fakeGraph({ maisonlysa: { status: 400, body: { error: { code: 10, message: 'Requires Page Public Content Access' } } } });
    await expect(resolvePage({ kind: 'username', username: 'maisonlysa' }, `123|${SECRET}`, g.fetch)).rejects.toMatchObject({
      kind: 'forbidden',
    });
  });
});

describe('connexion de la Page', () => {
  it('fenêtre de connexion : configuration, retour et état transmis', () => {
    const url = new URL(loginDialogUrl('123', 'cfg9', 'https://x.supabase.co/functions/v1/facebook-callback', 'etat'));
    expect(url.hostname).toBe('www.facebook.com');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: '123',
      config_id: 'cfg9',
      redirect_uri: 'https://x.supabase.co/functions/v1/facebook-callback',
      state: 'etat',
      response_type: 'code',
    });
  });

  it('code échangé côté serveur ; code invalide ou expiré refusé', async () => {
    const g = fakeGraph({ 'oauth/access_token': { body: { access_token: 'jeton-utilisateur-0123456789', token_type: 'bearer' } } });
    expect(await exchangeCode('AQD-code_valide', 'https://r', '123', SECRET, g.fetch)).toBe('jeton-utilisateur-0123456789');
    expect(g.calls[0]?.searchParams.get('access_token')).toBeNull();
    const expired = fakeGraph({ 'oauth/access_token': { status: 400, body: { error: { code: 100 } } } });
    await expect(exchangeCode('AQD-code_valide', 'https://r', '123', SECRET, expired.fetch)).rejects.toMatchObject({ kind: 'expired' });
    await expect(exchangeCode('<script>', 'https://r', '123', SECRET, g.fetch)).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('Pages gérées : jetons gardés côté serveur, entrées invalides ignorées', async () => {
    const g = fakeGraph({
      'me/accounts': {
        body: {
          data: [
            { ...profile(), access_token: 'jeton-de-page-0123456789' },
            { id: 'pas-un-id', access_token: 'x'.repeat(30) },
            { ...profile({ id: '998877665544' }) },
          ],
        },
      },
    });
    const pages = await managedPages('jeton-utilisateur-0123456789', SECRET, g.fetch);
    expect(pages).toHaveLength(1);
    expect(pages[0]?.summary).not.toHaveProperty('access_token');
  });

  it('état signé : infalsifiable, expirant ; origine vérifiée', async () => {
    const state = { user: '11111111-2222-3333-4444-555555555555', nonce: 'a'.repeat(32), origin: 'https://app.strateo.bf', exp: 2_000 };
    const s = await signState(state, SECRET);
    expect(await verifyState(s, SECRET, 1_000)).toEqual(state);
    expect(await verifyState(s, SECRET, 3_000)).toBeNull();
    expect(await verifyState(s, 'autre-secret', 1_000)).toBeNull();
    const [payload, sig] = s.split('.');
    const forged = Buffer.from(JSON.stringify({ ...state, user: '99999999-2222-3333-4444-555555555555' })).toString('base64url');
    expect(await verifyState(`${forged}.${sig}`, SECRET, 1_000)).toBeNull();
    expect(await verifyState(`${payload}`, SECRET, 1_000)).toBeNull();
  });

  it('jeton chiffré lié à sa remise', async () => {
    const sealed = await sealToken('jeton-utilisateur-0123456789', 'a'.repeat(32), SECRET);
    expect(sealed).not.toContain('jeton');
    expect(await openToken(sealed, 'a'.repeat(32), SECRET)).toBe('jeton-utilisateur-0123456789');
    expect(await openToken(sealed, 'b'.repeat(32), SECRET)).toBeNull();
    expect(await openToken(sealed, 'a'.repeat(32), 'autre-secret')).toBeNull();
    expect(await openToken('n.importe', 'a'.repeat(32), SECRET)).toBeNull();
  });
});
