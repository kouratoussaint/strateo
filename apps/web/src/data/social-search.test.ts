import { FunctionsFetchError, FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import {
  createSupabaseSocialSearchRepository,
  parseFacebookPages,
  parseFacebookRead,
  parseSocialRead,
  parseSocialResults,
  SocialSearchError,
  socialSearchMessage,
} from './social-search';

const ID = 'UCaaaaaaaaaaaaaaaaaaaaaa';

function client(answer: () => { data: unknown; error: unknown } | Promise<never>) {
  const calls: { name: string; body: unknown }[] = [];
  const c = {
    functions: {
      invoke: async (name: string, options: { body: unknown }) => {
        calls.push({ name, body: options.body });
        return answer();
      },
    },
  } as unknown as SupabaseClient;
  return { c, calls };
}

const httpError = (status: number, body: unknown) => new FunctionsHttpError(new Response(JSON.stringify(body), { status }));

async function kindOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return 'aucune';
  } catch (e) {
    return e instanceof SocialSearchError ? e.kind : 'autre';
  }
}

describe('réponses de social-search revérifiées (ADR-0048)', () => {
  it('résultats : identifiants et @noms valides seulement, nombres entiers positifs sinon N/D', () => {
    expect(
      parseSocialResults({
        results: [
          { id: ID, name: 'Maison Lysa', handle: '@maisonlysa', description: 'x', subscribers: 1500, videos: 12 },
          { id: 'pas-un-id', name: 'X' },
          { id: 'UCbbbbbbbbbbbbbbbbbbbbbb', name: '', handle: 'sans-arobase', subscribers: -1, videos: 1.5 },
        ],
      }),
    ).toEqual([
      { id: ID, name: 'Maison Lysa', handle: '@maisonlysa', description: 'x', subscribers: 1500, videos: 12 },
      { id: 'UCbbbbbbbbbbbbbbbbbbbbbb', name: 'UCbbbbbbbbbbbbbbbbbbbbbb', handle: null, description: '', subscribers: null, videos: null },
    ]);
    expect(parseSocialResults({})).toBeNull();
  });

  it('lecture : forme vérifiée, vidéos sans date écartées', () => {
    const ok = parseSocialRead({
      profile: { id: ID, name: 'Maison Lysa', url: 'https://www.youtube.com/@maisonlysa', bannerPresent: false, subscribers: null },
      videos: [
        { id: 'vid00000001', publishedAt: '2026-11-20T09:00:00.000Z', title: 'A', likes: 3 },
        { id: 'vid00000002', publishedAt: 'hier' },
      ],
      complete: false,
      fetchedAt: '2026-11-30T10:00:00.000Z',
    });
    expect(ok?.profile).toMatchObject({ bannerPresent: false, subscribers: null });
    expect(ok?.videos).toEqual([
      { id: 'vid00000001', publishedAt: '2026-11-20T09:00:00.000Z', title: 'A', description: '', likes: 3, comments: null, views: null },
    ]);
    expect(ok?.complete).toBe(false);
    expect(parseSocialRead({ profile: { id: ID }, videos: [], complete: true })).toBeNull();
    expect(parseSocialRead({ profile: { id: 'x' }, videos: [], complete: true, fetchedAt: '2026-11-30T10:00:00Z' })).toBeNull();
  });
});

describe('dépôt : appel de la fonction et erreurs traduites', () => {
  it('recherche et lecture : corps exacts envoyés à social-search', async () => {
    const { c, calls } = client(() => ({ data: { results: [{ id: ID, name: 'Maison Lysa' }] }, error: null }));
    const repo = createSupabaseSocialSearchRepository(c);
    expect((await repo.search('YouTube', 'lysa')).map((r) => r.id)).toEqual([ID]);
    await kindOf(repo.read('YouTube', ID, '2026-11-01', '2026-11-30'));
    expect(calls).toEqual([
      { name: 'social-search', body: { action: 'search', platform: 'YouTube', query: 'lysa' } },
      { name: 'social-search', body: { action: 'read', platform: 'YouTube', id: ID, since: '2026-11-01', until: '2026-11-30' } },
    ]);
  });

  it('réseau non pris en charge : refus sans appel', async () => {
    const { c, calls } = client(() => ({ data: null, error: null }));
    expect(await kindOf(createSupabaseSocialSearchRepository(c).search('Instagram', 'lysa'))).toBe('unavailable');
    expect(calls).toEqual([]);
  });

  it('erreurs : motif du serveur, session expirée, fonction absente, réseau, réponse inattendue', async () => {
    const cases: [() => { data: unknown; error: unknown } | Promise<never>, string][] = [
      [() => ({ data: null, error: httpError(429, { error: 'quota' }) }), 'quota'],
      [() => ({ data: null, error: httpError(503, { error: 'unavailable' }) }), 'unavailable'],
      [() => ({ data: null, error: httpError(404, { error: 'not_found' }) }), 'not_found'],
      [() => ({ data: null, error: httpError(401, { error: 'auth' }) }), 'auth'],
      [() => ({ data: null, error: httpError(404, 'Function not found') }), 'unavailable'],
      [() => ({ data: null, error: httpError(500, { error: 'inconnue' }) }), 'upstream'],
      [() => ({ data: null, error: new FunctionsFetchError(new Error('hors ligne')) }), 'network'],
      [() => Promise.reject(new Error('panne')), 'network'],
      [() => ({ data: { inattendu: true }, error: null }), 'upstream'],
    ];
    for (const [answer, kind] of cases) {
      const { c } = client(answer);
      expect(await kindOf(createSupabaseSocialSearchRepository(c).search('YouTube', 'lysa'))).toBe(kind);
    }
  });
});

describe('Facebook : réponses revérifiées et appels (ADR-0056)', () => {
  const PAGE = '102938475610293';
  it('Pages : identifiants numériques seulement, jamais de jeton, abonnés invalides → N/D', () => {
    expect(
      parseFacebookPages({
        results: [
          { id: PAGE, name: 'Maison Lysa', username: 'maisonlysa', followers: 2450, access_token: 'secret' },
          { id: 'pas-un-id', name: 'X' },
          { id: '998877665544', name: '', username: 'a b', followers: -1 },
        ],
      }),
    ).toEqual([
      { id: PAGE, name: 'Maison Lysa', username: 'maisonlysa', category: null, about: '', followers: 2450 },
      { id: '998877665544', name: '998877665544', username: null, category: null, about: '', followers: null },
    ]);
    expect(parseFacebookPages({})).toBeNull();
  });

  it('lecture : vues ignorées sans statistiques de la Page, formats et adresses vérifiés', () => {
    const r = parseFacebookRead({
      profile: { id: PAGE, name: 'Maison Lysa', url: 'https://evil.example', coverPresent: 'oui' },
      posts: [
        { id: `${PAGE}_100001`, publishedAt: '2026-11-20T09:30:00.000Z', message: 'x', format: 'photo', reactions: 3, viewers: 99 },
        { id: 'mauvais', publishedAt: '2026-11-20T09:30:00.000Z' },
        { id: `${PAGE}_100002`, publishedAt: '2026-11-21T09:30:00.000Z', format: '<script>' },
      ],
      complete: true,
      insights: false,
      fetchedAt: '2026-11-30T10:00:00.000Z',
    });
    expect(r?.profile.url).toBe(`https://www.facebook.com/${PAGE}`);
    expect(r?.profile.coverPresent).toBeNull();
    expect(r?.posts.map((p) => [p.id, p.format, p.viewers])).toEqual([
      [`${PAGE}_100001`, 'photo', null],
      [`${PAGE}_100002`, null, null],
    ]);
    expect(parseFacebookRead({ profile: { id: PAGE }, posts: [], complete: true, fetchedAt: 'x' })).toBeNull();
  });

  it('connexion : adresse de Facebook et identifiant vérifiés ; erreurs Facebook reconnues', async () => {
    const ok = client(() => ({
      data: { url: 'https://www.facebook.com/v27.0/dialog/oauth?x=1', connection: 'a'.repeat(32) },
      error: null,
    }));
    expect(await createSupabaseSocialSearchRepository(ok.c).facebook.connect('https://app.strateo.bf')).toEqual({
      url: 'https://www.facebook.com/v27.0/dialog/oauth?x=1',
      connection: 'a'.repeat(32),
    });
    expect(ok.calls[0]).toEqual({
      name: 'social-search',
      body: { action: 'connect', platform: 'Facebook', origin: 'https://app.strateo.bf' },
    });
    const evil = client(() => ({ data: { url: 'https://evil.example/login', connection: 'a'.repeat(32) }, error: null }));
    expect(await kindOf(createSupabaseSocialSearchRepository(evil.c).facebook.connect(null))).toBe('upstream');
    const pending = client(() => ({ data: null, error: httpError(409, { error: 'pending' }) }));
    expect(await kindOf(createSupabaseSocialSearchRepository(pending.c).facebook.pages('a'.repeat(32)))).toBe('pending');
    const expired = client(() => ({ data: null, error: httpError(401, { error: 'expired' }) }));
    expect(await kindOf(createSupabaseSocialSearchRepository(expired.c).facebook.pages('a'.repeat(32)))).toBe('expired');
    const session = client(() => ({ data: null, error: httpError(401, { msg: 'Invalid JWT' }) }));
    expect(await kindOf(createSupabaseSocialSearchRepository(session.c).facebook.pages('a'.repeat(32)))).toBe('auth');
    const read = client(() => ({ data: null, error: httpError(403, { error: 'forbidden' }) }));
    expect(await kindOf(createSupabaseSocialSearchRepository(read.c).facebook.read(PAGE, '2026-11-01', '2026-11-30', null))).toBe(
      'forbidden',
    );
    expect(read.calls[0]?.body).toEqual({ action: 'read', platform: 'Facebook', id: PAGE, since: '2026-11-01', until: '2026-11-30' });
    // YouTube ne passe pas par les méthodes Facebook, et inversement.
    expect(await kindOf(createSupabaseSocialSearchRepository(read.c).search('Facebook', 'x'))).toBe('unavailable');
  });

  it('messages propres à Facebook', () => {
    expect(socialSearchMessage('Facebook', 'invalid')).toMatch(/adresse de la Page/);
    expect(socialSearchMessage('YouTube', 'invalid')).toMatch(/au moins 2 caractères/);
    expect(socialSearchMessage('Facebook', 'quota')).toMatch(/Limite de recherches/);
  });
});
