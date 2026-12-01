import 'dart:typed_data';

import 'package:strateo_visual_engine/strateo_visual_engine.dart';
import 'package:test/test.dart';

import 'helpers.dart';

void main() {
  final cases = asMap(readJson('tests/fixtures/visual/cases.json'));
  Lab lab(Object? o) {
    final l = asList(o);
    return ((l[0]! as num).toDouble(), (l[1]! as num).toDouble(), (l[2]! as num).toDouble());
  }

  group('analyzeImage — oracle numpy', () {
    for (final raw in asList(cases['images'])) {
      final c = asMap(raw);
      test(c['id'], () {
        final image = RgbaImage(
          width: c['width']! as int,
          height: c['height']! as int,
          data: decode(c['rgba']! as String),
        );
        final options = ImageAnalysisOptions.fromJson(asMap(c['options']));
        expect(diff(analyzeImage(image, options).toJson(), c['expected']), isNull);
        for (final r in asList(c['regions'])) {
          final rc = regionContrast(image, Region.fromJson(asMap(asMap(r)['region'])), background: options.background);
          expect(diff(rc.toJson(), asMap(r)['expected']), isNull);
        }
      });
    }
  });

  group('couleurs — oracle scikit-image', () {
    test('contraste WCAG exact', () {
      for (final raw in asList(cases['colors'])) {
        final c = asMap(raw);
        expect(diff(contrastRatioHex(c['a']! as String, c['b']! as String), c['contrast']), isNull);
      }
      expect(contrastRatioHex('#FFFFFF', '#000000'), 21);
    });
    test('CIELAB (écart < 1e-3 avec scikit-image)', () {
      for (final raw in asList(cases['labs'])) {
        final l = asMap(raw);
        final v = rgbToLab(parseHex(l['hex']! as String));
        expect(diff([v.$1, v.$2, v.$3], l['lab'], '', 1e-3), isNull, reason: l['hex'] as String);
      }
    });
    test('CIEDE2000 entre couleurs hexadécimales', () {
      for (final raw in asList(cases['colors'])) {
        final c = asMap(raw);
        expect(diff(deltaE2000Hex(c['a']! as String, c['b']! as String), c['deltaE'], '', 1e-3), isNull);
      }
    });
    test('CIEDE2000 sur les paires publiées de Sharma et al. (2005)', () {
      for (final raw in asList(cases['sharma'])) {
        final s = asMap(raw);
        expect(diff(deltaE2000(lab(s['lab1']), lab(s['lab2'])), s['deltaE']), isNull);
      }
    });
  });

  group('formats recommandés', () {
    for (final raw in asList(cases['formats'])) {
      final f = asMap(raw);
      test('${f['width']}×${f['height']}', () {
        final r = matchFormats(f['width']! as int, f['height']! as int);
        expect([for (final m in r) m.toJson()], f['expected']);
      });
    }
  });

  group('entrées invalides rejetées', () {
    for (final raw in asList(cases['errors'])) {
      final e = asMap(raw);
      test(e['id'], () {
        final image = RgbaImage(
          width: e['width']! as int,
          height: e['height']! as int,
          data: Uint8List(e['length']! as int),
        );
        final region = e['region'];
        expect(
          () => region == null
              ? analyzeImage(image, ImageAnalysisOptions.fromJson(asMap(e['options'] ?? <String, Object?>{})))
              : regionContrast(image, Region.fromJson(asMap(region))),
          throwsA(isA<VisualInputError>()),
        );
      });
    }
    test('composante hors de 0–255 dans une liste ordinaire', () {
      expect(
        () => analyzeImage(const RgbaImage(width: 1, height: 1, data: [0, 0, 256, 255])),
        throwsA(isA<VisualInputError>()),
      );
    });
  });
}
