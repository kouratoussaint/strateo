import 'package:strateo_visual_engine/strateo_visual_engine.dart';

import 'numbers.dart';

/// Zones de texte indiquées au plus par visuel (ADR-0043, parité Web).
const maxTextRegions = 5;

/// Seuil WCAG du texte courant (VISUAL_007, base « norme »).
const wcagTextContrast = 4.5;

/// Zone de texte indiquée sur un visuel et mesurée sur l'appareil, en pixels de l'image d'origine.
class TextRegionDraft {
  const TextRegionDraft({
    required this.key,
    required this.x,
    required this.y,
    required this.width,
    required this.height,
    required this.ratio,
    required this.separable,
  });

  final String key;
  final int x;
  final int y;
  final int width;
  final int height;

  /// Rapport WCAG mesuré (1 si la zone est uniforme).
  final double ratio;

  /// false : zone uniforme, aucun texte distinct (ne compte pas).
  final bool separable;
}

/// Zone en pourcentage de l'image (tracé ou saisie).
typedef PercentRect = ({double left, double top, double width, double height});

const rectFields = ['left', 'top', 'width', 'height'];

const rectLabels = {'left': 'Gauche (%)', 'top': 'Haut (%)', 'width': 'Largeur (%)', 'height': 'Hauteur (%)'};

/// Pourcentage affiché dans les champs (une décimale au plus, virgule).
String percentField(double v) {
  final r = (v * 10).round() / 10;
  return (r == r.roundToDouble() ? r.toInt().toString() : r.toString()).replaceAll('.', ',');
}

Map<String, String> rectToFields(PercentRect r) => {
  'left': percentField(r.left),
  'top': percentField(r.top),
  'width': percentField(r.width),
  'height': percentField(r.height),
};

/// Lecture des champs : la zone, ou un message (mêmes messages que le Web).
({PercentRect? rect, String? error}) parseRectFields(Map<String, String> f) {
  final values = [for (final k in rectFields) parseFrenchNumber(f[k] ?? '')];
  if (values.any((v) => v == null)) {
    return (rect: null, error: 'Indiquez la position et la taille de la zone (ou tracez-la sur l’aperçu).');
  }
  if (values.any((v) => v!.isNaN)) {
    return (rect: null, error: 'Les pourcentages doivent être des nombres (par exemple 12,5).');
  }
  final [left, top, width, height] = [for (final v in values) v!];
  if (width <= 0 || height <= 0) return (rect: null, error: 'La largeur et la hauteur doivent être supérieures à 0.');
  if (left + width > 100 || top + height > 100) {
    return (rect: null, error: 'La zone doit rester dans l’image (100 % au plus).');
  }
  return (rect: (left: left, top: top, width: width, height: height), error: null);
}

/// Arrondi « au plus proche, moitié vers +∞ » (comme Math.round en JavaScript).
int _jsRound(double v) => (v + 0.5).floor();

/// Conversion en pixels de l'image d'origine, au moins 1 pixel, toujours dans l'image (parité Web).
Region toPixelRegion(PercentRect r, int imageWidth, int imageHeight) {
  final x = ((r.left / 100) * imageWidth).floor().clamp(0, imageWidth - 1);
  final y = ((r.top / 100) * imageHeight).floor().clamp(0, imageHeight - 1);
  final width = _jsRound((r.width / 100) * imageWidth).clamp(1, imageWidth - x);
  final height = _jsRound((r.height / 100) * imageHeight).clamp(1, imageHeight - y);
  return Region(x: x, y: y, width: width, height: height);
}

class TextRegionError implements Exception {
  const TextRegionError(this.message);
  final String message;

  @override
  String toString() => 'TextRegionError: $message';
}

/// Mesure du contraste de la zone sur l'image relue localement (regionContrast, ADR-0043).
TextRegionDraft measureTextRegion(RgbaImage image, PercentRect rect, String key) {
  final region = toPixelRegion(rect, image.width, image.height);
  if (region.width * region.height > maxRegionPixels) {
    throw const TextRegionError('Zone trop grande : réduisez-la autour du texte (4 millions de pixels au plus).');
  }
  try {
    final c = regionContrast(image, region);
    return TextRegionDraft(
      key: key,
      x: region.x,
      y: region.y,
      width: region.width,
      height: region.height,
      ratio: c.ratio,
      separable: c.separable,
    );
  } on VisualInputError {
    throw const TextRegionError('Cette zone ne peut pas être mesurée sur cette image.');
  }
}

/// Rapport tronqué au dixième : une valeur sous 4,5 n'est jamais affichée 4,5 (parité Web).
String formatRatio(double ratio) {
  final t = (ratio * 10).floor() / 10;
  return '${(t == t.roundToDouble() ? t.toInt().toString() : t.toString()).replaceAll('.', ',')}:1';
}

String regionVerdict(TextRegionDraft r) {
  if (!r.separable) return 'Zone uniforme : aucun texte distinct, non mesurable';
  return 'Contraste ${formatRatio(r.ratio)} — ${r.ratio >= wcagTextContrast ? 'conforme (4,5:1 au moins)' : 'sous 4,5:1'}';
}

/// Résumé de la vérification : zones mesurables et zones sous le seuil.
({int measured, int low}) regionsSummary(Iterable<List<TextRegionDraft>> regions) {
  final measurable = [
    for (final list in regions)
      for (final r in list)
        if (r.separable) r,
  ];
  return (measured: measurable.length, low: measurable.where((r) => r.ratio < wcagTextContrast).length);
}
