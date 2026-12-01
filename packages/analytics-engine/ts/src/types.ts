/** Types du moteur de statistiques. Miroir exact de packages/analytics-engine/dart/lib/src/types.dart. */

/** Période inclusive, dates locales AAAA-MM-JJ. */
export interface Period {
  readonly start: string;
  readonly end: string;
}

export type MetricUnit = 'percent' | 'count' | 'per_week' | 'days';

/** Raison d'une valeur N/D. Une valeur N/D n'est jamais 0. */
export type UnavailableReason =
  | 'missing_value'
  | 'zero_denominator'
  | 'no_posts'
  | 'insufficient_posts'
  | 'missing_component'
  | 'incomplete_post_list'
  | 'non_comparable_period';

export type MetricKey =
  | 'post_count'
  | 'posting_frequency'
  | 'active_weeks_ratio'
  | 'longest_gap_days'
  | 'days_since_last_post'
  | 'interval_variation'
  | 'format_diversity'
  | 'interactions_total'
  | 'mean_interactions_per_post'
  | 'mean_engagement_rate_reach_per_post'
  | 'engagement_rate_reach'
  | 'engagement_rate_followers'
  | 'audience_growth'
  | 'interactions_growth';

export interface Metric {
  readonly key: MetricKey;
  /** Valeur non arrondie ; null = N/D. */
  readonly value: number | null;
  readonly unit: MetricUnit;
  /** null si la valeur est disponible. */
  readonly reason: UnavailableReason | null;
  /** Définition affichable (période, source et unité sont portées par le résultat). */
  readonly definition: string;
}

export const POST_FORMATS = ['image', 'carousel', 'video', 'reel', 'story', 'text', 'link', 'other'] as const;
export type PostFormat = (typeof POST_FORMATS)[number];

export const INTERACTION_COMPONENTS = ['reactions', 'comments', 'shares', 'saves'] as const;
export type InteractionComponent = (typeof INTERACTION_COMPONENTS)[number];

/** Métriques d'une publication : null ou absent = N/D. */
export interface PostMetrics {
  readonly reactions?: number | null;
  readonly comments?: number | null;
  readonly shares?: number | null;
  readonly saves?: number | null;
  /** Portée unique de la publication. */
  readonly reach?: number | null;
}

export interface PostInput {
  readonly id: string;
  /** Horodatage UTC en millisecondes ; null = date inconnue (publication exclue des calculs temporels). */
  readonly publishedAtMs: number | null;
  readonly format: PostFormat;
  readonly metrics?: PostMetrics;
}

export interface PostAnalysisOptions {
  readonly period: Period;
  /** Décalage horaire fixe de l'espace, en minutes (−720 à 840). Défaut 0 (Ouagadougou). */
  readonly utcOffsetMinutes?: number;
  /**
   * true seulement si la liste contient TOUTES les publications de la période (export, API).
   * Sinon (échantillon, captures) les mesures de volume et de rythme sont N/D.
   */
  readonly postsComplete?: boolean;
  /** Composantes additionnées dans « interactions ». Défaut : les quatre. */
  readonly interactionComponents?: readonly InteractionComponent[];
}

export interface PostAnalysis {
  readonly period: Period;
  readonly days: number;
  readonly utcOffsetMinutes: number;
  readonly postsComplete: boolean;
  readonly interactionComponents: readonly InteractionComponent[];
  /** Publications datées dans la période (seules analysées). */
  readonly postCount: number;
  readonly outsidePeriodCount: number;
  readonly undatedCount: number;
  /** Lundi = indice 0 … dimanche = indice 6. */
  readonly weekdayCounts: readonly number[];
  readonly hourCounts: readonly number[];
  readonly formatCounts: Readonly<Record<PostFormat, number>>;
  readonly metrics: readonly Metric[];
  /** Moyenne d'interactions par publication pour chaque format présent. */
  readonly interactionsByFormat: Readonly<Partial<Record<PostFormat, Metric>>>;
}

export interface AccountInput {
  readonly period: Period;
  readonly followersStart?: number | null;
  readonly followersEnd?: number | null;
  /** Portée unique du compte sur la période (jamais une somme de portées). */
  readonly reach?: number | null;
  /** Interactions totales de la période. */
  readonly interactions?: number | null;
}

export interface AccountAnalysis {
  readonly period: Period;
  readonly days: number;
  readonly metrics: readonly Metric[];
}

export interface PeriodTotal {
  readonly period: Period;
  readonly value: number | null;
}

export class AnalyticsInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AnalyticsInputError';
  }
}
