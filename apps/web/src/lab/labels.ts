import type { MetricKey, PostFormat } from '@strateo/analytics-engine';
import type { CtaCategory } from '@strateo/editorial-engine';
import type { Effort, Override, PriorityLevel, RuleBasis } from '@strateo/recommendation-engine';
import type { CriterionStatus, EvidenceSource, ScoreStatus } from '@strateo/score-engine';
import type { Orientation } from '@strateo/visual-engine';

/** Libellés français d'affichage du laboratoire (les identifiants des moteurs ne changent pas). */

export const CTA_LABELS: Readonly<Record<CtaCategory, string>> = {
  contact: 'Contact',
  order: 'Commande',
  booking: 'Réservation',
  signup: 'Inscription',
  visit: 'Visite',
  engagement: 'Engagement',
  follow: 'Abonnement',
  quote: 'Devis',
  download: 'Téléchargement',
};

export const METRIC_LABELS: Readonly<Record<MetricKey, string>> = {
  post_count: 'Publications analysées',
  posting_frequency: 'Fréquence de publication',
  active_weeks_ratio: 'Semaines actives',
  longest_gap_days: 'Plus long silence',
  days_since_last_post: 'Depuis la dernière publication',
  interval_variation: 'Variation des intervalles',
  format_diversity: 'Diversité des formats',
  interactions_total: 'Interactions totales',
  mean_interactions_per_post: 'Interactions moyennes par publication',
  mean_engagement_rate_reach_per_post: 'Engagement moyen par publication (portée)',
  engagement_rate_reach: 'Taux d’engagement (portée)',
  engagement_rate_followers: 'Taux d’engagement (abonnés)',
  audience_growth: 'Croissance de l’audience',
  interactions_growth: 'Évolution des interactions',
};

export const FORMAT_LABELS: Readonly<Record<PostFormat, string>> = {
  image: 'Image',
  carousel: 'Carrousel',
  video: 'Vidéo',
  reel: 'Reel',
  story: 'Story',
  text: 'Texte',
  link: 'Lien',
  other: 'Autre',
};

export const WEEKDAY_LABELS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'] as const;

export const ORIENTATION_LABELS: Readonly<Record<Orientation, string>> = {
  square: 'Carré',
  portrait: 'Portrait',
  landscape: 'Paysage',
};

export type CriterionChoice = 'out' | CriterionStatus;

export const CRITERION_CHOICES: readonly { readonly value: CriterionChoice; readonly label: string }[] = [
  { value: 'out', label: 'Hors audit' },
  { value: 'evaluated', label: 'Évalué' },
  { value: 'unavailable', label: 'N/D' },
  { value: 'not_applicable', label: 'N/A' },
];

export const EVIDENCE_SOURCES: readonly { readonly value: EvidenceSource; readonly label: string }[] = [
  { value: 'manual_entry', label: 'Saisie manuelle' },
  { value: 'screenshot', label: 'Capture d’écran' },
  { value: 'public_verified', label: 'Donnée publique vérifiée' },
  { value: 'export', label: 'Export de la plateforme' },
  { value: 'api', label: 'API officielle' },
];

export const SCORE_STATUS_LABELS: Readonly<Record<ScoreStatus, string>> = {
  published: 'Score publié',
  partial: 'Score partiel (couverture inférieure à 80 %)',
  insufficient_coverage: 'Couverture insuffisante : score non publié',
  unavailable: 'Aucun critère applicable évalué',
};

export const PRIORITY_LABELS: Readonly<Record<PriorityLevel, string>> = {
  very_high: 'Priorité très haute',
  high: 'Priorité haute',
  medium: 'Priorité moyenne',
  low: 'Priorité basse',
};

export const PRIORITY_TONES: Readonly<Record<PriorityLevel, 'danger' | 'warning' | 'info' | 'neutral'>> = {
  very_high: 'danger',
  high: 'warning',
  medium: 'info',
  low: 'neutral',
};

export const OVERRIDE_LABELS: Readonly<Record<Override, string>> = {
  confidentiality: 'Confidentialité',
  critical: 'Erreur grave',
};

export const BASIS_LABELS: Readonly<Record<RuleBasis, string>> = {
  observation: 'Constat',
  criterion: 'Critère du référentiel',
  objective: 'Objectif de l’espace',
  trend: 'Tendance',
  standard: 'Norme',
  platform_guideline: 'Recommandation de la plateforme',
  convention: 'Convention à calibrer',
  missing_data: 'Donnée manquante',
};

export const EFFORT_LABELS: Readonly<Record<Effort, string>> = {
  low: 'Effort faible',
  medium: 'Effort moyen',
  high: 'Effort élevé',
};

export const OP_LABELS: Readonly<Record<string, string>> = {
  lt: '<',
  lte: '≤',
  gt: '>',
  gte: '≥',
  eq: '=',
  neq: '≠',
};

export const STATUS_LABELS: Readonly<Record<CriterionStatus, string>> = {
  evaluated: 'évalué',
  unavailable: 'N/D',
  not_applicable: 'N/A',
};

export const FACT_SOURCE_LABELS: Readonly<Record<string, string>> = {
  profile: 'Profil',
  manual: 'Vérification manuelle',
  editorial: 'Moteur éditorial',
  analytics: 'Statistiques',
  context: 'Contexte de l’espace',
  visual: 'Moteur visuel',
};
