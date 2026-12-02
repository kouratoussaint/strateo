import { describe, expect, it } from 'vitest';
import type { SocialRead } from '../data/social-search';
import { editedAccount, editedPosts, editedProfile, emptyDraft, toAuditData, validateDraft } from './draft';
import { applySocialRead } from './social-import';
import { zonedFromUtcMs } from './time';

const base = () => ({ ...emptyDraft({ type: 'full', platform: '', periodStart: '2026-11-01', periodEnd: '2026-11-30' }), attested: true });

function read(overrides: Partial<SocialRead['profile']> = {}, videos: SocialRead['videos'] = []): SocialRead {
  return {
    profile: {
      id: 'UCaaaaaaaaaaaaaaaaaaaaaa',
      name: 'Maison Lysa',
      handle: '@maisonlysa',
      description: 'Pagnes et tenues sur mesure. Commandez sur WhatsApp.',
      subscribers: 1500,
      videos: 12,
      url: 'https://www.youtube.com/@maisonlysa',
      bannerPresent: true,
      ...overrides,
    },
    videos,
    complete: true,
    fetchedAt: '2026-11-30T10:00:00.000Z',
  };
}

const video = (id: string, publishedAt: string, o: { likes?: number | null; comments?: number | null } = {}) => ({
  id,
  publishedAt,
  title: `Titre ${id}`,
  description: 'Nouvelle collection #wax',
  likes: o.likes === undefined ? 25 : o.likes,
  comments: o.comments === undefined ? 4 : o.comments,
  views: 300,
});

describe('heure locale d’un instant UTC (parité Dart)', () => {
  it('Ouagadougou, Paris en hiver et en été', () => {
    expect(zonedFromUtcMs(Date.UTC(2026, 10, 15, 18, 30), 'Africa/Ouagadougou')).toEqual({ date: '2026-11-15', time: '18:30' });
    expect(zonedFromUtcMs(Date.UTC(2026, 10, 30, 23, 30), 'Europe/Paris')).toEqual({ date: '2026-12-01', time: '00:30' });
    expect(zonedFromUtcMs(Date.UTC(2026, 6, 1, 10, 0), 'Europe/Paris')).toEqual({ date: '2026-07-01', time: '12:00' });
  });
});

describe('données lues par l’API officielle versées dans la saisie (ADR-0048)', () => {
  it('profil, abonnés, vidéos de la période dans le fuseau de l’espace, source « API »', () => {
    const { draft, summary } = applySocialRead(
      base(),
      read({}, [
        video('vid00000001', '2026-11-30T23:30:00.000Z'),
        video('vid00000002', '2026-11-20T09:00:00.000Z', { likes: null }),
        video('vid00000003', '2026-10-31T23:30:00.000Z', { comments: null }),
      ]),
      'Europe/Paris',
    );
    expect(draft.platform).toBe('YouTube');
    expect(draft.profile).toMatchObject({ enabled: true, source: 'api' });
    expect(draft.profile.text.name).toEqual({ value: 'Maison Lysa', absent: false });
    expect(draft.profile.text.bio.value).toBe('Pagnes et tenues sur mesure. Commandez sur WhatsApp.');
    expect(draft.profile.text.links).toEqual({ value: '', absent: false });
    expect(draft.profile.flags.coverPresent).toBe('yes');
    expect(draft.profile.flags.photoPresent).toBe('unknown');
    expect(draft.account).toMatchObject({ enabled: true, source: 'api', followersEnd: '1500', followersStart: '', reach: '' });
    // 30/11 23:30 UTC = 1er décembre à Paris (hors période) ; 31/10 23:30 UTC = 1er novembre (dans la période).
    expect(draft.posts.items.map((p) => [p.key, p.date, p.time, p.format, p.reactions, p.comments, p.shares, p.reach])).toEqual([
      ['yt-vid00000003', '2026-11-01', '00:30', 'video', '25', '', '', ''],
      ['yt-vid00000002', '2026-11-20', '10:00', 'video', '', '4', '', ''],
    ]);
    expect(draft.posts.items[0]?.caption).toBe('Titre vid00000003\n\nNouvelle collection #wax');
    expect(draft.posts).toMatchObject({ enabled: true, source: 'api', complete: true });
    expect(summary).toEqual({ name: 'Maison Lysa', videosInPeriod: 2, complete: true, subscribersHidden: false, subscribersOutdated: false });
  });

  it('abonnés masqués ou période terminée : N/D ; description vide : absence constatée ; aucune vidéo', () => {
    const hidden = applySocialRead(base(), read({ subscribers: null, description: '', bannerPresent: null }), 'Africa/Ouagadougou');
    expect(hidden.draft.account.enabled).toBe(false);
    expect(hidden.draft.profile.text.bio).toEqual({ value: '', absent: true });
    expect(hidden.draft.profile.flags.coverPresent).toBe('unknown');
    expect(hidden.draft.posts.enabled).toBe(false);
    expect(hidden.summary).toMatchObject({ subscribersHidden: true, videosInPeriod: 0 });

    const past = applySocialRead({ ...base(), periodStart: '2026-09-01', periodEnd: '2026-09-30' }, read(), 'Africa/Ouagadougou');
    expect(past.draft.account.enabled).toBe(false);
    expect(past.summary.subscribersOutdated).toBe(true);
  });

  it('sources enregistrées : preuve « API » (fiabilité 1), provenance, puis « saisie » après modification', () => {
    const { draft } = applySocialRead(base(), read({}, [video('vid00000002', '2026-11-20T09:00:00.000Z')]), 'Africa/Ouagadougou');
    expect(validateDraft(draft)).toEqual([]);
    let n = 0;
    const { sources } = toAuditData(draft, {
      sector: null,
      timezone: 'Africa/Ouagadougou',
      newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
      nowIso: '2026-11-30T12:00:00Z',
    });
    const bySource = sources.map((s) => [s.kind, s.evidenceSource]);
    expect(bySource).toEqual([
      ['api', 'api'],
      ['api', 'api'],
      ['api', 'api'],
    ]);
    expect(sources[0]?.provenance).toMatch(
      /^Profil YouTube relevé le 2026-11-30 \(API officielle ; profil lu par l’API officielle YouTube le 2026-11-30 \(chaîne « Maison Lysa », @maisonlysa\)\)$/,
    );
    expect(sources[2]?.provenance).toMatch(/^1 publication\(s\) YouTube, liste complète de la période \(vidéos lues par l’API officielle YouTube/);

    expect(editedProfile(draft.profile)).toMatchObject({ source: 'manual_entry', importLabel: expect.stringMatching(/, puis modifié à la saisie$/) });
    expect(editedAccount(draft.account)).toMatchObject({ source: 'manual_entry' });
    expect(editedPosts(draft.posts)).toMatchObject({ source: 'manual_entry' });
    const manual = base();
    expect(editedProfile(manual.profile)).toBe(manual.profile);
  });
});
