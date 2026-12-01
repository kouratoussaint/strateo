import 'dart:math' as math;

import 'levels.dart';

double _roundHalfUp(double value, int decimals) {
  final f = math.pow(10, decimals).toDouble();
  return (value * f + 0.5).floorToDouble() / f;
}

String _toFr(double value, int decimals) => value.toStringAsFixed(decimals).replaceAll('.', ',');

/// Formate une valeur 0–100 en français ; ajoute des décimales si l'arrondi entier
/// changerait le niveau, puis tronque. null → « N/D ». Identique à formatScoreFr (TS).
String formatScoreFr(double? value, {String kind = 'score'}) {
  if (value == null) return 'N/D';
  Object level(double v) => kind == 'score' ? scoreLevel(v) : coverageLevel(v);
  final expected = level(value);
  for (var decimals = 0; decimals <= 2; decimals++) {
    final rounded = _roundHalfUp(value, decimals);
    if (level(rounded) == expected) return _toFr(rounded, decimals);
  }
  return _toFr((value * 100).floorToDouble() / 100, 2);
}

/// Fiabilité 0–1 affichée en pourcentage entier (indicatif).
String formatReliabilityFr(double? value) {
  if (value == null) return 'N/D';
  return '${_toFr(_roundHalfUp(value * 100, 0), 0)} %';
}
