import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:strateo_app/brand/logo.dart';
import 'package:strateo_app/tools/decode_image.dart';
import 'package:strateo_app/tools/image_header.dart';

/// Dimensions lues dans l'en-tête (ADR-0052, parité Web src/lib/image-header.test.ts).
void main() {
  List<int> be16(int v) => [(v >> 8) & 0xff, v & 0xff];
  List<int> be32(int v) => [...be16(v >> 16), ...be16(v)];
  List<int> le16(int v) => [v & 0xff, (v >> 8) & 0xff];
  List<int> le24(int v) => [...le16(v), (v >> 16) & 0xff];
  List<int> ascii(String s) => s.codeUnits;

  // « Bombes » : en-têtes seuls, quelques dizaines d'octets, qui annoncent des milliards de pixels.
  final pngBomb = Uint8List.fromList([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...be32(13), ...ascii('IHDR'), ...be32(30000), ...be32(30000), //
    8, 6, 0, 0, 0,
  ]);
  final jpegBomb = Uint8List.fromList([
    0xff, 0xd8, 0xff, 0xe0, ...be16(16), ...List.filled(14, 0), 0xff, 0xc0, ...be16(17), 8, ...be16(60000), //
    ...be16(60000), 3,
  ]);
  final webpBomb = Uint8List.fromList([
    ...ascii('RIFF'), ...le24(30), 0, ...ascii('WEBP'), ...ascii('VP8X'), ...le24(10), 0, 0, 0, 0, 0, //
    ...le24(16383), ...le24(16383),
  ]);
  final gifBomb = Uint8List.fromList([...ascii('GIF89a'), ...le16(65535), ...le16(65535), 0, 0, 0]);

  test('images réelles : PNG, JPEG (de base, progressif après 3 Ko d’EXIF), WebP (VP8, VP8L, VP8X), GIF', () {
    final dir = Directory('../../tests/fixtures/images');
    final read = {
      for (final f in dir.listSync().whereType<File>().where((f) => !f.path.endsWith('.md')))
        f.uri.pathSegments.last: readImageHeader(f.readAsBytesSync()),
    };
    expect(read, {
      'gif-37x23.gif': const ImageHeader('gif', 37, 23),
      'jpeg-37x23.jpg': const ImageHeader('jpeg', 37, 23),
      'jpeg-progressif-exif-37x23.jpg': const ImageHeader('jpeg', 37, 23),
      'png-37x23.png': const ImageHeader('png', 37, 23),
      'webp-alpha-37x23.webp': const ImageHeader('webp', 37, 23),
      'webp-avec-perte-37x23.webp': const ImageHeader('webp', 37, 23),
      'webp-sans-perte-37x23.webp': const ImageHeader('webp', 37, 23),
    });
  });

  test('bombes de décompression reconnues sans décodage ; limites 8 192 px de côté et 40 mégapixels', () {
    expect(readImageHeader(pngBomb), const ImageHeader('png', 30000, 30000));
    expect(readImageHeader(jpegBomb), const ImageHeader('jpeg', 60000, 60000));
    expect(readImageHeader(webpBomb), const ImageHeader('webp', 16384, 16384));
    expect(readImageHeader(gifBomb), const ImageHeader('gif', 65535, 65535));
    for (final bomb in [pngBomb, jpegBomb, webpBomb, gifBomb]) {
      final h = readImageHeader(bomb)!;
      expect(exceedsImageLimits(h.width, h.height), isTrue);
    }
    expect(exceedsImageLimits(8192, 4882), isFalse);
    expect(exceedsImageLimits(8192, 4883), isTrue);
    expect(exceedsImageLimits(8193, 10), isTrue);
  });

  test('fichiers tronqués, inconnus ou incohérents : null', () {
    expect(readImageHeader(Uint8List(0)), isNull);
    expect(readImageHeader(Uint8List.sublistView(pngBomb, 0, 20)), isNull);
    expect(readImageHeader(Uint8List.fromList(ascii('%PDF-1.7 ...............................'))), isNull);
    expect(readImageHeader(Uint8List.fromList([0xff, 0xd8, 0xff, 0xda, 0, 8, 0, 0, 0, 0, 0, 0])), isNull);
    expect(readImageHeader(Uint8List.fromList([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0])), isNull);
    expect(readImageHeader(Uint8List.fromList([0xff, 0xd8, 0x00, 0xe0, 0, 4, 0, 0])), isNull);
    final zero = Uint8List.fromList(pngBomb)..setRange(16, 20, be32(0));
    expect(readImageHeader(zero), isNull);
    var seed = 42;
    for (var n = 0; n < 500; n++) {
      final random = Uint8List.fromList(
        List.generate(64, (_) => (seed = (seed * 1103515245 + 12345) % 2147483648) & 0xff),
      );
      random[0] = [0x89, 0xff, 0x52, 0x47][n % 4];
      expect(() => readImageHeader(random), returnsNormally);
    }
  });

  test('visuel et logo : bombe refusée avant tout décodage', () {
    expect(
      () => decodeImageBytes(pngBomb),
      throwsA(isA<ImageDecodeError>().having((e) => e.message, 'message', contains('30000 × 30000'))),
    );
    expect(() => decodeImageBytes(Uint8List.fromList(ascii('pas une image'))), throwsA(isA<ImageDecodeError>()));
    var reduced = 0;
    Uint8List reduce(Uint8List bytes, ImageFormat format) {
      reduced++;
      return bytes;
    }

    for (final bomb in [pngBomb, jpegBomb]) {
      expect(
        () => prepareLogo(bomb, reduce: reduce),
        throwsA(isA<LogoError>().having((e) => e.kind, 'kind', LogoErrorKind.inputTooBig)),
      );
    }
    expect(reduced, 0);
    // Image réelle : décodée normalement.
    final real = decodeImageBytes(File('../../tests/fixtures/images/png-37x23.png').readAsBytesSync());
    expect((real.width, real.height), (37, 23));
  });
}
