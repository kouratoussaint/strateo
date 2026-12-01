import type { Metric, MetricKey, MetricUnit, UnavailableReason } from './types.ts';

/** Définitions affichées à l'utilisateur (doc 04-score, « Statistiques »). Texte identique en Dart. */
export const METRIC_DEFINITIONS: Readonly<Record<MetricKey, { readonly unit: MetricUnit; readonly definition: string }>> = {
  post_count: { unit: 'count', definition: 'Nombre de publications datées dans la période.' },
  posting_frequency: { unit: 'per_week', definition: 'Publications ÷ jours de la période × 7.' },
  active_weeks_ratio: {
    unit: 'percent',
    definition: 'Part des blocs de 7 jours de la période contenant au moins une publication.',
  },
  longest_gap_days: {
    unit: 'days',
    definition: 'Plus longue suite de jours sans publication, bords de la période compris.',
  },
  days_since_last_post: { unit: 'days', definition: 'Jours entre la dernière publication et la fin de la période.' },
  interval_variation: {
    unit: 'percent',
    definition: 'Écart type ÷ moyenne des intervalles en jours entre publications × 100 (au moins 3 publications).',
  },
  format_diversity: {
    unit: 'percent',
    definition: 'Indice de Simpson des formats : 1 − Σ(part de chaque format)² × 100.',
  },
  interactions_total: {
    unit: 'count',
    definition: 'Somme des interactions retenues de toutes les publications de la période.',
  },
  mean_interactions_per_post: { unit: 'count', definition: 'Interactions retenues ÷ nombre de publications analysées.' },
  mean_engagement_rate_reach_per_post: {
    unit: 'percent',
    definition: 'Moyenne, par publication, des interactions ÷ portée de la publication × 100.',
  },
  engagement_rate_reach: {
    unit: 'percent',
    definition: 'Interactions de la période ÷ portée unique du compte sur la période × 100.',
  },
  engagement_rate_followers: {
    unit: 'percent',
    definition: 'Interactions de la période ÷ abonnés en fin de période × 100 (ratio cumulé, pas un taux moyen par publication).',
  },
  audience_growth: { unit: 'percent', definition: '(Abonnés en fin − abonnés au début) ÷ abonnés au début × 100.' },
  interactions_growth: {
    unit: 'percent',
    definition: '(Interactions de la période − interactions de la période précédente) ÷ interactions précédentes × 100.',
  },
};

export const UNAVAILABLE_REASON_LABELS_FR: Readonly<Record<UnavailableReason, string>> = {
  missing_value: 'Donnée manquante',
  zero_denominator: 'Dénominateur nul',
  no_posts: 'Aucune publication dans la période',
  insufficient_posts: 'Pas assez de publications',
  missing_component: "Une composante d'interaction manque",
  incomplete_post_list: 'Liste de publications incomplète (échantillon)',
  non_comparable_period: 'Périodes de durées non comparables',
};

export function available(key: MetricKey, value: number): Metric {
  const d = METRIC_DEFINITIONS[key];
  return { key, value, unit: d.unit, reason: null, definition: d.definition };
}

export function unavailable(key: MetricKey, reason: UnavailableReason): Metric {
  const d = METRIC_DEFINITIONS[key];
  return { key, value: null, unit: d.unit, reason, definition: d.definition };
}
