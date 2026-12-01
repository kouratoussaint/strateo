import 'dart:convert';
import 'dart:io';

import 'package:strateo_analytics_engine/strateo_analytics_engine.dart';

/// Racine du dépôt (les tests s'exécutent depuis packages/analytics-engine/dart).
final String repoRoot = Directory.current.uri.resolve('../../../').toFilePath();

Object? readJson(String relative) => jsonDecode(File('$repoRoot$relative').readAsStringSync());

/// Valeur attendue : nombre, ou {reason} pour une valeur N/D. Tolérance 1e-9 (ADR-0007).
bool metricMatches(Metric? metric, Object? expected) {
  if (metric == null) return false;
  if (expected is num) {
    return metric.reason == null && metric.value != null && (metric.value! - expected).abs() < 1e-9;
  }
  final reason = (expected! as Map<String, Object?>)['reason'];
  return metric.value == null && metric.reason?.wire == reason;
}

Map<String, Object?> asMap(Object? o) => o! as Map<String, Object?>;
List<Object?> asList(Object? o) => o! as List<Object?>;

List<PostInput> postsFrom(Object? json) => [for (final p in asList(json)) PostInput.fromJson(asMap(p))];

/// Compare une analyse de publications à sa forme compacte attendue (fixtures et corpus).
void expectPostAnalysis(PostAnalysis r, Map<String, Object?> exp, String label, void Function(bool, String) check) {
  check(r.postCount == exp['postCount'], '$label postCount');
  check(r.outsidePeriodCount == exp['outsidePeriodCount'], '$label outsidePeriodCount');
  check(r.undatedCount == exp['undatedCount'], '$label undatedCount');
  check(_listEq(r.weekdayCounts, asList(exp['weekdayCounts'])), '$label weekdayCounts');
  check(_listEq(r.hourCounts, asList(exp['hourCounts'])), '$label hourCounts');
  final fc = asMap(exp['formatCounts']);
  for (final f in PostFormat.values) {
    check(r.formatCounts[f] == fc[f.wire], '$label formatCounts ${f.wire}');
  }
  final metrics = asMap(exp['metrics']);
  check(r.metrics.length == metrics.length, '$label nombre de mesures');
  for (final e in metrics.entries) {
    check(metricMatches(metricOf(r.metrics, MetricKey.fromWire(e.key)), e.value), '$label ${e.key}');
  }
  final byFormat = asMap(exp['interactionsByFormat']);
  check(r.interactionsByFormat.length == byFormat.length, '$label formats présents');
  for (final e in byFormat.entries) {
    check(metricMatches(r.interactionsByFormat[PostFormat.fromWire(e.key)], e.value), '$label format ${e.key}');
  }
}

bool _listEq(List<int> a, List<Object?> b) {
  if (a.length != b.length) return false;
  for (var i = 0; i < a.length; i++) {
    if (a[i] != b[i]) return false;
  }
  return true;
}
