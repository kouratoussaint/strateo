import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/data/audits.dart';
import 'package:strateo_app/data/plans.dart';
import 'package:strateo_app/report/model.dart';
import 'package:strateo_app/report/render_pdf.dart';
import 'package:strateo_score_engine/strateo_score_engine.dart' as sc;

import 'support/fakes.dart';

ByteData bytes(String path) => ByteData.sublistView(File(path).readAsBytesSync());

final assets = ReportAssets(
  regular: bytes('assets/pdf/Inter-Regular.ttf'),
  semibold: bytes('assets/pdf/Inter-SemiBold.ttf'),
  symbol: File('assets/brand/symbole.png').readAsBytesSync(),
);

sc.Framework framework() => sc.Framework.fromJson(
  jsonDecode(File('assets/frameworks/reference.json').readAsStringSync()) as Map<String, Object?>,
);

StoredRecommendation rec(int i) => StoredRecommendation(
  id: 'r$i',
  criterionId: 'P01',
  observation: 'Constat $i : la bio ne précise pas comment commander',
  action: 'Action $i : ajouter un lien WhatsApp et les horaires d’ouverture dans la bio',
  priority: 90.0 - i,
  priorityLevel: i == 0 ? 'very_high' : 'medium',
  costFcfa: i == 0 ? 0 : null,
  effort: 'low',
  kpi: 'Clics sur le lien',
  basis: 'observation',
  status: i == 0 ? 'accepted' : 'open',
);

AuditDetail audit({
  String scoreStatus = 'partial',
  double? globalScore = 61.25,
  double? coverage = 52.5,
  double? reliability = 0.8,
  List<StoredRecommendation>? recommendations,
}) => AuditDetail(
  summary: AuditSummary(
    id: 'a1',
    workspaceId: 'w1',
    type: 'full',
    platform: 'Instagram',
    periodStart: '2026-11-01',
    periodEnd: '2026-11-30',
    status: 'completed',
    completedAt: '2026-12-02T10:00:00Z',
    scoreStatus: scoreStatus,
    globalScore: globalScore,
    coverage: coverage,
  ),
  frameworkVersion: '1.0.0-draft',
  reliability: reliability,
  engineVersion: 'strateo-core-0.1.0',
  dimensions: const [
    StoredDimension(dimensionId: 'profile', excluded: false, score: 70, coverage: 100),
    StoredDimension(dimensionId: 'engagement', excluded: false, coverage: 0),
  ],
  criteria: const [
    StoredCriterion(
      criterionId: 'P01',
      status: 'evaluated',
      score: 70,
      justification: 'Bio présente, sans appel à l’action.',
    ),
    StoredCriterion(criterionId: 'P02', status: 'unavailable'),
    StoredCriterion(criterionId: 'P03', status: 'not_applicable'),
  ],
  recommendations: recommendations ?? [rec(0), rec(1)],
  evidence: const [
    StoredEvidence(id: 'e1', source: 'manual_entry', provenance: 'Profil Instagram relevé le 2 décembre 2026 (saisie)'),
    StoredEvidence(id: 'e2', source: 'manual_entry', provenance: 'Profil Instagram relevé le 2 décembre 2026 (saisie)'),
  ],
);

const plan = ActionPlan(
  id: 'p1',
  workspaceId: 'w1',
  auditId: 'a1',
  title: 'Plan d’action sur 30 jours',
  horizonDays: 30,
  tasks: [
    ActionTask(
      id: 't1',
      title: 'Constat 0',
      description: 'Ajouter un lien',
      status: 'done',
      priorityLevel: 'very_high',
      dueAt: '2026-12-09T12:00:00Z',
    ),
    ActionTask(
      id: 't2',
      title: 'Publier trois fois par semaine',
      status: 'cancelled',
      priorityLevel: 'low',
      dueAt: '2027-01-01T12:00:00Z',
    ),
    ActionTask(
      id: 't3',
      title: 'Répondre aux messages sous 24 h',
      status: 'todo',
      priorityLevel: 'medium',
      dueAt: '2026-12-23T12:00:00Z',
    ),
  ],
);

ReportModel model({AuditDetail? a, ActionPlan? p, bool withPlan = true, String? preparedBy = 'Awa Ouédraogo'}) =>
    buildReport(
      audit: a ?? audit(),
      plan: withPlan ? (p ?? plan) : null,
      workspaceName: 'Maison Lysa',
      preparedBy: preparedBy,
      generatedAt: DateTime.utc(2026, 12, 2, 15, 30),
      timezone: 'Africa/Ouagadougou',
      framework: null,
    );

List<String> texts(List<ReportBlock> blocks) => [
  for (final b in blocks)
    ...switch (b) {
      ReportParagraph(:final text) => [text],
      ReportSubheading(:final text) => [text],
      ReportFacts(:final rows) => [for (final (k, v) in rows) '$k: $v'],
      ReportTable(:final rows) => [for (final r in rows) r.join(' | ')],
      ReportItem(:final tag, :final title, :final lines) => [tag ?? '', title, ...lines],
    },
];

void main() {
  group('contenu du rapport (mêmes textes que le Web)', () {
    test('synthèse fidèle : score partiel, N/D jamais remplacé par 0, comptes réels', () {
      final m = model();
      expect(m.title, 'Rapport d’audit — Audit complet');
      expect(m.meta, contains(('Préparé par', 'Awa Ouédraogo')));
      expect(m.meta, contains(('Période analysée', 'du 1 novembre 2026 au 30 novembre 2026')));
      expect(m.meta, contains(('Rapport généré le', '2 décembre 2026 à 15:30')));
      final synth = texts(m.sections[0].blocks);
      expect(synth.first, 'Stratéo Score : 61 / 100 — À améliorer');
      expect(synth, contains('Score partiel : moins de 80 % des critères du périmètre ont pu être évalués.'));
      expect(synth, contains('Critères évalués: 1 sur 2 dans le périmètre de l’audit'));
      expect(synth, contains('Engagement | N/D | 0 %'));
      final criteria = texts(m.sections[3].blocks).join('\n');
      expect(criteria, contains('| N/D |'));
      expect(criteria, contains('70 / 100'));
      expect(criteria, isNot(matches(RegExp(r'(^|[^\d,])0 / 100'))));
      expect(criteria, isNot(contains('P03')));
    });

    test('score non publiable : N/D et raison, jamais de valeur', () {
      final synth = texts(
        model(a: audit(scoreStatus: 'insufficient_coverage', globalScore: null, coverage: 20, reliability: null))
            .sections[0]
            .blocks,
      );
      expect(synth.take(2), [
        'Stratéo Score : N/D',
        'Données insuffisantes pour publier un score : moins de 40 % des critères ont pu être évalués.',
      ]);
      expect(synth, contains('Fiabilité indicative: N/D'));
    });

    test('recommandations et plan : priorités, coûts, progression réelle', () {
      final m = model();
      final recs = texts(m.sections[1].blocks);
      expect(m.sections[1].heading, 'Recommandations (2)');
      expect(recs, contains('Priorité très haute'));
      expect(recs, contains('Retenue dans le plan d’action'));
      expect(recs.join('\n'), allOf(contains('Sans coût direct'), contains('Coût non estimé')));
      final planTexts = texts(m.sections[2].blocks);
      expect(planTexts.first, 'Plan d’action sur 30 jours : 1 tâche terminée sur 2');
      expect(planTexts, contains('Abandonnée'));
      expect(texts(model(withPlan: false).sections[2].blocks), [
        'Aucun plan d’action n’a encore été créé pour cet audit.',
      ]);
    });

    test('sources dédupliquées, méthode et limites ; critères nommés par le référentiel', () {
      final src = texts(model().sections[4].blocks);
      expect(src.where((t) => t.startsWith('•')), hasLength(1));
      expect(
        src.join('\n'),
        allOf(contains('sans intelligence artificielle'), contains('ne garantissent ni ventes ni résultats')),
      );
      final f = framework();
      final id = f.dimensions.first.criteria.first.id;
      final named = buildReport(
        audit: AuditDetail(
          summary: audit().summary,
          frameworkVersion: '1.0.0-draft',
          reliability: null,
          engineVersion: null,
          dimensions: const [],
          criteria: [StoredCriterion(criterionId: id, status: 'unavailable')],
          recommendations: const [],
          evidence: const [],
        ),
        plan: null,
        workspaceName: 'X',
        preparedBy: null,
        generatedAt: DateTime.utc(2026),
        timezone: 'UTC',
        framework: f,
      );
      expect(texts(named.sections[3].blocks).join('\n'), isNot(contains('$id |')));
      expect(named.meta.any((m) => m.$1 == 'Préparé par'), isFalse);
    });

    test('nom de fichier et date de génération', () {
      expect(reportFileName('Maison Lysa — Ouaga', '2026-11-30'), 'strateo-rapport-maison-lysa-ouaga-2026-11-30.pdf');
      expect(reportFileName('Élégance Côte', '2026-11-30'), 'strateo-rapport-elegance-cote-2026-11-30.pdf');
      expect(reportFileName('漢字', '2026-11-30'), 'strateo-rapport-espace-2026-11-30.pdf');
      expect(formatGeneratedAt(DateTime.utc(2026, 12, 2, 23, 30), 'Africa/Douala'), '3 décembre 2026 à 00:30');
      expect(formatGeneratedAt(DateTime.utc(2026, 12, 2, 9, 5), 'Mars/Olympus'), '2 décembre 2026 à 09:05 (UTC)');
    });

    test('caractères non dessinables remplacés, contrôles retirés', () {
      final supported = 'Pagnes à '.runes.toSet();
      expect(printable('Pagnes 🌸\tà', supported), 'Pagnes □ à');
    });
  });

  group('PDF', () {
    test('polices et symbole identiques au Web', () {
      for (final f in ['pdf/Inter-Regular.ttf', 'pdf/Inter-SemiBold.ttf']) {
        expect(File('assets/$f').readAsBytesSync(), File('../web/public/$f').readAsBytesSync(), reason: f);
      }
      expect(
        File('assets/brand/symbole.png').readAsBytesSync(),
        File('../web/public/pdf/symbole.png').readAsBytesSync(),
      );
    });

    test('rendu réel : PDF valide, plusieurs pages, moins de 5 s', () async {
      final m = model(
        a: audit(recommendations: [for (var i = 0; i < 24; i++) rec(i)]),
        preparedBy: 'Awa 🌸',
      );
      final watch = Stopwatch()..start();
      final pdf = await renderReportPdf(m, assets, DateTime.utc(2026, 12, 2, 15, 30));
      watch.stop();
      // ignore: avoid_print
      print('Rapport PDF (Android) : ${watch.elapsedMilliseconds} ms');
      expect(watch.elapsedMilliseconds, lessThan(5000));
      expect(ascii.decode(pdf.sublist(0, 5)), '%PDF-');
      expect(latin1.decode(pdf.sublist(pdf.length - 7)).trim(), endsWith('%%EOF'));
      final pages = RegExp(r'/Type\s*/Page\b').allMatches(latin1.decode(pdf)).length;
      expect(pages, greaterThanOrEqualTo(3));
      expect(pdf.length, lessThan(400000));
      if (Platform.environment['STRATEO_PDF_OUT'] case final out?) File(out).writeAsBytesSync(pdf);
    });
  });

  group('parcours', () {
    Future<Fakes> start(WidgetTester tester) async {
      tester.view.physicalSize = const Size(412 * 3, 915 * 3);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final f = Fakes();
      final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
      f.onboard(account, name: 'Maison Lysa');
      f.audits.seed('audit-1', f.workspaces.rows.single.summary.id, [
        {
          'criterion_id': 'P01',
          'observation': 'Bio sans appel à l’action',
          'action': 'Ajouter un lien',
          'priority': 80,
          'priority_level': 'high',
          'effort': 'low',
        },
      ]);
      f.auth.restore(account);
      await tester.pumpWidget(StrateoApp(services: f.services));
      await tester.pumpAndSettle();
      GoRouter.of(tester.element(find.byType(Scaffold).first)).go('/audits/audit-1');
      await tester.pumpAndSettle();
      return f;
    }

    Future<void> share(WidgetTester tester) async {
      await tester.runAsync(() async {
        await tester.tap(find.text('Partager le rapport PDF'));
        // Le message précédent (nouvelle tentative) disparaît au premier rendu qui suit le toucher.
        await tester.pump();
        for (
          var i = 0;
          i < 100 && find.textContaining(RegExp('Rapport prêt|Rapport non généré')).evaluate().isEmpty;
          i++
        ) {
          await Future<void>.delayed(const Duration(milliseconds: 50));
          await tester.pump();
        }
      });
      await tester.pumpAndSettle();
    }

    testWidgets('génère le PDF sur l’appareil et le propose au partage', (tester) async {
      final f = await start(tester);
      expect(find.text('Partager le rapport PDF'), findsOneWidget);
      await share(tester);
      expect(find.text('Rapport prêt : strateo-rapport-maison-lysa-2026-11-30.pdf'), findsOneWidget);
      final (pdf, name) = f.reportSharer.shared.single;
      expect(name, 'strateo-rapport-maison-lysa-2026-11-30.pdf');
      expect(ascii.decode(pdf.sublist(0, 5)), '%PDF-');
    });

    testWidgets('échec du partage : message clair, nouvelle tentative possible', (tester) async {
      final f = await start(tester);
      f.reportSharer.failNext = true;
      await share(tester);
      expect(find.text('Rapport non généré'), findsOneWidget);
      await share(tester);
      expect(find.text('Rapport non généré'), findsNothing);
      expect(f.reportSharer.shared, hasLength(1));
    });
  });
}
