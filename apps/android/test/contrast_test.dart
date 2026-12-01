import 'dart:math' as math;

import 'package:flutter/painting.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:strateo_app/design/tokens.g.dart';

double _channel(double c) => c <= 0.03928 ? c / 12.92 : math.pow((c + 0.055) / 1.055, 2.4).toDouble();
double _luminance(Color c) => 0.2126 * _channel(c.r) + 0.7152 * _channel(c.g) + 0.0722 * _channel(c.b);
double contrast(Color a, Color b) {
  final la = _luminance(a), lb = _luminance(b);
  return (math.max(la, lb) + 0.05) / (math.min(la, lb) + 0.05);
}

/// WCAG AA : texte ≥ 4,5:1 ; composants non textuels (bordures de champs) ≥ 3:1 (ADR-0004).
void main() {
  group('thème clair', () {
    for (final bg in [StLight.background, StLight.surface]) {
      test('textes sur $bg', () {
        for (final fg in [
          StLight.text,
          StLight.secondaryText,
          StLight.primaryText,
          StLight.infoText,
          StLight.successText,
          StLight.warningText,
          StLight.errorText,
        ]) {
          expect(contrast(fg, bg), greaterThanOrEqualTo(4.5), reason: '$fg sur $bg');
        }
        expect(contrast(StLight.inputBorder, bg), greaterThanOrEqualTo(3));
      });
    }
  });

  group('thème sombre', () {
    for (final bg in [StDark.background, StDark.surface]) {
      test('textes sur $bg', () {
        for (final fg in [
          StDark.text,
          StDark.secondaryText,
          StDark.primaryText,
          StDark.infoText,
          StDark.successText,
          StDark.warningText,
          StDark.errorText,
        ]) {
          expect(contrast(fg, bg), greaterThanOrEqualTo(4.5), reason: '$fg sur $bg');
        }
        expect(contrast(StDark.inputBorder, bg), greaterThanOrEqualTo(3));
      });
    }
  });

  test('remplissages sémantiques et leur texte', () {
    expect(contrast(StSemantic.onPrimary, StSemantic.primary), greaterThanOrEqualTo(4.5));
    expect(contrast(StSemantic.onInfo, StSemantic.info), greaterThanOrEqualTo(4.5));
    expect(contrast(StSemantic.onSuccessFill, StSemantic.successFill), greaterThanOrEqualTo(4.5));
    expect(contrast(StSemantic.onWarningFill, StSemantic.warningFill), greaterThanOrEqualTo(4.5));
    expect(contrast(StSemantic.onErrorFill, StSemantic.errorFill), greaterThanOrEqualTo(4.5));
  });

  test('palette officielle inchangée', () {
    expect(StBrand.navy, const Color(0xFF041B3D));
    expect(StBrand.blue, const Color(0xFF4699F5));
    expect(StBrand.violet, const Color(0xFF6540F5));
    expect(StBrand.mint, const Color(0xFF59DFBE));
  });
}
