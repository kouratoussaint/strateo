import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/data/profiles.dart';
import 'package:strateo_app/design/components.dart';
import 'package:strateo_app/brand/logo.dart';
import 'package:strateo_app/data/brand.dart';

import 'support/fakes.dart';

Future<Fakes> start(WidgetTester tester, String path) async {
  tester.view.physicalSize = const Size(412 * 3, 915 * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final f = Fakes();
  final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
  f.onboard(account, name: 'Maison Lysa');
  f.audits.seed('audit-1', f.workspaces.rows.single.summary.id, [
    {'criterion_id': 'PROFILE_001', 'observation': 'Bio', 'action': 'Agir', 'priority': 1, 'priority_level': 'high'},
  ]);
  f.auth.restore(account);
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

Finder field(String label) => find.byWidgetPredicate((w) => w is TextField && w.decoration?.labelText == label);

StButton button(WidgetTester tester, String label) =>
    tester.widget<StButton>(find.ancestor(of: find.text(label), matching: find.byType(StButton)));

void main() {
  testWidgets('export JSON de toutes les données, enregistré où l’utilisateur le choisit', (tester) async {
    final f = await start(tester, '/profil');
    await f.plans.create({
      'id': 'plan-1',
      'workspace_id': f.workspaces.rows.single.summary.id,
      'audit_id': 'audit-1',
      'title': 'Plan',
      'horizon_days': 30,
      'tasks': [
        {'id': 't1', 'title': 'Tâche', 'priority_level': 'low'},
      ],
    });
    final wsId = f.workspaces.rows.single.summary.id;
    f.brand.kits[wsId] = BrandKit(
      palette: const ['#041B3D'],
      logo: Logo(png: 'iVBORw0KGgo', sha256: 'a' * 64),
    );
    f.brand.logos[f.auth.currentUser!.id] = Logo(png: 'iVBORw0KGgo', sha256: 'b' * 64);
    f.fileSource.cancelSave = true;
    await tapText(tester, 'Exporter mes données');
    expect(find.textContaining('Fichier enregistré'), findsNothing);
    f.fileSource.cancelSave = false;
    await tapText(tester, 'Exporter mes données');
    await reveal(tester, find.textContaining('Fichier enregistré : strateo-donnees-'));
    final (name, bytes, mime) = f.fileSource.saved.single;
    expect(name, matches(RegExp(r'^strateo-donnees-\d{4}-\d{2}-\d{2}\.json$')));
    expect(mime, 'application/json');
    final data = jsonDecode(utf8.decode(bytes)) as Map<String, Object?>;
    expect(data['format'], 'strateo-export');
    expect(data['version'], 1);
    expect(data['account'], containsPair('email', 'awa@exemple.bf'));
    final ws = (data['workspaces']! as List).single as Map<String, Object?>;
    expect(ws['name'], 'Maison Lysa');
    expect(((ws['brandKit']! as Map)['logo'] as Map)['sha256'], 'a' * 64);
    expect((ws['brandKit']! as Map)['palette'], ['#041B3D']);
    expect(((data['account']! as Map)['reportLogo'] as Map)['sha256'], 'b' * 64);
    final audit = (ws['audits']! as List).single as Map<String, Object?>;
    expect(audit['id'], 'audit-1');
    expect((audit['recommendations']! as List), hasLength(1));
    expect(((audit['plan']! as Map)['tasks'] as List), hasLength(1));
    expect((data['notes']! as List).join(' '), contains('jamais à 0'));
  });

  testWidgets('suppression du compte : confirmation exacte, erreur puis reprise, déconnexion et données effacées', (
    tester,
  ) async {
    final f = await start(tester, '/profil');
    await reveal(tester, find.text('Supprimer définitivement mon compte'));
    expect(button(tester, 'Supprimer définitivement mon compte').onPressed, isNull);
    await reveal(tester, field('Saisissez SUPPRIMER pour confirmer'));
    await tester.enterText(field('Saisissez SUPPRIMER pour confirmer'), 'supprimer');
    await tester.pump();
    expect(button(tester, 'Supprimer définitivement mon compte').onPressed, isNull);
    await tester.enterText(field('Saisissez SUPPRIMER pour confirmer'), 'SUPPRIMER');
    await tester.pump();
    f.account.failNext = DataErrorKind.network;
    await tapText(tester, 'Supprimer définitivement mon compte');
    await reveal(tester, find.text('Suppression impossible'));
    expect(f.auth.currentUser, isNotNull);
    await tapText(tester, 'Supprimer définitivement mon compte');
    expect(f.auth.currentUser, isNull);
    expect(f.workspaces.rows, isEmpty);
    expect(f.audits.saved, isEmpty);
    expect(f.profiles.rows, isEmpty);
    expect(f.auth.accounts, isEmpty);
    expect(find.text('Se connecter'), findsWidgets);
  });

  testWidgets('suppression d’un espace : nom exact exigé, puis retour à l’accueil', (tester) async {
    final f = await start(tester, '/');
    final id = f.workspaces.rows.single.summary.id;
    GoRouter.of(tester.element(find.byType(Scaffold).first)).go('/espaces/$id');
    await tester.pumpAndSettle();
    await reveal(tester, field('Saisissez le nom exact de l’espace'));
    await tester.enterText(field('Saisissez le nom exact de l’espace'), 'maison lysa');
    await tester.pump();
    await reveal(tester, find.text('Supprimer définitivement l’espace'));
    expect(button(tester, 'Supprimer définitivement l’espace').onPressed, isNull);
    await tester.enterText(field('Saisissez le nom exact de l’espace'), 'Maison Lysa');
    await tester.pump();
    await tapText(tester, 'Supprimer définitivement l’espace');
    expect(f.account.deleteCalls, ['workspace:$id']);
    expect(f.workspaces.rows, isEmpty);
  });
}
