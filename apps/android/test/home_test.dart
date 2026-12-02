import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/data/plans.dart';
import 'package:strateo_app/data/profiles.dart';
import 'package:strateo_app/data/workspaces.dart';

import 'support/fakes.dart';

const day = Duration(days: 1);
String noonIn(int days) => '${DateTime.now().toUtc().add(day * days).toIso8601String().substring(0, 10)}T12:00:00Z';

ActionTask task(String id, String? dueAt, [String status = 'todo']) =>
    ActionTask(id: id, title: 'Tâche $id', status: status, dueAt: dueAt, priorityLevel: 'high');

Map<String, Object?> rec(String observation, String level, double priority) => {
  'criterion_id': 'PROFILE_001',
  'rule_id': 'R',
  'observation': observation,
  'action': 'Action : $observation',
  'priority': priority,
  'priority_level': level,
  'effort': 'low',
  'kpi': null,
};

/// Trois clients : audit partiel avec plan, audit sans score, client sans audit ; plus un client archivé.
void active(Fakes f, FakeWorkspaceRow ws, {List<ActionTask>? tasks}) {
  WorkspaceSummary client(String id, String name, {bool archived = false}) =>
      WorkspaceSummary(id: id, name: name, type: WorkspaceType.client, archived: archived);
  f.workspaces.rows
    ..add(FakeWorkspaceRow(ws.ownerId, client('ws-baobab', 'Maquis Le Baobab')))
    ..add(FakeWorkspaceRow(ws.ownerId, client('ws-neuf', 'Nouveau client')))
    ..add(FakeWorkspaceRow(ws.ownerId, client('ws-ancien', 'Ancien client', archived: true)));
  f.audits
    ..seed(
      'baobab',
      'ws-baobab',
      [
        rec('Photo de profil absente', 'very_high', 95),
        rec('Bio sans appel à l’action', 'high', 80),
        rec('Pas de prix', 'low', 10),
      ],
      {
        'type': 'full',
        'completed_at': '2026-12-02T09:00:00Z',
        'score': {'status': 'partial', 'global_score': 61.2, 'coverage': 72, 'engine_version': 'test'},
      },
    )
    ..seed(
      'awa',
      ws.summary.id,
      [rec('Publications irrégulières', 'high', 70), rec('Couleurs hors charte', 'very_high', 90)],
      {'completed_at': '2026-12-01T09:00:00Z'},
    )
    ..seed('ancien', 'ws-ancien', [rec('Conseil d’un client archivé', 'very_high', 100)])
    // Conseil déjà retenu dans un plan : il n'est plus « à traiter ».
    ..accepted.add('awa-r1');
  f.plans.plans['plan-baobab'] = ActionPlan(
    id: 'plan-baobab',
    workspaceId: 'ws-baobab',
    auditId: 'baobab',
    title: 'Plan',
    horizonDays: 30,
    tasks:
        tasks ??
        [
          task('demain', noonIn(1)),
          task('retard', noonIn(-3), 'in_progress'),
          task('faite', noonIn(-5), 'done'),
          task('libre', null),
        ],
  );
  f.plans.plans['plan-ancien'] = ActionPlan(
    id: 'plan-ancien',
    workspaceId: 'ws-ancien',
    auditId: 'ancien',
    title: 'Plan',
    horizonDays: 30,
    tasks: [task('archivee', noonIn(0))],
  );
}

Future<Fakes> start(
  WidgetTester tester, {
  void Function(Fakes f, FakeWorkspaceRow ws)? seed,
  double textScale = 1,
}) async {
  tester.view.physicalSize = const Size(412 * 3, 2400 * 3);
  tester.view.devicePixelRatio = 3;
  tester.platformDispatcher.textScaleFactorTestValue = textScale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final f = Fakes();
  final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
  f.onboard(account, mode: AccountMode.smm, name: 'Boutique Awa');
  seed?.call(f, f.workspaces.rows.single);
  f.auth.restore(account);
  await tester.pumpWidget(StrateoApp(services: f.services));
  await tester.pumpAndSettle();
  return f;
}

List<String> taskTitles(WidgetTester tester) => [
  for (final t in tester.widgetList<ListTile>(find.byType(ListTile)))
    if ((t.title! as Text).data!.startsWith('Tâche ')) (t.title! as Text).data!,
];

void main() {
  test('échéance : en retard seulement à partir du lendemain (parité Web)', () {
    final now = DateTime.utc(2026, 12, 2, 21, 30);
    expect(dueLabel('2026-12-01T12:00:00+00:00', now), 'En retard : échéance du 1 décembre 2026');
    expect(dueLabel('2026-12-02T12:00:00Z', now), 'Échéance aujourd’hui');
    expect(dueLabel('2026-12-09T12:00:00Z', now), 'Échéance le 9 décembre 2026');
    expect(dueLabel(null, now), 'Sans échéance');
    expect(
      openTaskFromRow({
        'id': 't',
        'title': 'x',
        'status': 'todo',
        'workspace_id': 'w',
        'workspaces': {'name': 'A', 'status': 'archived'},
      }),
      isNull,
    );
    final t = openTaskFromRow({
      'id': 't',
      'title': 'x',
      'status': 'todo',
      'workspace_id': 'w',
      'action_plans': [
        {'audit_id': 'a1'},
      ],
      'workspaces': {'name': 'A', 'status': 'active'},
    })!;
    expect((t.workspaceName, t.auditId), ('A', 'a1'));
  });

  testWidgets('tâches à échéance, conseils prioritaires et dernier audit de chaque espace', (tester) async {
    await start(tester, seed: active);
    expect(find.text('À faire'), findsOneWidget);
    expect(taskTitles(tester), ['Tâche retard', 'Tâche demain', 'Tâche libre']);
    expect(find.textContaining(RegExp(r'^Maquis Le Baobab · En retard : échéance du .+ · En cours$')), findsOneWidget);
    expect(find.text('Maquis Le Baobab · Sans échéance'), findsOneWidget);
    expect(find.text('Tâche faite'), findsNothing);
    expect(find.text('Tâche archivee'), findsNothing);

    expect(find.text('Conseils prioritaires'), findsOneWidget);
    expect(find.text('Photo de profil absente'), findsOneWidget);
    expect(find.text('Bio sans appel à l’action'), findsOneWidget);
    expect(find.text('Publications irrégulières'), findsOneWidget);
    expect(find.text('Couleurs hors charte'), findsNothing);
    expect(find.text('Pas de prix'), findsNothing);
    expect(find.textContaining('client archivé'), findsNothing);

    expect(find.text('Dernier audit : 61,2 / 100 (partiel) · Audit complet du 2 décembre 2026'), findsOneWidget);
    expect(find.text('Dernier audit : score non publié · Profil du 1 décembre 2026'), findsOneWidget);
    expect(find.text('Aucun audit terminé'), findsOneWidget);

    await tester.tap(find.text('Tâche retard'));
    await tester.pumpAndSettle();
    expect(GoRouter.of(tester.element(find.byType(Scaffold).first)).state.matchedLocation, '/audits/baobab');
  });

  testWidgets('au-delà de cinq tâches : renvoi aux plans ; « Voir tous les conseils »', (tester) async {
    await start(tester, seed: (f, ws) => active(f, ws, tasks: [for (var d = 1; d <= 6; d++) task('j$d', noonIn(d))]));
    expect(taskTitles(tester), ['Tâche j1', 'Tâche j2', 'Tâche j3', 'Tâche j4', 'Tâche j5']);
    expect(find.text('Les autres tâches sont dans les plans d’action de vos audits.'), findsOneWidget);
    await tester.tap(find.text('Voir tous les conseils'));
    await tester.pumpAndSettle();
    expect(GoRouter.of(tester.element(find.byType(Scaffold).first)).state.matchedLocation, '/conseils');
  });

  testWidgets('tâches indisponibles : le reste s’affiche, reprise possible', (tester) async {
    await start(tester, seed: (f, ws) => active(f..plans.failOpenTasks = 1, ws));
    expect(find.text('Tâches indisponibles'), findsOneWidget);
    expect(find.text('Mes clients'), findsOneWidget);
    await tester.tap(find.text('Réessayer'));
    await tester.pumpAndSettle();
    expect(taskTitles(tester), hasLength(3));
  });

  testWidgets('compte qui démarre : ni tâches ni conseils, aucun chiffre', (tester) async {
    await start(tester);
    expect(find.text('Aucun audit terminé'), findsOneWidget);
    expect(find.text('À faire'), findsNothing);
    expect(find.text('Conseils prioritaires'), findsNothing);
    expect(find.textContaining(RegExp(r'\d+\s*/\s*100|%')), findsNothing);
  });

  testWidgets('accessibilité : cibles tactiles, libellés et contraste', (tester) async {
    final handle = tester.ensureSemantics();
    await start(tester, seed: active);
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    await expectLater(tester, meetsGuideline(textContrastGuideline));
    handle.dispose();
  });

  testWidgets('texte agrandi à 200 % sans débordement', (tester) async {
    await start(tester, seed: active, textScale: 2);
    expect(tester.takeException(), isNull);
    expect(find.text('À faire'), findsOneWidget);
  });
}
