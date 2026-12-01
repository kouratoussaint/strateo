import 'dart:convert';
import 'dart:io';

import 'package:strateo_recommendation_engine/strateo_recommendation_engine.dart';

/// Racine du dépôt (les tests s'exécutent depuis packages/recommendation-engine/dart).
final String repoRoot = Directory.current.uri.resolve('../../../').toFilePath();

Object? readJson(String relative) => jsonDecode(File('$repoRoot$relative').readAsStringSync());
Map<String, Object?> asMap(Object? o) => o! as Map<String, Object?>;
List<Object?> asList(Object? o) => o! as List<Object?>;

final FrameworkInfo framework = FrameworkInfo.fromJson(asMap(readJson('frameworks/reference.json')));

RecommendationInput inputFrom(Object? json) {
  final m = asMap(json);
  return RecommendationInput(
    framework: framework,
    platform: m['platform'] as String?,
    sector: m['sector'] as String?,
    criteria: {for (final e in asMap(m['criteria']).entries) e.key: CriterionState.fromJson(asMap(e.value))},
    facts: {for (final e in asMap(m['facts']).entries) e.key: FactValue.fromJson(asMap(e.value))},
  );
}

/// Forme compacte identique à compact() du corpus TypeScript.
Map<String, Object?> compact(RecommendationResult r) => {
  'recommendations': [
    for (final x in r.recommendations)
      {
        'ruleId': x.ruleId,
        'dimensionId': x.dimensionId,
        'priority': x.priority,
        'priorityLevel': x.priorityLevel,
        'override': x.override,
        'evidenceIds': x.evidenceIds,
        'reasons': [
          for (final m in x.reasons) [m.kind, m.subject, m.op, m.threshold, m.actual, m.unit],
        ],
      },
  ],
  'suppressed': [for (final s in r.suppressed) s.ruleId],
};

/// Égalité profonde, tolérance 1e-9 sur les nombres.
String? diff(Object? actual, Object? expected, [String path = '']) {
  if (expected is num) {
    return actual is num && (actual - expected).abs() <= 1e-9 ? null : '$path: $actual ≠ $expected';
  }
  if (expected is List) {
    if (actual is! List || actual.length != expected.length) return '$path: $actual ≠ $expected';
    for (var i = 0; i < expected.length; i++) {
      final d = diff(actual[i], expected[i], '$path[$i]');
      if (d != null) return d;
    }
    return null;
  }
  if (expected is Map) {
    if (actual is! Map || actual.length != expected.length) return '$path: $actual ≠ $expected';
    for (final e in expected.entries) {
      final d = diff(actual[e.key], e.value, '$path.${e.key}');
      if (d != null) return d;
    }
    return null;
  }
  return actual == expected ? null : '$path: $actual ≠ $expected';
}
