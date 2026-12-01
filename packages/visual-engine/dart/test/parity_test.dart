import 'dart:typed_data';

import 'package:strateo_visual_engine/strateo_visual_engine.dart';
import 'package:test/test.dart';

import 'helpers.dart';

/// Le moteur Dart doit reproduire les résultats du moteur TS à 1e-9 près (ADR-0007).
void main() {
  final corpus = asMap(readJson('tests/fixtures/visual/parity-corpus.json'));

  test('images (${asList(corpus['images']).length} cas)', () {
    for (final raw in asList(corpus['images'])) {
      final c = asMap(raw);
      final image = RgbaImage(
        width: c['width']! as int,
        height: c['height']! as int,
        data: decode(c['rgba']! as String),
      );
      final options = ImageAnalysisOptions.fromJson(asMap(c['options']));
      final r = analyzeImage(image, options).toJson();
      final expected = asMap(c['expected']);
      expect(r.keys.toSet(), expected.keys.toSet(), reason: 'cas ${c['id']} clés');
      expect(diff(r, expected), isNull, reason: 'cas ${c['id']}');
      final rc = regionContrast(image, Region.fromJson(asMap(c['region'])), background: options.background);
      expect(diff(rc.toJson(), c['expectedRegion']), isNull, reason: 'cas ${c['id']} zone');
    }
  });

  test('couleurs (${asList(corpus['colors']).length} cas)', () {
    for (final raw in asList(corpus['colors'])) {
      final c = asMap(raw);
      final a = c['a']! as String;
      final b = c['b']! as String;
      expect(diff(contrastRatioHex(a, b), c['contrast']), isNull, reason: 'cas ${c['id']}');
      expect(diff(deltaE2000Hex(a, b), c['deltaE']), isNull, reason: 'cas ${c['id']}');
      final lab = rgbToLab(parseHex(a));
      expect(diff([lab.$1, lab.$2, lab.$3], c['labA']), isNull, reason: 'cas ${c['id']}');
    }
  });

  test('performance : image de 4000 × 3000 analysée en moins de 3 s', () {
    const width = 4000;
    const height = 3000;
    final data = Uint8List(width * height * 4);
    for (var i = 0; i < data.length; i++) {
      data[i] = ((i * 2654435761) & 0xffffffff) >> 24;
    }
    final sw = Stopwatch()..start();
    final r = analyzeImage(RgbaImage(width: width, height: height, data: data));
    expect(r.analyzedWidth, 500);
    expect(sw.elapsedMilliseconds, lessThan(3000));
  });
}
