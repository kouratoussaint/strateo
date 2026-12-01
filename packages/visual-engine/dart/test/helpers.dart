import 'dart:convert';
import 'dart:typed_data';
import 'dart:io';

/// Racine du dépôt (les tests s'exécutent depuis packages/visual-engine/dart).
final String repoRoot = Directory.current.uri.resolve('../../../').toFilePath();

Object? readJson(String relative) => jsonDecode(File('$repoRoot$relative').readAsStringSync());
Map<String, Object?> asMap(Object? o) => o! as Map<String, Object?>;
List<Object?> asList(Object? o) => o! as List<Object?>;
Uint8List decode(String b64) => base64Decode(b64);

/// Égalité profonde (clés attendues seulement), tolérance numérique (1e-9 par défaut). Renvoie la première différence.
String? diff(Object? actual, Object? expected, [String path = '', double tolerance = 1e-9]) {
  if (expected is num) {
    return actual is num && (actual - expected).abs() <= tolerance ? null : '$path: $actual ≠ $expected';
  }
  if (expected is List) {
    if (actual is! List || actual.length != expected.length) return '$path: $actual ≠ $expected';
    for (var i = 0; i < expected.length; i++) {
      final d = diff(actual[i], expected[i], '$path[$i]', tolerance);
      if (d != null) return d;
    }
    return null;
  }
  if (expected is Map) {
    if (actual is! Map) return '$path: objet attendu';
    for (final e in expected.entries) {
      final d = diff(actual[e.key], e.value, '$path.${e.key}', tolerance);
      if (d != null) return d;
    }
    return null;
  }
  return actual == expected ? null : '$path: $actual ≠ $expected';
}
