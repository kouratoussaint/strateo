import type { CoverageLevel, ScoreLevel } from './types.ts';

/**
 * Tolérance appliquée aux seuils pour neutraliser les erreurs de représentation
 * binaire (ex. 39,99999999999999 au lieu de 40). Identique en Dart.
 */
export const THRESHOLD_EPSILON = 1e-9;

const reaches = (value: number, threshold: number): boolean => value >= threshold - THRESHOLD_EPSILON;

/** Niveau du score sur la valeur NON arrondie (docs/04-score.md). */
export function scoreLevel(value: number): ScoreLevel {
  if (reaches(value, 90)) return 'excellent';
  if (reaches(value, 80)) return 'very_good';
  if (reaches(value, 65)) return 'good';
  if (reaches(value, 50)) return 'needs_improvement';
  return 'insufficient';
}

/** Niveau de couverture : 0–39 insuffisant, 40–59 partiel, 60–79 acceptable, 80–94 élevé, 95–100 très complet. */
export function coverageLevel(value: number): CoverageLevel {
  if (reaches(value, 95)) return 'very_complete';
  if (reaches(value, 80)) return 'high';
  if (reaches(value, 60)) return 'acceptable';
  if (reaches(value, 40)) return 'partial';
  return 'insufficient';
}

export const SCORE_LEVEL_LABELS_FR: Readonly<Record<ScoreLevel, string>> = {
  excellent: 'Excellent',
  very_good: 'Très bon',
  good: 'Bon',
  needs_improvement: 'À améliorer',
  insufficient: 'Insuffisant',
};

export const COVERAGE_LEVEL_LABELS_FR: Readonly<Record<CoverageLevel, string>> = {
  insufficient: 'Insuffisante',
  partial: 'Partielle',
  acceptable: 'Acceptable',
  high: 'Élevée',
  very_complete: 'Très complète',
};

export { reaches as reachesThreshold };
