import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/audit/compare.dart';
import 'package:strateo_app/data/audits.dart';
import 'package:strateo_app/data/profiles.dart';
import 'package:strateo_app/features/history/comparison_section.dart';
import 'package:strateo_score_engine/strateo_score_engine.dart' as sc;

import 'support/fakes.dart';

sc.Framework framework() => sc.Framework.fromJson(
  jsonDecode(File('assets/frameworks/reference.json').readAsStringSync()) as Map<String, Object?>,
);

/// Comme les audits enregistrés : chaque critère évalué porte une preuve (saisie manuelle).
Map<String, Object?> crit(String id, double? score, [String? status]) => {
  'criterion_id': id,
  'status': status ?? (score == null ? 'unavailable' : 'evaluated'),
  'score': score,
  'method': 'algorithmic',
  'evidence_ids': score == null ? <String>[] : ['ev-1'],
};

final nov = [crit('PROFILE_001', 80), crit('PROFILE_002', 50), crit('PROFILE_003', null), crit('CONTENT_001', 60)];
final dec = [crit('PROFILE_001', 90), crit('PROFILE_002', 50), crit('PROFILE_003', 70), crit('CONTENT_001', 40)];
const evidence = [
  {'id': 'ev-1', 'source_id': 'src-1', 'evidence_source': 'manual_entry', 'confidence': null, 'excerpt': null},
];
const sources = [
  {'id': 'src-1', 'provenance': 'Profil relevé (saisie)'},
];

AuditDetail detail(
  List<Map<String, Object?>> criteria, {
  String platform = 'Instagram',
  String start = '2026-11-01',
  String end = '2026-11-30',
  String version = '1.0.0-draft',
  String method = 'algorithmic',
  bool withEvidence = true,
}) => AuditDetail(
  summary: AuditSummary(
    id: 'x',
    workspaceId: 'w',
    type: 'profile',
    platform: platform,
    periodStart: start,
    periodEnd: end,
    status: 'completed',
  ),
  frameworkVersion: version,
  reliability: null,
  engineVersion: null,
  dimensions: const [],
  criteria: [
    for (final c in criteria)
      StoredCriterion(
        criterionId: c['criterion_id']! as String,
        status: c['status']! as String,
        score: c['score'] as double?,
        method: method,
        evidenceIds: (c['evidence_ids']! as List).cast<String>(),
      ),
  ],
  recommendations: const [],
  evidence: withEvidence
      ? const [StoredEvidence(id: 'ev-1', source: 'manual_entry', provenance: 'Profil relevé (saisie)')]
      : const [],
);

AuditSummary summary(
  String id,
  String end, {
  String status = 'completed',
  String completedAt = '2026-12-01T00:00:00Z',
}) => AuditSummary(
  id: id,
  workspaceId: 'w',
  type: 'profile',
  platform: 'Instagram',
  periodStart: '2026-01-01',
  periodEnd: end,
  status: status,
  completedAt: completedAt,
);

void main() {
  final f = framework();

  group('comparaison d’audits (moteur, parité Web)', () {
    test('critères communs seulement, écarts triés, N/D jamais compté comme 0', () {
      final r = compare(f, detail(nov), detail(dec, start: '2026-12-01', end: '2026-12-30'))!;
      expect(r.result.comparable, isTrue);
      expect(r.result.commonCriteria, ['PROFILE_001', 'PROFILE_002', 'CONTENT_001']);
      expect(r.result.recomputedOnIntersection, isTrue);
      expect(
        [for (final c in r.changes) (c.criterionId, c.change)],
        [('CONTENT_001', -20.0), ('PROFILE_001', 10.0), ('PROFILE_002', 0.0)],
      );
    });

    test('non comparables : réseau, durée, référentiel, méthode ; données incomplètes', () {
      List<sc.ComparabilityIssue> issues(AuditDetail b) => compare(f, detail(nov), b)!.result.issues;
      expect(issues(detail(dec, platform: 'Facebook')), contains(sc.ComparabilityIssue.platformMismatch));
      expect(
        issues(detail(dec, start: '2026-12-01', end: '2026-12-07')),
        contains(sc.ComparabilityIssue.periodDurationMismatch),
      );
      expect(issues(detail(dec, version: '2.0.0')), contains(sc.ComparabilityIssue.frameworkVersionMismatch));
      expect(issues(detail(dec, method: 'ai')), contains(sc.ComparabilityIssue.modeMismatch));
      expect(compare(f, detail([crit('PROFILE_001', null)]), detail(dec))!.result.issues, [
        sc.ComparabilityIssue.noCommonCriteria,
      ]);
      expect(compare(f, detail(nov), detail(dec, withEvidence: false)), isNull);
    });

    test('audits antérieurs : terminés, plus récents d’abord, jamais l’audit lui-même', () {
      final cur = summary('cur', '2026-11-30');
      final list = [
        summary('a', '2026-09-30'),
        cur,
        summary('b', '2026-10-31'),
        summary('c', '2026-12-31'),
        summary('d', '2026-10-15', status: 'draft'),
        summary('e', '2026-11-30', completedAt: '2026-11-30T00:00:00Z'),
      ];
      expect([for (final s in earlierAudits(list, cur)) s.id], ['e', 'b', 'a']);
    });

    test('écarts affichés avec signe, comme le Web', () {
      expect(formatChange(10), '+10 points');
      expect(formatChange(-2.5), '-2,5 points');
      expect(formatChange(1), '+1 point');
      expect(formatChange(0), 'inchangé');
    });
  });

  group('parcours', () {
    Future<Fakes> start(WidgetTester tester, String auditId, {bool archived = false}) async {
      tester.view.physicalSize = const Size(412 * 3, 915 * 3);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final fakes = Fakes();
      final account = fakes.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
      fakes.onboard(account, name: 'Maison Lysa');
      final ws = fakes.workspaces.rows.single.summary.id;
      const base = {
        'platform': 'Instagram',
        'evidence': evidence,
        'sources': sources,
        'score': {'status': 'published', 'global_score': 60, 'coverage': 60, 'engine_version': 'test'},
      };
      fakes.audits
        ..seed('oct', ws, [], {
          ...base,
          'period_start': '2026-10-01',
          'period_end': '2026-10-31',
          'completed_at': '2026-11-01T10:00:00Z',
          'criteria': nov,
        })
        ..seed('nov-fb', ws, [], {
          ...base,
          'platform': 'Facebook',
          'period_start': '2026-11-01',
          'period_end': '2026-11-30',
          'completed_at': '2026-12-01T09:00:00Z',
          'criteria': nov,
        })
        ..seed('nov', ws, [], {
          ...base,
          'period_start': '2026-11-01',
          'period_end': '2026-11-30',
          'completed_at': '2026-12-01T10:00:00Z',
          'criteria': dec,
        });
      if (archived) fakes.workspaces.rows.single.update(archived: true);
      fakes.auth.restore(account);
      await tester.pumpWidget(StrateoApp(services: fakes.services));
      await tester.pumpAndSettle();
      GoRouter.of(tester.element(find.byType(Scaffold).first)).go('/audits/$auditId');
      await tester.pumpAndSettle();
      return fakes;
    }

    Future<void> reveal(WidgetTester tester, Finder finder) async {
      if (finder.evaluate().isEmpty) {
        await tester.scrollUntilVisible(finder, 300, scrollable: find.byType(Scrollable).first);
      }
      await tester.ensureVisible(finder.last);
      await tester.pumpAndSettle();
    }

    testWidgets('compare avec l’audit antérieur le plus récent, signale les non comparables', (tester) async {
      await start(tester, 'nov');
      await reveal(tester, find.text('Ces audits ne sont pas comparables'));
      expect(find.textContaining('même réseau'), findsOneWidget);
      final dropdown = find.byWidgetPredicate((w) => w is InputDecorator && w.decoration.labelText == 'Audit comparé');
      await reveal(tester, dropdown);
      await tester.tap(dropdown);
      await tester.pumpAndSettle();
      await tester.tap(find.textContaining('1 octobre 2026').last);
      await tester.pumpAndSettle();
      await reveal(tester, find.text('Comparaison sur 3 critères évalués dans les deux audits.'));
      expect(find.text('Scores recalculés sur les critères communs'), findsOneWidget);
      expect(find.textContaining('· -20 points'), findsOneWidget);
      expect(find.textContaining('· +10 points'), findsOneWidget);
      expect(find.textContaining('· inchangé'), findsOneWidget);
    });

    testWidgets('premier audit : aucune comparaison proposée', (tester) async {
      await start(tester, 'oct');
      await reveal(tester, find.textContaining('Aucun audit antérieur dans cet espace'));
    });

    testWidgets('suppression confirmée : audit et plan supprimés, retour à l’espace ; annulation et reprise', (
      tester,
    ) async {
      final fakes = await start(tester, 'nov');
      await fakes.plans.create({
        'id': 'plan-1',
        'workspace_id': fakes.workspaces.rows.single.summary.id,
        'audit_id': 'nov',
        'title': 'Plan',
        'horizon_days': 30,
        'tasks': [
          {'id': 't1', 'title': 'Tâche', 'priority_level': 'low'},
        ],
      });
      await reveal(tester, find.text('Supprimer l’audit'));
      await tester.tap(find.text('Supprimer l’audit'));
      await tester.pumpAndSettle();
      await reveal(tester, find.text('Annuler'));
      await tester.tap(find.text('Annuler'));
      await tester.pumpAndSettle();
      expect(fakes.audits.removeCalls, isEmpty);

      await reveal(tester, find.text('Supprimer l’audit'));
      await tester.tap(find.text('Supprimer l’audit'));
      await tester.pumpAndSettle();
      fakes.audits.failRemoveNext = DataErrorKind.network;
      await reveal(tester, find.text('Supprimer définitivement'));
      await tester.tap(find.text('Supprimer définitivement'));
      await tester.pumpAndSettle();
      await reveal(tester, find.text('Suppression impossible'));
      await tester.tap(find.text('Supprimer définitivement'));
      await tester.pumpAndSettle();
      expect(fakes.audits.saved.containsKey('nov'), isFalse);
      expect(fakes.plans.plans, isEmpty);
      expect(fakes.audits.saved.containsKey('oct'), isTrue);
      expect(find.text('Maison Lysa'), findsWidgets);
    });

    testWidgets('espace archivé : pas de suppression', (tester) async {
      await start(tester, 'nov', archived: true);
      await reveal(tester, find.text('Sources et limites'));
      await tester.scrollUntilVisible(find.text('Méthode'), 300, scrollable: find.byType(Scrollable).first);
      expect(find.text('Supprimer l’audit'), findsNothing);
    });
  });
}
