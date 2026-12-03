import 'package:flutter_test/flutter_test.dart';
import 'package:strateo_analytics_engine/strateo_analytics_engine.dart' as an;
import 'package:strateo_app/audit/draft.dart';
import 'package:strateo_app/audit/social_import.dart';
import 'package:strateo_app/audit/time.dart';
import 'package:strateo_app/data/social.dart';
import 'package:strateo_app/data/social_search.dart';
import 'package:strateo_app/features/audits/profile_search.dart' show groupedFr;
import 'package:strateo_score_engine/strateo_score_engine.dart' as sc;
import 'package:supabase_flutter/supabase_flutter.dart' as sb;

const _id = 'UCaaaaaaaaaaaaaaaaaaaaaa';

AuditDraft base({String start = '2026-11-01', String end = '2026-11-30'}) =>
    AuditDraft(type: 'full', platform: null, periodStart: start, periodEnd: end)..attested = true;

SocialVideo video(String id, String at, {int? likes = 25, int? comments = 4}) => SocialVideo(
  id: id,
  publishedAt: at,
  title: 'Titre $id',
  description: 'Nouvelle collection #wax',
  likes: likes,
  comments: comments,
  views: 300,
);

SocialRead read({
  int? subscribers = 1500,
  String description = 'Pagnes et tenues sur mesure. Commandez sur WhatsApp.',
  bool? banner = true,
  List<SocialVideo> videos = const [],
}) => SocialRead(
  profile: SocialChannel(
    id: _id,
    name: 'Maison Lysa',
    handle: '@maisonlysa',
    description: description,
    subscribers: subscribers,
    videos: 12,
  ),
  url: 'https://www.youtube.com/@maisonlysa',
  bannerPresent: banner,
  videos: videos,
  complete: true,
  fetchedAt: '2026-11-30T10:00:00.000Z',
);

/// Mêmes cas que src/audit/social-import.test.ts et src/data/social-search.test.ts (Web), ADR-0048.
void main() {
  test('heure locale d’un instant UTC : Ouagadougou, Paris en hiver et en été', () {
    expect(zonedFromUtcMs(DateTime.utc(2026, 11, 15, 18, 30).millisecondsSinceEpoch, 'Africa/Ouagadougou'), (
      date: '2026-11-15',
      time: '18:30',
    ));
    expect(zonedFromUtcMs(DateTime.utc(2026, 11, 30, 23, 30).millisecondsSinceEpoch, 'Europe/Paris'), (
      date: '2026-12-01',
      time: '00:30',
    ));
    expect(zonedFromUtcMs(DateTime.utc(2026, 7, 1, 10).millisecondsSinceEpoch, 'Europe/Paris'), (
      date: '2026-07-01',
      time: '12:00',
    ));
  });

  test('milliers groupés comme le Web', () {
    expect(groupedFr(1500), '1 500');
    expect(groupedFr(12), '12');
    expect(groupedFr(1234567), '1 234 567');
  });

  group('données lues par l’API officielle versées dans la saisie', () {
    test('profil, abonnés, vidéos de la période dans le fuseau de l’espace, source « API »', () {
      final d = base();
      final summary = applySocialRead(
        d,
        read(
          videos: [
            video('vid00000001', '2026-11-30T23:30:00.000Z'),
            video('vid00000002', '2026-11-20T09:00:00.000Z', likes: null),
            video('vid00000003', '2026-10-31T23:30:00.000Z', comments: null),
          ],
        ),
        'Europe/Paris',
      );
      expect(d.platform, Platform.youtube);
      expect(d.profileSource, sc.EvidenceSource.api);
      expect(d.profileText['name']!.value, 'Maison Lysa');
      expect(d.profileText['bio']!.value, 'Pagnes et tenues sur mesure. Commandez sur WhatsApp.');
      expect((d.profileText['links']!.value, d.profileText['links']!.absent), ('', false));
      expect(d.profileFlagValues['coverPresent'], TriState.yes);
      expect(d.profileFlagValues['photoPresent'], TriState.unknown);
      expect(
        (d.accountEnabled, d.accountSource, d.followersEnd, d.followersStart, d.accountReach),
        (true, sc.EvidenceSource.api, '1500', '', ''),
      );
      expect(
        [
          for (final p in d.posts) [p.key, p.date, p.time, p.format, p.reactions, p.comments, p.shares, p.reach],
        ],
        [
          ['yt-vid00000003', '2026-11-01', '00:30', an.PostFormat.video, '25', '', '', ''],
          ['yt-vid00000002', '2026-11-20', '10:00', an.PostFormat.video, '', '4', '', ''],
        ],
      );
      expect(d.posts.first.caption, 'Titre vid00000003\n\nNouvelle collection #wax');
      expect((d.postsEnabled, d.postsSource, d.postsComplete), (true, sc.EvidenceSource.api, true));
      expect(summary, (
        platform: Platform.youtube,
        name: 'Maison Lysa',
        postsInPeriod: 2,
        viewers: false,
        complete: true,
        subscribersHidden: false,
        subscribersOutdated: false,
      ));
    });

    test('abonnés masqués ou période terminée : N/D ; description vide : absence constatée ; aucune vidéo', () {
      final hidden = base();
      final s = applySocialRead(hidden, read(subscribers: null, description: '', banner: null), 'Africa/Ouagadougou');
      expect(hidden.accountEnabled, isFalse);
      expect((hidden.profileText['bio']!.value, hidden.profileText['bio']!.absent), ('', true));
      expect(hidden.profileFlagValues['coverPresent'], TriState.unknown);
      expect(hidden.postsEnabled, isFalse);
      expect((s.subscribersHidden, s.postsInPeriod), (true, 0));

      final past = base(start: '2026-09-01', end: '2026-09-30');
      expect(applySocialRead(past, read(), 'Africa/Ouagadougou').subscribersOutdated, isTrue);
      expect(past.accountEnabled, isFalse);
    });

    test('sources enregistrées : preuve « API », provenance, puis « saisie » après modification', () {
      final d = base();
      applySocialRead(d, read(videos: [video('vid00000002', '2026-11-20T09:00:00.000Z')]), 'Africa/Ouagadougou');
      expect(validateDraft(d), isEmpty);
      var n = 0;
      final built = toAuditData(
        d,
        AuditContext(
          sector: null,
          timezone: 'Africa/Ouagadougou',
          newId: () => '00000000-0000-4000-8000-${(++n).toString().padLeft(12, '0')}',
          nowIso: '2026-11-30T12:00:00Z',
        ),
      );
      expect(
        [for (final s in built.sources) (s.kind, s.evidenceSource)],
        [('api', sc.EvidenceSource.api), ('api', sc.EvidenceSource.api), ('api', sc.EvidenceSource.api)],
      );
      expect(
        built.sources.first.provenance,
        'Profil YouTube relevé le 2026-11-30 (API officielle ; profil lu par l’API officielle YouTube le 2026-11-30 '
        '(chaîne « Maison Lysa », @maisonlysa))',
      );
      expect(
        built.sources[2].provenance,
        startsWith('1 publication(s) YouTube, liste complète de la période (vidéos lues par l’API officielle YouTube'),
      );
      d
        ..markProfileEdited()
        ..markAccountEdited()
        ..markPostsEdited();
      expect(
        (d.profileSource, d.accountSource, d.postsSource),
        (sc.EvidenceSource.manualEntry, sc.EvidenceSource.manualEntry, sc.EvidenceSource.manualEntry),
      );
      expect(d.profileImportLabel, endsWith(', puis modifié à la saisie'));
    });
  });

  group('réponses de social-search revérifiées', () {
    test('résultats : identifiants et @noms valides seulement, nombres entiers positifs sinon N/D', () {
      final r = parseSocialResults({
        'results': [
          {
            'id': _id,
            'name': 'Maison Lysa',
            'handle': '@maisonlysa',
            'description': 'x',
            'subscribers': 1500,
            'videos': 12,
          },
          {'id': 'pas-un-id', 'name': 'X'},
          {'id': 'UCbbbbbbbbbbbbbbbbbbbbbb', 'name': '', 'handle': 'sans-arobase', 'subscribers': -1, 'videos': 1.5},
        ],
      })!;
      expect(
        [for (final c in r) (c.id, c.name, c.handle, c.subscribers, c.videos)],
        [
          (_id, 'Maison Lysa', '@maisonlysa', 1500, 12),
          ('UCbbbbbbbbbbbbbbbbbbbbbb', 'UCbbbbbbbbbbbbbbbbbbbbbb', null, null, null),
        ],
      );
      expect(parseSocialResults(const {}), isNull);
    });

    test('lecture : forme vérifiée, vidéos sans date écartées', () {
      final ok = parseSocialRead({
        'profile': {
          'id': _id,
          'name': 'Maison Lysa',
          'url': 'https://www.youtube.com/@maisonlysa',
          'bannerPresent': false,
        },
        'videos': [
          {'id': 'vid00000001', 'publishedAt': '2026-11-20T09:00:00.000Z', 'title': 'A', 'likes': 3},
          {'id': 'vid00000002', 'publishedAt': 'hier'},
        ],
        'complete': false,
        'fetchedAt': '2026-11-30T10:00:00.000Z',
      })!;
      expect((ok.bannerPresent, ok.profile.subscribers, ok.complete), (false, null, false));
      expect([for (final v in ok.videos) (v.id, v.likes, v.comments, v.description)], [('vid00000001', 3, null, '')]);
      expect(
        parseSocialRead({
          'profile': {'id': _id},
          'videos': [],
          'complete': true,
        }),
        isNull,
      );
    });

    test('dépôt : corps exacts envoyés, réseau non pris en charge refusé sans appel', () async {
      final bodies = <Map<String, Object?>>[];
      final repo = SupabaseSocialSearchRepository.withInvoke((body) async {
        bodies.add(body);
        return {
          'results': [
            {'id': _id, 'name': 'Maison Lysa'},
          ],
        };
      });
      expect([for (final c in await repo.search(Platform.youtube, 'lysa')) c.id], [_id]);
      await expectLater(
        repo.read(Platform.youtube, _id, '2026-11-01', '2026-11-30'),
        throwsA(isA<SocialSearchError>()),
      );
      expect(bodies, [
        {'action': 'search', 'platform': 'YouTube', 'query': 'lysa'},
        {'action': 'read', 'platform': 'YouTube', 'id': _id, 'since': '2026-11-01', 'until': '2026-11-30'},
      ]);
      await expectLater(
        repo.search(Platform.instagram, 'lysa'),
        throwsA(isA<SocialSearchError>().having((e) => e.kind, 'kind', SocialSearchErrorKind.unavailable)),
      );
      expect(bodies, hasLength(2));
    });

    test('erreurs : motif du serveur, session expirée, fonction absente, réseau, réponse inattendue', () async {
      final cases = <(Object, SocialSearchErrorKind)>[
        (const sb.FunctionException(status: 429, details: {'error': 'quota'}), SocialSearchErrorKind.quota),
        (const sb.FunctionException(status: 503, details: {'error': 'unavailable'}), SocialSearchErrorKind.unavailable),
        (const sb.FunctionException(status: 404, details: {'error': 'not_found'}), SocialSearchErrorKind.notFound),
        (const sb.FunctionException(status: 401, details: {'error': 'auth'}), SocialSearchErrorKind.auth),
        (const sb.FunctionException(status: 401, details: {'msg': 'Invalid JWT'}), SocialSearchErrorKind.auth),
        (const sb.FunctionException(status: 401, details: {'error': 'expired'}), SocialSearchErrorKind.expired),
        (const sb.FunctionException(status: 403, details: {'error': 'forbidden'}), SocialSearchErrorKind.forbidden),
        (const sb.FunctionException(status: 409, details: {'error': 'pending'}), SocialSearchErrorKind.pending),
        (const sb.FunctionException(status: 404, details: 'Function not found'), SocialSearchErrorKind.unavailable),
        (const sb.FunctionException(status: 500, details: {'error': 'inconnue'}), SocialSearchErrorKind.upstream),
        (const sb.FunctionsFetchException(details: 'hors ligne'), SocialSearchErrorKind.network),
        (const sb.FunctionsRelayException(status: 502), SocialSearchErrorKind.upstream),
        (StateError('panne'), SocialSearchErrorKind.network),
      ];
      for (final (error, kind) in cases) {
        final repo = SupabaseSocialSearchRepository.withInvoke((_) async => throw error);
        await expectLater(
          repo.search(Platform.youtube, 'lysa'),
          throwsA(isA<SocialSearchError>().having((e) => e.kind, 'kind', kind)),
          reason: '$error',
        );
      }
      final odd = SupabaseSocialSearchRepository.withInvoke((_) async => {'inattendu': true});
      await expectLater(
        odd.search(Platform.youtube, 'lysa'),
        throwsA(isA<SocialSearchError>().having((e) => e.kind, 'kind', SocialSearchErrorKind.upstream)),
      );
    });
  });

  group('Facebook (ADR-0056)', () {
    const page = '102938475610293';
    Map<String, Object?> body({bool insights = true}) => {
      'profile': {
        'id': page,
        'name': 'Maison Lysa',
        'username': 'maisonlysa',
        'category': 'Boutique',
        'about': '  Pagnes sur mesure.  ',
        'followers': 2450,
        'url': 'https://www.facebook.com/maisonlysa',
        'website': 'https://lysa.example',
        'coverPresent': true,
        'picturePresent': false,
      },
      'posts': [
        {
          'id': '${page}_100001',
          'publishedAt': '2026-11-20T09:30:00.000Z',
          'message': 'Nouvelle collection',
          'format': 'photo',
          'reactions': 41,
          'comments': 5,
          'shares': 2,
          'viewers': 812,
        },
        {'id': '${page}_100002', 'publishedAt': '2026-11-05T18:00:00.000Z', 'format': '<script>', 'reactions': -1},
        {'id': 'mauvais', 'publishedAt': '2026-11-05T18:00:00.000Z'},
        {'id': '${page}_100003', 'publishedAt': '2026-10-31T10:00:00.000Z', 'format': 'video'},
      ],
      'complete': true,
      'insights': insights,
      'fetchedAt': '2026-11-30T10:00:00.000Z',
    };

    test('Pages : identifiants numériques seulement, jamais de jeton, abonnés invalides → N/D', () {
      final pages = parseFacebookPages({
        'results': [
          {'id': page, 'name': 'Maison Lysa', 'username': 'maisonlysa', 'followers': 2450, 'access_token': 'secret'},
          {'id': 'pas-un-id', 'name': 'X'},
          {'id': '998877665544', 'name': '', 'username': 'a b', 'followers': -1},
        ],
      })!;
      expect(
        [for (final p in pages) (p.id, p.name, p.username, p.followers)],
        [(page, 'Maison Lysa', 'maisonlysa', 2450), ('998877665544', '998877665544', null, null)],
      );
      expect(parseFacebookPages({}), isNull);
    });

    test('lecture : vues ignorées sans statistiques de la Page, formats et adresses vérifiés', () {
      final r = parseFacebookRead({
        ...body(insights: false),
        'profile': {'id': page, 'name': 'Maison Lysa', 'url': 'https://evil.example', 'coverPresent': 'oui'},
      })!;
      expect(r.url, 'https://www.facebook.com/$page');
      expect(r.coverPresent, isNull);
      expect(
        [for (final p in r.posts) (p.id, p.format, p.viewers, p.reactions)],
        [
          ('${page}_100001', FacebookFormat.photo, null, 41),
          ('${page}_100002', null, null, null),
          ('${page}_100003', FacebookFormat.video, null, null),
        ],
      );
      expect(parseFacebookRead({...body(), 'insights': null}), isNull);
    });

    test(
      'versée dans la saisie : profil, abonnés, publications de la période, vues uniques à la place de la portée',
      () {
        final d = base();
        final s = applyFacebookRead(d, parseFacebookRead(body())!, 'Africa/Ouagadougou');
        expect(d.platform, Platform.facebook);
        expect(d.profileText['name']!.value, 'Maison Lysa');
        expect(d.profileText['bio']!.value, 'Pagnes sur mesure.');
        expect((d.profileText['category']!.value, d.profileText['links']!.value), ('Boutique', 'https://lysa.example'));
        expect((d.profileFlagValues['coverPresent'], d.profileFlagValues['photoPresent']), (TriState.yes, TriState.no));
        expect((d.accountEnabled, d.followersEnd, d.accountSource), (true, '2450', sc.EvidenceSource.api));
        expect(
          [
            for (final p in d.posts) [p.key, p.date, p.time, p.format, p.reactions, p.comments, p.shares, p.reach],
          ],
          [
            ['fb-${page}_100002', '2026-11-05', '18:00', an.PostFormat.other, '', '', '', ''],
            ['fb-${page}_100001', '2026-11-20', '09:30', an.PostFormat.image, '41', '5', '2', '812'],
          ],
        );
        expect(
          d.postsImportLabel,
          startsWith('publications et vues uniques (Meta) lues par l’API officielle de Facebook'),
        );
        expect(d.profileImportLabel, contains('Page « Maison Lysa », @maisonlysa, Page connectée'));
        expect(s, (
          platform: Platform.facebook,
          name: 'Maison Lysa',
          postsInPeriod: 2,
          viewers: true,
          complete: true,
          subscribersHidden: false,
          subscribersOutdated: false,
        ));

        // Données publiques : aucune vue reprise (N/D, jamais 0) ; période terminée : abonnés non repris.
        final pub = base(start: '2026-11-01', end: '2026-11-25');
        final t = applyFacebookRead(pub, parseFacebookRead(body(insights: false))!, 'Africa/Ouagadougou');
        expect(pub.posts.map((p) => p.reach), everyElement(''));
        expect((t.viewers, t.subscribersOutdated, pub.accountEnabled), (false, true, false));
        expect(pub.postsImportLabel, startsWith('publications lues'));
      },
    );

    test('dépôt : corps exacts, adresse de Facebook vérifiée, YouTube et Facebook séparés', () async {
      final bodies = <Map<String, Object?>>[];
      Object? answer;
      final repo = SupabaseSocialSearchRepository.withInvoke((b) async {
        bodies.add(b);
        return answer;
      });
      answer = {'url': 'https://www.facebook.com/v27.0/dialog/oauth?x=1', 'connection': 'a' * 32};
      expect(await repo.facebook.connect(null), (
        url: 'https://www.facebook.com/v27.0/dialog/oauth?x=1',
        connection: 'a' * 32,
      ));
      answer = {'url': 'https://evil.example/login', 'connection': 'a' * 32};
      await expectLater(
        repo.facebook.connect('https://app.strateo.bf'),
        throwsA(isA<SocialSearchError>().having((e) => e.kind, 'kind', SocialSearchErrorKind.upstream)),
      );
      answer = body();
      expect((await repo.facebook.read(page, '2026-11-01', '2026-11-30', 'a' * 32)).posts, hasLength(3));
      expect((await repo.facebook.read(page, '2026-11-01', '2026-11-30', null)).insights, isTrue);
      expect(bodies, [
        {'action': 'connect', 'platform': 'Facebook'},
        {'action': 'connect', 'platform': 'Facebook', 'origin': 'https://app.strateo.bf'},
        {
          'action': 'read',
          'platform': 'Facebook',
          'id': page,
          'since': '2026-11-01',
          'until': '2026-11-30',
          'connection': 'a' * 32,
        },
        {'action': 'read', 'platform': 'Facebook', 'id': page, 'since': '2026-11-01', 'until': '2026-11-30'},
      ]);
      await expectLater(
        repo.search(Platform.facebook, 'lysa'),
        throwsA(isA<SocialSearchError>().having((e) => e.kind, 'kind', SocialSearchErrorKind.unavailable)),
      );
      expect(bodies, hasLength(4));
    });

    test('messages propres à Facebook', () {
      expect(SocialSearchErrorKind.invalid.messageFor(Platform.facebook), contains('adresse de la Page'));
      expect(SocialSearchErrorKind.invalid.messageFor(Platform.youtube), contains('au moins 2 caractères'));
      expect(SocialSearchErrorKind.quota.messageFor(Platform.facebook), contains('Limite de recherches'));
    });
  });
}
