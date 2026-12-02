import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:image/image.dart' as img;
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/brand/logo.dart';
import 'package:strateo_app/data/brand.dart';
import 'package:strateo_app/imports/file_source.dart';
import 'package:strateo_app/offline/read_cache.dart';
import 'package:strateo_app/report/model.dart';
import 'package:strateo_app/report/render_pdf.dart';
import 'package:supabase_flutter/supabase_flutter.dart' as sb;

import 'support/fakes.dart';

/// Photo 1600 × 800 avec des métadonnées EXIF (dont une position GPS), encodée en JPEG.
Uint8List photoWithGps() {
  final image = img.Image(width: 1600, height: 800);
  img.fill(image, color: img.ColorRgb8(4, 27, 61));
  image.exif.gpsIfd['GPSLatitudeRef'] = img.IfdValueAscii('N');
  image.exif.imageIfd['Make'] = img.IfdValueAscii('Appareil');
  return img.encodeJpg(image);
}

/// Bruit aléatoire : incompressible, donc trop lourd même réduit.
Uint8List noise() {
  final r = Random(1);
  final image = img.Image(width: 400, height: 400);
  for (final p in image) {
    p
      ..r = r.nextInt(256)
      ..g = r.nextInt(256)
      ..b = r.nextInt(256);
  }
  return img.encodePng(image);
}

Future<void> reveal(WidgetTester tester, Finder finder) async {
  if (finder.evaluate().isEmpty) {
    await tester.scrollUntilVisible(finder, 300, scrollable: find.byType(Scrollable).first);
  }
  await tester.ensureVisible(finder.last);
  await tester.pumpAndSettle();
}

Future<void> tap(WidgetTester tester, Finder finder) async {
  await reveal(tester, finder);
  await tester.tap(finder.last);
  await tester.pumpAndSettle();
}

Finder field(String label) => find.byWidgetPredicate(
  (w) => w is TextField && (w.decoration?.labelText == label || w.decoration?.labelText == '$label *'),
);

void main() {
  group('logos : préparation sur l’appareil (ADR-0033)', () {
    test('format reconnu par la signature, réduction sans agrandissement', () {
      expect(sniffImage(tinyPng), ImageFormat.png);
      expect(sniffImage([0xff, 0xd8, 0xff, 0xe0]), ImageFormat.jpeg);
      expect(sniffImage(utf8.encode('RIFF\u0000\u0000\u0000\u0000WEBPVP8 ')), ImageFormat.webp);
      expect(sniffImage(utf8.encode('<svg/>')), isNull);
      expect(fitWithin(1600, 800), (width: 400, height: 200));
      expect(fitWithin(300, 1200), (width: 100, height: 400));
      expect(fitWithin(120, 80), (width: 120, height: 80));
    });

    test('photo réduite à 400 px, réencodée en PNG sans métadonnées, empreinte SHA-256', () {
      final logo = prepareLogo(photoWithGps());
      final png = logo.bytes;
      expect(sniffImage(png), ImageFormat.png);
      final decoded = img.decodePng(png)!;
      expect((decoded.width, decoded.height), (400, 200));
      expect(decoded.exif.isEmpty, isTrue);
      expect(latin1.decode(png).contains('Appareil'), isFalse);
      expect(logo.sha256, matches(RegExp(r'^[0-9a-f]{64}$')));
    });

    test('formats, poids et images illisibles refusés', () {
      LogoErrorKind? kind(Uint8List bytes) {
        try {
          prepareLogo(bytes);
          return null;
        } on LogoError catch (e) {
          return e.kind;
        }
      }

      expect(kind(Uint8List.fromList(utf8.encode('GIF89a'))), LogoErrorKind.type);
      expect(kind(Uint8List(logoInputMaxBytes + 1)), LogoErrorKind.inputTooBig);
      expect(kind(Uint8List.fromList([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])), LogoErrorKind.unreadable);
      expect(kind(noise()), LogoErrorKind.tooBig);
    });
  });

  group('kit de marque : règles et dépôt', () {
    test('palette hexadécimale (8 au plus), 6 polices, notes bornées ; polices nettoyées', () {
      expect(validateBrandKit(palette: ['#041B3D'], fonts: ['Inter']), isNull);
      expect(validateBrandKit(palette: ['#04F'], fonts: []), isNotNull);
      expect(validateBrandKit(palette: List.filled(9, '#000000'), fonts: []), isNotNull);
      expect(validateBrandKit(palette: [], fonts: List.generate(7, (i) => 'F$i')), isNotNull);
      expect(validateBrandKit(palette: [], fonts: [], notes: 'x' * 2001), isNotNull);
      expect(validateBrandKit(brandName: 'Maison Lysa', palette: [], fonts: []), isNull);
      expect(validateBrandKit(brandName: '   ', palette: [], fonts: []), isNotNull);
      expect(validateBrandKit(brandName: 'x' * 121, palette: [], fonts: []), isNotNull);
      expect(parseFonts(' Inter ,  Playfair   Display,, inter ,Lato '), ['Inter', 'Playfair Display', 'Lato']);
    });

    test('kit relu hors connexion ; logo du préparateur retiré par suppression de sa ligne', () async {
      var offline = false;
      final requests = <http.Request>[];
      final client = sb.SupabaseClient(
        'https://projet.supabase.co',
        'sb_publishable_test',
        httpClient: MockClient((req) async {
          requests.add(req);
          final body = req.url.path == '/rest/v1/brand_kits'
              ? {
                  'palette': ['#041B3D'],
                  'fonts': ['Inter'],
                  'notes': null,
                  'logo_png': 'iVBORw0KGgo',
                  'logo_sha256': 'ab',
                }
              : <Object?>[];
          return http.Response(jsonEncode(body), 200, request: req, headers: {'content-type': 'application/json'});
        }),
        authOptions: const sb.AuthClientOptions(autoRefreshToken: false),
      );
      addTearDown(client.dispose);
      await client.auth.setInitialSession(
        jsonEncode({
          'access_token': 'jeton',
          'token_type': 'bearer',
          'expires_in': 3600,
          'expires_at': DateTime.now().add(const Duration(hours: 1)).millisecondsSinceEpoch ~/ 1000,
          'refresh_token': 'renouvellement',
          'user': {
            'id': 'u1',
            'aud': 'authenticated',
            'created_at': '2026-12-01T00:00:00Z',
            'app_metadata': {},
            'user_metadata': {},
          },
        }),
      );
      final repo = SupabaseBrandRepository(client, MemoryReadCache(isOnline: () async => !offline));
      final kit = await repo.kit('w1');
      expect(kit?.palette, ['#041B3D']);
      expect(kit?.fonts, ['Inter']);
      expect(kit?.logo?.png, 'iVBORw0KGgo');
      offline = true;
      expect((await repo.kit('w1'))?.logo?.sha256, 'ab');
      offline = false;
      requests.clear();
      await repo.setMyLogo('u1', null);
      expect((requests.single.method, requests.single.url.path), ('DELETE', '/rest/v1/profile_logos'));
      expect(requests.single.url.queryParameters, {'user_id': 'eq.u1'});
    });
  });

  group('rapport PDF avec logos', () {
    ByteData bytes(String path) => ByteData.sublistView(File(path).readAsBytesSync());
    final assets = ReportAssets(
      regular: bytes('assets/pdf/Inter-Regular.ttf'),
      semibold: bytes('assets/pdf/Inter-SemiBold.ttf'),
      symbol: File('assets/brand/symbole.png').readAsBytesSync(),
    );
    const model = ReportModel(
      fileName: 'r.pdf',
      title: 'Rapport d’audit',
      subtitle: 'Maison Lysa',
      meta: [('Préparé par', 'Awa')],
      sections: [],
      footer: 'Stratéo',
    );
    int images(Uint8List pdf) => RegExp(r'/Subtype\s*/Image').allMatches(latin1.decode(pdf)).length;

    test('logos du client et du préparateur intégrés ; logo illisible ignoré', () async {
      final now = DateTime.utc(2026, 12, 2);
      final plain = await renderReportPdf(model, assets, now);
      final logo = prepareLogo(photoWithGps()).bytes;
      final both = await renderReportPdf(model, assets.withLogos(client: logo, preparer: tinyPng), now);
      // Chaque logo ajoute son image (et son masque de transparence s'il en a un).
      expect(images(both), greaterThanOrEqualTo(images(plain) + 2));
      expect(images(await renderReportPdf(model, assets.withLogos(client: logo), now)), greaterThan(images(plain)));
      expect(
        images(await renderReportPdf(model, assets.withLogos(preparer: tinyPng), now)),
        greaterThan(images(plain)),
      );
      final broken = await renderReportPdf(model, assets.withLogos(client: Uint8List.fromList([1, 2, 3])), now);
      expect(images(broken), images(plain));
    });
  });

  group('parcours', () {
    Future<Fakes> start(WidgetTester tester, {bool archived = false, String path = '/espaces/'}) async {
      tester.view.physicalSize = const Size(412 * 3, 915 * 3);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final f = Fakes();
      final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
      f.onboard(account, name: 'Maison Lysa');
      final ws = f.workspaces.rows.single;
      if (archived) ws.update(archived: true);
      f.auth.restore(account);
      await tester.pumpWidget(StrateoApp(services: f.services));
      await tester.pumpAndSettle();
      GoRouter.of(tester.element(find.byType(Scaffold).first))
          .go(path == '/espaces/' ? '/espaces/${ws.summary.id}' : path);
      await tester.pumpAndSettle();
      return f;
    }

    testWidgets('logo réduit sur l’appareil puis enregistré, couleurs, polices et notes', (tester) async {
      final f = await start(tester);
      final ws = f.workspaces.rows.single.summary.id;
      await reveal(tester, find.text('Kit de marque'));
      f.fileSource.next = PickedFile('logo.jpg', photoWithGps());
      await tap(tester, find.text('Choisir le logo du client'));
      expect(f.fileSource.requested.last, ['png', 'jpg', 'jpeg', 'webp']);
      expect(f.logoFormats, [ImageFormat.jpeg]);
      expect(f.brand.kits[ws]?.logo?.sha256, matches(RegExp(r'^[0-9a-f]{64}$')));
      expect(find.bySemanticsLabel('Logo de Maison Lysa'), findsOneWidget);

      await reveal(tester, field('Code couleur (#RRGGBB)'));
      await tester.enterText(field('Code couleur (#RRGGBB)'), '59dfbe');
      await tap(tester, find.text('Ajouter la couleur'));
      await tester.enterText(field('Code couleur (#RRGGBB)'), 'bleu');
      await tap(tester, find.text('Ajouter la couleur'));
      expect(find.textContaining('Code couleur attendu'), findsOneWidget);
      await tester.enterText(field('Code couleur (#RRGGBB)'), '#041b3d');
      await tap(tester, find.text('Ajouter la couleur'));
      await tap(tester, find.byTooltip('Retirer la couleur #59DFBE'));
      await reveal(tester, field('Polices'));
      await tester.enterText(field('Polices'), 'Inter, Playfair Display, inter');
      await tester.enterText(field('Notes'), 'Ton chaleureux.');
      await reveal(tester, field('Nom de la marque'));
      await tester.enterText(field('Nom de la marque'), '  Maison   Lysa ');
      await tap(tester, find.text('Enregistrer le kit de marque'));
      await reveal(tester, find.text('Kit de marque enregistré'));
      final kit = f.brand.kits[ws]!;
      expect(kit.palette, ['#041B3D']);
      expect(kit.fonts, ['Inter', 'Playfair Display']);
      expect(kit.notes, 'Ton chaleureux.');
      expect(kit.brandName, 'Maison Lysa');
      expect(kit.logo, isNotNull);

      await tap(tester, find.text('Retirer le logo'));
      expect(f.brand.kits[ws]?.logo, isNull);
    });

    testWidgets('fichier qui n’est pas une image : refusé sans rien envoyer', (tester) async {
      final f = await start(tester);
      await reveal(tester, find.text('Kit de marque'));
      f.fileSource.next = PickedFile('logo.svg', Uint8List.fromList(utf8.encode('<svg/>')));
      await tap(tester, find.text('Choisir le logo du client'));
      await reveal(tester, find.textContaining('Format non pris en charge'));
      expect(f.brand.kits, isEmpty);
    });

    testWidgets('espace archivé : kit en lecture seule', (tester) async {
      final f = await start(tester, archived: true);
      f.brand.kits[f.workspaces.rows.single.summary.id] = const BrandKit(palette: ['#041B3D'], fonts: ['Inter']);
      await tester.pumpWidget(StrateoApp(services: f.services));
      await tester.pumpAndSettle();
      GoRouter.of(tester.element(find.byType(Scaffold).first)).go('/espaces/${f.workspaces.rows.single.summary.id}');
      await tester.pumpAndSettle();
      await reveal(tester, find.text('#041B3D'));
      expect(find.text('Choisir le logo du client'), findsNothing);
      expect(find.text('Enregistrer le kit de marque'), findsNothing);
    });

    testWidgets('logo des rapports ajouté depuis le profil puis retiré', (tester) async {
      final f = await start(tester, path: '/profil');
      final me = f.auth.currentUser!.id;
      await reveal(tester, find.text('Logo de vos rapports'));
      f.fileSource.next = PickedFile('logo.png', tinyPng);
      await tap(tester, find.text('Choisir votre logo'));
      expect(f.brand.logos[me], isNotNull);
      expect(find.bySemanticsLabel('Votre logo'), findsOneWidget);
      await tap(tester, find.text('Retirer le logo'));
      expect(f.brand.logos.containsKey(me), isFalse);
    });
  });
}
