import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/app/feedback.dart';
import 'package:strateo_app/app/theme_store.dart';
import 'package:strateo_app/design/components.dart';

import 'support/fakes.dart';

Future<Fakes> start(WidgetTester tester, String path, {ComfortPreferences? comfort, Fakes? fakes}) async {
  tester.view.physicalSize = const Size(412 * 3, 915 * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final f = fakes ?? Fakes();
  if (fakes == null) {
    final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
    f.onboard(account, name: 'Maison Lysa');
    f.audits.seed('audit-1', f.workspaces.rows.single.summary.id, [
      {
        'criterion_id': 'PROFILE_001',
        'observation': 'Bio sans appel',
        'action': 'Agir',
        'priority': 1,
        'priority_level': 'high',
      },
    ]);
    f.auth.restore(account);
  }
  if (comfort != null) await f.themeStore.writeComfort(comfort);
  await tester.pumpWidget(StrateoApp(services: f.services));
  await tester.pumpAndSettle();
  GoRouter.of(tester.element(find.byType(Scaffold).first)).go(path);
  await tester.pumpAndSettle();
  return f;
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

void main() {
  test('lecture tolérante des préférences (parité Web)', () {
    expect(ComfortPreferences.parse(null), const ComfortPreferences());
    expect(const ComfortPreferences().sounds, isFalse);
    expect(ComfortPreferences.parse('{oups'), const ComfortPreferences());
    expect(
      ComfortPreferences.parse('{"sounds":true,"volume":3,"reduceMotion":"oui"}'),
      const ComfortPreferences(sounds: true),
    );
    final p = ComfortPreferences.parse('{"sounds":true,"volume":0.2,"reduceMotion":true,"haptics":false}');
    expect(p, const ComfortPreferences(sounds: true, volume: 0.2, reduceMotion: true, haptics: false));
    expect(ComfortPreferences.parse('[1]'), const ComfortPreferences());
  });

  testWidgets('réglages : animations réduites appliquées, sons et volume mémorisés, essai', (tester) async {
    final f = await start(tester, '/profil');
    await reveal(tester, find.text('Essayer'));
    expect(
      tester.widget<StButton>(find.ancestor(of: find.text('Essayer'), matching: find.byType(StButton))).onPressed,
      isNull,
    );
    await tapText(tester, 'Réduites');
    expect(f.themeStore.readComfort().reduceMotion, isTrue);
    final context = tester.element(find.text('Essayer'));
    expect(MediaQuery.disableAnimationsOf(context), isTrue);
    await tapText(tester, 'Sons (ouverture, fin d’audit, rapport prêt, confirmations, notifications, perte du réseau)');
    expect(f.themeStore.readComfort().sounds, isTrue);
    await tapText(tester, 'Essayer');
    expect(f.feedback.played.single, (Sound.success, 0.6));
    await tapText(tester, 'Vibrations légères');
    expect(f.themeStore.readComfort().haptics, isFalse);
  });

  testWidgets('sons et vibrations seulement s’ils sont activés : plan créé, tâche terminée', (tester) async {
    final f = await start(tester, '/audits/audit-1', comfort: const ComfortPreferences(haptics: false));
    await tapText(tester, 'Créer le plan (1 tâche)');
    expect(f.feedback.played, isEmpty);
    expect(f.feedback.vibrations, isEmpty);

    final g = Fakes();
    final account = g.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
    g.onboard(account, name: 'Maison Lysa');
    g.audits.seed('audit-1', g.workspaces.rows.single.summary.id, [
      {
        'criterion_id': 'PROFILE_001',
        'observation': 'Bio sans appel',
        'action': 'Agir',
        'priority': 1,
        'priority_level': 'high',
      },
    ]);
    g.auth.restore(account);
    await start(tester, '/audits/audit-1', comfort: const ComfortPreferences(sounds: true, volume: 0.5), fakes: g);
    await tapText(tester, 'Créer le plan (1 tâche)');
    expect(g.feedback.played, [(Sound.success, 0.5)]);
    expect(g.feedback.vibrations, [false]);
  });
}
