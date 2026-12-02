import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:crypto/crypto.dart' as crypto;
import 'package:flutter_test/flutter_test.dart';
import 'package:strateo_app/imports/page_image.dart';
import 'package:strateo_app/imports/pdf.dart';

const _fixtures = '../../tests/fixtures/imports/pdf-images';

/// Noms des erreurs dans expected.json (forme TypeScript) → genres Dart.
const _kinds = {
  'too_large': PdfErrorKind.tooLarge,
  'not_pdf': PdfErrorKind.notPdf,
  'encrypted': PdfErrorKind.encrypted,
  'no_image': PdfErrorKind.noImage,
  'malformed': PdfErrorKind.malformed,
};

PdfErrorKind? errorOf(void Function() fn) {
  try {
    fn();
    return null;
  } on PdfError catch (e) {
    return e.kind;
  }
}

Uint8List fixture(String name) => File('$_fixtures/$name').readAsBytesSync();

int u32(List<int> b, int o) => (b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3];

void main() {
  final expected = jsonDecode(File('$_fixtures/expected.json').readAsStringSync()) as Map<String, Object?>;

  group('images des pages d’un PDF scanné : jeux d’essai communs avec le Web (ADR-0047)', () {
    test('chaque fichier du dossier a un résultat attendu', () {
      final names = Directory(
        _fixtures,
      ).listSync().map((f) => f.uri.pathSegments.last).where((n) => n.endsWith('.pdf')).toList()..sort();
      expect(names, expected.keys.toList()..sort());
    });

    for (final MapEntry(key: name, value: raw) in expected.entries) {
      test(name, () {
        final want = raw! as Map<String, Object?>;
        final bytes = fixture(name);
        if (want.containsKey('error')) {
          expect(errorOf(() => readPdfPageImages(bytes)), _kinds[want['error']]);
          return;
        }
        final got = readPdfPageImages(bytes);
        expect({
          'pages': got.pages,
          'images': [
            for (final i in got.images)
              [i.page, i.kind.name, i.width, i.height, i.rotation, crypto.sha256.convert(i.data).toString()],
          ],
          'missing': got.missing,
          'skipped': got.skipped,
        }, want);
      });
    }
  });

  group('images des pages : limites et fichier transmis à la reconnaissance', () {
    test('lit au plus le nombre de pages demandé', () {
      final got = readPdfPageImages(fixture('many.pdf'), maxPages: 3);
      expect([for (final i in got.images) i.page], [1, 2, 3]);
      expect(got.skipped, 9);
      expect(PdfScanLimits.maxPages, 10);
    });

    test('CRC-32 : valeurs de référence', () {
      expect(crc32(ascii.encode('IEND')), 0xae426082);
      expect(crc32(ascii.encode('123456789')), 0xcbf43926);
    });

    test('PNG en niveaux de gris : en-tête, CRC, pixels retrouvés à l’identique', () {
      final gray = Uint8List.fromList([for (var i = 0; i < 15; i++) (i * 17) % 256]);
      final png = encodeGrayPng(5, 3, gray);
      expect(png.sublist(0, 8), [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      final chunks = <String, List<int>>{};
      for (var o = 8; o < png.length;) {
        final len = u32(png, o);
        final type = ascii.decode(png.sublist(o + 4, o + 8));
        expect(u32(png, o + 8 + len), crc32(png.sublist(o + 4, o + 8 + len)));
        chunks[type] = png.sublist(o + 8, o + 8 + len);
        o += 12 + len;
      }
      expect(chunks.keys, ['IHDR', 'IDAT', 'IEND']);
      expect(chunks['IHDR'], [0, 0, 0, 5, 0, 0, 0, 3, 8, 0, 0, 0, 0]);
      final raw = zlib.decode(chunks['IDAT']!);
      expect(raw.length, 18);
      for (var y = 0; y < 3; y++) {
        expect(raw[y * 6], 0);
        expect(raw.sublist(y * 6 + 1, y * 6 + 6), gray.sublist(y * 5, y * 5 + 5));
      }
      expect(() => encodeGrayPng(4, 4, gray), throwsArgumentError);
    });

    test('fichier de la page : JPEG tel quel avec sa rotation, gris en PNG remis à l’endroit', () {
      final jpeg = readPdfPageImages(fixture('jpeg-rotation.pdf')).images.first;
      final (jpegBytes, jpegRotation) = pageImageFile(jpeg);
      expect(jpegRotation, 90);
      expect(identical(jpegBytes, jpeg.data), isTrue);
      final gray = readPdfPageImages(fixture('bilevel.pdf')).images.first;
      final (pngBytes, pngRotation) = pageImageFile(gray);
      expect(pngRotation, 0);
      expect(ascii.decode(pngBytes.sublist(1, 4)), 'PNG');
    });

    test('PDF scanné de référence (Tesseract sur le Web) : pages extraites à l’identique', () {
      final scan = readPdfPageImages(File('../../tests/fixtures/imports/ocr/scan.pdf').readAsBytesSync());
      expect(
        [
          for (final i in scan.images) [i.page, i.kind.name, i.rotation],
        ],
        [
          [1, 'jpeg', 90],
          [2, 'gray', 0],
        ],
      );
    });
  });
}
