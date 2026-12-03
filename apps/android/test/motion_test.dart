import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/app/feedback.dart';
import 'package:strateo_app/app/theme_store.dart';
import 'package:strateo_app/design/components.dart';
import 'package:strateo_app/design/tokens.g.dart';
import 'package:strateo_app/features/workspaces/workspace_screen.dart';

import 'support/fakes.dart';

/// Phase 11 (ADR-0051) : durées des tokens, réduction du mouvement (système et réglage), sons restants.
void main() {
  Future<Fakes> start(WidgetTester tester, {ComfortPreferences? comfort}) async {
    tester.view.physicalSize = const Size(412 * 3, 915 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final f = Fakes();
    final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
    f.onboard(account, name: 'Maison Lysa');
    if (comfort != null) await f.themeStore.writeComfort(comfort);
    f.auth.restore(account);
    await tester.pumpWidget(StrateoApp(services: f.services));
    await tester.pumpAndSettle();
    return f;
  }

  /// Opacités des fondus qui enveloppent l'écran trouvé.
  List<double> fades(WidgetTester tester, Finder screen) => [
    for (final w in tester.widgetList<FadeTransition>(find.ancestor(of: screen, matching: find.byType(FadeTransition))))
      w.opacity.value,
  ];

  bool moving(List<double> values) => values.any((v) => v > 0 && v < 1);

  group('transitions de page', () {
    testWidgets('sous-écran : fondu de 250 ms ; onglet : fondu de 180 ms', (tester) async {
      await start(tester);
      await tester.scrollUntilVisible(find.text('Maison Lysa'), 300);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Maison Lysa'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 120));
      expect(moving(fades(tester, find.byType(WorkspaceScreen))), isTrue);
      await tester.pump(const Duration(milliseconds: 140));
      expect(moving(fades(tester, find.byType(WorkspaceScreen))), isFalse);
      await tester.pumpAndSettle();

      await tester.tap(find.widgetWithText(NavigationDestination, 'Conseils'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 90));
      expect(moving(fades(tester, find.text('Conseils').first)), isTrue);
      await tester.pump(const Duration(milliseconds: 100));
      expect(moving(fades(tester, find.text('Conseils').first)), isFalse);
    });

    for (final how in ['système', 'réglage de l’application']) {
      testWidgets('mouvement réduit ($how) : aucun effet visible', (tester) async {
        if (how == 'système') {
          tester.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(
            disableAnimations: true,
          );
          addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
        }
        await start(tester, comfort: how == 'système' ? null : const ComfortPreferences(reduceMotion: true));
        await tester.scrollUntilVisible(find.text('Maison Lysa'), 300);
        await tester.pumpAndSettle();
        await tester.tap(find.text('Maison Lysa'));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 120));
        expect(moving(fades(tester, find.byType(WorkspaceScreen))), isFalse);
        expect(find.byType(WorkspaceScreen), findsOneWidget);
      });
    }
  });

  group('apparitions', () {
    Future<void> pumpEnter(WidgetTester tester, {required bool reduce, required Duration duration}) =>
        tester.pumpWidget(
          MediaQuery(
            data: MediaQueryData(disableAnimations: reduce),
            child: MaterialApp(
              home: StEnter(duration: duration, child: const Text('Prêt')),
            ),
          ),
        );

    double opacity(WidgetTester tester) => tester
        .widgetList<Opacity>(find.ancestor(of: find.text('Prêt'), matching: find.byType(Opacity)))
        .fold(1.0, (v, o) => v * o.opacity);

    for (final (name, duration) in [('confirmation', StMotion.success), ('fin d’audit', StMotion.auditComplete)]) {
      testWidgets('$name : ${duration.inMilliseconds} ms, immédiate si réduit', (tester) async {
        await pumpEnter(tester, reduce: false, duration: duration);
        await tester.pump(duration ~/ 2);
        expect(opacity(tester), inExclusiveRange(0, 1));
        await tester.pump(duration ~/ 2 + const Duration(milliseconds: 10));
        expect(opacity(tester), 1);

        await tester.pumpWidget(const SizedBox());
        await pumpEnter(tester, reduce: true, duration: duration);
        expect(opacity(tester), 1);
      });
    }

    testWidgets('message de confirmation : StAlert « succès » apparaît en 250 ms', (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: StAlert(tone: StTone.success, title: 'Kit de marque enregistré'),
          ),
        ),
      );
      await tester.pump(const Duration(milliseconds: 120));
      final mid = tester
          .widgetList<Opacity>(find.ancestor(of: find.text('Kit de marque enregistré'), matching: find.byType(Opacity)))
          .first
          .opacity;
      expect(mid, inExclusiveRange(0, 1));
      await tester.pumpAndSettle();
    });
  });

  group('sons (activés seulement par la personne)', () {
    testWidgets('ouverture : aucun son si les sons sont désactivés (par défaut)', (tester) async {
      final f = await start(tester);
      expect(f.feedback.played, isEmpty);
    });

    testWidgets('ouverture : son « startup », une fois, si les sons sont activés', (tester) async {
      final f = await start(tester, comfort: const ComfortPreferences(sounds: true, volume: 0.4));
      await tester.tap(find.widgetWithText(NavigationDestination, 'Conseils'));
      await tester.pumpAndSettle();
      expect(f.feedback.played, [(Sound.startup, 0.4)]);
    });

    testWidgets('nouvelle notification et perte du réseau : une fois chacune', (tester) async {
      final f = await start(tester, comfort: const ComfortPreferences(sounds: true, volume: 0.5));
      final userId = f.auth.currentUser!.id;
      f.feedback.played.clear();
      f.notifications.add(userId, type: 'task_due', title: 'Nouveau rappel');
      // Retour au premier plan : le compte est actualisé.
      for (final state in [
        AppLifecycleState.inactive,
        AppLifecycleState.hidden,
        AppLifecycleState.paused,
        AppLifecycleState.hidden,
        AppLifecycleState.inactive,
        AppLifecycleState.resumed,
      ]) {
        tester.binding.handleAppLifecycleStateChanged(state);
      }
      await tester.pumpAndSettle();
      expect(find.byTooltip('Notifications, 1 non lue'), findsOneWidget);
      expect(f.feedback.played, [(Sound.notification, 0.5)]);

      f.network.set(false);
      await tester.pumpAndSettle();
      f.network.set(true);
      await tester.pumpAndSettle();
      f.network.set(false);
      await tester.pumpAndSettle();
      expect(f.feedback.played, [(Sound.notification, 0.5), (Sound.offline, 0.5), (Sound.offline, 0.5)]);
      // Aucune vibration pour ces événements.
      expect(f.feedback.vibrations, isEmpty);
    });

    testWidgets('appuis : son « tap » seulement si les sons et l’option sont activés', (tester) async {
      final f = await start(tester, comfort: const ComfortPreferences(sounds: true, volume: 0.6));
      f.feedback.played.clear();
      await tester.tap(find.text('Profil').last);
      await tester.pumpAndSettle();
      final tryIt = find.text('Essayer');
      await tester.scrollUntilVisible(tryIt, 300, scrollable: find.byType(Scrollable).first);
      await tester.ensureVisible(tryIt);
      await tester.pumpAndSettle();
      await tester.tap(tryIt);
      await tester.pumpAndSettle();
      expect(f.feedback.played, [(Sound.success, 0.6)]);

      final option = find.text('Son à chaque appui sur un bouton');
      await tester.ensureVisible(option);
      await tester.pumpAndSettle();
      await tester.tap(option);
      await tester.pumpAndSettle();
      await tester.ensureVisible(tryIt);
      await tester.pumpAndSettle();
      await tester.tap(tryIt);
      await tester.pumpAndSettle();
      expect(f.feedback.played.skip(1), [(Sound.tap, 0.6), (Sound.success, 0.6)]);
      expect(ComfortPreferences.parse('{"sounds":true}').tapSounds, isFalse);
    });
  });
}
