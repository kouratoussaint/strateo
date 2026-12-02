import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/data/profiles.dart';
import 'package:strateo_app/features/notifications/notifications_screen.dart';

import 'support/fakes.dart';

Future<(Fakes, String userId)> start(WidgetTester tester) async {
  tester.view.physicalSize = const Size(412 * 3, 915 * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final f = Fakes();
  final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
  f.onboard(account, name: 'Maison Lysa');
  f.auth.restore(account);
  return (f, account.id);
}

Future<void> launch(WidgetTester tester, Fakes f) async {
  await tester.pumpWidget(StrateoApp(services: f.services));
  await tester.pumpAndSettle();
}

Finder bell(String label) => find.byTooltip(label);

Future<void> tapText(WidgetTester tester, String text) async {
  await tester.ensureVisible(find.text(text).first);
  await tester.pumpAndSettle();
  await tester.tap(find.text(text).first);
  await tester.pumpAndSettle();
}

Future<void> tapLabel(WidgetTester tester, String label) async {
  await tester.ensureVisible(find.bySemanticsLabel(label));
  await tester.pumpAndSettle();
  await tester.tap(find.bySemanticsLabel(label));
  await tester.pumpAndSettle();
}

void main() {
  test('date et heure locales en français', () {
    final iso = DateTime(2026, 12, 2, 8, 5).toUtc().toIso8601String();
    expect(formatNotificationDate(iso), '2 déc. 2026 à 08:05');
  });

  testWidgets('pastille de l’en-tête, liste, lecture, retrait, lien vers l’espace (parité Web)', (tester) async {
    final (f, userId) = await start(tester);
    final ws = f.workspaces.rows.single.summary.id;
    f.notifications
      ..add(
        userId,
        type: 'task_due',
        title: 'Tâche à échéance : Publier la promotion',
        body: 'Maison Lysa · plan « Plan 30 jours » · échéance le 02/12/2026',
        workspaceId: ws,
      )
      ..add(
        userId,
        type: 'sync_completed',
        title: 'Audit enregistré après reconnexion : Maison Lysa',
        body: 'Visuel · période du 01/11/2026 au 30/11/2026',
        workspaceId: ws,
      )
      ..add(userId, type: 'task_due', title: 'Ancien rappel', readAt: '2026-12-01T10:00:00.000Z')
      ..add('quelqu-un-d-autre', type: 'task_due', title: 'Pas pour moi');
    await launch(tester, f);
    expect(bell('Notifications, 2 non lues'), findsOneWidget);
    expect(find.text('2'), findsOneWidget);

    await tester.tap(bell('Notifications, 2 non lues'));
    await tester.pumpAndSettle();
    expect(find.text('Notifications'), findsOneWidget);
    final titles = [
      for (final t in tester.widgetList<Text>(
        find.descendant(of: find.byType(NotificationsScreen), matching: find.byType(Text)),
      ))
        if (t.data != null &&
            (t.data!.startsWith('Tâche') || t.data!.startsWith('Audit') || t.data!.startsWith('Ancien')))
          t.data,
    ];
    // Plus récentes d'abord ; jamais celles d'une autre personne.
    expect(titles, [
      'Ancien rappel',
      'Audit enregistré après reconnexion : Maison Lysa',
      'Tâche à échéance : Publier la promotion',
    ]);
    expect(find.text('Pas pour moi'), findsNothing);
    expect(find.text('Non lue'), findsNWidgets(2));
    expect(find.byTooltip('Retour'), findsOneWidget);

    await tapLabel(tester, 'Marquer comme lue : Tâche à échéance : Publier la promotion');
    expect(find.text('Non lue'), findsOneWidget);
    expect(bell('Notifications, 1 non lue'), findsOneWidget);

    await tapLabel(tester, 'Retirer : Ancien rappel');
    expect(find.text('Ancien rappel'), findsNothing);
    expect(f.notifications.rows.firstWhere((r) => r.row['title'] == 'Ancien rappel').row['dismissed_at'], isNotNull);

    await tapText(tester, 'Tout marquer comme lu');
    expect(bell('Notifications'), findsOneWidget);
    expect(find.text('Tout marquer comme lu'), findsNothing);

    await tapText(tester, 'Ouvrir l’espace');
    expect(GoRouter.of(tester.element(find.byType(Scaffold).first)).state.matchedLocation, '/espaces/$ws');
    // Fiche ouverte depuis une notification : retour vers le centre de notifications.
    expect(find.byTooltip('Retour'), findsOneWidget);
    await tester.tap(find.byTooltip('Retour'));
    await tester.pumpAndSettle();
    expect(GoRouter.of(tester.element(find.byType(Scaffold).first)).state.matchedLocation, '/notifications');
  });

  testWidgets('aucune notification', (tester) async {
    final (f, _) = await start(tester);
    await launch(tester, f);
    await tester.tap(bell('Notifications'));
    await tester.pumpAndSettle();
    expect(find.text('Aucune notification'), findsOneWidget);
  });

  testWidgets('liste indisponible puis reprise ; action refusée signalée sans rien perdre', (tester) async {
    final (f, userId) = await start(tester);
    f.notifications.add(userId, type: 'task_due', title: 'Rappel');
    await launch(tester, f);
    f.notifications.failList = 1;
    await tester.tap(bell('Notifications, 1 non lue'));
    await tester.pumpAndSettle();
    expect(find.text('Notifications indisponibles'), findsOneWidget);
    await tapText(tester, 'Réessayer');
    expect(find.text('Rappel'), findsOneWidget);

    f.notifications.failNext = DataErrorKind.network;
    await tapLabel(tester, 'Marquer comme lue : Rappel');
    expect(find.text('Action impossible'), findsOneWidget);
    expect(find.text('Non lue'), findsOneWidget);
    expect(f.notifications.rows.single.row['read_at'], isNull);
  });
}
