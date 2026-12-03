import { describe, expect, it } from 'vitest';
import { openToken, verifyState } from '../../../../supabase/functions/_shared/social/facebook.ts';
import {
  CONNECTION_TTL_MS,
  handleFacebookCallback,
  handleSocialRequest,
  type HandoffStore,
  parseSocialRequest,
  type SocialDeps,
} from '../../../../supabase/functions/_shared/social/handler.ts';

const USER = '11111111-2222-3333-4444-555555555555';
const OTHER = '99999999-2222-3333-4444-555555555555';
const PAGE = '102938475610293';
const NOW = new Date('2026-12-03T12:00:00Z');
const facebook = {
  appId: '123',
  appSecret: 'secret-de-test',
  configId: 'cfg9',
  redirectUri: 'https://x.supabase.co/functions/v1/facebook-callback',
};

function memoryHandoffs() {
  const rows = new Map<string, { user: string; sealed: string; expiresAt: number }>();
  const store: HandoffStore = {
    async get(nonce, user) {
      const r = rows.get(nonce);
      return r && r.user === user ? { sealed: r.sealed, expiresAt: r.expiresAt } : null;
    },
    async put(nonce, user, sealed, expiresAt) {
      rows.set(nonce, { user, sealed, expiresAt });
    },
    async remove(nonce, user) {
      if (rows.get(nonce)?.user === user) rows.delete(nonce);
    },
  };
  return { store, rows };
}

function graph(routes: Record<string, unknown>) {
  const calls: string[] = [];
  const fetch = async (input: string) => {
    const path = new URL(input).pathname.replace(/^\/v27\.0\//, '');
    calls.push(path);
    if (!(path in routes)) throw new Error(`appel inattendu : ${path}`);
    return new Response(JSON.stringify(routes[path]));
  };
  return { fetch, calls };
}

function deps(o: Partial<SocialDeps> = {}): SocialDeps & { used: string[] } {
  const used: string[] = [];
  return {
    apiKey: undefined,
    fetch: async () => {
      throw new Error('aucun appel attendu');
    },
    consume: async (c, scope) => {
      used.push(`${c}:${scope}`);
      return true;
    },
    now: () => NOW,
    user: USER,
    facebook,
    handoffs: memoryHandoffs().store,
    allowedOrigins: ['https://app.strateo.bf'],
    used,
    ...o,
  };
}

describe('requêtes Facebook acceptées', () => {
  it('connexion, Pages, lecture avec ou sans connexion ; champs exacts', () => {
    const c = 'a'.repeat(32);
    expect(parseSocialRequest({ action: 'connect', platform: 'Facebook' })).toEqual({
      action: 'connect',
      platform: 'Facebook',
      origin: null,
    });
    expect(parseSocialRequest({ action: 'connect', platform: 'Facebook', origin: 'https://app.strateo.bf' })).not.toBeNull();
    expect(parseSocialRequest({ action: 'pages', platform: 'Facebook', connection: c })).not.toBeNull();
    expect(
      parseSocialRequest({ action: 'read', platform: 'Facebook', id: PAGE, since: '2026-11-01', until: '2026-11-30', connection: c }),
    ).not.toBeNull();
    for (const bad of [
      { action: 'connect', platform: 'YouTube' },
      { action: 'pages', platform: 'Facebook', connection: 'court' },
      { action: 'pages', platform: 'Facebook', connection: c, extra: 1 },
      { action: 'read', platform: 'YouTube', id: PAGE, since: '2026-11-01', until: '2026-11-30', connection: c },
      { action: 'connect', platform: 'Facebook', origin: 42 },
    ]) {
      expect(parseSocialRequest(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe('Facebook sans configuration', () => {
  it('service indisponible, sans appel ni quota', async () => {
    const d = deps({ facebook: { ...facebook, appSecret: undefined } });
    expect(await handleSocialRequest({ action: 'connect', platform: 'Facebook', origin: null }, d)).toEqual({
      status: 503,
      body: { error: 'unavailable' },
    });
    expect(d.used).toEqual([]);
  });
});

describe('connexion de la Page, de bout en bout', () => {
  it('connexion → retour de Facebook → Pages gérées → lecture avec les droits de la Page', async () => {
    const h = memoryHandoffs();
    const g = graph({
      'oauth/access_token': { access_token: 'jeton-utilisateur-0123456789' },
      'me/accounts': { data: [{ id: PAGE, name: 'Maison Lysa', followers_count: 2450, access_token: 'jeton-de-page-0123456789' }] },
      [PAGE]: { id: PAGE, name: 'Maison Lysa', followers_count: 2450 },
      [`${PAGE}/posts`]: { data: [] },
    });
    const d = deps({ handoffs: h.store, fetch: g.fetch });

    const started = await handleSocialRequest({ action: 'connect', platform: 'Facebook', origin: 'https://app.strateo.bf' }, d);
    expect(started.status).toBe(200);
    const { url, connection } = started.body as { url: string; connection: string };
    const state = new URL(url).searchParams.get('state') ?? '';
    expect(await verifyState(state, facebook.appSecret, NOW.getTime())).toMatchObject({
      user: USER,
      nonce: connection,
      origin: 'https://app.strateo.bf',
    });

    // Avant le retour de Facebook : connexion en attente.
    expect(await handleSocialRequest({ action: 'pages', platform: 'Facebook', connection }, d)).toEqual({
      status: 409,
      body: { error: 'pending' },
    });

    const back = await handleFacebookCallback(new URLSearchParams({ code: 'AQD-code_valide', state }), {
      facebook,
      handoffs: h.store,
      fetch: g.fetch,
      now: () => NOW,
    });
    expect(back).toEqual({ ok: true, location: 'https://app.strateo.bf/facebook-connecte?statut=ok' });
    const row = h.rows.get(connection);
    expect(row?.user).toBe(USER);
    expect(row?.expiresAt).toBe(NOW.getTime() + CONNECTION_TTL_MS);
    expect(row?.sealed).not.toContain('jeton');
    expect(await openToken(row?.sealed ?? '', connection, facebook.appSecret)).toBe('jeton-utilisateur-0123456789');

    const pages = await handleSocialRequest({ action: 'pages', platform: 'Facebook', connection }, d);
    expect(pages.status).toBe(200);
    expect(JSON.stringify(pages.body)).not.toContain('jeton');

    // Une autre personne ne voit pas cette connexion.
    expect((await handleSocialRequest({ action: 'pages', platform: 'Facebook', connection }, { ...d, user: OTHER })).status).toBe(409);

    const read = await handleSocialRequest(
      { action: 'read', platform: 'Facebook', id: PAGE, since: '2026-11-01', until: '2026-11-30', connection },
      d,
    );
    expect(read.status).toBe(200);
    expect((read.body as { insights: boolean }).insights).toBe(true);
    // Page non gérée par la personne : pas de lecture avec ses droits.
    expect(
      await handleSocialRequest(
        { action: 'read', platform: 'Facebook', id: '998877665544', since: '2026-11-01', until: '2026-11-30', connection },
        d,
      ),
    ).toEqual({ status: 403, body: { error: 'forbidden' } });

    expect(await handleSocialRequest({ action: 'disconnect', platform: 'Facebook', connection }, d)).toEqual({
      status: 200,
      body: { done: true },
    });
    expect(h.rows.has(connection)).toBe(false);
  });

  it('origine non autorisée refusée ; Android revient par le schéma de l’application', async () => {
    const d = deps();
    expect(await handleSocialRequest({ action: 'connect', platform: 'Facebook', origin: 'https://evil.example' }, d)).toEqual({
      status: 400,
      body: { error: 'invalid' },
    });
    const started = await handleSocialRequest({ action: 'connect', platform: 'Facebook', origin: null }, d);
    const state = new URL((started.body as { url: string }).url).searchParams.get('state') ?? '';
    const g = graph({ 'oauth/access_token': { access_token: 'jeton-utilisateur-0123456789' } });
    const back = await handleFacebookCallback(new URLSearchParams({ code: 'AQD-code_valide', state }), {
      facebook,
      handoffs: memoryHandoffs().store,
      fetch: g.fetch,
      now: () => NOW,
    });
    expect(back.location).toBe('com.strateo.app://facebook-callback?statut=ok');
  });

  it('retour sans état valide, annulé, ou expiré : aucune remise', async () => {
    const h = memoryHandoffs();
    const g = graph({});
    expect(
      await handleFacebookCallback(new URLSearchParams({ code: 'AQD-code_valide', state: 'faux.etat' }), {
        facebook,
        handoffs: h.store,
        fetch: g.fetch,
        now: () => NOW,
      }),
    ).toEqual({
      ok: false,
      location: null,
    });
    const started = await handleSocialRequest({ action: 'connect', platform: 'Facebook', origin: null }, deps());
    const state = new URL((started.body as { url: string }).url).searchParams.get('state') ?? '';
    const cancelled = await handleFacebookCallback(new URLSearchParams({ error: 'access_denied', state }), {
      facebook,
      handoffs: h.store,
      fetch: g.fetch,
      now: () => NOW,
    });
    expect(cancelled).toEqual({ ok: false, location: 'com.strateo.app://facebook-callback?statut=annule' });
    const late = await handleFacebookCallback(new URLSearchParams({ code: 'AQD-code_valide', state }), {
      facebook,
      handoffs: h.store,
      fetch: g.fetch,
      now: () => new Date(NOW.getTime() + 11 * 60_000),
    });
    expect(late.location).toBeNull();
    expect(h.rows.size).toBe(0);
    expect(g.calls).toEqual([]);
  });

  it('connexion expirée : supprimée, se reconnecter', async () => {
    const h = memoryHandoffs();
    await h.store.put('c'.repeat(32), USER, 'x.y', NOW.getTime() - 1);
    expect(
      await handleSocialRequest({ action: 'pages', platform: 'Facebook', connection: 'c'.repeat(32) }, deps({ handoffs: h.store })),
    ).toEqual({
      status: 401,
      body: { error: 'expired' },
    });
    expect(h.rows.size).toBe(0);
  });

  it('recherche publique : adresse seulement, quota consommé avant l’appel', async () => {
    const g = graph({ maisonlysa: { id: PAGE, name: 'Maison Lysa' } });
    const d = deps({ fetch: g.fetch });
    expect(await handleSocialRequest({ action: 'search', platform: 'Facebook', query: 'Maison Lysa' }, d)).toEqual({
      status: 400,
      body: { error: 'invalid' },
    });
    const r = await handleSocialRequest({ action: 'search', platform: 'Facebook', query: 'https://www.facebook.com/maisonlysa' }, d);
    expect(r.status).toBe(200);
    expect(d.used).toEqual(['facebook_search:user', 'facebook_search:global']);
    const refused = deps({ fetch: g.fetch, consume: async () => false });
    expect(await handleSocialRequest({ action: 'search', platform: 'Facebook', query: '@maisonlysa' }, refused)).toEqual({
      status: 429,
      body: { error: 'quota' },
    });
  });
});
