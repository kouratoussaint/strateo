import { describe, expect, it } from 'vitest';
import {
  cleanText,
  countOf,
  durationSeconds,
  parseChannelQuery,
  parsePeriod,
  readChannel,
  searchChannels,
  SocialError,
  YOUTUBE_LIMITS,
} from '../../../../supabase/functions/_shared/social/youtube.ts';
import { channel, fakeYoutube, ID_A, ID_B, playlistPage, video } from './helpers.ts';

const KEY = 'cle-test';

describe('saisie de la personne', () => {
  it('adresse, identifiant, nom exact (@) ou texte libre', () => {
    expect(parseChannelQuery(`https://www.youtube.com/channel/${ID_A}`)).toEqual({ kind: 'id', id: ID_A });
    expect(parseChannelQuery('youtube.com/@MaisonLysa/videos')).toEqual({ kind: 'handle', handle: 'MaisonLysa' });
    expect(parseChannelQuery('https://m.youtube.com/@maison.lysa')).toEqual({ kind: 'handle', handle: 'maison.lysa' });
    expect(parseChannelQuery(ID_A)).toEqual({ kind: 'id', id: ID_A });
    expect(parseChannelQuery('  @MaisonLysa ')).toEqual({ kind: 'handle', handle: 'MaisonLysa' });
    expect(parseChannelQuery('Maison Lysa Ouaga')).toEqual({ kind: 'text', text: 'Maison Lysa Ouaga' });
  });

  it('refus : vide, trop court ou trop long, autre site, adresse ou nom invalides, ponctuation seule', () => {
    for (const q of [
      '',
      ' a ',
      'x'.repeat(101),
      'https://evil.example/@lysa',
      'https://www.youtube.com/watch?v=abc',
      '@a',
      '@nom avec espace',
      '!!!',
    ]) {
      expect(parseChannelQuery(q), q).toBeNull();
    }
  });

  it('période : dates réelles, dans l’ordre, 400 jours au plus', () => {
    expect(parsePeriod('2026-11-01', '2026-11-30')).toEqual({
      sinceMs: Date.parse('2026-11-01T00:00:00Z'),
      untilMs: Date.parse('2026-11-30T00:00:00Z'),
    });
    for (const [a, b] of [
      ['2026-11-30', '2026-11-01'],
      ['2026-02-30', '2026-03-01'],
      ['2025-01-01', '2026-12-01'],
      ['01/11/2026', '2026-11-30'],
    ]) {
      expect(parsePeriod(a, b), `${a} → ${b}`).toBeNull();
    }
    expect(parsePeriod(1, '2026-11-30')).toBeNull();
  });
});

describe('nettoyage des données externes (jamais des instructions, jamais 0 inventé)', () => {
  it('texte : contrôles, orientation et espaces invisibles retirés, borné', () => {
    expect(cleanText(' Bonjour\u0000‮ monde\r\nsuite ', 100)).toBe('Bonjour monde\nsuite');
    expect(cleanText('abcdef', 3)).toBe('abc');
    expect(cleanText(42, 10)).toBe('');
  });

  it('nombres : texte d’entiers seulement, sinon null', () => {
    expect(countOf('1234')).toBe(1234);
    expect(countOf('0')).toBe(0);
    for (const v of [undefined, null, 12, '-3', '1.5', '', '9'.repeat(16)]) expect(countOf(v)).toBeNull();
  });

  it('durées ISO 8601', () => {
    expect(durationSeconds('PT1H2M3S')).toBe(3723);
    expect(durationSeconds('PT45S')).toBe(45);
    expect(durationSeconds('P1DT1M')).toBe(86460);
    for (const v of ['P', 'PT', '1:02', 3]) expect(durationSeconds(v)).toBeNull();
  });
});

describe('recherche de chaînes', () => {
  it('texte libre : recherche (quota dédié) puis détails, ordre de pertinence conservé, nombres masqués = null', async () => {
    const api = fakeYoutube({
      search: { items: [{ id: { channelId: ID_B } }, { id: { channelId: ID_A } }, { id: { videoId: 'x' } }] },
      channels: {
        items: [channel(ID_A, { title: 'Maison Lysa', customUrl: '@maisonlysa' }), channel(ID_B, { title: 'Lysa Couture', hidden: true })],
      },
    });
    const { results, searched } = await searchChannels({ kind: 'text', text: 'lysa' }, KEY, api.fetch);
    expect(searched).toBe(true);
    expect(results.map((r) => [r.id, r.name, r.handle, r.subscribers, r.videos])).toEqual([
      [ID_B, 'Lysa Couture', null, null, 12],
      [ID_A, 'Maison Lysa', '@maisonlysa', 1500, 12],
    ]);
    expect(api.paths()).toEqual(['search', 'channels']);
    const search = new URL(api.calls[0] as string);
    expect(search.searchParams.get('type')).toBe('channel');
    expect(search.searchParams.get('q')).toBe('lysa');
    expect(search.searchParams.get('key')).toBe(KEY);
    expect(new URL(api.calls[1] as string).searchParams.get('id')).toBe(`${ID_B},${ID_A}`);
  });

  it('nom exact ou identifiant : simple lecture, sans recherche', async () => {
    const api = fakeYoutube({ channels: { items: [channel(ID_A)] } });
    const byHandle = await searchChannels({ kind: 'handle', handle: 'maisonlysa' }, KEY, api.fetch);
    expect(byHandle.searched).toBe(false);
    expect(byHandle.results.map((r) => r.id)).toEqual([ID_A]);
    expect(new URL(api.calls[0] as string).searchParams.get('forHandle')).toBe('@maisonlysa');
    await searchChannels({ kind: 'id', id: ID_A }, KEY, api.fetch);
    expect(new URL(api.calls[1] as string).searchParams.get('id')).toBe(ID_A);
    expect(api.paths()).toEqual(['channels', 'channels']);
  });

  it('aucun résultat : liste vide sans second appel', async () => {
    const api = fakeYoutube({ search: { items: [] } });
    expect((await searchChannels({ kind: 'text', text: 'inconnue' }, KEY, api.fetch)).results).toEqual([]);
    expect(api.paths()).toEqual(['search']);
  });

  it('erreurs de Google traduites : quota, clé refusée, réseau, réponse illisible, 404', async () => {
    const cases: [Parameters<typeof fakeYoutube>[0], string][] = [
      [{ search: { status: 403, body: { error: { errors: [{ reason: 'quotaExceeded' }] } } } }, 'quota'],
      [{ search: { status: 400, body: { error: { errors: [{ reason: 'keyInvalid' }] } } } }, 'unavailable'],
      [{ search: { status: 403, body: { error: { errors: [{ reason: 'accessNotConfigured' }] } } } }, 'unavailable'],
      [{ search: { throws: true } }, 'upstream'],
      [{ search: { status: 200, raw: '<html>' } }, 'upstream'],
      [{ search: { status: 500, body: {} } }, 'upstream'],
      [{ search: { status: 404, body: {} } }, 'not_found'],
    ];
    for (const [routes, kind] of cases) {
      const api = fakeYoutube(routes);
      await expect(searchChannels({ kind: 'text', text: 'lysa' }, KEY, api.fetch)).rejects.toEqual(new SocialError(kind as SocialError['kind']));
    }
  });
});

describe('lecture d’une chaîne', () => {
  const period = { sinceMs: Date.parse('2026-11-01T00:00:00Z'), untilMs: Date.parse('2026-11-30T00:00:00Z') };
  const now = () => new Date('2026-12-02T10:00:00Z');

  it('profil, vidéos de la période (marge d’un jour), arrêt dès la première vidéo antérieure, liste complète', async () => {
    const api = fakeYoutube({
      channels: {
        items: [channel(ID_A, { title: 'Maison Lysa', customUrl: '@maisonlysa', keywords: 'pagne "wax ouaga" mode', banner: true, country: 'BF' })],
      },
      playlistItems: [
        playlistPage(
          [
            ['vid00000001', '2026-12-01T20:00:00Z'],
            ['vid00000002', '2026-11-20T09:00:00Z'],
            ['vid00000003', '2026-11-01T06:00:00Z'],
            ['vid00000004', '2026-10-31T23:30:00Z'],
            ['vid00000005', '2026-10-20T10:00:00Z'],
          ],
          'page2',
        ),
      ],
      videos: {
        items: [
          video('vid00000001', '2026-12-01T20:00:00Z', { likes: null }),
          video('vid00000002', '2026-11-20T09:00:00Z'),
          video('vid00000003', '2026-11-01T06:00:00Z', { comments: null }),
          video('vid00000004', '2026-10-31T23:30:00Z'),
        ],
      },
    });
    const read = await readChannel(ID_A, period, KEY, api.fetch, now);
    expect(read.profile).toMatchObject({
      id: ID_A,
      name: 'Maison Lysa',
      handle: '@maisonlysa',
      url: 'https://www.youtube.com/@maisonlysa',
      country: 'BF',
      subscribers: 1500,
      videos: 12,
      views: 90000,
      keywords: ['pagne', 'wax ouaga', 'mode'],
      bannerPresent: true,
    });
    expect(read.videos.map((v) => v.id)).toEqual(['vid00000001', 'vid00000002', 'vid00000003', 'vid00000004']);
    expect(read.videos[0]).toMatchObject({
      likes: null,
      views: 300,
      comments: 4,
      durationSeconds: 95,
      url: 'https://www.youtube.com/watch?v=vid00000001',
    });
    expect(read.videos[2]?.comments).toBeNull();
    expect(read.complete).toBe(true);
    expect(read.fetchedAt).toBe('2026-12-02T10:00:00.000Z');
    // Une seule page parcourue : la page suivante n'est pas demandée.
    expect(api.paths()).toEqual(['channels', 'playlistItems', 'videos']);
  });

  it('limite de pages atteinte avant le début de la période : lecture signalée incomplète', async () => {
    const pages = Array.from({ length: YOUTUBE_LIMITS.maxPages }, (_, p) =>
      playlistPage(
        Array.from(
          { length: 3 },
          (_, i) => [`vid${String(p * 3 + i).padStart(8, '0')}`, `2026-11-${String(28 - p * 3 - i).padStart(2, '0')}T12:00:00Z`] as [string, string],
        ),
        `page${p + 2}`,
      ),
    );
    const api = fakeYoutube({ channels: { items: [channel(ID_A)] }, playlistItems: pages, videos: { items: [] } });
    const read = await readChannel(ID_A, period, KEY, api.fetch, now);
    expect(read.complete).toBe(false);
    expect(api.paths().filter((p) => p === 'playlistItems')).toHaveLength(YOUTUBE_LIMITS.maxPages);
  });

  it('chaîne sans vidéo (liste introuvable) et bannière absente', async () => {
    const api = fakeYoutube({ channels: { items: [channel(ID_A, { banner: false })] }, playlistItems: [{ status: 404, body: {} }] });
    const read = await readChannel(ID_A, period, KEY, api.fetch, now);
    expect(read.videos).toEqual([]);
    expect(read.complete).toBe(true);
    expect(read.profile.bannerPresent).toBe(false);
  });

  it('chaîne inexistante ou identifiant invalide', async () => {
    const api = fakeYoutube({ channels: { items: [] } });
    await expect(readChannel(ID_A, period, KEY, api.fetch, now)).rejects.toEqual(new SocialError('not_found'));
    await expect(readChannel('pas-un-id', period, KEY, api.fetch, now)).rejects.toEqual(new SocialError('invalid'));
  });
});
