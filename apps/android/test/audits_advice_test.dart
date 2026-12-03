import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/data/audit_lists.dart';
import 'package:strateo_app/data/audits.dart';
import 'package:strateo_app/data/profiles.dart';
import 'package:strateo_app/data/workspaces.dart';

import 'support/fakes.dart';

Future<Fakes> start(
  WidgetTester tester, {
  AccountMode mode = AccountMode.smm,
  void Function(Fakes f, FakeWorkspaceRow ws)? seed,
  String path = '/audits',
  double textScale = 1,
  double height = 915,
}) async {
  tester.view.physicalSize = Size(412 * 3, height * 3);
  tester.view.devicePixelRatio = 3;
  tester.platformDispatcher.textScaleFactorTestValue = textScale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final f = Fakes();
  final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
  f.onboard(account, mode: mode, name: 'Boutique Awa');
  final ws = f.workspaces.rows.single;
  seed?.call(f, ws);
  f.auth.restore(account);
  await tester.pumpWidget(StrateoApp(services: f.services));
  await tester.pumpAndSettle();
  if (path != '/') {
    GoRouter.of(tester.element(find.byType(Scaffold).first)).go(path);
    await tester.pumpAndSettle();
  }
  return f;
}

String location(WidgetTester tester) => GoRouter.of(tester.element(find.byType(Scaffold).first)).state.matchedLocation;

Future<void> reveal(WidgetTester tester, Finder finder) async {
  if (finder.evaluate().isEmpty) {
    await tester.scrollUntilVisible(finder, 300, scrollable: find.byType(Scrollable).first);
  }
  await tester.ensureVisible(finder.first);
  await tester.pumpAndSettle();
}

Future<void> tap(WidgetTester tester, Finder finder) async {
  await reveal(tester, finder);
  await tester.tap(finder.first);
  await tester.pumpAndSettle();
}

Finder field(String label) => find.byWidgetPredicate((w) => w is InputDecorator && w.decoration.labelText == label);

/// Entrée d'une liste ouverte (et non un texte identique ailleurs, comme l'onglet « Profil »).
Finder menuItem(String option) =>
    find.descendant(of: find.byWidgetPredicate((w) => w is DropdownMenuItem), matching: find.text(option)).last;

Future<void> choose(WidgetTester tester, String label, String option) async {
  await tap(tester, field(label));
  await tester.tap(menuItem(option));
  await tester.pumpAndSettle();
}

Future<void> navTo(WidgetTester tester, String label) async {
  await tester.tap(find.descendant(of: find.byType(NavigationBar), matching: find.text(label)));
  await tester.pumpAndSettle();
}

int selectedTab(WidgetTester tester) => tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex;

/// Deux clients actifs et un archivé, avec des audits de types et de dates différents.
void withClients(Fakes f, FakeWorkspaceRow ws) {
  f.workspaces.rows
    ..add(
      FakeWorkspaceRow(
        ws.ownerId,
        const WorkspaceSummary(id: 'ws-baobab', name: 'Maquis Le Baobab', type: WorkspaceType.client),
      ),
    )
    ..add(
      FakeWorkspaceRow(
        ws.ownerId,
        const WorkspaceSummary(id: 'ws-ancien', name: 'Ancien client', type: WorkspaceType.client, archived: true),
      ),
    );
  f.audits
    ..seed('a-awa-oct', ws.summary.id, [], {
      'platform': 'Instagram',
      'period_start': '2026-10-01',
      'period_end': '2026-10-31',
      'completed_at': '2026-11-01T10:00:00Z',
    })
    ..seed('a-baobab', 'ws-baobab', [], {
      'type': 'full',
      'platform': 'Facebook',
      'score': {'status': 'partial', 'global_score': 61.2, 'coverage': 72, 'engine_version': 'test'},
    })
    ..seed('a-ancien', 'ws-ancien', [], {'platform': 'TikTok'});
}

Map<String, Object?> rec(String observation, String level, double priority, String effort) => {
  'criterion_id': 'PROFILE_001',
  'rule_id': 'R',
  'observation': observation,
  'action': 'Action : $observation',
  'priority': priority,
  'priority_level': level,
  'effort': effort,
  'kpi': null,
};

/// Deux clients actifs (un ancien et un nouvel audit pour le premier) et un client archivé.
void withAdvice(Fakes f, FakeWorkspaceRow ws) {
  f.workspaces.rows
    ..add(
      FakeWorkspaceRow(
        ws.ownerId,
        const WorkspaceSummary(id: 'ws-baobab', name: 'Maquis Le Baobab', type: WorkspaceType.client),
      ),
    )
    ..add(
      FakeWorkspaceRow(
        ws.ownerId,
        const WorkspaceSummary(id: 'ws-ancien', name: 'Ancien client', type: WorkspaceType.client, archived: true),
      ),
    );
  f.audits
    ..seed(
      'awa-oct',
      ws.summary.id,
      [rec('Conseil dépassé', 'very_high', 99, 'low')],
      {'completed_at': '2026-11-01T10:00:00Z'},
    )
    ..seed(
      'awa-nov',
      ws.summary.id,
      [rec('Bio sans appel à l’action', 'high', 80, 'low'), rec('Publications irrégulières', 'medium', 50, 'medium')],
      {'completed_at': '2026-12-01T10:00:00Z'},
    )
    ..seed(
      'baobab-nov',
      'ws-baobab',
      [rec('Photo de profil absente', 'very_high', 95, 'low'), rec('Pas de prix affichés', 'low', 20, 'high')],
      {'type': 'full', 'completed_at': '2026-12-02T09:00:00Z'},
    )
    ..seed('ancien', 'ws-ancien', [rec('Conseil d’un client archivé', 'very_high', 100, 'low')])
    ..accepted.add('awa-nov-r0');
}

List<String> auditTitles(WidgetTester tester) => [
  for (final t in tester.widgetList<ListTile>(find.byType(ListTile))) (t.title! as Text).data!,
];

/// Constats affichés, dans l'ordre (le texte « Action : … » de chaque conseil).
List<String> adviceShown(WidgetTester tester) => [
  for (final t in tester.widgetList<Text>(find.byType(Text)))
    if (t.data?.startsWith('Action : ') ?? false) t.data!.substring('Action : '.length),
];

void main() {
  group('sélection et filtres (parité Web)', () {
    AuditListItem audit(String id, String ws, {String status = 'completed', String? done, bool archived = false}) =>
        AuditListItem(
          summary: AuditSummary(
            id: id,
            workspaceId: ws,
            type: 'profile',
            platform: 'Instagram',
            periodStart: '2026-11-01',
            periodEnd: '2026-11-30',
            status: status,
            completedAt: done,
          ),
          workspaceName: ws == 'w1' ? 'Maquis Le Baobab' : 'Élan Boutique',
          workspaceArchived: archived,
        );

    test('dernier audit terminé par espace actif, quel que soit l’ordre ; partiel compté ; repli sur la période', () {
      final list = [
        audit('ancien', 'w1', done: '2026-11-02T08:00:00Z'),
        audit('recent', 'w1', done: '2026-12-01T08:00:00+00:00'),
        audit('autre', 'w2', status: 'partial', done: '2026-11-20T08:00:00Z'),
        audit('brouillon', 'w2', status: 'draft', done: '2026-12-02T08:00:00Z'),
        audit('archive', 'w3', archived: true, done: '2026-12-02T08:00:00Z'),
      ];
      expect([for (final a in latestAuditPerWorkspace(list)) a.summary.id], ['autre', 'recent']);
      expect([for (final a in latestAuditPerWorkspace(list.reversed.toList())) a.summary.id], ['autre', 'recent']);
      expect(
        [
          for (final a in latestAuditPerWorkspace([audit('a', 'w1'), audit('b', 'w1', done: '2026-12-01T00:00:00Z')]))
            a.summary.id,
        ],
        ['b'],
      );
      expect(latestAuditPerWorkspace(const []), isEmpty);
    });

    test('options d’espace triées sans accents ; filtres d’audits et de conseils cumulables', () {
      final list = [audit('a', 'w1'), audit('b', 'w2'), audit('c', 'w1')];
      expect(workspaceFilterOptions(list), [
        (value: '', label: 'Tous les espaces'),
        (value: 'w2', label: 'Élan Boutique'),
        (value: 'w1', label: 'Maquis Le Baobab'),
      ]);
      expect(filterAudits(list, const AuditFilters()).length, 3);
      expect([for (final a in filterAudits(list, const AuditFilters(workspaceId: 'w1'))) a.summary.id], ['a', 'c']);
      expect(filterAudits(list, const AuditFilters(type: 'visual')), isEmpty);
      expect(const AuditFilters().active, isFalse);
      expect(const AdviceFilters(effort: 'high').active, isTrue);

      AdviceItem item(
        String id, {
        String ws = 'w1',
        String? level = 'medium',
        String? effort = 'low',
        String status = 'open',
      }) => AdviceItem(
        recommendation: StoredRecommendation(
          id: id,
          observation: 'o',
          action: 'a',
          priorityLevel: level,
          effort: effort,
          status: status,
        ),
        auditId: 'a1',
        workspaceId: ws,
      );
      final items = [
        item('r1'),
        item('r2', ws: 'w2', level: 'very_high', effort: 'high'),
        item('r3', level: 'very_high', status: 'accepted'),
        item('r4', level: null, effort: null),
      ];
      List<String> ids(AdviceFilters f) => [for (final r in filterAdvice(items, f)) r.recommendation.id];
      expect(ids(const AdviceFilters()), ['r1', 'r2', 'r3', 'r4']);
      expect(ids(const AdviceFilters(priority: 'very_high')), ['r2', 'r3']);
      expect(ids(const AdviceFilters(priority: 'very_high', workspaceId: 'w1')), ['r3']);
      expect(ids(const AdviceFilters(effort: 'low')), ['r1', 'r3']);
      expect(ids(const AdviceFilters(status: 'accepted')), ['r3']);
      expect(ids(const AdviceFilters(status: 'done')), isEmpty);
    });
  });

  group('écran Audits', () {
    testWidgets('tous les espaces, filtres, puis résultat avec l’onglet Audits actif', (tester) async {
      await start(tester, seed: withClients, height: 1400);
      expect(find.text('3 audits'), findsOneWidget);
      expect(auditTitles(tester), ['Profil · TikTok', 'Audit complet · Facebook', 'Profil · Instagram']);
      expect(
        find.text('Ancien client (espace archivé)\nPériode du 1 novembre 2026 au 30 novembre 2026'),
        findsOneWidget,
      );
      expect(
        find.text('Maquis Le Baobab\nPériode du 1 novembre 2026 au 30 novembre 2026\nScore partiel'),
        findsOneWidget,
      );
      expect(find.text('Boutique Awa\nPériode du 1 octobre 2026 au 31 octobre 2026'), findsOneWidget);
      // Anneau de score (ADR-0055) : valeur exacte annoncée, N/D jamais affiché comme 0.
      bool ringLabel(Widget w, String label) => w is Semantics && w.properties.label == label;
      expect(find.byWidgetPredicate((w) => ringLabel(w, '61,2 / 100')), findsOneWidget);
      expect(find.byWidgetPredicate((w) => ringLabel(w, 'Score non publié')), findsNWidgets(2));

      await choose(tester, 'Espace', 'Maquis Le Baobab');
      expect(auditTitles(tester), ['Audit complet · Facebook']);
      expect(find.text('1 audit correspondant aux filtres'), findsOneWidget);
      await choose(tester, 'Type d’audit', 'Profil');
      expect(find.text('Aucun audit ne correspond à ces filtres.'), findsOneWidget);
      await tap(tester, find.text('Effacer les filtres'));
      expect(find.text('3 audits'), findsOneWidget);

      await tap(tester, find.text('Audit complet · Facebook'));
      expect(location(tester), '/audits/a-baobab');
      expect(find.byTooltip('Retour'), findsOneWidget);
      expect(selectedTab(tester), 2);
      await tester.tap(find.byTooltip('Retour'));
      await tester.pumpAndSettle();
      expect(location(tester), '/audits');
    });

    testWidgets('lancement : choix parmi les espaces actifs seulement', (tester) async {
      await start(tester, seed: withClients);
      await tap(tester, field('Espace à auditer'));
      expect(find.text('Ancien client'), findsNothing);
      await tester.tap(menuItem('Maquis Le Baobab'));
      await tester.pumpAndSettle();
      await tap(tester, find.text('Nouvel audit'));
      expect(location(tester), '/espaces/ws-baobab/audits/nouveau');
    });

    testWidgets('entreprise sans audit : état vide, lancement direct, onglet de navigation', (tester) async {
      final f = await start(tester, mode: AccountMode.business, path: '/');
      await navTo(tester, 'Audits');
      expect(find.text('Aucun audit pour l’instant'), findsOneWidget);
      expect(field('Espace'), findsNothing);
      expect(find.text('Pour l’espace Boutique Awa.'), findsOneWidget);
      await tap(tester, find.text('Nouvel audit'));
      expect(location(tester), '/espaces/${f.workspaces.rows.single.summary.id}/audits/nouveau');
    });

    testWidgets('aucun espace actif : invitation à ajouter un client', (tester) async {
      await start(tester, seed: (f, ws) => ws.update(archived: true));
      expect(find.text('Aucun espace actif à auditer.'), findsOneWidget);
      await tap(tester, find.text('Ajouter un client'));
      expect(location(tester), '/clients');
    });

    testWidgets('liste indisponible puis reprise', (tester) async {
      await start(tester, seed: (f, ws) => withClients(f..audits.failListAll = 1, ws));
      expect(find.text('Audits indisponibles'), findsOneWidget);
      await tap(tester, find.text('Réessayer'));
      expect(find.text('3 audits'), findsOneWidget);
    });
  });

  group('écran Conseils', () {
    testWidgets('dernier audit de chaque espace actif, par priorité, avec son audit', (tester) async {
      // Écran haut : toute la liste est construite.
      final f = await start(tester, seed: withAdvice, path: '/conseils', height: 2400);
      expect(adviceShown(tester), [
        'Photo de profil absente',
        'Bio sans appel à l’action',
        'Publications irrégulières',
        'Pas de prix affichés',
      ]);
      expect(f.audits.adviceCalls.last, ['awa-nov', 'baobab-nov']);
      expect(find.text('Conseil dépassé'), findsNothing);
      expect(find.textContaining('client archivé'), findsNothing);
      expect(find.text('4 conseils'), findsOneWidget);
      expect(find.text('Priorité très haute'), findsWidgets);
      expect(find.text('Retenue dans le plan'), findsOneWidget);
      await tap(tester, find.text('Maquis Le Baobab · Audit complet du 2 décembre 2026'));
      expect(location(tester), '/audits/baobab-nov');
    });

    testWidgets('filtres cumulables et effacement', (tester) async {
      await start(tester, seed: withAdvice, path: '/conseils', height: 2400);
      await choose(tester, 'Espace', 'Maquis Le Baobab');
      expect(find.text('2 conseils correspondant aux filtres'), findsOneWidget);
      await choose(tester, 'Effort', 'Effort important');
      expect(find.text('1 conseil correspondant aux filtres'), findsOneWidget);
      await reveal(tester, find.text('Action : Pas de prix affichés'));
      await choose(tester, 'Priorité', 'Priorité très haute');
      expect(find.text('Aucun conseil ne correspond à ces filtres.'), findsOneWidget);
      await tap(tester, find.text('Effacer les filtres'));
      expect(find.text('4 conseils'), findsOneWidget);
      await choose(tester, 'État', 'Retenues dans un plan');
      expect(find.text('1 conseil correspondant aux filtres'), findsOneWidget);
      expect(adviceShown(tester), ['Bio sans appel à l’action']);
    });

    testWidgets('sans audit terminé : état vide vers l’écran Audits ; aucune demande de conseils', (tester) async {
      final f = await start(tester, path: '/');
      await navTo(tester, 'Conseils');
      expect(find.text('Aucun conseil pour l’instant'), findsOneWidget);
      expect(f.audits.adviceCalls, isEmpty);
      await tap(tester, find.text('Lancer un audit'));
      expect(location(tester), '/audits');
    });

    testWidgets('audit sans recommandation justifiable : le dit, sans rien inventer', (tester) async {
      await start(tester, seed: (f, ws) => f.audits.seed('vide', ws.summary.id, []), path: '/conseils');
      expect(
        find.text('Les derniers audits n’ont produit aucune recommandation justifiable par leurs données.'),
        findsOneWidget,
      );
      expect(field('Priorité'), findsNothing);
    });

    testWidgets('conseils indisponibles puis reprise', (tester) async {
      await start(tester, seed: (f, ws) => withAdvice(f..audits.failAdvice = 1, ws), path: '/conseils');
      expect(find.text('Conseils indisponibles'), findsOneWidget);
      await tap(tester, find.text('Réessayer'));
      expect(find.text('4 conseils'), findsOneWidget);
    });
  });

  group('accessibilité', () {
    for (final path in ['/audits', '/conseils']) {
      testWidgets('$path : cibles tactiles, libellés et contraste', (tester) async {
        final handle = tester.ensureSemantics();
        await start(tester, seed: path == '/audits' ? withClients : withAdvice, path: path);
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        await expectLater(tester, meetsGuideline(textContrastGuideline));
        handle.dispose();
      });

      testWidgets('$path : texte agrandi à 200 % sans débordement', (tester) async {
        await start(tester, seed: path == '/audits' ? withClients : withAdvice, path: path, textScale: 2);
        expect(tester.takeException(), isNull);
        expect(find.text(path == '/audits' ? 'Audits réalisés' : 'Conseils'), findsWidgets);
      });
    }
  });
}
