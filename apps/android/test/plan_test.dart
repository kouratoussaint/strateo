import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/audit/plan.dart';
import 'package:strateo_app/data/audits.dart';
import 'package:strateo_app/data/plans.dart';
import 'package:strateo_app/data/profiles.dart';

import 'support/fakes.dart';

StoredRecommendation rec(String id, String? level, {String? kpi}) =>
    StoredRecommendation(id: id, observation: 'Observation $id', action: 'Action $id', priorityLevel: level, kpi: kpi);

ActionTask task(String id, String status, String? dueAt, [String? level]) =>
    ActionTask(id: id, title: id, status: status, dueAt: dueAt, priorityLevel: level);

const recs = [
  {
    'criterion_id': 'P01',
    'rule_id': 'R1',
    'observation': 'Bio sans appel à l’action',
    'action': 'Ajouter un lien WhatsApp à la bio',
    'priority': 80,
    'priority_level': 'high',
    'effort': 'low',
    'kpi': 'Clics sur le lien',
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
  {
    'criterion_id': 'P03',
    'rule_id': 'R3',
    'observation': 'Hashtags peu ciblés',
    'action': 'Choisir trois hashtags du secteur',
    'priority': 30,
    'priority_level': 'low',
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

Future<Fakes> start(WidgetTester tester, {bool archived = false, void Function(Fakes f)? before}) async {
  tester.view.physicalSize = const Size(412 * 3, 915 * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final f = Fakes();
  final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
  f.onboard(account, name: 'Maison Lysa');
  final ws = f.workspaces.rows.single;
  f.audits.seed('audit-1', ws.summary.id, [for (final r in recs) Map.of(r)]);
  if (archived) ws.update(archived: true);
  f.auth.restore(account);
  before?.call(f);
  await tester.pumpWidget(StrateoApp(services: f.services));
  await tester.pumpAndSettle();
  GoRouter.of(tester.element(find.byType(Scaffold).first)).go('/audits/audit-1');
  await tester.pumpAndSettle();
  return f;
}

void main() {
  group('construction du plan', () {
    test('une tâche par recommandation retenue, échéance selon la priorité, à midi UTC (parité Web)', () {
      var n = 0;
      final plan = planFromRecommendations(
        planId: 'p1',
        workspaceId: 'w1',
        auditId: 'a1',
        recommendations: [
          rec('r1', 'very_high', kpi: 'Clics WhatsApp'),
          rec('r2', 'high'),
          rec('r3', 'medium'),
          rec('r4', 'low'),
          rec('r5', null),
        ],
        selected: {'r1', 'r2', 'r3', 'r4', 'r5'},
        now: DateTime.utc(2026, 12, 2, 22, 30),
        taskId: (_) => 't${++n}',
      );
      expect(plan['horizon_days'], planHorizonDays);
      final tasks = (plan['tasks']! as List).cast<Map<String, Object?>>();
      expect(tasks.map((t) => t['due_at']), [
        '2026-12-09T12:00:00.000Z',
        '2026-12-16T12:00:00.000Z',
        '2026-12-23T12:00:00.000Z',
        '2027-01-01T12:00:00.000Z',
        '2027-01-01T12:00:00.000Z',
      ]);
      expect(tasks.first, {
        'id': 't1',
        'recommendation_id': 'r1',
        'title': 'Observation r1',
        'description': 'Action r1\nIndicateur de suivi : Clics WhatsApp',
        'priority_level': 'very_high',
        'due_at': '2026-12-09T12:00:00.000Z',
      });
      expect(tasks.last['priority_level'], isNull);
    });

    test('seules les recommandations cochées deviennent des tâches', () {
      final plan = planFromRecommendations(
        planId: 'p1',
        workspaceId: 'w1',
        auditId: 'a1',
        recommendations: [rec('r1', 'high'), rec('r2', 'low')],
        selected: {'r2'},
        now: DateTime.utc(2026),
        taskId: (_) => 'x',
      );
      expect((plan['tasks']! as List).map((t) => (t as Map)['recommendation_id']), ['r2']);
    });

    test('progression réelle (abandonnées exclues) et tri par échéance puis priorité', () {
      expect(planProgress(const []), (done: 0, total: 0));
      expect(
        planProgress([
          task('a', 'done', null),
          task('b', 'todo', null),
          task('c', 'cancelled', null),
          task('d', 'in_progress', null),
        ]),
        (done: 1, total: 3),
      );
      final sorted = sortTasks([
        task('sans', 'todo', null, 'very_high'),
        task('tard', 'todo', '2026-12-30T12:00:00Z', 'very_high'),
        task('tot-basse', 'todo', '2026-12-09T12:00:00Z', 'low'),
        task('tot-haute', 'todo', '2026-12-09T12:00:00Z', 'high'),
      ]);
      expect(sorted.map((t) => t.id), ['tot-haute', 'tot-basse', 'tard', 'sans']);
    });
  });

  group('parcours', () {
    testWidgets('création idempotente, recommandations retenues, suivi et progression', (tester) async {
      final f = await start(tester);
      await reveal(tester, find.text('Plan d’action'));
      expect(find.byType(CheckboxListTile, skipOffstage: false), findsNWidgets(3));
      // Pré-cochées : priorités hautes et très hautes seulement (ADR-0054).
      final boxes = tester.widgetList<CheckboxListTile>(find.byType(CheckboxListTile, skipOffstage: false));
      expect([for (final b in boxes) b.value], [true, true, false]);
      await tap(tester, find.widgetWithText(CheckboxListTile, 'Photo de profil absente'));
      expect(find.text('Créer le plan (1 tâche)'), findsOneWidget);
      await tap(tester, find.widgetWithText(CheckboxListTile, 'Photo de profil absente'));

      // Erreur passagère du serveur (le réseau perdu met le plan en attente : voir plan_offline_test.dart).
      f.plans.failNext = DataErrorKind.unknown;
      await tap(tester, find.text('Créer le plan (2 tâches)'));
      expect(find.textContaining('réessayer sans risque de doublon'), findsOneWidget);
      await tap(tester, find.text('Créer le plan (2 tâches)'));
      expect(f.plans.createCalls, hasLength(2));
      expect(f.plans.createCalls[0], f.plans.createCalls[1]);
      expect(f.plans.plans, hasLength(1));
      await reveal(tester, find.textContaining('0 tâche terminée sur 2'));
      // Les priorités précèdent les critères et le plan (ADR-0054) : on remonte pour lire leur état.
      await tester.dragUntilVisible(
        find.textContaining('Priorités ('),
        find.byType(Scrollable).first,
        const Offset(0, 300),
      );
      await tester.pumpAndSettle();
      expect(find.text('Retenue dans le plan', skipOffstage: false), findsNWidgets(2));
      expect(find.textContaining('Indicateur de suivi : Clics sur le lien', skipOffstage: false), findsWidgets);
      await reveal(tester, find.textContaining('0 tâche terminée sur 2'));

      await chooseStatus(tester, 'Photo de profil absente', 'Terminée');
      expect(find.textContaining('1 tâche terminée sur 2', skipOffstage: false), findsOneWidget);
      await chooseStatus(tester, 'Bio sans appel', 'Abandonnée');
      expect(find.textContaining('1 tâche terminée sur 1', skipOffstage: false), findsOneWidget);
      expect(f.plans.plans.values.single.tasks.map((t) => t.status).toSet(), {'done', 'cancelled'});
      final progress = tester.widget<Semantics>(
        find.byWidgetPredicate((w) => w is Semantics && w.properties.label == 'Avancement du plan'),
      );
      expect(progress.properties.value, '1 sur 1');
    });

    testWidgets('un refus du serveur annule le changement d’état affiché', (tester) async {
      final f = await start(
        tester,
        before: (f) => f.plans.create({
          'id': 'plan-1',
          'workspace_id': f.workspaces.rows.single.summary.id,
          'audit_id': 'audit-1',
          'title': planTitle,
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
        }),
      );
      f.plans.failStatusNext = DataErrorKind.forbidden;
      await chooseStatus(tester, 'Publier', 'Terminée');
      expect(find.text('Modification impossible', skipOffstage: false), findsOneWidget);
      expect(find.textContaining('0 tâche terminée sur 1', skipOffstage: false), findsOneWidget);
      final field = tester.widget<DropdownButtonFormField<String>>(find.byType(DropdownButtonFormField<String>));
      expect(field.initialValue, 'todo');
    });

    testWidgets('espace archivé : plan en lecture seule', (tester) async {
      await start(tester, archived: true);
      await reveal(tester, find.text('Aucun plan d’action pour cet audit.'));
      expect(find.byType(CheckboxListTile), findsNothing);
    });
  });
}
