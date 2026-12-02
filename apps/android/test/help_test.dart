import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/features/help/help_screen.dart';

import 'support/fakes.dart';

Future<void> start(WidgetTester tester, {double textScale = 1}) async {
  tester.view.physicalSize = const Size(412 * 3, 915 * 3);
  tester.view.devicePixelRatio = 3;
  tester.platformDispatcher.textScaleFactorTestValue = textScale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final f = Fakes();
  final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
  f.onboard(account);
  f.auth.restore(account);
  await tester.pumpWidget(StrateoApp(services: f.services));
  await tester.pumpAndSettle();
  GoRouter.of(tester.element(find.byType(Scaffold).first)).go('/profil');
  await tester.pumpAndSettle();
  final link = find.text('Fonctionnement de Stratéo : audit, score, conseils');
  await tester.scrollUntilVisible(link, 300, scrollable: find.byType(Scrollable).first);
  await tester.ensureVisible(link);
  await tester.pumpAndSettle();
  await tester.tap(link);
  await tester.pumpAndSettle();
}

String allHelpText(WidgetTester tester) => [
  for (final t in tester.widgetList<Text>(find.descendant(of: find.byType(HelpScreen), matching: find.byType(Text))))
    t.data ?? '',
].join('\n');

void main() {
  testWidgets('ouverte depuis le profil : règles du score exactes, retour, aucune fonction à venir', (tester) async {
    await start(tester);
    expect(find.text('Aide'), findsWidgets);
    expect(GoRouter.of(tester.element(find.byType(Scaffold).first)).state.matchedLocation, '/aide');
    // Mêmes seuils que le moteur de score (docs/specifications/04-score.md) et que la page Web.
    expect(HelpScreen.terms.map((t) => t.$2), contains(contains('Sous 40 %, le score n’est pas publié ; sous 80 %')));
    expect(
      HelpScreen.terms.map((t) => t.$2),
      contains('90 et plus : excellent ; 80 : très bon ; 65 : bon ; 50 : à améliorer ; en dessous : insuffisant.'),
    );
    expect(HelpScreen.audit.join(), contains('ne vous demande jamais le mot de passe d’un réseau social'));
    final all = [
      ...HelpScreen.audit,
      HelpScreen.score,
      ...HelpScreen.advice,
      HelpScreen.offline,
      HelpScreen.data,
    ].join();
    expect(
      all,
      isNot(matches(RegExp('Coach IA|Calendrier éditorial|Studio|bientôt|prochainement', caseSensitive: false))),
    );
    expect(allHelpText(tester), contains('Réaliser un audit'));
    // Onglet parent : Profil ; le retour y ramène.
    expect(tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex, 4);
    await tester.tap(find.byTooltip('Retour'));
    await tester.pumpAndSettle();
    expect(GoRouter.of(tester.element(find.byType(Scaffold).first)).state.matchedLocation, '/profil');
  });

  testWidgets('accessibilité : cibles tactiles, libellés et contraste', (tester) async {
    final handle = tester.ensureSemantics();
    await start(tester);
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    await expectLater(tester, meetsGuideline(textContrastGuideline));
    handle.dispose();
  });

  testWidgets('texte agrandi à 200 % sans débordement', (tester) async {
    await start(tester, textScale: 2);
    expect(tester.takeException(), isNull);
    expect(find.text('Réaliser un audit'), findsOneWidget);
  });
}
