import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:strateo_app/audit/text_regions.dart';
import 'package:strateo_visual_engine/strateo_visual_engine.dart';

/// Moitié haute d'une couleur, moitié basse d'une autre (comme le double du Web).
RgbaImage halfImage(int width, int height, List<int> top, List<int> bottom) {
  final data = Uint8List(width * height * 4);
  for (var y = 0; y < height; y++) {
    final c = y < height / 2 ? top : bottom;
    for (var x = 0; x < width; x++) {
      data.setAll((y * width + x) * 4, [...c, 255]);
    }
  }
  return RgbaImage(width: width, height: height, data: data);
}

TextRegionDraft zone(double ratio, {bool separable = true}) =>
    TextRegionDraft(key: 'z', x: 0, y: 0, width: 10, height: 10, ratio: ratio, separable: separable);

Map<String, String> fields(String left, String top, String width, String height) => {
  'left': left,
  'top': top,
  'width': width,
  'height': height,
};

void main() {
  test('saisie : pourcentages français, zone non vide et dans l’image (parité Web)', () {
    expect(
      parseRectFields(fields('', '', '', '')).error,
      'Indiquez la position et la taille de la zone (ou tracez-la sur l’aperçu).',
    );
    expect(
      parseRectFields(fields('dix', '0', '5', '5')).error,
      'Les pourcentages doivent être des nombres (par exemple 12,5).',
    );
    expect(parseRectFields(fields('0', '0', '0', '5')).error, 'La largeur et la hauteur doivent être supérieures à 0.');
    expect(parseRectFields(fields('60', '0', '50', '5')).error, 'La zone doit rester dans l’image (100 % au plus).');
    expect(parseRectFields(fields('12,5', '40', '75', '20')).rect, (left: 12.5, top: 40.0, width: 75.0, height: 20.0));
    expect(rectToFields((left: 12.34, top: 0, width: 33.36, height: 100)), fields('12,3', '0', '33,4', '100'));
  });

  test('pixels de l’image d’origine : au moins 1 pixel, jamais hors de l’image', () {
    Region r(PercentRect p, int w, int h) => toPixelRegion(p, w, h);
    (int, int, int, int) t(Region g) => (g.x, g.y, g.width, g.height);
    expect(t(r((left: 10, top: 40, width: 50, height: 20), 1080, 1350)), (108, 540, 540, 270));
    expect(t(r((left: 99.99, top: 99.99, width: 0.001, height: 0.001), 100, 100)), (99, 99, 1, 1));
    expect(t(r((left: 0, top: 0, width: 100, height: 100), 640, 480)), (0, 0, 640, 480));
  });

  test('mesure : deux couleurs, zone uniforme non mesurable, gris sous le seuil, zone trop grande refusée', () {
    final image = halfImage(200, 200, [4, 27, 61], [255, 255, 255]);
    final across = measureTextRegion(image, (left: 10, top: 25, width: 80, height: 50), 'z1');
    expect(
      (across.key, across.x, across.y, across.width, across.height, across.separable),
      ('z1', 20, 50, 160, 100, true),
    );
    expect(across.ratio, closeTo(contrastRatio((4, 27, 61), (255, 255, 255)), 1e-6));
    final flat = measureTextRegion(image, (left: 0, top: 0, width: 100, height: 40), 'z2');
    expect((flat.separable, flat.ratio), (false, 1.0));
    final grey = measureTextRegion(halfImage(100, 100, [120, 120, 120], [150, 150, 150]), (
      left: 0,
      top: 0,
      width: 100,
      height: 100,
    ), 'z3');
    expect(grey.ratio, lessThan(4.5));
    expect(
      () => measureTextRegion(halfImage(2100, 2100, [0, 0, 0], [255, 255, 255]), (
        left: 0,
        top: 0,
        width: 100,
        height: 100,
      ), 'z4'),
      throwsA(isA<TextRegionError>()),
    );
  });

  test('affichage tronqué au dixième (jamais 4,5 sous le seuil), verdict et résumé', () {
    expect(formatRatio(4.49), '4,4:1');
    expect(formatRatio(4.5), '4,5:1');
    expect(formatRatio(15.06), '15:1');
    expect(regionVerdict(zone(4.49)), 'Contraste 4,4:1 — sous 4,5:1');
    expect(regionVerdict(zone(7.2)), 'Contraste 7,2:1 — conforme (4,5:1 au moins)');
    expect(regionVerdict(zone(1, separable: false)), 'Zone uniforme : aucun texte distinct, non mesurable');
    expect(
      regionsSummary([
        [zone(3), zone(9), zone(1, separable: false)],
        [],
        [zone(2)],
      ]),
      (measured: 3, low: 2),
    );
  });
}
