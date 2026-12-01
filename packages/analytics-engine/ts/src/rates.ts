import { resolvePeriod } from './dates.ts';
import { available, unavailable } from './definitions.ts';
import {
  AnalyticsInputError,
  type AccountAnalysis,
  type AccountInput,
  type Metric,
  type MetricKey,
  type PeriodTotal,
} from './types.ts';

export const DEFAULT_DURATION_TOLERANCE = 0.1;
const EPSILON = 1e-9;

/** Vérifie une valeur facultative : null/undefined = N/D ; sinon nombre fini ≥ 0. */
export function checkCount(name: string, value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new AnalyticsInputError(`${name} doit être un nombre fini positif ou nul`);
  }
  return value;
}

/** numérateur ÷ dénominateur × 100, ou N/D (dénominateur nul ou manquant). */
export function ratePercent(key: MetricKey, numerator: number | null, denominator: number | null): Metric {
  if (numerator === null || denominator === null) return unavailable(key, 'missing_value');
  if (denominator === 0) return unavailable(key, 'zero_denominator');
  return available(key, (numerator / denominator) * 100);
}

/** (fin − début) ÷ début × 100, ou N/D. */
export function growthPercent(key: MetricKey, start: number | null, end: number | null): Metric {
  if (start === null || end === null) return unavailable(key, 'missing_value');
  if (start === 0) return unavailable(key, 'zero_denominator');
  return available(key, ((end - start) / start) * 100);
}

/** Taux, croissance de l'audience à partir des données du compte (doc 04-score, « Statistiques »). */
export function analyzeAccount(input: AccountInput): AccountAnalysis {
  const { days } = resolvePeriod(input.period);
  const followersStart = checkCount('followersStart', input.followersStart);
  const followersEnd = checkCount('followersEnd', input.followersEnd);
  const reach = checkCount('reach', input.reach);
  const interactions = checkCount('interactions', input.interactions);
  return {
    period: input.period,
    days,
    metrics: [
      ratePercent('engagement_rate_reach', interactions, reach),
      ratePercent('engagement_rate_followers', interactions, followersEnd),
      growthPercent('audience_growth', followersStart, followersEnd),
    ],
  };
}

/**
 * Évolution des interactions entre deux périodes de durées comparables (écart relatif ≤ tolérance).
 * Les périodes peuvent se suivre ou non ; seule leur durée est contrôlée.
 */
export function interactionsGrowth(
  current: PeriodTotal,
  previous: PeriodTotal,
  options: { readonly durationTolerance?: number } = {},
): Metric {
  const tolerance = options.durationTolerance ?? DEFAULT_DURATION_TOLERANCE;
  const dc = resolvePeriod(current.period).days;
  const dp = resolvePeriod(previous.period).days;
  if (Math.abs(dc - dp) / Math.max(dc, dp) > tolerance + EPSILON) {
    return unavailable('interactions_growth', 'non_comparable_period');
  }
  return growthPercent(
    'interactions_growth',
    checkCount('previous.value', previous.value),
    checkCount('current.value', current.value),
  );
}
