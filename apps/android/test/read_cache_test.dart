import 'dart:convert';
import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:strateo_app/app/auth_controller.dart';
import 'package:strateo_app/app/services.dart';
import 'package:strateo_app/data/plans.dart';
import 'package:strateo_app/data/profiles.dart';
import 'package:strateo_app/data/workspace_detail.dart';
import 'package:strateo_app/data/workspaces.dart';
import 'package:strateo_app/offline/read_cache.dart';
import 'package:supabase_flutter/supabase_flutter.dart' as sb;

import 'support/fakes.dart';

const _network = DataError(DataErrorKind.network);

void main() {
  group('copie des lectures : règles', () {
    late DateTime now;
    setUp(() => now = DateTime.utc(2026, 12, 2, 10));

    Future<void> rules(ReadCache cache) async {
      await cache.put('u1', 'espaces', 'id, name', [
        {'id': 'w1', 'name': 'Maison Lysa'},
      ]);
      expect((await cache.get('u1', 'espaces', 'id, name'))?.data, [
        {'id': 'w1', 'name': 'Maison Lysa'},
      ]);
      // Autre compte, autre forme de requête : aucune copie.
      expect(await cache.get('u2', 'espaces', 'id, name'), isNull);
      expect(await cache.get('u1', 'espaces', 'id, name, type'), isNull);
      // Donnée vide (aucun plan) : copie présente, valeur nulle.
      await cache.put('u1', 'plan:a1', 'p', null);
      final empty = await cache.get('u1', 'plan:a1', 'p');
      expect(empty, isNotNull);
      expect(empty!.data, isNull);
      // Au-delà de 7 jours : ignorée.
      now = now.add(const Duration(days: 7, minutes: 1));
      expect(await cache.get('u1', 'espaces', 'id, name'), isNull);
      await cache.put('u1', 'audit:a1', 's', {'id': 'a1'});
      await cache.remove('u1', 'audit:a1');
      expect(await cache.get('u1', 'audit:a1', 's'), isNull);
      await cache.put('u1', 'audit:a2', 's', {'id': 'a2'});
      await cache.clear();
      expect(await cache.get('u1', 'audit:a2', 's'), isNull);
    }

    test('en mémoire', () => rules(MemoryReadCache(now: () => now)));

    test('fichier privé de l’application, plafond et fichier illisible', () async {
      final dir = await Directory.systemTemp.createTemp('strateo-cache');
      addTearDown(() => dir.delete(recursive: true));
      final cache = FileReadCache(directory: () async => dir, now: () => now);
      await rules(cache);

      for (var i = 0; i < readCacheMaxEntries + 5; i++) {
        now = now.add(const Duration(seconds: 1));
        await cache.put('u1', 'audit:$i', 's', {'i': i});
      }
      expect(await cache.get('u1', 'audit:0', 's'), isNull);
      expect((await cache.get('u1', 'audit:${readCacheMaxEntries + 4}', 's'))?.data, {'i': readCacheMaxEntries + 4});
      // Une nouvelle instance relit le fichier.
      final again = FileReadCache(directory: () async => dir, now: () => now);
      expect((await again.get('u1', 'audit:10', 's'))?.data, {'i': 10});

      File('${dir.path}/read_cache.json').writeAsStringSync('{pas du json');
      expect(await again.get('u1', 'audit:10', 's'), isNull);
      await again.put('u1', 'audit:x', 's', 1);
      expect((await again.get('u1', 'audit:x', 's'))?.data, 1);
    });
  });

  group('lecture réseau d’abord', () {
    Future<List<String>> read(ReadCache cache, Future<Object?> Function() fetch, {String? userId = 'u1'}) =>
        readThrough(
          cache,
          userId: userId,
          key: 'espaces',
          shape: 's',
          fetch: fetch,
          map: (raw) => [for (final r in rowsOf(raw)) r['name']! as String],
        );

    test('copie à chaque lecture réussie, relue seulement si le réseau manque', () async {
      final cache = MemoryReadCache();
      expect(
        await read(
          cache,
          () async => [
            {'name': 'Maison Lysa'},
          ],
        ),
        ['Maison Lysa'],
      );
      expect(await read(cache, () async => throw const SocketException('hors ligne')), ['Maison Lysa']);
      expect(await read(cache, () async => throw _network), ['Maison Lysa']);
      // Échec de connexion du client HTTP de Supabase (enveloppé) : même chose.
      expect(await read(cache, () async => throw http.ClientException('Failed host lookup')), ['Maison Lysa']);
      // Refus du serveur : jamais masqué par la copie.
      await expectLater(
        read(cache, () async => throw const sb.PostgrestException(message: 'x', code: '42501')),
        throwsA(isA<DataError>().having((e) => e.kind, 'kind', DataErrorKind.forbidden)),
      );
      // Sans compte, rien n'est copié ni relu.
      await expectLater(
        read(MemoryReadCache(), () async => throw _network),
        throwsA(isA<DataError>().having((e) => e.kind, 'kind', DataErrorKind.network)),
      );
      final noUser = MemoryReadCache();
      await read(
        noUser,
        () async => [
          {'name': 'x'},
        ],
        userId: null,
      );
      expect(noUser.length, 0);
    });

    test('appareil hors ligne : copie relue sans tenter le réseau', () async {
      var online = true;
      final cache = MemoryReadCache(isOnline: () async => online);
      final calls = <int>[];
      Future<Object?> fetch() async {
        calls.add(1);
        return [
          {'name': 'Maison Lysa'},
        ];
      }

      await read(cache, fetch);
      online = false;
      expect(await read(cache, fetch), ['Maison Lysa']);
      expect(calls, hasLength(1));
      await cache.clear();
      await expectLater(
        read(cache, fetch),
        throwsA(isA<DataError>().having((e) => e.kind, 'kind', DataErrorKind.network)),
      );
      expect(calls, hasLength(1));
    });

    test('donnée supprimée sur le serveur : copie retirée', () async {
      final cache = MemoryReadCache();
      Future<String> get(Future<Object?> Function() fetch) => readThrough(
        cache,
        userId: 'u1',
        key: 'audit:a1',
        shape: 's',
        fetch: fetch,
        map: (raw) => rowOf(raw)?['id'] as String? ?? (throw const DataError(DataErrorKind.notFound)),
      );
      expect(await get(() async => {'id': 'a1'}), 'a1');
      await expectLater(get(() async => null), throwsA(isA<DataError>()));
      await expectLater(
        get(() async => throw _network),
        throwsA(isA<DataError>().having((e) => e.kind, 'kind', DataErrorKind.network)),
      );
    });
  });

  group('dépôts Supabase (client HTTP simulé)', () {
    var offline = false;
    var deviceOnline = true;
    final requests = <String>[];
    late sb.SupabaseClient client;
    late MemoryReadCache cache;

    http.Response reply(http.Request req) {
      requests.add(req.url.path);
      final single = (req.headers['Accept'] ?? '').contains('vnd.pgrst.object');
      Object? body;
      switch (req.url.path) {
        case '/rest/v1/profiles':
          body = {'id': 'u1', 'display_name': 'Awa', 'account_mode': 'business'};
        case '/rest/v1/workspaces' when req.url.queryParameters['id'] != null:
          body = [
            {
              'id': 'w1',
              'name': 'Maison Lysa',
              'type': 'business',
              'status': 'active',
              'business_profiles': null,
              'business_objectives': <Object?>[],
              'social_accounts': <Object?>[],
            },
          ];
        case '/rest/v1/workspaces':
          body = [
            {'id': 'w1', 'name': 'Maison Lysa', 'type': 'business', 'status': 'active', 'business_profiles': null},
          ];
        case '/rest/v1/workspace_members':
          body = [
            {'role': 'owner'},
          ];
        case '/rest/v1/action_plans':
          body = <Object?>[];
        case '/rest/v1/action_tasks':
          // Mise à jour conditionnée par la version : une ligne seulement si la version lue est la bonne (2).
          body = req.method == 'PATCH' && req.url.queryParameters['version'] == 'eq.2'
              ? [
                  {'version': 3},
                ]
              : <Object?>[];
        default:
          return http.Response('{}', 404, request: req);
      }
      if (single && body is List) body = body.isEmpty ? null : body.first;
      return http.Response(
        jsonEncode(body),
        200,
        request: req,
        headers: {'content-type': 'application/json; charset=utf-8'},
      );
    }

    setUp(() async {
      offline = false;
      deviceOnline = true;
      requests.clear();
      cache = MemoryReadCache(isOnline: () async => deviceOnline);
      client = sb.SupabaseClient(
        'https://projet.supabase.co',
        'sb_publishable_test',
        httpClient: MockClient((req) async {
          if (offline) throw http.ClientException('Failed host lookup');
          return reply(req);
        }),
        authOptions: const sb.AuthClientOptions(autoRefreshToken: false),
      );
      await client.auth.setInitialSession(
        jsonEncode({
          'access_token': 'jeton',
          'token_type': 'bearer',
          'expires_in': 3600,
          'expires_at': DateTime.now().add(const Duration(hours: 1)).millisecondsSinceEpoch ~/ 1000,
          'refresh_token': 'renouvellement',
          'user': {
            'id': 'u1',
            'aud': 'authenticated',
            'created_at': '2026-12-01T00:00:00Z',
            'app_metadata': {},
            'user_metadata': {},
          },
        }),
      );
    });
    tearDown(() => client.dispose());

    test('profil, espaces, fiche et plan relus sans réseau après une première lecture', () async {
      final profiles = SupabaseProfileRepository(client, cache);
      final workspaces = SupabaseWorkspaceRepository(client, cache);
      final detail = SupabaseWorkspaceDetailRepository(client, cache);
      final plans = SupabasePlanRepository(client, cache);

      expect((await profiles.get('u1')).displayName, 'Awa');
      expect((await workspaces.listMine()).single.name, 'Maison Lysa');
      final d = await detail.get('w1', 'u1');
      expect((d.name, d.role), ('Maison Lysa', MemberRole.owner));
      expect(await plans.forAudit('a1'), isNull);
      expect(requests, isNotEmpty);

      // Appareil hors ligne : copie relue sans requête. (Connexion perdue alors que l'appareil se croit en ligne :
      // le client Supabase réessaie les lectures pendant ~7 s, puis l'échec de connexion relit la copie — voir
      // « échec de connexion du client HTTP » ci-dessus.)
      offline = true;
      deviceOnline = false;
      requests.clear();
      expect((await profiles.get('u1')).displayName, 'Awa');
      expect((await workspaces.listMine()).single.name, 'Maison Lysa');
      final again = await detail.get('w1', 'u1');
      expect((again.name, again.role), ('Maison Lysa', MemberRole.owner));
      expect(await plans.forAudit('a1'), isNull);
      expect(requests, isEmpty);
      // Jamais lu ici : erreur réseau (pas de donnée inventée).
      await expectLater(
        detail.get('w2', 'u1'),
        throwsA(isA<DataError>().having((e) => e.kind, 'kind', DataErrorKind.network)),
      );
    });
  });

  group('changement d’état d’une tâche (ADR-0032)', () {
    test('modifie seulement la version lue, renvoie la nouvelle ; sinon conflit', () async {
      final requests = <http.Request>[];
      final client = sb.SupabaseClient(
        'https://projet.supabase.co',
        'sb_publishable_test',
        httpClient: MockClient((req) async {
          requests.add(req);
          final ok = req.url.queryParameters['version'] == 'eq.2';
          return http.Response(
            jsonEncode(
              ok
                  ? [
                      {'version': 3},
                    ]
                  : <Object?>[],
            ),
            200,
            request: req,
            headers: {'content-type': 'application/json; charset=utf-8'},
          );
        }),
        authOptions: const sb.AuthClientOptions(autoRefreshToken: false),
      );
      addTearDown(client.dispose);
      final plans = SupabasePlanRepository(client);
      expect(await plans.setTaskStatus('w1', 't1', 'done', 2), 3);
      final req = requests.single;
      expect(req.method, 'PATCH');
      expect(req.url.queryParameters, {'id': 'eq.t1', 'workspace_id': 'eq.w1', 'version': 'eq.2', 'select': 'version'});
      expect(jsonDecode(req.body), {'status': 'done'});
      await expectLater(
        plans.setTaskStatus('w1', 't1', 'done', 1),
        throwsA(isA<DataError>().having((e) => e.kind, 'kind', DataErrorKind.conflict)),
      );
    });
  });

  test('déconnexion : toutes les copies supprimées de l’appareil', () async {
    final fakes = Fakes();
    final user = fakes.auth.addAccount('awa@exemple.bf', 'Motdepasse1');
    fakes.auth.restore(user);
    final container = ProviderContainer(overrides: [servicesProvider.overrideWithValue(fakes.services)]);
    addTearDown(container.dispose);
    expect(container.read(authProvider).signedIn, isTrue);
    await fakes.readCache.put(user.id, 'espaces', 's', [1]);

    await fakes.auth.signOut();
    await pumpEventQueue();
    expect(container.read(authProvider).signedIn, isFalse);
    expect(fakes.readCache.length, 0);
  });
}
