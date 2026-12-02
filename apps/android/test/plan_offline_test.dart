import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/data/profiles.dart';

import 'support/fakes.dart';

const recs = [
  {
    'criterion_id': 'P01',
    'rule_id': 'R1',
    'observation': 'Bio sans appel à l’action',
    'action': 'Ajouter un lien WhatsApp à la bio',
    'priority': 80,
    'priority_level': 'high',
    'effort': 'low',
    'kpi': null,
  },
  {
    'criterion_id': 'P02',
    'rule_id': 'R2',
    'observation': 'Photo de profil absente',
    'action': 'Ajouter le logo en photo de profil',
    'priority': 95,
    'priority_level': 'very_high',
    'effort': 'low',
    'kpi': null,
  },
];

Future<void> reveal(WidgetTester tester, Finder finder) async {
  if (finder.evaluate().isEmpty) {
    await tester.scrollUntilVisible(finder, 300, scrollable: find.byType(Scrollable).first);
  }
  await tester.ensureVisible(finder.last);
  await tester.pumpAndSettle();
}

Future<void> tap(WidgetTester tester, Finder finder) async {
  await reveal(tester, finder);
  await tester.tap(finder.last);
  await tester.pumpAndSettle();
}

Finder statusField(String titleStart) => find.byWidgetPredicate(
  (w) => w is InputDecorator && (w.decoration.labelText ?? '').startsWith('État de la tâche « $titleStart'),
);

Future<void> chooseStatus(WidgetTester tester, String titleStart, String label) async {
  await tap(tester, statusField(titleStart));
  await tester.tap(find.text(label).last);
  await tester.pumpAndSettle();
}

/// Plan existant sur le serveur, avec une tâche (version 1).
Future<void> withPlan(Fakes f) async {
  await f.plans.create({
    'id': 'plan-1',
    'workspace_id': f.workspaces.rows.single.summary.id,
    'audit_id': 'audit-1',
    'title': 'Plan d’action sur 30 jours',
    'horizon_days': 30,
    'tasks': [
      {
        'id': 't1',
        'recommendation_id': null,
        'title': 'Publier trois fois par semaine',
        'description': null,
        'priority_level': 'medium',
        'due_at': '2026-12-23T12:00:00Z',
      },
    ],
  });
}

Future<Fakes> start(WidgetTester tester, {bool plan = false}) async {
  tester.view.physicalSize = const Size(412 * 3, 915 * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final f = Fakes();
  final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
  f.onboard(account, name: 'Maison Lysa');
  f.audits.seed('audit-1', f.workspaces.rows.single.summary.id, [for (final r in recs) Map.of(r)]);
  f.auth.restore(account);
  if (plan) await withPlan(f);
  await tester.pumpWidget(StrateoApp(services: f.services));
  await tester.pumpAndSettle();
  GoRouter.of(tester.element(find.byType(Scaffold).first)).go('/audits/audit-1');
  await tester.pumpAndSettle();
  await reveal(tester, find.text('Plan d’action'));
  return f;
}

Future<void> offline(WidgetTester tester, Fakes f) async {
  f.network.set(false);
  await tester.pumpAndSettle();
}

Future<void> online(WidgetTester tester, Fakes f) async {
  f.network.set(true);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('plan créé hors connexion puis tâche cochée : envoyés dans l’ordre au retour du réseau, sans doublon', (
    tester,
  ) async {
    final f = await start(tester);
    await offline(tester, f);
    await tap(tester, find.text('Créer le plan (2 tâches)'));
    await reveal(tester, find.text('Plan enregistré sur cet appareil'));
    expect(find.textContaining('0 tâche terminée sur 2'), findsOneWidget);
    expect(f.plans.createCalls, isEmpty);

    await chooseStatus(tester, 'Photo de profil absente', 'Terminée');
    expect(find.textContaining('1 tâche terminée sur 2'), findsOneWidget);
    expect(find.text('En attente d’envoi'), findsOneWidget);
    expect(f.outbox.entries, hasLength(2));
    expect(f.plans.statusCalls, isEmpty);

    await online(tester, f);
    expect(f.outbox.entries, isEmpty);
    expect(f.plans.createCalls, hasLength(1));
    expect(f.plans.statusCalls.single.$2, 'done');
    expect(f.plans.statusCalls.single.$3, 1);
    expect(find.text('Plan enregistré sur cet appareil'), findsNothing);
    expect(find.text('En attente d’envoi'), findsNothing);
    await reveal(tester, find.textContaining('1 tâche terminée sur 2'));
    final task = f.plans.plans.values.single.tasks.firstWhere((t) => t.title == 'Photo de profil absente');
    expect((task.status, task.version), ('done', 2));
  });

  testWidgets('un seul changement en attente par tâche ; revenir à l’état du serveur annule l’attente', (tester) async {
    final f = await start(tester, plan: true);
    await offline(tester, f);
    await chooseStatus(tester, 'Publier', 'En cours');
    await chooseStatus(tester, 'Publier', 'Terminée');
    expect(f.outbox.entries, hasLength(1));
    final entry = f.outbox.entries.values.single;
    expect((entry.kind, entry.payload['status'], entry.payload['expectedVersion']), ('task.status', 'done', 1));
    await chooseStatus(tester, 'Publier', 'À faire');
    expect(f.outbox.entries, isEmpty);
    expect(find.text('En attente d’envoi'), findsNothing);
    expect(f.plans.statusCalls, isEmpty);
  });

  testWidgets('tâche modifiée ailleurs : conflit signalé, puis choix appliqué sur la version actuelle', (tester) async {
    final f = await start(tester, plan: true);
    await offline(tester, f);
    await chooseStatus(tester, 'Publier', 'Terminée');
    f.plans.changeElsewhere('t1', 'cancelled');
    await online(tester, f);
    await reveal(tester, find.text('Modifiée ailleurs entre-temps'));
    expect(find.text('État actuel : Abandonnée. Votre choix fait sur cet appareil : Terminée.'), findsOneWidget);
    expect(f.plans.plans.values.single.tasks.single.status, 'cancelled');

    await tap(tester, find.text('Appliquer mon choix'));
    expect(f.outbox.entries, isEmpty);
    final task = f.plans.plans.values.single.tasks.single;
    expect((task.status, task.version), ('done', 3));
    expect(f.plans.statusCalls.last.$3, 2);
    expect(find.text('Modifiée ailleurs entre-temps'), findsNothing);
    await reveal(tester, find.textContaining('1 tâche terminée sur 1'));
  });

  testWidgets('conflit : garder l’état actuel abandonne le changement fait sur l’appareil', (tester) async {
    final f = await start(tester, plan: true);
    await offline(tester, f);
    await chooseStatus(tester, 'Publier', 'Terminée');
    f.plans.changeElsewhere('t1', 'in_progress');
    await online(tester, f);
    await tap(tester, find.text('Garder l’état actuel'));
    expect(f.outbox.entries, isEmpty);
    expect(f.plans.plans.values.single.tasks.single.status, 'in_progress');
    expect(find.text('Modifiée ailleurs entre-temps'), findsNothing);
  });

  testWidgets('en ligne : une tâche modifiée entre-temps n’est pas écrasée', (tester) async {
    final f = await start(tester, plan: true);
    f.plans.changeElsewhere('t1', 'in_progress');
    await chooseStatus(tester, 'Publier', 'Terminée');
    await reveal(tester, find.text('Tâche modifiée entre-temps'));
    expect(f.plans.plans.values.single.tasks.single.status, 'in_progress');
    expect(f.outbox.entries, isEmpty);
  });

  testWidgets('plan refusé par le serveur : abandon du plan et de ses changements', (tester) async {
    final f = await start(tester);
    await offline(tester, f);
    await tap(tester, find.text('Créer le plan (2 tâches)'));
    await chooseStatus(tester, 'Photo de profil absente', 'Terminée');
    f.plans.failNext = DataErrorKind.forbidden;
    await online(tester, f);
    await reveal(tester, find.text('Envoi du plan refusé'));
    await tap(tester, find.text('Abandonner ce plan'));
    expect(f.outbox.entries, isEmpty);
    expect(f.plans.plans, isEmpty);
    await reveal(tester, find.text('Créer le plan (2 tâches)'));
  });
}
