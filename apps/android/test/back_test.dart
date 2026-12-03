import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/data/profiles.dart';
import 'package:strateo_app/features/shell/app_shell.dart';

import 'support/fakes.dart';

/// Bouton Retour (ADR-0049) : écran ou étape d'avant, sinon écran parent ; l'application ne se ferme qu'à l'accueil.
void main() {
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

  String text(WidgetTester tester, String label) => tester.widget<TextField>(field(label)).controller!.text;

  /// Bouton Retour du téléphone ; `false` : rien à afficher avant, l'application se fermerait.
  Future<bool> systemBack(WidgetTester tester) async {
    final handled = await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    return handled;
  }

  int selectedTab(WidgetTester tester) => tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex;

  GoRouter router(WidgetTester tester) => GoRouter.of(tester.element(find.byType(NavigationBar)));

  Future<Fakes> start(WidgetTester tester, {AccountMode mode = AccountMode.business}) async {
    tester.view.physicalSize = const Size(412 * 3, 915 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final f = Fakes();
    final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
    f.onboard(account, mode: mode, name: 'Maison Lysa');
    f.auth.restore(account);
    await tester.pumpWidget(StrateoApp(services: f.services));
    await tester.pumpAndSettle();
    return f;
  }

  test('écran parent de chaque écran de la coque', () {
    final business = navDestinations(AccountMode.business);
    final smm = navDestinations(AccountMode.smm);
    expect(parentLocation('/', business), isNull);
    expect(parentLocation('/conseils', business), '/');
    expect(parentLocation('/outils', business), '/');
    expect(parentLocation('/profil', business), '/');
    expect(parentLocation('/clients', smm), '/');
    expect(parentLocation('/notifications', business), '/');
    expect(parentLocation('/aide', business), '/profil');
    expect(parentLocation('/audits/a1', business), '/audits');
    expect(parentLocation('/espaces/w1', business), '/');
    expect(parentLocation('/espaces/w1', smm), '/clients');
    expect(parentLocation('/espaces/w1/audits/nouveau', business), '/espaces/w1');
    expect(parentLocation('/espaces/w1/audits/nouveau?x=1', smm), '/espaces/w1');
  });

  testWidgets('onglets : Retour ramène à l’accueil, qui seul ferme l’application', (tester) async {
    await start(tester);
    expect(selectedTab(tester), 0);
    await tester.tap(find.widgetWithText(NavigationDestination, 'Conseils'));
    await tester.pumpAndSettle();
    expect(selectedTab(tester), 2);
    expect(await systemBack(tester), isTrue);
    expect(selectedTab(tester), 0);
    // Accueil : rien avant, le système ferme l'application.
    expect(await systemBack(tester), isFalse);
    expect(selectedTab(tester), 0);
  });

  testWidgets('écrans ouverts depuis un autre : Retour y ramène (pile), flèche de l’en-tête comprise', (tester) async {
    await start(tester);
    await tester.tap(find.byIcon(LucideIcons.bell));
    await tester.pumpAndSettle();
    expect(find.text('Notifications'), findsWidgets);
    expect(await systemBack(tester), isTrue);
    expect(find.byTooltip('Retour'), findsNothing);
    expect(selectedTab(tester), 0);

    await tester.tap(find.text('Profil').last);
    await tester.pumpAndSettle();
    await tapText(tester, 'Fonctionnement de Stratéo : audit, score, conseils');
    expect(find.byTooltip('Retour'), findsOneWidget);
    await tester.tap(find.byTooltip('Retour'));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Retour'), findsNothing);
    expect(selectedTab(tester), 4);
  });

  testWidgets('nouvel audit : étapes précédentes sans perte de saisie, puis fiche de l’espace et accueil', (
    tester,
  ) async {
    await start(tester);
    await tapText(tester, 'Maison Lysa');
    await tapText(tester, 'Nouvel audit');
    expect(find.text('Étape 1 sur 4'), findsOneWidget);
    await enter(tester, 'Début de la période (AAAA-MM-JJ)', '2026-11-01');
    await enter(tester, 'Fin de la période (AAAA-MM-JJ)', '2026-11-30');
    await tapText(tester, 'Continuer');
    await enter(tester, 'Nom affiché du profil', 'Maison Lysa');
    await tapText(tester, 'Vérifier');
    expect(find.text('Étape 3 sur 4'), findsOneWidget);

    // Bouton Retour du téléphone : vérification → saisie, valeur gardée.
    expect(await systemBack(tester), isTrue);
    expect(find.text('Étape 2 sur 4'), findsOneWidget);
    await reveal(tester, field('Nom affiché du profil'));
    expect(text(tester, 'Nom affiché du profil'), 'Maison Lysa');
    // Flèche de l'en-tête : même chemin, saisie → paramètres, période gardée.
    await tester.tap(find.byTooltip('Retour'));
    await tester.pumpAndSettle();
    expect(find.text('Étape 1 sur 4'), findsOneWidget);
    await reveal(tester, field('Début de la période (AAAA-MM-JJ)'));
    expect(text(tester, 'Début de la période (AAAA-MM-JJ)'), '2026-11-01');

    // Analyse puis « Modifier les données » : le retour ne réaffiche pas un résultat devenu douteux.
    await tapText(tester, 'Continuer');
    await tapText(tester, 'Vérifier');
    await tapText(tester, 'Ces données proviennent de sources que j’ai le droit d’utiliser');
    await tapText(tester, 'Analyser');
    expect(find.text('Étape 4 sur 4'), findsOneWidget);
    expect(await systemBack(tester), isTrue);
    expect(find.text('Étape 3 sur 4'), findsOneWidget);
    await tapText(tester, 'Analyser');
    await tapText(tester, 'Modifier les données');
    expect(find.text('Étape 2 sur 4'), findsOneWidget);
    expect(await systemBack(tester), isTrue);
    expect(find.text('Étape 3 sur 4'), findsOneWidget);
    expect(find.text('Résultat de l’analyse'), findsNothing);
    expect(await systemBack(tester), isTrue);
    expect(find.text('Étape 2 sur 4'), findsOneWidget);
    expect(await systemBack(tester), isTrue);
    expect(find.text('Étape 1 sur 4'), findsOneWidget);

    // Première étape : on quitte l'assistant pour la fiche de l'espace, puis l'accueil.
    expect(await systemBack(tester), isTrue);
    expect(find.text('Étape 1 sur 4'), findsNothing);
    expect(find.text('Aucun audit pour cet espace.'), findsOneWidget);
    expect(await systemBack(tester), isTrue);
    expect(find.byTooltip('Retour'), findsNothing);
    expect(selectedTab(tester), 0);
  });

  testWidgets('ouvert directement (lien, onglet) : Retour mène à l’écran parent, pas hors de l’application', (
    tester,
  ) async {
    final f = await start(tester, mode: AccountMode.smm);
    final ws = f.workspaces.rows.single.summary;
    router(tester).go('/espaces/${ws.id}/audits/nouveau');
    await tester.pumpAndSettle();
    expect(find.text('Étape 1 sur 4'), findsOneWidget);
    await tapText(tester, 'Continuer');
    // L'étape d'avant d'abord, même sans écran ouvert avant l'assistant.
    expect(await systemBack(tester), isTrue);
    expect(find.text('Étape 1 sur 4'), findsOneWidget);
    expect(await systemBack(tester), isTrue);
    expect(find.text('Aucun audit pour cet espace.'), findsOneWidget);
    // Fiche d'un espace client : l'onglet Clients.
    expect(await systemBack(tester), isTrue);
    expect(selectedTab(tester), 1);
    expect(find.byTooltip('Retour'), findsNothing);
    expect(await systemBack(tester), isTrue);
    expect(selectedTab(tester), 0);
    expect(await systemBack(tester), isFalse);
  });
}
