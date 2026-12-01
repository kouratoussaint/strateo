import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:strateo_app/app/app.dart';

void main() {
  testWidgets("affiche le logo original avec une alternative textuelle", (tester) async {
    await tester.pumpWidget(const StrateoApp());
    await tester.pumpAndSettle();
    expect(find.bySemanticsLabel(RegExp('Votre stratégie digitale, intelligemment')), findsOneWidget);
    expect(find.text('Stratéo est en cours de construction'), findsOneWidget);
  });

  testWidgets("n'affiche aucune statistique ni score", (tester) async {
    await tester.pumpWidget(const StrateoApp());
    await tester.pumpAndSettle();
    final texts = tester.widgetList<Text>(find.byType(Text)).map((t) => t.data ?? '').join(' ');
    expect(texts, isNot(matches(RegExp(r'\d+\s*/\s*100|%'))));
  });

  testWidgets('thème clair par défaut, puis sombre et système', (tester) async {
    final controller = ThemeController();
    await tester.pumpWidget(StrateoApp(themeController: controller));
    await tester.pumpAndSettle();
    MaterialApp app() => tester.widget<MaterialApp>(find.byType(MaterialApp));
    expect(app().themeMode, ThemeMode.light);

    await tester.tap(find.text('Sombre'));
    await tester.pumpAndSettle();
    expect(controller.value, ThemeMode.dark);
    expect(app().themeMode, ThemeMode.dark);

    await tester.tap(find.text('Système'));
    await tester.pumpAndSettle();
    expect(app().themeMode, ThemeMode.system);
  });

  testWidgets('respecte la réduction du mouvement', (tester) async {
    await tester.pumpWidget(const MediaQuery(data: MediaQueryData(disableAnimations: true), child: StrateoApp()));
    await tester.pump();
    final fade = tester.widget<FadeTransition>(find.byType(FadeTransition).first);
    expect(fade.opacity.value, 1);
  });

  testWidgets('cibles tactiles conformes (≥ 48 dp)', (tester) async {
    await tester.pumpWidget(const StrateoApp());
    await tester.pumpAndSettle();
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
  });
}
