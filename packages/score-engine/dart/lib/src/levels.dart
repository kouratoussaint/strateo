import 'types.dart';

/// Tolérance appliquée aux seuils (erreurs de représentation binaire). Identique en TS.
const double thresholdEpsilon = 1e-9;

bool reachesThreshold(double value, double threshold) => value >= threshold - thresholdEpsilon;

/// Niveau du score sur la valeur NON arrondie (docs/04-score.md).
ScoreLevel scoreLevel(double value) {
  if (reachesThreshold(value, 90)) return ScoreLevel.excellent;
  if (reachesThreshold(value, 80)) return ScoreLevel.veryGood;
  if (reachesThreshold(value, 65)) return ScoreLevel.good;
  if (reachesThreshold(value, 50)) return ScoreLevel.needsImprovement;
  return ScoreLevel.insufficient;
}

/// 0–39 insuffisant, 40–59 partiel, 60–79 acceptable, 80–94 élevé, 95–100 très complet.
CoverageLevel coverageLevel(double value) {
  if (reachesThreshold(value, 95)) return CoverageLevel.veryComplete;
  if (reachesThreshold(value, 80)) return CoverageLevel.high;
  if (reachesThreshold(value, 60)) return CoverageLevel.acceptable;
  if (reachesThreshold(value, 40)) return CoverageLevel.partial;
  return CoverageLevel.insufficient;
}

const Map<ScoreLevel, String> scoreLevelLabelsFr = {
  ScoreLevel.excellent: 'Excellent',
  ScoreLevel.veryGood: 'Très bon',
  ScoreLevel.good: 'Bon',
  ScoreLevel.needsImprovement: 'À améliorer',
  ScoreLevel.insufficient: 'Insuffisant',
};

const Map<CoverageLevel, String> coverageLevelLabelsFr = {
  CoverageLevel.insufficient: 'Insuffisante',
  CoverageLevel.partial: 'Partielle',
  CoverageLevel.acceptable: 'Acceptable',
  CoverageLevel.high: 'Élevée',
  CoverageLevel.veryComplete: 'Très complète',
};
