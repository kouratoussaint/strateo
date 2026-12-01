import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/design/components.dart';
import 'package:strateo_app/design/theme.dart';
import 'package:strateo_app/features/design_system/design_system_screen.dart';
import 'package:strateo_score_engine/strateo_score_engine.dart';

Widget host(Widget child, {ThemeData? theme, bool reduceMotion = false}) => MediaQuery(
  data: MediaQueryData(disableAnimations: reduceMotion),
  child: MaterialApp(
    theme: theme ?? StTheme.light(),
    home: Scaffold(body: Center(child: child)),
  ),
);

void main() {
  group('StButton', () {
    testWidgets('chargement annoncé et action bloquée', (tester) async {
      var taps = 0;
      await tester.pumpWidget(host(StButton(label: 'Analyser', loading: true, onPressed: () => taps++)));
      expect(find.bySemanticsLabel('Analyser, en cours'), findsOneWidget);
      await tester.tap(find.byType(StButton));
      expect(taps, 0);
    });

    testWidgets('déclenche l’action quand il est actif', (tester) async {
      var taps = 0;
      await tester.pumpWidget(host(StButton(label: 'Valider', onPressed: () => taps++)));
      await tester.tap(find.text('Valider'));
      await tester.pumpAndSettle();
      expect(taps, 1);
    });
  });

  group('StScoreGauge', () {
    testWidgets('décimale si l’arrondi changerait le niveau', (tester) async {
      await tester.pumpWidget(
        host(const StScoreGauge(score: 79.6, coverage: 95, status: ScoreStatus.published, reliability: 0.83)),
      );
      await tester.pumpAndSettle();
      expect(find.text('79,6'), findsOneWidget);
      expect(find.text('Bon'), findsOneWidget);
      expect(find.text('95 % · Très complète'), findsOneWidget);
      expect(find.text('83 %'), findsOneWidget);
    });

    testWidgets('N/D n’est jamais affiché comme 0', (tester) async {
      await tester.pumpWidget(
        host(const StScoreGauge(score: null, coverage: 39, status: ScoreStatus.insufficientCoverage)),
      );
      await tester.pumpAndSettle();
      expect(tester.widget<Text>(find.byKey(const Key('score-value'))).data, 'N/D');
      expect(find.text('0'), findsNothing);
      expect(find.textContaining('moins de 40 %'), findsOneWidget);
    });

    testWidgets('score partiel signalé', (tester) async {
      await tester.pumpWidget(host(const StScoreGauge(score: 57.5, coverage: 62, status: ScoreStatus.partial)));
      await tester.pumpAndSettle();
      expect(find.text('Score partiel'), findsOneWidget);
      expect(find.text('À améliorer'), findsOneWidget);
      expect(find.text('58'), findsOneWidget);
    });

    testWidgets('état final immédiat si le mouvement est réduit', (tester) async {
      await tester.pumpWidget(
        host(const StScoreGauge(score: 80, coverage: 100, status: ScoreStatus.published), reduceMotion: true),
      );
      await tester.pump();
      final painter = tester.widget<CustomPaint>(find.byType(CustomPaint).last).painter! as StRingPainter;
      expect(painter.progress, closeTo(0.8, 1e-9));
    });
  });

  test('progression d’audit : étapes réelles uniquement', () {
    expect(stageStates('analyzing'), [
      AuditStepState.done,
      AuditStepState.done,
      AuditStepState.current,
      AuditStepState.pending,
      AuditStepState.pending,
    ]);
    expect(stageStates('failed', failedStage: 'scoring'), [
      AuditStepState.done,
      AuditStepState.done,
      AuditStepState.done,
      AuditStepState.failed,
      AuditStepState.pending,
    ]);
    expect(stageStates('completed'), everyElement(AuditStepState.done));
    expect(stageStates('queued'), everyElement(AuditStepState.pending));
  });

  testWidgets('erreur : reprise proposée', (tester) async {
    var retries = 0;
    await tester.pumpWidget(host(StErrorState(onRetry: () => retries++)));
    await tester.tap(find.text('Réessayer'));
    await tester.pumpAndSettle();
    expect(retries, 1);
  });

  for (final (name, theme) in [('clair', StTheme.light()), ('sombre', StTheme.dark())]) {
    testWidgets('galerie, thème $name : contraste du texte rendu et cibles tactiles', (tester) async {
      // Densité réelle d'un téléphone : le rendu des petits caractères n'est pas dégradé.
      tester.view.physicalSize = const Size(412 * 3, 4200 * 3);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MediaQuery(
          data: const MediaQueryData(disableAnimations: true),
          child: MaterialApp(
            theme: theme,
            home: const Scaffold(body: SingleChildScrollView(child: DesignSystemGallery())),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await expectLater(tester, meetsGuideline(textContrastGuideline));
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    });
  }

  for (final (name, theme) in [('clair', StTheme.light()), ('sombre', StTheme.dark())]) {
    testWidgets('golden : jauges, thème $name', (tester) async {
      tester.view.physicalSize = const Size(412, 380);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MediaQuery(
          data: const MediaQueryData(disableAnimations: true),
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: theme,
            home: const Scaffold(
              body: Padding(
                padding: EdgeInsets.all(16),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: StScoreGauge(score: 79.6, coverage: 95, status: ScoreStatus.published, reliability: 0.83),
                    ),
                    Expanded(child: StScoreGauge(score: null, coverage: 39, status: ScoreStatus.insufficientCoverage)),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await expectLater(find.byType(Scaffold), matchesGoldenFile('goldens/jauges_$name.png'));
    });
  }
}
