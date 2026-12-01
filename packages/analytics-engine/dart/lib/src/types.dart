/// Types du moteur de statistiques. Miroir exact de packages/analytics-engine/ts/src/types.ts.
library;

/// Période inclusive, dates locales AAAA-MM-JJ.
class Period {
  const Period({required this.start, required this.end});

  factory Period.fromJson(Map<String, Object?> json) =>
      Period(start: json['start']! as String, end: json['end']! as String);

  final String start;
  final String end;

  Map<String, Object?> toJson() => {'start': start, 'end': end};
}

enum MetricUnit {
  percent('percent'),
  count('count'),
  perWeek('per_week'),
  days('days');

  const MetricUnit(this.wire);
  final String wire;
}

/// Raison d'une valeur N/D. Une valeur N/D n'est jamais 0.
enum UnavailableReason {
  missingValue('missing_value'),
  zeroDenominator('zero_denominator'),
  noPosts('no_posts'),
  insufficientPosts('insufficient_posts'),
  missingComponent('missing_component'),
  incompletePostList('incomplete_post_list'),
  nonComparablePeriod('non_comparable_period');

  const UnavailableReason(this.wire);
  final String wire;
}

enum MetricKey {
  postCount('post_count'),
  postingFrequency('posting_frequency'),
  activeWeeksRatio('active_weeks_ratio'),
  longestGapDays('longest_gap_days'),
  daysSinceLastPost('days_since_last_post'),
  intervalVariation('interval_variation'),
  formatDiversity('format_diversity'),
  interactionsTotal('interactions_total'),
  meanInteractionsPerPost('mean_interactions_per_post'),
  meanEngagementRateReachPerPost('mean_engagement_rate_reach_per_post'),
  engagementRateReach('engagement_rate_reach'),
  engagementRateFollowers('engagement_rate_followers'),
  audienceGrowth('audience_growth'),
  interactionsGrowth('interactions_growth');

  const MetricKey(this.wire);
  final String wire;

  static MetricKey fromWire(String wire) => values.firstWhere((k) => k.wire == wire);
}

class Metric {
  const Metric({
    required this.key,
    required this.value,
    required this.unit,
    required this.reason,
    required this.definition,
  });

  final MetricKey key;

  /// Valeur non arrondie ; null = N/D.
  final double? value;
  final MetricUnit unit;

  /// null si la valeur est disponible.
  final UnavailableReason? reason;
  final String definition;
}

enum PostFormat {
  image('image'),
  carousel('carousel'),
  video('video'),
  reel('reel'),
  story('story'),
  text('text'),
  link('link'),
  other('other');

  const PostFormat(this.wire);
  final String wire;

  static PostFormat fromWire(String wire) {
    for (final f in values) {
      if (f.wire == wire) return f;
    }
    throw AnalyticsInputError('format inconnu : $wire');
  }
}

enum InteractionComponent {
  reactions('reactions'),
  comments('comments'),
  shares('shares'),
  saves('saves');

  const InteractionComponent(this.wire);
  final String wire;

  static InteractionComponent fromWire(String wire) {
    for (final c in values) {
      if (c.wire == wire) return c;
    }
    throw AnalyticsInputError('composante inconnue : $wire');
  }
}

double? _optNum(Map<String, Object?>? json, String key) {
  final v = json?[key];
  return v == null ? null : (v as num).toDouble();
}

/// Métriques d'une publication : null = N/D.
class PostMetrics {
  const PostMetrics({this.reactions, this.comments, this.shares, this.saves, this.reach});

  factory PostMetrics.fromJson(Map<String, Object?>? json) => PostMetrics(
    reactions: _optNum(json, 'reactions'),
    comments: _optNum(json, 'comments'),
    shares: _optNum(json, 'shares'),
    saves: _optNum(json, 'saves'),
    reach: _optNum(json, 'reach'),
  );

  final double? reactions;
  final double? comments;
  final double? shares;
  final double? saves;

  /// Portée unique de la publication.
  final double? reach;

  double? component(InteractionComponent c) => switch (c) {
    InteractionComponent.reactions => reactions,
    InteractionComponent.comments => comments,
    InteractionComponent.shares => shares,
    InteractionComponent.saves => saves,
  };
}

class PostInput {
  const PostInput({
    required this.id,
    required this.publishedAtMs,
    required this.format,
    this.metrics = const PostMetrics(),
  });

  factory PostInput.fromJson(Map<String, Object?> json) {
    final ts = json['publishedAtMs'];
    if (ts != null && ts is! int) throw AnalyticsInputError('horodatage invalide : ${json['id']}');
    return PostInput(
      id: json['id']! as String,
      publishedAtMs: ts as int?,
      format: PostFormat.fromWire(json['format']! as String),
      metrics: PostMetrics.fromJson(json['metrics'] as Map<String, Object?>?),
    );
  }

  final String id;

  /// Horodatage UTC en millisecondes ; null = date inconnue.
  final int? publishedAtMs;
  final PostFormat format;
  final PostMetrics metrics;
}

class PostAnalysisOptions {
  const PostAnalysisOptions({
    required this.period,
    this.utcOffsetMinutes = 0,
    this.postsComplete = false,
    this.interactionComponents = InteractionComponent.values,
  });

  factory PostAnalysisOptions.fromJson(Map<String, Object?> json) => PostAnalysisOptions(
    period: Period.fromJson(json['period']! as Map<String, Object?>),
    utcOffsetMinutes: json['utcOffsetMinutes'] as int? ?? 0,
    postsComplete: json['postsComplete'] as bool? ?? false,
    interactionComponents: json['interactionComponents'] == null
        ? InteractionComponent.values
        : [
            for (final c in json['interactionComponents']! as List<Object?>)
              InteractionComponent.fromWire(c! as String),
          ],
  );

  final Period period;

  /// Décalage horaire fixe de l'espace, en minutes (−720 à 840).
  final int utcOffsetMinutes;

  /// true seulement si la liste contient TOUTES les publications de la période.
  final bool postsComplete;
  final List<InteractionComponent> interactionComponents;
}

class PostAnalysis {
  const PostAnalysis({
    required this.period,
    required this.days,
    required this.utcOffsetMinutes,
    required this.postsComplete,
    required this.interactionComponents,
    required this.postCount,
    required this.outsidePeriodCount,
    required this.undatedCount,
    required this.weekdayCounts,
    required this.hourCounts,
    required this.formatCounts,
    required this.metrics,
    required this.interactionsByFormat,
  });

  final Period period;
  final int days;
  final int utcOffsetMinutes;
  final bool postsComplete;
  final List<InteractionComponent> interactionComponents;
  final int postCount;
  final int outsidePeriodCount;
  final int undatedCount;

  /// Lundi = indice 0 … dimanche = indice 6.
  final List<int> weekdayCounts;
  final List<int> hourCounts;
  final Map<PostFormat, int> formatCounts;
  final List<Metric> metrics;
  final Map<PostFormat, Metric> interactionsByFormat;
}

class AccountInput {
  const AccountInput({required this.period, this.followersStart, this.followersEnd, this.reach, this.interactions});

  factory AccountInput.fromJson(Map<String, Object?> json) => AccountInput(
    period: Period.fromJson(json['period']! as Map<String, Object?>),
    followersStart: _optNum(json, 'followersStart'),
    followersEnd: _optNum(json, 'followersEnd'),
    reach: _optNum(json, 'reach'),
    interactions: _optNum(json, 'interactions'),
  );

  final Period period;
  final double? followersStart;
  final double? followersEnd;

  /// Portée unique du compte sur la période (jamais une somme de portées).
  final double? reach;
  final double? interactions;
}

class AccountAnalysis {
  const AccountAnalysis({required this.period, required this.days, required this.metrics});
  final Period period;
  final int days;
  final List<Metric> metrics;
}

class PeriodTotal {
  const PeriodTotal({required this.period, required this.value});

  factory PeriodTotal.fromJson(Map<String, Object?> json) =>
      PeriodTotal(period: Period.fromJson(json['period']! as Map<String, Object?>), value: _optNum(json, 'value'));

  final Period period;
  final double? value;
}

class AnalyticsInputError implements Exception {
  AnalyticsInputError(this.message);
  final String message;
  @override
  String toString() => 'AnalyticsInputError: $message';
}
