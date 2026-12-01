import 'dart:convert';
import 'dart:io';

import 'package:strateo_score_engine/strateo_score_engine.dart' as sc;

/// Racine du dépôt (les tests s'exécutent depuis packages/audit-engine/dart).
final String repoRoot = Directory.current.uri.resolve('../../../').toFilePath();

Object? readJson(String relative) => jsonDecode(File('$repoRoot$relative').readAsStringSync());
Map<String, Object?> asMap(Object? o) => o! as Map<String, Object?>;
List<Object?> asList(Object? o) => o! as List<Object?>;

final sc.Framework framework = sc.Framework.fromJson(asMap(readJson('frameworks/reference.json')));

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
    if (actual is! Map || actual.length != expected.length) {
      return '$path: clés ${actual is Map ? actual.keys : actual} ≠ ${expected.keys}';
    }
    for (final e in expected.entries) {
      final d = diff(actual[e.key], e.value, '$path.${e.key}');
      if (d != null) return d;
    }
    return null;
  }
  return actual == expected ? null : '$path: $actual ≠ $expected';
}
