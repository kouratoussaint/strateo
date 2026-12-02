import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/app/services.dart';
import 'package:strateo_app/data/profiles.dart';
import 'package:strateo_app/offline/outbox.dart';
import 'package:strateo_app/offline/sync.dart';

import 'support/fakes.dart';

OutboxEntry entry(String id, {String userId = 'u1', String? createdAt, String workspaceId = 'w1'}) => OutboxEntry(
  id: id,
  userId: userId,
  workspaceId: workspaceId,
  kind: 'audit.save',
  payload: {'id': id},
  label: 'Audit $id',
  createdAt: createdAt ?? '2026-12-02T10:00:0${id.substring(id.length - 1)}Z',
);

void main() {
  group('file d’attente sur fichier', () {
    test('par compte, dans l’ordre, sans doublon, persistante ; fichier illisible conservé à part', () async {
      final dir = Directory.systemTemp.createTempSync('outbox');
      addTearDown(() => dir.deleteSync(recursive: true));
      final store = FileOutboxStore(() async => dir);
      var changes = 0;
      final sub = store.changes.listen((_) => changes++);
      await Future.wait([store.put(entry('a2')), store.put(entry('a1')), store.put(entry('b1', userId: 'u2'))]);
      await store.put(OutboxEntry.fromJson({...entry('a1').toJson(), 'label': 'modifié'}));
      final reopened = FileOutboxStore(() async => dir);
      final mine = await reopened.list('u1');
      expect([for (final e in mine) e.id], ['a1', 'a2']);
      expect(mine.first.label, 'modifié');
      expect(mine.first.payload, {'id': 'a1'});
      await store.remove('a1');
      expect([for (final e in await store.list('u1')) e.id], ['a2']);
      await Future<void>.delayed(Duration.zero);
      expect(changes, 5);
      await sub.cancel();
      File('${dir.path}/outbox.json').writeAsStringSync('{oups');
      expect(await store.list('u1'), isEmpty);
      expect(File('${dir.path}/outbox.json.illisible').existsSync(), isTrue);
    });
  });

  group('envoi des opérations en attente (parité Web)', () {
    test('ordre, arrêt hors réseau, erreur passagère, refus', () async {
      final f = Fakes();
      final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1');
      f.onboard(account);
      f.auth.restore(account);
      final ws = f.workspaces.rows.single.summary.id;
      AppServices s() => f.services;
      final base = jsonDecode(jsonEncode({'workspace_id': ws, 'score': {}})) as Map<String, Object?>;
      Future<void> add(String id) => f.outbox.put(
        OutboxEntry.fromJson({
          ...entry(id, userId: account.id, workspaceId: ws).toJson(),
          'payload': {...base, 'id': id},
        }),
      );
      await add('a2');
      await add('a1');
      f.audits.failNext = DataErrorKind.network;
      final r1 = await flushOutbox(s(), account.id);
      expect((r1.sent, r1.failed, r1.offline), (0, 0, true));
      expect(
        [for (final e in await f.outbox.list(account.id)) (e.id, e.status, e.attempts)],
        [('a1', 'pending', 0), ('a2', 'pending', 0)],
      );
      final r2 = await flushOutbox(s(), account.id);
      expect((r2.sent, r2.failed, r2.offline), (2, 0, false));
      // Premier essai sans réseau, puis un seul envoi de chaque audit, dans l'ordre.
      expect([for (final p in f.audits.saveCalls) p['id']], ['a1', 'a1', 'a2']);
      expect(f.audits.saved.keys, unorderedEquals(['a1', 'a2']));
      expect(await f.outbox.list(account.id), isEmpty);
      // Avis « audit enregistré après reconnexion » (ADR-0037) : rien tant que rien n'est envoyé, puis un appel groupé.
      expect(f.notifications.synced, [
        ['a1', 'a2'],
      ]);

      await add('a3');
      await add('a4');
      f.audits.failNext = DataErrorKind.forbidden;
      // Avis impossible (réseau) : sans effet sur le résultat de la synchronisation.
      f.notifications.failNext = DataErrorKind.network;
      final r3 = await flushOutbox(s(), account.id);
      expect((r3.sent, r3.failed), (1, 1));
      expect(f.notifications.synced, hasLength(1));
      expect(
        [for (final e in await f.outbox.list(account.id)) (e.id, e.status, e.error)],
        [('a3', 'failed', 'forbidden')],
      );
      f.audits.failNext = DataErrorKind.unknown;
      await add('a5');
      final r4 = await flushOutbox(s(), account.id);
      expect((r4.sent, r4.offline), (0, true));
      expect((await f.outbox.list(account.id)).last.attempts, 1);
    });
  });

  group('parcours', () {
    Future<Fakes> start(WidgetTester tester, {bool online = true}) async {
      tester.view.physicalSize = const Size(412 * 3, 915 * 3);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final f = Fakes()..network.online = online;
      final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
      f.onboard(account, name: 'Maison Lysa');
      f.auth.restore(account);
      await tester.pumpWidget(StrateoApp(services: f.services));
      await tester.pumpAndSettle();
      GoRouter.of(tester.element(find.byType(Scaffold).first))
          .go('/espaces/${f.workspaces.rows.single.summary.id}/audits/nouveau');
      await tester.pumpAndSettle();
      return f;
    }

    Finder field(String label) => find.byWidgetPredicate(
      (w) => w is TextField && (w.decoration?.labelText == label || w.decoration?.labelText == '$label *'),
    );

    Future<void> reveal(WidgetTester tester, Finder finder) async {
      if (finder.evaluate().isEmpty) {
        await tester.scrollUntilVisible(finder, 300, scrollable: find.byType(Scrollable).first);
      }
      await tester.ensureVisible(finder.last);
      await tester.pumpAndSettle();
    }

    Future<void> tapText(WidgetTester tester, String text) async {
      await reveal(tester, find.text(text));
      await tester.tap(find.text(text).last);
      await tester.pumpAndSettle();
    }

    Future<void> enter(WidgetTester tester, String label, String value) async {
      await reveal(tester, field(label));
      await tester.enterText(field(label), value);
      await tester.pump();
    }

    Future<void> analyse(WidgetTester tester) async {
      await enter(tester, 'Début de la période (AAAA-MM-JJ)', '2026-11-01');
      await enter(tester, 'Fin de la période (AAAA-MM-JJ)', '2026-11-30');
      await tapText(tester, 'Continuer');
      await enter(tester, 'Nom affiché du profil', 'Maison Lysa');
      await tapText(tester, 'Vérifier');
      await tapText(tester, 'Ces données proviennent de sources que j’ai le droit d’utiliser');
      await tapText(tester, 'Analyser');
    }

    testWidgets('hors connexion : audit gardé sur l’appareil puis envoyé sans doublon au retour du réseau', (
      tester,
    ) async {
      final f = await start(tester, online: false);
      expect(find.text('Vous êtes hors connexion'), findsOneWidget);
      await analyse(tester);
      await tapText(tester, 'Enregistrer l’audit');
      await reveal(tester, find.text('Audit enregistré sur cet appareil'));
      expect(f.audits.saveCalls, isEmpty);
      expect(f.outbox.entries, hasLength(1));
      expect(f.feedback.vibrations, [true]);
      await tapText(tester, 'Retour à l’espace');
      await reveal(tester, find.text('En attente d’envoi'));
      expect(find.text('Audit complet · réseau non précisé · 1 novembre 2026 – 30 novembre 2026'), findsOneWidget);

      f.network.set(true);
      await tester.pumpAndSettle();
      expect(f.audits.saveCalls, hasLength(1));
      expect(f.outbox.entries, isEmpty);
      expect(find.text('En attente d’envoi'), findsNothing);
      expect(find.text('Vous êtes hors connexion'), findsNothing);
    });

    testWidgets('réseau perdu pendant l’envoi : audit gardé plutôt qu’un échec', (tester) async {
      final f = await start(tester);
      await analyse(tester);
      f.audits.failNext = DataErrorKind.network;
      await tapText(tester, 'Enregistrer l’audit');
      await reveal(tester, find.text('Audit enregistré sur cet appareil'));
      expect(f.outbox.entries, hasLength(1));
    });

    testWidgets('refus du serveur : signalé, réessai puis abandon', (tester) async {
      final f = await start(tester, online: false);
      await analyse(tester);
      await tapText(tester, 'Enregistrer l’audit');
      f.audits.failNext = DataErrorKind.forbidden;
      f.network.set(true);
      await tester.pumpAndSettle();
      await tapText(tester, 'Retour à l’espace');
      await reveal(tester, find.text('Envoi refusé'));
      expect(find.text('Le serveur a refusé cet audit'), findsOneWidget);
      f.audits.failNext = DataErrorKind.forbidden;
      await tapText(tester, 'Réessayer');
      await reveal(tester, find.text('Envoi refusé'));
      await tapText(tester, 'Abandonner cet audit');
      expect(find.text('Envoi refusé'), findsNothing);
      expect(f.outbox.entries, isEmpty);
      expect(f.audits.saved, isEmpty);
    });
  });
}
