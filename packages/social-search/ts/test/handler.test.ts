import { describe, expect, it } from 'vitest';
import {
  CONNECTOR_LIMITS,
  type Connector,
  handleSocialRequest,
  parseSocialRequest,
  type SocialDeps,
} from '../../../../supabase/functions/_shared/social/handler.ts';
import { channel, fakeYoutube, ID_A, playlistPage, video } from './helpers.ts';

/** Quotas en mémoire : refus quand la limite serait dépassée, consommations enregistrées. */
function quotas(available: Partial<Record<`${Connector}:${'user' | 'global'}`, number>> = {}) {
  const used: string[] = [];
  const consume: SocialDeps['consume'] = async (connector, scope, limit) => {
    const key = `${connector}:${scope}` as const;
    const left = available[key] ?? limit;
    if (left < 1) return false;
    available[key] = left - 1;
    used.push(key);
    return true;
  };
  return { consume, used };
}

describe('requêtes acceptées', () => {
  it('recherche et lecture YouTube seulement, champs exacts', () => {
    expect(parseSocialRequest({ action: 'search', platform: 'YouTube', query: 'lysa' })).toEqual({
      action: 'search',
      platform: 'YouTube',
      query: 'lysa',
    });
    expect(parseSocialRequest({ action: 'read', platform: 'YouTube', id: ID_A, since: '2026-11-01', until: '2026-11-30' })).not.toBeNull();
    for (const body of [
      null,
      [],
      'lysa',
      { action: 'search', platform: 'Instagram', query: 'lysa' },
      { action: 'search', platform: 'YouTube', query: 'lysa', extra: 1 },
      { action: 'search', platform: 'YouTube', query: 'x'.repeat(201) },
      { action: 'read', platform: 'YouTube', id: ID_A, since: '2026-11-01' },
      { action: 'delete', platform: 'YouTube', query: 'lysa' },
    ]) {
      expect(parseSocialRequest(body), JSON.stringify(body)).toBeNull();
    }
  });
});

describe('traitement', () => {
  it('clé absente : service indisponible, aucun quota consommé', async () => {
    const q = quotas();
    const api = fakeYoutube({});
    const res = await handleSocialRequest(
      { action: 'search', platform: 'YouTube', query: 'lysa' },
      { apiKey: undefined, fetch: api.fetch, consume: q.consume },
    );
    expect(res).toEqual({ status: 503, body: { error: 'unavailable' } });
    expect(q.used).toEqual([]);
  });

  it('texte libre : quota de recherche (personne puis total) ; nom exact : quota de lecture', async () => {
    const q = quotas();
    const api = fakeYoutube({ search: { items: [{ id: { channelId: ID_A } }] }, channels: { items: [channel(ID_A)] } });
    const deps = { apiKey: 'k', fetch: api.fetch, consume: q.consume };
    const found = await handleSocialRequest({ action: 'search', platform: 'YouTube', query: 'Maison Lysa' }, deps);
    expect(found.status).toBe(200);
    expect(found.body).toMatchObject({ results: [{ id: ID_A, subscribers: 1500 }] });
    await handleSocialRequest({ action: 'search', platform: 'YouTube', query: '@maisonlysa' }, deps);
    expect(q.used).toEqual(['youtube_search:user', 'youtube_search:global', 'youtube_read:user', 'youtube_read:global']);
  });

  it('quota épuisé (personne ou total) : refus sans appel à Google', async () => {
    for (const exhausted of ['youtube_search:user', 'youtube_search:global'] as const) {
      const q = quotas({ [exhausted]: 0 });
      const api = fakeYoutube({});
      const res = await handleSocialRequest(
        { action: 'search', platform: 'YouTube', query: 'lysa' },
        { apiKey: 'k', fetch: api.fetch, consume: q.consume },
      );
      expect(res).toEqual({ status: 429, body: { error: 'quota' } });
      expect(api.calls).toEqual([]);
    }
    expect(CONNECTOR_LIMITS.youtube_search.global).toBeLessThan(100);
  });

  it('saisie ou période invalide : refus sans quota ni appel', async () => {
    const q = quotas();
    const api = fakeYoutube({});
    const deps = { apiKey: 'k', fetch: api.fetch, consume: q.consume };
    expect(await handleSocialRequest({ action: 'search', platform: 'YouTube', query: '!' }, deps)).toEqual({
      status: 400,
      body: { error: 'invalid' },
    });
    expect(await handleSocialRequest({ action: 'read', platform: 'YouTube', id: ID_A, since: '2026-12-01', until: '2026-11-01' }, deps)).toEqual({
      status: 400,
      body: { error: 'invalid' },
    });
    expect(await handleSocialRequest({ action: 'read', platform: 'YouTube', id: 'abc', since: '2026-11-01', until: '2026-11-30' }, deps)).toEqual({
      status: 400,
      body: { error: 'invalid' },
    });
    expect(q.used).toEqual([]);
    expect(api.calls).toEqual([]);
  });

  it('lecture : profil et vidéos ; erreurs de Google traduites en statut', async () => {
    const q = quotas();
    const api = fakeYoutube({
      channels: { items: [channel(ID_A)] },
      playlistItems: playlistPage([['vid00000001', '2026-11-10T10:00:00Z']]),
      videos: { items: [video('vid00000001', '2026-11-10T10:00:00Z')] },
    });
    const ok = await handleSocialRequest(
      { action: 'read', platform: 'YouTube', id: ID_A, since: '2026-11-01', until: '2026-11-30' },
      { apiKey: 'k', fetch: api.fetch, consume: q.consume, now: () => new Date('2026-12-02T00:00:00Z') },
    );
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ profile: { id: ID_A }, videos: [{ id: 'vid00000001', likes: 25 }], complete: true });
    expect(q.used).toEqual(['youtube_read:user', 'youtube_read:global']);

    const quota = fakeYoutube({ channels: { status: 403, body: { error: { errors: [{ reason: 'quotaExceeded' }] } } } });
    expect(
      await handleSocialRequest(
        { action: 'read', platform: 'YouTube', id: ID_A, since: '2026-11-01', until: '2026-11-30' },
        { apiKey: 'k', fetch: quota.fetch, consume: q.consume },
      ),
    ).toEqual({ status: 429, body: { error: 'quota' } });
    const missing = fakeYoutube({ channels: { items: [] } });
    expect(
      await handleSocialRequest(
        { action: 'read', platform: 'YouTube', id: ID_A, since: '2026-11-01', until: '2026-11-30' },
        { apiKey: 'k', fetch: missing.fetch, consume: q.consume },
      ),
    ).toEqual({ status: 404, body: { error: 'not_found' } });
  });
});
