import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:image/image.dart' as img;
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/data/brand.dart';
import 'package:strateo_app/data/profiles.dart';
import 'package:strateo_app/features/tools/calculator_tool.dart';
import 'package:strateo_app/features/tools/common.dart';
import 'package:strateo_app/imports/file_source.dart';
import 'package:strateo_app/tools/decode_image.dart';
import 'package:strateo_visual_engine/strateo_visual_engine.dart';

import 'support/fakes.dart';

/// 1080 × 1080, moitié bleu nuit, moitié blanc (PNG).
Uint8List halfImage() {
  final image = img.Image(width: 1080, height: 1080);
  img.fillRect(image, x1: 0, y1: 0, x2: 1079, y2: 539, color: img.ColorRgb8(4, 27, 61));
  img.fillRect(image, x1: 0, y1: 540, x2: 1079, y2: 1079, color: img.ColorRgb8(255, 255, 255));
  return img.encodePng(image);
}

Future<void> reveal(WidgetTester tester, Finder finder) async {
  if (finder.evaluate().isEmpty) {
    await tester.scrollUntilVisible(finder, 300, scrollable: find.byType(Scrollable).last);
  }
  await tester.ensureVisible(finder.last);
  await tester.pumpAndSettle();
}

Future<void> tap(WidgetTester tester, Finder finder) async {
  await reveal(tester, finder);
  await tester.tap(finder.last);
  await tester.pumpAndSettle();
}

Finder field(String label) => find.byWidgetPredicate((w) => w is TextField && w.decoration?.labelText == label);

Future<Fakes> start(WidgetTester tester, {AccountMode mode = AccountMode.business, String path = '/outils'}) async {
  tester.view.physicalSize = const Size(412 * 3, 915 * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final f = Fakes();
  final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
  f.onboard(account, name: 'Maison Lysa', mode: mode);
  f.auth.restore(account);
  await tester.pumpWidget(StrateoApp(services: f.services));
  await tester.pumpAndSettle();
  GoRouter.of(tester.element(find.byType(Scaffold).first)).go(path);
  await tester.pumpAndSettle();
  return f;
}

void main() {
  test('nombres saisis : vide = N/D, espaces de milliers acceptés ; valeurs affichées', () {
    expect(parseCount(''), (value: null, error: null));
    expect(parseCount('1 200'), (value: 1200.0, error: null));
    expect(parseCount('-3').error, isNotNull);
    expect(formatValue(null), 'N/D');
    expect(formatValue(4.166666, unit: 'percent'), '4,17 %');
    expect(formatValue(1234567), '1 234 567');
  });

  test('décodage d’une image : pixels RGBA ; fichier illisible refusé', () {
    final image = decodeImageBytes(halfImage());
    expect((image.width, image.height, image.data.length), (1080, 1080, 1080 * 1080 * 4));
    expect(image.data.sublist(0, 4), [4, 27, 61, 255]);
    expect(() => decodeImageBytes(Uint8List.fromList(utf8.encode('pas une image'))), throwsA(isA<ImageDecodeError>()));
  });

  testWidgets('accès : navigation en mode entreprise, accueil en mode SMM', (tester) async {
    await start(tester, path: '/');
    expect(find.widgetWithText(NavigationDestination, 'Outils'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    await start(tester, mode: AccountMode.smm, path: '/');
    expect(find.widgetWithText(NavigationDestination, 'Outils'), findsNothing);
    await tap(tester, find.text('Ouvrir les outils'));
    expect(
      find.text(
        'Analyses rapides faites sur cet appareil, avec les mêmes moteurs que les audits. Rien n’est envoyé ni enregistré.',
      ),
      findsOneWidget,
    );
  });

  testWidgets('texte : signaux repérés et part des mots-clés, sans note', (tester) async {
    await start(tester);
    await tester.enterText(
      field('Texte à analyser'),
      'Pagnes tissés. Commandez sur WhatsApp au +226 70 00 00 00 ! #pagne @lysa',
    );
    await tester.enterText(field('Mots-clés de l’activité'), 'pagne, tissage');
    await tester.pumpAndSettle();
    await tap(tester, find.text('Analyser le texte'));
    await reveal(tester, find.text('#pagne'));
    expect(find.text('@lysa'), findsOneWidget);
    expect(find.text('+22670000000'), findsOneWidget);
    expect(find.text('50 %'), findsOneWidget);
    expect(find.textContaining('sans note ni jugement'), findsOneWidget);
  });

  testWidgets('visuel : mesures, formats et couleurs de marque d’un espace ; image illisible', (tester) async {
    final f = await start(tester);
    f.brand.kits[f.workspaces.rows.single.summary.id] = const BrandKit(palette: ['#041B3D', '#59DFBE']);
    await tap(tester, find.text('Visuel'));
    f.fileSource.next = PickedFile('visuel.png', halfImage());
    await tap(tester, find.text('Choisir une image'));
    await tap(tester, find.text('Aucun'));
    await tap(tester, find.text('Maison Lysa'));
    await reveal(tester, find.text('#59DFBE'));
    await tap(tester, find.text('Analyser l’image'));
    await reveal(tester, find.textContaining('1080 × 1080 px · Carré'));
    final coverage = find.textContaining('Part de la palette à ΔE2000');
    expect(coverage, findsOneWidget);
    expect(find.textContaining('Instagram'), findsWidgets);

    f.fileSource.next = PickedFile('casse.png', Uint8List.fromList(utf8.encode('pas une image')));
    await tap(tester, find.text('Choisir une image'));
    await tap(tester, find.text('Analyser l’image'));
    await reveal(tester, find.textContaining('n’a pas pu être lu comme une image'));
  });

  testWidgets('palette : contraste WCAG et paires d’un kit', (tester) async {
    final f = await start(tester);
    f.brand.kits[f.workspaces.rows.single.summary.id] = const BrandKit(palette: ['#041B3D', '#59DFBE', '#FFFFFF']);
    await tap(tester, find.text('Palette'));
    final ratio = formatValue(contrastRatioHex('#041B3D', '#FFFFFF'));
    expect(find.text('Rapport de contraste : $ratio : 1'), findsOneWidget);
    expect(find.text('Conforme'), findsNWidgets(4));
    await tester.enterText(field('Couleur du texte'), '#949494');
    await tester.pumpAndSettle();
    expect(find.text('Insuffisant'), findsWidgets);
    await tester.enterText(field('Couleur du fond'), 'bleu');
    await tester.pumpAndSettle();
    expect(find.text('Code couleur attendu : # suivi de 6 caractères.'), findsOneWidget);
    await tap(tester, find.text('Aucun'));
    await tap(tester, find.text('Maison Lysa'));
    await reveal(tester, find.text('#041B3D / #59DFBE'));
    expect(find.text('#59DFBE / #FFFFFF'), findsOneWidget);
  });

  testWidgets('calculateur : formules des audits, N/D et raison, jamais 0', (tester) async {
    await start(tester);
    await tap(tester, find.text('Calculateur'));
    expect(find.text('Donnée manquante'), findsWidgets);
    await tester.enterText(field('Interactions de la période').first, '50');
    await tester.enterText(field('Portée unique du compte'), '0');
    await tester.pumpAndSettle();
    expect(find.text('Dénominateur nul'), findsOneWidget);
    await tester.enterText(field('Portée unique du compte'), '1 200');
    await tester.pumpAndSettle();
    expect(find.text('4,17 %'), findsOneWidget);
    await tester.enterText(field('Portée unique du compte'), '12,5');
    await tester.pumpAndSettle();
    expect(find.text('Nombre entier positif attendu (sans virgule ni signe).'), findsOneWidget);
  });
}
