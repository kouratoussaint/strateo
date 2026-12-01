import 'package:strateo_recommendation_engine/strateo_recommendation_engine.dart';
import 'package:test/test.dart';

import 'helpers.dart';

/// Le moteur Dart doit reproduire exactement les résultats du moteur TS (ADR-0007).
void main() {
  final corpus = asMap(readJson('tests/fixtures/recommendations/parity-corpus.json'));

  test('version des règles', () => expect(corpus['rulesVersion'], defaultRules.version));

  test('chaque règle : cas déclencheur et cas non déclencheur (${asList(corpus['rules']).length} cas)', () {
    for (final raw in asList(corpus['rules'])) {
      final c = asMap(raw);
      final r = evaluateRules(inputFrom(c['input']));
      final ids = [for (final x in r.recommendations) x.ruleId];
      expect(ids.contains(c['ruleId']), c['fires'], reason: '${c['ruleId']} fires=${c['fires']}');
      expect(diff(compact(r), c['expected']), isNull, reason: '${c['ruleId']} fires=${c['fires']}');
    }
  });

  test('entrées pseudo-aléatoires (${asList(corpus['random']).length} cas)', () {
    for (final raw in asList(corpus['random'])) {
      final c = asMap(raw);
      final r = evaluateRules(inputFrom(c['input']));
      expect(diff(compact(r), c['expected']), isNull, reason: 'cas ${c['id']}');
    }
  });
}
