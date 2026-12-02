import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/app/version.dart';
import 'package:strateo_app/data/versions.dart';

import 'support/fakes.dart';

Future<Fakes> start(WidgetTester tester, Map<String, String> published) async {
  tester.view.physicalSize = const Size(412 * 3, 915 * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final f = Fakes();
  final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
  f.onboard(account, name: 'Maison Lysa');
  f.auth.restore(account);
  f.settings.versions = published;
  await tester.pumpWidget(StrateoApp(services: f.services));
  await tester.pumpAndSettle();
  return f;
}

void main() {
  test('comparaison numérique X.Y.Z (mêmes cas que TypeScript)', () {
    expect(compareVersions('1.0.0', '1.0.0'), 0);
    expect(compareVersions('1.2.0', '1.10.0'), -1);
    expect(compareVersions('2.0.0', '1.99.99'), 1);
    expect(compareVersions('0.1.0', '0.1.1'), -1);
    expect(compareVersions('1.0', '1.0.0'), isNull);
    expect(compareVersions('1.0.0-beta', '1.0.0'), isNull);
  });

  test('nécessaire sous la version minimale ; disponible sous la dernière (Android) ; rien sinon', () {
    expect(updateStatus('0.1.0', {'web_min': '0.2.0'}, 'web'), (kind: UpdateKind.required, version: '0.2.0'));
    expect(updateStatus('0.2.0', {'web_min': '0.2.0'}, 'web'), isNull);
    expect(updateStatus('0.1.0', {'android_min': '0.2.0', 'web_min': '0.0.1'}, 'web'), isNull);
    expect(updateStatus('0.1.0', {'android_min': '0.1.0', 'android_latest': '0.3.0'}, 'android'), (
      kind: UpdateKind.available,
      version: '0.3.0',
    ));
    expect(updateStatus('0.1.0', {'android_min': '0.2.0', 'android_latest': '0.3.0'}, 'android'), (
      kind: UpdateKind.required,
      version: '0.2.0',
    ));
    expect(updateStatus('0.1.0', {'android_latest': '0.3.0'}, 'web'), isNull);
    expect(updateStatus('0.1.0', {}, 'android'), isNull);
  });

  test('réglage lu : seules les versions bien formées et les clés connues sont gardées', () {
    expect(versionsFromValue({'android_min': '1.0.0', 'web_min': '1.0', 'ios_min': '1.0.0'}), {'android_min': '1.0.0'});
    expect(versionsFromValue(null), isEmpty);
  });

  test('version de l’application identique à celle de pubspec.yaml', () {
    final line = File('pubspec.yaml').readAsLinesSync().firstWhere((l) => l.startsWith('version:'));
    expect(line.substring('version:'.length).trim().split('+').first, appVersion);
  });

  testWidgets('version qui n’est plus prise en charge : mise à jour nécessaire', (tester) async {
    await start(tester, {'android_min': '99.0.0'});
    expect(find.text('Mise à jour nécessaire'), findsOneWidget);
    expect(find.textContaining('Cette version ($appVersion) n’est plus prise en charge'), findsOneWidget);
  });

  testWidgets('nouvelle version publiée : invitation ; à jour : rien', (tester) async {
    await start(tester, {'android_min': '0.0.1', 'android_latest': '99.0.0'});
    expect(find.text('Nouvelle version disponible'), findsOneWidget);
    expect(find.text('Mise à jour nécessaire'), findsNothing);
  });

  testWidgets('version à jour : aucun bandeau', (tester) async {
    await start(tester, {'android_min': '0.0.1', 'web_min': '99.0.0'});
    expect(find.text('Nouvelle version disponible'), findsNothing);
    expect(find.text('Mise à jour nécessaire'), findsNothing);
  });
}
