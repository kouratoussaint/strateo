import 'dart:math' as math;

import 'dates.dart';
import 'definitions.dart';
import 'rates.dart';
import 'types.dart';

class _DatedPost {
  const _DatedPost(this.id, this.ms, this.day, this.format, this.interactions, this.reach);
  final String id;
  final int ms;
  final int day;
  final PostFormat format;

  /// null = au moins une composante retenue manque.
  final double? interactions;
  final double? reach;
}

List<InteractionComponent> _checkComponents(List<InteractionComponent> components) {
  if (components.isEmpty) throw AnalyticsInputError('au moins une composante d’interaction est requise');
  if (components.toSet().length != components.length) throw AnalyticsInputError('composante en double');
  return components;
}

double? _postInteractions(PostInput post, List<InteractionComponent> components) {
  var total = 0.0;
  var complete = true;
  for (final c in components) {
    final v = checkCount('${post.id}.${c.wire}', post.metrics.component(c));
    if (v == null) {
      complete = false;
    } else {
      total += v;
    }
  }
  return complete ? total : null;
}

/// Ordre total (horodatage puis identifiant, unités UTF-16 comme en TypeScript).
int _compareDated(_DatedPost a, _DatedPost b) {
  if (a.ms != b.ms) return a.ms < b.ms ? -1 : 1;
  return a.id.compareTo(b.id);
}

/// Analyse des publications d'une période (miroir de analyzePosts en TypeScript).
PostAnalysis analyzePosts(List<PostInput> posts, PostAnalysisOptions options) {
  final offset = options.utcOffsetMinutes;
  checkOffset(offset);
  final complete = options.postsComplete;
  final components = _checkComponents(options.interactionComponents);
  final period = resolvePeriod(options.period);
  final startDay = period.startDay;
  final endDay = period.endDay;
  final days = period.days;

  final ids = <String>{};
  final dated = <_DatedPost>[];
  var undated = 0;
  var outside = 0;
  for (final post in posts) {
    if (post.id.isEmpty) throw AnalyticsInputError('identifiant vide');
    if (!ids.add(post.id)) throw AnalyticsInputError('publication en double : ${post.id}');
    final interactions = _postInteractions(post, components);
    final reach = checkCount('${post.id}.reach', post.metrics.reach);
    final ms = post.publishedAtMs;
    if (ms == null) {
      undated++;
      continue;
    }
    if (ms < 0 || ms > 9007199254740991) throw AnalyticsInputError('horodatage invalide : ${post.id}');
    final day = localDay(ms, offset);
    if (day < startDay || day > endDay) {
      outside++;
      continue;
    }
    dated.add(_DatedPost(post.id, ms, day, post.format, interactions, reach));
  }
  dated.sort(_compareDated);

  final n = dated.length;
  final weekdayCounts = List<int>.filled(7, 0);
  final hourCounts = List<int>.filled(24, 0);
  final formatCounts = {for (final f in PostFormat.values) f: 0};
  for (final p in dated) {
    weekdayCounts[weekdayIndex(p.day)] += 1;
    hourCounts[localHour(p.ms, offset)] += 1;
    formatCounts[p.format] = formatCounts[p.format]! + 1;
  }

  final metrics = <Metric>[];
  if (!complete) {
    for (final key in const [
      MetricKey.postCount,
      MetricKey.postingFrequency,
      MetricKey.activeWeeksRatio,
      MetricKey.longestGapDays,
      MetricKey.daysSinceLastPost,
      MetricKey.intervalVariation,
    ]) {
      metrics.add(unavailable(key, UnavailableReason.incompletePostList));
    }
  } else {
    metrics.add(available(MetricKey.postCount, n.toDouble()));
    metrics.add(available(MetricKey.postingFrequency, (n / days) * 7));
    final blocks = (days / 7).ceil();
    final active = <int>{for (final p in dated) (p.day - startDay) ~/ 7};
    metrics.add(available(MetricKey.activeWeeksRatio, (active.length / blocks) * 100));
    if (n == 0) {
      metrics.add(available(MetricKey.longestGapDays, days.toDouble()));
      metrics.add(unavailable(MetricKey.daysSinceLastPost, UnavailableReason.noPosts));
    } else {
      final first = dated.first.day;
      final last = dated.last.day;
      var gap = math.max(first - startDay, endDay - last);
      for (var i = 1; i < n; i++) {
        gap = math.max(gap, dated[i].day - dated[i - 1].day - 1);
      }
      metrics.add(available(MetricKey.longestGapDays, gap.toDouble()));
      metrics.add(available(MetricKey.daysSinceLastPost, (endDay - last).toDouble()));
    }
    metrics.add(_intervalVariation(dated));
  }

  metrics.add(_formatDiversity(formatCounts, n));

  final missingComponent = dated.any((p) => p.interactions == null);
  var interactionSum = 0.0;
  for (final p in dated) {
    interactionSum += p.interactions ?? 0;
  }
  if (!complete) {
    metrics.add(unavailable(MetricKey.interactionsTotal, UnavailableReason.incompletePostList));
  } else if (missingComponent) {
    metrics.add(unavailable(MetricKey.interactionsTotal, UnavailableReason.missingComponent));
  } else {
    metrics.add(available(MetricKey.interactionsTotal, interactionSum));
  }

  if (n == 0) {
    metrics.add(unavailable(MetricKey.meanInteractionsPerPost, UnavailableReason.noPosts));
  } else if (missingComponent) {
    metrics.add(unavailable(MetricKey.meanInteractionsPerPost, UnavailableReason.missingComponent));
  } else {
    metrics.add(available(MetricKey.meanInteractionsPerPost, interactionSum / n));
  }

  metrics.add(_meanRateByReach(dated, missingComponent));

  final byFormat = <PostFormat, Metric>{};
  for (final f in PostFormat.values) {
    final group = dated.where((p) => p.format == f).toList();
    if (group.isEmpty) continue;
    if (group.any((p) => p.interactions == null)) {
      byFormat[f] = unavailable(MetricKey.meanInteractionsPerPost, UnavailableReason.missingComponent);
      continue;
    }
    var s = 0.0;
    for (final p in group) {
      s += p.interactions!;
    }
    byFormat[f] = available(MetricKey.meanInteractionsPerPost, s / group.length);
  }

  return PostAnalysis(
    period: options.period,
    days: days,
    utcOffsetMinutes: offset,
    postsComplete: complete,
    interactionComponents: List.unmodifiable(components),
    postCount: n,
    outsidePeriodCount: outside,
    undatedCount: undated,
    weekdayCounts: weekdayCounts,
    hourCounts: hourCounts,
    formatCounts: formatCounts,
    metrics: metrics,
    interactionsByFormat: byFormat,
  );
}

Metric _intervalVariation(List<_DatedPost> dated) {
  final n = dated.length;
  if (n < 3) return unavailable(MetricKey.intervalVariation, UnavailableReason.insufficientPosts);
  final intervals = <double>[for (var i = 1; i < n; i++) (dated[i].ms - dated[i - 1].ms) / dayMs];
  var sum = 0.0;
  for (final x in intervals) {
    sum += x;
  }
  final mean = sum / intervals.length;
  if (mean == 0) return unavailable(MetricKey.intervalVariation, UnavailableReason.zeroDenominator);
  var sq = 0.0;
  for (final x in intervals) {
    sq += (x - mean) * (x - mean);
  }
  return available(MetricKey.intervalVariation, (math.sqrt(sq / intervals.length) / mean) * 100);
}

Metric _formatDiversity(Map<PostFormat, int> counts, int n) {
  if (n == 0) return unavailable(MetricKey.formatDiversity, UnavailableReason.noPosts);
  var concentration = 0.0;
  for (final f in PostFormat.values) {
    final p = counts[f]! / n;
    concentration += p * p;
  }
  return available(MetricKey.formatDiversity, (1 - concentration) * 100);
}

Metric _meanRateByReach(List<_DatedPost> dated, bool missingComponent) {
  const key = MetricKey.meanEngagementRateReachPerPost;
  if (dated.isEmpty) return unavailable(key, UnavailableReason.noPosts);
  if (missingComponent) return unavailable(key, UnavailableReason.missingComponent);
  if (dated.any((p) => p.reach == null)) return unavailable(key, UnavailableReason.missingValue);
  if (dated.any((p) => p.reach == 0)) return unavailable(key, UnavailableReason.zeroDenominator);
  var s = 0.0;
  for (final p in dated) {
    s += (p.interactions! / p.reach!) * 100;
  }
  return available(key, s / dated.length);
}

/// Recherche d'une mesure par clé.
Metric? metricOf(List<Metric> metrics, MetricKey key) {
  for (final m in metrics) {
    if (m.key == key) return m;
  }
  return null;
}
