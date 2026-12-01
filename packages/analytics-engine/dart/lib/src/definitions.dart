import 'types.dart';

/// Définitions affichées (texte identique à packages/analytics-engine/ts/src/definitions.ts).
const Map<MetricKey, (MetricUnit, String)> metricDefinitions = {
  MetricKey.postCount: (MetricUnit.count, 'Nombre de publications datées dans la période.'),
  MetricKey.postingFrequency: (MetricUnit.perWeek, 'Publications ÷ jours de la période × 7.'),
  MetricKey.activeWeeksRatio: (
    MetricUnit.percent,
    'Part des blocs de 7 jours de la période contenant au moins une publication.',
  ),
  MetricKey.longestGapDays: (
    MetricUnit.days,
    'Plus longue suite de jours sans publication, bords de la période compris.',
  ),
  MetricKey.daysSinceLastPost: (MetricUnit.days, 'Jours entre la dernière publication et la fin de la période.'),
  MetricKey.intervalVariation: (
    MetricUnit.percent,
    'Écart type ÷ moyenne des intervalles en jours entre publications × 100 (au moins 3 publications).',
  ),
  MetricKey.formatDiversity: (
    MetricUnit.percent,
    'Indice de Simpson des formats : 1 − Σ(part de chaque format)² × 100.',
  ),
  MetricKey.interactionsTotal: (
    MetricUnit.count,
    'Somme des interactions retenues de toutes les publications de la période.',
  ),
  MetricKey.meanInteractionsPerPost: (MetricUnit.count, 'Interactions retenues ÷ nombre de publications analysées.'),
  MetricKey.meanEngagementRateReachPerPost: (
    MetricUnit.percent,
    'Moyenne, par publication, des interactions ÷ portée de la publication × 100.',
  ),
  MetricKey.engagementRateReach: (
    MetricUnit.percent,
    'Interactions de la période ÷ portée unique du compte sur la période × 100.',
  ),
  MetricKey.engagementRateFollowers: (
    MetricUnit.percent,
    'Interactions de la période ÷ abonnés en fin de période × 100 (ratio cumulé, pas un taux moyen par publication).',
  ),
  MetricKey.audienceGrowth: (MetricUnit.percent, '(Abonnés en fin − abonnés au début) ÷ abonnés au début × 100.'),
  MetricKey.interactionsGrowth: (
    MetricUnit.percent,
    '(Interactions de la période − interactions de la période précédente) ÷ interactions précédentes × 100.',
  ),
};

const Map<UnavailableReason, String> unavailableReasonLabelsFr = {
  UnavailableReason.missingValue: 'Donnée manquante',
  UnavailableReason.zeroDenominator: 'Dénominateur nul',
  UnavailableReason.noPosts: 'Aucune publication dans la période',
  UnavailableReason.insufficientPosts: 'Pas assez de publications',
  UnavailableReason.missingComponent: "Une composante d'interaction manque",
  UnavailableReason.incompletePostList: 'Liste de publications incomplète (échantillon)',
  UnavailableReason.nonComparablePeriod: 'Périodes de durées non comparables',
};

Metric available(MetricKey key, double value) {
  final d = metricDefinitions[key]!;
  return Metric(key: key, value: value, unit: d.$1, reason: null, definition: d.$2);
}

Metric unavailable(MetricKey key, UnavailableReason reason) {
  final d = metricDefinitions[key]!;
  return Metric(key: key, value: null, unit: d.$1, reason: reason, definition: d.$2);
}
