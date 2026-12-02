import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/data/brand.dart';
import 'package:strateo_app/data/profiles.dart';
import 'package:strateo_app/data/social.dart';
import 'package:strateo_app/data/workspace_detail.dart';

import 'support/fakes.dart';

/// Texte agrandi à 200 % (phase 10, WCAG 1.4.4) sur un petit téléphone (360 × 740 dp) : chaque écran est parcouru
/// jusqu'en bas, sans débordement ni texte coupé signalé par le moteur de rendu.
void main() {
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
  ];

  Finder field(String label) => find.byWidgetPredicate(
    (w) => w is TextField && (w.decoration?.labelText == label || w.decoration?.labelText == '$label *'),
  );

  /// Parcourt de haut en bas chaque zone défilante verticale de l'écran.
  Future<void> sweep(WidgetTester tester, String screen) async {
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull, reason: screen);
    final scrollables = find.byWidgetPredicate(
      (w) => w is Scrollable && (w.axisDirection == AxisDirection.down || w.axisDirection == AxisDirection.up),
    );
    for (var i = 0; i < scrollables.evaluate().length; i++) {
      final state = tester.state<ScrollableState>(scrollables.at(i));
      for (var step = 0; step < 80; step++) {
        final position = state.position;
        if (position.pixels >= position.maxScrollExtent) break;
        position.jumpTo((position.pixels + 300).clamp(0, position.maxScrollExtent));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull, reason: '$screen (défilement ${position.pixels.round()} dp)');
      }
      state.position.jumpTo(0);
      await tester.pumpAndSettle();
    }
  }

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

  Future<void> go(WidgetTester tester, String path) async {
    GoRouter.of(tester.element(find.byType(Scaffold).first)).go(path);
    await tester.pumpAndSettle();
  }

  /// Espace bien rempli : audit avec conseils, objectifs (dont un atteint), profils, kit de marque, notifications.
  void rich(Fakes f, String ws) {
    f.audits.seed('audit-1', ws, [for (final r in recs) Map.of(r)]);
    final row = f.workspaces.rows.single;
    row.objectives.addAll(const [
      Objective(
        id: 'o1',
        objective: 'Recevoir plus de commandes sur WhatsApp chaque semaine',
        metric: 'Commandes reçues sur WhatsApp',
        target: 25,
        deadline: '2027-03-31',
      ),
      Objective(id: 'o2', objective: 'Faire connaître la nouvelle collection', status: ObjectiveStatus.achieved),
    ]);
    row.socials.add(
      const SocialAccount(
        id: 's1',
        platform: Platform.instagram,
        profileUrl: 'https://www.instagram.com/maison.lysa.ouagadougou/',
        handle: '@maison.lysa.ouagadougou',
      ),
    );
    f.brand.kits[ws] = const BrandKit(palette: ['#041B3D', '#FFFFFF', '#E8A33D'], fonts: ['Inter', 'Playfair Display']);
    f.notifications
      ..add(
        f.workspaces.rows.single.ownerId,
        type: 'task_due',
        title: 'Tâche à faire avant demain : ajouter le logo en photo de profil',
        body: 'Plan d’action de Maison Lysa',
        workspaceId: ws,
      )
      ..add(f.workspaces.rows.single.ownerId, type: 'sync_completed', title: 'Audit envoyé', workspaceId: ws);
  }

  Future<Fakes> start(
    WidgetTester tester, {
    AccountMode? mode = AccountMode.business,
    bool signedIn = true,
    void Function(Fakes f, String workspaceId)? seed,
  }) async {
    tester.view.physicalSize = const Size(360 * 3, 740 * 3);
    tester.view.devicePixelRatio = 3;
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    final f = Fakes();
    final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
    if (mode != null) {
      f.onboard(account, mode: mode, name: 'Maison Lysa');
      seed?.call(f, f.workspaces.rows.single.summary.id);
    }
    if (signedIn) f.auth.restore(account);
    await tester.pumpWidget(StrateoApp(services: f.services));
    await tester.pumpAndSettle();
    return f;
  }

  group('texte agrandi à 200 %', () {
    for (final path in [
      '/connexion',
      '/inscription',
      '/mot-de-passe-oublie',
      '/nouveau-mot-de-passe',
      '/confidentialite',
    ]) {
      testWidgets('déconnecté $path', (tester) async {
        await start(tester, signedIn: false);
        await go(tester, path);
        await sweep(tester, path);
      });
    }

    testWidgets('premier accueil', (tester) async {
      await start(tester, mode: null);
      await sweep(tester, 'choix du mode');
      await tapText(tester, 'Entreprise');
      await tapText(tester, 'Continuer');
      await sweep(tester, 'premier espace');
    });

    for (final path in ['/', '/audits', '/conseils', '/profil', '/aide', '/notifications']) {
      testWidgets('connecté $path', (tester) async {
        await start(tester, seed: rich);
        await go(tester, path);
        await sweep(tester, path);
      });
    }

    testWidgets('outils, chaque onglet', (tester) async {
      await start(tester);
      await go(tester, '/outils');
      for (final tab in ['Texte', 'Visuel', 'Palette', 'Calculateur']) {
        await tester.tap(find.text(tab).first);
        await tester.pumpAndSettle();
        await sweep(tester, 'outils $tab');
      }
    });

    testWidgets('clients (mode SMM)', (tester) async {
      await start(tester, mode: AccountMode.smm, seed: rich);
      await go(tester, '/clients');
      await sweep(tester, '/clients');
      await tapText(tester, 'Ajouter un client');
      await sweep(tester, 'formulaire d’ajout d’un client');
      await tapText(tester, 'Ajouter le client');
      await sweep(tester, 'formulaire d’ajout d’un client, erreurs affichées');
    });

    testWidgets('fiche d’un espace client (mode SMM, lecture seule comprise)', (tester) async {
      final f = await start(tester, mode: AccountMode.smm, seed: rich);
      await go(tester, '/espaces/${f.workspaces.rows.single.summary.id}');
      await sweep(tester, 'fiche d’un client');
    });

    testWidgets('fiche d’un espace', (tester) async {
      final f = await start(tester, seed: rich);
      await go(tester, '/espaces/${f.workspaces.rows.single.summary.id}');
      await sweep(tester, 'fiche de l’espace');
      // Formulaires envoyés vides : messages d'erreur sous les champs.
      await tapText(tester, 'Ajouter l’objectif');
      await tapText(tester, 'Ajouter le profil');
      await sweep(tester, 'fiche de l’espace, erreurs affichées');
    });

    testWidgets('audit enregistré, plan d’action', (tester) async {
      await start(tester, seed: rich);
      await go(tester, '/audits/audit-1');
      await sweep(tester, 'audit');
      await reveal(tester, find.textContaining('Créer le plan'));
      await tester.tap(find.textContaining('Créer le plan').last);
      await tester.pumpAndSettle();
      await sweep(tester, 'audit avec plan');
    });

    testWidgets('nouvel audit, les quatre étapes puis le résultat', (tester) async {
      final f = await start(tester);
      await go(tester, '/espaces/${f.workspaces.rows.single.summary.id}/audits/nouveau');
      await sweep(tester, 'étape 1');
      await enter(tester, 'Début de la période (AAAA-MM-JJ)', '2026-11-01');
      await enter(tester, 'Fin de la période (AAAA-MM-JJ)', '2026-11-30');
      await tapText(tester, 'Continuer');
      await sweep(tester, 'étape 2');
      await enter(tester, 'Nom affiché du profil', 'Maison Lysa');
      await enter(tester, 'Bio ou description', 'Pagnes tissés à Ouagadougou. Commandez sur WhatsApp.');
      await tapText(tester, 'Vérifier');
      await sweep(tester, 'étape 3');
      await tapText(tester, 'Ces données proviennent de sources que j’ai le droit d’utiliser');
      await tapText(tester, 'Analyser');
      expect(find.text('Étape 4 sur 4'), findsOneWidget);
      await sweep(tester, 'étape 4');
      await tapText(tester, 'Enregistrer l’audit');
      expect(find.text('Audit complet'), findsOneWidget);
      await sweep(tester, 'audit complet');
    });
  });
}
